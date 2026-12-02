import type { Pool } from 'pg';
import { getPool } from '../../db/pool.js';
import type {
  CreatedNotificationRecord,
  InvitationStatus,
  ProjectDetail,
  ProjectInvitationView,
  ProjectRole,
  ProjectsRepository,
  ProjectSummary,
} from './projects.types.js';

function toIso(value: Date | string): string {
  return value instanceof Date
    ? value.toISOString()
    : new Date(value).toISOString();
}

/** Implementación PostgreSQL (Neon) para Proyectos, Miembros e Invitaciones. */
export class PgProjectsRepository implements ProjectsRepository {
  constructor(private readonly poolProvider: () => Pool = getPool) {}

  async listProjectsForUser(userId: string): Promise<ProjectSummary[]> {
    const result = await this.poolProvider().query<{
      id: string;
      name: string;
      description: string | null;
      owner_id: string;
      role: ProjectRole;
      member_count: number;
      task_count: number;
      created_at: Date | string;
    }>(
      `SELECT
         p.id,
         p.name,
         p.description,
         p.owner_id,
         pm.role,
         (SELECT COUNT(*)::int FROM project_members pm2 WHERE pm2.project_id = p.id) AS member_count,
         (SELECT COUNT(*)::int FROM tasks t WHERE t.project_id = p.id) AS task_count,
         p.created_at
       FROM projects p
       INNER JOIN project_members pm ON pm.project_id = p.id
       WHERE pm.user_id = $1
       ORDER BY p.created_at DESC`,
      [userId],
    );

    return result.rows.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      ownerId: r.owner_id,
      role: r.role,
      memberCount: r.member_count,
      taskCount: r.task_count,
      createdAt: toIso(r.created_at),
    }));
  }

  async createProject(input: {
    name: string;
    description: string | null;
    ownerId: string;
  }): Promise<ProjectSummary> {
    const client = await this.poolProvider().connect();
    try {
      await client.query('BEGIN');

      const projResult = await client.query<{
        id: string;
        name: string;
        description: string | null;
        owner_id: string;
        created_at: Date | string;
      }>(
        `INSERT INTO projects (name, description, owner_id)
         VALUES ($1, $2, $3)
         RETURNING id, name, description, owner_id, created_at`,
        [input.name, input.description, input.ownerId],
      );
      const proj = projResult.rows[0];

      await client.query(
        `INSERT INTO project_members (project_id, user_id, role)
         VALUES ($1, $2, 'owner')`,
        [proj.id, input.ownerId],
      );

      await client.query('COMMIT');
      return {
        id: proj.id,
        name: proj.name,
        description: proj.description,
        ownerId: proj.owner_id,
        role: 'owner',
        memberCount: 1,
        taskCount: 0,
        createdAt: toIso(proj.created_at),
      };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async findProjectById(projectId: string) {
    const result = await this.poolProvider().query<{
      id: string;
      name: string;
      description: string | null;
      owner_id: string;
      created_at: Date | string;
    }>(
      `SELECT id, name, description, owner_id, created_at
       FROM projects
       WHERE id = $1`,
      [projectId],
    );
    const row = result.rows[0];
    if (!row) return null;
    return {
      id: row.id,
      name: row.name,
      description: row.description,
      ownerId: row.owner_id,
      createdAt: toIso(row.created_at),
    };
  }

  async getMemberRole(
    projectId: string,
    userId: string,
  ): Promise<ProjectRole | null> {
    const result = await this.poolProvider().query<{ role: ProjectRole }>(
      `SELECT role
       FROM project_members
       WHERE project_id = $1 AND user_id = $2`,
      [projectId, userId],
    );
    return result.rows[0]?.role ?? null;
  }

  async getProjectDetail(
    projectId: string,
    currentUserRole: ProjectRole,
  ): Promise<ProjectDetail | null> {
    const project = await this.findProjectById(projectId);
    if (!project) return null;

    const membersResult = await this.poolProvider().query<{
      id: string;
      name: string;
      email: string;
      role: ProjectRole;
      joined_at: Date | string;
    }>(
      `SELECT u.id, u.name, u.email, pm.role, pm.joined_at
       FROM project_members pm
       INNER JOIN users u ON u.id = pm.user_id
       WHERE pm.project_id = $1
       ORDER BY CASE WHEN pm.role = 'owner' THEN 0 ELSE 1 END, pm.joined_at ASC`,
      [projectId],
    );

    return {
      ...project,
      role: currentUserRole,
      members: membersResult.rows.map((m) => ({
        id: m.id,
        name: m.name,
        email: m.email,
        role: m.role,
        joinedAt: toIso(m.joined_at),
      })),
    };
  }

  async deleteProject(projectId: string): Promise<void> {
    await this.poolProvider().query('DELETE FROM projects WHERE id = $1', [
      projectId,
    ]);
  }

  async findRegisteredUserByEmail(email: string) {
    const result = await this.poolProvider().query<{
      id: string;
      name: string;
      email: string;
    }>('SELECT id, name, email FROM users WHERE email = $1', [email]);
    return result.rows[0] ?? null;
  }

  async findUserById(userId: string) {
    const result = await this.poolProvider().query<{
      id: string;
      name: string;
      email: string;
    }>('SELECT id, name, email FROM users WHERE id = $1', [userId]);
    return result.rows[0] ?? null;
  }

  async hasPendingInvitation(
    projectId: string,
    userId: string,
  ): Promise<boolean> {
    const result = await this.poolProvider().query<{ id: string }>(
      `SELECT id FROM project_invitations
       WHERE project_id = $1 AND invited_user_id = $2 AND status = 'pending'`,
      [projectId, userId],
    );
    return result.rows.length > 0;
  }

  async createInvitationWithNotification(input: {
    projectId: string;
    projectName: string;
    invitedUserId: string;
    invitedByUserId: string;
    invitedByUserName: string;
  }): Promise<{
    invitation: ProjectInvitationView;
    notification: CreatedNotificationRecord;
  }> {
    const client = await this.poolProvider().connect();
    try {
      await client.query('BEGIN');

      const invResult = await client.query<{
        id: string;
        status: InvitationStatus;
        created_at: Date | string;
        responded_at: Date | string | null;
      }>(
        `INSERT INTO project_invitations (project_id, invited_user_id, invited_by_user_id)
         VALUES ($1, $2, $3)
         RETURNING id, status, created_at, responded_at`,
        [input.projectId, input.invitedUserId, input.invitedByUserId],
      );
      const inv = invResult.rows[0];

      const message = `${input.invitedByUserName} te invitó al proyecto "${input.projectName}".`;
      const notifResult = await client.query<{
        id: string;
        user_id: string;
        type: 'project_invitation';
        message: string;
        project_id: string;
        reference_id: string;
        is_read: boolean;
        created_at: Date | string;
      }>(
        `INSERT INTO notifications (user_id, type, message, project_id, reference_id)
         VALUES ($1, 'project_invitation', $2, $3, $4)
         RETURNING id, user_id, type, message, project_id, reference_id, is_read, created_at`,
        [input.invitedUserId, message, input.projectId, inv.id],
      );

      const invitedUserResult = await client.query<{
        name: string;
        email: string;
      }>('SELECT name, email FROM users WHERE id = $1', [input.invitedUserId]);

      await client.query('COMMIT');

      const invitedUser = invitedUserResult.rows[0];
      const notif = notifResult.rows[0];

      return {
        invitation: {
          id: inv.id,
          projectId: input.projectId,
          projectName: input.projectName,
          invitedUserId: input.invitedUserId,
          invitedUserName: invitedUser.name,
          invitedUserEmail: invitedUser.email,
          invitedByUserId: input.invitedByUserId,
          invitedByUserName: input.invitedByUserName,
          status: inv.status,
          createdAt: toIso(inv.created_at),
          respondedAt: inv.responded_at ? toIso(inv.responded_at) : null,
        },
        notification: {
          id: notif.id,
          userId: notif.user_id,
          type: notif.type,
          message: notif.message,
          projectId: notif.project_id,
          referenceId: notif.reference_id,
          isRead: notif.is_read,
          createdAt: toIso(notif.created_at),
        },
      };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  private async queryInvitations(
    whereClause: string,
    param: string,
  ): Promise<ProjectInvitationView[]> {
    const result = await this.poolProvider().query<{
      id: string;
      project_id: string;
      project_name: string;
      invited_user_id: string;
      invited_user_name: string;
      invited_user_email: string;
      invited_by_user_id: string;
      invited_by_user_name: string;
      status: InvitationStatus;
      created_at: Date | string;
      responded_at: Date | string | null;
    }>(
      `SELECT
         pi.id,
         pi.project_id,
         p.name AS project_name,
         pi.invited_user_id,
         iu.name AS invited_user_name,
         iu.email AS invited_user_email,
         pi.invited_by_user_id,
         ibu.name AS invited_by_user_name,
         pi.status,
         pi.created_at,
         pi.responded_at
       FROM project_invitations pi
       INNER JOIN projects p ON p.id = pi.project_id
       INNER JOIN users iu ON iu.id = pi.invited_user_id
       INNER JOIN users ibu ON ibu.id = pi.invited_by_user_id
       WHERE ${whereClause}
       ORDER BY pi.created_at DESC`,
      [param],
    );

    return result.rows.map((r) => ({
      id: r.id,
      projectId: r.project_id,
      projectName: r.project_name,
      invitedUserId: r.invited_user_id,
      invitedUserName: r.invited_user_name,
      invitedUserEmail: r.invited_user_email,
      invitedByUserId: r.invited_by_user_id,
      invitedByUserName: r.invited_by_user_name,
      status: r.status,
      createdAt: toIso(r.created_at),
      respondedAt: r.responded_at ? toIso(r.responded_at) : null,
    }));
  }

  async listPendingInvitationsForProject(projectId: string) {
    return this.queryInvitations(
      "pi.project_id = $1 AND pi.status = 'pending'",
      projectId,
    );
  }

  async listPendingInvitationsForUser(userId: string) {
    return this.queryInvitations(
      "pi.invited_user_id = $1 AND pi.status = 'pending'",
      userId,
    );
  }

  async findInvitationById(invitationId: string) {
    const result = await this.poolProvider().query<{
      id: string;
      project_id: string;
      invited_user_id: string;
      status: InvitationStatus;
    }>(
      `SELECT id, project_id, invited_user_id, status
       FROM project_invitations
       WHERE id = $1`,
      [invitationId],
    );
    const row = result.rows[0];
    if (!row) return null;
    return {
      id: row.id,
      projectId: row.project_id,
      invitedUserId: row.invited_user_id,
      status: row.status,
    };
  }

  async respondToInvitation(input: {
    invitationId: string;
    projectId: string;
    userId: string;
    action: 'accept' | 'reject';
  }): Promise<{
    invitation: ProjectInvitationView;
    membershipCreated: boolean;
  }> {
    const nextStatus: InvitationStatus =
      input.action === 'accept' ? 'accepted' : 'rejected';
    const client = await this.poolProvider().connect();

    try {
      await client.query('BEGIN');

      await client.query(
        `UPDATE project_invitations
         SET status = $1, responded_at = NOW()
         WHERE id = $2`,
        [nextStatus, input.invitationId],
      );

      let membershipCreated = false;
      if (input.action === 'accept') {
        const memInsert = await client.query(
          `INSERT INTO project_members (project_id, user_id, role)
           VALUES ($1, $2, 'member')
           ON CONFLICT (project_id, user_id) DO NOTHING`,
          [input.projectId, input.userId],
        );
        membershipCreated = (memInsert.rowCount ?? 0) > 0;
      }

      await client.query('COMMIT');

      const rows = await this.queryInvitations('pi.id = $1', input.invitationId);
      return {
        invitation: rows[0],
        membershipCreated,
      };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async removeMemberAndUnassignTasks(
    projectId: string,
    userId: string,
  ): Promise<boolean> {
    const client = await this.poolProvider().connect();
    try {
      await client.query('BEGIN');

      const deleted = await client.query(
        `DELETE FROM project_members
         WHERE project_id = $1 AND user_id = $2 AND role = 'member'`,
        [projectId, userId],
      );

      if ((deleted.rowCount ?? 0) === 0) {
        await client.query('ROLLBACK');
        return false;
      }

      // Al remover un miembro, sus tareas en el proyecto quedan sin asignar
      await client.query(
        `UPDATE tasks
         SET assignee_id = NULL, updated_at = NOW()
         WHERE project_id = $1 AND assignee_id = $2`,
        [projectId, userId],
      );

      await client.query('COMMIT');
      return true;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
}

import type { Pool } from 'pg';
import { getPool } from '../../db/pool.js';
import type { ProjectRole } from '../projects/projects.types.js';
import type { TaskPriority, TaskStatus } from '../tasks/tasks.types.js';
import type {
  DashboardRawData,
  DashboardRepository,
} from './dashboard.types.js';

/** Implementación PostgreSQL (Neon) para el Dashboard. */
export class PgDashboardRepository implements DashboardRepository {
  constructor(private readonly poolProvider: () => Pool = getPool) {}

  async getDashboardRawData(userId: string): Promise<DashboardRawData> {
    const pool = this.poolProvider();

    const [projectsRes, invitationsRes, tasksRes] = await Promise.all([
      pool.query<{ id: string; name: string; role: ProjectRole }>(
        `SELECT p.id, p.name, pm.role
         FROM projects p
         INNER JOIN project_members pm ON pm.project_id = p.id
         WHERE pm.user_id = $1
         ORDER BY p.created_at DESC`,
        [userId],
      ),
      pool.query<{ total: number }>(
        `SELECT COUNT(*)::int AS total
         FROM project_invitations
         WHERE invited_user_id = $1 AND status = 'pending'`,
        [userId],
      ),
      pool.query<{
        id: string;
        project_id: string;
        title: string;
        status: TaskStatus;
        priority: TaskPriority;
        due_date: Date | string | null;
        assignee_id: string | null;
      }>(
        `SELECT t.id, t.project_id, t.title, t.status, t.priority, t.due_date, t.assignee_id
         FROM tasks t
         INNER JOIN project_members pm ON pm.project_id = t.project_id
         WHERE pm.user_id = $1`,
        [userId],
      ),
    ]);

    return {
      pendingInvitations: invitationsRes.rows[0]?.total ?? 0,
      projects: projectsRes.rows,
      tasks: tasksRes.rows.map((t) => ({
        id: t.id,
        projectId: t.project_id,
        title: t.title,
        status: t.status,
        priority: t.priority,
        dueDate: t.due_date
          ? t.due_date instanceof Date
            ? t.due_date.toISOString()
            : new Date(t.due_date).toISOString()
          : null,
        assigneeId: t.assignee_id,
      })),
    };
  }
}

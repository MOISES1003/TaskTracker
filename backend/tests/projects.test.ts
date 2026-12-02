import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { AppError } from '../src/middlewares/errorHandler.js';
import type { AuthRepository, UserRecord } from '../src/modules/auth/auth.types.js';
import type {
  CreatedNotificationRecord,
  InvitationStatus,
  ProjectDetail,
  ProjectInvitationView,
  ProjectRole,
  ProjectsRepository,
  ProjectSummary,
} from '../src/modules/projects/projects.types.js';

/** Almacén compartido en memoria para probar Auth + Proyectos + Invitaciones. */
class InMemoryStore implements AuthRepository, ProjectsRepository {
  public readonly users: UserRecord[] = [];
  public readonly projects: Array<{
    id: string;
    name: string;
    description: string | null;
    ownerId: string;
    createdAt: string;
  }> = [];
  public readonly members: Array<{
    projectId: string;
    userId: string;
    role: ProjectRole;
    joinedAt: string;
  }> = [];
  public readonly invitations: Array<{
    id: string;
    projectId: string;
    invitedUserId: string;
    invitedByUserId: string;
    status: InvitationStatus;
    createdAt: string;
    respondedAt: string | null;
  }> = [];
  public readonly notifications: CreatedNotificationRecord[] = [];
  public readonly tasks: Array<{
    id: string;
    projectId: string;
    assigneeId: string | null;
  }> = [];

  async createUserWithLimitCheck(input: {
    name: string;
    email: string;
    passwordHash: string;
    maxUsers: number;
  }): Promise<UserRecord> {
    if (this.users.length >= input.maxUsers) {
      throw new AppError(403, 'USER_LIMIT_REACHED', 'Límite alcanzado.');
    }
    if (this.users.some((u) => u.email === input.email)) {
      throw new AppError(409, 'EMAIL_ALREADY_EXISTS', 'Correo duplicado.');
    }
    const user: UserRecord = {
      id: randomUUID(),
      name: input.name,
      email: input.email,
      passwordHash: input.passwordHash,
      createdAt: new Date().toISOString(),
    };
    this.users.push(user);
    return user;
  }

  async findByEmail(email: string): Promise<UserRecord | null> {
    return this.users.find((u) => u.email === email) ?? null;
  }

  async findById(id: string): Promise<UserRecord | null> {
    return this.users.find((u) => u.id === id) ?? null;
  }

  async listProjectsForUser(userId: string): Promise<ProjectSummary[]> {
    return this.members
      .filter((m) => m.userId === userId)
      .map((m) => {
        const p = this.projects.find((proj) => proj.id === m.projectId)!;
        return {
          ...p,
          role: m.role,
          memberCount: this.members.filter((x) => x.projectId === p.id).length,
          taskCount: this.tasks.filter((t) => t.projectId === p.id).length,
        };
      });
  }

  async createProject(input: {
    name: string;
    description: string | null;
    ownerId: string;
  }): Promise<ProjectSummary> {
    const now = new Date().toISOString();
    const project = {
      id: randomUUID(),
      name: input.name,
      description: input.description,
      ownerId: input.ownerId,
      createdAt: now,
    };
    this.projects.push(project);
    this.members.push({
      projectId: project.id,
      userId: input.ownerId,
      role: 'owner',
      joinedAt: now,
    });
    return {
      ...project,
      role: 'owner',
      memberCount: 1,
      taskCount: 0,
    };
  }

  async findProjectById(projectId: string) {
    return this.projects.find((p) => p.id === projectId) ?? null;
  }

  async getMemberRole(projectId: string, userId: string): Promise<ProjectRole | null> {
    return (
      this.members.find(
        (m) => m.projectId === projectId && m.userId === userId,
      )?.role ?? null
    );
  }

  async getProjectDetail(
    projectId: string,
    currentUserRole: ProjectRole,
  ): Promise<ProjectDetail | null> {
    const project = await this.findProjectById(projectId);
    if (!project) return null;
    const members = this.members
      .filter((m) => m.projectId === projectId)
      .map((m) => {
        const u = this.users.find((usr) => usr.id === m.userId)!;
        return {
          id: u.id,
          name: u.name,
          email: u.email,
          role: m.role,
          joinedAt: m.joinedAt,
        };
      });
    return {
      ...project,
      role: currentUserRole,
      members,
    };
  }

  async deleteProject(projectId: string): Promise<void> {
    const idx = this.projects.findIndex((p) => p.id === projectId);
    if (idx !== -1) this.projects.splice(idx, 1);
  }

  async findRegisteredUserByEmail(email: string) {
    const u = this.users.find((x) => x.email === email);
    return u ? { id: u.id, name: u.name, email: u.email } : null;
  }

  async findUserById(userId: string) {
    const u = this.users.find((x) => x.id === userId);
    return u ? { id: u.id, name: u.name, email: u.email } : null;
  }

  async hasPendingInvitation(projectId: string, userId: string) {
    return this.invitations.some(
      (i) =>
        i.projectId === projectId &&
        i.invitedUserId === userId &&
        i.status === 'pending',
    );
  }

  private buildInvitationView(inv: {
    id: string;
    projectId: string;
    invitedUserId: string;
    invitedByUserId: string;
    status: InvitationStatus;
    createdAt: string;
    respondedAt: string | null;
  }): ProjectInvitationView {
    const p = this.projects.find((x) => x.id === inv.projectId)!;
    const iu = this.users.find((x) => x.id === inv.invitedUserId)!;
    const ibu = this.users.find((x) => x.id === inv.invitedByUserId)!;
    return {
      id: inv.id,
      projectId: inv.projectId,
      projectName: p.name,
      invitedUserId: iu.id,
      invitedUserName: iu.name,
      invitedUserEmail: iu.email,
      invitedByUserId: ibu.id,
      invitedByUserName: ibu.name,
      status: inv.status,
      createdAt: inv.createdAt,
      respondedAt: inv.respondedAt,
    };
  }

  async createInvitationWithNotification(input: {
    projectId: string;
    projectName: string;
    invitedUserId: string;
    invitedByUserId: string;
    invitedByUserName: string;
  }) {
    const now = new Date().toISOString();
    const inv = {
      id: randomUUID(),
      projectId: input.projectId,
      invitedUserId: input.invitedUserId,
      invitedByUserId: input.invitedByUserId,
      status: 'pending' as const,
      createdAt: now,
      respondedAt: null,
    };
    this.invitations.push(inv);

    const notification: CreatedNotificationRecord = {
      id: randomUUID(),
      userId: input.invitedUserId,
      type: 'project_invitation',
      message: `${input.invitedByUserName} te invitó al proyecto "${input.projectName}".`,
      projectId: input.projectId,
      referenceId: inv.id,
      isRead: false,
      createdAt: now,
    };
    this.notifications.push(notification);

    return {
      invitation: this.buildInvitationView(inv),
      notification,
    };
  }

  async listPendingInvitationsForProject(projectId: string) {
    return this.invitations
      .filter((i) => i.projectId === projectId && i.status === 'pending')
      .map((i) => this.buildInvitationView(i));
  }

  async listPendingInvitationsForUser(userId: string) {
    return this.invitations
      .filter((i) => i.invitedUserId === userId && i.status === 'pending')
      .map((i) => this.buildInvitationView(i));
  }

  async findInvitationById(invitationId: string) {
    const inv = this.invitations.find((i) => i.id === invitationId);
    if (!inv) return null;
    return {
      id: inv.id,
      projectId: inv.projectId,
      invitedUserId: inv.invitedUserId,
      status: inv.status,
    };
  }

  async respondToInvitation(input: {
    invitationId: string;
    projectId: string;
    userId: string;
    action: 'accept' | 'reject';
  }) {
    const inv = this.invitations.find((i) => i.id === input.invitationId)!;
    inv.status = input.action === 'accept' ? 'accepted' : 'rejected';
    inv.respondedAt = new Date().toISOString();

    let membershipCreated = false;
    if (
      input.action === 'accept' &&
      !this.members.some(
        (m) => m.projectId === input.projectId && m.userId === input.userId,
      )
    ) {
      this.members.push({
        projectId: input.projectId,
        userId: input.userId,
        role: 'member',
        joinedAt: new Date().toISOString(),
      });
      membershipCreated = true;
    }

    return {
      invitation: this.buildInvitationView(inv),
      membershipCreated,
    };
  }

  async removeMemberAndUnassignTasks(projectId: string, userId: string) {
    const idx = this.members.findIndex(
      (m) =>
        m.projectId === projectId &&
        m.userId === userId &&
        m.role === 'member',
    );
    if (idx === -1) return false;
    this.members.splice(idx, 1);
    for (const task of this.tasks) {
      if (task.projectId === projectId && task.assigneeId === userId) {
        task.assigneeId = null;
      }
    }
    return true;
  }
}

async function registerUser(
  app: ReturnType<typeof createApp>,
  name: string,
  email: string,
) {
  const res = await request(app).post('/api/auth/register').send({
    name,
    email,
    password: 'Password123',
  });
  return {
    token: res.body.token as string,
    user: res.body.user as { id: string; name: string; email: string },
  };
}

function setupTestContext() {
  const store = new InMemoryStore();
  const app = createApp({
    checkDb: async () => true,
    authRepository: store,
    projectsRepository: store,
    jwtSecret: 'test-secret-no-real',
  });
  return { app, store };
}

describe('Módulo de Proyectos e Invitaciones (/api/projects, /api/invitations)', () => {
  it('crea proyectos con rol owner y bloquea acceso a usuarios ajenos con 403', async () => {
    const { app } = setupTestContext();
    const owner = await registerUser(app, 'Laura', 'laura@ejemplo.com');
    const stranger = await registerUser(app, 'Pedro', 'pedro@ejemplo.com');

    const created = await request(app)
      .post('/api/projects')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'Proyecto Alpha', description: 'Tablero principal' });

    expect(created.status).toBe(201);
    expect(created.body.project.role).toBe('owner');
    const projectId = created.body.project.id as string;

    const ownerList = await request(app)
      .get('/api/projects')
      .set('Authorization', `Bearer ${owner.token}`);
    expect(ownerList.body.projects).toHaveLength(1);

    const strangerList = await request(app)
      .get('/api/projects')
      .set('Authorization', `Bearer ${stranger.token}`);
    expect(strangerList.body.projects).toHaveLength(0);

    const forbiddenDetail = await request(app)
      .get(`/api/projects/${projectId}`)
      .set('Authorization', `Bearer ${stranger.token}`);
    expect(forbiddenDetail.status).toBe(403);
  });

  it('permite invitar miembros, aceptar/rechazar invitaciones y restringe acciones al owner', async () => {
    const { app, store } = setupTestContext();
    const owner = await registerUser(app, 'Laura', 'laura@ejemplo.com');
    const invited = await registerUser(app, 'Carlos', 'carlos@ejemplo.com');
    const rejectedUser = await registerUser(app, 'Sofia', 'sofia@ejemplo.com');

    const projRes = await request(app)
      .post('/api/projects')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'Backend API' });
    const projectId = projRes.body.project.id as string;

    // Correo inexistente -> 404
    const notFoundUser = await request(app)
      .post(`/api/projects/${projectId}/invitations`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ email: 'noexiste@ejemplo.com' });
    expect(notFoundUser.status).toBe(404);

    // Invitación válida -> 201 + notificación in-app
    const inv1 = await request(app)
      .post(`/api/projects/${projectId}/invitations`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ email: 'carlos@ejemplo.com' });
    expect(inv1.status).toBe(201);
    expect(store.notifications).toHaveLength(1);
    expect(store.notifications[0].userId).toBe(invited.user.id);

    // Duplicar invitación pendiente -> 409
    const dupInv = await request(app)
      .post(`/api/projects/${projectId}/invitations`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ email: 'carlos@ejemplo.com' });
    expect(dupInv.status).toBe(409);
    expect(dupInv.body.error.code).toBe('INVITATION_ALREADY_PENDING');

    // Invitación para usuario que rechazará
    const inv2 = await request(app)
      .post(`/api/projects/${projectId}/invitations`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ email: 'sofia@ejemplo.com' });

    // Usuario ajeno intenta responder invitación de Carlos -> 403
    const hijack = await request(app)
      .post(`/api/invitations/${inv1.body.invitation.id}/respond`)
      .set('Authorization', `Bearer ${rejectedUser.token}`)
      .send({ action: 'accept' });
    expect(hijack.status).toBe(403);

    // Carlos lista y acepta invitación
    const carlosInbox = await request(app)
      .get('/api/invitations')
      .set('Authorization', `Bearer ${invited.token}`);
    expect(carlosInbox.body.invitations).toHaveLength(1);

    const acceptRes = await request(app)
      .post(`/api/invitations/${inv1.body.invitation.id}/respond`)
      .set('Authorization', `Bearer ${invited.token}`)
      .send({ action: 'accept' });
    expect(acceptRes.status).toBe(200);
    expect(acceptRes.body.membershipCreated).toBe(true);

    // Sofía rechaza invitación y no obtiene acceso
    const rejectRes = await request(app)
      .post(`/api/invitations/${inv2.body.invitation.id}/respond`)
      .set('Authorization', `Bearer ${rejectedUser.token}`)
      .send({ action: 'reject' });
    expect(rejectRes.status).toBe(200);
    expect(rejectRes.body.membershipCreated).toBe(false);

    const sofiaAccess = await request(app)
      .get(`/api/projects/${projectId}`)
      .set('Authorization', `Bearer ${rejectedUser.token}`);
    expect(sofiaAccess.status).toBe(403);

    // Carlos ahora ve el proyecto como member, pero no puede invitar ni eliminar
    const carlosDetail = await request(app)
      .get(`/api/projects/${projectId}`)
      .set('Authorization', `Bearer ${invited.token}`);
    expect(carlosDetail.status).toBe(200);
    expect(carlosDetail.body.project.role).toBe('member');
    expect(carlosDetail.body.project.members).toHaveLength(2);

    const memberInvite = await request(app)
      .post(`/api/projects/${projectId}/invitations`)
      .set('Authorization', `Bearer ${invited.token}`)
      .send({ email: 'sofia@ejemplo.com' });
    expect(memberInvite.status).toBe(403);

    const memberDelete = await request(app)
      .delete(`/api/projects/${projectId}`)
      .set('Authorization', `Bearer ${invited.token}`);
    expect(memberDelete.status).toBe(403);
  });

  it('al remover un miembro se desasignan sus tareas en el proyecto', async () => {
    const { app, store } = setupTestContext();
    const owner = await registerUser(app, 'Laura', 'laura@ejemplo.com');
    const member = await registerUser(app, 'Carlos', 'carlos@ejemplo.com');

    const projRes = await request(app)
      .post('/api/projects')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'Proyecto Demo' });
    const projectId = projRes.body.project.id as string;

    const inv = await request(app)
      .post(`/api/projects/${projectId}/invitations`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ email: 'carlos@ejemplo.com' });

    await request(app)
      .post(`/api/invitations/${inv.body.invitation.id}/respond`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({ action: 'accept' });

    // Simulamos tarea asignada al miembro en el almacén
    store.tasks.push({
      id: randomUUID(),
      projectId,
      assigneeId: member.user.id,
    });

    // No permite al owner eliminarse a sí mismo
    const selfRemove = await request(app)
      .delete(`/api/projects/${projectId}/members/${owner.user.id}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(selfRemove.status).toBe(400);

    // Owner remueve al miembro
    const removeRes = await request(app)
      .delete(`/api/projects/${projectId}/members/${member.user.id}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(removeRes.status).toBe(200);

    expect(store.tasks[0].assigneeId).toBeNull();

    const memberAccessAfter = await request(app)
      .get(`/api/projects/${projectId}`)
      .set('Authorization', `Bearer ${member.token}`);
    expect(memberAccessAfter.status).toBe(403);
  });
});

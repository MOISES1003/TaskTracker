import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { AppError } from '../src/middlewares/errorHandler.js';
import type { AuthRepository, UserRecord } from '../src/modules/auth/auth.types.js';
import type {
  DashboardRawData,
  DashboardRepository,
} from '../src/modules/dashboard/dashboard.types.js';
import type {
  NotificationsRepository,
  NotificationView,
} from '../src/modules/notifications/notifications.types.js';

class InMemoryNotifDashboardStore
  implements AuthRepository, NotificationsRepository, DashboardRepository
{
  public readonly users: UserRecord[] = [];
  public readonly notifications: NotificationView[] = [];
  public rawDashboardByUser = new Map<string, DashboardRawData>();

  async createUserWithLimitCheck(input: {
    name: string;
    email: string;
    passwordHash: string;
    maxUsers: number;
  }): Promise<UserRecord> {
    if (this.users.length >= input.maxUsers) {
      throw new AppError(403, 'USER_LIMIT_REACHED', 'Límite.');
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

  async findByEmail(email: string) {
    return this.users.find((u) => u.email === email) ?? null;
  }

  async findById(id: string) {
    return this.users.find((u) => u.id === id) ?? null;
  }

  async listForUser(userId: string, limit: number) {
    const mine = this.notifications
      .filter((n) => n.userId === userId)
      .slice(0, limit);
    const unreadCount = this.notifications.filter(
      (n) => n.userId === userId && !n.isRead,
    ).length;
    return { notifications: mine, unreadCount };
  }

  async findByIdNotification(id: string) {
    return this.notifications.find((n) => n.id === id) ?? null;
  }

  async markAsRead(notificationId: string) {
    const n = this.notifications.find((x) => x.id === notificationId)!;
    n.isRead = true;
    return n;
  }

  async markAllAsRead(userId: string) {
    let count = 0;
    for (const n of this.notifications) {
      if (n.userId === userId && !n.isRead) {
        n.isRead = true;
        count += 1;
      }
    }
    return count;
  }

  async getDashboardRawData(userId: string): Promise<DashboardRawData> {
    return (
      this.rawDashboardByUser.get(userId) ?? {
        pendingInvitations: 0,
        projects: [],
        tasks: [],
      }
    );
  }
}

// Implementamos findById separado para AuthRepository vs NotificationsRepository
function buildStore() {
  const base = new InMemoryNotifDashboardStore();
  const notificationsRepo: NotificationsRepository = {
    listForUser: (u, l) => base.listForUser(u, l),
    findById: (id) => base.findByIdNotification(id),
    markAsRead: (id) => base.markAsRead(id),
    markAllAsRead: (u) => base.markAllAsRead(u),
  };
  const app = createApp({
    checkDb: async () => true,
    authRepository: base,
    notificationsRepository: notificationsRepo,
    dashboardRepository: base,
    jwtSecret: 'test-secret-no-real',
  });
  return { app, store: base };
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

describe('Notificaciones In-App (/api/notifications) y Dashboard (/api/dashboard)', () => {
  it('lista y marca notificaciones solo del usuario propietario', async () => {
    const { app, store } = buildStore();
    const u1 = await registerUser(app, 'Uno', 'uno@ejemplo.com');
    const u2 = await registerUser(app, 'Dos', 'dos@ejemplo.com');

    const n1: NotificationView = {
      id: randomUUID(),
      userId: u1.user.id,
      type: 'task_assigned',
      message: 'Tarea asignada 1',
      projectId: randomUUID(),
      referenceId: randomUUID(),
      isRead: false,
      createdAt: new Date().toISOString(),
    };
    const n2: NotificationView = {
      id: randomUUID(),
      userId: u1.user.id,
      type: 'task_moved',
      message: 'Tarea movida 2',
      projectId: randomUUID(),
      referenceId: randomUUID(),
      isRead: false,
      createdAt: new Date().toISOString(),
    };
    const nOther: NotificationView = {
      id: randomUUID(),
      userId: u2.user.id,
      type: 'project_invitation',
      message: 'Invitación para Dos',
      projectId: randomUUID(),
      referenceId: randomUUID(),
      isRead: false,
      createdAt: new Date().toISOString(),
    };

    store.notifications.push(n1, n2, nOther);

    const listU1 = await request(app)
      .get('/api/notifications')
      .set('Authorization', `Bearer ${u1.token}`);
    expect(listU1.status).toBe(200);
    expect(listU1.body.unreadCount).toBe(2);
    expect(listU1.body.notifications).toHaveLength(2);

    // Usuario 2 no puede marcar como leída una notificación de Usuario 1
    const forbidden = await request(app)
      .patch(`/api/notifications/${n1.id}/read`)
      .set('Authorization', `Bearer ${u2.token}`);
    expect(forbidden.status).toBe(403);

    // Usuario 1 marca n1 como leída
    const markOne = await request(app)
      .patch(`/api/notifications/${n1.id}/read`)
      .set('Authorization', `Bearer ${u1.token}`);
    expect(markOne.status).toBe(200);
    expect(markOne.body.notification.isRead).toBe(true);

    // Usuario 1 marca todas como leídas
    const markAll = await request(app)
      .patch('/api/notifications/read-all')
      .set('Authorization', `Bearer ${u1.token}`);
    expect(markAll.status).toBe(200);
    expect(markAll.body.updatedCount).toBe(1);

    const afterAll = await request(app)
      .get('/api/notifications')
      .set('Authorization', `Bearer ${u1.token}`);
    expect(afterAll.body.unreadCount).toBe(0);
  });

  it('calcula métricas, tareas vencidas y orden de mis tareas asignadas en el dashboard', async () => {
    const { app, store } = buildStore();
    const user = await registerUser(app, 'Ana', 'ana@ejemplo.com');
    const otherUserId = randomUUID();
    const p1 = randomUUID();
    const p2 = randomUUID();

    const yesterday = new Date(Date.now() - 86_400_000).toISOString();
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString();

    store.rawDashboardByUser.set(user.user.id, {
      pendingInvitations: 1,
      projects: [
        { id: p1, name: 'Proyecto Uno', role: 'owner' },
        { id: p2, name: 'Proyecto Dos', role: 'member' },
      ],
      tasks: [
        {
          id: randomUUID(),
          projectId: p1,
          title: 'Vencida',
          status: 'pending',
          priority: 'medium',
          dueDate: yesterday,
          assigneeId: user.user.id,
        },
        {
          id: randomUUID(),
          projectId: p2,
          title: 'Próxima',
          status: 'in_progress',
          priority: 'high',
          dueDate: tomorrow,
          assigneeId: user.user.id,
        },
        {
          id: randomUUID(),
          projectId: p1,
          title: 'Ya completada',
          status: 'completed',
          priority: 'low',
          dueDate: yesterday,
          assigneeId: user.user.id,
        },
        {
          id: randomUUID(),
          projectId: p1,
          title: 'De otro compañero',
          status: 'pending',
          priority: 'low',
          dueDate: null,
          assigneeId: otherUserId,
        },
      ],
    });

    const res = await request(app)
      .get('/api/dashboard')
      .set('Authorization', `Bearer ${user.token}`);

    expect(res.status).toBe(200);
    expect(res.body.summary).toEqual({
      totalProjects: 2,
      pendingInvitations: 1,
      myTasks: {
        total: 3,
        pending: 1,
        inProgress: 1,
        completed: 1,
        overdue: 1,
      },
      workspaceTasks: {
        pending: 2,
        inProgress: 1,
        completed: 1,
      },
    });

    // Solo incluye tareas no completadas, vencida primero
    expect(res.body.myAssignedTasks).toHaveLength(2);
    expect(res.body.myAssignedTasks[0].title).toBe('Vencida');
    expect(res.body.myAssignedTasks[0].isOverdue).toBe(true);
    expect(res.body.myAssignedTasks[1].title).toBe('Próxima');
    expect(res.body.myAssignedTasks[1].isOverdue).toBe(false);
    expect(res.body.projectsSummary).toHaveLength(2);
  });
});

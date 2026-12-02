import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { AppError } from '../src/middlewares/errorHandler.js';
import type { AuthRepository, UserRecord } from '../src/modules/auth/auth.types.js';
import type { ProjectRole } from '../src/modules/projects/projects.types.js';
import type { TaskRealtimeEvent } from '../src/modules/tasks/tasks.service.js';
import type {
  TaskAssigneeInfo,
  TaskFilters,
  TaskHistoryAction,
  TaskHistoryEntryView,
  TaskNotificationRecord,
  TaskPriority,
  TasksRepository,
  TaskStatus,
  TaskView,
} from '../src/modules/tasks/tasks.types.js';

/** Almacén en memoria para probar Tareas, Permisos, Filtros y Auditoría. */
class InMemoryTasksStore implements AuthRepository, TasksRepository {
  public readonly users: UserRecord[] = [];
  public readonly projects: Array<{
    id: string;
    name: string;
    ownerId: string;
  }> = [];
  public readonly members: Array<{
    projectId: string;
    userId: string;
    role: ProjectRole;
  }> = [];
  public readonly tasks: Array<{
    id: string;
    projectId: string;
    title: string;
    description: string | null;
    status: TaskStatus;
    priority: TaskPriority;
    position: number;
    dueDate: string | null;
    assigneeId: string | null;
    createdBy: string;
    createdAt: string;
    updatedAt: string;
  }> = [];
  public readonly history: TaskHistoryEntryView[] = [];
  public readonly notifications: TaskNotificationRecord[] = [];

  async createUserWithLimitCheck(input: {
    name: string;
    email: string;
    passwordHash: string;
    maxUsers: number;
  }): Promise<UserRecord> {
    if (this.users.length >= input.maxUsers) {
      throw new AppError(403, 'USER_LIMIT_REACHED', 'Límite alcanzado.');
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

  async getProjectContext(projectId: string, userId: string) {
    const project = this.projects.find((p) => p.id === projectId);
    if (!project) {
      return { exists: false, ownerId: null, projectName: null, role: null };
    }
    const member = this.members.find(
      (m) => m.projectId === projectId && m.userId === userId,
    );
    return {
      exists: true,
      ownerId: project.ownerId,
      projectName: project.name,
      role: member?.role ?? null,
    };
  }

  async isProjectMember(projectId: string, userId: string) {
    return this.members.some(
      (m) => m.projectId === projectId && m.userId === userId,
    );
  }

  async findUserSummary(userId: string): Promise<TaskAssigneeInfo | null> {
    const u = this.users.find((x) => x.id === userId);
    return u ? { id: u.id, name: u.name, email: u.email } : null;
  }

  private toTaskView(t: (typeof this.tasks)[number]): TaskView {
    const assignee = t.assigneeId
      ? this.users.find((u) => u.id === t.assigneeId)
      : undefined;
    return {
      ...t,
      assignee: assignee
        ? { id: assignee.id, name: assignee.name, email: assignee.email }
        : null,
    };
  }

  async listTasks(projectId: string, filters: TaskFilters) {
    return this.tasks
      .filter((t) => t.projectId === projectId)
      .filter((t) => !filters.status || t.status === filters.status)
      .filter((t) => !filters.priority || t.priority === filters.priority)
      .filter((t) => {
        if (!filters.assigneeId) return true;
        if (filters.assigneeId === 'unassigned') return t.assigneeId === null;
        return t.assigneeId === filters.assigneeId;
      })
      .sort((a, b) => a.position - b.position)
      .map((t) => this.toTaskView(t));
  }

  async findTaskById(taskId: string) {
    const t = this.tasks.find((x) => x.id === taskId);
    return t ? this.toTaskView(t) : null;
  }

  async getNextPosition(projectId: string, status: TaskStatus) {
    const positions = this.tasks
      .filter((t) => t.projectId === projectId && t.status === status)
      .map((t) => t.position);
    return positions.length ? Math.max(...positions) + 1 : 0;
  }

  private pushHistory(input: {
    projectId: string;
    taskId: string | null;
    taskTitle: string;
    actorId: string;
    action: TaskHistoryAction;
    changes: Record<string, unknown>;
  }): TaskHistoryEntryView {
    const actor = this.users.find((u) => u.id === input.actorId);
    const entry: TaskHistoryEntryView = {
      id: randomUUID(),
      projectId: input.projectId,
      taskId: input.taskId,
      taskTitle: input.taskTitle,
      actorId: input.actorId,
      actorName: actor?.name ?? 'Usuario',
      action: input.action,
      changes: input.changes,
      createdAt: new Date().toISOString(),
    };
    this.history.unshift(entry);
    return entry;
  }

  async createTaskWithHistory(input: Parameters<TasksRepository['createTaskWithHistory']>[0]) {
    const now = new Date().toISOString();
    const task = {
      id: randomUUID(),
      projectId: input.projectId,
      title: input.title,
      description: input.description,
      status: input.status,
      priority: input.priority,
      position: input.position,
      dueDate: input.dueDate,
      assigneeId: input.assigneeId,
      createdBy: input.createdBy,
      createdAt: now,
      updatedAt: now,
    };
    this.tasks.push(task);

    const historyEntries = input.historyEntries.map((h) =>
      this.pushHistory({
        projectId: input.projectId,
        taskId: task.id,
        taskTitle: input.title,
        actorId: input.createdBy,
        action: h.action,
        changes: h.changes,
      }),
    );

    let notification: TaskNotificationRecord | undefined;
    if (input.notification) {
      notification = {
        id: randomUUID(),
        userId: input.notification.userId,
        type: input.notification.type,
        message: input.notification.message,
        projectId: input.projectId,
        referenceId: task.id,
        isRead: false,
        createdAt: now,
      };
      this.notifications.push(notification);
    }

    return {
      task: this.toTaskView(task),
      historyEntries,
      notification,
    };
  }

  async updateTaskWithHistory(input: Parameters<TasksRepository['updateTaskWithHistory']>[0]) {
    const task = this.tasks.find((t) => t.id === input.taskId)!;
    Object.assign(task, input.patch, { updatedAt: new Date().toISOString() });

    const historyEntries = input.historyEntries.map((h) =>
      this.pushHistory({
        projectId: input.projectId,
        taskId: task.id,
        taskTitle: h.taskTitle,
        actorId: input.actorId,
        action: h.action,
        changes: h.changes,
      }),
    );

    const notifications = input.notifications.map((n) => {
      const rec: TaskNotificationRecord = {
        id: randomUUID(),
        userId: n.userId,
        type: n.type,
        message: n.message,
        projectId: input.projectId,
        referenceId: task.id,
        isRead: false,
        createdAt: new Date().toISOString(),
      };
      this.notifications.push(rec);
      return rec;
    });

    return {
      task: this.toTaskView(task),
      historyEntries,
      notifications,
    };
  }

  async deleteTaskWithHistory(input: Parameters<TasksRepository['deleteTaskWithHistory']>[0]) {
    const historyEntry = this.pushHistory({
      projectId: input.projectId,
      taskId: null,
      taskTitle: input.taskTitle,
      actorId: input.actorId,
      action: 'deleted',
      changes: { deletedTitle: input.taskTitle },
    });
    const idx = this.tasks.findIndex((t) => t.id === input.taskId);
    if (idx !== -1) this.tasks.splice(idx, 1);
    return { historyEntry };
  }

  async listProjectHistory(projectId: string) {
    return this.history.filter((h) => h.projectId === projectId);
  }

  async listTaskHistory(taskId: string) {
    return this.history.filter((h) => h.taskId === taskId);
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

function setupContext() {
  const store = new InMemoryTasksStore();
  const realtimeEvents: TaskRealtimeEvent[] = [];
  const emittedNotifications: TaskNotificationRecord[] = [];
  const app = createApp({
    checkDb: async () => true,
    authRepository: store,
    tasksRepository: store,
    jwtSecret: 'test-secret-no-real',
    onTaskRealtimeEvent: (e) => realtimeEvents.push(e),
    onTaskNotification: (n) => emittedNotifications.push(n),
  });
  return { app, store, realtimeEvents, emittedNotifications };
}

describe('Módulo de Tareas, Filtros y Auditoría (/api/projects/:id/tasks, /api/tasks)', () => {
  it('aplica permisos estrictos para owner, usuario asignado y otros miembros', async () => {
    const { app, store, realtimeEvents, emittedNotifications } = setupContext();
    const owner = await registerUser(app, 'Owner', 'owner@ejemplo.com');
    const assignee = await registerUser(app, 'Asignado', 'asignado@ejemplo.com');
    const otherMember = await registerUser(app, 'Otro', 'otro@ejemplo.com');
    const outsider = await registerUser(app, 'Ajeno', 'ajeno@ejemplo.com');

    const projectId = randomUUID();
    store.projects.push({ id: projectId, name: 'Proyecto Tareas', ownerId: owner.user.id });
    store.members.push(
      { projectId, userId: owner.user.id, role: 'owner' },
      { projectId, userId: assignee.user.id, role: 'member' },
      { projectId, userId: otherMember.user.id, role: 'member' },
    );

    // Miembro no puede crear tareas -> 403
    const memberCreate = await request(app)
      .post(`/api/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${assignee.token}`)
      .send({ title: 'No permitida' });
    expect(memberCreate.status).toBe(403);

    // No se puede asignar a alguien fuera del proyecto -> 400
    const badAssignee = await request(app)
      .post(`/api/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ title: 'Tarea inválida', assigneeId: outsider.user.id });
    expect(badAssignee.status).toBe(400);
    expect(badAssignee.body.error.code).toBe('INVALID_ASSIGNEE');

    // Owner crea tarea asignada -> 201 + notificación + eventos tiempo real
    const created = await request(app)
      .post(`/api/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        title: 'Diseñar API',
        priority: 'high',
        assigneeId: assignee.user.id,
      });
    expect(created.status).toBe(201);
    const taskId = created.body.task.id as string;
    expect(emittedNotifications).toHaveLength(1);
    expect(emittedNotifications[0].type).toBe('task_assigned');
    expect(realtimeEvents.some((e) => e.type === 'task:created')).toBe(true);

    // Otro miembro (no asignado) no puede editar ni mover -> 403
    const otherEdit = await request(app)
      .patch(`/api/tasks/${taskId}`)
      .set('Authorization', `Bearer ${otherMember.token}`)
      .send({ title: 'Intento' });
    expect(otherEdit.status).toBe(403);

    const otherMove = await request(app)
      .patch(`/api/tasks/${taskId}/move`)
      .set('Authorization', `Bearer ${otherMember.token}`)
      .send({ status: 'in_progress' });
    expect(otherMove.status).toBe(403);

    // Usuario asignado SÍ puede editar y mover su tarea, pero NO reasignarla ni eliminarla
    const assigneeEdit = await request(app)
      .patch(`/api/tasks/${taskId}`)
      .set('Authorization', `Bearer ${assignee.token}`)
      .send({ description: 'Avance inicial' });
    expect(assigneeEdit.status).toBe(200);
    expect(assigneeEdit.body.task.description).toBe('Avance inicial');

    const assigneeReassign = await request(app)
      .patch(`/api/tasks/${taskId}`)
      .set('Authorization', `Bearer ${assignee.token}`)
      .send({ assigneeId: otherMember.user.id });
    expect(assigneeReassign.status).toBe(403);

    const assigneeMove = await request(app)
      .patch(`/api/tasks/${taskId}/move`)
      .set('Authorization', `Bearer ${assignee.token}`)
      .send({ status: 'in_progress' });
    expect(assigneeMove.status).toBe(200);
    expect(assigneeMove.body.task.status).toBe('in_progress');
    expect(realtimeEvents.some((e) => e.type === 'task:moved')).toBe(true);
    expect(emittedNotifications.some((n) => n.type === 'task_moved' && n.userId === owner.user.id)).toBe(true);

    const assigneeDelete = await request(app)
      .delete(`/api/tasks/${taskId}`)
      .set('Authorization', `Bearer ${assignee.token}`);
    expect(assigneeDelete.status).toBe(403);

    // Otro miembro SÍ puede ver el historial completo del proyecto
    const historyBeforeDelete = await request(app)
      .get(`/api/projects/${projectId}/history`)
      .set('Authorization', `Bearer ${otherMember.token}`);
    expect(historyBeforeDelete.status).toBe(200);
    expect(historyBeforeDelete.body.history.length).toBeGreaterThanOrEqual(4);
    expect(
      historyBeforeDelete.body.history.some(
        (h: TaskHistoryEntryView) =>
          h.action === 'status_changed' && h.actorId === assignee.user.id,
      ),
    ).toBe(true);

    // Owner elimina la tarea y el historial del proyecto conserva el registro 'deleted'
    const ownerDelete = await request(app)
      .delete(`/api/tasks/${taskId}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(ownerDelete.status).toBe(200);
    expect(realtimeEvents.some((e) => e.type === 'task:deleted')).toBe(true);

    const historyAfterDelete = await request(app)
      .get(`/api/projects/${projectId}/history`)
      .set('Authorization', `Bearer ${otherMember.token}`);
    expect(
      historyAfterDelete.body.history.some(
        (h: TaskHistoryEntryView) =>
          h.action === 'deleted' && h.taskTitle === 'Diseñar API',
      ),
    ).toBe(true);
  });

  it('filtra tareas por status, priority y assigneeId (incluyendo unassigned)', async () => {
    const { app, store } = setupContext();
    const owner = await registerUser(app, 'Owner', 'owner@ejemplo.com');
    const member = await registerUser(app, 'Member', 'member@ejemplo.com');

    const projectId = randomUUID();
    store.projects.push({ id: projectId, name: 'Filtros', ownerId: owner.user.id });
    store.members.push(
      { projectId, userId: owner.user.id, role: 'owner' },
      { projectId, userId: member.user.id, role: 'member' },
    );

    await request(app)
      .post(`/api/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        title: 'T1',
        status: 'pending',
        priority: 'high',
        assigneeId: member.user.id,
      });

    await request(app)
      .post(`/api/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        title: 'T2',
        status: 'completed',
        priority: 'low',
      });

    const byStatus = await request(app)
      .get(`/api/projects/${projectId}/tasks?status=completed`)
      .set('Authorization', `Bearer ${member.token}`);
    expect(byStatus.status).toBe(200);
    expect(byStatus.body.tasks).toHaveLength(1);
    expect(byStatus.body.tasks[0].title).toBe('T2');

    const byPriorityAndAssignee = await request(app)
      .get(
        `/api/projects/${projectId}/tasks?priority=high&assigneeId=${member.user.id}`,
      )
      .set('Authorization', `Bearer ${member.token}`);
    expect(byPriorityAndAssignee.body.tasks).toHaveLength(1);
    expect(byPriorityAndAssignee.body.tasks[0].title).toBe('T1');

    const unassigned = await request(app)
      .get(`/api/projects/${projectId}/tasks?assigneeId=unassigned`)
      .set('Authorization', `Bearer ${member.token}`);
    expect(unassigned.body.tasks).toHaveLength(1);
    expect(unassigned.body.tasks[0].title).toBe('T2');
  });
});

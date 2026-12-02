import http from 'node:http';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { io as ioClient, type Socket } from 'socket.io-client';
import type { Server as SocketIOServer } from 'socket.io';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { AppError } from '../src/middlewares/errorHandler.js';
import { AuthService } from '../src/modules/auth/auth.service.js';
import type { AuthRepository, UserRecord } from '../src/modules/auth/auth.types.js';
import type { ProjectRole } from '../src/modules/projects/projects.types.js';
import type {
  TaskHistoryAction,
  TaskHistoryEntryView,
  TaskNotificationRecord,
  TaskPriority,
  TasksRepository,
  TaskStatus,
  TaskView,
} from '../src/modules/tasks/tasks.types.js';
import {
  emitRealtimeNotification,
  emitTaskRealtimeEvent,
  setupSocketServer,
} from '../src/realtime/socket.js';

class InMemoryRealtimeStore implements AuthRepository, TasksRepository {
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

  async findUserSummary(userId: string) {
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

  async listTasks(projectId: string) {
    return this.tasks
      .filter((t) => t.projectId === projectId)
      .map((t) => this.toTaskView(t));
  }
  async findTaskById(taskId: string) {
    const t = this.tasks.find((x) => x.id === taskId);
    return t ? this.toTaskView(t) : null;
  }
  async getNextPosition() {
    return 0;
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
    const historyEntries: TaskHistoryEntryView[] = input.historyEntries.map(
      (h) => ({
        id: randomUUID(),
        projectId: input.projectId,
        taskId: task.id,
        taskTitle: input.title,
        actorId: input.createdBy,
        actorName: 'Owner',
        action: h.action,
        changes: h.changes,
        createdAt: now,
      }),
    );
    return { task: this.toTaskView(task), historyEntries };
  }

  async updateTaskWithHistory(input: Parameters<TasksRepository['updateTaskWithHistory']>[0]) {
    const task = this.tasks.find((t) => t.id === input.taskId)!;
    Object.assign(task, input.patch, { updatedAt: new Date().toISOString() });
    const now = new Date().toISOString();
    const historyEntries: TaskHistoryEntryView[] = input.historyEntries.map(
      (h) => ({
        id: randomUUID(),
        projectId: input.projectId,
        taskId: task.id,
        taskTitle: h.taskTitle,
        actorId: input.actorId,
        actorName: 'Asignado',
        action: h.action as TaskHistoryAction,
        changes: h.changes,
        createdAt: now,
      }),
    );
    const notifications: TaskNotificationRecord[] = input.notifications.map(
      (n) => ({
        id: randomUUID(),
        userId: n.userId,
        type: n.type,
        message: n.message,
        projectId: input.projectId,
        referenceId: task.id,
        isRead: false,
        createdAt: now,
      }),
    );
    return { task: this.toTaskView(task), historyEntries, notifications };
  }

  async deleteTaskWithHistory() {
    throw new Error('No usado en esta prueba');
  }
  async listProjectHistory() {
    return [];
  }
  async listTaskHistory() {
    return [];
  }
}

const activeSockets: Socket[] = [];
const activeServers: Array<{ httpServer: http.Server; io: SocketIOServer }> = [];

afterEach(async () => {
  for (const s of activeSockets.splice(0)) {
    s.disconnect();
  }
  for (const srv of activeServers.splice(0)) {
    await new Promise<void>((resolve) => srv.io.close(() => resolve()));
    await new Promise<void>((resolve) => srv.httpServer.close(() => resolve()));
  }
});

describe('Tiempo Real con Socket.io', () => {
  it('rechaza conexiones sin JWT, valida membresía en project:join y transmite task:moved y notification:new', async () => {
    const store = new InMemoryRealtimeStore();
    const jwtSecret = 'realtime-test-secret';
    const authService = new AuthService(store, { jwtSecret });
    let ioRef: SocketIOServer | null = null;

    const app = createApp({
      checkDb: async () => true,
      authRepository: store,
      tasksRepository: store,
      jwtSecret,
      onTaskRealtimeEvent: (e) => {
        if (ioRef) emitTaskRealtimeEvent(ioRef, e);
      },
      onTaskNotification: (n) => {
        if (ioRef) emitRealtimeNotification(ioRef, n);
      },
    });

    const httpServer = http.createServer(app);
    const io = setupSocketServer(httpServer, {
      authService,
      isProjectMember: (pId, uId) => store.isProjectMember(pId, uId),
      corsOrigin: '*',
    });
    ioRef = io;
    activeServers.push({ httpServer, io });

    await new Promise<void>((resolve) => httpServer.listen(0, resolve));
    const port = (httpServer.address() as AddressInfo).port;
    const baseUrl = `http://localhost:${port}`;

    // Crear usuarios y proyecto
    const ownerRes = await request(app).post('/api/auth/register').send({
      name: 'Owner',
      email: 'owner@ejemplo.com',
      password: 'Password123',
    });
    const memberRes = await request(app).post('/api/auth/register').send({
      name: 'Member',
      email: 'member@ejemplo.com',
      password: 'Password123',
    });
    const outsiderRes = await request(app).post('/api/auth/register').send({
      name: 'Outsider',
      email: 'outsider@ejemplo.com',
      password: 'Password123',
    });

    const projectId = randomUUID();
    store.projects.push({
      id: projectId,
      name: 'Tiempo Real',
      ownerId: ownerRes.body.user.id,
    });
    store.members.push(
      { projectId, userId: ownerRes.body.user.id, role: 'owner' },
      { projectId, userId: memberRes.body.user.id, role: 'member' },
    );

    // 1. Conexión sin token falla con UNAUTHORIZED
    const unauthorizedError = await new Promise<string>((resolve) => {
      const badClient = ioClient(baseUrl, { transports: ['websocket'] });
      activeSockets.push(badClient);
      badClient.on('connect_error', (err) => resolve(err.message));
    });
    expect(unauthorizedError).toBe('UNAUTHORIZED');

    // 2. Conectar owner y outsider
    const ownerSocket = ioClient(baseUrl, {
      auth: { token: ownerRes.body.token },
      transports: ['websocket'],
    });
    const outsiderSocket = ioClient(baseUrl, {
      auth: { token: outsiderRes.body.token },
      transports: ['websocket'],
    });
    activeSockets.push(ownerSocket, outsiderSocket);

    await Promise.all([
      new Promise<void>((resolve) => ownerSocket.on('connect', () => resolve())),
      new Promise<void>((resolve) =>
        outsiderSocket.on('connect', () => resolve()),
      ),
    ]);

    const outsiderJoin = await new Promise<{ ok: boolean; error?: string }>(
      (resolve) => {
        outsiderSocket.emit('project:join', { projectId }, resolve);
      },
    );
    expect(outsiderJoin.ok).toBe(false);
    expect(outsiderJoin.error).toBe('FORBIDDEN');

    const ownerJoin = await new Promise<{ ok: boolean; error?: string }>(
      (resolve) => {
        ownerSocket.emit('project:join', { projectId }, resolve);
      },
    );
    expect(ownerJoin.ok).toBe(true);

    // 3. Crear tarea asignada al miembro y luego moverla como miembro -> owner recibe task:moved y notification:new
    const createdTask = await request(app)
      .post(`/api/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${ownerRes.body.token}`)
      .send({ title: 'Mover en vivo', assigneeId: memberRes.body.user.id });

    const movedPromise = new Promise<{ taskId: string; status: string }>(
      (resolve) => {
        ownerSocket.once('task:moved', resolve);
      },
    );
    const notifPromise = new Promise<{
      notification: { type: string; userId: string };
    }>((resolve) => {
      ownerSocket.once('notification:new', resolve);
    });

    await request(app)
      .patch(`/api/tasks/${createdTask.body.task.id}/move`)
      .set('Authorization', `Bearer ${memberRes.body.token}`)
      .send({ status: 'in_progress' });

    const movedPayload = await movedPromise;
    const notifPayload = await notifPromise;

    expect(movedPayload.taskId).toBe(createdTask.body.task.id);
    expect(movedPayload.status).toBe('in_progress');
    expect(notifPayload.notification.type).toBe('task_moved');
    expect(notifPayload.notification.userId).toBe(ownerRes.body.user.id);
  });
});

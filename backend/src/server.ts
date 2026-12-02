import http from 'node:http';
import type { Server as SocketIOServer } from 'socket.io';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { PgAuthRepository } from './modules/auth/auth.repository.js';
import { AuthService } from './modules/auth/auth.service.js';
import { PgTasksRepository } from './modules/tasks/tasks.repository.js';
import {
  emitRealtimeNotification,
  emitTaskRealtimeEvent,
  setupSocketServer,
} from './realtime/socket.js';

const authService = new AuthService(new PgAuthRepository());
const tasksRepo = new PgTasksRepository();

let ioInstance: SocketIOServer | null = null;

const app = createApp({
  onProjectNotification: (notification) => {
    if (ioInstance) emitRealtimeNotification(ioInstance, notification);
  },
  onTaskNotification: (notification) => {
    if (ioInstance) emitRealtimeNotification(ioInstance, notification);
  },
  onTaskRealtimeEvent: (event) => {
    if (ioInstance) emitTaskRealtimeEvent(ioInstance, event);
  },
});

const httpServer = http.createServer(app);

export const io = setupSocketServer(httpServer, {
  authService,
  isProjectMember: (projectId, userId) =>
    tasksRepo.isProjectMember(projectId, userId),
  corsOrigin: env.corsOrigin,
});
ioInstance = io;

httpServer.listen(env.port, () => {
  console.log(`Servidor TaskTracker escuchando en http://localhost:${env.port}`);
});

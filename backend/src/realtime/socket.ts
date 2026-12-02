import type { Server as HttpServer } from 'node:http';
import { Server as SocketIOServer } from 'socket.io';
import type { AuthService } from '../modules/auth/auth.service.js';
import type { CreatedNotificationRecord } from '../modules/projects/projects.types.js';
import type { TaskRealtimeEvent } from '../modules/tasks/tasks.service.js';
import type { TaskNotificationRecord } from '../modules/tasks/tasks.types.js';
import { isValidUuid } from '../utils/validation.js';

export interface SocketServerDependencies {
  authService: AuthService;
  isProjectMember: (projectId: string, userId: string) => Promise<boolean>;
  corsOrigin: string;
}

/** Configura Socket.io con autenticación JWT y salas por proyecto y usuario. */
export function setupSocketServer(
  httpServer: HttpServer,
  deps: SocketServerDependencies,
): SocketIOServer {
  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: deps.corsOrigin,
      credentials: true,
    },
  });

  io.use((socket, next) => {
    const authToken =
      typeof socket.handshake.auth?.token === 'string'
        ? socket.handshake.auth.token
        : '';
    const header = socket.handshake.headers.authorization;
    const bearerToken =
      typeof header === 'string' && header.startsWith('Bearer ')
        ? header.slice('Bearer '.length).trim()
        : '';

    const token = authToken || bearerToken;
    if (!token) {
      next(new Error('UNAUTHORIZED'));
      return;
    }

    try {
      const payload = deps.authService.verifyToken(token);
      socket.data.userId = payload.sub;
      next();
    } catch {
      next(new Error('UNAUTHORIZED'));
    }
  });

  io.on('connection', (socket) => {
    const userId = socket.data.userId as string;
    void socket.join(`user:${userId}`);

    socket.on(
      'project:join',
      async (
        payload: { projectId?: unknown } | undefined,
        ack?: (res: { ok: boolean; error?: string }) => void,
      ) => {
        const projectId = payload?.projectId;
        if (!isValidUuid(projectId)) {
          ack?.({ ok: false, error: 'VALIDATION_ERROR' });
          return;
        }

        try {
          const allowed = await deps.isProjectMember(projectId, userId);
          if (!allowed) {
            ack?.({ ok: false, error: 'FORBIDDEN' });
            return;
          }
          await socket.join(`project:${projectId}`);
          ack?.({ ok: true });
        } catch {
          ack?.({ ok: false, error: 'INTERNAL_SERVER_ERROR' });
        }
      },
    );

    socket.on(
      'project:leave',
      async (payload: { projectId?: unknown } | undefined) => {
        if (isValidUuid(payload?.projectId)) {
          await socket.leave(`project:${payload.projectId}`);
        }
      },
    );
  });

  return io;
}

/** Emite un evento en tiempo real de tareas/historial a la sala del proyecto. */
export function emitTaskRealtimeEvent(
  io: SocketIOServer,
  event: TaskRealtimeEvent,
): void {
  io.to(`project:${event.projectId}`).emit(event.type, event.payload);
}

/** Emite una notificación in-app en vivo al usuario destinatario. */
export function emitRealtimeNotification(
  io: SocketIOServer,
  notification: CreatedNotificationRecord | TaskNotificationRecord,
): void {
  io.to(`user:${notification.userId}`).emit('notification:new', {
    notification,
  });
}

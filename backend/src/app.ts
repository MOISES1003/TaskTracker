import cors from 'cors';
import express, { type Express } from 'express';
import { env } from './config/env.js';
import { checkDatabaseConnection } from './db/pool.js';
import { errorHandler, notFoundHandler } from './middlewares/errorHandler.js';
import { createRequireAuth } from './modules/auth/auth.middleware.js';
import { PgAuthRepository } from './modules/auth/auth.repository.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import { AuthService } from './modules/auth/auth.service.js';
import type { AuthRepository } from './modules/auth/auth.types.js';
import { PgDashboardRepository } from './modules/dashboard/dashboard.repository.js';
import { createDashboardRouter } from './modules/dashboard/dashboard.routes.js';
import { DashboardService } from './modules/dashboard/dashboard.service.js';
import type { DashboardRepository } from './modules/dashboard/dashboard.types.js';
import { PgNotificationsRepository } from './modules/notifications/notifications.repository.js';
import { createNotificationsRouter } from './modules/notifications/notifications.routes.js';
import { NotificationsService } from './modules/notifications/notifications.service.js';
import type { NotificationsRepository } from './modules/notifications/notifications.types.js';
import { PgProjectsRepository } from './modules/projects/projects.repository.js';
import {
  createInvitationsRouter,
  createProjectsRouter,
} from './modules/projects/projects.routes.js';
import { ProjectsService } from './modules/projects/projects.service.js';
import type {
  CreatedNotificationRecord,
  ProjectsRepository,
} from './modules/projects/projects.types.js';
import { PgTasksRepository } from './modules/tasks/tasks.repository.js';
import {
  createProjectTasksRouter,
  createTasksRouter,
} from './modules/tasks/tasks.routes.js';
import {
  TasksService,
  type TaskRealtimeEvent,
} from './modules/tasks/tasks.service.js';
import type {
  TaskNotificationRecord,
  TasksRepository,
} from './modules/tasks/tasks.types.js';

export interface AppDependencies {
  checkDb?: () => Promise<boolean>;
  authRepository?: AuthRepository;
  projectsRepository?: ProjectsRepository;
  tasksRepository?: TasksRepository;
  notificationsRepository?: NotificationsRepository;
  dashboardRepository?: DashboardRepository;
  jwtSecret?: string;
  onProjectNotification?: (notification: CreatedNotificationRecord) => void;
  onTaskRealtimeEvent?: (event: TaskRealtimeEvent) => void;
  onTaskNotification?: (notification: TaskNotificationRecord) => void;
}

/** Construye la aplicación Express con dependencias inyectables para facilitar pruebas. */
export function createApp(deps: AppDependencies = {}): Express {
  const app = express();
  const checkDb = deps.checkDb ?? checkDatabaseConnection;
  const authService = new AuthService(
    deps.authRepository ?? new PgAuthRepository(),
    { jwtSecret: deps.jwtSecret },
  );
  const projectsService = new ProjectsService(
    deps.projectsRepository ?? new PgProjectsRepository(),
    { onNotificationCreated: deps.onProjectNotification },
  );
  const tasksService = new TasksService(
    deps.tasksRepository ?? new PgTasksRepository(),
    {
      onRealtimeEvent: deps.onTaskRealtimeEvent,
      onNotificationCreated: deps.onTaskNotification,
    },
  );
  const notificationsService = new NotificationsService(
    deps.notificationsRepository ?? new PgNotificationsRepository(),
  );
  const dashboardService = new DashboardService(
    deps.dashboardRepository ?? new PgDashboardRepository(),
  );
  const requireAuth = createRequireAuth(authService);

  app.use(
    cors({
      origin: env.corsOrigin,
      credentials: true,
    }),
  );
  app.use(express.json());

  // Endpoint de verificación de estado de la API y la base de datos
  app.get('/api/health', async (_req, res) => {
    try {
      const connected = await checkDb();
      if (!connected) {
        res.status(503).json({
          status: 'degraded',
          database: 'disconnected',
          message: 'No se pudo verificar la conexión a la base de datos.',
        });
        return;
      }

      res.status(200).json({
        status: 'ok',
        database: 'connected',
      });
    } catch {
      res.status(503).json({
        status: 'degraded',
        database: 'disconnected',
        message: 'Error al conectar con la base de datos.',
      });
    }
  });

  app.use('/api/auth', createAuthRouter(authService, requireAuth));
  app.use('/api/projects', createProjectsRouter(projectsService, requireAuth));
  app.use(
    '/api/projects',
    createProjectTasksRouter(tasksService, requireAuth),
  );
  app.use('/api/tasks', createTasksRouter(tasksService, requireAuth));
  app.use(
    '/api/invitations',
    createInvitationsRouter(projectsService, requireAuth),
  );
  app.use(
    '/api/notifications',
    createNotificationsRouter(notificationsService, requireAuth),
  );
  app.use(
    '/api/dashboard',
    createDashboardRouter(dashboardService, requireAuth),
  );

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

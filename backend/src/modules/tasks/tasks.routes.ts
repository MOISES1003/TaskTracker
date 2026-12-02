import { Router, type RequestHandler } from 'express';
import type { TasksService } from './tasks.service.js';

/** Rutas de tareas e historial anidadas bajo /api/projects/:projectId. */
export function createProjectTasksRouter(
  tasksService: TasksService,
  requireAuth: RequestHandler,
): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/:projectId/tasks', async (req, res, next) => {
    try {
      const result = await tasksService.listTasks(
        req.params.projectId,
        req.authUser!.sub,
        {
          status: req.query.status,
          priority: req.query.priority,
          assigneeId: req.query.assigneeId,
        },
      );
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.post('/:projectId/tasks', async (req, res, next) => {
    try {
      const result = await tasksService.createTask(
        req.params.projectId,
        req.authUser!.sub,
        req.body ?? {},
      );
      res.status(201).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.get('/:projectId/history', async (req, res, next) => {
    try {
      const result = await tasksService.listProjectHistory(
        req.params.projectId,
        req.authUser!.sub,
      );
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  return router;
}

/** Rutas directas de tareas (/api/tasks). */
export function createTasksRouter(
  tasksService: TasksService,
  requireAuth: RequestHandler,
): Router {
  const router = Router();
  router.use(requireAuth);

  router.patch('/:taskId', async (req, res, next) => {
    try {
      const result = await tasksService.updateTask(
        req.params.taskId,
        req.authUser!.sub,
        req.body ?? {},
      );
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.patch('/:taskId/move', async (req, res, next) => {
    try {
      const result = await tasksService.moveTask(
        req.params.taskId,
        req.authUser!.sub,
        req.body ?? {},
      );
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.delete('/:taskId', async (req, res, next) => {
    try {
      const result = await tasksService.deleteTask(
        req.params.taskId,
        req.authUser!.sub,
      );
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.get('/:taskId/history', async (req, res, next) => {
    try {
      const result = await tasksService.listTaskHistory(
        req.params.taskId,
        req.authUser!.sub,
      );
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  return router;
}

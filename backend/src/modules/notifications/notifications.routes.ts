import { Router, type RequestHandler } from 'express';
import type { NotificationsService } from './notifications.service.js';

/** Rutas REST para notificaciones in-app (/api/notifications). */
export function createNotificationsRouter(
  notificationsService: NotificationsService,
  requireAuth: RequestHandler,
): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/', async (req, res, next) => {
    try {
      const result = await notificationsService.listNotifications(
        req.authUser!.sub,
      );
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.patch('/read-all', async (req, res, next) => {
    try {
      const result = await notificationsService.markAllAsRead(
        req.authUser!.sub,
      );
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.patch('/:notificationId/read', async (req, res, next) => {
    try {
      const result = await notificationsService.markAsRead(
        req.params.notificationId,
        req.authUser!.sub,
      );
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  return router;
}

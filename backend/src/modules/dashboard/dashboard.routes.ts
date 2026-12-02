import { Router, type RequestHandler } from 'express';
import type { DashboardService } from './dashboard.service.js';

/** Ruta REST del Dashboard (/api/dashboard). */
export function createDashboardRouter(
  dashboardService: DashboardService,
  requireAuth: RequestHandler,
): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/', async (req, res, next) => {
    try {
      const result = await dashboardService.getDashboard(req.authUser!.sub);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  return router;
}

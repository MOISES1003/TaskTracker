import { Router, type RequestHandler } from 'express';
import type { AuthService } from './auth.service.js';

/** Crea el router REST del módulo de autenticación (/api/auth). */
export function createAuthRouter(
  authService: AuthService,
  requireAuth: RequestHandler,
): Router {
  const router = Router();

  router.post('/register', async (req, res, next) => {
    try {
      const result = await authService.register(req.body ?? {});
      res.status(201).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.post('/login', async (req, res, next) => {
    try {
      const result = await authService.login(req.body ?? {});
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.get('/me', requireAuth, async (req, res, next) => {
    try {
      const userId = req.authUser?.sub ?? '';
      const result = await authService.getMe(userId);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.post('/logout', requireAuth, (_req, res) => {
    res.status(200).json({ message: 'Sesión cerrada correctamente.' });
  });

  return router;
}

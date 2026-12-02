import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../middlewares/errorHandler.js';
import type { AuthService } from './auth.service.js';
import type { AuthTokenPayload } from './auth.types.js';

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthTokenPayload;
    }
  }
}

/** Middleware que exige un Bearer JWT válido en la cabecera Authorization. */
export function createRequireAuth(authService: AuthService) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      next(
        new AppError(
          401,
          'UNAUTHORIZED',
          'Debes iniciar sesión para acceder a este recurso.',
        ),
      );
      return;
    }

    const token = header.slice('Bearer '.length).trim();
    if (!token) {
      next(new AppError(401, 'UNAUTHORIZED', 'Token de sesión faltante.'));
      return;
    }

    try {
      req.authUser = authService.verifyToken(token);
      next();
    } catch (error) {
      next(error);
    }
  };
}

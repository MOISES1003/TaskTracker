import bcrypt from 'bcryptjs';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { env } from '../../config/env.js';
import { AppError } from '../../middlewares/errorHandler.js';
import type {
  AuthRepository,
  AuthTokenPayload,
  PublicUser,
  UserRecord,
} from './auth.types.js';

export const MAX_REGISTERED_USERS = 20;
const BCRYPT_ROUNDS = 10;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface AuthServiceOptions {
  jwtSecret?: string;
  jwtExpiresIn?: string;
}

function toPublicUser(user: UserRecord, includeCreatedAt = false): PublicUser {
  const base: PublicUser = {
    id: user.id,
    name: user.name,
    email: user.email,
  };
  if (includeCreatedAt) {
    base.createdAt = user.createdAt;
  }
  return base;
}

function normalizeEmail(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().toLowerCase() : '';
}

/** Servicio de negocio para registro, inicio de sesión y verificación JWT. */
export class AuthService {
  private readonly jwtSecret: string;
  private readonly jwtExpiresIn: string;

  constructor(
    private readonly repo: AuthRepository,
    options: AuthServiceOptions = {},
  ) {
    this.jwtSecret = options.jwtSecret ?? env.jwtSecret;
    this.jwtExpiresIn = options.jwtExpiresIn ?? env.jwtExpiresIn;
  }

  private getSecret(): string {
    if (!this.jwtSecret) {
      throw new AppError(
        500,
        'JWT_NOT_CONFIGURED',
        'El servidor no tiene configurado JWT_SECRET.',
      );
    }
    return this.jwtSecret;
  }

  private signToken(user: UserRecord): string {
    const payload: AuthTokenPayload = {
      sub: user.id,
      email: user.email,
    };
    return jwt.sign(payload, this.getSecret(), {
      expiresIn: this.jwtExpiresIn as SignOptions['expiresIn'],
    });
  }

  verifyToken(token: string): AuthTokenPayload {
    try {
      const decoded = jwt.verify(token, this.getSecret());
      if (
        typeof decoded !== 'object' ||
        decoded === null ||
        typeof decoded.sub !== 'string' ||
        typeof decoded.email !== 'string'
      ) {
        throw new AppError(401, 'INVALID_TOKEN', 'Token de sesión inválido.');
      }
      return { sub: decoded.sub, email: decoded.email };
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }
      throw new AppError(
        401,
        'INVALID_TOKEN',
        'Token de sesión inválido o expirado.',
      );
    }
  }

  async register(input: {
    name?: unknown;
    email?: unknown;
    password?: unknown;
  }): Promise<{ token: string; user: PublicUser }> {
    const name = typeof input.name === 'string' ? input.name.trim() : '';
    const email = normalizeEmail(input.email);
    const password = typeof input.password === 'string' ? input.password : '';

    if (name.length < 2 || name.length > 100) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'El nombre debe tener entre 2 y 100 caracteres.',
      );
    }
    if (!EMAIL_REGEX.test(email) || email.length > 255) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'Debes ingresar un correo electrónico válido.',
      );
    }
    if (password.length < 8) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'La contraseña debe tener al menos 8 caracteres.',
      );
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    const created = await this.repo.createUserWithLimitCheck({
      name,
      email,
      passwordHash,
      maxUsers: MAX_REGISTERED_USERS,
    });

    return {
      token: this.signToken(created),
      user: toPublicUser(created),
    };
  }

  async login(input: {
    email?: unknown;
    password?: unknown;
  }): Promise<{ token: string; user: PublicUser }> {
    const email = normalizeEmail(input.email);
    const password = typeof input.password === 'string' ? input.password : '';

    if (!EMAIL_REGEX.test(email) || !password) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'Debes ingresar correo electrónico y contraseña válidos.',
      );
    }

    const user = await this.repo.findByEmail(email);
    if (!user) {
      throw new AppError(
        401,
        'INVALID_CREDENTIALS',
        'Correo o contraseña incorrectos.',
      );
    }

    const validPassword = await bcrypt.compare(password, user.passwordHash);
    if (!validPassword) {
      throw new AppError(
        401,
        'INVALID_CREDENTIALS',
        'Correo o contraseña incorrectos.',
      );
    }

    return {
      token: this.signToken(user),
      user: toPublicUser(user),
    };
  }

  async getMe(userId: string): Promise<{ user: PublicUser }> {
    const user = await this.repo.findById(userId);
    if (!user) {
      throw new AppError(401, 'INVALID_TOKEN', 'Usuario no encontrado.');
    }
    return {
      user: toPublicUser(user, true),
    };
  }
}

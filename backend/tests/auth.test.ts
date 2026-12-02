import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { AppError } from '../src/middlewares/errorHandler.js';
import type { AuthRepository, UserRecord } from '../src/modules/auth/auth.types.js';

/** Repositorio en memoria para probar el módulo Auth de forma aislada. */
class InMemoryAuthRepository implements AuthRepository {
  public readonly users: UserRecord[] = [];

  async createUserWithLimitCheck(input: {
    name: string;
    email: string;
    passwordHash: string;
    maxUsers: number;
  }): Promise<UserRecord> {
    if (this.users.length >= input.maxUsers) {
      throw new AppError(
        403,
        'USER_LIMIT_REACHED',
        `Se alcanzó el límite máximo de ${input.maxUsers} usuarios registrados para esta aplicación.`,
      );
    }

    if (this.users.some((u) => u.email === input.email)) {
      throw new AppError(
        409,
        'EMAIL_ALREADY_EXISTS',
        'Ya existe una cuenta registrada con ese correo.',
      );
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

  async findByEmail(email: string): Promise<UserRecord | null> {
    return this.users.find((u) => u.email === email) ?? null;
  }

  async findById(id: string): Promise<UserRecord | null> {
    return this.users.find((u) => u.id === id) ?? null;
  }
}

function createTestApp() {
  const repo = new InMemoryAuthRepository();
  const app = createApp({
    checkDb: async () => true,
    authRepository: repo,
    jwtSecret: 'test-secret-no-real',
  });
  return { app, repo };
}

describe('Módulo Auth (/api/auth)', () => {
  it('registra hasta 20 usuarios y bloquea al usuario 21 con USER_LIMIT_REACHED', async () => {
    const { app, repo } = createTestApp();

    for (let i = 1; i <= 20; i++) {
      const res = await request(app)
        .post('/api/auth/register')
        .send({
          name: `Usuario ${i}`,
          email: `usuario${i}@ejemplo.com`,
          password: 'Password123',
        });

      expect(res.status).toBe(201);
      expect(res.body.token).toBeTruthy();
      expect(res.body.user.email).toBe(`usuario${i}@ejemplo.com`);
      expect(res.body.user.passwordHash).toBeUndefined();
    }

    expect(repo.users).toHaveLength(20);

    const overflow = await request(app).post('/api/auth/register').send({
      name: 'Usuario 21',
      email: 'usuario21@ejemplo.com',
      password: 'Password123',
    });

    expect(overflow.status).toBe(403);
    expect(overflow.body.error.code).toBe('USER_LIMIT_REACHED');
    expect(repo.users).toHaveLength(20);
  }, 20000);

  it('normaliza correo y rechaza duplicados sin exponer passwordHash', async () => {
    const { app } = createTestApp();

    const first = await request(app).post('/api/auth/register').send({
      name: 'Ana',
      email: '  Ana@Ejemplo.COM ',
      password: 'Password123',
    });
    expect(first.status).toBe(201);
    expect(first.body.user.email).toBe('ana@ejemplo.com');

    const dup = await request(app).post('/api/auth/register').send({
      name: 'Otra Ana',
      email: 'ana@ejemplo.com',
      password: 'Password123',
    });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('EMAIL_ALREADY_EXISTS');
  });

  it('valida campos obligatorios en registro', async () => {
    const { app } = createTestApp();

    const badPass = await request(app).post('/api/auth/register').send({
      name: 'Luis',
      email: 'luis@ejemplo.com',
      password: '123',
    });

    expect(badPass.status).toBe(400);
    expect(badPass.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('inicia sesión correctamente y rechaza contraseñas incorrectas con 401', async () => {
    const { app } = createTestApp();

    await request(app).post('/api/auth/register').send({
      name: 'Carlos',
      email: 'carlos@ejemplo.com',
      password: 'MiClaveSegura1',
    });

    const badLogin = await request(app).post('/api/auth/login').send({
      email: 'carlos@ejemplo.com',
      password: 'Incorrecta',
    });
    expect(badLogin.status).toBe(401);
    expect(badLogin.body.error.code).toBe('INVALID_CREDENTIALS');

    const okLogin = await request(app).post('/api/auth/login').send({
      email: 'CARLOS@ejemplo.com',
      password: 'MiClaveSegura1',
    });
    expect(okLogin.status).toBe(200);
    expect(okLogin.body.token).toBeTruthy();
    expect(okLogin.body.user.email).toBe('carlos@ejemplo.com');
  });

  it('protege /api/auth/me y /api/auth/logout con JWT', async () => {
    const { app } = createTestApp();

    const noToken = await request(app).get('/api/auth/me');
    expect(noToken.status).toBe(401);

    const registerRes = await request(app).post('/api/auth/register').send({
      name: 'Marta',
      email: 'marta@ejemplo.com',
      password: 'Password123',
    });
    const token = registerRes.body.token as string;

    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.user.email).toBe('marta@ejemplo.com');
    expect(meRes.body.user.createdAt).toBeTruthy();
    expect(meRes.body.user.passwordHash).toBeUndefined();

    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${token}`);
    expect(logoutRes.status).toBe(200);
  });
});

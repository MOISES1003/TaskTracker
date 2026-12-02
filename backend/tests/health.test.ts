import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';

describe('GET /api/health', () => {
  it('responde 200 cuando la base de datos está conectada', async () => {
    const app = createApp({
      checkDb: async () => true,
    });

    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      status: 'ok',
      database: 'connected',
    });
  });

  it('responde 503 cuando no hay conexión a la base de datos', async () => {
    const app = createApp({
      checkDb: async () => false,
    });

    const res = await request(app).get('/api/health');

    expect(res.status).toBe(503);
    expect(res.body.status).toBe('degraded');
    expect(res.body.database).toBe('disconnected');
  });

  it('responde 404 para rutas inexistentes', async () => {
    const app = createApp({
      checkDb: async () => true,
    });

    const res = await request(app).get('/api/ruta-que-no-existe');

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});

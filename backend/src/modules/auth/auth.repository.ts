import type { Pool } from 'pg';
import { getPool } from '../../db/pool.js';
import { AppError } from '../../middlewares/errorHandler.js';
import type { AuthRepository, UserRecord } from './auth.types.js';

interface UserRow {
  id: string;
  name: string;
  email: string;
  password_hash: string;
  created_at: Date | string;
}

function mapRowToUser(row: UserRow): UserRecord {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    passwordHash: row.password_hash,
    createdAt:
      row.created_at instanceof Date
        ? row.created_at.toISOString()
        : new Date(row.created_at).toISOString(),
  };
}

/** Implementación PostgreSQL (Neon) del repositorio de autenticación. */
export class PgAuthRepository implements AuthRepository {
  constructor(private readonly poolProvider: () => Pool = getPool) {}

  async createUserWithLimitCheck(input: {
    name: string;
    email: string;
    passwordHash: string;
    maxUsers: number;
  }): Promise<UserRecord> {
    const client = await this.poolProvider().connect();
    try {
      await client.query('BEGIN');
      // Bloqueo transaccional para evitar que registros concurrentes superen el tope de 20 usuarios
      await client.query('SELECT pg_advisory_xact_lock(20261202)');

      const countResult = await client.query<{ total: number }>(
        'SELECT COUNT(*)::int AS total FROM users',
      );
      if ((countResult.rows[0]?.total ?? 0) >= input.maxUsers) {
        throw new AppError(
          403,
          'USER_LIMIT_REACHED',
          `Se alcanzó el límite máximo de ${input.maxUsers} usuarios registrados para esta aplicación.`,
        );
      }

      const existing = await client.query<{ id: string }>(
        'SELECT id FROM users WHERE email = $1',
        [input.email],
      );
      if (existing.rows.length > 0) {
        throw new AppError(
          409,
          'EMAIL_ALREADY_EXISTS',
          'Ya existe una cuenta registrada con ese correo.',
        );
      }

      const inserted = await client.query<UserRow>(
        `INSERT INTO users (name, email, password_hash)
         VALUES ($1, $2, $3)
         RETURNING id, name, email, password_hash, created_at`,
        [input.name, input.email, input.passwordHash],
      );

      await client.query('COMMIT');
      return mapRowToUser(inserted.rows[0]);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async findByEmail(email: string): Promise<UserRecord | null> {
    const result = await this.poolProvider().query<UserRow>(
      `SELECT id, name, email, password_hash, created_at
       FROM users
       WHERE email = $1`,
      [email],
    );
    return result.rows[0] ? mapRowToUser(result.rows[0]) : null;
  }

  async findById(id: string): Promise<UserRecord | null> {
    const result = await this.poolProvider().query<UserRow>(
      `SELECT id, name, email, password_hash, created_at
       FROM users
       WHERE id = $1`,
      [id],
    );
    return result.rows[0] ? mapRowToUser(result.rows[0]) : null;
  }
}

import { Pool } from 'pg';
import { env } from '../config/env.js';

let poolInstance: Pool | null = null;

/** Determina si la cadena apunta a localhost para evitar exigir SSL en entornos locales. */
function isLocalDatabase(connectionString: string): boolean {
  return (
    connectionString.includes('localhost') ||
    connectionString.includes('127.0.0.1')
  );
}

/** Obtiene o inicializa el pool de conexiones a PostgreSQL (Neon). */
export function getPool(): Pool {
  if (poolInstance) {
    return poolInstance;
  }

  if (!env.databaseUrl) {
    throw new Error('DATABASE_URL no está configurada en las variables de entorno.');
  }

  poolInstance = new Pool({
    connectionString: env.databaseUrl,
    // Neon requiere SSL en conexiones remotas
    ssl: isLocalDatabase(env.databaseUrl)
      ? false
      : { rejectUnauthorized: false },
  });

  return poolInstance;
}

/** Verifica la conectividad básica contra PostgreSQL ejecutando SELECT 1. */
export async function checkDatabaseConnection(): Promise<boolean> {
  if (!env.databaseUrl) {
    return false;
  }

  const pool = getPool();
  await pool.query('SELECT 1');
  return true;
}

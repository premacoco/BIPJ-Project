import { Pool } from 'pg';

const DATABASE_NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;

/**
 * Extract safe, non-secret connection details from a PostgreSQL URL.
 * Passwords and query credentials are intentionally excluded.
 */
export function parseDatabaseTarget(databaseUrl) {
  const raw = String(databaseUrl ?? '').trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (!['postgres:', 'postgresql:'].includes(parsed.protocol)) return null;
    const database = decodeURIComponent(parsed.pathname.replace(/^\/+/, ''));
    if (!database) return null;
    return {
      host: parsed.hostname || 'localhost',
      port: parsed.port ? Number(parsed.port) : 5432,
      database
    };
  } catch {
    return null;
  }
}

export function isValidDatabaseName(name) {
  return DATABASE_NAME_PATTERN.test(String(name ?? ''));
}

/**
 * Create a lazy PostgreSQL connection helper backed by pg.Pool.
 * No connection is opened until query() or checkConnection() is called,
 * so the in-memory preview and automated tests work without a live database.
 */
export function createDatabase({ env = process.env, PoolClass = Pool } = {}) {
  let pool = null;

  function connectionString() {
    return String(env.DATABASE_URL ?? '').trim();
  }

  function isConfigured() {
    return Boolean(connectionString());
  }

  function target() {
    return parseDatabaseTarget(connectionString());
  }

  function getPool() {
    const url = connectionString();
    if (!url) {
      const error = new Error('PostgreSQL is not configured. Set DATABASE_URL in backend/.env.');
      error.code = 'DB_NOT_CONFIGURED';
      throw error;
    }
    if (!pool) {
      pool = new PoolClass({
        connectionString: url,
        connectionTimeoutMillis: 5000,
        idleTimeoutMillis: 30000
      });
    }
    return pool;
  }

  async function query(text, params = []) {
    return getPool().query(text, params);
  }

  async function checkConnection() {
    if (!isConfigured()) {
      return {
        configured: false,
        connected: false,
        message: 'DATABASE_URL is not set. Running in in-memory preview mode.'
      };
    }

    const info = target();
    if (!info) {
      return {
        configured: true,
        connected: false,
        message: 'DATABASE_URL is not a valid PostgreSQL connection string.'
      };
    }

    try {
      const result = await query(`
        SELECT
          current_database() AS database,
          COUNT(table_name)::int AS table_count
        FROM information_schema.tables
        WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
      `);
      const row = result.rows?.[0] ?? {};
      return {
        configured: true,
        connected: true,
        host: info.host,
        port: info.port,
        database: row.database || info.database,
        tableCount: Number(row.table_count ?? 0)
      };
    } catch (error) {
      return {
        configured: true,
        connected: false,
        host: info.host,
        port: info.port,
        database: info.database,
        error: error.code || 'CONNECTION_FAILED',
        message: error.message || 'Unable to connect to PostgreSQL.'
      };
    }
  }

  async function close() {
    if (!pool) return;
    const activePool = pool;
    pool = null;
    await activePool.end();
  }

  return {
    isConfigured,
    target,
    getPool,
    query,
    checkConnection,
    close
  };
}

const defaultDatabase = createDatabase();

export function isDatabaseConfigured() {
  return defaultDatabase.isConfigured();
}

export function getDatabaseTarget() {
  return defaultDatabase.target();
}

export function getPool() {
  return defaultDatabase.getPool();
}

export function query(text, params = []) {
  return defaultDatabase.query(text, params);
}

export function checkDatabaseConnection() {
  return defaultDatabase.checkConnection();
}

export function closePool() {
  return defaultDatabase.close();
}

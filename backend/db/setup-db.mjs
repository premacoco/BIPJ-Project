import { Client } from 'pg';
import { loadEnvFiles } from '../src/env.js';
import { isValidDatabaseName, parseDatabaseTarget } from '../src/db.js';

loadEnvFiles();

const databaseUrl = String(process.env.DATABASE_URL ?? '').trim();
if (!databaseUrl) {
  console.error('DATABASE_URL is not set.');
  console.error('Copy backend/.env.example to backend/.env and set:');
  console.error('  DATABASE_URL=postgresql://postgres:<your_password>@localhost:4321/sme_shield_ai');
  process.exit(1);
}

const target = parseDatabaseTarget(databaseUrl);
if (!target || !isValidDatabaseName(target.database)) {
  console.error('DATABASE_URL must be a valid PostgreSQL URL with an alphanumeric/underscore database name.');
  process.exit(1);
}

const maintenanceUrl = new URL(databaseUrl);
maintenanceUrl.pathname = '/postgres';

async function ensureEmptyDatabase() {
  const adminClient = new Client({
    connectionString: maintenanceUrl.toString(),
    connectionTimeoutMillis: 5000
  });

  try {
    await adminClient.connect();
    const existing = await adminClient.query(
      'SELECT 1 FROM pg_database WHERE datname = $1',
      [target.database]
    );

    if (existing.rowCount === 0) {
      await adminClient.query(`CREATE DATABASE "${target.database}"`);
      console.log(`Created empty PostgreSQL database "${target.database}" on ${target.host}:${target.port}.`);
    } else {
      console.log(`PostgreSQL database "${target.database}" already exists on ${target.host}:${target.port}.`);
    }
  } finally {
    await adminClient.end().catch(() => {});
  }

  const appClient = new Client({
    connectionString: databaseUrl,
    connectionTimeoutMillis: 5000
  });

  try {
    await appClient.connect();
    const result = await appClient.query(`
      SELECT
        current_database() AS database,
        COUNT(table_name)::int AS table_count
      FROM information_schema.tables
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
    `);
    const row = result.rows[0];
    console.log(`Connected to "${row.database}" (${row.table_count} tables in public schema).`);
  } finally {
    await appClient.end().catch(() => {});
  }
}

ensureEmptyDatabase().catch(error => {
  console.error(`PostgreSQL setup failed (${error.code || 'ERROR'}): ${error.message}`);
  console.error(`Check that PostgreSQL is running on ${target.host}:${target.port} and your credentials in backend/.env are correct.`);
  process.exit(1);
});

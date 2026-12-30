import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import test from 'node:test';
import { createDatabase, isValidDatabaseName, parseDatabaseTarget } from '../backend/src/db.js';

test('parseDatabaseTarget extracts host, port and database without exposing passwords', () => {
  const target = parseDatabaseTarget('postgresql://postgres:super_secret_pw@localhost:4321/sme_shield_ai');
  assert.deepEqual(target, {
    host: 'localhost',
    port: 4321,
    database: 'sme_shield_ai'
  });
  assert.equal(JSON.stringify(target).includes('super_secret_pw'), false);
  assert.equal(parseDatabaseTarget(''), null);
  assert.equal(parseDatabaseTarget('http://localhost:8080/sme_shield_ai'), null);

  assert.equal(isValidDatabaseName('sme_shield_ai'), true);
  assert.equal(isValidDatabaseName('bad-name; DROP TABLE users'), false);
});

test('createDatabase stays inactive when DATABASE_URL is not configured', async () => {
  const db = createDatabase({ env: { DATABASE_URL: '' } });
  assert.equal(db.isConfigured(), false);
  assert.equal(db.target(), null);

  const status = await db.checkConnection();
  assert.equal(status.configured, false);
  assert.equal(status.connected, false);

  await assert.rejects(
    () => db.query('SELECT 1'),
    error => error.code === 'DB_NOT_CONFIGURED'
  );
});

test('createDatabase queries PostgreSQL through pg.Pool and reports empty table count', async () => {
  const calls = [];
  let ended = false;

  class MockPool {
    constructor(config) {
      calls.push({ type: 'init', config });
    }
    async query(text, params) {
      calls.push({ type: 'query', text, params });
      return {
        rows: [{ database: 'sme_shield_ai', table_count: 0 }]
      };
    }
    async end() {
      ended = true;
    }
  }

  const db = createDatabase({
    env: { DATABASE_URL: 'postgresql://postgres:pw@localhost:4321/sme_shield_ai' },
    PoolClass: MockPool
  });

  assert.equal(db.isConfigured(), true);
  const status = await db.checkConnection();
  assert.deepEqual(status, {
    configured: true,
    connected: true,
    host: 'localhost',
    port: 4321,
    database: 'sme_shield_ai',
    tableCount: 0
  });

  await db.query('SELECT $1::text AS greeting', ['hello']);
  assert.equal(calls.filter(c => c.type === 'init').length, 1);
  assert.deepEqual(calls.at(-1).params, ['hello']);

  await db.close();
  assert.equal(ended, true);
});

test('preview server serves /api/db/status without requiring a live database', async () => {
  const child = spawn(process.execPath, ['preview.mjs', '0'], {
    cwd: process.cwd(),
    env: { ...process.env, DATABASE_URL: 'not-a-postgres-url' },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  try {
    const lines = createInterface({ input: child.stdout });
    let baseUrl = '';
    for await (const line of lines) {
      const match = /Preview available at (http:\/\/127\.0\.0\.1:\d+\/)/.exec(line);
      if (match) {
        baseUrl = match[1].replace(/\/$/, '');
        break;
      }
    }
    assert.ok(baseUrl, 'Expected preview server to print its listening URL.');

    const response = await fetch(`${baseUrl}/api/db/status`);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.configured, true);
    assert.equal(body.connected, false);
    assert.match(body.message, /valid PostgreSQL connection string/i);

    const postResponse = await fetch(`${baseUrl}/api/db/status`, { method: 'POST' });
    assert.equal(postResponse.status, 405);
  } finally {
    child.kill();
    await once(child, 'exit');
  }
});

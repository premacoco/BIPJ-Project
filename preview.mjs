import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { loadEnvFiles } from './backend/src/env.js';
import { createAuth } from './backend/src/auth.js';
import { checkDatabaseConnection, closePool, getDatabaseTarget, isDatabaseConfigured } from './backend/src/db.js';
import { createClaimAi } from './backend/src/features/insurance-management/claim-ai.js';
import { inviteMinutes } from './backend/src/features/insurer-workspace/insurer-invites.js';

loadEnvFiles();
const claimAi = createClaimAi();

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    invite: { type: 'string', multiple: true }, insurer: { type: 'string', multiple: true },
    organisation: { type: 'string' }, 'insurer-domain': { type: 'string' }, demo: { type: 'boolean' }
  }
});
const host = '127.0.0.1';
const port = Number(positionals[0] ?? 8080);
if (positionals.length > 1 || !Number.isInteger(port) || port < 0 || port > 65535) {
  throw new Error('Use node preview.mjs with an optional port number.');
}

const configuredInsurers = (values.insurer ?? []).map(entry => {
  const separator = entry.indexOf('=');
  if (separator < 1) throw new Error('Pass each insurer as --insurer "domain=Organisation name".');
  return { domain: entry.slice(0, separator), organisation: entry.slice(separator + 1) };
});
const startupInvites = (values.invite ?? []).map(email => ({
  email: email.trim().toLowerCase(), code: randomBytes(24).toString('base64url')
}));
const inviteSettings = Object.keys(values).some(option => option !== 'demo') ? {
  INSURER_INVITE_ORGANISATION: values.organisation,
  INSURER_APPROVED_DOMAIN: values['insurer-domain']
} : process.env;
const frontend = fileURLToPath(new URL('./frontend/', import.meta.url));
const { handleAuth, accountFor, needsSmeAccess, approvedInsurers } = createAuth(inviteSettings, {
  approvedInsurers: configuredInsurers, startupInvites, demoEnabled: values.demo
});
const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp'
};

async function readJsonBody(request, limit = 65536) {
  let size = 0;
  const chunks = [];
  for await (const chunk of request) {
    size += chunk.length;
    if (size > limit) return { tooLarge: true };
    chunks.push(chunk);
  }
  try {
    return { body: JSON.parse(Buffer.concat(chunks).toString('utf8')) };
  } catch {
    return { invalid: true };
  }
}

function sendJson(response, status, payload, extraHeaders = {}) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders
  });
  response.end(JSON.stringify(payload));
}

const server = createServer(async (request, response) => {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
  } catch {
    response.writeHead(400).end('Invalid request path.');
    return;
  }

  const scope = /^\/account\/as\/([a-f0-9-]{36})(\/.*)$/.exec(pathname);
  const accountId = scope?.[1];
  if (scope) {
    pathname = scope[2];
    const account = accountFor(request, accountId);
    if (!account) {
      if (['GET', 'HEAD'].includes(request.method) && (pathname.endsWith('.html') || pathname.startsWith('/account/'))) {
        response.writeHead(303, { Location: '/login.html', 'Cache-Control': 'no-store' }).end();
      } else {
        response.writeHead(401, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
        response.end(JSON.stringify({ error: 'Log in to open this account.' }));
      }
      return;
    }
    if (pathname.endsWith('.html') && account.role !== 'sme' &&
        (pathname === '/business-profile.html' || pathname.startsWith('/features/'))) {
      response.writeHead(403, { 'Cache-Control': 'no-store' }).end('This page is for SME accounts.');
      return;
    }
    const featurePage = pathname.startsWith('/features/') && (pathname.endsWith('.html') || pathname.endsWith('/'));
    if (featurePage && ['GET', 'HEAD'].includes(request.method) && needsSmeAccess(account)) {
      response.writeHead(303, { Location: `/account/as/${accountId}/account/sme`, 'Cache-Control': 'no-store' }).end();
      return;
    }
  }

  if (pathname === '/api/ai/status') {
    if (request.method !== 'GET') {
      sendJson(response, 405, { error: 'Method not allowed.' }, { Allow: 'GET' });
      return;
    }
    sendJson(response, 200, claimAi.status());
    return;
  }

  if (pathname === '/api/db/status') {
    if (request.method !== 'GET') {
      sendJson(response, 405, { error: 'Method not allowed.' }, { Allow: 'GET' });
      return;
    }
    const status = await checkDatabaseConnection();
    sendJson(response, 200, status);
    return;
  }

  if (pathname === '/api/ai/claim-assist') {
    if (request.method !== 'POST') {
      sendJson(response, 405, { error: 'Method not allowed.' }, { Allow: 'POST' });
      return;
    }
    const localOrigin = `http://${host}:${server.address().port}`;
    if (request.headers.origin && request.headers.origin !== localOrigin) {
      sendJson(response, 403, { error: 'Open Claims Centre from the local preview.' });
      return;
    }
    if (request.headers['content-type']?.split(';')[0] !== 'application/json') {
      sendJson(response, 415, { error: 'Expected a JSON request.' });
      return;
    }
    const parsed = await readJsonBody(request);
    if (parsed.tooLarge) {
      sendJson(response, 413, { error: 'Request payload is too large.' });
      return;
    }
    if (parsed.invalid) {
      sendJson(response, 400, { error: 'Invalid JSON request body.' });
      return;
    }
    try {
      const result = await claimAi.analyseIncident(parsed.body);
      sendJson(response, 200, result);
    } catch (error) {
      sendJson(response, error.statusCode ?? 500, { error: error.message || 'Unable to analyse the incident.' });
    }
    return;
  }

  if (pathname.startsWith('/api/auth/') || pathname.startsWith('/account/') ||
      pathname === '/api/preview/claim-tickets' || pathname === '/api/insurer/claim-tickets') {
    try {
      await handleAuth(request, response, pathname, `http://${host}:${server.address().port}`, accountId);
    } catch (error) {
      console.error('Account request failed:', error.message);
      if (!response.headersSent) response.writeHead(500, { 'Cache-Control': 'no-store' });
      response.end('Unable to complete the account request.');
    }
    return;
  }

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }

  const file = resolve(frontend, '.' + (pathname.endsWith('/') ? pathname + 'index.html' : pathname));
  const inside = relative(frontend, file);
  const contentType = contentTypes[extname(file).toLowerCase()];
  if (inside === '..' || inside.startsWith('..' + sep) || isAbsolute(inside) || !contentType) {
    response.writeHead(404).end('Page not found.');
    return;
  }

  try {
    const data = await readFile(file);
    response.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': data.length,
      'Cache-Control': 'no-store'
    });
    response.end(request.method === 'HEAD' ? undefined : data);
  } catch (error) {
    if (['ENOENT', 'ENOTDIR', 'EISDIR'].includes(error.code)) {
      response.writeHead(404).end('Page not found.');
      return;
    }
    response.writeHead(500).end('Unable to read the page.');
  }
});

server.on('error', error => {
  if (error.code === 'EADDRINUSE') {
    console.error(`Port ${port} is already in use. Stop the previous preview with Ctrl+C in its terminal, then run this command again.`);
  } else {
    console.error(error.message);
  }
  process.exitCode = 1;
});

server.listen(port, host, () => {
  console.log(`Preview available at http://${host}:${server.address().port}/`);
  if (values.demo) console.log('Sample accounts are available on the Log in page.');
  for (const { domain, organisation } of approvedInsurers) {
    console.log(`Approved insurer domain: ${domain} (${organisation})`);
  }
  for (const { email, code } of startupInvites) {
    console.log(`Insurer invite ready for ${email} (${inviteMinutes} minutes)`);
    console.log(`Invite code: ${code}`);
  }
  if (!approvedInsurers.length) {
    console.log('To enable insurer invitations, start the preview with --insurer "domain=Organisation name".');
  }
  const aiStatus = claimAi.status();
  console.log(aiStatus.configured
    ? `Groq AI claim routing enabled (${aiStatus.model})`
    : 'Groq AI claim routing awaiting GROQ_API_KEY in .env');
  const dbTarget = getDatabaseTarget();
  console.log(isDatabaseConfigured() && dbTarget
    ? `PostgreSQL configured (${dbTarget.host}:${dbTarget.port}/${dbTarget.database})`
    : 'PostgreSQL awaiting DATABASE_URL in backend/.env (running in memory)');
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    closePool().finally(() => process.exit(0));
  });
}

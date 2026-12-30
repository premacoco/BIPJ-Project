import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createAuth } from './backend/src/auth.js';
import { inviteMinutes } from './backend/src/features/insurer-workspace/insurer-invites.js';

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
});

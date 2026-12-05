import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { createPreviewDelivery } from './features/insurer-claims/preview-delivery.js';
import { createSmeOrganisations } from './features/insurance-management/sme-organisations.js';
import { createInsurerInvites, inviteMinutes } from './features/insurer-claims/insurer-invites.js';

const deriveKey = promisify(scrypt);
const sessionCookie = 'shield_session';
const sessionSeconds = 8 * 60 * 60;
const smeDashboard = '/features/insurance-management%20-Favian/dashboard.html';
const insurerView = new URL('./views/insurer/claims.html', import.meta.url);
const profileView = new URL('./views/profile.html', import.meta.url);
const emailPattern = /^[^\s@\x00-\x1f\x7f]+@[^\s@\x00-\x1f\x7f]+\.[^\s@\x00-\x1f\x7f]+$/;

function respond(response, status, body, headers = {}) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...headers
  });
  response.end(JSON.stringify(body));
}

async function serveView(request, response, view, values) {
  const template = await readFile(view, 'utf8');
  const html = template.replace(/\{\{(\w+)\}\}/g, (_, field) => (values[field] ?? '')
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;'));
  response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(request.method === 'HEAD' ? undefined : html);
}

function displayNameFrom(value) {
  if (typeof value !== 'string') return null;
  const name = value.trim();
  return name && name.length <= 80 ? name : null;
}

function cookie(value, maxAge = sessionSeconds) {
  return `${sessionCookie}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}`;
}

function credentials(body) {
  if (typeof body?.email !== 'string' || typeof body.password !== 'string') return null;
  const email = body.email.trim().toLowerCase();
  const { password } = body;
  if (!emailPattern.test(email) || email.length > 254 || password.length < 6 || password.length > 128) {
    return null;
  }
  return { email, password };
}

async function readBody(request, limit = 4096) {
  let size = 0;
  const chunks = [];
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > limit) {
      request.resume();
      return null;
    }
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return null;
  }
}

export function createAuth(env) {
  const accounts = new Map();
  const sessions = new Map();
  const delivery = createPreviewDelivery();
  const smeOrganisations = createSmeOrganisations(email => accounts.get(email));
  const insurerInvites = createInsurerInvites(env);

  function sessionToken(request) {
    return request.headers.cookie?.split(';').map(part => part.trim())
      .find(part => part.startsWith(sessionCookie + '='))?.slice(sessionCookie.length + 1);
  }

  function accountFor(request) {
    const token = sessionToken(request);
    const session = sessions.get(token);
    if (!session) return null;
    if (session.expires <= Date.now()) {
      sessions.delete(token);
      return null;
    }
    return accounts.get(session.email);
  }

  function signIn(request, response, account, status) {
    sessions.delete(sessionToken(request));
    const token = randomBytes(32).toString('base64url');
    sessions.set(token, { email: account.email, expires: Date.now() + sessionSeconds * 1000 });
    respond(response, status, { destination: `/account/${account.role}` }, { 'Set-Cookie': cookie(token) });
  }

  function endSession(request, response, status, destination) {
    sessions.delete(sessionToken(request));
    respond(response, status, { destination }, { 'Set-Cookie': cookie('', 0) });
  }

  async function register(request, response, body, login) {
    const { email, password } = login;
    const { accountType, inviteCode } = body;
    const displayName = body.displayName === undefined ? '' : displayNameFrom(body.displayName);
    if (displayName === null) {
      respond(response, 400, { error: 'Enter a name of up to 80 characters.' });
      return;
    }
    if (accountType !== 'sme' && accountType !== 'insurer') {
      respond(response, 400, { error: 'Choose SME or Insurer.' });
      return;
    }
    if (accounts.has(email) || (accountType === 'sme' && insurerInvites.activeInvite(email))) {
      respond(response, 409, { error: 'This email is already registered or reserved for an insurer invitation.' });
      return;
    }

    if (accountType === 'insurer' && !insurerInvites.matches(email, inviteCode)) {
      respond(response, 403, { error: 'The invite code is invalid, expired, or issued for a different email. Request a fresh code.' });
      return;
    }
    const salt = randomBytes(16);
    const key = await deriveKey(password, salt, 64);

    // Recheck after hashing so simultaneous requests cannot use the same email or invite twice.
    if (accounts.has(email) || (accountType === 'sme' && insurerInvites.activeInvite(email))) {
      respond(response, 409, { error: 'This email is already registered or reserved for an insurer invitation.' });
      return;
    }
    if (accountType === 'insurer' && !insurerInvites.matches(email, inviteCode)) {
      respond(response, 403, { error: 'The invite changed or expired. Request a fresh code.' });
      return;
    }
    const account = { email, role: accountType, displayName, salt, key };
    if (accountType === 'insurer') {
      account.organisation = insurerInvites.organisation;
      account.organisationDomain = insurerInvites.domain;
      insurerInvites.consume(email);
    } else {
      account.smeOrganisationId = smeOrganisations.create(email);
    }
    accounts.set(email, account);
    if (account.role === 'sme') {
      endSession(request, response, 201, '/login.html?registered=1');
    } else {
      signIn(request, response, account, 201);
    }
  }

  async function logIn(request, response, { email, password }) {
    const account = accounts.get(email);
    if (!account || !timingSafeEqual(account.key, await deriveKey(password, account.salt, 64))) {
      respond(response, 401, { error: 'Email or password is incorrect.' });
      return;
    }
    signIn(request, response, account, 200);
  }

  return async function handleAuth(request, response, path, origin) {
    if (path === '/api/insurer/claim-tickets') {
      if (!['GET', 'PATCH'].includes(request.method)) {
        respond(response, 405, { error: 'Method not allowed.' }, { Allow: 'GET, PATCH' });
        return;
      }
      const account = accountFor(request);
      if (!account) {
        respond(response, 401, { error: 'Please log in to open the insurer inbox.' });
      } else if (account.role !== 'insurer') {
        respond(response, 403, { error: 'This inbox is restricted to insurer accounts.' });
      } else if (request.method === 'GET') {
        respond(response, 200, { tickets: delivery.forInsurer(account.organisation) });
      } else if (request.headers.origin !== origin) {
        respond(response, 403, { error: 'Open the ticket from this preview to update it.' });
      } else {
        const { status, ...body } = delivery.recordReview(account.organisation, await readBody(request));
        respond(response, status, body);
      }
      return;
    }
    if (path === '/api/preview/claim-tickets') {
      if (!['PUT', 'POST', 'PATCH'].includes(request.method)) {
        respond(response, 405, { error: 'Method not allowed.' }, { Allow: 'PUT, POST, PATCH' });
      } else if (request.headers.origin !== origin) {
        respond(response, 403, { error: 'Open Claims Centre from this preview to share tickets.' });
      } else if (request.headers['content-type']?.split(';')[0] !== 'application/json') {
        respond(response, 415, { error: 'Expected a JSON request.' });
      } else {
        const body = await readBody(request, request.method === 'PUT' ? 1024 * 1024 : 4096);
        if (request.method === 'PUT') {
          const updates = delivery.publish(body);
          if (updates) respond(response, 200, { saved: true, updates });
          else respond(response, 400, { error: 'Unable to save this set of tickets.' });
        } else if (request.method === 'POST') {
          respond(response, 200, { updates: delivery.updates(body?.source) });
        } else {
          const { status, ...reply } = delivery.recordResponse(body);
          respond(response, status, reply);
        }
      }
      return;
    }

    if (['/account/sme', '/account/insurer', '/account/profile'].includes(path)) {
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        respond(response, 405, { error: 'Method not allowed.' }, { Allow: 'GET, HEAD' });
        return;
      }
      const account = accountFor(request);
      if (!account) {
        response.writeHead(303, { Location: '/login.html', 'Cache-Control': 'no-store' }).end();
        return;
      }
      if (path !== '/account/profile' && path !== `/account/${account.role}`) {
        respond(response, 403, { error: 'This workspace is restricted to the other account type.' });
        return;
      }
      if (path === '/account/sme') {
        const destination = smeOrganisations.context(account).businessProfile
          ? smeDashboard : '/business-profile.html?setup=1';
        response.writeHead(303, { Location: destination, 'Cache-Control': 'no-store' }).end();
        return;
      }
      if (path === '/account/profile') {
        if (account.role === 'sme') {
          response.writeHead(303, { Location: '/business-profile.html?account=1', 'Cache-Control': 'no-store' }).end();
          return;
        }
        await serveView(request, response, profileView, {
          displayName: account.displayName,
          organisation: account.organisation,
          organisationDomain: account.organisationDomain
        });
      } else {
        await serveView(request, response, insurerView, {
          organisation: account.organisation, displayName: account.displayName
        });
      }
      return;
    }

    if (path === '/api/auth/workspace-context.js') {
      if (request.method !== 'GET') {
        respond(response, 405, { error: 'Method not allowed.' }, { Allow: 'GET' });
        return;
      }
      const context = smeOrganisations.context(accountFor(request));
      response.writeHead(200, {
        'Content-Type': 'text/javascript; charset=utf-8',
        'Cache-Control': 'no-store',
        'Cross-Origin-Resource-Policy': 'same-origin'
      });
      response.end(`window.ShieldSmeWorkspace = ${JSON.stringify(context)};`);
      return;
    }

    if (path === '/api/auth/business-profile') {
      if (request.method !== 'PUT') {
        respond(response, 405, { error: 'Method not allowed.' }, { Allow: 'PUT' });
        return;
      }
      const account = accountFor(request);
      if (!account) {
        respond(response, 401, { error: 'Log in to manage your business profile.' });
      } else if (request.headers.origin !== origin) {
        respond(response, 403, { error: 'Log in to the SME account that owns this business profile.' });
      } else {
        const { status, ...result } = smeOrganisations.saveProfile(account, await readBody(request));
        respond(response, status, result);
      }
      return;
    }

    if (path === '/api/auth/sme-access') {
      const methods = ['GET', 'POST', 'PATCH', 'DELETE'];
      if (!methods.includes(request.method)) {
        respond(response, 405, { error: 'Method not allowed.' }, { Allow: methods.join(', ') });
        return;
      }
      const account = accountFor(request);
      const context = smeOrganisations.context(account);
      if (!account) {
        respond(response, 401, { error: 'Log in to manage SME access.' });
        return;
      }
      if (!context || (request.method !== 'GET' && request.headers.origin !== origin)) {
        respond(response, 403, { error: 'Open the SME workspace to manage access.' });
        return;
      }
      if (request.method === 'DELETE') {
        respond(response, 200, smeOrganisations.cancelRequest(account));
        return;
      }
      if (request.method === 'POST') {
        const { status, ...result } = smeOrganisations.requestAccess(account, await readBody(request));
        respond(response, status, result);
        return;
      }
      if (!context.canManageProfile || !context.businessProfile) {
        respond(response, 403, { error: 'The SME profile owner manages access requests.' });
        return;
      }
      if (request.method === 'GET') {
        respond(response, 200, { requests: smeOrganisations.listRequests(context.id) });
      } else {
        const body = await readBody(request);
        const { status, ...result } = smeOrganisations.decideRequest(context.id, body?.id, body?.action);
        respond(response, status, result);
      }
      return;
    }

    if (path === '/api/auth/insurer-invites') {
      if (request.method !== 'POST') {
        respond(response, 405, { error: 'Method not allowed.' }, { Allow: 'POST' });
        return;
      }
      if (request.headers.origin !== origin) {
        respond(response, 403, { error: 'Open signup from the local preview.' });
        return;
      }
      const body = await readBody(request);
      const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
      if (!emailPattern.test(email) || email.length > 254) {
        respond(response, 400, { error: 'Enter a valid work email address.' });
      } else if (!insurerInvites.organisation) {
        respond(response, 503, { error: 'Start the preview with an approved insurer domain and organisation.' });
      } else if (!insurerInvites.accepts(email)) {
        respond(response, 403, { error: 'Use a work email on the approved insurer domain.' });
      } else if (accounts.has(email)) {
        respond(response, 409, { error: 'This email is already registered. Log in to continue.' });
      } else {
        const code = insurerInvites.issue(email);
        console.log(`Insurer invite for ${email} (${insurerInvites.organisation}, ${inviteMinutes} minutes)`);
        console.log(`Invite code: ${code}`);
        respond(response, 201, { organisation: insurerInvites.organisation, expiresInMinutes: inviteMinutes });
      }
      return;
    }

    if (path === '/api/auth/session') {
      if (request.method !== 'GET') {
        respond(response, 405, { error: 'Method not allowed.' }, { Allow: 'GET' });
      } else {
        const account = accountFor(request);
        respond(response, 200, account ? { role: account.role, displayName: account.displayName, email: account.email } : { role: null });
      }
      return;
    }

    if (path === '/api/auth/profile') {
      if (request.method !== 'PATCH') {
        respond(response, 405, { error: 'Method not allowed.' }, { Allow: 'PATCH' });
        return;
      }
      const account = accountFor(request);
      if (!account) {
        respond(response, 401, { error: 'Log in to edit your profile.' });
      } else if (request.headers.origin !== origin) {
        respond(response, 403, { error: 'Open your profile from the local preview.' });
      } else {
        const displayName = displayNameFrom((await readBody(request))?.displayName);
        if (!displayName) {
          respond(response, 400, { error: 'Enter a name of up to 80 characters.' });
          return;
        }
        account.displayName = displayName;
        respond(response, 200, { displayName });
      }
      return;
    }

    if (!['/api/auth/signup', '/api/auth/login', '/api/auth/logout'].includes(path)) {
      respond(response, 404, { error: 'Page not found.' });
      return;
    }
    if (request.method !== 'POST') {
      respond(response, 405, { error: 'Method not allowed.' }, { Allow: 'POST' });
      return;
    }
    if (request.headers.origin !== origin) {
      respond(response, 403, { error: 'Open this form from the local preview.' });
      return;
    }
    if (path === '/api/auth/logout') {
      endSession(request, response, 200, '/login.html');
      return;
    }

    if (request.headers['content-type']?.split(';')[0] !== 'application/json') {
      respond(response, 415, { error: 'Expected a JSON request.' });
      return;
    }
    const body = await readBody(request);
    const login = credentials(body);
    if (!login) {
      respond(response, 400, { error: 'Enter a valid email and a password between 6 and 128 characters.' });
      return;
    }

    if (path === '/api/auth/signup') await register(request, response, body, login);
    else await logIn(request, response, login);
  };
}

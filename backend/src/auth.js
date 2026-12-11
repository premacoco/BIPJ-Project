import { randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { createClaimsDemo } from './features/insurance-management/claims-demo.js';
import { createClaimEvidence, evidenceBodyLimit } from './features/insurer-claims/claim-evidence.js';
import { createInsuranceCatalogue } from './features/insurer-claims/insurance-catalogue.js';
import { createIssuedPolicies } from './features/insurer-claims/issued-policies.js';
import { createPreviewDelivery } from './features/insurer-claims/preview-delivery.js';
import { createSmeOrganisations } from './features/insurance-management/sme-organisations.js';
import { createInsurerAccess } from './features/insurer-claims/insurer-access.js';
import { createInsurerInvites, inviteMinutes } from './features/insurer-claims/insurer-invites.js';
import { createAssessments } from './features/risk-assessment/assessments.js';
import { createPasswordResets, resetMinutes } from './password-resets.js';

const deriveKey = promisify(scrypt);
const sessionCookie = 'shield_session';
const sessionSeconds = 8 * 60 * 60;
const smeDashboard = '/features/insurance-management/dashboard.html';
const insurerView = new URL('./views/insurer/claims.html', import.meta.url);
const insurerPoliciesView = new URL('./views/insurer/policies.html', import.meta.url);
const insurerOverviewView = new URL('./views/insurer/overview.html', import.meta.url);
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

function emailFrom(value) {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return email.length <= 254 && emailPattern.test(email) ? email : null;
}

function validPassword(value) {
  return typeof value === 'string' && value.length >= 6 && value.length <= 128;
}

function credentials(body) {
  const email = emailFrom(body?.email);
  return email && validPassword(body.password) ? { email, password: body.password } : null;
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

export function createAuth(env, { demoEnabled = false, ...insurerConfig } = {}) {
  const accounts = new Map();
  const sessions = new Map();
  const passwordResets = createPasswordResets();
  const catalogue = createInsuranceCatalogue();
  const issuedPolicies = createIssuedPolicies(catalogue.list);
  const evidence = createClaimEvidence();
  const regular = {
    delivery: createPreviewDelivery(issuedPolicies.forTicket, evidence.isOwned),
    issuedPolicies,
    catalogue,
    evidence,
    smeOrganisations: createSmeOrganisations(email => accounts.get(email)),
    insurerAccess: createInsurerAccess(),
    assessments: createAssessments()
  };
  const insurerInvites = createInsurerInvites(env, insurerConfig);

  function sessionToken(request) {
    return request.headers.cookie?.split(';').map(part => part.trim())
      .find(part => part.startsWith(sessionCookie + '='))?.slice(sessionCookie.length + 1);
  }

  function browserSession(request) {
    const token = sessionToken(request);
    const session = sessions.get(token);
    if (!session) return null;
    if (session.expires <= Date.now()) {
      sessions.delete(token);
      return null;
    }
    return session;
  }

  function accountFor(request, accountId) {
    const session = browserSession(request);
    if (!session) return null;
    const id = accountId ?? (session.accountsById.size === 1 ? session.accountsById.keys().next().value : null);
    return session.accountsById.get(id) ?? null;
  }

  function needsSmeAccess(account) {
    const workspace = (account?.sample ?? regular).smeOrganisations.context(account);
    return Boolean(workspace?.canRequestByDomain || workspace?.joinPending);
  }

  function beginSession(request) {
    let session = browserSession(request);
    const headers = {};
    if (!session) {
      const token = randomBytes(32).toString('base64url');
      session = { accountsById: new Map(), expires: Date.now() + sessionSeconds * 1000 };
      sessions.set(token, session);
      headers['Set-Cookie'] = cookie(token);
    }
    return { session, headers };
  }

  function openAccount(session, account) {
    session.accountsById.set(account.id, account);
    const workspace = account.role === 'insurer' ? '/account/insurer/overview' : '/account/sme';
    return `/account/as/${account.id}${workspace}`;
  }

  function signIn(request, response, account, status) {
    const { session, headers } = beginSession(request);
    respond(response, status, { destination: openAccount(session, account) }, headers);
  }

  function endSession(request, response, accountId) {
    const session = browserSession(request);
    const account = accountFor(request, accountId);
    if (account) session.accountsById.delete(account.id);
    const headers = {};
    if (!session || (!session.sample && !session.demoSmeAccounts?.size && session.accountsById.size === 0)) {
      sessions.delete(sessionToken(request));
      headers['Set-Cookie'] = cookie('', 0);
    }
    respond(response, 200, { destination: '/login.html' }, headers);
  }

  function openDemo(request, response, path, origin) {
    if (path === '/api/auth/demo' && request.method === 'GET') {
      respond(response, 200, { enabled: demoEnabled });
      return;
    }
    if (!demoEnabled) {
      respond(response, 404, { error: 'Sample accounts are available in demo mode.' });
      return;
    }
    if (request.method !== 'POST' || request.headers.origin !== origin) {
      respond(response, 403, { error: 'Open the sample accounts from the preview login page.' });
      return;
    }
    if (path === '/api/auth/demo/reset') {
      const session = browserSession(request);
      if (session?.sample) {
        for (const [id, account] of session.accountsById) {
          if (account.sample === session.sample) session.accountsById.delete(id);
        }
        delete session.sample;
      }
      if (session) delete session.samplePasswordResets;
      response.writeHead(303, { Location: '/login.html?sampleReset=1#sample-accounts', 'Cache-Control': 'no-store' }).end();
      return;
    }
    const role = path === '/api/auth/demo/sme' ? 'sme' : path === '/api/auth/demo/insurer' ? 'insurer' : null;
    if (!role) {
      respond(response, 404, { error: 'Sample account unavailable.' });
      return;
    }
    const { session, headers } = beginSession(request);
    session.sample ??= createClaimsDemo();
    const destination = openAccount(session, session.sample.accounts[role]);
    response.writeHead(303, { ...headers, Location: destination, 'Cache-Control': 'no-store' }).end();
  }

  function registeredAccount(request, email) {
    return accounts.get(email) ?? browserSession(request)?.sample?.signupAccounts.get(email);
  }

  function openSampleSignup(request, response, account) {
    const { session, headers } = beginSession(request);
    const sample = session.sample ??= createClaimsDemo();
    account.sample = sample;
    if (account.role === 'sme') {
      account.smeOrganisationId = sample.accounts.sme.smeOrganisationId;
    } else {
      const { organisation, organisationDomain } = sample.accounts.insurer;
      Object.assign(account, { organisation, organisationDomain });
      sample.insurerAccess.addAccount(account, { approved: true });
    }
    sample.signupAccounts.set(account.email, account);
    respond(response, 201, { destination: openAccount(session, account) }, headers);
  }

  async function register(request, response, body, login) {
    const { email, password } = login;
    if (body.confirmPassword !== password) {
      respond(response, 400, { error: 'Passwords must match.' });
      return;
    }
    const { inviteCode } = body;
    const sampleSignup = ['sample-sme', 'sample-insurer'].includes(body.accountType);
    const accountType = sampleSignup ? body.accountType.slice('sample-'.length) : body.accountType;
    if (sampleSignup && !demoEnabled) {
      respond(response, 403, { error: 'Start the preview in demo mode to create a sample account.' });
      return;
    }
    const insurer = insurerInvites.organisationFor(email);
    const displayName = body.displayName === undefined ? '' : displayNameFrom(body.displayName);
    if (displayName === null) {
      respond(response, 400, { error: 'Enter a name of up to 80 characters.' });
      return;
    }
    if (accountType !== 'sme' && accountType !== 'insurer') {
      respond(response, 400, { error: 'Choose SME or Insurer.' });
      return;
    }
    if (registeredAccount(request, email) || (!sampleSignup && accountType === 'sme' && insurerInvites.activeInvite(email))) {
      respond(response, 409, { error: 'This email is already registered or reserved for an insurer invitation.' });
      return;
    }

    if (accountType === 'insurer' && !sampleSignup && (!insurer || !insurerInvites.matches(email, inviteCode))) {
      respond(response, 403, { error: 'The invite code is invalid, expired, or issued for a different email. Request a fresh code.' });
      return;
    }
    const salt = randomBytes(16);
    const key = await deriveKey(password, salt, 64);

    // Recheck after hashing so simultaneous requests cannot use the same email or invite twice.
    if (registeredAccount(request, email) || (!sampleSignup && accountType === 'sme' && insurerInvites.activeInvite(email))) {
      respond(response, 409, { error: 'This email is already registered or reserved for an insurer invitation.' });
      return;
    }
    if (accountType === 'insurer' && !sampleSignup && !insurerInvites.matches(email, inviteCode)) {
      respond(response, 403, { error: 'The invite changed or expired. Request a fresh code.' });
      return;
    }
    const account = { id: randomUUID(), email, role: accountType, displayName, salt, key };
    if (sampleSignup) {
      openSampleSignup(request, response, account);
      return;
    }
    if (accountType === 'insurer') {
      account.organisation = insurer.organisation;
      account.organisationDomain = insurer.domain;
      account.emailVerified = true;
      insurerInvites.consume(email);
      regular.insurerAccess.addAccount(account);
    } else {
      account.smeOrganisationId = regular.smeOrganisations.create(email);
    }
    accounts.set(email, account);
    if (account.role === 'sme') {
      if (demoEnabled) {
        const { session, headers } = beginSession(request);
        (session.demoSmeAccounts ??= new Set()).add(account.id);
        respond(response, 201, { destination: '/login.html?registered=1' }, headers);
      } else {
        respond(response, 201, { destination: '/login.html?registered=1' });
      }
    } else {
      signIn(request, response, account, 201);
    }
  }

  async function logIn(request, response, { email, password }) {
    const account = registeredAccount(request, email);
    const salt = account?.salt;
    const key = salt ? await deriveKey(password, salt, 64) : null;
    if (!account || registeredAccount(request, email) !== account || account.salt !== salt || !timingSafeEqual(account.key, key)) {
      respond(response, 401, { error: 'Email or password is incorrect.' });
      return;
    }
    signIn(request, response, account, 200);
  }

  function replaceAccountPassword(account, salt, key) {
    account.salt = salt;
    account.key = key;
    for (const session of sessions.values()) session.accountsById.delete(account.id);
  }

  function accountForSampleReset(request, email) {
    const session = browserSession(request);
    const account = registeredAccount(request, email);
    if (account && (session?.sample?.signupAccounts.get(email) === account || session?.demoSmeAccounts?.has(account.id))) {
      return account;
    }
  }

  async function handleSamplePasswordReset(request, response, path, body, email, account) {
    // Keep simulated codes in the current browser session and separate from issued codes.
    const accountKey = account?.id ?? email;
    if (path.endsWith('/request')) {
      const { session, headers } = beginSession(request);
      session.samplePasswordResets ??= createPasswordResets({ sample: true });
      const { id } = session.samplePasswordResets.issue(accountKey);
      respond(response, 202, { requestId: id, sample: true }, headers);
      return;
    }

    const session = browserSession(request);
    const resets = session?.samplePasswordResets;
    if (path.endsWith('/verify')) {
      const token = resets?.verify(accountKey, body.requestId);
      if (token) respond(response, 200, { resetToken: token });
      else respond(response, 400, { error: 'Request a new sample reset to continue.' });
      return;
    }

    const challenge = resets?.authorise(accountKey, body.requestId, body.resetToken);
    if (!challenge) {
      respond(response, 400, { error: 'Request a new sample reset to continue.' });
      return;
    }
    const salt = account ? randomBytes(16) : null;
    const key = salt ? await deriveKey(body.password, salt, 64) : null;
    if (browserSession(request) !== session || session.samplePasswordResets !== resets ||
        accountForSampleReset(request, email) !== account ||
        !resets.consume(accountKey, challenge)) {
      respond(response, 400, { error: 'Request a new sample reset to continue.' });
      return;
    }
    if (account) {
      replaceAccountPassword(account, salt, key);
      signIn(request, response, account, 200);
      return;
    }
    respond(response, 200, { destination: '/login.html?samplePasswordReset=1' });
  }

  async function handlePasswordReset(request, response, path, origin) {
    if (request.method !== 'POST') {
      respond(response, 405, { error: 'Method not allowed.' }, { Allow: 'POST' });
      return;
    }
    if (request.headers.origin !== origin) {
      respond(response, 403, { error: 'Open Forgot password from the preview login page.' });
      return;
    }
    const body = await readBody(request);
    const email = emailFrom(body?.email);
    if (!email) {
      respond(response, 400, { error: 'Enter a valid email address.' });
      return;
    }
    const { code, requestId, resetToken, password, confirmPassword } = body;
    if (path.endsWith('/complete') && (!validPassword(password) || password !== confirmPassword)) {
      respond(response, 400, { error: 'Enter matching passwords between 6 and 128 characters.' });
      return;
    }
    const account = registeredAccount(request, email);
    if (demoEnabled) {
      const sampleAccount = accountForSampleReset(request, email);
      const sampleRequest = !account || Boolean(sampleAccount);
      if (path.endsWith('/request') ? sampleRequest : body.sample === true) {
        await handleSamplePasswordReset(request, response, path, body, email, sampleAccount);
        return;
      }
    }
    const accountKey = account?.id ?? email;
    if (path.endsWith('/request')) {
      const { id, code } = passwordResets.issue(accountKey);
      if (account && code) {
        console.log(`Password reset email for ${email} (${resetMinutes} minutes)`);
        console.log(`Reset code: ${code}`);
      }
      respond(response, 202, { requestId: id });
      return;
    }

    if (path.endsWith('/verify')) {
      const token = account && typeof code === 'string' && /^\d{6}$/.test(code) &&
        passwordResets.verify(accountKey, requestId, code);
      if (token) respond(response, 200, { resetToken: token });
      else respond(response, 400, { error: 'The code is incorrect or expired. Request a new code if needed.' });
      return;
    }
    const challenge = account && passwordResets.authorise(accountKey, requestId, resetToken);
    if (!challenge) {
      respond(response, 400, { error: 'Your reset session has expired. Request a new code.' });
      return;
    }
    const salt = randomBytes(16);
    const key = await deriveKey(password, salt, 64);
    if (registeredAccount(request, email) !== account || !passwordResets.consume(accountKey, challenge)) {
      respond(response, 409, { error: 'Your reset session has expired or already been used. Request a new code.' });
      return;
    }
    replaceAccountPassword(account, salt, key);
    respond(response, 200, { destination: '/login.html?reset=1' });
  }

  async function handleAuth(request, response, path, origin, accountId) {
    if (['/api/auth/password-reset/request', '/api/auth/password-reset/verify', '/api/auth/password-reset/complete'].includes(path)) {
      await handlePasswordReset(request, response, path, origin);
      return;
    }
    if (path === '/api/auth/demo' || path.startsWith('/api/auth/demo/')) {
      openDemo(request, response, path, origin);
      return;
    }
    const account = accountFor(request, accountId);
    const sample = account?.sample;
    const { delivery, smeOrganisations, insurerAccess, assessments, issuedPolicies, evidence, catalogue: workspaceCatalogue } = sample ?? regular;
    const smeCatalogue = accountId ? workspaceCatalogue : regular.catalogue;
    const prefix = accountId ? `/account/as/${accountId}` : '';

    if (path === '/api/auth/claim-evidence') {
      if (request.method !== 'POST') {
        respond(response, 405, { error: 'Method not allowed.' }, { Allow: 'POST' });
      } else if (!accountId || !smeOrganisations.context(account)?.businessProfile || request.headers.origin !== origin) {
        respond(response, 403, { error: 'Open the Claims Centre as a signed-in SME to record an image preview.' });
      } else {
        const body = await readBody(request, evidenceBodyLimit + 100);
        const current = accountFor(request, accountId);
        const { status, ...result } = current
          ? evidence.upload(current.smeOrganisationId, body?.image)
          : { status: 401, error: 'Log in again to record the image.' };
        respond(response, status, result);
      }
      return;
    }

    if (path === '/api/auth/insurer-evidence') {
      if (!['GET', 'HEAD'].includes(request.method)) {
        respond(response, 405, { error: 'Method not allowed.' }, { Allow: 'GET, HEAD' });
      } else if (insurerAccess.context(account)?.status !== 'approved') {
        respond(response, 403, { error: 'Your account needs approved insurer access.' });
      } else {
        const params = new URL(request.url, origin).searchParams;
        const ticket = delivery.forInsurer(account.organisation).find(item => item.id === params.get('ticket'));
        const id = params.get('image');
        const permitted = ticket && id && (ticket.documents.some(document => document.evidenceId === id) ||
          ticket.review.requests.some(item => item.response?.evidenceId === id));
        const bytes = permitted ? evidence.get(id) : undefined;
        if (bytes) {
          response.writeHead(200, {
            'Content-Type': 'image/jpeg', 'Content-Length': bytes.length, 'Cache-Control': 'no-store',
            'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin'
          }).end(request.method === 'HEAD' ? undefined : bytes);
        } else {
          respond(response, 404, { error: 'Image preview unavailable for this ticket.' });
        }
      }
      return;
    }
    if (path === '/api/auth/insurer-policies') {
      if (request.method !== 'GET') {
        respond(response, 405, { error: 'Method not allowed.' }, { Allow: 'GET' });
      } else if (!account) {
        respond(response, 401, { error: 'Log in to view insurer policies.' });
      } else if (insurerAccess.context(account)?.status !== 'approved') {
        respond(response, 403, { error: 'Your account needs approved insurer access.' });
      } else {
        respond(response, 200, {
          catalogue: workspaceCatalogue.forInsurer(account.organisation),
          issued: issuedPolicies.forInsurer(account.organisation)
        });
      }
      return;
    }
    if (path === '/api/auth/insurer-catalogue-sync') {
      if (!['GET', 'POST'].includes(request.method)) {
        respond(response, 405, { error: 'Method not allowed.' }, { Allow: 'GET, POST' });
      } else if (!account) {
        respond(response, 401, { error: 'Log in to sync your insurer catalogue.' });
      } else if (insurerAccess.context(account)?.status !== 'approved') {
        respond(response, 403, { error: 'Your account needs approved insurer access.' });
      } else if (request.method === 'GET') {
        respond(response, 200, workspaceCatalogue.previewSync(account.organisation));
      } else if (request.headers.origin !== origin) {
        respond(response, 403, { error: 'Open your insurer catalogue from this preview.' });
      } else {
        const published = workspaceCatalogue.publishSync(account.organisation);
        respond(response, 200, { published, catalogue: workspaceCatalogue.forInsurer(account.organisation) });
      }
      return;
    }
    if (path === '/api/auth/insurance-options') {
      if (request.method === 'GET') respond(response, 200, { options: smeCatalogue.list() });
      else respond(response, 405, { error: 'Method not allowed.' }, { Allow: 'GET' });
      return;
    }

    if (path === '/api/auth/issued-policies') {
      if (!['GET', 'POST', 'PATCH'].includes(request.method)) {
        respond(response, 405, { error: 'Method not allowed.' }, { Allow: 'GET, POST, PATCH' });
      } else if (!account) {
        respond(response, 401, { error: 'Log in to manage your issued policies.' });
      } else if (request.method !== 'GET' && request.headers.origin !== origin) {
        respond(response, 403, { error: 'Open your policies from this preview.' });
      } else {
        const body = request.method === 'GET' ? null : await readBody(request);
        const workspace = smeOrganisations.context(accountFor(request, accountId));
        if (!workspace?.businessProfile) {
          respond(response, 403, { error: 'Set up or join an SME to manage issued policies.' });
          return;
        }
        if (request.method === 'GET') {
          respond(response, 200, { policies: issuedPolicies.forSme(workspace.id) });
          return;
        }
        const { status, ...result } = request.method === 'POST'
          ? issuedPolicies.checkout(workspace.id, workspace.businessProfile.name, body?.optionIds)
          : issuedPolicies.cancel(workspace.id, body?.id);
        respond(response, status, result);
      }
      return;
    }
    if (path === '/api/insurer/claim-tickets') {
      if (!['GET', 'PATCH'].includes(request.method)) {
        respond(response, 405, { error: 'Method not allowed.' }, { Allow: 'GET, PATCH' });
        return;
      }
      if (!account) {
        respond(response, 401, { error: 'Please log in to open the insurer inbox.' });
      } else if (account.role !== 'insurer') {
        respond(response, 403, { error: 'This inbox is restricted to insurer accounts.' });
      } else if (insurerAccess.context(account)?.status !== 'approved') {
        respond(response, 403, { error: 'Your insurer account owner must approve access to the claims inbox.' });
      } else if (request.method === 'GET') {
        respond(response, 200, { tickets: delivery.forInsurer(account.organisation) });
      } else if (request.headers.origin !== origin) {
        respond(response, 403, { error: 'Open the ticket from this preview to update it.' });
      } else {
        const { status, ...body } = delivery.recordReview(account.organisation, await readBody(request, 64 * 1024));
        respond(response, status, body);
      }
      return;
    }
    if (path === '/api/preview/claim-tickets') {
      if (!['PUT', 'POST', 'PATCH'].includes(request.method)) {
        respond(response, 405, { error: 'Method not allowed.' }, { Allow: 'PUT, POST, PATCH' });
      } else if (!accountId || !smeOrganisations.context(account)?.businessProfile) {
        respond(response, 403, { error: 'Open this claim from your SME account.' });
      } else if (request.headers.origin !== origin) {
        respond(response, 403, { error: 'Open Claims Centre from this preview to share tickets.' });
      } else if (request.headers['content-type']?.split(';')[0] !== 'application/json') {
        respond(response, 415, { error: 'Expected a JSON request.' });
      } else {
        const body = await readBody(request, request.method === 'PUT' ? 1024 * 1024 : 16 * 1024);
        const workspace = smeOrganisations.context(accountFor(request, accountId));
        if (!workspace?.businessProfile) {
          respond(response, 403, { error: 'Open this claim from your SME account.' });
          return;
        }
        if (request.method === 'PUT') {
          const updates = delivery.publish(body, workspace.id, workspace.businessProfile.name);
          if (updates) respond(response, 200, { saved: true, updates });
          else respond(response, 400, { error: 'Unable to save this set of tickets.' });
        } else if (request.method === 'POST') {
          respond(response, 200, { updates: delivery.updates(body?.source, workspace.id) });
        } else {
          const { status, ...reply } = body?.action === 'record-expenses'
            ? delivery.recordExpenses(body, workspace.id)
            : delivery.recordResponse(body, workspace.id);
          respond(response, status, reply);
        }
      }
      return;
    }

    if (['/account/sme', '/account/insurer', '/account/insurer/overview', '/account/insurer/policies', '/account/profile'].includes(path)) {
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        respond(response, 405, { error: 'Method not allowed.' }, { Allow: 'GET, HEAD' });
        return;
      }
      if (!account) {
        response.writeHead(303, { Location: '/login.html', 'Cache-Control': 'no-store' }).end();
        return;
      }
      if (!accountId) {
        const query = new URL(request.url, 'http://localhost').search;
        response.writeHead(303, { Location: `/account/as/${account.id}${path}${query}`, 'Cache-Control': 'no-store' }).end();
        return;
      }
      const isInsurerPage = path.startsWith('/account/insurer');
      if (path !== '/account/profile' && path !== `/account/${account.role}` && !(isInsurerPage && account.role === 'insurer')) {
        respond(response, 403, { error: 'This workspace is restricted to the other account type.' });
        return;
      }
      if (path === '/account/sme') {
        const destination = smeOrganisations.context(account).businessProfile
          ? smeDashboard : '/business-profile.html?setup=1';
        response.writeHead(303, { Location: prefix + destination, 'Cache-Control': 'no-store' }).end();
        return;
      }
      if (path === '/account/profile') {
        if (account.role === 'sme') {
          response.writeHead(303, { Location: `${prefix}/business-profile.html?account=1`, 'Cache-Control': 'no-store' }).end();
          return;
        }
        await serveView(request, response, profileView, {
          accountPrefix: prefix,
          displayName: account.displayName,
          organisation: account.organisation,
          organisationDomain: account.organisationDomain,
          emailVerificationLabel: account.emailVerified ? 'Verified through invite' : 'Sample account',
          inboxHidden: insurerAccess.context(account)?.status === 'approved' ? '' : 'hidden'
        });
      } else {
        if (insurerAccess.context(account)?.status !== 'approved') {
          response.writeHead(303, { Location: `${prefix}/account/profile#insurer-access`, 'Cache-Control': 'no-store' }).end();
          return;
        }
        const view = path.endsWith('/overview') ? insurerOverviewView : path.endsWith('/policies') ? insurerPoliciesView : insurerView;
        await serveView(request, response, view, {
          accountPrefix: prefix, organisation: account.organisation, displayName: account.displayName
        });
      }
      return;
    }

    if (path === '/api/auth/workspace-context.js') {
      if (request.method !== 'GET') {
        respond(response, 405, { error: 'Method not allowed.' }, { Allow: 'GET' });
        return;
      }
      const context = accountId ? smeOrganisations.context(account) : null;
      if (context?.businessProfile) {
        context.assessment = assessments.summary(context.id, context.businessProfile.industry);
        context.issuedPolicies = issuedPolicies.forSme(context.id);
        if (sample) {
          const claims = structuredClone(sample.claims);
          const reviews = new Map(delivery.updates(sample.source, context.id).map(({ id, review }) => [id, review]));
          for (const claim of claims) {
            for (const ticket of claim.tickets) ticket.review = reviews.get(`${claim.id}:${ticket.number}`);
          }
          context.sample = { claims, source: sample.source };
        }
      }
      response.writeHead(200, {
        'Content-Type': 'text/javascript; charset=utf-8',
        'Cache-Control': 'no-store',
        'Cross-Origin-Resource-Policy': 'same-origin'
      });
      response.end(`window.ShieldSmeWorkspace = ${JSON.stringify(context)};
window.ShieldInsuranceOptions = ${JSON.stringify(smeCatalogue.list())};`);
      return;
    }

    if (path === '/api/auth/risk-assessment') {
      if (!['GET', 'POST'].includes(request.method)) {
        respond(response, 405, { error: 'Method not allowed.' }, { Allow: 'GET, POST' });
        return;
      }
      if (!account) {
        respond(response, 401, { error: 'Log in to open your assessment.' });
        return;
      }
      if (request.method === 'GET') {
        const workspace = smeOrganisations.context(account);
        if (!workspace?.businessProfile) {
          respond(response, 403, { error: 'Set up or join an SME before starting the assessment.' });
          return;
        }
        respond(response, 200, assessments.forOrganisation(workspace.id, workspace.businessProfile.industry));
      } else if (request.headers.origin !== origin) {
        respond(response, 403, { error: 'Open the assessment from this preview.' });
      } else {
        const body = await readBody(request);
        const workspace = smeOrganisations.context(accountFor(request, accountId));
        if (!workspace?.businessProfile) {
          respond(response, 403, { error: 'Set up or join an SME before saving an assessment.' });
          return;
        }
        const { status, ...result } = assessments.save(workspace.id, workspace.businessProfile.industry, body);
        respond(response, status, result);
      }
      return;
    }

    if (path === '/api/auth/business-profile') {
      if (request.method !== 'PUT') {
        respond(response, 405, { error: 'Method not allowed.' }, { Allow: 'PUT' });
        return;
      }
      if (!account) {
        respond(response, 401, { error: 'Log in to manage your business profile.' });
      } else if (request.headers.origin !== origin) {
        respond(response, 403, { error: 'Log in to the SME account that owns this business profile.' });
      } else {
        const { status, ...result } = smeOrganisations.saveProfile(account, await readBody(request));
        if (status === 200) {
          result.assessment = assessments.summary(account.smeOrganisationId, result.profile.industry);
        }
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

    if (path === '/api/auth/insurer-access') {
      const methods = ['GET', 'POST', 'PATCH'];
      if (!methods.includes(request.method)) {
        respond(response, 405, { error: 'Method not allowed.' }, { Allow: methods.join(', ') });
      } else if (!account) {
        respond(response, 401, { error: 'Log in to manage insurer access.' });
      } else if (!insurerAccess.context(account) || (request.method !== 'GET' && request.headers.origin !== origin)) {
        respond(response, 403, { error: 'Open the insurer workspace to manage access.' });
      } else if (request.method === 'GET') {
        respond(response, 200, insurerAccess.overview(account));
      } else if (request.method === 'POST') {
        const { status, ...result } = insurerAccess.requestAccess(account);
        respond(response, status, result);
      } else {
        const body = await readBody(request);
        const { status, ...result } = insurerAccess.decideRequest(accountFor(request, accountId), body);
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
      const email = emailFrom(body?.email);
      const insurer = email ? insurerInvites.organisationFor(email) : null;
      if (!email) {
        respond(response, 400, { error: 'Enter a valid work email address.' });
      } else if (!insurerInvites.organisations.length) {
        respond(response, 503, { error: 'Start the preview with an approved insurer domain and organisation.' });
      } else if (!insurer) {
        respond(response, 403, { error: 'Use a work email on an approved insurer domain.' });
      } else if (accounts.has(email)) {
        respond(response, 409, { error: 'This email is already registered. Log in to continue.' });
      } else {
        const code = insurerInvites.issue(email);
        console.log(`Insurer invite for ${email} (${insurer.organisation}, ${inviteMinutes} minutes)`);
        console.log(`Invite code: ${code}`);
        respond(response, 201, { organisation: insurer.organisation, expiresInMinutes: inviteMinutes });
      }
      return;
    }

    if (path === '/api/auth/session') {
      if (request.method !== 'GET') {
        respond(response, 405, { error: 'Method not allowed.' }, { Allow: 'GET' });
      } else {
        respond(response, 200, account ? {
          role: account.role, displayName: account.displayName, email: account.email, ...(sample ? { sample: true } : {})
        } : { role: null });
      }
      return;
    }

    if (path === '/api/auth/profile') {
      if (request.method !== 'PATCH') {
        respond(response, 405, { error: 'Method not allowed.' }, { Allow: 'PATCH' });
        return;
      }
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
      endSession(request, response, accountId);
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
  }

  return { handleAuth, accountFor, needsSmeAccess, approvedInsurers: insurerInvites.organisations };
}

import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { readBody, respond } from './http.js';
import { credentials, deriveKey, displayNameFrom, emailFrom } from './auth/credentials.js';
import { createSessions } from './auth/sessions.js';
import { createResetHandler } from './auth/reset-handler.js';
import { claimsRoutes } from './routes/claims.js';
import { policiesRoutes } from './routes/policies.js';
import { workspaceRoutes } from './routes/workspace.js';
import { createClaimsDemo } from './features/insurance-management/claims-demo.js';
import { createClaimEvidence } from './features/insurer-workspace/claim-evidence.js';
import { createInsuranceCatalogue } from './features/insurer-workspace/insurance-catalogue.js';
import { createIssuedPolicies } from './features/insurer-workspace/issued-policies.js';
import { createPreviewDelivery } from './features/insurer-workspace/preview-delivery.js';
import { createSmeOrganisations } from './features/insurance-management/sme-organisations.js';
import { createInsurerAccess } from './features/insurer-workspace/insurer-access.js';
import { createInsurerInvites, inviteMinutes } from './features/insurer-workspace/insurer-invites.js';
import { createAssessments } from './features/risk-assessment/assessments.js';

const routes = new Map([...claimsRoutes, ...policiesRoutes, ...workspaceRoutes]);

export function createAuth(env, { demoEnabled = false, ...insurerConfig } = {}) {
  const accounts = new Map();
  const sessions = createSessions();
  const { accountFor, browserSession, beginSession, openAccount, signIn, endSession } = sessions;
  const handlePasswordReset = createResetHandler({ demoEnabled, registeredAccount, sessions });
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

  function needsSmeAccess(account) {
    const workspace = (account?.sample ?? regular).smeOrganisations.context(account);
    return Boolean(workspace?.canRequestByDomain || workspace?.joinPending);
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
    const route = routes.get(path);
    if (route) {
      const services = sample ?? regular;
      return route(request, response, {
        path, origin, account, accountId, accountFor, sample, services,
        smeCatalogue: accountId ? services.catalogue : regular.catalogue,
        prefix: accountId ? `/account/as/${accountId}` : ''
      });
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

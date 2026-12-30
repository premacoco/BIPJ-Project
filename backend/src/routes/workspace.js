import { readBody, respond } from '../http.js';
import { readFile } from 'node:fs/promises';

const smeDashboard = '/features/insurance-management/dashboard.html';
const insurerView = new URL('../views/insurer/claims.html', import.meta.url);
const insurerPoliciesView = new URL('../views/insurer/policies.html', import.meta.url);
const insurerOverviewView = new URL('../views/insurer/overview.html', import.meta.url);
const profileView = new URL('../views/profile.html', import.meta.url);

async function serveView(request, response, view, values) {
  const template = await readFile(view, 'utf8');
  const html = template.replace(/\{\{(\w+)\}\}/g, (_, field) => (values[field] ?? '')
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;'));
  response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(request.method === 'HEAD' ? undefined : html);
}

async function openWorkspace(request, response, { path, account, accountId, prefix, services }) {
  const { smeOrganisations, insurerAccess } = services;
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
    const approved = insurerAccess.context(account)?.status === 'approved';
    await serveView(request, response, profileView, {
      accountPrefix: prefix,
      brandHref: approved ? `${prefix}/account/insurer/overview` : `${prefix}/account/profile`,
      displayName: account.displayName,
      organisation: account.organisation,
      organisationDomain: account.organisationDomain,
      emailVerificationLabel: account.emailVerified ? 'Verified through invite' : 'Sample account',
      inboxHidden: approved ? '' : 'hidden'
    });
  } else {
    if (insurerAccess.context(account)?.status !== 'approved') {
      response.writeHead(303, { Location: `${prefix}/account/profile#insurer-access`, 'Cache-Control': 'no-store' }).end();
      return;
    }
    const view = path.endsWith('/overview') ? insurerOverviewView : path.endsWith('/policies') ? insurerPoliciesView : insurerView;
    await serveView(request, response, view, {
      accountPrefix: prefix,
      organisation: account.organisation,
      displayName: account.displayName,
      demoBannerHidden: account.sample ? '' : 'hidden'
    });
  }
}

function workspaceContext(request, response, { account, accountId, sample, smeCatalogue, services }) {
  const { delivery, smeOrganisations, assessments, issuedPolicies } = services;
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
}

async function riskAssessment(request, response, { origin, account, accountId, accountFor, services }) {
  const { smeOrganisations, assessments } = services;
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
}

async function businessProfile(request, response, { origin, account, services }) {
  const { smeOrganisations, assessments } = services;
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
}

async function smeAccess(request, response, { origin, account, services }) {
  const { smeOrganisations } = services;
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
}

async function manageInsurerAccess(request, response, { origin, account, accountId, accountFor, services }) {
  const { insurerAccess } = services;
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
}

export const workspaceRoutes = new Map([
  ['/account/sme', openWorkspace],
  ['/account/insurer', openWorkspace],
  ['/account/insurer/overview', openWorkspace],
  ['/account/insurer/policies', openWorkspace],
  ['/account/profile', openWorkspace],
  ['/api/auth/workspace-context.js', workspaceContext],
  ['/api/auth/risk-assessment', riskAssessment],
  ['/api/auth/business-profile', businessProfile],
  ['/api/auth/sme-access', smeAccess],
  ['/api/auth/insurer-access', manageInsurerAccess]
]);

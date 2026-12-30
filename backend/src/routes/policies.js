import { readBody, respond } from '../http.js';

function insurerPolicies(request, response, { account, services }) {
  const { insurerAccess, issuedPolicies, catalogue: workspaceCatalogue } = services;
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
}

function syncCatalogue(request, response, { origin, account, services }) {
  const { insurerAccess, catalogue: workspaceCatalogue } = services;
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
}

function insuranceOptions(request, response, { smeCatalogue }) {
  if (request.method === 'GET') respond(response, 200, { options: smeCatalogue.list() });
  else respond(response, 405, { error: 'Method not allowed.' }, { Allow: 'GET' });
}

async function manageIssuedPolicies(request, response, { origin, account, accountId, accountFor, services }) {
  const { smeOrganisations, issuedPolicies } = services;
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
}

export const policiesRoutes = new Map([
  ['/api/auth/insurer-policies', insurerPolicies],
  ['/api/auth/insurer-catalogue-sync', syncCatalogue],
  ['/api/auth/insurance-options', insuranceOptions],
  ['/api/auth/issued-policies', manageIssuedPolicies]
]);

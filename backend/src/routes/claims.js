import { readBody, respond } from '../http.js';
import { evidenceBodyLimit } from '../features/insurer-workspace/claim-evidence.js';

async function smeTickets(request, response, { origin, account, accountId, accountFor, services }) {
  const { delivery, smeOrganisations } = services;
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
}

async function insurerTickets(request, response, { origin, account, services }) {
  const { delivery, insurerAccess } = services;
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
}

async function uploadEvidence(request, response, { origin, account, accountId, accountFor, services }) {
  const { smeOrganisations, evidence } = services;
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
}

function viewEvidence(request, response, { origin, account, services }) {
  const { delivery, insurerAccess, evidence } = services;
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
}

export const claimsRoutes = new Map([
  ['/api/preview/claim-tickets', smeTickets],
  ['/api/insurer/claim-tickets', insurerTickets],
  ['/api/auth/claim-evidence', uploadEvidence],
  ['/api/auth/insurer-evidence', viewEvidence]
]);

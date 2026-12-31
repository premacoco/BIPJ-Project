import claimAmounts from '../../../../frontend/shared/claim-amounts.js';

export function insurerKey(name) {
  const key = name.trim().toLowerCase().replace(/\s+/g, ' ');
  return /^(harbour assurance|strait mutual|summit digital)(?: demo| \(demo\))$/.exec(key)?.[1] ?? key;
}

const text = (value, maxLength) => typeof value === 'string' && value.length <= maxLength;
function localToday() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}
const defaultReview = () => ({ status: 'New', activity: [], requests: [] });
const transitions = {
  New: ['In review'],
  'In review': ['Documents requested', 'Record decision', 'Review complete'],
  'Documents requested': ['Documents requested', 'In review'],
  'Documents received': ['In review', 'Documents requested'],
  'Review complete': [],
  Approved: [],
  'Partially approved': [],
  Declined: []
};

function ticketFrom(value) {
  if (!value || !text(value.id, 160) || !text(value.number, 40) || !text(value.insurer, 160) ||
      !text(value.date, 10) || !text(value.category, 80) ||
      !text(value.incidentDate, 10) || !text(value.description, 1000) ||
      !Array.isArray(value.documents) || !value.documents.every(document =>
        document && text(document.name, 255) && text(document.type, 200))) return null;

  const { id, number, insurer, date, category, incidentDate, description, documents } = value;
  const expenses = value.expenses === undefined ? undefined : claimAmounts.expensesFrom(value.expenses);
  if (expenses === null) return null;
  return { id, number, insurer, date, category, incidentDate, description, documents, expenses };
}

export function createPreviewDelivery(policiesForTicket = () => [], ownsEvidence = () => false) {
  const snapshots = new Map();
  let receivedCount = 0;
  const snapshotKey = (source, organisationId) => `${organisationId ?? 'sample'}:${source}`;

  function updates(source, organisationId) {
    if (typeof source !== 'string') return [];
    return (snapshots.get(snapshotKey(source, organisationId)) ?? []).map(({ id, insurer, issuedPolicies, review, expenses }) => ({
      id, insurer, policies: issuedPolicies.map(policy => `${policy.number} · ${policy.name}`), review, expenses
    }));
  }

  function shareDocument({ name, type, evidenceId }, organisationId) {
    return { name, type, ...(ownsEvidence(organisationId, evidenceId) ? { evidenceId } : {}) };
  }

  function publish(body, organisationId, business) {
    if (typeof body?.source !== 'string' || !/^[a-z0-9-]{12,64}$/i.test(body.source) ||
        !Array.isArray(body.tickets)) return null;
    const tickets = body.tickets.map(ticketFrom);
    if (tickets.some(ticket => ticket === null) || new Set(tickets.map(ticket => ticket.id)).size !== tickets.length) return null;
    const key = snapshotKey(body.source, organisationId);
    const previous = new Map((snapshots.get(key) ?? []).map(ticket => [ticket.id, ticket]));
    if (tickets.length) snapshots.set(key, tickets.flatMap(ticket => {
      const saved = previous.get(ticket.id);
      if (saved) return [saved];
      const issuedPolicies = policiesForTicket(organisationId, ticket.insurer, ticket);
      if (!issuedPolicies.length) return [];
      const documents = ticket.documents.map(document => shareDocument(document, organisationId));
      return [{ ...ticket, insurer: issuedPolicies[0].insurer, business, documents,
        policies: issuedPolicies.map(policy => policy.name), issuedPolicies, receivedOrder: ++receivedCount, review: defaultReview() }];
    }));
    else snapshots.delete(key);
    return updates(body.source, organisationId);
  }

  function forInsurer(organisation) {
    const key = insurerKey(organisation);
    return [...snapshots.values()].flat().filter(ticket => insurerKey(ticket.insurer) === key)
      .sort((first, second) => second.receivedOrder - first.receivedOrder);
  }

  function recordReview(organisation, body) {
    const ticket = forInsurer(organisation).find(ticket => ticket.id === body?.id);
    if (!ticket) return { status: 404, error: 'Ticket unavailable.' };
    const { review } = ticket;
    let { status } = body;
    if (!transitions[review.status].includes(status)) {
      return { status: 409, error: 'The review has changed. Refresh the ticket before continuing.' };
    }

    let message;
    const date = localToday();
    if (status === 'Documents requested') {
      const name = typeof body.document === 'string' ? body.document.trim() : '';
      if (!name || name.length > 200) return { status: 400, error: 'Enter the name of the document you need.' };
      const documentType = text(body.documentType, 200) ? body.documentType : undefined;
      if (documentType && review.requests.some(request => request.documentType === documentType && !request.response)) {
        return { status: 409, error: 'This document has already been requested.' };
      }
      review.requests.push({ id: String(review.requests.length + 1), name, documentType });
      message = `Document requested · ${name}`;
    } else if (status === 'Record decision') {
      const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
      if (!reason || reason.length > 1000) {
        return { status: 400, error: 'Enter a reason to share with the SME.' };
      }
      const legacy = body.excesses === undefined && typeof body.policyId === 'string' && Array.isArray(body.items);
      const items = legacy ? body.items.map(item => ({
        allocations: [{ policyId: body.policyId, covered: item?.covered }], reason: item?.reason
      })) : body.items;
      const excesses = legacy ? [{ policyId: body.policyId, excess: body.excess }] : body.excesses;
      const decision = claimAmounts.decisionFor(ticket.expenses, items, ticket.issuedPolicies, excesses);
      if (decision.error) return { status: 400, error: decision.error };
      status = decision.status;
      review.decision = decision;
      review.decisionReason = reason;
      message = status === 'Declined' ? 'Claim declined'
        : status === 'Approved' ? 'Claim approved' : 'Claim partially approved';
    } else {
      message = status === 'In review'
        ? (review.status === 'New' ? 'Review started' : 'Review resumed')
        : 'Review completed';
    }
    review.status = status;
    review.activity.push({ message, date });
    return { status: 200, message, ticket };
  }

  function recordExpenses(body, organisationId) {
    const tickets = snapshots.get(snapshotKey(body.source, organisationId)) ?? [];
    const expenses = claimAmounts.expensesFrom(body.expenses);
    const ids = Array.isArray(body.ids) ? new Set(body.ids) : new Set();
    const matching = tickets.filter(ticket => ids.has(ticket.id));
    if (typeof body.source !== 'string' || !expenses || !ids.size || matching.length !== ids.size) {
      return { status: 400, error: 'Unable to save the expenses for this claim.' };
    }
    if (matching.some(ticket => ticket.expenses || !transitions[ticket.review.status].length)) {
      return { status: 409, error: 'The claim already has expenses or a completed decision. Refresh the claim.' };
    }
    for (const ticket of matching) ticket.expenses = expenses;
    return { status: 200, updates: updates(body.source, organisationId) };
  }

  function recordResponse(body, organisationId) {
    if (typeof body?.source !== 'string') return { status: 404, error: 'Document request unavailable.' };
    const ticket = (snapshots.get(snapshotKey(body.source, organisationId)) ?? []).find(ticket => ticket.id === body.id);
    const request = ticket?.review.requests.find(request => request.id === body.requestId);
    if (!request) return { status: 404, error: 'Document request unavailable.' };
    if (request.response) return { status: 409, error: 'A document is already recorded for this request.' };
    const document = body.document;
    if (!text(document?.name, 255) || !document.name.trim() || !text(document.type, 200)) {
      return { status: 400, error: 'Choose a recorded document to share.' };
    }

    request.response = shareDocument(document, organisationId);
    const { review } = ticket;
    if (review.requests.every(item => item.response)) review.status = 'Documents received';
    review.activity.push({ message: `Document received · ${document.name}`, date: localToday() });
    return { status: 200, updates: updates(body.source, organisationId) };
  }

  return { publish, forInsurer, updates, recordReview, recordResponse, recordExpenses };
}

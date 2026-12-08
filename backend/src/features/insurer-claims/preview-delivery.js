export function insurerKey(name) {
  const key = name.trim().toLowerCase().replace(/\s+/g, ' ');
  return /^(harbour assurance|strait mutual|summit digital)(?: demo| \(demo\))$/.exec(key)?.[1] ?? key;
}

const text = (value, maxLength) => typeof value === 'string' && value.length <= maxLength;
const defaultReview = () => ({ status: 'New', activity: [], requests: [] });
const transitions = {
  New: ['In review'],
  'In review': ['Documents requested', 'Approved', 'Declined', 'Review complete'],
  'Documents requested': ['Documents requested'],
  'Documents received': ['In review', 'Documents requested'],
  'Review complete': [],
  Approved: [],
  Declined: []
};

function ticketFrom(value) {
  if (!value || !text(value.id, 160) || !text(value.number, 40) || !text(value.insurer, 160) ||
      !text(value.date, 10) || !text(value.business, 200) || !text(value.category, 80) ||
      !text(value.incidentDate, 10) || !text(value.description, 1000) ||
      !Array.isArray(value.policies) || !value.policies.every(policy => text(policy, 200)) ||
      !Array.isArray(value.documents) || !value.documents.every(document =>
        document && text(document.name, 255) && text(document.type, 200))) return null;

  const { id, number, insurer, date, business, category, incidentDate, description, policies, documents } = value;
  const policyIds = Array.isArray(value.policyIds) ? value.policyIds.filter(id => text(id, 80)) : [];
  return {
    id, number, insurer, date, business, category, incidentDate, description, policies, policyIds,
    documents
  };
}

export function createPreviewDelivery(policiesForTicket = () => [], ownsEvidence = () => false) {
  const snapshots = new Map();
  const snapshotKey = (source, organisationId) => `${organisationId ?? 'sample'}:${source}`;

  function updates(source, organisationId) {
    if (typeof source !== 'string') return [];
    return (snapshots.get(snapshotKey(source, organisationId)) ?? []).map(({ id, review }) => ({ id, review }));
  }

  function shareDocument({ name, type, evidenceId }, organisationId) {
    return { name, type, ...(ownsEvidence(organisationId, evidenceId) ? { evidenceId } : {}) };
  }

  function publish(body, organisationId) {
    if (typeof body?.source !== 'string' || !/^[a-z0-9-]{12,64}$/i.test(body.source) ||
        !Array.isArray(body.tickets)) return null;
    const tickets = body.tickets.map(ticketFrom);
    if (tickets.some(ticket => ticket === null) || new Set(tickets.map(ticket => ticket.id)).size !== tickets.length) return null;
    const key = snapshotKey(body.source, organisationId);
    const previous = new Map((snapshots.get(key) ?? []).map(ticket => [ticket.id, ticket]));
    if (tickets.length) snapshots.set(key, tickets.map(ticket => {
      const saved = previous.get(ticket.id);
      const review = saved && insurerKey(saved.insurer) === insurerKey(ticket.insurer) ? saved.review : defaultReview();
      const { policyIds, ...details } = ticket;
      // Resolve issued policy IDs against the claimant and recipient before sharing the record.
      const issuedPolicies = policiesForTicket(organisationId, ticket.insurer, policyIds);
      const documents = ticket.documents.map(document => shareDocument(document, organisationId));
      return { ...details, documents, issuedPolicies, review };
    }));
    else snapshots.delete(key);
    return updates(body.source, organisationId);
  }

  function forInsurer(organisation) {
    const key = insurerKey(organisation);
    return [...snapshots.values()].flat().filter(ticket => insurerKey(ticket.insurer) === key);
  }

  function recordReview(organisation, body) {
    const ticket = forInsurer(organisation).find(ticket => ticket.id === body?.id);
    if (!ticket) return { status: 404, error: 'Ticket unavailable.' };
    const { review } = ticket;
    const status = body.status;
    if (!transitions[review.status].includes(status)) {
      return { status: 409, error: 'The review has changed. Refresh the ticket before continuing.' };
    }

    let message;
    const date = new Date().toISOString().slice(0, 10);
    if (status === 'Documents requested') {
      const name = typeof body.document === 'string' ? body.document.trim() : '';
      if (!name || name.length > 200) return { status: 400, error: 'Enter the name of the document you need.' };
      const documentType = text(body.documentType, 200) ? body.documentType : undefined;
      if (documentType && review.requests.some(request => request.documentType === documentType && !request.response)) {
        return { status: 409, error: 'This document has already been requested.' };
      }
      review.requests.push({ id: String(review.requests.length + 1), name, documentType });
      message = `Document requested · ${name}`;
    } else if (status === 'Approved' || status === 'Declined') {
      const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
      if (!reason || reason.length > 1000) {
        return { status: 400, error: 'Enter a reason to share with the SME.' };
      }
      review.decisionReason = reason;
      message = status === 'Approved' ? 'Claim approved' : 'Claim declined';
    } else {
      message = status === 'In review'
        ? (review.status === 'New' ? 'Review started' : 'Review resumed')
        : 'Review completed';
    }
    review.status = status;
    review.activity.push({ message, date });
    return { status: 200, message, ticket };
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
    review.activity.push({ message: `Document received · ${document.name}`, date: new Date().toISOString().slice(0, 10) });
    return { status: 200, updates: updates(body.source, organisationId) };
  }

  return { publish, forInsurer, updates, recordReview, recordResponse };
}

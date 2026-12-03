function insurerKey(name) {
  const key = name.trim().toLowerCase().replace(/\s+/g, ' ');
  return /^(harbour assurance|strait mutual|summit digital)(?: demo| \(demo\))$/.exec(key)?.[1] ?? key;
}

const text = (value, maxLength) => typeof value === 'string' && value.length <= maxLength;

function ticketFrom(value) {
  if (!value || !text(value.id, 160) || !text(value.number, 40) || !text(value.insurer, 160) ||
      !text(value.date, 10) || !text(value.business, 200) || !text(value.category, 80) ||
      !text(value.incidentDate, 10) || !text(value.description, 1000) ||
      !Array.isArray(value.policies) || !value.policies.every(policy => text(policy, 200)) ||
      !Array.isArray(value.documents) || !value.documents.every(document =>
        document && text(document.name, 255) && text(document.type, 200))) return null;

  const { id, number, insurer, date, business, category, incidentDate, description, policies, documents } = value;
  return {
    id, number, insurer, date, business, category, incidentDate, description, policies,
    documents: documents.map(({ name, type }) => ({ name, type }))
  };
}

export function createPreviewDelivery() {
  const snapshots = new Map();

  function publish(body) {
    if (typeof body?.source !== 'string' || !/^[a-z0-9-]{12,64}$/i.test(body.source) ||
        !Array.isArray(body.tickets)) return false;
    const tickets = body.tickets.map(ticketFrom);
    if (tickets.some(ticket => ticket === null)) return false;
    if (tickets.length) snapshots.set(body.source, tickets);
    else snapshots.delete(body.source);
    return true;
  }

  function forInsurer(organisation) {
    const key = insurerKey(organisation);
    return [...snapshots.values()].flat().filter(ticket => insurerKey(ticket.insurer) === key);
  }

  return { publish, forInsurer };
}

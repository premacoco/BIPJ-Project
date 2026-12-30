// One queue keeps background refreshes in order with submissions and replies.
window.createClaimDelivery = function createClaimDelivery(updateReviews) {
  const { refresh } = ClaimRecords;
  const retryDelivery = document.getElementById('retry-ticket-delivery');
  const sourceKey = Shield.storageKey + '-ticket-source';
  const sampleSource = Shield.smeWorkspace?.sample?.source;
  const deliveryUrl = ShieldShell.accountPath('/api/preview/claim-tickets');
  let deliveryQueue = Promise.resolve();
  let polling = false;

  function enqueue(operation) {
    const pending = deliveryQueue.then(operation);
    // The caller handles errors. A failed request must not block the next one.
    deliveryQueue = pending.catch(() => {});
    return pending;
  }

  function ticketId(claim, number) {
    return `${claim.id}:${number}`;
  }

  async function deliveryRequest(method, payload) {
    const response = await fetch(deliveryUrl, {
      method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error ?? 'Ticket sync failed.');
    updateReviews(result.updates);
    return result.updates;
  }

  function deliveryTickets(claims) {
    return claims.flatMap(claim => (claim.tickets ?? []).map(ticket => ({
      number: ticket.number, insurer: ticket.insurer, date: ticket.date,
      documents: ticket.documents, id: ticketId(claim, ticket.number),
      category: claim.category, incidentDate: claim.incidentDate, description: claim.description,
      expenses: claim.expenses
    })));
  }

  function ticketSource() {
    if (sampleSource) return sampleSource;
    const saved = localStorage.getItem(sourceKey);
    if (saved) return saved;
    const source = Shield.uid();
    localStorage.setItem(sourceKey, source);
    return source;
  }

  function deliveryFeedback(message, tone = '') {
    const feedback = document.getElementById('ticket-delivery-feedback');
    Shield.setFeedback(feedback, message, tone);
    feedback.hidden = !message;
  }

  async function publishTickets(announce = false) {
    if (!Shield.smeWorkspace) return;
    try {
      refresh();
      const tickets = deliveryTickets(Shield.state.claims);
      if (!tickets.length && !sampleSource && !localStorage.getItem(sourceKey)) return;
      const updates = await deliveryRequest('PUT', { source: ticketSource(), tickets });
      if (updates.length < tickets.length) {
        deliveryFeedback('Some older tickets could not be synced. An eligible policy is required for the incident date.', 'warning');
        retryDelivery.hidden = true;
        return;
      }
      if (announce || !retryDelivery.hidden) {
        deliveryFeedback(tickets.length ? 'Tickets delivered to the selected insurers.' : '', tickets.length ? 'success' : '');
      }
      retryDelivery.hidden = true;
    } catch {
      retryDelivery.hidden = false;
      deliveryFeedback('The preview could not sync your tickets. Retry delivery and open the insurer inbox at the same address.', 'error');
    }
  }

  function syncTickets(announce = false) {
    enqueue(() => publishTickets(announce));
  }

  function pollReviews() {
    if (polling || !Shield.smeWorkspace) return;
    polling = true;
    enqueue(async () => {
      try {
        refresh();
        const tickets = deliveryTickets(Shield.state.claims);
        if (!tickets.length) return;
        const source = sampleSource ?? localStorage.getItem(sourceKey);
        if (source) await deliveryRequest('POST', { source });
      } catch {
        // Keep the last known statuses visible until the preview reconnects.
      } finally {
        polling = false;
      }
    });
  }

  async function sendTickets(claim, tickets) {
    const staged = Shield.state.claims.map(record => record.id === claim.id ? { ...record, tickets } : record);
    const updates = await deliveryRequest('PUT', { source: ticketSource(), tickets: deliveryTickets(staged) });
    const confirmed = new Map(updates.map(ticket => [ticket.id, ticket]));
    return tickets.flatMap(ticket => {
      const result = confirmed.get(ticketId(claim, ticket.number));
      return result ? [{ ...ticket, insurer: result.insurer, policies: result.policies, review: result.review }] : [];
    });
  }

  function recordExpenses(claim, expenses) {
    const ids = claim.tickets.filter(ticket => !ClaimRecords.finalReviews.has(ticket.review?.status))
      .map(ticket => ticketId(claim, ticket.number));
    return enqueue(() => deliveryRequest('PATCH', {
      action: 'record-expenses', source: ticketSource(), ids, expenses
    }));
  }

  function shareDocument(claim, { ticketNumber, requestId }, document) {
    return enqueue(() => {
      const source = sampleSource ?? localStorage.getItem(sourceKey);
      return deliveryRequest('PATCH', { source, id: ticketId(claim, ticketNumber), requestId, document });
    });
  }

  retryDelivery.addEventListener('click', () => syncTickets(true));
  return { ticketId, enqueue, sendTickets, syncTickets, pollReviews, deliveryFeedback, recordExpenses, shareDocument };
};

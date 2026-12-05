(() => {
  const { date, escape, notify } = Shield;
  const intake = document.getElementById('incident-form');
  const list = document.getElementById('claim-list');
  const filter = document.getElementById('claim-filter');
  const retryDelivery = document.getElementById('retry-ticket-delivery');
  const today = ShieldDemoData.dateFromToday;
  const { statuses, group, statusLabel, reference, anchor, recipients, refresh } = ClaimRecords;
  const sourceKey = Shield.storageKey + '-ticket-source';
  const deliveryUrl = ShieldShell.accountPath('/api/preview/claim-tickets');
  let deliveryQueue = Promise.resolve();
  let polling = false;

  intake.elements.namedItem('incidentDate').value = today();
  intake.elements.namedItem('incidentDate').max = today();
  const requestedFilter = new URLSearchParams(window.location.search).get('status');
  if (['draft', 'open', 'resolved'].includes(requestedFilter)) filter.value = requestedFilter;
  const checklists = {
    Cyber: ['Incident timeline and affected systems', 'Incident response report', 'Recovery invoices or cost estimates'],
    'Supply chain': ['Commercial invoice', 'Bill of lading or delivery record', 'Photos or records of the affected goods'],
    Assets: ['Photographs of damage', 'Asset inventory or proof of ownership', 'Repair or replacement quotations']
  };

  function ticketId(claim, number) {
    return `${claim.id}:${number}`;
  }

  function updateReviews(updates) {
    refresh();
    const reviews = new Map(updates.map(({ id, review }) => [id, review]));
    const changed = [];
    let filterChanged = false;
    for (const claim of Shield.state.claims) {
      const previousGroup = group(claim);
      let updated = false;
      for (const ticket of claim.tickets ?? []) {
        const review = reviews.get(ticketId(claim, ticket.number));
        if (review && JSON.stringify(ticket.review) !== JSON.stringify(review)) {
          ticket.review = review;
          updated = true;
        }
      }
      if (!updated) continue;
      changed.push(claim);
      if (filter.value !== 'all' && previousGroup !== group(claim)) filterChanged = true;
    }
    if (!changed.length) return;
    Shield.save();
    if (filterChanged) {
      render();
      return;
    }
    for (const claim of changed) {
      const article = document.getElementById(anchor(claim));
      if (!article) continue;
      article.querySelector('[data-claim-badge]').textContent = displayStatus(claim);
      article.querySelector('[data-claim-submission]').innerHTML = renderSubmission(claim);
    }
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

  function deliveryTickets() {
    const { claims, profile } = Shield.state;
    return claims.flatMap(claim => (claim.tickets ?? []).map(ticket => ({
      number: ticket.number, insurer: ticket.insurer, date: ticket.date,
      policies: ticket.policies, documents: ticket.documents,
      id: ticketId(claim, ticket.number), business: profile.name,
      category: claim.category, incidentDate: claim.incidentDate, description: claim.description
    })));
  }

  async function publishTickets() {
    try {
      refresh();
      const tickets = deliveryTickets();
      let source = localStorage.getItem(sourceKey);
      if (!source && !tickets.length) return;
      if (!source) {
        source = Shield.uid();
        localStorage.setItem(sourceKey, source);
      }
      await deliveryRequest('PUT', { source, tickets });
      retryDelivery.hidden = true;
      notify('ticket-delivery-feedback', tickets.length ? `Tickets delivered on ${window.location.host}.` : '');
    } catch {
      retryDelivery.hidden = false;
      notify('ticket-delivery-feedback', 'The preview could not sync your tickets. Retry delivery and open the insurer inbox at the same address.');
    }
  }

  function syncTickets() {
    deliveryQueue = deliveryQueue.then(publishTickets);
  }

  function pollReviews() {
    if (polling) return;
    polling = true;
    deliveryQueue = deliveryQueue.then(async () => {
      try {
        refresh();
        const tickets = deliveryTickets();
        if (!tickets.length) return;
        const source = localStorage.getItem(sourceKey);
        const updates = source ? await deliveryRequest('POST', { source }) : [];
        const deliveredIds = new Set(updates.map(update => update.id));
        if (tickets.some(ticket => !deliveredIds.has(ticket.id))) await publishTickets();
      } catch {
        // Keep the last known statuses visible until the preview reconnects.
      } finally {
        polling = false;
      }
    });
  }

  function renderDocuments(documents) {
    return documents.length ? `<ul class="plain-list">${documents.map(document =>
      `<li><strong>${escape(document.name)}</strong><p>${escape(document.type)}</p></li>`).join('')}</ul>`
      : '<p class="empty-state">No documents recorded for this claim yet.</p>';
  }

  function displayStatus(claim) {
    if (!claim.tickets?.length) return statusLabel(claim.status);
    return group(claim) === 'resolved' ? 'Review complete' : 'Submitted';
  }

  function renderRequests(claim, ticket) {
    const requests = ticket.review?.requests ?? [];
    if (!requests.length) return '';
    const documents = claim.documents ?? [];
    return `<section class="claim-requests">
      <h6>Documents requested by insurer</h6>
      ${requests.map(request => `
        <div class="claim-request">
          <strong>${escape(request.name)}</strong>
          ${request.response
            ? `<p>Shared ${escape(request.response.name)} · ${escape(request.response.type)}</p>`
            : documents.length
              ? `<form data-document-response data-ticket-number="${escape(ticket.number)}" data-request-id="${escape(request.id)}">
                  <label>Recorded document<select name="documentIndex" required>
                    <option value="">Choose a document</option>
                    ${documents.map((document, index) => `<option value="${index}">${escape(document.name)} · ${escape(document.type)}</option>`).join('')}
                  </select></label>
                  <button class="secondary">Share document</button>
                </form>`
              : '<p>Use Record document above, then share it here.</p>'}
        </div>`).join('')}
    </section>`;
  }

  function renderSubmission(claim) {
    if (claim.tickets?.length) {
      return `<section class="claim-submission" id="${escape(anchor(claim))}-tickets" tabindex="-1">
        <h4>Submission tickets</h4>
        <p>Review statuses update here as each insurer works on its ticket.</p>
        <div class="stack">${claim.tickets.map(ticket => `
          <article class="claim-pack" id="ticket-${escape(ticket.number)}" tabindex="-1">
            <div class="section-row">
              <h5>${escape(ticket.number)} · ${escape(ticket.insurer)}</h5>
              <span class="badge" data-ticket-status>${escape(ticket.review?.status === 'New' ? 'Awaiting review' : ticket.review?.status ?? 'Submitted')}</span>
            </div>
            <p>Created ${date(ticket.date)} · ${ticket.policies.map(escape).join(', ')}</p>
            ${ticket.review?.decisionReason ? `<p><strong>Insurer’s reason</strong> ${escape(ticket.review.decisionReason)}</p>` : ''}
            ${ticket.documents.length ? renderDocuments(ticket.documents) : '<p>No supporting documents included.</p>'}
            ${renderRequests(claim, ticket)}
          </article>`).join('')}</div>
      </section>`;
    }
    if (!['Draft', 'Documents needed', 'Ready to submit'].includes(claim.status)) return '';

    const insurers = recipients(claim);
    const documents = claim.documents ?? [];
    return `<details class="claim-submission" id="${escape(anchor(claim))}-submission" tabindex="-1">
      <summary>Review &amp; submit</summary>
      <p>Insurers are suggested using the incident category and your recorded policies. Confirm who should receive the incident summary and select their documents below.</p>
      ${insurers.length ? `<form data-submission-form>
        <div class="stack">${insurers.map((recipient, index) => `
          <fieldset class="claim-pack">
            <legend>${escape(recipient.insurer)}</legend>
            <label class="checkbox"><input type="checkbox" name="recipient" value="${index}"> Include ${escape(recipient.insurer)}</label>
            <p>Policies · ${recipient.policies.map(escape).join(', ')}</p>
            ${documents.length ? `<p>Documents to include</p>${documents.map((document, documentIndex) => `
              <label class="checkbox"><input type="checkbox" name="documents-${index}" value="${documentIndex}"> ${escape(document.name)} · ${escape(document.type)}</label>`).join('')}`
              : '<p>No supporting documents recorded.</p>'}
          </fieldset>`).join('')}</div>
        <p>Confirm the recipients to create a ticket in each insurer’s inbox.</p>
        <button>Confirm &amp; submit</button>
        <p class="feedback" data-submission-feedback role="status"></p>
      </form>` : '<p class="empty-state">No policies matched this incident. Check your <a href="../policies-gaps/policies.html">policy records</a> first.</p>'}
    </details>`;
  }

  function createTickets(claim, form) {
    const selected = new Set(form.getAll('recipient'));
    const documents = claim.documents ?? [];
    return recipients(claim).flatMap((recipient, index) => {
      if (!selected.has(String(index))) return [];
      const included = new Set(form.getAll(`documents-${index}`));
      return [{
        ...recipient,
        number: `TKT-${String(claim.number).padStart(3, '0')}-${String(index + 1).padStart(2, '0')}`,
        date: today(),
        documents: documents.filter((document, position) => included.has(String(position)))
      }];
    });
  }

  function render() {
    const claims = Shield.state.claims.filter(claim => filter.value === 'all' || group(claim) === filter.value);
    list.innerHTML = claims.length ? `<div class="stack">${claims.reverse().map(claim => `
      <article class="managed-record" id="${escape(anchor(claim))}" data-claim="${escape(claim.id)}" tabindex="-1">
        <div class="section-row">
          <h3>${reference(claim)} · ${escape(claim.category)} incident · ${date(claim.incidentDate)}</h3>
          <div class="actions">
            <span class="badge" data-claim-badge>${escape(displayStatus(claim))}</span>
            <button type="button" class="secondary remove-claim" data-remove-claim aria-label="Remove ${reference(claim)}">Remove</button>
          </div>
        </div>
        <p>${escape(claim.description)}</p>
        ${claim.tickets?.length ? '' : `<h4>Potentially relevant policies</h4>
        ${claim.packs.length ? claim.packs.map((pack, packIndex) => `
          <section class="claim-pack" id="${escape(anchor(claim, packIndex))}" tabindex="-1">
            <h4>${escape(pack.policy)} · ${escape(pack.insurer)}</h4>
            <p>Preparation checklist. Check off each item you have ready.</p>
            ${pack.items.map((item, itemIndex) => `<label class="checkbox">
              <input type="checkbox" data-pack="${packIndex}" data-item="${itemIndex}"${item.done ? ' checked' : ''}> ${escape(item.label)}
            </label>`).join('')}
          </section>`).join('')
          : '<p class="empty-state">No policy matched this incident category when the draft was created. Review your policy records and check with your insurer.</p>'}`}
        <section class="claim-documents">
          <h4>Documents</h4>
          <p>File names and document types are saved in this browser. Use sample files and check off each item after reviewing it.</p>
          <div data-claim-documents>${renderDocuments(claim.documents ?? [])}</div>
          <form data-document-form aria-label="Record a document for ${reference(claim)}">
            <div class="form-grid">
              <label>Document<input type="file" name="document" required></label>
              <label>Document type<select name="documentType">
                <option>General supporting document</option>
                ${[...new Set(claim.packs.flatMap(pack => pack.items.map(item => item.label)))].map(label =>
                  `<option>${escape(label)}</option>`).join('')}
              </select></label>
            </div>
            <button class="secondary">Record document</button>
          </form>
        </section>
        <div data-claim-submission>${renderSubmission(claim)}</div>
        ${claim.tickets?.length ? '' : `<form class="claim-status" aria-label="Update claim status">
          <label>Claim status<select name="status">${statuses.map(status =>
            `<option value="${status}"${claim.status === status ? ' selected' : ''}>${statusLabel(status)}</option>`).join('')}</select></label>
          <button class="secondary">Save status</button>
        </form>`}
        <p class="feedback" data-claim-feedback role="status"></p>
        <details>
          <summary>Status history</summary>
          <ul class="plain-list" data-claim-history>${[...claim.history].reverse().map(entry =>
            `<li>${date(entry.date)} · ${escape(statusLabel(entry.status))}</li>`).join('')}</ul>
        </details>
      </article>`).join('')}</div>` : `<p class="empty-state">${filter.value === 'all'
      ? 'No incidents recorded yet.' : 'No claims match this filter.'}</p>`;
  }

  filter.addEventListener('change', () => {
    notify('claim-list-feedback', '');
    refresh();
    render();
  });

  intake.addEventListener('submit', event => {
    event.preventDefault();
    const incident = Shield.formValues(intake);
    if (!incident.description) {
      notify('incident-feedback', 'Describe the fictional incident.');
      return;
    }

    refresh();
    const { state } = Shield;
    const packs = state.policies.filter(policy => policy.category === incident.category).map(policy => ({
      policy: policy.name, insurer: policy.insurer,
      items: checklists[incident.category].map(label => ({ label, done: false }))
    }));
    const claim = {
      ...incident, id: Shield.uid(), number: state.nextClaimNumber, packs, status: 'Draft',
      history: [{ date: today(), status: 'Draft created' }]
    };
    state.claims.push(claim);
    state.nextClaimNumber += 1;
    Shield.save();
    intake.reset();
    intake.elements.namedItem('incidentDate').value = today();
    if (filter.value !== 'all') filter.value = 'draft';
    notify('incident-feedback', packs.length
      ? `${reference(claim)} draft saved with ${packs.length} example ${packs.length === 1 ? 'checklist' : 'checklists'}.`
      : `${reference(claim)} draft saved. Review whether any policies apply.`);
    render();
  });

  list.addEventListener('click', event => {
    const button = event.target.closest('[data-remove-claim]');
    if (!button) return;

    const { claim: id } = button.closest('[data-claim]').dataset;
    refresh();
    const { state } = Shield;
    const index = state.claims.findIndex(claim => claim.id === id);
    if (index === -1) return;

    const number = reference(state.claims[index]);
    if (!window.confirm(`Remove ${number} and its checklists, document records, tickets, and status history from this browser?`)) return;

    state.claims.splice(index, 1);
    Shield.save();
    syncTickets();
    render();
    filter.focus();
    notify('claim-list-feedback', `${number} removed.`);
  });

  list.addEventListener('change', event => {
    const { pack, item } = event.target.dataset;
    if (pack === undefined || item === undefined) return;
    const article = event.target.closest('[data-claim]');
    refresh();
    const claim = Shield.state.claims.find(claim => claim.id === article.dataset.claim);
    if (!claim) { render(); return; }
    claim.packs[pack].items[item].done = event.target.checked;
    Shield.save();
    article.querySelector('[data-claim-feedback]').textContent = 'Checklist updated.';
  });

  list.addEventListener('submit', event => {
    event.preventDefault();
    const article = event.target.closest('[data-claim]');
    refresh();
    const claim = Shield.state.claims.find(claim => claim.id === article.dataset.claim);
    if (!claim) { render(); return; }
    const feedback = article.querySelector('[data-claim-feedback]');
    const submission = article.querySelector('[data-claim-submission]');
    if (event.target.matches('[data-submission-form]')) {
      if (claim.tickets?.length) return;
      const tickets = createTickets(claim, new FormData(event.target));
      if (!tickets.length) {
        event.target.querySelector('[data-submission-feedback]').textContent = 'Select at least one insurer to create a submission ticket.';
        event.target.querySelector('[name="recipient"]').focus();
        return;
      }
      const previousStatus = claim.status;
      claim.tickets = tickets;
      claim.status = 'Submitted';
      claim.history.push({ date: today(), status: 'Submission tickets created' });
      if (!Shield.save()) {
        delete claim.tickets;
        claim.status = previousStatus;
        claim.history.pop();
        event.target.querySelector('[data-submission-feedback]').textContent =
          'The browser could not save the ticket. Try again after browser storage is available.';
        return;
      }
      if (filter.value !== 'all') filter.value = 'open';
      render();
      document.getElementById(`${anchor(claim)}-tickets`).focus();
      const ticketNumbers = tickets.map(ticket => ticket.number).join(', ');
      notify('claim-list-feedback', `${tickets.length === 1 ? 'Ticket' : 'Tickets'} created successfully · ${ticketNumbers}.`);
      notify('ticket-delivery-feedback', 'Sending tickets to the insurer inbox…');
      syncTickets();
      return;
    }

    const values = Shield.formValues(event.target);
    if (event.target.matches('[data-document-response]')) {
      const form = event.target;
      const document = values.documentIndex === '' ? null : claim.documents?.[Number(values.documentIndex)];
      if (!document) return;
      form.querySelector('button').disabled = true;
      deliveryQueue = deliveryQueue.then(async () => {
        try {
          const { ticketNumber, requestId } = form.dataset;
          const source = localStorage.getItem(sourceKey);
          await deliveryRequest('PATCH', { source, id: ticketId(claim, ticketNumber), requestId, document });
          feedback.textContent = `Shared ${document.name} with the insurer.`;
        } catch (error) {
          form.querySelector('button').disabled = false;
          feedback.textContent = error.message;
        }
      });
      return;
    }

    if (event.target.matches('[data-document-form]')) {
      if (!values.document.name) {
        feedback.textContent = 'Choose a sample file to record.';
        return;
      }
      (claim.documents ??= []).push({ name: values.document.name, type: values.documentType });
      Shield.save();
      article.querySelector('[data-claim-documents]').innerHTML = renderDocuments(claim.documents);
      submission.innerHTML = renderSubmission(claim);
      event.target.reset();
      feedback.textContent = 'Document recorded.';
      return;
    }

    const { status } = values;
    if (claim.tickets?.length || !statuses.includes(status)) return;
    if (status === claim.status) {
      feedback.textContent = 'Status is already up to date.';
      return;
    }
    claim.status = status;
    claim.history.push({ date: today(), status });
    Shield.save();
    if (filter.value !== 'all' && group(claim) !== filter.value) {
      render();
      filter.focus();
      notify('claim-list-feedback', `${reference(claim)} status saved as ${statusLabel(status)}.`);
      return;
    }
    article.querySelector('[data-claim-badge]').textContent = statusLabel(status);
    submission.innerHTML = renderSubmission(claim);
    const entry = document.createElement('li');
    entry.textContent = `${date(today())} · ${statusLabel(status)}`;
    article.querySelector('[data-claim-history]').prepend(entry);
    feedback.textContent = 'Manual status saved.';
  });

  retryDelivery.addEventListener('click', syncTickets);
  render();
  syncTickets();
  window.addEventListener('focus', pollReviews);
  window.setInterval(pollReviews, 3000);
  const target = document.getElementById(window.location.hash.slice(1));
  if (target && list.contains(target)) {
    if (target.matches('details.claim-submission')) target.open = true;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'start' });
  }
})();

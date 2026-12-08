(() => {
  const { date, escape, notify } = Shield;
  const intake = document.getElementById('incident-form');
  const intakePanel = document.getElementById('incident-panel');
  const report = document.getElementById('report-incident');
  const list = document.getElementById('claim-list');
  const filters = document.getElementById('claim-filters');
  const search = document.getElementById('claim-search');
  const retryDelivery = document.getElementById('retry-ticket-delivery');
  const today = ShieldDemoData.dateFromToday;
  const { statuses, group, statusLabel, reference, anchor, recipients, nextAction, refresh } = ClaimRecords;
  const sourceKey = Shield.storageKey + '-ticket-source';
  const sampleSource = Shield.smeWorkspace?.sample?.source;
  const deliveryUrl = ShieldShell.accountPath('/api/preview/claim-tickets');
  let deliveryQueue = Promise.resolve();
  let polling = false;

  intake.elements.namedItem('incidentDate').value = today();
  intake.elements.namedItem('incidentDate').max = today();
  const requestedFilter = new URLSearchParams(window.location.search).get('status');
  let activeFilter = ['draft', 'open', 'resolved'].includes(requestedFilter) ? requestedFilter : 'all';
  const checklists = ShieldDemoData.claimDocumentTypes;
  const previewFormats = new Set(['image/jpeg', 'image/png', 'image/webp']);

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
      if (activeFilter !== 'all' && previousGroup !== group(claim)) filterChanged = true;
    }
    if (!changed.length) return;
    Shield.save();
    if (filterChanged) {
      render();
      return;
    }
    updateFilters();
    for (const claim of changed) {
      const article = document.getElementById(anchor(claim));
      if (!article) continue;
      updateSummary(article, claim);
      updateSubmission(article, claim);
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
      policies: ticket.policies, policyIds: ticket.policyIds, documents: ticket.documents,
      id: ticketId(claim, ticket.number), business: profile.name,
      category: claim.category, incidentDate: claim.incidentDate, description: claim.description
    })));
  }

  function deliveryFeedback(message) {
    const feedback = document.getElementById('ticket-delivery-feedback');
    feedback.textContent = message;
    feedback.hidden = !message;
  }

  async function publishTickets(announce = false) {
    try {
      refresh();
      const tickets = deliveryTickets();
      let source = sampleSource ?? localStorage.getItem(sourceKey);
      if (!source && !tickets.length) return;
      if (!source) {
        source = Shield.uid();
        localStorage.setItem(sourceKey, source);
      }
      await deliveryRequest('PUT', { source, tickets });
      if (announce || !retryDelivery.hidden) {
        deliveryFeedback(tickets.length ? 'Tickets delivered to the selected insurers.' : '');
      }
      retryDelivery.hidden = true;
    } catch {
      retryDelivery.hidden = false;
      deliveryFeedback('The preview could not sync your tickets. Retry delivery and open the insurer inbox at the same address.');
    }
  }

  function syncTickets(announce = false) {
    deliveryQueue = deliveryQueue.then(() => publishTickets(announce));
  }

  function pollReviews() {
    if (polling) return;
    polling = true;
    deliveryQueue = deliveryQueue.then(async () => {
      try {
        refresh();
        const tickets = deliveryTickets();
        if (!tickets.length) return;
        const source = sampleSource ?? localStorage.getItem(sourceKey);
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

  async function uploadPreview(file) {
    const bitmap = await createImageBitmap(file);
    let image;
    try {
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d', { alpha: false });
      for (const maximum of [1000, 720, 480]) {
        const scale = Math.min(1, maximum / Math.max(bitmap.width, bitmap.height));
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        context.fillStyle = '#fff';
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        image = canvas.toDataURL('image/jpeg', 0.75).split(',')[1];
        if (image.length <= 345000) break;
      }
    } finally {
      bitmap.close();
    }
    const response = await fetch(ShieldShell.accountPath('/api/auth/claim-evidence'), {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ image })
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error ?? 'The image could not be recorded.');
    return result.id;
  }

  function ticketStatus(ticket) {
    const status = ticket.review?.status;
    return status === 'New' ? 'Awaiting review' : status ?? 'Submitted';
  }

  function displayStatus(claim) {
    if (!claim.tickets?.length) return statusLabel(claim.status);
    if (claim.tickets.length === 1) return ticketStatus(claim.tickets[0]);
    return group(claim) === 'resolved' ? 'Review complete' : 'Submitted';
  }

  function badgeTone(status) {
    if (status === 'Declined') return 'declined';
    if (['Documents requested', 'Missing checklist items'].includes(status)) return 'pending';
    if (['Draft', 'Awaiting review'].includes(status)) return 'neutral';
    return 'active';
  }

  function updateSummary(record, claim) {
    const status = displayStatus(claim);
    const badge = record.querySelector('[data-claim-badge]');
    badge.textContent = status;
    badge.dataset.tone = badgeTone(status);
    const action = record.querySelector('[data-claim-next]');
    action.textContent = nextAction(claim)?.label ?? '';
    action.hidden = !action.textContent;
  }

  function renderRequests(claim, ticket) {
    const requests = ticket.review?.requests ?? [];
    if (!requests.length) return '';
    const documents = claim.documents ?? [];
    return `<section class="claim-requests">
      <h5>Document requests</h5>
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
              : `<p><a href="#${escape(anchor(claim))}-record-document">Record a document</a> to share it with the insurer.</p>`}
        </div>`).join('')}
    </section>`;
  }

  function renderSubmission(claim) {
    if (claim.tickets?.length) {
      return `<section class="claim-submission claim-section" id="${escape(anchor(claim))}-tickets" tabindex="-1">
        <h3>Insurer tickets</h3>
        <div class="stack">${claim.tickets.map(ticket => `
          <article class="claim-pack" id="ticket-${escape(ticket.number)}" tabindex="-1">
            <div class="section-row">
              <div><h4>${escape(ticket.insurer)}</h4><p class="claim-row-meta">${escape(ticket.number)}</p></div>
              <span class="badge claim-badge" data-ticket-status data-tone="${badgeTone(ticketStatus(ticket))}">${escape(ticketStatus(ticket))}</span>
            </div>
            <p>Created ${date(ticket.date)} · ${ticket.policies.map(escape).join(', ')}</p>
            ${ticket.review?.decisionReason ? `<div class="claim-requests"><h5>Decision reason</h5><p>${escape(ticket.review.decisionReason)}</p></div>` : ''}
            ${ticket.documents.length ? renderDocuments(ticket.documents) : '<p>No supporting documents included.</p>'}
            ${renderRequests(claim, ticket)}
          </article>`).join('')}</div>
      </section>`;
    }
    if (!['Draft', 'Documents needed', 'Ready to submit'].includes(claim.status)) return '';

    const insurers = recipients(claim);
    const documents = claim.documents ?? [];
    return `<details class="claim-submission claim-section claim-disclosure" id="${escape(anchor(claim))}-submission" tabindex="-1">
      <summary>Review &amp; submit</summary>
      <p>Select the insurers and documents to include with this incident.</p>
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

  function updateSubmission(record, claim) {
    const container = record.querySelector('[data-claim-submission]');
    const previous = container.querySelector('details');
    const form = previous?.querySelector('[data-submission-form]');
    const selected = form ? new FormData(form) : null;
    container.innerHTML = renderSubmission(claim);
    const disclosure = container.querySelector('details');
    if (!disclosure) return;
    disclosure.open = Boolean(previous?.open);
    if (selected) {
      for (const checkbox of disclosure.querySelectorAll('[type="checkbox"]')) {
        checkbox.checked = selected.getAll(checkbox.name).includes(checkbox.value);
      }
    }
  }

  function renderChecklists(claim) {
    return `<section class="claim-section stack">
      <h3>Policy checklists</h3>
      ${claim.packs.length ? claim.packs.map((pack, packIndex) => `
          <section class="claim-pack" id="${escape(anchor(claim, packIndex))}" tabindex="-1">
            <div><h4>${escape(pack.policy)}</h4><p class="claim-row-meta">${escape(pack.insurer)}</p></div>
            ${pack.items.map((item, itemIndex) => `<label class="checkbox">
              <input type="checkbox" data-pack="${packIndex}" data-item="${itemIndex}"${item.done ? ' checked' : ''}> ${escape(item.label)}
            </label>`).join('')}
          </section>`).join('')
        : '<p>No policies matched this incident category. <a href="../policies-gaps/policies.html">Review your policies</a>.</p>'}
    </section>`;
  }

  function renderClaim(claim) {
    const id = escape(anchor(claim));
    const number = reference(claim);
    const status = displayStatus(claim);
    const action = nextAction(claim)?.label;
    const submitted = Boolean(claim.tickets?.length);
    return `<details class="claim-record" id="${id}" data-claim="${escape(claim.id)}" tabindex="-1">
      <summary class="claim-record-summary">
        <span class="claim-symbol" aria-hidden="true"></span>
        <span class="claim-row-text">
          <strong class="claim-row-title">${escape(claim.category)} incident</strong>
          <span class="claim-row-meta">${number} · ${date(claim.incidentDate)}</span>
          <span class="claim-row-action" data-claim-next${action ? '' : ' hidden'}>${escape(action ?? '')}</span>
        </span>
        <span class="badge claim-badge" data-claim-badge data-tone="${badgeTone(status)}">${escape(status)}</span>
        <span class="claim-chevron" aria-hidden="true"></span>
      </summary>
      <div class="claim-body stack">
        <section class="claim-incident">
          <h3>Incident summary</h3>
          <p>${escape(claim.description)}</p>
        </section>
        <div class="claim-detail-grid">
          <div class="stack">
            ${submitted ? '' : renderChecklists(claim)}
            <div data-claim-submission>${renderSubmission(claim)}</div>
          </div>
          <section class="claim-section claim-documents stack" id="${id}-documents" tabindex="-1">
            <h3>Claim documents</h3>
            <div data-claim-documents>${renderDocuments(claim.documents ?? [])}</div>
            <details class="claim-disclosure" id="${id}-record-document" tabindex="-1">
              <summary>Record a document</summary>
              <form data-document-form aria-label="Record a document for ${number}">
                <div class="form-grid">
                  <label>Document file<input type="file" name="document" required></label>
                  <label>Document type<select name="documentType">
                    <option>General supporting document</option>
                    ${[...new Set(claim.packs.flatMap(pack => pack.items.map(item => item.label)))].map(label =>
                      `<option>${escape(label)}</option>`).join('')}
                  </select></label>
                </div>
                <p class="claim-row-meta">${Shield.smeWorkspace
                  ? 'JPG, PNG and WebP files can be previewed once you share them with the insurer. Other files are listed by name.'
                  : 'Files are listed by name. Sign in as an SME to share image previews.'}</p>
                <button type="submit" class="secondary">Record document</button>
              </form>
            </details>
          </section>
        </div>
        ${submitted ? '' : `<form class="claim-status" aria-label="Update claim status">
            <label>Claim status<select name="status">${statuses.map(status =>
              `<option value="${status}"${claim.status === status ? ' selected' : ''}>${statusLabel(status)}</option>`).join('')}</select></label>
            <button class="secondary">Save status</button>
          </form>`}
        <p class="feedback" data-claim-feedback role="status"></p>
        <div class="claim-record-footer">
          <details class="claim-disclosure" id="${id}-history">
            <summary>Status history</summary>
            <ul class="plain-list" data-claim-history>${[...claim.history].reverse().map(entry =>
              `<li>${date(entry.date)} · ${escape(statusLabel(entry.status))}</li>`).join('')}</ul>
          </details>
          <button type="button" class="secondary remove-claim" data-remove-claim aria-label="Remove ${number}">Remove claim</button>
        </div>
      </div>
    </details>`;
  }

  function updateFilters() {
    const claims = Shield.state.claims;
    const counts = { all: claims.length, draft: 0, open: 0, resolved: 0 };
    for (const claim of claims) counts[group(claim)] += 1;
    for (const button of filters.querySelectorAll('[data-claim-filter]')) {
      const status = button.dataset.claimFilter;
      button.setAttribute('aria-pressed', String(status === activeFilter));
      button.querySelector('strong').textContent = counts[status];
    }
  }

  function render() {
    const opened = [...list.querySelectorAll('details[open][id]')].map(disclosure => disclosure.id);
    const query = search.value.trim().toLowerCase();
    const claims = Shield.state.claims.filter(claim => {
      if (activeFilter !== 'all' && group(claim) !== activeFilter) return false;
      if (!query) return true;
      const fields = [reference(claim), claim.category, claim.description,
        ...claim.packs.flatMap(pack => [pack.insurer, pack.policy]),
        ...(claim.tickets ?? []).flatMap(ticket => [ticket.number, ticket.insurer])];
      return fields.join(' ').toLowerCase().includes(query);
    });
    updateFilters();
    notify('claim-results', `${claims.length} ${claims.length === 1 ? 'claim' : 'claims'} shown`);
    list.innerHTML = claims.length ? claims.reverse().map(renderClaim).join('') : `<div class="claim-queue-empty">
      <h3>${query || activeFilter !== 'all' ? 'No matching claims' : 'No claims yet'}</h3>
      <p>${query || activeFilter !== 'all' ? 'Try a different search or status.' : 'Report an incident to create your first claim draft.'}</p>
    </div>`;
    for (const id of opened) {
      const disclosure = document.getElementById(id);
      if (disclosure) disclosure.open = true;
    }
  }

  filters.addEventListener('click', event => {
    const button = event.target.closest('[data-claim-filter]');
    if (!button) return;
    activeFilter = button.dataset.claimFilter;
    notify('claim-list-feedback', '');
    refresh();
    render();
  });

  search.addEventListener('input', () => {
    refresh();
    render();
  });

  function toggleIntake(open) {
    intakePanel.hidden = !open;
    report.setAttribute('aria-expanded', String(open));
    if (open) intake.elements.namedItem('category').focus();
  }

  report.addEventListener('click', () => toggleIntake(intakePanel.hidden));
  document.getElementById('cancel-incident').addEventListener('click', () => {
    toggleIntake(false);
    report.focus();
  });

  function revealClaimTarget(id) {
    const target = document.getElementById(id);
    if (!target || !list.contains(target)) return;
    target.closest('[data-claim]').open = true;
    target.closest('details').open = true;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'start' });
  }

  function revealHash() {
    if (window.location.hash) revealClaimTarget(window.location.hash.slice(1));
  }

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
      policy: policy.name, insurer: policy.insurer, policyId: policy.number ? policy.id : undefined,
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
    if (activeFilter !== 'all') activeFilter = 'draft';
    search.value = '';
    notify('incident-feedback', '');
    notify('claim-list-feedback', `${reference(claim)} draft saved.`);
    toggleIntake(false);
    render();
    revealClaimTarget(anchor(claim));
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
    filters.querySelector('[aria-pressed="true"]').focus();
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
    updateSummary(article, claim);
    article.querySelector('[data-claim-feedback]').textContent = 'Checklist updated.';
  });

  list.addEventListener('submit', async event => {
    event.preventDefault();
    const article = event.target.closest('[data-claim]');
    refresh();
    const claim = Shield.state.claims.find(claim => claim.id === article.dataset.claim);
    if (!claim) { render(); return; }
    const feedback = article.querySelector('[data-claim-feedback]');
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
      if (activeFilter !== 'all') activeFilter = 'open';
      render();
      revealClaimTarget(`${anchor(claim)}-tickets`);
      const ticketNumbers = tickets.map(ticket => ticket.number).join(', ');
      notify('claim-list-feedback', `${tickets.length === 1 ? 'Ticket' : 'Tickets'} created successfully · ${ticketNumbers}.`);
      deliveryFeedback('Sending tickets to the insurer inbox…');
      syncTickets(true);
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
          const source = sampleSource ?? localStorage.getItem(sourceKey);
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
      const form = event.target;
      const button = form.querySelector('button');
      const documentRecord = { name: values.document.name, type: values.documentType };
      button.disabled = true;
      try {
        if (Shield.smeWorkspace && previewFormats.has(values.document.type)) {
          feedback.textContent = 'Preparing the photo preview…';
          documentRecord.evidenceId = await uploadPreview(values.document);
        }
        refresh();
        const current = Shield.state.claims.find(record => record.id === claim.id);
        if (!current) throw new Error('This claim was removed before the document was recorded.');
        (current.documents ??= []).push(documentRecord);
        if (!Shield.save()) throw new Error('The browser could not save this document record.');
        const visible = document.getElementById(anchor(current));
        if (visible) {
          visible.querySelector('[data-claim-documents]').innerHTML = renderDocuments(current.documents);
          updateSubmission(visible, current);
          visible.querySelector('[data-document-form]').reset();
          visible.querySelector('[data-claim-feedback]').textContent = 'Document recorded.';
        }
      } catch (error) {
        feedback.textContent = error.message;
      } finally {
        button.disabled = false;
      }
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
    if (activeFilter !== 'all' && group(claim) !== activeFilter) {
      render();
      filters.querySelector('[aria-pressed="true"]').focus();
      notify('claim-list-feedback', `${reference(claim)} status saved as ${statusLabel(status)}.`);
      return;
    }
    updateFilters();
    updateSummary(article, claim);
    updateSubmission(article, claim);
    const entry = document.createElement('li');
    entry.textContent = `${date(today())} · ${statusLabel(status)}`;
    article.querySelector('[data-claim-history]').prepend(entry);
    feedback.textContent = 'Manual status saved.';
  });

  retryDelivery.addEventListener('click', () => syncTickets(true));
  render();
  syncTickets();
  window.addEventListener('focus', pollReviews);
  window.setInterval(pollReviews, 3000);
  window.addEventListener('hashchange', revealHash);
  revealHash();
})();

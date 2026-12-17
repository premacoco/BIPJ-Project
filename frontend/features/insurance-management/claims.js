(() => {
  const { date, escape, notify } = Shield;
  const intake = document.getElementById('incident-form');
  const intakePanel = document.getElementById('incident-panel');
  const report = document.getElementById('report-incident');
  const list = document.getElementById('claim-list');
  const filters = document.getElementById('claim-filters');
  const search = document.getElementById('claim-search');
  const insurerFilter = document.getElementById('claim-insurer');
  const retryDelivery = document.getElementById('retry-ticket-delivery');
  const today = ShieldDemoData.dateFromToday;
  const { statuses, group, statusLabel, reference, anchor, recipients, matchingPacks, nextAction, refresh } = ClaimRecords;
  const sourceKey = Shield.storageKey + '-ticket-source';
  const sampleSource = Shield.smeWorkspace?.sample?.source;
  const deliveryUrl = ShieldShell.accountPath('/api/preview/claim-tickets');
  const aiStatusUrl = ShieldShell.accountPath('/api/ai/status');
  const aiAssistUrl = ShieldShell.accountPath('/api/ai/claim-assist');
  const analyseAiButton = document.getElementById('analyse-incident-ai');
  const aiStatusBadge = document.getElementById('ai-status-badge');
  const aiRoutingPreview = document.getElementById('ai-routing-preview');
  const intakeExpensesDisclosure = document.getElementById('intake-expenses-disclosure');
  const intakeExpenseRows = document.getElementById('intake-expense-rows');
  const intakeAddExpense = document.getElementById('intake-add-expense');
  const intakeExpenseTotal = document.getElementById('intake-expense-total');
  let pendingAiRouting = null;
  let aiStatusChecked = false;
  let deliveryQueue = Promise.resolve();
  let polling = false;
  const submitting = new Set();

  intake.elements.namedItem('incidentDate').value = today();
  intake.elements.namedItem('incidentDate').max = today();
  const requestedFilter = new URLSearchParams(window.location.search).get('status');
  let activeFilter = ['draft', 'open', 'resolved'].includes(requestedFilter) ? requestedFilter : 'all';
  const previewFormats = new Set(['image/jpeg', 'image/png', 'image/webp']);

  function ticketId(claim, number) {
    return `${claim.id}:${number}`;
  }

  function updateReviews(updates) {
    refresh();
    const byId = new Map(updates.map(ticket => [ticket.id, ticket]));
    const changed = [];
    let filterChanged = false;
    for (const claim of Shield.state.claims) {
      const previousGroup = group(claim);
      let updated = false;
      for (const ticket of claim.tickets ?? []) {
        const { review, expenses } = byId.get(ticketId(claim, ticket.number)) ?? {};
        if (expenses && JSON.stringify(expenses) !== JSON.stringify(claim.expenses)) {
          claim.expenses = expenses;
          updated = true;
        }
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
      const expensesSection = article.querySelector('[data-claim-expenses]');
      if (claim.expenses && expensesSection?.querySelector('[data-expense-form]')) {
        expensesSection.innerHTML = renderExpenses(claim);
      }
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

  function deliveryFeedback(message) {
    const feedback = document.getElementById('ticket-delivery-feedback');
    feedback.textContent = message;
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
        deliveryFeedback('Some older tickets could not be synced. An eligible policy is required for the incident date.');
        retryDelivery.hidden = true;
        return;
      }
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
    if (polling || !Shield.smeWorkspace) return;
    polling = true;
    deliveryQueue = deliveryQueue.then(async () => {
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
    if (['Documents requested', 'Missing checklist items', 'Partially approved'].includes(status)) return 'pending';
    if (['Draft', 'Awaiting review'].includes(status)) return 'neutral';
    return 'active';
  }

  function amountLabel(claim) {
    if (!claim.expenses?.length) return '';
    const claimed = `${ClaimAmounts.format(ClaimAmounts.total(claim.expenses))} claimed`;
    const decision = claim.tickets?.length === 1 ? claim.tickets[0].review?.decision : null;
    return decision ? `${claimed} · ${ClaimAmounts.format(decision.approved)} approved` : claimed;
  }

  function updateSummary(record, claim) {
    const status = displayStatus(claim);
    const badge = record.querySelector('[data-claim-badge]');
    badge.textContent = status;
    badge.dataset.tone = badgeTone(status);
    const action = record.querySelector('[data-claim-next]');
    action.textContent = nextAction(claim)?.label ?? '';
    action.hidden = !action.textContent;
    record.querySelector('[data-claim-amount]').textContent = amountLabel(claim);
  }

  function expenseRow(item, removable) {
    return `<div class="claim-expense-row" data-expense-row>
      <label>Expense description<input name="description" maxlength="140" required value="${escape(item?.description ?? '')}"></label>
      <label>Amount (SGD)<input name="amount" type="number" inputmode="decimal" min="0.01" max="999999999.99" step="0.01" required value="${item ? (item.amount / 100).toFixed(2) : ''}"></label>
      ${removable ? '<button type="button" class="secondary" data-remove-expense>Remove item</button>' : ''}
    </div>`;
  }

  function renderExpenses(claim) {
    const items = claim.expenses ?? [];
    const suggested = !items.length && Array.isArray(claim.suggestedExpenses) ? claim.suggestedExpenses : [];
    const submitted = Boolean(claim.tickets?.length);
    const editable = !submitted || (!items.length && ClaimRecords.group(claim) !== 'resolved');
    const table = items.length ? `<ul class="plain-list claim-expense-list">${items.map(item =>
      `<li><span>${escape(item.description)}</span><strong>${ClaimAmounts.format(item.amount)}</strong></li>`).join('')}</ul>` : '';
    if (!editable) return table || '<p>No claim amount was recorded.</p>';
    const seedRows = items.length
      ? items.map((item, index) => expenseRow(item, index > 0)).join('')
      : suggested.length
        ? suggested.map((item, index) => `<div class="claim-expense-row" data-expense-row>
            <label>Expense description<input name="description" maxlength="140" required value="${escape(item.description ?? '')}"></label>
            <label>Amount (SGD)<input name="amount" type="number" inputmode="decimal" min="0.01" max="999999999.99" step="0.01" required value="${Number.isFinite(item.amount) && item.amount > 0 ? (item.amount / 100).toFixed(2) : ''}"></label>
            ${index > 0 ? '<button type="button" class="secondary" data-remove-expense>Remove item</button>' : ''}
          </div>`).join('')
        : expenseRow(null, false);
    return `${table}<details class="record-disclosure"${items.length ? '' : ' open'}>
      <summary>${items.length ? 'Edit claimed expenses' : 'Enter claimed expenses'}</summary>
      <form data-expense-form>
        <div class="stack" data-expense-rows>${seedRows}</div>
        <div class="actions">
          <button type="button" class="secondary" data-add-expense${(items.length || suggested.length) >= ClaimAmounts.maxItems ? ' disabled' : ''}>Add expense</button>
          <button type="submit">Save expenses</button>
        </div>
        <output data-expense-total>Total claimed · ${ClaimAmounts.format(ClaimAmounts.total(items))}</output>
        <p class="feedback" data-expense-feedback role="status"></p>
      </form>
    </details>`;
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
            ${ticket.review?.decision ? ClaimAmounts.renderDecision(ticket.review.decision) : ''}
            ${ticket.review?.decisionReason ? `<div class="claim-requests"><h5>Decision reason</h5><p>${escape(ticket.review.decisionReason)}</p></div>` : ''}
            ${ticket.documents.length ? renderDocuments(ticket.documents) : '<p>No supporting documents included.</p>'}
            ${renderRequests(claim, ticket)}
          </article>`).join('')}</div>
      </section>`;
    }
    if (!['Draft', 'Documents needed', 'Ready to submit'].includes(claim.status)) return '';

    const insurers = recipients(claim);
    const documents = claim.documents ?? [];
    const autoOpenSubmission = Boolean(Shield.smeWorkspace && insurers.length && claim.aiRouting && claim.expenses?.length);
    return `<details class="claim-submission claim-section claim-disclosure" id="${escape(anchor(claim))}-submission" tabindex="-1"${autoOpenSubmission ? ' open' : ''}>
      <summary>Review &amp; submit</summary>
      ${!Shield.smeWorkspace ? '<p class="empty-state"><a href="../../login.html">Log in as an SME</a> to send a claim to an insurer.</p>'
      : insurers.length ? `<p>Choose from insurers with a matching policy in effect on ${date(claim.incidentDate)}.</p>
      <form data-submission-form>
        <p>${claim.expenses?.length ? `Amount claimed · ${ClaimAmounts.format(ClaimAmounts.total(claim.expenses))}`
          : 'Save your claimed expenses before submitting.'}</p>
        <div class="stack">${insurers.map(recipient => `
          <fieldset class="claim-pack${recipient.aiRecommended ? ' claim-pack-recommended' : ''}">
            <legend>${escape(recipient.insurer)}${recipient.aiRecommended ? ' <span class="badge">AI recommended</span>' : ''}</legend>
            <label class="checkbox"><input type="checkbox" name="recipient" value="${escape(recipient.key)}"${recipient.aiRecommended ? ' checked' : ''}> Include ${escape(recipient.insurer)}</label>
            <p>Policies · ${recipient.policies.map(escape).join(', ')}</p>
            ${documents.length ? `<p>Documents to include</p>${documents.map((document, documentIndex) => `
              <label class="checkbox"><input type="checkbox" name="documents-${escape(recipient.key)}" value="${documentIndex}"${recipient.aiRecommended ? ' checked' : ''}> ${escape(document.name)} · ${escape(document.type)}</label>`).join('')}`
              : '<p>No supporting documents recorded.</p>'}
          </fieldset>`).join('')}</div>
        <button>Confirm &amp; submit</button>
        <p class="feedback" data-submission-feedback role="status"></p>
      </form>` : '<p class="empty-state">No policies match this category and incident date. You can keep the incident as a draft and <a href="../policies-gaps/policies.html">check your policy records</a>.</p>'}
    </details>`;
  }

  function createTickets(claim, form) {
    const selected = new Set(form.getAll('recipient'));
    const documents = claim.documents ?? [];
    return recipients(claim).flatMap((recipient, index) => {
      if (!selected.has(recipient.key)) return [];
      const included = new Set(form.getAll(`documents-${recipient.key}`));
      return [{
        insurer: recipient.insurer,
        number: `TKT-${String(claim.number).padStart(3, '0')}-${String(index + 1).padStart(2, '0')}`,
        date: today(),
        documents: documents.filter((document, position) => included.has(String(position)))
      }];
    });
  }

  async function submitClaim(id, form, selected) {
    const feedback = form.querySelector('[data-submission-feedback]');
    const button = form.querySelector('button');
    const selectedCount = selected.getAll('recipient').length;
    feedback.textContent = 'Checking the policies for your incident date…';
    try {
      await Shield.updateIssuedPolicies('GET');
      refresh();
      const claim = Shield.state.claims.find(record => record.id === id);
      if (!claim || claim.tickets?.length) return;
      const tickets = createTickets(claim, selected);
      if (tickets.length !== selectedCount) {
        render();
        revealClaimTarget(`${anchor(claim)}-submission`);
        notify('claim-list-feedback', 'The policy matches changed. Review the draft before submitting.');
        return;
      }
      if (!Shield.save()) throw new Error('The browser could not save your claim draft. Try again when storage is available.');

      const staged = Shield.state.claims.map(record => record.id === id ? { ...record, tickets } : record);
      const updates = await deliveryRequest('PUT', { source: ticketSource(), tickets: deliveryTickets(staged) });
      const confirmed = new Map(updates.map(ticket => [ticket.id, ticket]));
      const delivered = tickets.flatMap(ticket => {
        const result = confirmed.get(ticketId(claim, ticket.number));
        return result ? [{ ...ticket, insurer: result.insurer, policies: result.policies, review: result.review }] : [];
      });
      if (!delivered.length) throw new Error('The insurer could not be matched to a policy in effect on the incident date. Your draft is saved.');

      refresh();
      const draftIndex = Shield.state.claims.findIndex(record => record.id === id);
      const current = draftIndex < 0 ? claim : Shield.state.claims.splice(draftIndex, 1)[0];
      Shield.state.claims.push(current);
      current.tickets = delivered;
      current.status = 'Submitted';
      current.history.push({ date: today(), status: 'Submission tickets created' });
      const saved = Shield.save();
      if (activeFilter !== 'all') activeFilter = 'open';
      if (!matchesInsurer(current)) insurerFilter.value = '';
      render();
      revealClaimTarget(`${anchor(current)}-tickets`);
      notify('claim-list-feedback', `Ticket references · ${delivered.map(ticket => ticket.number).join(', ')}.`);
      deliveryFeedback(saved ? (delivered.length === tickets.length ? 'Tickets delivered to the selected insurers.'
        : 'Tickets delivered to the insurers with matching policies. Check the ticket list for recipients.')
        : 'The insurers received the tickets. This browser could not save the ticket references.');
    } catch (error) {
      feedback.textContent = error.message;
    } finally {
      button.disabled = false;
      submitting.delete(id);
    }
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
          <section class="claim-pack${pack.aiPrimary ? ' claim-pack-recommended' : ''}" id="${escape(anchor(claim, packIndex))}" tabindex="-1">
            <div class="section-row">
              <div><h4>${escape(pack.policy)}</h4><p class="claim-row-meta">${pack.policyNumber ? `${escape(pack.policyNumber)} · ` : ''}${escape(pack.insurer)}</p></div>
              ${pack.aiPrimary ? '<span class="badge">Best match · AI routed</span>' : pack.aiRecommended ? '<span class="badge neutral">AI routed</span>' : ''}
            </div>
            ${pack.items.map((item, itemIndex) => `<label class="checkbox">
              <input type="checkbox" data-pack="${packIndex}" data-item="${itemIndex}"${item.done ? ' checked' : ''}> ${escape(item.label)}
            </label>`).join('')}
          </section>`).join('')
        : '<p>No policies matched the category and incident date. <a href="../policies-gaps/policies.html">Review your policies</a>.</p>'}
    </section>`;
  }

  function renderClaimAiSummary(claim) {
    const routing = claim.aiRouting;
    if (!routing) return '';
    const toneClass = routing.coverageStatus === 'unmatched'
      ? 'ai-routing-unmatched'
      : routing.coverageStatus === 'partial'
        ? 'ai-routing-partial'
        : '';
    const badgeText = routing.coverageStatus === 'unmatched'
      ? 'No active policy match'
      : routing.coverageStatus === 'partial'
        ? 'Partial / limit check'
        : 'Best policy routed';
    const badgeClass = routing.coverageStatus === 'covered' ? 'badge' : 'badge warning';
    const primary = routing.primaryPolicy;
    return `<div class="ai-routing-card ${toneClass}">
      <div class="section-row">
        <strong>${primary ? `AI routed to ${escape(primary.name)} (${escape(primary.insurer)})` : 'AI policy check: no matching active policy'}</strong>
        <span class="${badgeClass}">${escape(badgeText)}</span>
      </div>
      <p>${escape(routing.routingReasoning)}</p>
      ${primary ? `<p class="claim-row-meta">${primary.number ? `${escape(primary.number)} · ` : ''}Coverage limit ${Shield.money(primary.limit)} · Suggested evidence: ${escape(routing.suggestedDocumentType)}</p>`
        : `<p class="claim-row-meta"><a href="../insurance-options/index.html?category=${encodeURIComponent(claim.category)}">Browse ${escape(claim.category.toLowerCase())} insurance options</a></p>`}
    </div>`;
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
          <span class="claim-row-meta" data-claim-amount>${amountLabel(claim)}</span>
          <span class="claim-row-action" data-claim-next${action ? '' : ' hidden'}>${escape(action ?? '')}</span>
        </span>
        <span class="badge claim-badge" data-claim-badge data-tone="${badgeTone(status)}">${escape(status)}</span>
        <span class="claim-chevron" aria-hidden="true"></span>
      </summary>
      <div class="claim-body stack">
        <section class="claim-incident">
          <h3>Incident summary</h3>
          <p>${escape(claim.description)}</p>
          ${renderClaimAiSummary(claim)}
        </section>
        <div class="claim-detail-grid">
          <div class="stack">
            <section class="claim-section stack" id="${id}-expenses" tabindex="-1" aria-labelledby="${id}-expenses-heading">
              <h3 id="${id}-expenses-heading">Amount claimed</h3>
              <div class="stack" data-claim-expenses>${renderExpenses(claim)}</div>
            </section>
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
                      `<option${claim.aiRouting?.suggestedDocumentType === label ? ' selected' : ''}>${escape(label)}</option>`).join('')}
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

  function claimInsurers(claim) {
    return (claim.tickets?.length ? claim.tickets : claim.packs).map(record => record.insurer).filter(Boolean);
  }

  function matchesInsurer(claim) {
    return !insurerFilter.value || claimInsurers(claim).some(name => ShieldDemoData.insurerKey(name) === insurerFilter.value);
  }

  function updateInsurerOptions() {
    const selected = insurerFilter.value;
    const names = new Map();
    for (const claim of Shield.state.claims) {
      for (const name of claimInsurers(claim)) {
        const key = ShieldDemoData.insurerKey(name);
        if (key && !names.has(key)) names.set(key, name.trim());
      }
    }
    insurerFilter.replaceChildren(new Option('All insurers', ''), ...[...names].sort((a, b) =>
      a[1].localeCompare(b[1])).map(([key, name]) => new Option(name, key)));
    insurerFilter.value = names.has(selected) ? selected : '';
  }

  function updateFilters() {
    const claims = Shield.state.claims.filter(matchesInsurer);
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
    updateInsurerOptions();
    const claims = Shield.state.claims.filter(claim => {
      if (!matchesInsurer(claim) || (activeFilter !== 'all' && group(claim) !== activeFilter)) return false;
      if (!query) return true;
      const fields = [reference(claim), claim.category, claim.description,
        ...claim.packs.flatMap(pack => [pack.insurer, pack.policy]),
        ...(claim.tickets ?? []).flatMap(ticket => [ticket.number, ticket.insurer])];
      return fields.join(' ').toLowerCase().includes(query);
    });
    updateFilters();
    const filtered = query || insurerFilter.value || activeFilter !== 'all';
    notify('claim-results', `${claims.length} ${claims.length === 1 ? 'claim' : 'claims'} shown`);
    list.innerHTML = claims.length ? claims.reverse().map(renderClaim).join('') : `<div class="claim-queue-empty">
      <h3>${filtered ? 'No matching claims' : 'No claims yet'}</h3>
      <p>${filtered ? 'Try a different search, status or insurer.' : 'Report an incident to create your first claim draft.'}</p>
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
  insurerFilter.addEventListener('change', () => {
    refresh();
    render();
  });

  function intakeExpenseRowHtml(item = null, removable = true) {
    const amountVal = item?.amountSgd !== null && item?.amountSgd !== undefined && Number.isFinite(Number(item.amountSgd)) && Number(item.amountSgd) > 0
      ? Number(item.amountSgd).toFixed(2)
      : '';
    return `<div class="claim-expense-row" data-intake-expense-row>
      <label>Expense description<input name="intakeExpenseDescription" maxlength="140" placeholder="e.g. Emergency repair or recovery cost" value="${escape(item?.description ?? '')}"></label>
      <label>Amount (SGD)<input name="intakeExpenseAmount" type="number" inputmode="decimal" min="0.01" max="999999999.99" step="0.01" placeholder="0.00" value="${amountVal}"></label>
      ${removable ? '<button type="button" class="secondary" data-remove-intake-expense>Remove item</button>' : ''}
    </div>`;
  }

  function refreshIntakeExpenseTotal() {
    if (!intakeExpenseRows || !intakeExpenseTotal) return;
    const rows = [...intakeExpenseRows.querySelectorAll('[data-intake-expense-row]')];
    let total = 0;
    for (const row of rows) {
      const val = row.querySelector('[name="intakeExpenseAmount"]')?.value ?? '';
      total += ClaimAmounts.parse(val) ?? 0;
    }
    intakeExpenseTotal.textContent = `Total claimed · ${ClaimAmounts.format(total)}`;
    if (intakeAddExpense) intakeAddExpense.disabled = rows.length >= ClaimAmounts.maxItems;
  }

  function setIntakeExpenseItems(items = []) {
    if (!intakeExpenseRows) return;
    if (!items.length) {
      intakeExpenseRows.innerHTML = '';
      if (intakeExpensesDisclosure) intakeExpensesDisclosure.open = false;
      refreshIntakeExpenseTotal();
      return;
    }
    intakeExpenseRows.innerHTML = items.slice(0, ClaimAmounts.maxItems)
      .map((item, index) => intakeExpenseRowHtml(item, items.length > 1 || index > 0))
      .join('');
    if (intakeExpensesDisclosure) intakeExpensesDisclosure.open = true;
    refreshIntakeExpenseTotal();
  }

  function collectIntakeExpenses() {
    if (!intakeExpenseRows) return { expenses: null, suggestedExpenses: null, invalid: false };
    const rows = [...intakeExpenseRows.querySelectorAll('[data-intake-expense-row]')];
    const complete = [];
    const partial = [];
    for (const row of rows) {
      const description = (row.querySelector('[name="intakeExpenseDescription"]')?.value ?? '').trim();
      const rawAmount = (row.querySelector('[name="intakeExpenseAmount"]')?.value ?? '').trim();
      if (!description && !rawAmount) continue;
      if (!description && rawAmount) return { invalid: true, message: 'Enter an expense description for each SGD amount.' };
      if (rawAmount) {
        const cents = ClaimAmounts.parse(rawAmount);
        if (!cents || cents <= 0) return { invalid: true, message: 'Enter a valid positive SGD amount (up to 2 decimal places) for each claimed expense.' };
        complete.push({ description, amount: cents });
      } else {
        partial.push({ description, amount: null });
      }
    }
    const validated = complete.length ? ClaimAmounts.expensesFrom(complete) : null;
    if (complete.length && !validated) {
      return { invalid: true, message: 'Check your claimed expense descriptions and SGD amounts.' };
    }
    return {
      expenses: validated,
      suggestedExpenses: partial.length ? partial : null,
      invalid: false
    };
  }

  function clearAiIntakeState() {
    pendingAiRouting = null;
    if (aiRoutingPreview) {
      aiRoutingPreview.hidden = true;
      aiRoutingPreview.innerHTML = '';
      aiRoutingPreview.className = 'ai-routing-card';
    }
    for (const el of intake.querySelectorAll('.ai-autofilled')) {
      el.classList.remove('ai-autofilled');
    }
    setIntakeExpenseItems([]);
  }

  async function checkAiStatus() {
    if (aiStatusChecked || !aiStatusBadge || typeof fetch !== 'function') return;
    aiStatusChecked = true;
    try {
      const response = await fetch(aiStatusUrl);
      if (!response.ok) return;
      const result = await response.json();
      if (result.configured) {
        aiStatusBadge.textContent = `Groq AI ready · ${result.model}`;
        aiStatusBadge.className = 'badge';
      } else {
        aiStatusBadge.textContent = 'Set GROQ_API_KEY in .env to enable AI';
        aiStatusBadge.className = 'badge warning';
      }
    } catch {
      // Offline or static file preview; keep default badge.
    }
  }

  function policiesForAiAnalysis() {
    const rawPolicies = Shield.smeWorkspace?.issuedPolicies ?? Shield.state.policies ?? [];
    return rawPolicies.map(policy => {
      const matchingOption = Shield.insuranceOptions.find(option =>
        policy.optionId === option.id ||
        policy.name === option.name ||
        option.covers.some(([, cover]) => policy.name === `${option.name} — ${cover}`)
      );
      return {
        id: policy.id,
        number: policy.number ?? '',
        name: policy.name,
        insurer: policy.insurer,
        category: policy.category,
        limit: policy.limit,
        startsOn: policy.startsOn ?? '2000-01-01',
        renewal: policy.renewal,
        cancelledOn: policy.cancelledOn ?? null,
        clauses: policy.clauses ?? matchingOption?.clauses ?? [],
        exclusions: policy.exclusions ?? matchingOption?.exclusions ?? ''
      };
    });
  }

  function renderIntakeAiPreview(result) {
    if (!aiRoutingPreview) return;
    const toneClass = result.coverageStatus === 'unmatched'
      ? 'ai-routing-unmatched'
      : result.coverageStatus === 'partial'
        ? 'ai-routing-partial'
        : '';
    aiRoutingPreview.className = `ai-routing-card ${toneClass}`.trim();
    const primary = result.primaryPolicy;
    const secondary = (result.recommendedPolicies ?? []).slice(1);
    const badgeClass = result.coverageStatus === 'covered' ? 'badge' : 'badge warning';
    const badgeLabel = result.coverageStatus === 'unmatched'
      ? 'No matching active policy'
      : result.coverageStatus === 'partial'
        ? 'Partial cover / check limit'
        : 'Best policy match found';

    aiRoutingPreview.innerHTML = `
      <div class="section-row">
        <strong>${primary
          ? `Recommended policy: ${escape(primary.name)} (${escape(primary.insurer)})`
          : `No active ${escape(result.category.toLowerCase())} policy found`}</strong>
        <span class="${badgeClass}">${escape(badgeLabel)}</span>
      </div>
      <p>${escape(result.routingReasoning)}</p>
      ${primary ? `<p class="claim-row-meta">${primary.number ? `${escape(primary.number)} · ` : ''}Limit ${Shield.money(primary.limit)} · Suggested evidence: <strong>${escape(result.suggestedDocumentType)}</strong></p>` : ''}
      ${secondary.length ? `<p class="claim-row-meta">Additional eligible cover: ${secondary.map(policy => `${escape(policy.name)} (${escape(policy.insurer)}, ${Shield.money(policy.limit)})`).join(', ')}</p>` : ''}
      ${!primary ? `<p class="claim-row-meta">You can still save this incident as a draft and <a href="../insurance-options/index.html?category=${encodeURIComponent(result.category)}">explore ${escape(result.category.toLowerCase())} coverage options</a>.</p>` : ''}`;
    aiRoutingPreview.hidden = false;
  }

  async function runAiIncidentAnalysis() {
    const descriptionField = intake.elements.namedItem('description');
    const description = descriptionField.value.trim();
    if (!description) {
      notify('incident-feedback', 'Describe what was impacted first so Groq AI can analyse your policies.');
      descriptionField.focus();
      return;
    }

    analyseAiButton.disabled = true;
    const originalLabel = analyseAiButton.textContent;
    analyseAiButton.textContent = 'Analysing policies with Groq AI…';
    notify('incident-feedback', 'Checking your active policies and extracting claim details…');

    try {
      if (Shield.smeWorkspace) await Shield.updateIssuedPolicies('GET');
      refresh();
      const response = await fetch(aiAssistUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          description,
          today: today(),
          incidentDateHint: intake.elements.namedItem('incidentDate').value || today(),
          policies: policiesForAiAnalysis()
        })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(result.error || 'Groq AI could not analyse this incident right now.');
      }

      pendingAiRouting = {
        provider: result.provider,
        model: result.model,
        coverageStatus: result.coverageStatus,
        primaryPolicyId: result.primaryPolicy?.id ?? null,
        primaryPolicy: result.primaryPolicy ?? null,
        recommendedPolicyIds: result.recommendedPolicyIds ?? [],
        recommendedPolicies: result.recommendedPolicies ?? [],
        recommendedInsurers: result.recommendedInsurers ?? [],
        recommendedInsurerKeys: result.recommendedInsurerKeys ?? [],
        routingReasoning: result.routingReasoning ?? '',
        suggestedDocumentType: result.suggestedDocumentType ?? ''
      };

      const categoryField = intake.elements.namedItem('category');
      const dateField = intake.elements.namedItem('incidentDate');
      if (ShieldDemoData.categories.includes(result.category)) {
        categoryField.value = result.category;
        categoryField.classList.add('ai-autofilled');
      }
      if (result.incidentDate) {
        dateField.value = result.incidentDate;
        dateField.classList.add('ai-autofilled');
      }

      setIntakeExpenseItems(result.expenses ?? []);
      renderIntakeAiPreview(result);

      if (aiStatusBadge && result.model) {
        aiStatusBadge.textContent = `Groq AI · ${result.model}`;
        aiStatusBadge.className = 'badge';
      }
      notify('incident-feedback', result.primaryPolicy
        ? `Fields auto-filled and routed to ${result.primaryPolicy.name} (${result.primaryPolicy.insurer}). Review and click Save draft.`
        : `Category and date auto-filled (${result.category}). No active ${result.category.toLowerCase()} policy matched on ${date(result.incidentDate)}.`);
      Shield.toast?.({
        title: result.primaryPolicy ? 'Claim routed by Groq AI' : 'Coverage gap flagged by Groq AI',
        message: result.primaryPolicy
          ? `Best match: ${result.primaryPolicy.name} (${result.primaryPolicy.insurer})`
          : `No active ${result.category.toLowerCase()} policy covers this incident date.`,
        tone: result.primaryPolicy ? 'success' : 'neutral'
      });
    } catch (error) {
      notify('incident-feedback', error.message);
    } finally {
      analyseAiButton.disabled = false;
      analyseAiButton.textContent = originalLabel;
    }
  }

  analyseAiButton?.addEventListener('click', runAiIncidentAnalysis);

  intake.addEventListener('click', event => {
    const sampleChip = event.target.closest('[data-ai-sample]');
    if (sampleChip) {
      const descriptionField = intake.elements.namedItem('description');
      descriptionField.value = sampleChip.dataset.aiSample;
      descriptionField.focus();
      notify('incident-feedback', 'Sample incident loaded. Click “Analyse & route with AI” to route it against your policies.');
      return;
    }
    const removeRow = event.target.closest('[data-remove-intake-expense]');
    if (removeRow) {
      removeRow.closest('[data-intake-expense-row]')?.remove();
      refreshIntakeExpenseTotal();
    }
  });

  intakeAddExpense?.addEventListener('click', () => {
    if (!intakeExpenseRows) return;
    if (intakeExpenseRows.children.length >= ClaimAmounts.maxItems) return;
    intakeExpenseRows.insertAdjacentHTML('beforeend', intakeExpenseRowHtml(null, true));
    intakeExpenseRows.lastElementChild?.querySelector('input')?.focus();
    refreshIntakeExpenseTotal();
  });

  intakeExpenseRows?.addEventListener('input', event => {
    if (event.target.name === 'intakeExpenseAmount') refreshIntakeExpenseTotal();
  });

  function toggleIntake(open) {
    intakePanel.hidden = !open;
    report.setAttribute('aria-expanded', String(open));
    if (open) {
      checkAiStatus();
      intake.elements.namedItem('description').focus();
    }
  }

  report.addEventListener('click', () => toggleIntake(intakePanel.hidden));
  document.getElementById('cancel-incident').addEventListener('click', () => {
    clearAiIntakeState();
    notify('incident-feedback', '');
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
    const target = window.location.hash.slice(1);
    if (!target) return;
    if (!list.contains(document.getElementById(target)) && Shield.state.claims.some(claim =>
      target === anchor(claim) || target.startsWith(`${anchor(claim)}-`) ||
      claim.tickets?.some(ticket => target === `ticket-${ticket.number}`))) {
      activeFilter = 'all';
      search.value = '';
      insurerFilter.value = '';
      render();
    }
    revealClaimTarget(target);
  }

  intake.addEventListener('submit', async event => {
    event.preventDefault();
    const incident = Shield.formValues(intake);
    if (!incident.description) {
      notify('incident-feedback', 'Describe the fictional incident.');
      return;
    }
    const collectedExpenses = collectIntakeExpenses();
    if (collectedExpenses.invalid) {
      notify('incident-feedback', collectedExpenses.message);
      return;
    }

    const submit = intake.querySelector('[type="submit"]');
    submit.disabled = true;
    try {
      if (Shield.smeWorkspace) await Shield.updateIssuedPolicies('GET');
    } catch (error) {
      notify('incident-feedback', error.message);
      return;
    } finally {
      submit.disabled = false;
    }
    refresh();
    const { state } = Shield;
    const claim = {
      category: incident.category,
      incidentDate: incident.incidentDate,
      description: incident.description,
      ...(pendingAiRouting ? { aiRouting: pendingAiRouting } : {}),
      ...(collectedExpenses.expenses ? { expenses: collectedExpenses.expenses } : {}),
      ...(collectedExpenses.suggestedExpenses ? { suggestedExpenses: collectedExpenses.suggestedExpenses } : {}),
      id: Shield.uid(),
      number: state.nextClaimNumber,
      status: 'Draft',
      history: [{
        date: today(),
        status: pendingAiRouting?.primaryPolicy
          ? `Draft created · AI routed to ${pendingAiRouting.primaryPolicy.name}`
          : 'Draft created'
      }]
    };
    claim.packs = matchingPacks(claim);
    state.claims.push(claim);
    state.nextClaimNumber += 1;
    Shield.save();
    intake.reset();
    clearAiIntakeState();
    intake.elements.namedItem('incidentDate').value = today();
    if (activeFilter !== 'all') activeFilter = 'draft';
    if (!matchesInsurer(claim)) insurerFilter.value = '';
    search.value = '';
    notify('incident-feedback', '');
    notify('claim-list-feedback', claim.aiRouting?.primaryPolicy
      ? `${reference(claim)} draft saved and routed to ${claim.aiRouting.primaryPolicy.name} (${claim.aiRouting.primaryPolicy.insurer}).`
      : `${reference(claim)} draft saved.`);
    toggleIntake(false);
    render();
    revealClaimTarget(anchor(claim));
  });

  list.addEventListener('click', event => {
    const button = event.target.closest('[data-remove-claim]');
    if (!button) return;

    const { claim: id } = button.closest('[data-claim]').dataset;
    if (submitting.has(id)) return;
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

  function updateExpenseTotal(form) {
    const amounts = new FormData(form).getAll('amount');
    const total = amounts.reduce((sum, amount) => sum + (ClaimAmounts.parse(amount) ?? 0), 0);
    form.querySelector('[data-expense-total]').textContent = `Total claimed · ${ClaimAmounts.format(total)}`;
    form.querySelector('[data-add-expense]').disabled = amounts.length >= ClaimAmounts.maxItems;
  }

  list.addEventListener('input', event => {
    if (event.target.name === 'amount' && event.target.form?.matches('[data-expense-form]')) {
      updateExpenseTotal(event.target.form);
    }
  });

  list.addEventListener('click', event => {
    const button = event.target.closest('[data-add-expense], [data-remove-expense]');
    if (!button) return;
    const form = button.form;
    if (button.matches('[data-add-expense]')) {
      const rows = form.querySelector('[data-expense-rows]');
      if (rows.children.length >= ClaimAmounts.maxItems) return;
      rows.insertAdjacentHTML('beforeend', expenseRow(null, true));
      rows.lastElementChild.querySelector('input').focus();
    } else {
      button.closest('[data-expense-row]').remove();
      form.querySelector('[data-add-expense]').focus();
    }
    updateExpenseTotal(form);
  });

  list.addEventListener('submit', async event => {
    event.preventDefault();
    const article = event.target.closest('[data-claim]');
    refresh();
    const claim = Shield.state.claims.find(claim => claim.id === article.dataset.claim);
    if (!claim) { render(); return; }
    const feedback = article.querySelector('[data-claim-feedback]');
    if (event.target.matches('[data-expense-form]')) {
      const form = event.target;
      const values = new FormData(form);
      const expenses = ClaimAmounts.expensesFrom(values.getAll('description').map((description, index) =>
        ({ description, amount: ClaimAmounts.parse(values.getAll('amount')[index]) })));
      const message = form.querySelector('[data-expense-feedback]');
      if (!expenses) {
        message.textContent = 'Enter a description and a positive SGD amount for each expense.';
        return;
      }
      const button = form.querySelector('[type="submit"]');
      button.disabled = true;
      try {
        if (claim.tickets?.length) {
          const ids = claim.tickets.filter(ticket => !ClaimRecords.finalReviews.has(ticket.review?.status))
            .map(ticket => ticketId(claim, ticket.number));
          if (submitting.has(claim.id)) return;
          submitting.add(claim.id);
          const request = deliveryQueue.then(() => deliveryRequest('PATCH', {
            action: 'record-expenses', source: ticketSource(), ids, expenses
          }));
          deliveryQueue = request.catch(() => {});
          try {
            await request;
          } finally {
            submitting.delete(claim.id);
          }
        } else {
          const previous = claim.expenses;
          claim.expenses = expenses;
          delete claim.suggestedExpenses;
          if (!Shield.save()) {
            claim.expenses = previous;
            throw new Error('Unable to save expenses in this browser.');
          }
          article.querySelector('[data-claim-expenses]').innerHTML = renderExpenses(claim);
          updateSummary(article, claim);
          updateSubmission(article, claim);
        }
        const saved = document.getElementById(anchor(claim));
        if (saved) saved.querySelector('[data-claim-feedback]').textContent = 'Claimed expenses saved.';
      } catch (error) {
        message.textContent = error.message;
      } finally {
        button.disabled = false;
      }
      return;
    }
    if (event.target.matches('[data-submission-form]')) {
      if (!Shield.smeWorkspace || claim.tickets?.length || submitting.has(claim.id)) return;
      const form = event.target;
      const selected = new FormData(form);
      if (!claim.expenses?.length) {
        form.querySelector('[data-submission-feedback]').textContent = 'Save the claimed expenses before submitting.';
        article.querySelector('[data-expense-form] input')?.focus();
        return;
      }
      if (!selected.has('recipient')) {
        form.querySelector('[data-submission-feedback]').textContent = 'Select at least one insurer to create a submission ticket.';
        form.querySelector('[name="recipient"]').focus();
        return;
      }
      form.querySelector('button').disabled = true;
      submitting.add(claim.id);
      deliveryQueue = deliveryQueue.then(() => submitClaim(claim.id, form, selected));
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
  refresh();
  render();
  syncTickets();
  window.addEventListener('focus', pollReviews);
  window.setInterval(pollReviews, 3000);
  window.addEventListener('hashchange', revealHash);
  revealHash();
})();

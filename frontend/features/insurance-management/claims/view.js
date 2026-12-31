window.ClaimView = (() => {
  const { date, escape } = Shield;
  const { statuses, group, statusLabel, reference, anchor, recipients, nextAction } = ClaimRecords;

  function renderDocuments(documents) {
    return documents.length ? `<ul class="plain-list">${documents.map(document =>
      `<li><strong>${escape(document.name)}</strong><p>${escape(document.type)}</p></li>`).join('')}</ul>`
      : '<p class="empty-state">No documents recorded for this claim yet.</p>';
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
    const hasPending = requests.some(item => !item.response);
    return `<section class="claim-requests" data-pending="${hasPending}">
      <div class="section-row">
        <h5>Document requests</h5>
        ${hasPending ? '<span class="badge warning">Action needed</span>' : ''}
      </div>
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

  function renderDraftSteps(claim) {
    if (claim.tickets?.length) return '';
    const id = escape(anchor(claim));
    const hasExpenses = Boolean(claim.expenses?.length);
    const hasDocs = Boolean(claim.documents?.length);
    const hasInsurers = recipients(claim).length > 0;
    const step1State = hasExpenses ? 'done' : 'current';
    const step2State = hasDocs ? 'done' : 'optional';
    const step3State = hasExpenses && hasInsurers ? 'current' : 'waiting';
    return `<ol class="claim-steps" aria-label="Claim submission steps">
      <li class="claim-step" data-state="${step1State}">
        <span class="claim-step-num" aria-hidden="true">${hasExpenses ? '✓' : '1'}</span>
        <a href="#${id}-expenses"><strong>1. Add expenses</strong><span>${hasExpenses ? ClaimAmounts.format(ClaimAmounts.total(claim.expenses)) : 'Required before submitting'}</span></a>
      </li>
      <li class="claim-step" data-state="${step2State}">
        <span class="claim-step-num" aria-hidden="true">${hasDocs ? '✓' : '2'}</span>
        <a href="#${id}-documents"><strong>2. Attach documents</strong><span>${hasDocs ? `${claim.documents.length} recorded` : 'Optional — speeds up review'}</span></a>
      </li>
      <li class="claim-step" data-state="${step3State}">
        <span class="claim-step-num" aria-hidden="true">3</span>
        <a href="#${id}-submission"><strong>3. Submit to insurer</strong><span>${!hasInsurers ? 'No matching policy' : hasExpenses ? 'Ready to submit' : 'Save expenses first'}</span></a>
      </li>
    </ol>`;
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
    const autoOpenSubmission = Boolean(Shield.smeWorkspace && insurers.length && claim.expenses?.length);
    const singleInsurer = insurers.length === 1;
    return `<details class="claim-submission claim-section claim-disclosure" id="${escape(anchor(claim))}-submission" tabindex="-1"${autoOpenSubmission ? ' open' : ''}>
      <summary>Review &amp; submit</summary>
      ${!Shield.smeWorkspace ? '<p class="empty-state"><a href="../../login.html">Log in as an SME</a> to send a claim to an insurer.</p>'
      : insurers.length ? `<p>Choose from insurers with a matching policy in effect on ${date(claim.incidentDate)}.</p>
      <form data-submission-form>
        <p>${claim.expenses?.length ? `Amount claimed · <strong>${ClaimAmounts.format(ClaimAmounts.total(claim.expenses))}</strong>`
          : 'Save your claimed expenses in Step 1 before submitting.'}</p>
        <div class="stack">${insurers.map(recipient => {
          const preselected = Boolean(recipient.aiRecommended || singleInsurer);
          return `
          <fieldset class="claim-pack${recipient.aiRecommended ? ' claim-pack-recommended' : ''}">
            <legend>${escape(recipient.insurer)}${recipient.aiRecommended ? ' <span class="badge">AI recommended</span>' : ''}</legend>
            <label class="checkbox"><input type="checkbox" name="recipient" value="${escape(recipient.key)}"${preselected ? ' checked' : ''}> Send claim to ${escape(recipient.insurer)}</label>
            <p>Policies · ${recipient.policies.map(escape).join(', ')}</p>
            ${documents.length ? `<p>Documents to include</p>${documents.map((document, documentIndex) => `
              <label class="checkbox"><input type="checkbox" name="documents-${escape(recipient.key)}" value="${documentIndex}"${preselected ? ' checked' : ''}> ${escape(document.name)} · ${escape(document.type)}</label>`).join('')}`
              : '<p>No supporting documents recorded yet (you can still submit and share documents later if requested).</p>'}
          </fieldset>`;
        }).join('')}</div>
        <button>Confirm &amp; submit</button>
        <p class="feedback" data-submission-feedback role="status"></p>
      </form>` : '<p class="empty-state">No policies match this category and incident date. You can keep the incident as a draft and <a href="../policies-gaps/policies.html">check your policy records</a>.</p>'}
    </details>`;
  }

  function updateSubmission(record, claim, { openWhenReady = false } = {}) {
    const stepsContainer = record.querySelector('[data-claim-steps]');
    if (stepsContainer) stepsContainer.innerHTML = renderDraftSteps(claim);
    const container = record.querySelector('[data-claim-submission]');
    const previous = container.querySelector('details');
    const form = previous?.querySelector('[data-submission-form]');
    const previousNames = form ? new Set([...form.querySelectorAll('[type="checkbox"]')].map(box => `${box.name}:${box.value}`)) : null;
    const selected = form ? new FormData(form) : null;
    container.innerHTML = renderSubmission(claim);
    const disclosure = container.querySelector('details');
    if (!disclosure) return;
    disclosure.open = Boolean(previous?.open || (openWhenReady && Shield.smeWorkspace && claim.expenses?.length && recipients(claim).length));
    if (selected) {
      for (const checkbox of disclosure.querySelectorAll('[type="checkbox"]')) {
        if (previousNames.has(`${checkbox.name}:${checkbox.value}`)) {
          checkbox.checked = selected.getAll(checkbox.name).includes(checkbox.value);
        }
      }
    }
  }

  function renderChecklists(claim) {
    return `<section class="claim-section stack">
      <h3>Recommended documents checklist</h3>
      <p>Uploading a matching file under <strong>Claim documents</strong> automatically ticks it off here.</p>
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
    const badgeClass = routing.coverageStatus === 'unmatched'
      ? 'badge danger'
      : routing.coverageStatus === 'covered'
        ? 'badge'
        : 'badge warning';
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
    return `<details class="claim-record" id="${id}" data-claim="${escape(claim.id)}" data-category="${escape(String(claim.category ?? '').toLowerCase())}" tabindex="-1">
      <summary class="claim-record-summary">
        <span class="claim-symbol" aria-hidden="true"></span>
        <span class="claim-row-text">
          <strong class="claim-row-title"><span class="claim-ref-pill">${number}</span>${escape(claim.category)} incident</strong>
          <span class="claim-row-meta">${date(claim.incidentDate)}</span>
          <span class="claim-row-meta" data-claim-amount>${amountLabel(claim)}</span>
          <span class="claim-row-action" data-claim-next${action ? '' : ' hidden'}>${escape(action ?? '')}</span>
        </span>
        <span class="badge claim-badge" data-claim-badge data-tone="${badgeTone(status)}">${escape(status)}</span>
        <span class="claim-chevron" aria-hidden="true"></span>
      </summary>
      <div class="claim-body stack">
        <div data-claim-steps>${renderDraftSteps(claim)}</div>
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
              <p class="feedback" data-expenses-status role="status"></p>
            </section>
            <div data-claim-submission>${renderSubmission(claim)}</div>
            ${submitted ? '' : `<div data-claim-checklists>${renderChecklists(claim)}</div>`}
          </div>
          <section class="claim-section claim-documents stack" id="${id}-documents" tabindex="-1">
            <h3>Claim documents</h3>
            <div data-claim-documents>${renderDocuments(claim.documents ?? [])}</div>
            <details class="claim-disclosure" id="${id}-record-document" tabindex="-1"${(claim.documents ?? []).length ? '' : ' open'}>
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
        <p class="feedback" data-claim-feedback role="status"></p>
        <div class="claim-record-footer">
          <div class="claim-record-footer-tools">
            <details class="claim-disclosure" id="${id}-history">
              <summary>Status history</summary>
              <ul class="plain-list" data-claim-history>${[...claim.history].reverse().map(entry =>
                `<li>${date(entry.date)} · ${escape(statusLabel(entry.status))}</li>`).join('')}</ul>
            </details>
            ${submitted ? '' : `<details class="claim-disclosure">
              <summary>Manual status (optional)</summary>
              <form class="claim-status" aria-label="Update claim status">
                <label>Claim status<select name="status">${statuses.map(status =>
                  `<option value="${status}"${claim.status === status ? ' selected' : ''}>${statusLabel(status)}</option>`).join('')}</select></label>
                <button class="secondary">Save status</button>
              </form>
            </details>`}
          </div>
          <button type="button" class="secondary remove-claim" data-remove-claim aria-label="Remove ${number}">Remove claim</button>
        </div>
      </div>
    </details>`;
  }

  return { renderClaim, renderDocuments, renderExpenses, renderChecklists, expenseRow, updateSummary, updateSubmission };
})();

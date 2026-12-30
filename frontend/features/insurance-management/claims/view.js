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
    const submitted = Boolean(claim.tickets?.length);
    const editable = !submitted || (!items.length && ClaimRecords.group(claim) !== 'resolved');
    const table = items.length ? `<ul class="plain-list claim-expense-list">${items.map(item =>
      `<li><span>${escape(item.description)}</span><strong>${ClaimAmounts.format(item.amount)}</strong></li>`).join('')}</ul>` : '';
    if (!editable) return table || '<p>No claim amount was recorded.</p>';
    return `${table}<details class="record-disclosure"${items.length ? '' : ' open'}>
      <summary>${items.length ? 'Edit claimed expenses' : 'Enter claimed expenses'}</summary>
      <form data-expense-form>
        <div class="stack" data-expense-rows>${items.length
          ? items.map((item, index) => expenseRow(item, index > 0)).join('') : expenseRow(null, false)}</div>
        <div class="actions">
          <button type="button" class="secondary" data-add-expense${items.length === ClaimAmounts.maxItems ? ' disabled' : ''}>Add expense</button>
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
    return `<details class="claim-submission claim-section claim-disclosure" id="${escape(anchor(claim))}-submission" tabindex="-1">
      <summary>Review &amp; submit</summary>
      ${!Shield.smeWorkspace ? '<p class="empty-state"><a href="../../login.html">Log in as an SME</a> to send a claim to an insurer.</p>'
      : insurers.length ? `<p>Choose from insurers with a matching policy in effect on ${date(claim.incidentDate)}.</p>
      <form data-submission-form>
        <p>${claim.expenses?.length ? `Amount claimed · ${ClaimAmounts.format(ClaimAmounts.total(claim.expenses))}`
          : 'Save your claimed expenses before submitting.'}</p>
        <div class="stack">${insurers.map(recipient => `
          <fieldset class="claim-pack">
            <legend>${escape(recipient.insurer)}</legend>
            <label class="checkbox"><input type="checkbox" name="recipient" value="${escape(recipient.key)}"> Include ${escape(recipient.insurer)}</label>
            <p>Policies · ${recipient.policies.map(escape).join(', ')}</p>
            ${documents.length ? `<p>Documents to include</p>${documents.map((document, documentIndex) => `
              <label class="checkbox"><input type="checkbox" name="documents-${escape(recipient.key)}" value="${documentIndex}"> ${escape(document.name)} · ${escape(document.type)}</label>`).join('')}`
              : '<p>No supporting documents recorded.</p>'}
          </fieldset>`).join('')}</div>
        <button>Confirm &amp; submit</button>
        <p class="feedback" data-submission-feedback role="status"></p>
      </form>` : '<p class="empty-state">No policies match this category and incident date. You can keep the incident as a draft and <a href="../policies-gaps/policies.html">check your policy records</a>.</p>'}
    </details>`;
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
            <div><h4>${escape(pack.policy)}</h4><p class="claim-row-meta">${pack.policyNumber ? `${escape(pack.policyNumber)} · ` : ''}${escape(pack.insurer)}</p></div>
            ${pack.items.map((item, itemIndex) => `<label class="checkbox">
              <input type="checkbox" data-pack="${packIndex}" data-item="${itemIndex}"${item.done ? ' checked' : ''}> ${escape(item.label)}
            </label>`).join('')}
          </section>`).join('')
        : '<p>No policies matched the category and incident date. <a href="../policies-gaps/policies.html">Review your policies</a>.</p>'}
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

  return { renderClaim, renderDocuments, renderExpenses, expenseRow, updateSummary, updateSubmission };
})();

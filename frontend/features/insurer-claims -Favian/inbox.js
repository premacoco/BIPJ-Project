(() => {
  const { escape, date, notify } = Shield;
  const { load, refreshDelivered, markRead, updateReview, url } = InsurerTickets;
  const inboxPath = ShieldShell.accountPath('/account/insurer');
  const policiesPath = ShieldShell.accountPath('/account/insurer/policies');
  const query = new URLSearchParams(window.location.search);
  const ticketId = query.get('ticket');
  const inbox = document.getElementById('insurer-inbox');
  const filter = document.getElementById('insurer-filter');
  const detail = document.getElementById('insurer-ticket-detail');
  const notifications = document.getElementById('insurer-notifications');
  const notificationMenu = notifications.closest('details');
  const unreadBadge = document.getElementById('insurer-unread');
  const imageDialog = document.getElementById('insurer-image-dialog');
  const imageContent = document.getElementById('insurer-image-content');
  const statusStyles = {
    New: 'new', 'In review': 'review', 'Documents requested': 'documents',
    'Documents received': 'review', 'Review complete': 'complete', Approved: 'approved',
    'Partially approved': 'documents', Declined: 'declined'
  };
  if (Array.from(filter.options).some(option => option.value === query.get('status'))) filter.value = query.get('status');

  function statusBadge(status) {
    return `<span class="badge insurer-status" data-status="${statusStyles[status] ?? 'complete'}">${escape(status)}</span>`;
  }

  function renderNotifications(tickets) {
    const unread = tickets.filter(ticket => !ticket.review.read).length;
    unreadBadge.hidden = unread === 0;
    unreadBadge.textContent = String(unread);
    notificationMenu.querySelector('summary').setAttribute('aria-label', unread ? `Notifications, ${unread} unread` : 'Notifications');
    notifications.innerHTML = tickets.length ? `<ul class="plain-list">${tickets.map(ticket => `
      <li><a href="${escape(url(ticket))}">Ticket ${escape(ticket.number)} received</a>
        <p>${escape(ticket.business)} · ${date(ticket.date)}${ticket.review.read ? '' : ' · Unread'}</p></li>`).join('')}</ul>`
      : '<p>No notifications yet.</p>';
  }

  function renderInbox(tickets) {
    document.getElementById('insurer-metrics').innerHTML = ['New', 'In review', 'Documents requested'].map(status =>
      `<div class="panel insurer-metric" data-status="${statusStyles[status]}">
        <dt>${status}</dt><dd>${tickets.filter(ticket => ticket.review.status === status).length}</dd>
      </div>`
    ).join('');
    const visible = tickets.filter(ticket => !filter.value || ticket.review.status === filter.value);
    document.getElementById('insurer-tickets').innerHTML = visible.length ? `
      <ul class="insurer-ticket-list" aria-label="Claim tickets">${visible.map(ticket => `
        <li class="insurer-ticket-card section-row">
          <div>
            <a href="${escape(url(ticket))}">${escape(ticket.number)}</a>
            <p><strong>${escape(ticket.business)}</strong> · ${escape(ticket.category)} incident</p>
            <p>Received ${date(ticket.date)}${ticket.expenses?.length
              ? ` · ${ClaimAmounts.format(ClaimAmounts.total(ticket.expenses))} claimed` : ''}</p>
          </div>
          <div class="insurer-ticket-status">
            ${statusBadge(ticket.review.status)}
            ${ticket.review.decision ? `<p><strong>${ClaimAmounts.format(ticket.review.decision.approved)}</strong> approved</p>` : ''}
          </div>
        </li>`).join('')}</ul>` : `<div class="empty-state insurer-empty">
        <h3>${tickets.length ? 'No matching tickets' : 'No tickets yet'}</h3>
        <p>${tickets.length ? 'Choose another status to see more tickets.' :
          `Submit the ticket from the SME Claims Centre on ${escape(window.location.host)} for ${escape(document.getElementById('insurer-organisation').textContent)}.`}</p>
        ${tickets.length ? '' : '<a href="/features/insurance-management%20-Favian/claims.html">Open SME Claims Centre</a>'}
      </div>`;
  }

  function allocationFields(policies, maxAmount, extra = false) {
    return `<div class="claim-policy-allocation" data-policy-allocation>
      <label>Policy<select name="policyId" required>
        ${policies.length === 1 ? '' : '<option value="">Choose an issued policy</option>'}
        ${policies.map(policy => `<option value="${escape(policy.id)}">${escape(policy.number)} · ${escape(policy.name)}</option>`).join('')}
      </select></label>
      <label>Covered amount (SGD)<input name="covered" type="number" inputmode="decimal" min="0" max="${(maxAmount / 100).toFixed(2)}" step="0.01" required></label>
      ${extra ? '<button type="button" class="secondary" data-remove-allocation>Remove policy allocation</button>' : ''}
    </div>`;
  }

  function decisionForm(ticket) {
    const policies = ticket.issuedPolicies ?? [];
    if (!ticket.expenses?.length) return '<p class="empty-state">Waiting for the SME to enter the claim amount.</p>';
    if (!policies.length) return '<p class="empty-state">An issued policy must be linked before you can record a decision.</p>';
    return `<form id="claim-decision">
      <p>Total claimed · <strong>${ClaimAmounts.format(ClaimAmounts.total(ticket.expenses))}</strong></p>
      <p>Allocate the covered amount for each expense. Enter 0 and give a reason if the expense is excluded.</p>
      <div class="stack">${ticket.expenses.map((item, index) => `
        <fieldset class="claim-review-item" data-review-item="${index}">
          <legend>${escape(item.description)} · ${ClaimAmounts.format(item.amount)}</legend>
          <div class="stack" data-policy-allocations>${allocationFields(policies, item.amount)}</div>
          ${policies.length > 1 ? '<button type="button" class="secondary" data-add-allocation>Add another policy</button>' : ''}
          <label>Reason for reduction<input name="itemReason" maxlength="300"></label>
        </fieldset>`).join('')}</div>
      <fieldset class="claim-review-item stack" data-policy-excesses hidden>
        <legend>Policy excesses</legend>
        <p>Enter the excess stated in each policy, or 0 if none applies.</p>
        ${policies.map(policy => `<label data-policy-excess="${escape(policy.id)}" hidden>
          ${escape(policy.number)} · ${escape(policy.name)} excess (SGD)
          <input name="excess" type="number" inputmode="decimal" min="0" max="999999999.99" step="0.01" required disabled>
        </label>`).join('')}
      </fieldset>
      <label>Reason shared with the SME<textarea name="reason" rows="3" maxlength="1000" required></textarea></label>
      <output data-decision-preview aria-live="polite"></output>
      <button type="submit">Record decision</button>
    </form>`;
  }

  function reviewActions(ticket) {
    const { status } = ticket.review;
    if (status === 'New') return '<button type="button" data-review-status="In review">Start review</button>';
    if (status === 'Review complete') return '<p>Review complete.</p>';
    if (['Approved', 'Partially approved', 'Declined'].includes(status)) return '';

    return `
      <details class="record-disclosure"><summary>Request a document</summary><form id="document-request">
        <label>Document needed<input name="document" required maxlength="200" placeholder="e.g. Repair quotation"></label>
        <button>Request document</button>
      </form></details>
      ${status === 'Documents received'
        ? '<button type="button" class="secondary" data-review-status="In review">Resume review</button>'
        : status === 'In review'
          ? decisionForm(ticket)
          : '<p>Waiting for the SME to respond to the outstanding requests.</p>'}`;
  }

  function imageUrl(ticket, evidenceId) {
    const path = ShieldShell.accountPath('/api/auth/insurer-evidence');
    return `${path}?${new URLSearchParams({ ticket: ticket.id, image: evidenceId })}`;
  }

  function renderEvidence(ticket, documents) {
    if (!documents.length) return '<p class="empty-state">No documents have been shared on this ticket yet.</p>';
    return `<ul class="evidence-grid">${documents.map(document => {
      const preview = document.evidenceId ? imageUrl(ticket, document.evidenceId) : '';
      return `<li>
        ${preview ? `<button type="button" class="evidence-photo" data-image-preview="${escape(preview)}" data-image-name="${escape(document.name)}" aria-label="Open photo ${escape(document.name)}">
          <img src="${escape(preview)}" alt="" loading="lazy">
        </button>` : ''}
        <strong>${escape(document.name)}</strong><p>${escape(document.type)}</p>
      </li>`;
    }).join('')}</ul>`;
  }

  function renderChecklist(ticket, documents) {
    const items = ShieldDemoData.claimDocumentTypes[ticket.category];
    if (!Array.isArray(items) || !items.length) return '';
    const { requests, status } = ticket.review;
    const canRequest = ['In review', 'Documents requested', 'Documents received'].includes(status);
    return `<section class="panel">
      <h2>Evidence checklist</h2>
      <ul class="plain-list evidence-checklist">${items.map(type => {
        const related = requests.filter(item => item.documentType === type || item.name === type);
        const received = documents.some(document => document.type === type) || related.some(item => item.response);
        const pending = related.some(item => !item.response);
        return `<li class="section-row">
          <span>${escape(type)}</span>
          <span class="actions">
            <span class="badge ${pending ? 'warning' : received ? '' : 'neutral'}">${pending ? 'Requested' : received ? 'Received' : 'Missing'}</span>
            ${!received && !pending && canRequest ? `<button type="button" class="secondary" data-request-evidence="${escape(type)}" aria-label="Request ${escape(type)}">Request</button>` : ''}
          </span>
        </li>`;
      }).join('')}</ul>
    </section>`;
  }

  function renderDetail(ticket) {
    if (!ticket) {
      detail.innerHTML = `<a href="${inboxPath}">Back to claims inbox</a><h1>Ticket unavailable</h1><p>Choose a ticket from your organisation’s inbox.</p>`;
      return;
    }
    const { status, activity, requests, decisionReason, decision } = ticket.review;
    const actions = reviewActions(ticket);
    const linkedPolicies = ticket.issuedPolicies ?? [];
    const linkedNames = new Set(linkedPolicies.map(policy => policy.name));
    const shared = [...ticket.documents, ...requests.flatMap(request => request.response ? [request.response] : [])];
    document.title = `${ticket.number} | Claims inbox | SME Shield AI`;
    detail.innerHTML = `
      <a href="${inboxPath}">Back to claims inbox</a>
      <header class="page-header section-row">
        <div><h1>${escape(ticket.number)}</h1><p>${escape(ticket.business)} · ${escape(ticket.category)} incident
          ${ticket.expenses?.length ? `· ${ClaimAmounts.format(ClaimAmounts.total(ticket.expenses))} claimed` : ''}</p></div>
        ${statusBadge(status)}
        ${decisionReason ? '<a class="insurer-ticket-jump" href="#insurer-claim-decision">View decision</a>'
          : actions ? '<a class="insurer-ticket-jump" href="#insurer-review-actions">Go to review actions</a>' : ''}
      </header>
      <div class="insurer-ticket-layout">
        <div class="stack">
          <section class="panel">
            <h2>Incident details</h2>
            <dl class="insurer-ticket-dates">
              <div><dt>Incident date</dt><dd>${date(ticket.incidentDate)}</dd></div>
              <div><dt>Received</dt><dd>${date(ticket.date)}</dd></div>
            </dl>
            <p>${escape(ticket.description)}</p>
            <h3>Relevant policies</h3>
            <ul class="plain-list">
              ${linkedPolicies.map(policy => `<li>
                <a href="${policiesPath}?view=issued&amp;policy=${encodeURIComponent(policy.id)}">${escape(policy.number)} · ${escape(policy.name)}</a>
                <p>${Shield.money(policy.limit)} limit · ${date(policy.startsOn)} to ${date(policy.renewal)}</p>
                ${policy.clauses?.length || policy.exclusions ? `<details class="record-disclosure"><summary>Policy terms</summary>
                  <ul class="plain-list">${(policy.clauses ?? []).map(clause => `<li>${escape(clause)}</li>`).join('')}</ul>
                  ${policy.exclusions ? `<p><strong>Exclusions</strong> · ${escape(policy.exclusions)}</p>` : ''}
                </details>` : ''}
              </li>`).join('')}
              ${ticket.policies.filter(policy => !linkedNames.has(policy)).map(policy => `<li>${escape(policy)}</li>`).join('')}
            </ul>
          </section>
          <section class="panel">
            <h2>Shared evidence</h2>
            ${renderEvidence(ticket, shared)}
          </section>
          ${renderChecklist(ticket, shared)}
          ${requests.length ? `<section class="panel">
            <h2>Document requests</h2>
            <ul class="plain-list">${requests.map(request => `<li>
              <strong>${escape(request.name)}</strong>
              <p>${request.response
                ? `Received ${escape(request.response.name)} · ${escape(request.response.type)}`
                : 'Waiting for response'}</p>
            </li>`).join('')}</ul>
          </section>` : ''}
        </div>
        <div class="stack">
          ${actions ? `<section class="panel" id="insurer-review-actions" tabindex="-1">
            <h2>Review actions</h2>
            ${actions}
          </section>` : ''}
          ${decisionReason ? `<section class="panel" id="insurer-claim-decision" tabindex="-1"><h2>Claim decision</h2>
            ${decision ? ClaimAmounts.renderDecision(decision) : ''}<p>${escape(decisionReason)}</p></section>` : ''}
          <details class="panel record-disclosure">
            <summary>Ticket activity</summary>
            <ol class="plain-list insurer-timeline">${[...activity].reverse().map(entry =>
              `<li><strong>${escape(entry.message)}</strong><p>${date(entry.date)}</p></li>`).join('')}
              <li><strong>Ticket received</strong><p>${date(ticket.date)}</p></li>
            </ol>
          </details>
        </div>
      </div>`;
  }

  function render({ keepDetail = false } = {}) {
    const tickets = load();
    renderNotifications(tickets);
    if (!ticketId) renderInbox(tickets);
    else if (!keepDetail) renderDetail(tickets.find(ticket => ticket.id === ticketId));
  }

  let recording = false;
  async function record(change) {
    if (recording) return;
    const ticket = load().find(ticket => ticket.id === ticketId);
    if (!ticket) {
      render();
      return;
    }
    recording = true;
    try {
      const message = await updateReview(ticket, change);
      render();
      notify('review-feedback', message);
    } catch (error) {
      notify('review-feedback', error.message);
    } finally {
      recording = false;
    }
  }

  filter.addEventListener('change', () => render());
  detail.addEventListener('click', event => {
    const allocation = event.target.closest('[data-add-allocation], [data-remove-allocation]');
    if (allocation) {
      const ticket = load().find(item => item.id === ticketId);
      if (!ticket) return;
      const item = allocation.closest('[data-review-item]');
      const rows = item.querySelector('[data-policy-allocations]');
      const add = item.querySelector('[data-add-allocation]');
      if (allocation === add) {
        if (rows.children.length >= ticket.issuedPolicies.length) return;
        const amount = ticket.expenses[Number(item.dataset.reviewItem)].amount;
        rows.insertAdjacentHTML('beforeend', allocationFields(ticket.issuedPolicies, amount, true));
        rows.lastElementChild.querySelector('select').focus();
      } else {
        allocation.closest('[data-policy-allocation]').remove();
      }
      add.disabled = rows.children.length >= ticket.issuedPolicies.length;
      if (allocation !== add) add.focus();
      updateDecisionForm(add.form);
      return;
    }
    const preview = event.target.closest('[data-image-preview]');
    if (preview) {
      document.getElementById('insurer-image-title').textContent = preview.dataset.imageName;
      imageContent.alt = preview.dataset.imageName;
      imageContent.src = preview.dataset.imagePreview;
      imageDialog.showModal();
      return;
    }
    const request = event.target.closest('[data-request-evidence]');
    if (request) {
      const document = request.dataset.requestEvidence;
      record({ status: 'Documents requested', document, documentType: document });
      return;
    }
    const button = event.target.closest('[data-review-status]');
    if (!button) return;
    record({ status: button.dataset.reviewStatus });
  });
  imageDialog.addEventListener('close', () => imageContent.removeAttribute('src'));
  function decisionInput(form) {
    return {
      status: 'Record decision',
      reason: form.elements.namedItem('reason').value,
      excesses: [...form.querySelectorAll('[data-policy-excess]:not([hidden])')].map(label => ({
        policyId: label.dataset.policyExcess,
        excess: ClaimAmounts.parse(label.querySelector('input').value)
      })),
      items: [...form.querySelectorAll('[data-review-item]')].map(item => ({
        allocations: [...item.querySelectorAll('[data-policy-allocation]')].map(row => ({
          policyId: row.querySelector('[name="policyId"]').value,
          covered: ClaimAmounts.parse(row.querySelector('[name="covered"]').value)
        })),
        reason: item.querySelector('[name="itemReason"]').value
      }))
    };
  }

  function updateDecisionForm(form) {
    form.dataset.editing = 'true';
    const ticket = load().find(item => item.id === ticketId);
    if (!ticket) return;
    const used = new Set(decisionInput(form).items.flatMap(item => item.allocations)
      .filter(allocation => allocation.covered > 0 && allocation.policyId).map(allocation => allocation.policyId));
    form.querySelector('[data-policy-excesses]').hidden = used.size === 0;
    for (const label of form.querySelectorAll('[data-policy-excess]')) {
      label.hidden = !used.has(label.dataset.policyExcess);
      label.querySelector('input').disabled = label.hidden;
    }
    const input = decisionInput(form);
    const decision = ClaimAmounts.decisionFor(ticket.expenses, input.items, ticket.issuedPolicies, input.excesses);
    form.querySelector('[data-decision-preview]').textContent = decision.error ? ''
      : `${ClaimAmounts.format(decision.covered)} covered · ${ClaimAmounts.format(decision.approved)} approved · ${decision.status}`;
  }

  detail.addEventListener('input', event => {
    const form = event.target.form;
    if (!form) return;
    if (form.id === 'claim-decision') updateDecisionForm(form);
    else form.dataset.editing = 'true';
  });

  detail.addEventListener('submit', event => {
    event.preventDefault();
    const values = Shield.formValues(event.target);
    if (event.target.id === 'claim-decision') {
      const input = decisionInput(event.target);
      const ticket = load().find(item => item.id === ticketId);
      if (!ticket) {
        render();
        return;
      }
      const decision = ClaimAmounts.decisionFor(ticket.expenses, input.items, ticket.issuedPolicies, input.excesses);
      if (decision.error) {
        event.target.querySelector('[data-decision-preview]').textContent = decision.error;
        return;
      }
      record(input);
      return;
    }
    const { document } = values;
    if (!document) {
      notify('review-feedback', 'Enter the name of the document you need.');
      return;
    }
    record({ status: 'Documents requested', document });
  });

  if (ticketId) {
    inbox.hidden = true;
    detail.hidden = false;
    document.getElementById('insurer-page-title').textContent = 'Ticket details';
  }

  function markOpenTicketRead() {
    if (!ticketId) return;
    const ticket = load().find(item => item.id === ticketId);
    if (ticket && !ticket.review.read) markRead(ticket);
  }

  ShieldShell.bindNavigation(document.querySelector('[data-insurer-shell]'));
  ShieldShell.bindNotificationMenu(notificationMenu);

  function updateInbox() {
    markOpenTicketRead();
    const editing = Boolean(detail.querySelector('form[data-editing]'));
    render({ keepDetail: editing });
  }

  let syncing = false;
  async function syncInbox() {
    if (syncing) return;
    syncing = true;
    try {
      if (await refreshDelivered()) updateInbox();
      notify('insurer-sync-feedback', '');
    } catch {
      notify('insurer-sync-feedback', 'Inbox sync is unavailable. Make sure the updated preview is running.');
    } finally {
      syncing = false;
    }
  }

  window.addEventListener('storage', event => {
    if (event.key !== InsurerTickets.reviewKey) return;
    updateInbox();
  });
  window.addEventListener('focus', syncInbox);
  document.getElementById('refresh-insurer-inbox').addEventListener('click', syncInbox);
  window.setInterval(syncInbox, 3000);
  updateInbox();
  syncInbox();
})();

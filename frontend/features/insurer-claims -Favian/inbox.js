(() => {
  const { escape, date, notify } = Shield;
  const { load, refreshDelivered, saveReview, url } = InsurerTickets;
  const ticketId = new URLSearchParams(window.location.search).get('ticket');
  const inbox = document.getElementById('insurer-inbox');
  const filter = document.getElementById('insurer-filter');
  const detail = document.getElementById('insurer-ticket-detail');
  const notifications = document.getElementById('insurer-notifications');
  const notificationMenu = notifications.closest('details');
  const unreadBadge = document.getElementById('insurer-unread');
  const statusStyles = { New: 'new', 'In review': 'review', 'Documents requested': 'documents', 'Review complete': 'complete' };
  const reviewTransitions = {
    New: ['In review'],
    'In review': ['Documents requested', 'Review complete'],
    'Documents requested': ['In review', 'Documents requested'],
    'Review complete': []
  };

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
      <div class="table-wrap" tabindex="0" role="region" aria-label="Claim ticket list">
        <table class="insurer-inbox-table">
          <thead><tr><th scope="col">Ticket</th><th scope="col">SME</th><th scope="col">Incident</th><th scope="col">Received</th><th scope="col">Status</th></tr></thead>
          <tbody>${visible.map(ticket => `<tr>
            <th scope="row"><a href="${escape(url(ticket))}">${escape(ticket.number)}</a></th>
            <td>${escape(ticket.business)}</td><td>${escape(ticket.category)}</td>
            <td>${date(ticket.date)}</td><td>${statusBadge(ticket.review.status)}</td>
          </tr>`).join('')}</tbody>
        </table>
      </div>` : `<div class="empty-state insurer-empty">
        <h3>${tickets.length ? 'No matching tickets' : 'No tickets yet'}</h3>
        <p>${tickets.length ? 'Choose another status to see more tickets.' :
          'Open the SME Claims Centre below and submit a ticket for your organisation on this preview address.'}</p>
        ${tickets.length ? '' : '<a href="/features/insurance-management%20-Favian/claims.html">Open SME Claims Centre</a>'}
      </div>`;
  }

  function reviewActions(status) {
    if (status === 'New') return '<button type="button" data-review-status="In review">Start review</button>';
    if (status === 'Review complete') return '<p>Review complete.</p>';

    return `
      <form id="document-request">
        <label>Document needed<input name="document" required maxlength="200" placeholder="e.g. Repair quotation"></label>
        <button>Request document</button>
      </form>
      ${status === 'Documents requested'
        ? '<button type="button" class="secondary" data-review-status="In review">Resume review</button>'
        : '<button type="button" class="secondary" data-review-status="Review complete">Complete review</button>'}`;
  }

  function renderDetail(ticket) {
    if (!ticket) {
      detail.innerHTML = '<a href="/account/insurer">Back to claims inbox</a><h1>Ticket unavailable</h1><p>Choose a ticket from your organisation’s inbox.</p>';
      return;
    }
    const { status, activity } = ticket.review;
    document.title = `${ticket.number} | Claims inbox | SME Shield AI`;
    detail.innerHTML = `
      <a href="/account/insurer">Back to claims inbox</a>
      <header class="page-header section-row">
        <div><h1>${escape(ticket.number)}</h1><p>${escape(ticket.business)} · ${escape(ticket.category)} incident</p></div>
        ${statusBadge(status)}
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
            <ul class="plain-list">${ticket.policies.map(policy => `<li>${escape(policy)}</li>`).join('')}</ul>
          </section>
          <section class="panel">
            <h2>Shared documents</h2>
            ${ticket.documents.length ? `<ul class="plain-list">${ticket.documents.map(document => `
              <li><strong>${escape(document.name)}</strong><p>${escape(document.type)}</p></li>`).join('')}</ul>`
              : '<p class="empty-state">No documents were included with this ticket.</p>'}
          </section>
        </div>
        <div class="stack">
          <section class="panel">
            <h2>Review actions</h2>
            ${reviewActions(status)}
          </section>
          <section class="panel">
            <h2>Ticket activity</h2>
            <ol class="plain-list insurer-timeline">${[...activity].reverse().map(entry =>
              `<li><strong>${escape(entry.message)}</strong><p>${date(entry.date)}</p></li>`).join('')}
              <li><strong>Ticket received</strong><p>${date(ticket.date)}</p></li>
            </ol>
          </section>
        </div>
      </div>`;
  }

  function render({ keepDetail = false } = {}) {
    const tickets = load();
    renderNotifications(tickets);
    if (!ticketId) renderInbox(tickets);
    else if (!keepDetail) renderDetail(tickets.find(ticket => ticket.id === ticketId));
  }

  function record(status, documentName) {
    const ticket = load().find(ticket => ticket.id === ticketId);
    if (!ticket) {
      render();
      return;
    }
    if (!reviewTransitions[ticket.review.status].includes(status)) {
      render();
      notify('review-feedback', 'The ticket has changed. Check its current status before continuing.');
      return;
    }
    const messages = {
      'In review': ticket.review.status === 'New' ? 'Review started' : 'Review resumed',
      'Documents requested': `Document requested · ${documentName}`,
      'Review complete': 'Review completed'
    };
    const message = messages[status];
    const review = {
      status, read: true,
      activity: [...ticket.review.activity, { message, date: ShieldDemoData.dateFromToday() }]
    };
    if (saveReview(ticket, review)) {
      render();
      notify('review-feedback', message);
    } else {
      notify('review-feedback', 'Could not save this update in the browser.');
    }
  }

  filter.addEventListener('change', () => render());
  detail.addEventListener('click', event => {
    const button = event.target.closest('[data-review-status]');
    if (!button) return;
    record(button.dataset.reviewStatus);
  });
  detail.addEventListener('submit', event => {
    event.preventDefault();
    const { document } = Shield.formValues(event.target);
    if (!document) {
      notify('review-feedback', 'Enter the name of the document you need.');
      return;
    }
    record('Documents requested', document);
  });

  if (ticketId) {
    inbox.hidden = true;
    detail.hidden = false;
    document.getElementById('insurer-page-title').textContent = 'Ticket details';
  }

  function markOpenTicketRead() {
    if (!ticketId) return;
    const ticket = load().find(item => item.id === ticketId);
    if (ticket && !ticket.review.read) saveReview(ticket, { ...ticket.review, read: true });
  }

  ShieldShell.bindNavigation(document.querySelector('[data-insurer-shell]'));
  ShieldShell.bindNotificationMenu(notificationMenu);

  function updateInbox() {
    markOpenTicketRead();
    const request = detail.querySelector('#document-request input');
    render({ keepDetail: Boolean(request?.value) });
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
    if (event.key !== Shield.storageKey && event.key !== InsurerTickets.reviewKey) return;
    updateInbox();
  });
  window.addEventListener('focus', syncInbox);
  window.setInterval(syncInbox, 3000);
  updateInbox();
  syncInbox();
})();

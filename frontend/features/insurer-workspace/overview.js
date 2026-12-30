(() => {
  const { escape, date, notify } = Shield;
  const { policyRenewingSoon } = ShieldDemoData;
  const inbox = ShieldShell.accountPath('/account/insurer');
  const policies = ShieldShell.accountPath('/account/insurer/policies');
  const queue = document.getElementById('insurer-work-queue');
  const notifications = document.getElementById('insurer-notifications');
  const notificationMenu = notifications?.closest('details');
  const unreadBadge = document.getElementById('insurer-unread');
  const reviewKey = 'sme-shield-insurer-reviews-v1' + ShieldShell.accountPath('');

  ShieldShell.bindNavigation(document.querySelector('[data-insurer-overview-shell]'));
  if (notificationMenu) ShieldShell.bindNotificationMenu(notificationMenu);

  function renderNotifications(tickets) {
    if (!notifications || !unreadBadge || !notificationMenu) return;
    let stored = {};
    try { stored = JSON.parse(localStorage.getItem(reviewKey)) ?? {}; } catch { stored = {}; }
    const unread = tickets.filter(ticket => stored[ticket.id]?.read !== true).length;
    unreadBadge.hidden = unread === 0;
    unreadBadge.textContent = String(unread);
    notificationMenu.querySelector('summary').setAttribute('aria-label', unread ? `Notifications, ${unread} unread` : 'Notifications');
    notifications.innerHTML = tickets.length ? `<ul class="plain-list">${tickets.map(ticket => `
      <li><a href="${inbox}?ticket=${encodeURIComponent(ticket.id)}">Ticket ${escape(ticket.number)} received</a>
        <p>${escape(ticket.business)} · ${date(ticket.date)}${stored[ticket.id]?.read === true ? '' : ' · Unread'}</p></li>`).join('')}</ul>`
      : '<p>No notifications yet.</p>';
  }

  function workCard({ title, rows, empty, link, label, tone }) {
    return `<section class="panel insurer-work-card" data-tone="${tone}">
      <h2>${title}<span>${rows.length}</span></h2>
      ${rows.length ? `<ul class="plain-list">${rows.slice(0, 4).join('')}</ul>` : `<p class="empty-state">${empty}</p>`}
      <footer><a href="${escape(link)}">${label}</a></footer>
    </section>`;
  }

  function ticketRows(tickets, status) {
    return tickets.filter(ticket => ticket.review.status === status).map(ticket => `<li>
      <a href="${inbox}?ticket=${encodeURIComponent(ticket.id)}">${escape(ticket.number)}</a>
      <p>${escape(ticket.business)} · ${escape(ticket.category)}</p>
    </li>`);
  }

  async function read(path) {
    const response = await fetch(ShieldShell.accountPath(path));
    if (!response.ok) throw new Error('Your work queue could not be loaded. Refresh to try again.');
    return response.json();
  }

  async function load() {
    try {
      const [{ tickets }, { issued }] = await Promise.all([read('/api/insurer/claim-tickets'), read('/api/auth/insurer-policies')]);
      renderNotifications(tickets);
      const renewals = issued.filter(policyRenewingSoon).sort((a, b) => a.renewal.localeCompare(b.renewal));
      queue.innerHTML = workCard({
        title: 'New claims', rows: ticketRows(tickets, 'New'), empty: 'No new claims to start.',
        link: `${inbox}?status=New`, label: 'Review new claims', tone: 'incoming'
      }) + workCard({
        title: 'Documents received', rows: ticketRows(tickets, 'Documents received'), empty: 'No submitted documents are waiting for review.',
        link: `${inbox}?status=Documents%20received`, label: 'Resume claim reviews', tone: 'review'
      }) + workCard({
        title: 'Renewing in 30 days', rows: renewals.map(policy => `<li>
          <a href="${policies}?view=issued&amp;policy=${encodeURIComponent(policy.id)}">${escape(policy.number)} · ${escape(policy.name)}</a>
          <p>${escape(policy.business)} · ${date(policy.renewal)}</p>
        </li>`), empty: 'No issued policies renew in the next 30 days.',
        link: `${policies}?view=issued&status=renewing`, label: 'View upcoming renewals', tone: 'renewal'
      });
      queue.hidden = false;
      notify('overview-feedback', '');
    } catch (error) {
      notify('overview-feedback', error.message, 'error');
    }
  }

  window.addEventListener('focus', load);
  load();
})();

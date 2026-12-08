(() => {
  const { escape, date, notify } = Shield;
  const { policyRenewingSoon } = ShieldDemoData;
  const inbox = ShieldShell.accountPath('/account/insurer');
  const policies = ShieldShell.accountPath('/account/insurer/policies');
  const queue = document.getElementById('insurer-work-queue');

  ShieldShell.bindNavigation(document.querySelector('[data-insurer-overview-shell]'));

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
      tickets.sort((a, b) => b.date.localeCompare(a.date));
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
      notify('overview-feedback', error.message);
    }
  }

  window.addEventListener('focus', load);
  load();
})();

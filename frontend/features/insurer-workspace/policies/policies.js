(() => {
  const { escape, money, date, setFeedback } = Shield;
  const search = new URLSearchParams(window.location.search);
  const catalogueView = search.get('view') === 'catalogue';
  const requestedPolicy = search.get('policy');
  const list = document.getElementById('insurer-policy-list');
  const refresh = document.getElementById('refresh-policies');
  const feedback = document.getElementById('policy-list-feedback');
  const sync = document.getElementById('sync-catalogue');
  const syncPreview = document.getElementById('catalogue-sync-preview');
  const syncChanges = document.getElementById('catalogue-sync-changes');
  const syncFeedback = document.getElementById('catalogue-sync-feedback');
  const publish = document.getElementById('apply-catalogue-changes');
  const cancel = document.getElementById('cancel-catalogue-sync');
  const syncPath = ShieldShell.accountPath('/api/auth/insurer-catalogue-sync');
  const metrics = document.getElementById('policy-metrics');
  const filter = document.getElementById('filter-issued-policies');
  const query = document.getElementById('search-insurer-policies');
  const notifications = document.getElementById('insurer-notifications');
  const notificationMenu = notifications?.closest('details');
  const unreadBadge = document.getElementById('insurer-unread');
  const inboxPath = ShieldShell.accountPath('/account/insurer');
  const reviewKey = 'sme-shield-insurer-reviews-v1' + ShieldShell.accountPath('');
  const title = catalogueView ? 'Catalogue' : 'Issued policies';
  let showRequestedPolicy = Boolean(requestedPolicy && !catalogueView);
  let catalogue = [];
  let issued = [];

  ShieldShell.bindNavigation(document.querySelector('[data-insurer-policy-shell]'));
  if (notificationMenu) ShieldShell.bindNotificationMenu(notificationMenu);

  async function loadNotifications() {
    if (!notifications || !unreadBadge || !notificationMenu) return;
    try {
      const response = await fetch(ShieldShell.accountPath('/api/insurer/claim-tickets'), { cache: 'no-store' });
      if (!response.ok) return;
      const { tickets } = await response.json();
      let stored = {};
      try { stored = JSON.parse(localStorage.getItem(reviewKey)) ?? {}; } catch { stored = {}; }
      const unread = tickets.filter(ticket => stored[ticket.id]?.read !== true).length;
      unreadBadge.hidden = unread === 0;
      unreadBadge.textContent = String(unread);
      notificationMenu.querySelector('summary').setAttribute('aria-label', unread ? `Notifications, ${unread} unread` : 'Notifications');
      notifications.innerHTML = tickets.length ? `<ul class="plain-list">${tickets.map(ticket => `
        <li><a href="${inboxPath}?ticket=${encodeURIComponent(ticket.id)}">Ticket ${escape(ticket.number)} received</a>
          <p>${escape(ticket.business)} · ${date(ticket.date)}${stored[ticket.id]?.read === true ? '' : ' · Unread'}</p></li>`).join('')}</ul>`
        : '<p>No notifications yet.</p>';
    } catch {
      // Keep the policies view usable if notifications cannot be loaded.
    }
  }
  document.getElementById(catalogueView ? 'show-catalogue' : 'show-issued').setAttribute('aria-current', 'page');
  document.getElementById('policy-list-heading').textContent = title;
  sync.hidden = !catalogueView;
  document.getElementById('issued-status-filter').hidden = catalogueView;
  if (catalogueView) query.placeholder = 'Search by plan name or cover';
  if (search.get('status') === 'renewing') filter.value = 'renewing';

  function searchMatches(...values) {
    return values.join(' ').toLowerCase().includes(query.value.trim().toLowerCase());
  }

  function policyStatus(policy) {
    if (policy.cancelledOn) return 'Cancelled';
    return policy.renewal < ShieldDemoData.dateFromToday() ? 'Expired' : 'Active';
  }

  function renderMetrics(entries) {
    metrics.innerHTML = entries.map(([label, count, tone]) => `<div class="panel insurer-work-card" data-tone="${tone}">
      <dt>${label}</dt><dd>${count}</dd>
    </div>`).join('');
    metrics.hidden = false;
  }

  function terms(record) {
    return `${record.clauses.length ? `<div>
      <h3>Plan clauses</h3><ul class="plain-list">${record.clauses.map(clause => `<li>${escape(clause)}</li>`).join('')}</ul>
    </div>` : ''}${record.exclusions ? `<div><h3>Plan exclusions</h3><p>${escape(record.exclusions)}</p></div>` : ''}`;
  }

  function renderIssued(policy, opened, renewing) {
    const status = policyStatus(policy);
    const statusTone = renewing ? 'renewing' : status.toLowerCase();
    return `<details class="insurer-policy stack" id="issued-${escape(policy.id)}" data-status="${statusTone}" tabindex="-1"${opened ? ' open' : ''}>
      <summary>
        <span><strong>${escape(policy.name)}</strong><span class="policy-subtitle">${escape(policy.number)} · ${escape(policy.business)}</span></span>
        ${renewing ? `<span class="badge warning">Renews ${date(policy.renewal)}</span>`
          : `<span class="badge ${status === 'Active' ? '' : 'neutral'}">${status}</span>`}
      </summary>
      <dl class="issued-facts">
        <div><dt>Cover category</dt><dd>${escape(policy.category)}</dd></div>
        <div><dt>Coverage limit</dt><dd>${money(policy.limit)}</dd></div>
        <div><dt>Coverage starts</dt><dd>${date(policy.startsOn)}</dd></div>
        <div><dt>Renewal date</dt><dd>${date(policy.renewal)}</dd></div>
        ${policy.cancelledOn ? `<div><dt>Cancellation date</dt><dd>${date(policy.cancelledOn)}</dd></div>` : ''}
      </dl>
      ${terms(policy)}
    </details>`;
  }

  function renderPlan(plan, opened) {
    return `<details class="insurer-policy stack" id="plan-${escape(plan.id)}" data-status="catalogue"${opened ? ' open' : ''}>
      <summary>
        <span><strong>${escape(plan.name)}</strong><span class="policy-subtitle">${plan.sharedPlan ? 'Sample full-plan premium' : 'Sample annual premium'} · ${money(plan.premium)} / year</span></span>
        ${Shield.newOptionBadge(plan)}
      </summary>
      <div>
        <h3>Your cover in this plan</h3>
        <ul class="plain-list">${plan.covers.map(([category, cover, limit]) => `<li>
          <strong>${escape(cover)}</strong><p>${escape(category)} · ${money(limit)} limit</p>
        </li>`).join('')}</ul>
      </div>
      ${terms(plan)}
    </details>`;
  }

  function expandedRows() {
    return new Set([...list.querySelectorAll('[open]')].map(row => row.id));
  }

  function renderCatalogue() {
    const expanded = expandedRows();
    const entries = catalogue.filter(plan => searchMatches(plan.name, ...plan.covers.flat()))
      .sort((first, second) => (second.publishedAt ?? 0) - (first.publishedAt ?? 0))
      .map(plan => renderPlan(plan, expanded.has(`plan-${plan.id}`)));
    list.innerHTML = entries.join('') || `<p class="empty-state">${query.value.trim()
      ? 'No catalogue plans match your search.' : 'There are no catalogue plans for this insurer.'}</p>`;
    Shield.expireNewOptionBadges(list);
    renderMetrics([
      ['Available plans', catalogue.length, 'incoming'],
      ['Coverage categories', new Set(catalogue.flatMap(plan => plan.covers.map(([category]) => category))).size, 'review']
    ]);
  }

  function renderIssuedList() {
    const expanded = expandedRows();
    if (requestedPolicy && showRequestedPolicy) expanded.add(`issued-${requestedPolicy}`);
    const renewals = new Set(issued.filter(ShieldDemoData.policyRenewingSoon).map(policy => policy.id));
    const visible = issued.filter(policy => searchMatches(policy.name, policy.number, policy.business) &&
      (filter.value === 'all' || (filter.value === 'renewing' ? renewals.has(policy.id) : filter.value === policyStatus(policy).toLowerCase())));
    if (filter.value === 'renewing') visible.sort((a, b) => a.renewal.localeCompare(b.renewal));
    else visible.reverse();
    list.innerHTML = visible.map(policy => renderIssued(policy, expanded.has(`issued-${policy.id}`), renewals.has(policy.id))).join('') ||
      `<p class="empty-state">${issued.length ? 'No issued policies match this view.' : 'Issued cover appears after a signed-in SME completes sample checkout.'}</p>`;
    renderMetrics([
      ['Issued policies', issued.length, 'incoming'],
      ['Active cover', issued.filter(policy => policyStatus(policy) === 'Active').length, 'review'],
      ['Renewing in 30 days', renewals.size, 'renewal']
    ]);
  }

  function showSyncPreview(open) {
    syncPreview.hidden = !open;
    sync.setAttribute('aria-expanded', String(open));
  }

  async function requestSync(method) {
    const response = await fetch(syncPath, { method });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error ?? 'The catalogue could not be synced.');
    return result;
  }

  sync.addEventListener('click', async () => {
    setFeedback(syncFeedback, '');
    sync.disabled = true;
    refresh.disabled = true;
    try {
      const { addition, limitChange } = await requestSync('GET');
      if (!addition) {
        showSyncPreview(false);
        setFeedback(syncFeedback, 'Your catalogue is up to date.', 'info');
        return;
      }
      syncChanges.innerHTML = `<li>${addition.image ? `<img class="catalogue-thumbnail" src="/${escape(addition.image)}" alt="">` : ''}<span class="badge">New</span><div>
        <strong>${escape(addition.name)}</strong><p>${money(addition.premium)} / year · ${money(addition.covers[0][2])} limit</p>
      </div></li>${limitChange ? `<li><span class="badge warning">Updated</span><div>
        <strong>${escape(limitChange.name)}</strong>
        <p>${escape(limitChange.cover)} limit changes from ${money(limitChange.currentLimit)} to ${money(limitChange.nextLimit)}.</p>
      </div></li>` : ''}`;
      showSyncPreview(true);
      document.getElementById('catalogue-sync-heading').focus();
    } catch (error) {
      setFeedback(syncFeedback, error.message, 'error');
    } finally {
      sync.disabled = false;
      refresh.disabled = false;
    }
  });

  cancel.addEventListener('click', () => {
    showSyncPreview(false);
    sync.focus();
  });

  publish.addEventListener('click', async () => {
    sync.disabled = refresh.disabled = publish.disabled = cancel.disabled = true;
    setFeedback(syncFeedback, '');
    try {
      const result = await requestSync('POST');
      catalogue = result.catalogue;
      renderCatalogue();
      showSyncPreview(false);
      setFeedback(
        syncFeedback,
        result.published ? 'Changes published to SME Insurance Options.' : 'Your catalogue is up to date.',
        result.published ? 'success' : 'info'
      );
    } catch (error) {
      setFeedback(syncFeedback, error.message, 'error');
    } finally {
      sync.disabled = refresh.disabled = publish.disabled = cancel.disabled = false;
      (syncPreview.hidden ? sync : publish).focus();
    }
  });

  async function load() {
    refresh.disabled = true;
    sync.disabled = true;
    setFeedback(feedback, 'Loading policies…', 'info');
    try {
      const path = ShieldShell.accountPath('/api/auth/insurer-policies');
      const response = await fetch(path);
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? 'Could not load your policies.');

      setFeedback(feedback, '');
      if (catalogueView) {
        catalogue = result.catalogue;
        renderCatalogue();
        sync.disabled = false;
        return;
      }
      issued = result.issued;
      renderIssuedList();
      if (showRequestedPolicy) {
        const policy = document.getElementById(`issued-${requestedPolicy}`);
        policy?.focus();
        policy?.scrollIntoView?.({ block: 'start' });
        showRequestedPolicy = false;
      }
    } catch (error) {
      setFeedback(feedback, error.message, 'error');
    } finally {
      refresh.disabled = false;
    }
  }

  refresh.addEventListener('click', () => { load(); loadNotifications(); });
  query.addEventListener('input', catalogueView ? renderCatalogue : renderIssuedList);
  filter.addEventListener('change', renderIssuedList);
  load();
  loadNotifications();
})();

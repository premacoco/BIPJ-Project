(() => {
  const { escape, money, date } = Shield;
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
  const title = catalogueView ? 'Catalogue' : 'Issued policies';
  const samplePlan = {
    id: 'sample-interruption-extension', name: 'Business interruption extension', premium: 360,
    covers: [['Assets', 'Temporary premises and relocation costs', 30000]],
    clauses: ['Applies when covered damage makes the insured premises unusable.'],
    exclusions: 'Planned relocations and losses unrelated to covered damage.'
  };
  const sampleLimitIncrease = 25000;
  let showRequestedPolicy = Boolean(requestedPolicy && !catalogueView);
  let catalogue = [];
  let sampleApplied = false;

  ShieldShell.bindNavigation(document.querySelector('[data-insurer-policy-shell]'));
  document.getElementById(catalogueView ? 'show-catalogue' : 'show-issued').setAttribute('aria-current', 'page');
  document.getElementById('policy-list-heading').textContent = title;
  sync.hidden = !catalogueView;

  function terms(record) {
    return `${record.clauses.length ? `<div>
      <h3>Plan clauses</h3><ul class="plain-list">${record.clauses.map(clause => `<li>${escape(clause)}</li>`).join('')}</ul>
    </div>` : ''}${record.exclusions ? `<div><h3>Plan exclusions</h3><p>${escape(record.exclusions)}</p></div>` : ''}`;
  }

  function renderIssued(policy, opened) {
    const status = policy.cancelledOn ? 'Cancelled' : policy.renewal < ShieldDemoData.dateFromToday() ? 'Expired' : 'Active';
    return `<details class="insurer-policy stack" id="issued-${escape(policy.id)}" tabindex="-1"${opened ? ' open' : ''}>
      <summary>${escape(policy.name)} <span class="badge ${status === 'Active' ? '' : 'neutral'}">${status}</span></summary>
      <p>${escape(policy.number)} · ${escape(policy.business)}</p>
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

  function renderPlan(plan, opened, sampleLabel = '') {
    return `<details class="insurer-policy stack" id="plan-${escape(plan.id)}"${opened ? ' open' : ''}>
      <summary>${escape(plan.name)}${sampleLabel ? ` <span class="badge neutral">${escape(sampleLabel)}</span>` : ''}</summary>
      <p>${plan.sharedPlan ? 'Sample full-plan premium' : 'Sample annual premium'} · ${money(plan.premium)} / year</p>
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
    const entries = catalogue.map((plan, index) => {
      const updated = sampleApplied && index === 0;
      const display = updated ? {
        ...plan,
        covers: plan.covers.map(([category, cover, limit], coverIndex) =>
          [category, cover, limit + (coverIndex === 0 ? sampleLimitIncrease : 0)])
      } : plan;
      return renderPlan(display, expanded.has(`plan-${plan.id}`), updated ? 'Sample update' : '');
    });
    if (sampleApplied) {
      entries.unshift(renderPlan(samplePlan, expanded.has(`plan-${samplePlan.id}`), 'Sample addition'));
    }
    list.innerHTML = entries.join('') || '<p class="empty-state">There are no catalogue plans for this insurer.</p>';
  }

  function showSyncPreview(open) {
    syncPreview.hidden = !open;
    sync.setAttribute('aria-expanded', String(open));
  }

  sync.addEventListener('click', () => {
    const plan = catalogue[0];
    syncFeedback.textContent = '';
    syncChanges.innerHTML = `<li><span class="badge">New</span><div>
      <strong>${escape(samplePlan.name)}</strong><p>${money(samplePlan.premium)} / year · ${money(samplePlan.covers[0][2])} limit</p>
    </div></li>`;
    if (plan) {
      const [, cover, limit] = plan.covers[0];
      syncChanges.insertAdjacentHTML('beforeend', `<li><span class="badge warning">Updated</span><div>
        <strong>${escape(plan.name)}</strong>
        <p>${escape(cover)} limit changes from ${money(limit)} to ${money(limit + sampleLimitIncrease)}.</p>
      </div></li>`);
    }
    showSyncPreview(true);
    document.getElementById('catalogue-sync-heading').focus();
  });

  document.getElementById('cancel-catalogue-sync').addEventListener('click', () => {
    showSyncPreview(false);
    sync.focus();
  });

  document.getElementById('apply-catalogue-changes').addEventListener('click', () => {
    sampleApplied = true;
    renderCatalogue();
    showSyncPreview(false);
    syncFeedback.textContent = 'Sample changes applied to this catalogue view.';
    sync.focus();
  });

  async function load() {
    refresh.disabled = true;
    feedback.textContent = 'Loading policies…';
    try {
      const path = ShieldShell.accountPath('/api/auth/insurer-policies');
      const response = await fetch(path);
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? 'Could not load your policies.');

      feedback.textContent = '';
      if (catalogueView) {
        catalogue = result.catalogue;
        renderCatalogue();
        sync.disabled = false;
        return;
      }
      const expanded = expandedRows();
      if (requestedPolicy) expanded.add(`issued-${requestedPolicy}`);
      list.innerHTML = [...result.issued].reverse().map(policy => renderIssued(policy, expanded.has(`issued-${policy.id}`))).join('') ||
        '<p class="empty-state">Issued cover appears here after an SME completes a signed-in sample checkout.</p>';
      if (showRequestedPolicy) {
        const policy = document.getElementById(`issued-${requestedPolicy}`);
        policy?.focus();
        showRequestedPolicy = false;
      }
    } catch (error) {
      feedback.textContent = error.message;
    } finally {
      refresh.disabled = false;
    }
  }

  refresh.addEventListener('click', load);
  load();
})();

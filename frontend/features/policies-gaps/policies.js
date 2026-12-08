(() => {
  const { escape, money, date, notify } = Shield;
  const policyList = document.getElementById('policies-list');
  const policyDetails = document.getElementById('policy-details');
  const gapList = document.getElementById('gap-list');
  const today = ShieldDemoData.dateFromToday;
  const statuses = ['Open', 'In review', 'Verified addressed'];
  const requestedArea = new URLSearchParams(window.location.search).get('area');
  const highlightedArea = ShieldDemoData.categories.includes(requestedArea) ? requestedArea : '';
  let activeGapCategory = 'All';
  let viewedId = null;

  function renderPolicies() {
    const { policies } = Shield.state;
    policyList.innerHTML = policies.length ? `
      <div class="table-wrap" tabindex="0" role="region" aria-label="Policy records table">
        <table>
          <thead><tr><th scope="col">Policy / insurer</th><th scope="col">Category</th><th scope="col">Limit</th><th scope="col">Renewal</th><th scope="col">Source</th><th scope="col">Actions</th></tr></thead>
          <tbody>${policies.map(policy => `<tr>
            <td><strong>${escape(policy.name)}</strong><p>${escape(policy.insurer)}</p></td>
            <td>${escape(policy.category)}</td>
            <td>${money(policy.limit)}</td>
            <td>${date(policy.renewal)}<br><span class="badge ${policy.renewal < today() ? 'warning' : 'neutral'}">${policy.renewal < today() ? 'Past renewal' : 'Current'}</span></td>
            <td>${escape(policy.source)}</td>
            <td><button type="button" class="text-button" data-view="${escape(policy.id)}" aria-label="View details for ${escape(policy.name)}" aria-expanded="${viewedId === policy.id}">${viewedId === policy.id ? 'Hide details' : 'View details'}</button>
              <button type="button" class="text-button" data-cancel="${escape(policy.id)}" aria-label="Cancel ${escape(policy.name)}">Cancel</button></td>
          </tr>`).join('')}</tbody>
        </table>
      </div>` : '<p class="empty-state">No policy records yet. Browse <a href="../insurance-options/index.html">insurance options</a> to select sample coverage.</p>';
    renderPolicyDetails();
  }

  function renderPolicyDetails() {
    if (!viewedId) {
      policyDetails.innerHTML = '';
      return;
    }
    const policy = Shield.state.policies.find(record => record.id === viewedId);
    if (!policy) {
      viewedId = null;
      policyDetails.innerHTML = '';
      return;
    }

    const linkedGaps = Shield.state.gaps.filter(gap => gap.policyId === policy.id);
    const matchingOption = ShieldDemoData.insuranceOptions?.find(option =>
      policy.optionId === option.id ||
      option.covers.some(([, cover]) => policy.name === `${option.name} — ${cover}`)
    );
    const clauses = policy.clauses ?? matchingOption?.clauses;
    const exclusions = policy.exclusions ?? matchingOption?.exclusions;

    policyDetails.innerHTML = `
      <article class="managed-record" aria-label="Policy details for ${escape(policy.name)}">
        <div class="section-row">
          <h3>${escape(policy.name)}</h3>
          <button type="button" class="secondary" data-close-details>Close details</button>
        </div>
        <ul class="plain-list">
          ${policy.number ? `<li class="section-row"><span>Policy number</span><strong>${escape(policy.number)}</strong></li>` : ''}
          <li class="section-row"><span>Insurer</span><strong>${escape(policy.insurer)}</strong></li>
          <li class="section-row"><span>Category</span><strong>${escape(policy.category)}</strong></li>
          <li class="section-row"><span>Coverage limit</span><strong>${money(policy.limit)}</strong></li>
          <li class="section-row"><span>Renewal date</span><strong>${date(policy.renewal)}</strong></li>
          <li class="section-row"><span>Record source</span><strong>${escape(policy.source)}</strong></li>
          <li class="section-row"><span>Linked coverage gaps</span><strong>${linkedGaps.length ? linkedGaps.map(gap => escape(gap.title)).join(', ') : 'None'}</strong></li>
        </ul>
        ${clauses?.length ? `
          <details open>
            <summary>Policy clauses</summary>
            <ul class="plain-list">${clauses.map(clause => `<li>${escape(clause)}</li>`).join('')}</ul>
          </details>` : ''}
        ${exclusions ? `<p><strong>Example exclusions:</strong> ${escape(exclusions)}</p>` : ''}
      </article>`;
  }

  function formatGapExposure(gap) {
    const { estimated, covered, uncovered, applied } = Shield.gapExposure(gap);
    if (covered <= 0 || !applied.length) {
      return `Source: ${escape(gap.source)} · Illustrative exposure`;
    }
    const policyNames = applied.map(({ policy }) => escape(policy.name)).join(', ');
    if (uncovered === 0) {
      return `Initial ${money(estimated)} exposure covered by ${policyNames}`;
    }
    return `${money(covered)} of ${money(estimated)} exposure covered by ${policyNames}`;
  }

  function gapBadgeState(gap) {
    const { uncovered } = Shield.gapExposure(gap);
    if (gap.status === 'Verified addressed') return { label: gap.status, resolved: true };
    if (uncovered === 0) return { label: 'Covered by policy', resolved: true };
    return { label: gap.status, resolved: false };
  }

  function renderGaps() {
    const { gaps, policies } = Shield.state;
    if (!gaps.length) {
      gapList.innerHTML = '<p class="empty-state">Assessment not yet completed. Run a sample Risk X-Ray to see potential gaps here.</p>';
      return;
    }

    const categoriesPresent = [...new Set(gaps.map(gap => gap.category))];
    if (activeGapCategory !== 'All' && !categoriesPresent.includes(activeGapCategory)) {
      activeGapCategory = 'All';
    }
    const visibleGaps = activeGapCategory === 'All'
      ? gaps
      : gaps.filter(gap => gap.category === activeGapCategory);

    const filterHtml = categoriesPresent.length > 1 ? `
      <div class="gap-filters" role="group" aria-label="Filter coverage gaps by area">
        <button type="button" class="gap-filter-pill" data-gap-filter="All" aria-pressed="${activeGapCategory === 'All'}">All (${gaps.length})</button>
        ${categoriesPresent.map(category => {
          const count = gaps.filter(gap => gap.category === category).length;
          return `<button type="button" class="gap-filter-pill" data-gap-filter="${escape(category)}" aria-pressed="${activeGapCategory === category}">${escape(category)} (${count})</button>`;
        }).join('')}
      </div>` : '';

    gapList.innerHTML = `
      <div class="stack">
        <div id="gap-summary">${Shield.renderGapChart(gaps, { highlightArea: highlightedArea })}</div>
        ${filterHtml}
        <div class="gap-cards">${visibleGaps.map(gap => {
      const matching = policies.filter(policy => policy.category === gap.category);
      const { uncovered } = Shield.gapExposure(gap);
      const badge = gapBadgeState(gap);
      return `<article class="gap-card${badge.resolved ? ' is-resolved' : ''}">
        <div class="gap-card-head">
          <div class="gap-card-title">
            <h3>${escape(gap.title)}</h3>
            <div class="gap-meta-tags">
              <span class="gap-tag">${escape(gap.category)}</span>
              <span class="gap-tag">${escape(gap.severity)} priority</span>
            </div>
          </div>
          <div class="gap-card-summary">
            <div class="gap-card-figure">
              <span class="gap-card-amount" data-gap-amount>${money(uncovered)}</span>
              <span class="gap-card-amount-label" data-gap-amount-label>${uncovered === 0 ? 'covered' : 'est. uncovered'}</span>
            </div>
            <span class="badge ${badge.resolved ? '' : 'warning'}">${escape(badge.label)}</span>
          </div>
        </div>
        <div class="gap-card-bar">
          <p class="gap-card-note" data-gap-exposure>${formatGapExposure(gap)}</p>
          <a href="../insurance-options/index.html?category=${encodeURIComponent(gap.category)}">Compare ${escape(gap.category.toLowerCase())} options</a>
        </div>
        <details class="gap-manage">
          <summary>Details &amp; update status</summary>
          <div class="gap-manage-body">
            <p class="gap-evidence">${escape(gap.evidence)}</p>
            <form data-gap="${escape(gap.id)}" aria-label="Update ${escape(gap.title)}">
              <div class="form-grid">
                <label>Status<select name="status">${statuses.map(status =>
                  `<option${gap.status === status ? ' selected' : ''}>${status}</option>`).join('')}</select></label>
                <label>Policy that addresses this gap<select name="policyId"><option value="">Select policy</option>
                  ${matching.map(policy => `<option value="${escape(policy.id)}"${gap.policyId === policy.id ? ' selected' : ''}>${escape(policy.name)} · ${escape(policy.insurer)}</option>`).join('')}</select></label>
              </div>
              <label class="checkbox"><input type="checkbox" name="verified"> I checked the policy details and confirmed that this gap is addressed.</label>
              <p class="feedback" data-gap-feedback role="status"></p>
              <button class="secondary">Save gap status</button>
            </form>
            <details class="gap-history"><summary>Status history (${gap.history.length})</summary><ul class="plain-list">${[...gap.history].reverse().map(entry =>
              `<li>${date(entry.date)} · ${escape(entry.message)}</li>`).join('')}</ul></details>
          </div>
        </details>
      </article>`;
    }).join('')}</div>
      </div>`;
  }

  function reopenLinkedGaps(id, category, message) {
    for (const gap of Shield.state.gaps) {
      const wasLinked = gap.policyId === id;
      const nowUncovered = gap.category === category && gap.status === 'Verified addressed' && Shield.gapExposure(gap).uncovered > 0;
      if (!wasLinked && !nowUncovered) continue;
      gap.policyId = '';
      gap.status = 'In review';
      gap.history.push({ date: today(), message });
    }
  }

  policyList.addEventListener('click', async event => {
    const button = event.target.closest('button');
    if (!button) return;

    const { view, cancel } = button.dataset;
    const policy = Shield.state.policies.find(policy => policy.id === (view ?? cancel));
    if (!policy) return;

    if (view) {
      viewedId = viewedId === policy.id ? null : policy.id;
      notify('policy-feedback', '');
      renderPolicies();
      return;
    }

    if (!window.confirm(`Cancel the policy “${policy.name}”? Your coverage gaps will be updated.`)) return;
    const beforeTotal = Shield.totalUncovered();
    const wasPurchased = Shield.isPurchasedPolicy(policy);
    if (policy.number && Shield.smeWorkspace) {
      button.disabled = true;
      try {
        await Shield.updateIssuedPolicies('PATCH', { id: policy.id });
      } catch (error) {
        notify('policy-feedback', error.message);
        return;
      } finally {
        button.disabled = false;
      }
    } else {
      Shield.state.policies = Shield.state.policies.filter(record => record.id !== policy.id);
    }
    reopenLinkedGaps(policy.id, policy.category, `Policy cancelled, verification reopened (${policy.name})`);

    if (!wasPurchased) {
      const restoredGapAmount = Math.max(0, Shield.totalUncovered() - beforeTotal);
      const additionalUncovered = Math.max(0, Number(policy.limit || 0) - restoredGapAmount);
      const cancelledGapId = `cancelled-${policy.id}`;
      if (additionalUncovered > 0 && !Shield.state.gaps.some(gap => gap.id === cancelledGapId)) {
        Shield.state.gaps.push({
          id: cancelledGapId,
          category: policy.category,
          title: `Cancelled policy: ${policy.name}`,
          severity: 'High',
          evidence: `${policy.name} (${policy.insurer}, limit ${money(policy.limit)}) was cancelled, leaving this ${policy.category.toLowerCase()} exposure uncovered.`,
          uncoveredAmount: additionalUncovered,
          source: 'Cancelled policy',
          status: 'Open',
          policyId: '',
          history: [{ date: today(), message: `Flagged after cancelling ${policy.name} (${money(additionalUncovered)} uncovered)` }]
        });
      }
    }

    const addedGap = Math.max(0, Shield.totalUncovered() - beforeTotal);
    Shield.save();
    if (viewedId === policy.id) viewedId = null;
    renderPolicies();
    renderGaps();
    notify('policy-feedback', addedGap > 0
      ? `Policy cancelled. Coverage gap increased by ${money(addedGap)}.`
      : 'Policy cancelled.');
  });

  policyDetails.addEventListener('click', event => {
    if (!event.target.closest('[data-close-details]')) return;
    viewedId = null;
    renderPolicies();
  });

  gapList.addEventListener('click', event => {
    const filterButton = event.target.closest('[data-gap-filter]');
    if (!filterButton) return;
    activeGapCategory = filterButton.dataset.gapFilter;
    renderGaps();
  });

  gapList.addEventListener('submit', event => {
    event.preventDefault();
    const statusForm = event.target;
    const gap = Shield.state.gaps.find(gap => gap.id === statusForm.dataset.gap);
    if (!gap) return;

    const { status, policyId, verified } = Shield.formValues(statusForm);
    const policy = Shield.state.policies.find(policy => policy.id === policyId && policy.category === gap.category);
    const feedback = statusForm.querySelector('[data-gap-feedback]');
    if (status === 'Verified addressed' && (!policy || verified !== 'on')) {
      feedback.textContent = 'Choose a policy and confirm that you verified its coverage.';
      return;
    }
    if (status === gap.status && (status !== 'Verified addressed' || policyId === gap.policyId)) {
      feedback.textContent = 'Status is already up to date.';
      return;
    }

    gap.status = status;
    gap.policyId = status === 'Verified addressed' ? policyId : '';
    gap.history.push({
      date: today(),
      message: gap.policyId ? `Verified addressed with ${policy.name}` : `Status changed to ${status.toLowerCase()}`
    });
    Shield.save();
    const record = statusForm.closest('article');
    const badge = record.querySelector('.badge');
    const nextBadge = gapBadgeState(gap);
    const { uncovered } = Shield.gapExposure(gap);
    record.classList.toggle('is-resolved', nextBadge.resolved);
    badge.textContent = nextBadge.label;
    badge.classList.toggle('warning', !nextBadge.resolved);
    record.querySelector('[data-gap-amount]').textContent = money(uncovered);
    record.querySelector('[data-gap-amount-label]').textContent = uncovered === 0 ? 'covered' : 'est. uncovered';
    record.querySelector('[data-gap-exposure]').innerHTML = formatGapExposure(gap);
    document.getElementById('gap-summary').innerHTML = Shield.renderGapChart(Shield.state.gaps, { highlightArea: highlightedArea });
    statusForm.elements.namedItem('policyId').value = gap.policyId;
    statusForm.elements.namedItem('verified').checked = false;
    const entry = document.createElement('li');
    entry.textContent = `${date(today())} · ${gap.history.at(-1).message}`;
    const historyDetails = record.querySelector('.gap-history');
    historyDetails.querySelector('ul').prepend(entry);
    historyDetails.querySelector('summary').textContent = `Status history (${gap.history.length})`;
    feedback.textContent = 'Gap status saved.';
  });

  renderPolicies();
  renderGaps();
})();

(() => {
  const { escape, money, date, notify } = Shield;
  const policyList = document.getElementById('policies-list');
  const policyDetails = document.getElementById('policy-details');
  const gapList = document.getElementById('gap-list');
  const today = ShieldDemoData.dateFromToday;
  const statuses = ['Open', 'In review', 'Verified addressed'];
  const requestedArea = new URLSearchParams(window.location.search).get('area');
  const highlightedArea = ShieldDemoData.categories.includes(requestedArea) ? requestedArea : '';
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
      return `Estimated amount not covered: <strong>${money(uncovered)}</strong> (illustrative)`;
    }
    const policyNames = applied.map(({ policy }) => escape(policy.name)).join(', ');
    if (uncovered === 0) {
      return `Estimated amount not covered: <strong>${money(0)}</strong> (initial ${money(estimated)} exposure covered by ${policyNames})`;
    }
    return `Estimated amount not covered: <strong>${money(uncovered)}</strong> (${money(covered)} of ${money(estimated)} initial exposure covered by ${policyNames})`;
  }

  function gapBadgeState(gap) {
    const { uncovered } = Shield.gapExposure(gap);
    if (gap.status === 'Verified addressed') return { label: gap.status, resolved: true };
    if (uncovered === 0) return { label: 'Covered by policy', resolved: true };
    return { label: gap.status, resolved: false };
  }

  function renderGaps() {
    const { gaps, policies } = Shield.state;
    gapList.innerHTML = gaps.length ? `
      <div class="stack">
        <div id="gap-summary">${Shield.renderGapChart(gaps, { highlightArea: highlightedArea })}</div>
        ${gaps.map(gap => {
      const matching = policies.filter(policy => policy.category === gap.category);
      const badge = gapBadgeState(gap);
      return `<article class="managed-record">
        <div class="section-row"><h3>${escape(gap.title)}</h3><span class="badge ${badge.resolved ? '' : 'warning'}">${escape(badge.label)}</span></div>
        <p><strong>${escape(gap.category)}</strong> · ${escape(gap.severity)} priority · ${escape(gap.source)}</p>
        <p class="gap-exposure" data-gap-exposure>${formatGapExposure(gap)}</p>
        <p>${escape(gap.evidence)}</p>
        <a href="../insurance-options/index.html?category=${encodeURIComponent(gap.category)}">See options for ${escape(gap.category.toLowerCase())}</a>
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
        <details><summary>Status history</summary><ul class="plain-list">${[...gap.history].reverse().map(entry =>
          `<li>${date(entry.date)} · ${escape(entry.message)}</li>`).join('')}</ul></details>
      </article>`;
    }).join('')}</div>` : '<p class="empty-state">Assessment not yet completed. Run a sample Risk X-Ray to see potential gaps here.</p>';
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
    badge.textContent = nextBadge.label;
    badge.classList.toggle('warning', !nextBadge.resolved);
    record.querySelector('[data-gap-exposure]').innerHTML = formatGapExposure(gap);
    document.getElementById('gap-summary').innerHTML = Shield.renderGapChart(Shield.state.gaps, { highlightArea: highlightedArea });
    statusForm.elements.namedItem('policyId').value = gap.policyId;
    statusForm.elements.namedItem('verified').checked = false;
    const entry = document.createElement('li');
    entry.textContent = `${date(today())} · ${gap.history.at(-1).message}`;
    record.querySelector('details ul').prepend(entry);
    feedback.textContent = 'Gap status saved.';
  });

  renderPolicies();
  renderGaps();
})();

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

    policyDetails.innerHTML = `
      <article class="managed-record" aria-label="Policy details for ${escape(policy.name)}">
        <div class="section-row">
          <h3>${escape(policy.name)}</h3>
          <button type="button" class="secondary" data-close-details>Close details</button>
        </div>
        <ul class="plain-list">
          <li class="section-row"><span>Insurer</span><strong>${escape(policy.insurer)}</strong></li>
          <li class="section-row"><span>Category</span><strong>${escape(policy.category)}</strong></li>
          <li class="section-row"><span>Coverage limit</span><strong>${money(policy.limit)}</strong></li>
          <li class="section-row"><span>Renewal date</span><strong>${date(policy.renewal)}</strong></li>
          <li class="section-row"><span>Record source</span><strong>${escape(policy.source)}</strong></li>
          <li class="section-row"><span>Linked coverage gaps</span><strong>${linkedGaps.length ? linkedGaps.map(gap => escape(gap.title)).join(', ') : 'None'}</strong></li>
        </ul>
        ${matchingOption?.clauses?.length ? `
          <details open>
            <summary>Policy clauses</summary>
            <ul class="plain-list">${matchingOption.clauses.map(clause => `<li>${escape(clause)}</li>`).join('')}</ul>
          </details>` : ''}
        ${matchingOption?.exclusions ? `<p><strong>Example exclusions:</strong> ${escape(matchingOption.exclusions)}</p>` : ''}
      </article>`;
  }

  function formatGapExposure(gap) {
    const { estimated, uncovered, policy } = Shield.gapExposure(gap);
    if (!policy) {
      return `Estimated amount not covered: <strong>${money(uncovered)}</strong> (illustrative)`;
    }
    if (uncovered === 0) {
      return `Estimated amount not covered: <strong>${money(0)}</strong> (initial ${money(estimated)} exposure addressed by ${escape(policy.name)}, limit ${money(policy.limit)})`;
    }
    return `Estimated amount not covered: <strong>${money(uncovered)}</strong> (of ${money(estimated)} initial exposure; ${escape(policy.name)} limit is ${money(policy.limit)})`;
  }

  function renderGaps() {
    const { gaps, policies } = Shield.state;
    gapList.innerHTML = gaps.length ? `
      <div class="stack">
        <div id="gap-summary">${Shield.renderGapChart(gaps, { highlightArea: highlightedArea })}</div>
        ${gaps.map(gap => {
      const matching = policies.filter(policy => policy.category === gap.category);
      return `<article class="managed-record">
        <div class="section-row"><h3>${escape(gap.title)}</h3><span class="badge ${gap.status === 'Verified addressed' ? '' : 'warning'}">${escape(gap.status)}</span></div>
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

  function reopenLinkedGaps(id, message) {
    for (const gap of Shield.state.gaps.filter(gap => gap.policyId === id)) {
      gap.policyId = '';
      gap.status = 'In review';
      gap.history.push({ date: today(), message });
    }
  }

  policyList.addEventListener('click', event => {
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

    if (!window.confirm(`Cancel the policy “${policy.name}”? Linked gaps will return to review.`)) return;
    Shield.state.policies = Shield.state.policies.filter(record => record.id !== policy.id);
    reopenLinkedGaps(policy.id, `Policy cancelled, verification reopened (${policy.name})`);
    Shield.save();
    if (viewedId === policy.id) viewedId = null;
    renderPolicies();
    renderGaps();
    notify('policy-feedback', 'Policy cancelled.');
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
    badge.textContent = status;
    badge.classList.toggle('warning', !gap.policyId);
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

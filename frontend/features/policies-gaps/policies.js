(() => {
  const { escape, money, date, notify } = Shield;
  const form = document.getElementById('policy-form');
  const policyList = document.getElementById('policies-list');
  const gapList = document.getElementById('gap-list');
  const today = ShieldDemoData.dateFromToday;
  const statuses = ['Open', 'In review', 'Verified addressed'];
  let editedId = null;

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
            <td><button type="button" class="text-button" data-edit="${escape(policy.id)}" aria-label="Edit ${escape(policy.name)}">Edit</button>
              <button type="button" class="text-button" data-remove="${escape(policy.id)}" aria-label="Remove ${escape(policy.name)}">Remove</button></td>
          </tr>`).join('')}</tbody>
        </table>
      </div>` : '<p class="empty-state">No policy records yet. Add a fictional policy below.</p>';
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
        <div id="gap-summary">${Shield.renderGapChart(gaps)}</div>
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

  function closeEditor() {
    editedId = null;
    form.reset();
    document.getElementById('policy-form-heading').textContent = 'Add a policy';
    document.getElementById('policy-submit').textContent = 'Add policy';
    document.getElementById('cancel-policy').hidden = true;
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

    const { edit, remove } = button.dataset;
    const policy = Shield.state.policies.find(policy => policy.id === (edit ?? remove));
    if (!policy) return;

    if (edit) {
      editedId = policy.id;
      for (const [key, value] of Object.entries(policy)) {
        const field = form.elements.namedItem(key);
        if (field) field.value = value;
      }
      document.getElementById('policy-form-heading').textContent = 'Edit policy';
      document.getElementById('policy-submit').textContent = 'Save policy';
      document.getElementById('cancel-policy').hidden = false;
      notify('policy-feedback', '');
      form.elements.namedItem('name').focus();
      return;
    }

    if (!window.confirm(`Remove the demo policy “${policy.name}”? Linked gaps will return to review.`)) return;
    Shield.state.policies = Shield.state.policies.filter(record => record.id !== policy.id);
    reopenLinkedGaps(policy.id, `Policy removed, verification reopened (${policy.name})`);
    Shield.save();
    if (editedId === policy.id) closeEditor();
    renderPolicies();
    renderGaps();
    notify('policy-feedback', 'Policy removed.');
  });

  document.getElementById('cancel-policy').addEventListener('click', () => {
    closeEditor();
    notify('policy-feedback', 'Edit cancelled.');
    form.elements.namedItem('name').focus();
  });

  form.addEventListener('submit', event => {
    event.preventDefault();
    const fields = Shield.formValues(form);
    if (!fields.name || !fields.insurer) {
      notify('policy-feedback', 'Enter a policy name and insurer.');
      return;
    }
    const updated = { ...fields, id: editedId ?? Shield.uid(), limit: Number(fields.limit), source: fields.source || 'Manual demo entry' };
    const current = Shield.state.policies.find(policy => policy.id === editedId);
    const coverageChanged = current && ['category', 'limit', 'renewal', 'insurer', 'name'].some(field => current[field] !== updated[field]);

    if (current) Object.assign(current, updated);
    else Shield.state.policies.push(updated);
    if (coverageChanged) reopenLinkedGaps(updated.id, `Policy details changed, verification reopened (${updated.name})`);

    Shield.save();
    closeEditor();
    renderPolicies();
    renderGaps();
    notify('policy-feedback', current ? 'Policy updated.' : 'Policy added.');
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
    document.getElementById('gap-summary').innerHTML = Shield.renderGapChart(Shield.state.gaps);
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

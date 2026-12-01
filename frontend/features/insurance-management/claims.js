(() => {
  const { date, escape, notify } = Shield;
  const intake = document.getElementById('incident-form');
  const list = document.getElementById('claim-list');
  const today = ShieldDemoData.dateFromToday;

  intake.elements.namedItem('incidentDate').value = today();
  intake.elements.namedItem('incidentDate').max = today();
  const statuses = ['Draft', 'Documents needed', 'Ready to submit', 'Manually submitted', 'Under review', 'Resolved'];
  const checklists = {
    Cyber: ['Incident timeline and affected systems', 'Incident response report', 'Recovery invoices or cost estimates'],
    'Supply chain': ['Commercial invoice', 'Bill of lading or delivery record', 'Photos or records of the affected goods'],
    Assets: ['Photographs of damage', 'Asset inventory or proof of ownership', 'Repair or replacement quotations']
  };

  function render() {
    const { claims } = Shield.state;
    list.innerHTML = claims.length ? `<div class="stack">${[...claims].reverse().map(claim => `
      <article class="managed-record" data-claim="${escape(claim.id)}">
        <div class="section-row"><h3>${escape(claim.category)} incident · ${date(claim.incidentDate)}</h3><span class="badge" data-claim-badge>${escape(claim.status)}</span></div>
        <p>${escape(claim.description)}</p>
        <h4>Potentially relevant policies</h4>
        ${claim.packs.length ? claim.packs.map((pack, packIndex) => `
          <section class="claim-pack">
            <h4>${escape(pack.policy)} · ${escape(pack.insurer)}</h4>
            <p>Example checklist. Confirm the insurer’s requirements before submitting.</p>
            ${pack.items.map((item, itemIndex) => `<label class="checkbox">
              <input type="checkbox" data-pack="${packIndex}" data-item="${itemIndex}"${item.done ? ' checked' : ''}> ${escape(item.label)}
            </label>`).join('')}
          </section>`).join('')
          : '<p class="empty-state">No policy matched this incident category when the draft was created. Review your policy records and check with your insurer.</p>'}
        <form class="claim-status" aria-label="Update claim status">
          <label>Manually recorded status<select name="status">${statuses.map(status =>
            `<option${claim.status === status ? ' selected' : ''}>${status}</option>`).join('')}</select></label>
          <button class="secondary">Save status</button>
        </form>
        <p class="feedback" data-claim-feedback role="status"></p>
        <details>
          <summary>Status history</summary>
          <ul class="plain-list">${[...claim.history].reverse().map(entry =>
            `<li>${date(entry.date)} · ${escape(entry.status)}</li>`).join('')}</ul>
        </details>
      </article>`).join('')}</div>` : '<p class="empty-state">No incidents recorded yet.</p>';
  }

  intake.addEventListener('submit', event => {
    event.preventDefault();
    const incident = Shield.formValues(intake);
    if (!incident.description) {
      notify('incident-feedback', 'Describe the fictional incident.');
      return;
    }

    const packs = Shield.state.policies.filter(policy => policy.category === incident.category).map(policy => ({
      policy: policy.name, insurer: policy.insurer,
      items: checklists[incident.category].map(label => ({ label, done: false }))
    }));
    Shield.state.claims.push({
      ...incident, id: Shield.uid(), packs, status: 'Draft',
      history: [{ date: today(), status: 'Draft created' }]
    });
    Shield.save();
    intake.reset();
    intake.elements.namedItem('incidentDate').value = today();
    notify('incident-feedback', packs.length
      ? `Draft created with ${packs.length} example ${packs.length === 1 ? 'checklist' : 'checklists'}.`
      : 'Draft created. Review whether any policies apply.');
    render();
  });

  list.addEventListener('change', event => {
    const { pack, item } = event.target.dataset;
    if (pack === undefined || item === undefined) return;
    const article = event.target.closest('[data-claim]');
    const claim = Shield.state.claims.find(claim => claim.id === article.dataset.claim);
    claim.packs[pack].items[item].done = event.target.checked;
    Shield.save();
    article.querySelector('[data-claim-feedback]').textContent = 'Checklist updated.';
  });

  list.addEventListener('submit', event => {
    event.preventDefault();
    const article = event.target.closest('[data-claim]');
    const claim = Shield.state.claims.find(claim => claim.id === article.dataset.claim);
    const { status } = Shield.formValues(event.target);
    const feedback = article.querySelector('[data-claim-feedback]');
    if (status === claim.status) {
      feedback.textContent = 'Status is already up to date.';
      return;
    }
    claim.status = status;
    claim.history.push({ date: today(), status });
    Shield.save();
    article.querySelector('[data-claim-badge]').textContent = status;
    const entry = document.createElement('li');
    entry.textContent = `${date(today())} · ${status}`;
    article.querySelector('details ul').prepend(entry);
    feedback.textContent = 'Manual status saved.';
  });

  render();
})();

(() => {
  const { date, escape, notify } = Shield;
  const intake = document.getElementById('incident-form');
  const list = document.getElementById('claim-list');
  const filter = document.getElementById('claim-filter');
  const today = ShieldDemoData.dateFromToday;
  const { statuses, group, reference, anchor } = ClaimRecords;

  intake.elements.namedItem('incidentDate').value = today();
  intake.elements.namedItem('incidentDate').max = today();
  const requestedFilter = new URLSearchParams(window.location.search).get('status');
  if (['draft', 'open', 'resolved'].includes(requestedFilter)) filter.value = requestedFilter;
  const checklists = {
    Cyber: ['Incident timeline and affected systems', 'Incident response report', 'Recovery invoices or cost estimates'],
    'Supply chain': ['Commercial invoice', 'Bill of lading or delivery record', 'Photos or records of the affected goods'],
    Assets: ['Photographs of damage', 'Asset inventory or proof of ownership', 'Repair or replacement quotations']
  };

  function renderDocuments(claim) {
    const documents = claim.documents ?? [];
    return documents.length ? `<ul class="plain-list">${documents.map(document =>
      `<li><strong>${escape(document.name)}</strong><p>${escape(document.type)}</p></li>`).join('')}</ul>`
      : '<p class="empty-state">No documents recorded for this claim yet.</p>';
  }

  function render() {
    const claims = Shield.state.claims.filter(claim => filter.value === 'all' || group(claim) === filter.value);
    list.innerHTML = claims.length ? `<div class="stack">${claims.reverse().map(claim => `
      <article class="managed-record" id="${escape(anchor(claim))}" data-claim="${escape(claim.id)}" tabindex="-1">
        <div class="section-row"><h3>${reference(claim)} · ${escape(claim.category)} incident · ${date(claim.incidentDate)}</h3><span class="badge" data-claim-badge>${escape(claim.status)}</span></div>
        <p>${escape(claim.description)}</p>
        <h4>Potentially relevant policies</h4>
        ${claim.packs.length ? claim.packs.map((pack, packIndex) => `
          <section class="claim-pack" id="${escape(anchor(claim, packIndex))}" tabindex="-1">
            <h4>${escape(pack.policy)} · ${escape(pack.insurer)}</h4>
            <p>Example checklist. Confirm the insurer’s requirements before submitting.</p>
            ${pack.items.map((item, itemIndex) => `<label class="checkbox">
              <input type="checkbox" data-pack="${packIndex}" data-item="${itemIndex}"${item.done ? ' checked' : ''}> ${escape(item.label)}
            </label>`).join('')}
          </section>`).join('')
          : '<p class="empty-state">No policy matched this incident category when the draft was created. Review your policy records and check with your insurer.</p>'}
        <section class="claim-documents">
          <h4>Documents</h4>
          <p>This demo saves file names and document types. Use a sample file and check off the checklist item after reviewing it.</p>
          <div data-claim-documents>${renderDocuments(claim)}</div>
          <form data-document-form aria-label="Record a document for ${reference(claim)}">
            <div class="form-grid">
              <label>Document<input type="file" name="document" required></label>
              <label>Document type<select name="documentType">
                <option>General supporting document</option>
                ${[...new Set(claim.packs.flatMap(pack => pack.items.map(item => item.label)))].map(label =>
                  `<option>${escape(label)}</option>`).join('')}
              </select></label>
            </div>
            <button class="secondary">Record document</button>
          </form>
        </section>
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
      </article>`).join('')}</div>` : `<p class="empty-state">${filter.value === 'all'
      ? 'No incidents recorded yet.' : 'No claims match this filter.'}</p>`;
  }

  filter.addEventListener('change', () => {
    notify('claim-list-feedback', '');
    render();
  });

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
    const claim = {
      ...incident, id: Shield.uid(), packs, status: 'Draft',
      history: [{ date: today(), status: 'Draft created' }]
    };
    Shield.state.claims.push(claim);
    Shield.save();
    intake.reset();
    intake.elements.namedItem('incidentDate').value = today();
    if (filter.value !== 'all') filter.value = 'draft';
    notify('incident-feedback', packs.length
      ? `${reference(claim)} created with ${packs.length} example ${packs.length === 1 ? 'checklist' : 'checklists'}.`
      : `${reference(claim)} created. Review whether any policies apply.`);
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
    const feedback = article.querySelector('[data-claim-feedback]');
    const values = Shield.formValues(event.target);
    if (event.target.matches('[data-document-form]')) {
      if (!values.document.name) {
        feedback.textContent = 'Choose a sample file to record.';
        return;
      }
      (claim.documents ??= []).push({ name: values.document.name, type: values.documentType });
      Shield.save();
      article.querySelector('[data-claim-documents]').innerHTML = renderDocuments(claim);
      event.target.reset();
      feedback.textContent = 'Document recorded.';
      return;
    }

    const { status } = values;
    if (status === claim.status) {
      feedback.textContent = 'Status is already up to date.';
      return;
    }
    claim.status = status;
    claim.history.push({ date: today(), status });
    Shield.save();
    if (filter.value !== 'all' && group(claim) !== filter.value) {
      render();
      filter.focus();
      notify('claim-list-feedback', `${reference(claim)} status saved as ${status}.`);
      return;
    }
    article.querySelector('[data-claim-badge]').textContent = status;
    const entry = document.createElement('li');
    entry.textContent = `${date(today())} · ${status}`;
    article.querySelector('details ul').prepend(entry);
    feedback.textContent = 'Manual status saved.';
  });

  render();
  const target = document.getElementById(window.location.hash.slice(1));
  if (target && list.contains(target)) {
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'start' });
  }
})();

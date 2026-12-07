(() => {
  const repo = ShieldFinancial;
  const { escape, date } = Shield;
  const money = value => new Intl.NumberFormat('en-SG', { style: 'currency', currency: 'SGD', minimumFractionDigits: 2 }).format(value);
  const timestamp = value => new Date(value).toLocaleString('en-SG');
  const period = record => `${date(record.periodStart)} – ${date(record.periodEnd)}`;
  const form = document.getElementById('financial-form');
  const businessForm = document.getElementById('business-data-form');
  const editor = document.getElementById('record-editor');
  const fileInput = document.getElementById('financial-file');
  const uploadStatus = document.getElementById('upload-status');
  let editingId = null, documentInfo = null, processing = 0;
  function message(id, value) { document.getElementById(id).textContent = value; }
  function safely(action, target = 'financial-feedback') { try { action(); } catch (error) { message(target, error.message); } }
  document.getElementById('amount-fields').innerHTML = repo.fields.map(([name, label, description]) => `<label>${label} (SGD)<input type="number" name="${name}" required min="0" max="1000000000000" step="0.01" aria-describedby="help-${name}"><small id="help-${name}">${description}</small></label>`).join('');
  function summary(record) {
    return `<p><strong>${escape(period(record))}</strong> · ${escape(record.source)}</p><p>Submitted ${escape(timestamp(record.submittedAt))} · Updated ${escape(timestamp(record.updatedAt))}</p>
      ${record.document ? `<p>Document: ${escape(record.document.name)} (${escape(record.document.type)}) · ${escape(record.document.status)}</p>` : ''}
      <dl class="financial-summary">${repo.fields.map(([name, label]) => `<div><dt>${label}</dt><dd>${money(record[name])}</dd></div>`).join('')}</dl>`;
  }
  function render() {
    const business = repo.getBusiness();
    document.getElementById('business-identity').innerHTML = [['name', 'Business name'], ['uen', 'UEN'], ['industry', 'Industry']].map(([key, label]) => `<div><dt>${label}</dt><dd>${escape(business[key] || 'Complete your business profile')}</dd></div>`).join('');
    for (const key of ['employees', 'locations', 'activities']) businessForm.elements.namedItem(key).value = business[key] ?? '';
    const records = repo.getHistory();
    document.getElementById('latest-record').innerHTML = records.length ? summary(records[0]) : '<p class="empty-state">No financial information yet. Add a record manually or use a document to preview extraction.</p>';
    document.getElementById('record-history').innerHTML = records.length ? records.map(record => `<article class="managed-record"><div class="section-row"><h3>${escape(period(record))}</h3><div class="actions"><button type="button" class="secondary" data-edit="${escape(record.id)}">Edit</button><button type="button" class="secondary" data-delete="${escape(record.id)}">Delete</button></div></div><p>Submitted ${escape(timestamp(record.submittedAt))} · Updated ${escape(timestamp(record.updatedAt))}</p><details><summary>View financial values</summary>${summary(record)}</details></article>`).join('') : '<p class="empty-state">No saved financial records.</p>';
    const comparison = document.getElementById('comparison');
    if (records.length < 2) { comparison.innerHTML = '<p class="empty-state">Save at least two reporting periods to compare financial information.</p>'; return; }
    const options = records.map(record => `<option value="${escape(record.id)}">${escape(period(record))}</option>`).join('');
    comparison.innerHTML = `<div class="form-grid"><label>Previous / baseline record<select id="compare-before">${options}</select></label><label>Current record<select id="compare-after">${options}</select></label></div><div id="comparison-values" aria-live="polite"></div>`;
    document.getElementById('compare-before').value = records[1].id;
    comparison.querySelectorAll('select').forEach(select => select.addEventListener('change', compare));
    compare();
  }
  function compare() {
    const records = repo.getHistory();
    const before = records.find(record => record.id === document.getElementById('compare-before').value);
    const after = records.find(record => record.id === document.getElementById('compare-after').value);
    const target = document.getElementById('comparison-values');
    if (!before || !after) return;
    if (before.id === after.id) { target.innerHTML = '<p class="empty-state">Choose two different records.</p>'; return; }
    target.innerHTML = `<div class="financial-table-scroll"><table><caption>${escape(period(before))} compared with ${escape(period(after))}. Different period lengths can affect annual comparisons.</caption><thead><tr><th scope="col">Measure (SGD)</th><th scope="col">Baseline</th><th scope="col">Current</th><th scope="col">Change</th><th scope="col">Change %</th></tr></thead><tbody>${repo.fields.map(([name, label]) => {
      const delta = after[name] - before[name];
      return `<tr><th scope="row">${label}</th><td>${money(before[name])}</td><td>${money(after[name])}</td><td>${delta > 0 ? '+' : ''}${money(delta)}</td><td>${before[name] === 0 ? 'N/A (zero baseline)' : `${delta > 0 ? '+' : ''}${(delta / before[name] * 100).toFixed(1)}%`}</td></tr>`;
    }).join('')}</tbody></table></div>`;
  }
  function busy(value) { document.getElementById('financial-fields').disabled = value; document.getElementById('save-record').disabled = value; }
  function closeEditor() { processing++; busy(false); editor.hidden = true; editingId = null; documentInfo = null; }
  function openEditor(record = null) {
    closeEditor(); form.reset(); fileInput.value = ''; uploadStatus.textContent = ''; message('record-feedback', '');
    editingId = record?.id ?? null; documentInfo = record?.document ?? null;
    if (record) for (const [key, value] of Object.entries(record)) { const input = form.elements.namedItem(key); if (input) input.value = value; }
    if (documentInfo) uploadStatus.textContent = `${documentInfo.name} · ${documentInfo.type} · Previously confirmed simulated extraction`;
    document.getElementById('editor-title').textContent = record ? 'Edit financial record' : 'Add financial record';
    editor.hidden = false; document.getElementById('editor-title').focus();
  }
  document.getElementById('add-record').addEventListener('click', () => openEditor());
  document.getElementById('cancel-record').addEventListener('click', () => { closeEditor(); document.getElementById('add-record').focus(); });
  businessForm.addEventListener('submit', event => {
    event.preventDefault(); safely(() => { const values = Shield.formValues(businessForm); repo.saveBusiness({ employees: Number(values.employees), locations: Number(values.locations), activities: values.activities }); message('business-feedback', 'Business information saved.'); }, 'business-feedback');
  });
  form.addEventListener('submit', event => {
    event.preventDefault(); if (document.getElementById('save-record').disabled || !form.reportValidity()) return;
    safely(() => {
      const values = Shield.formValues(form);
      for (const [name] of repo.fields) values[name] = Number(values[name]);
      values.document = documentInfo;
      repo.saveRecord(values, editingId); closeEditor(); render(); message('financial-feedback', 'Financial record saved. History and comparison are updated.'); document.getElementById('add-record').focus();
    }, 'record-feedback');
  });
  document.getElementById('record-history').addEventListener('click', event => {
    const edit = event.target.closest('[data-edit]'); const remove = event.target.closest('[data-delete]');
    safely(() => {
      if (edit) openEditor(repo.getHistory().find(record => record.id === edit.dataset.edit));
      if (remove && window.confirm('Delete this financial snapshot? This cannot be undone.')) { repo.deleteRecord(remove.dataset.delete); if (editingId === remove.dataset.delete) closeEditor(); render(); message('financial-feedback', 'Financial record deleted.'); }
    });
  });
  function processFiles(files) {
    if (files.length !== 1) { uploadStatus.textContent = 'Choose one PDF, CSV or XLSX document.'; return; }
    const file = files[0]; const type = file.name.split('.').pop().toUpperCase();
    if (!['PDF', 'CSV', 'XLSX'].includes(type) || file.size > 10 * 1024 * 1024 || file.size === 0) { uploadStatus.textContent = 'Choose a non-empty PDF, CSV or XLSX up to 10 MB. Existing form values are unchanged.'; fileInput.value = ''; return; }
    if (Array.from(form.elements).some(input => input.name && input.value && input.type !== 'checkbox') && !window.confirm('Replace the form values with fictional sample data? Nothing is saved until you confirm the record.')) { fileInput.value = ''; return; }
    const token = ++processing; busy(true);
    uploadStatus.textContent = `${file.name} · ${type} · Processing (simulated)…`;
    setTimeout(() => {
      if (token !== processing) return;
      for (const [name, value] of Object.entries(repo.sampleValues())) form.elements.namedItem(name).value = value;
      documentInfo = { name: file.name, type }; form.elements.namedItem('reviewed').checked = false; busy(false);
      uploadStatus.textContent = `${file.name} · ${type} · Ready for review — simulated values only, not yet saved. The sample uses 2025; edit that existing period or choose a new reporting period.`;
    }, 1100);
  }
  fileInput.addEventListener('change', () => processFiles(fileInput.files));
  const zone = document.getElementById('upload-zone');
  zone.addEventListener('dragover', event => { event.preventDefault(); zone.classList.add('drag-over'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('drag-over'));
  zone.addEventListener('drop', event => { event.preventDefault(); zone.classList.remove('drag-over'); processFiles(event.dataTransfer.files); });
  window.addEventListener('storage', event => { if (event.key === repo.storageKey && editor.hidden) safely(render); });
  safely(render);
})();

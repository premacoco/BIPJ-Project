window.ClaimEvidence = (() => {
  const { anchor, refresh } = ClaimRecords;
  const { renderDocuments, renderChecklists, updateSummary, updateSubmission } = ClaimView;
  const previewFormats = new Set(['image/jpeg', 'image/png', 'image/webp']);

  async function uploadPreview(file) {
    const bitmap = await createImageBitmap(file);
    let image;
    try {
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d', { alpha: false });
      for (const maximum of [1000, 720, 480]) {
        const scale = Math.min(1, maximum / Math.max(bitmap.width, bitmap.height));
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        context.fillStyle = '#fff';
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        image = canvas.toDataURL('image/jpeg', 0.75).split(',')[1];
        if (image.length <= 345000) break;
      }
    } finally {
      bitmap.close();
    }
    const response = await fetch(ShieldShell.accountPath('/api/auth/claim-evidence'), {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ image })
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error ?? 'The image could not be recorded.');
    return result.id;
  }

  async function share(form, claim, feedback, delivery) {
    const values = Shield.formValues(form);
    const document = values.documentIndex === '' ? null : claim.documents?.[Number(values.documentIndex)];
    if (!document) return;
    form.querySelector('button').disabled = true;
    try {
      await delivery.shareDocument(claim, form.dataset, document);
      Shield.setFeedback(feedback, `Shared ${document.name} with the insurer.`, 'success');
    } catch (error) {
      form.querySelector('button').disabled = false;
      Shield.setFeedback(feedback, error.message, 'error');
    }
  }

  async function record(form, claim, feedback) {
    const values = Shield.formValues(form);
    if (!values.document.name) {
      Shield.setFeedback(feedback, 'Choose a sample file to record.', 'error');
      return;
    }
    const button = form.querySelector('button');
    const documentRecord = { name: values.document.name, type: values.documentType };
    button.disabled = true;
    try {
      if (Shield.smeWorkspace && previewFormats.has(values.document.type)) {
        Shield.setFeedback(feedback, 'Preparing the photo preview…', 'info');
        documentRecord.evidenceId = await uploadPreview(values.document);
      }
      refresh();
      const current = Shield.state.claims.find(record => record.id === claim.id);
      if (!current) throw new Error('This claim was removed before the document was recorded.');
      (current.documents ??= []).push(documentRecord);
      let checkedCount = 0;
      for (const pack of current.packs ?? []) {
        for (const item of pack.items ?? []) {
          if (item.label === documentRecord.type && !item.done) {
            item.done = true;
            checkedCount += 1;
          }
        }
      }
      if (!Shield.save()) throw new Error('The browser could not save this document record.');
      const visible = document.getElementById(anchor(current));
      if (visible) {
        visible.querySelector('[data-claim-documents]').innerHTML = renderDocuments(current.documents);
        const checklists = visible.querySelector('[data-claim-checklists]');
        if (checklists && !current.tickets?.length) checklists.innerHTML = renderChecklists(current);
        updateSummary(visible, current);
        updateSubmission(visible, current);
        visible.querySelector('[data-document-form]').reset();
        Shield.setFeedback(
          visible.querySelector('[data-claim-feedback]'),
          checkedCount ? 'Document recorded and matching checklist item marked complete.' : 'Document recorded.',
          'success'
        );
      }
    } catch (error) {
      Shield.setFeedback(feedback, error.message, 'error');
    } finally {
      button.disabled = false;
    }
  }

  return { share, record };
})();

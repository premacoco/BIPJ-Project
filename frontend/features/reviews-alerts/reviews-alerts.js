(() => {
  const reminderForm = document.getElementById('reminder-form');
  const changeForm = document.getElementById('business-change-form');
  const { date, escape, notify } = Shield;
  const today = ShieldDemoData.dateFromToday();
  changeForm.elements.namedItem('date').value = today;
  changeForm.elements.namedItem('date').max = today;

  function render() {
    const { reminder, changes, xray } = Shield.state;
    reminderForm.elements.namedItem('cadence').value = reminder.cadence;
    reminderForm.elements.namedItem('date').value = reminder.date;
    const renewals = Shield.renewals();
    document.getElementById('renewals').innerHTML = renewals.length
      ? `<ul class="plain-list">${renewals.map(policy => `
          <li class="section-row"><div><strong>${escape(policy.name)}</strong><p>${escape(policy.insurer)}</p></div>
          <span class="badge warning">${policy.renewal < today ? 'Overdue · ' : ''}${date(policy.renewal)}</span></li>`).join('')}</ul>`
      : '<p class="empty-state">No policy renewals due within 45 days.</p>';

    document.getElementById('change-history').innerHTML = changes.length
      ? `<div class="stack">${[...changes].reverse().map(change => {
          const reassessed = xray?.reviewedChanges?.includes(change.id);
          return `<article class="change-entry">
            <div class="section-row"><h3>${escape(change.type)}</h3><span>${date(change.date)}</span></div>
            <p>${escape(change.details)}</p>
            ${change.major ? reassessed
              ? '<span class="badge">Sample reassessment run</span>'
              : '<div class="actions"><span class="badge warning">Review needed</span><a href="../risk-assessment/index.html">Review preparedness</a><a href="../risk-xray/index.html">Run Risk X-Ray</a></div>'
              : ''}
          </article>`;
        }).join('')}</div>`
      : '<p class="empty-state">No business changes recorded yet.</p>';
  }

  reminderForm.addEventListener('submit', event => {
    event.preventDefault();
    Shield.state.reminder = Shield.formValues(reminderForm);
    Shield.save();
    notify('reminder-feedback', 'Review schedule saved in the demo.');
  });

  changeForm.addEventListener('submit', event => {
    event.preventDefault();
    const { type, date, details, major } = Shield.formValues(changeForm);
    if (!details) {
      notify('change-feedback', 'Describe the business change.');
      return;
    }

    Shield.state.changes.push({ id: Shield.uid(), type, date, details, major: major === 'on' });
    Shield.save();
    changeForm.reset();
    changeForm.elements.namedItem('date').value = today;
    render();
    notify('change-feedback', 'Business change recorded.');
  });

  render();
})();

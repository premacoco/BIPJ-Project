(() => {
  const form = document.getElementById('bcp-form');
  const industry = Shield.state.profile.industry;
  const industryQuestions = {
    'Retail & wholesale': ['Can you fulfil orders if your main warehouse or supplier is unavailable?', 'Identify an alternative supplier or fulfilment location.'],
    'Technology services': ['Have you tested restoring customer-critical services from backups?', 'Test a service restore and record the recovery time.'],
    Manufacturing: ['Do you have a recovery plan if critical production equipment fails?', 'List critical machines, repair contacts and backup production options.'],
    'Other services': ['Can your team continue serving customers if the main office is unavailable?', 'Document a temporary workplace or remote service process.']
  };
  const questions = [
    ['Do you have a written business continuity plan that staff can access?', 'Write a short continuity plan and share it with staff.'],
    ['Have you assigned roles for responding to a disruption?', 'Name an incident lead and share an emergency contact list.'],
    ['Has your team practised the plan in the past year?', 'Schedule a tabletop exercise and record lessons learned.'],
    industryQuestions[industry] ?? industryQuestions['Other services']
  ];
  const options = ['Yes', 'Partly', 'No', 'Unsure'];
  const revenueRange = form.elements.namedItem('revenueRange');
  revenueRange.value = Shield.state.bcp?.revenueRange ?? Shield.state.legacyRevenueRange ?? Shield.state.profile.revenue ?? '';

  document.getElementById('assessment-industry').textContent = industry;

  function renderResult() {
    const { bcp } = Shield.state;
    const result = document.getElementById('bcp-result');
    if (!bcp || bcp.industry !== industry) {
      result.innerHTML = `<h2>Preparedness summary</h2><p class="empty-state">${bcp ? 'Your industry changed. Complete the questionnaire for the new profile.' : 'Complete the questionnaire to see your next actions.'}</p>`;
      return;
    }

    const actions = questions.filter((question, index) => bcp.answers[index] !== 'Yes');
    result.innerHTML = `
      <h2>Preparedness summary</h2>
      <p>Completed ${Shield.date(bcp.date)}</p>
      ${bcp.revenueRange && bcp.revenueRange !== 'Prefer not to say'
        ? `<p>Annual revenue range · ${Shield.escape(bcp.revenueRange)}</p>` : ''}
      <p class="preparedness-score">${questions.length - actions.length} of ${questions.length} practices in place</p>
      ${actions.length
        ? `<h3>Suggested actions</h3><ul class="plain-list">${actions.map(([, action]) => `<li>${action}</li>`).join('')}</ul>`
        : '<p>Schedule periodic exercises and update the plan after major business changes.</p>'}
      <a href="../risk-xray/index.html">Continue to AI Risk X-Ray</a>`;
  }

  const saved = Shield.state.bcp?.industry === industry ? Shield.state.bcp.answers : [];
  document.getElementById('questions').innerHTML = questions.map(([question], index) => `
    <label class="bcp-question">${question}
      <select name="question-${index}" required><option value="">Select an answer</option>
        ${options.map(option => `<option${option === saved[index] ? ' selected' : ''}>${option}</option>`).join('')}
      </select>
    </label>`).join('');

  form.addEventListener('submit', event => {
    event.preventDefault();
    const answers = questions.map((_, index) => form.elements.namedItem(`question-${index}`).value);
    Shield.state.bcp = { industry, answers, revenueRange: revenueRange.value, date: ShieldDemoData.dateFromToday() };
    delete Shield.state.legacyRevenueRange;
    Shield.save();
    renderResult();
  });

  renderResult();
})();

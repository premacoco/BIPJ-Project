(() => {
  const form = document.getElementById('bcp-form');
  const industry = Shield.state.profile.industry;
  const workspace = Shield.smeWorkspace;
  const assessmentPath = ShieldShell.accountPath('/api/auth/risk-assessment');
  const feedback = document.getElementById('assessment-feedback');
  const industryQuestions = {
    'Retail & wholesale': ['Can you fulfil orders if your main warehouse or supplier is unavailable?', 'Identify an alternative supplier or fulfilment location.'],
    'Technology services': ['Have you tested restoring customer-critical services from backups?', 'Test a service restore and record the recovery time.'],
    Manufacturing: ['Do you have a recovery plan if critical production equipment fails?', 'List critical machines, repair contacts and backup production options.'],
    'Other services': ['Can your team continue serving customers if the main office is unavailable?', 'Document a temporary workplace or remote service process.']
  };
  const ssicQuestions = {
    '47109': industryQuestions['Retail & wholesale'],
    '64202': ['Can you access subsidiary records and reach key contacts if your holding company’s usual systems are unavailable?', 'Keep secure backup copies of subsidiary records and an up-to-date contact list.'],
    '85509': ['Can you continue scheduled training if your usual venue or trainer is unavailable?', 'Arrange a backup trainer, venue or online delivery option and prepare a way to notify learners.']
  };
  const commonQuestions = [
    ['Do you have a written business continuity plan that staff can access?', 'Write a short continuity plan and share it with staff.'],
    ['Have you assigned roles for responding to a disruption?', 'Name an incident lead and share an emergency contact list.'],
    ['Has your team practised the plan in the past year?', 'Schedule a tabletop exercise and record lessons learned.']
  ];

  function questionsFor(industryName) {
    const ssic = String(industryName ?? '').match(/\b\d{5}$/)?.[0];
    const specificQuestion = ssicQuestions[ssic] ?? (Object.hasOwn(industryQuestions, industryName)
      ? industryQuestions[industryName] : industryQuestions['Other services']);
    return [...commonQuestions, specificQuestion];
  }

  const questions = questionsFor(industry);
  const options = ['Yes', 'Partly', 'No', 'Unsure'];
  const revenueRange = form.elements.namedItem('revenueRange');
  const result = document.getElementById('bcp-result');
  const reviewNote = document.getElementById('assessment-review-note');
  document.getElementById('assessment-industry').textContent = industry;

  function renderResult(bcp, history = []) {
    result.hidden = !bcp || bcp.industry !== industry;
    if (result.hidden) {
      result.replaceChildren();
      return;
    }

    const resultQuestions = questionsFor(bcp.industry);
    const actions = resultQuestions.filter((question, index) => bcp.answers[index] !== 'Yes');
    result.innerHTML = `
      <h2>Preparedness summary</h2>
      <p>Completed ${Shield.date(bcp.date)}</p>
      ${bcp.revenueRange && bcp.revenueRange !== 'Prefer not to say'
        ? `<p>Annual revenue range · ${Shield.escape(bcp.revenueRange)}</p>` : ''}
      <p class="preparedness-score">${resultQuestions.length - actions.length} of ${resultQuestions.length} practices in place</p>
      ${actions.length
        ? `<h3>Suggested actions</h3><ul class="plain-list">${actions.map(([, action]) => `<li>${action}</li>`).join('')}</ul>`
        : '<p>Schedule periodic exercises and update the plan after major business changes.</p>'}
      <a href="../reviews-alerts/index.html">Record what you did</a>
      ${history.length ? `<details>
        <summary>Previous assessments</summary>
        <ul class="plain-list">${history.map(record => `<li>
          <strong>${Shield.date(record.date)}</strong>
          <p>${Shield.escape(record.industry)} · ${record.answers.filter(answer => answer === 'Yes').length} of ${record.answers.length} practices in place</p>
        </li>`).join('')}</ul>
      </details>` : ''}`;
  }

  function renderForm(bcp) {
    const saved = bcp?.industry === industry ? bcp.answers : [];
    revenueRange.value = bcp?.revenueRange ?? (workspace ? '' : Shield.state.legacyRevenueRange ?? Shield.state.profile.revenue ?? '');
    document.getElementById('questions').innerHTML = questions.map(([question], index) => `
      <label class="bcp-question">${question}
        <select name="question-${index}" required><option value="">Select an answer</option>
          ${options.map(option => `<option${option === saved[index] ? ' selected' : ''}>${option}</option>`).join('')}
        </select>
      </label>`).join('');
  }

  function renderWorkspace({ summary, records }) {
    renderResult(records[0], records.slice(1));
    reviewNote.hidden = !summary;
    if (summary) {
      reviewNote.textContent = summary.industryChanged ? 'Review your assessment for the new industry.'
        : summary.isDue ? `Your annual review was due ${Shield.date(summary.reviewDate)}. Update your answers below.`
          : `Your next review is due ${Shield.date(summary.reviewDate)}.`;
    }
    form.hidden = Boolean(summary && !summary.isDue);
    if (!form.hidden) renderForm(records[0]);
  }

  async function requestAssessment(method, data) {
    const response = await fetch(assessmentPath, {
      method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data)
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error ?? 'Could not load the assessment.');
    return result;
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const answers = questions.map((_, index) => form.elements.namedItem(`question-${index}`).value);
    const assessment = { industry, answers, revenueRange: revenueRange.value };
    if (workspace) {
      const submit = form.querySelector('button');
      submit.disabled = true;
      feedback.textContent = '';
      try {
        renderWorkspace(await requestAssessment('POST', assessment));
        feedback.textContent = 'Assessment saved.';
      } catch (error) {
        feedback.textContent = error.message;
      } finally {
        submit.disabled = false;
      }
      return;
    }
    Shield.state.bcp = { ...assessment, date: ShieldDemoData.dateFromToday() };
    delete Shield.state.legacyRevenueRange;
    feedback.textContent = Shield.save() ? 'Assessment saved.' : 'The browser could not save your assessment.';
    renderResult(Shield.state.bcp);
  });

  if (workspace) {
    requestAssessment('GET').then(renderWorkspace).catch(error => { feedback.textContent = error.message; });
  } else {
    if (industry) {
      renderForm(Shield.state.bcp);
      form.hidden = false;
      renderResult(Shield.state.bcp);
    } else {
      feedback.textContent = 'Confirm your business profile to start the questionnaire.';
    }
  }
})();

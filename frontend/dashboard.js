(() => {
  const { escape, date, root, renewals } = Shield;

  function render() {
    const { xray, bcp, gaps, policies, claims, reminder, changes } = Shield.state;
    const xrayPath = root + 'features/risk-xray/index.html';
    const assessmentPath = root + 'features/risk-assessment/index.html';
    const policiesPath = root + 'features/insurance-management/policies.html';
    const due = renewals();
    const openGaps = gaps.filter(gap => gap.status !== 'Verified addressed');
    const uncoveredTotal = Shield.totalUncovered(gaps);
    const openClaims = claims.filter(claim => claim.status !== 'Resolved');
    const today = ShieldDemoData.dateFromToday();
    const metrics = [
      ['Active policy records', policies.filter(policy => policy.renewal >= today).length, policiesPath],
      ['Open potential gaps', xray ? openGaps.length : 'Pending', xray ? policiesPath : xrayPath, xray ? `${Shield.money(uncoveredTotal)} est. not covered` : ''],
      ['Renewals to review', due.length, root + 'features/reviews-alerts/index.html'],
      ['Draft or open claims', openClaims.length, root + 'features/insurance-management/claims.html']
    ];
    document.getElementById('metrics').innerHTML = metrics.map(([label, value, href, detail = '']) =>
      `<dl class="panel metric"><dt>${label}</dt><dd>${value}</dd>${detail ? `<dd class="metric-detail">${detail}</dd>` : ''}<dd><a href="${href}">View details<span class="sr-only"> for ${label.toLowerCase()}</span></a></dd></dl>`
    ).join('');

    const reassessmentDue = changes.some(change => change.major && !xray?.reviewedChanges?.includes(change.id));
    let next = ['Review a potential coverage gap', policiesPath];
    if (reassessmentDue) next = ['Reassess coverage after a business change', xrayPath];
    else if (!bcp || bcp.industry !== Shield.state.profile.industry) next = ['Complete the risk and business continuity assessment', assessmentPath];
    else if (!xray) next = ['Run the sample Risk X-Ray assessment', xrayPath];
    else if (!openGaps.length) next = ['Review your existing policy records', policiesPath];
    document.getElementById('next-step').innerHTML = `<a href="${next[1]}">${next[0]}</a>`;

    const alerts = [`Coverage check-in · ${date(reminder.date)}`,
      ...due.slice(0, 3).map(policy => `${escape(policy.name)} renewal · ${date(policy.renewal)}`)];
    document.getElementById('dashboard-alerts').innerHTML =
      `<ul class="plain-list">${alerts.map(alert => `<li>${alert}</li>`).join('')}</ul>`;

    document.getElementById('coverage').innerHTML = `<div class="stack">
      <ul class="plain-list">${ShieldDemoData.categories.map(category => {
        const count = policies.filter(policy => policy.category === category).length;
        return `<li class="section-row"><strong>${category}</strong><span class="badge neutral">${count} ${count === 1 ? 'policy record' : 'policy records'}</span></li>`;
      }).join('')}</ul>
      ${xray || gaps.length
        ? Shield.renderGapChart(gaps, { heading: 'Total coverage gap' })
        : '<p class="empty-state">Run a sample Risk X-Ray to see the total coverage gap and breakdown by area.</p>'}
    </div>`;
    document.querySelector('[data-organisation]').textContent = Shield.state.profile.name;
  }

  document.getElementById('reset-demo').addEventListener('click', () => {
    if (!window.confirm('Replace your demo changes with the original sample records?')) return;
    Shield.reset();
    render();
    Shield.notify('reset-feedback', 'Sample records restored.');
  });

  render();
})();

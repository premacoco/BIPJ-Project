(() => {
  const scenarios = {
    retailer: {
      label: 'Retailer with digital sales and stock',
      records: ['Retail financial statement (sample)', 'Retail property and cargo policy schedules (sample)'],
      findings: [
        ['cyber-recovery', 'Cyber', 'Cyber recovery costs', 'High', 'The sample financial statement shows online revenue. The sample policy schedules do not list incident response or data restoration cover.'],
        ['cargo-delay', 'Supply chain', 'Losses from shipping delays', 'Medium', 'The sample cargo schedule describes insured goods in transit. Check whether it excludes losses from late delivery.']
      ]
    },
    manufacturer: {
      label: 'Manufacturer with critical equipment',
      records: ['Manufacturing financial statement (sample)', 'Manufacturing property policy schedule (sample)'],
      findings: [
        ['equipment-breakdown', 'Assets', 'Critical equipment breakdown', 'High', 'The sample asset register lists equipment essential to production. The sample property schedule does not show standalone machinery breakdown cover.'],
        ['supplier-interruption', 'Supply chain', 'Losses from supplier shutdown', 'Medium', 'The sample financial records show reliance on one supplier. Check whether the listed interruption cover extends to supplier premises.']
      ]
    },
    services: {
      label: 'Service provider with outsourced IT',
      records: ['Services financial statement (sample)', 'Services liability policy schedule (sample)'],
      findings: [
        ['vendor-outage', 'Cyber', 'Downtime from outsourced IT outages', 'High', 'The sample records show reliance on an external IT provider. The sample liability schedule does not show interruption cover for third-party systems.']
      ]
    }
  };
  const form = document.getElementById('xray-form');
  const scenarioInput = form.elements.namedItem('scenario');
  const results = document.getElementById('xray-results');

  function renderRecords() {
    document.getElementById('record-list').innerHTML = `
      <h3>Records used in this scenario</h3><ul>${scenarios[scenarioInput.value].records.map(record => `<li>${record}</li>`).join('')}</ul>`;
  }

  function renderResults() {
    const { xray, gaps } = Shield.state;
    if (!xray) {
      results.innerHTML = '<h2>Potential coverage gaps</h2><p class="empty-state">Run a sample assessment to see findings.</p>';
      return;
    }

    const scenario = scenarios[xray.scenario];
    const scenarioGaps = scenario.findings.map(([id, category, title, severity, evidence]) =>
      gaps.find(gap => gap.id === id) ?? {
        id, category, title, severity, evidence, status: 'Open', policyId: '',
        uncoveredAmount: ShieldDemoData.gapEstimates[id] ?? 0
      }
    );

    const policiesGraphPath = '../policies-gaps/policies.html';

    results.innerHTML = `<h2>Potential coverage gaps</h2>
      <p>${scenario.label} · ${Shield.date(xray.date)}</p>
      ${Shield.renderGapChart(scenarioGaps, { heading: 'Total coverage gap', graphHref: policiesGraphPath })}
      <div class="stack">${scenarioGaps.map(gap => {
        const uncoveredAmount = Shield.gapExposure(gap).uncovered;
        const areaGraphUrl = `${policiesGraphPath}?area=${encodeURIComponent(gap.category)}#gap-summary`;
        return `
        <article class="finding">
          <div class="section-row"><h3>${Shield.escape(gap.title)}</h3><span class="badge warning">${Shield.escape(gap.severity)} priority</span></div>
          <p class="gap-exposure">Estimated amount not covered: <a class="gap-amount-link" href="${areaGraphUrl}" aria-label="${Shield.money(uncoveredAmount)} not covered for ${Shield.escape(gap.title)} — view in policy gaps chart"><strong>${Shield.money(uncoveredAmount)}</strong></a> (illustrative)</p>
          <p><strong>${Shield.escape(gap.category)}</strong> · ${Shield.escape(gap.evidence)}</p>
        </article>`;
      }).join('')}</div>
      <a href="${policiesGraphPath}#gap-summary">View gap breakdown chart in My policies &amp; gaps</a>`;
  }

  if (Shield.state.xray) scenarioInput.value = Shield.state.xray.scenario;
  scenarioInput.addEventListener('change', renderRecords);

  form.addEventListener('submit', event => {
    event.preventDefault();
    const scenario = scenarios[scenarioInput.value];
    const date = ShieldDemoData.dateFromToday();
    Shield.state.xray = {
      scenario: scenarioInput.value,
      date,
      reviewedChanges: Shield.state.changes.filter(change => change.major).map(change => change.id)
    };

    const cancelledGaps = Shield.state.gaps.filter(gap => gap.source === 'Cancelled policy');
    const nextGaps = [];
    for (const [id, category, title, severity, evidence] of scenario.findings) {
      const uncoveredAmount = ShieldDemoData.gapEstimates[id] ?? 0;
      const existing = Shield.state.gaps.find(gap => gap.id === id);
      if (existing) {
        if (existing.uncoveredAmount === undefined) existing.uncoveredAmount = uncoveredAmount;
        nextGaps.push(existing);
        continue;
      }
      nextGaps.push({
        id, category, title, severity, evidence, uncoveredAmount, source: scenario.label, status: 'Open',
        policyId: '', history: [{ date, message: 'Flagged by sample Risk X-Ray' }]
      });
    }
    Shield.state.gaps = [...nextGaps, ...cancelledGaps];

    Shield.save();
    renderResults();
  });

  renderRecords();
  renderResults();
})();

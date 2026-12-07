window.Shield = (() => {
  const smeWorkspace = window.ShieldSmeWorkspace ?? null;
  const key = smeWorkspace ? `sme-shield-workspace-${smeWorkspace.id}` : 'sme-shield-demo-v1';
  const emptyProfile = { name: '', uen: '', industry: '', website: '' };
  const root = document.body.dataset.root ?? './';
  const page = document.body.dataset.page;
  let state = initialState();
  let storageAvailable = true;
  let updateTicketNotifications;

  function initialState() {
    const records = ShieldDemoData.create();
    if (smeWorkspace?.sample) {
      records.claims = [structuredClone(smeWorkspace.sample.claim)];
      records.nextClaimNumber = smeWorkspace.sample.claim.number + 1;
    }
    return records;
  }

  function refresh() {
    try {
      const saved = localStorage.getItem(key);
      state = { ...initialState(), ...JSON.parse(saved) };
      if (saved) ShieldDemoData.updateSavedLabels(state);
    } catch {
      storageAvailable = false;
    }
    if (smeWorkspace) state.profile = smeWorkspace.businessProfile ?? { ...emptyProfile };
    if (!Array.isArray(state.bundle)) state.bundle = [];
  }
  refresh();
  const browserReset = document.getElementById('reset-demo');
  if (smeWorkspace?.sample && browserReset) browserReset.hidden = true;

  function save() {
    try {
      const records = smeWorkspace ? { ...state, profile: undefined } : state;
      localStorage.setItem(key, JSON.stringify(records));
    } catch {
      storageAvailable = false;
      document.querySelectorAll('[data-storage-notice]').forEach(notice => {
        notice.hidden = false;
      });
      return false;
    }
    if (!storageAvailable) {
      storageAvailable = true;
      document.querySelectorAll('[data-storage-notice]').forEach(notice => {
        notice.hidden = true;
      });
    }
    updateTicketNotifications?.(state.claims);
    return true;
  }

  function reset() {
    state = ShieldDemoData.create();
    if (smeWorkspace) state.profile = smeWorkspace.businessProfile ?? { ...emptyProfile };
    save();
  }

  function escape(value) {
    const replacements = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    return String(value ?? '').replace(/[&<>"']/g, char => replacements[char]);
  }

  function money(value) {
    return new Intl.NumberFormat('en-SG', {
      style: 'currency', currency: 'SGD', maximumFractionDigits: 0
    }).format(value);
  }

  function date(value) {
    return value ? new Intl.DateTimeFormat('en-SG', {
      day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC'
    }).format(new Date(`${value}T00:00:00Z`)) : '—';
  }

  function uid() {
    return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }

  function notify(id, message) {
    document.getElementById(id).textContent = message;
  }

  function formValues(form) {
    const values = Object.fromEntries(new FormData(form));
    return Object.fromEntries(Object.entries(values).map(([key, value]) => [
      key, typeof value === 'string' ? value.trim() : value
    ]));
  }

  function renewals() {
    const dueBy = ShieldDemoData.dateFromToday(45);
    return state.policies.filter(policy => policy.renewal <= dueBy)
      .sort((first, second) => first.renewal.localeCompare(second.renewal));
  }

  function gapExposure(gap) {
    const estimated = Number(gap?.uncoveredAmount ?? ShieldDemoData.gapEstimates?.[gap?.id] ?? 0);
    const policy = gap?.status === 'Verified addressed'
      ? state.policies.find(record => record.id === gap.policyId) ?? null
      : null;
    const uncovered = policy ? Math.max(0, estimated - Number(policy.limit || 0)) : estimated;
    return { estimated, uncovered, policy };
  }

  function totalUncovered(gaps = state.gaps) {
    return gaps.reduce((sum, gap) => sum + gapExposure(gap).uncovered, 0);
  }

  const areaColors = {
    Cyber: '#0c6257',
    'Supply chain': '#b85412',
    Assets: '#1f5a7a'
  };

  function gapBreakdown(gaps = state.gaps) {
    const totals = new Map(ShieldDemoData.categories.map(category => [category, { category, uncovered: 0, count: 0 }]));
    for (const gap of gaps) {
      const { uncovered } = gapExposure(gap);
      const entry = totals.get(gap.category) ?? { category: gap.category, uncovered: 0, count: 0 };
      entry.uncovered += uncovered;
      if (uncovered > 0) entry.count += 1;
      totals.set(gap.category, entry);
    }
    const areas = [...totals.values()];
    const total = areas.reduce((sum, area) => sum + area.uncovered, 0);
    return { total, areas };
  }

  function renderGapChart(gaps = state.gaps, { heading = 'Total coverage gap', graphHref = '', highlightArea = '' } = {}) {
    const { total, areas } = gapBreakdown(gaps);
    const uncoveredCount = areas.reduce((sum, area) => sum + area.count, 0);
    const maxArea = Math.max(...areas.map(area => area.uncovered), 0);
    const totalDisplay = graphHref
      ? `<a class="gap-chart-link" href="${escape(graphHref)}#gap-summary">${money(total)}</a>`
      : money(total);

    return `
      <figure class="gap-chart" role="group" aria-label="${escape(heading)} and breakdown by area">
        <div class="gap-chart-header">
          <div>
            <p class="gap-chart-label">${escape(heading)}</p>
            <p class="gap-chart-total">${totalDisplay}</p>
          </div>
          <p class="gap-chart-meta">${total > 0
            ? `Across ${uncoveredCount} uncovered ${uncoveredCount === 1 ? 'gap' : 'gaps'} (illustrative)`
            : 'All flagged gaps are covered by linked policies'}</p>
        </div>
        <div class="gap-stack-bar" aria-hidden="true">
          ${total > 0
            ? areas.filter(area => area.uncovered > 0).map(area => {
                const share = (area.uncovered / total) * 100;
                const color = areaColors[area.category] ?? '#536675';
                return `<span class="gap-stack-segment" style="width:${share.toFixed(2)}%;background:${color}" title="${escape(area.category)}: ${money(area.uncovered)} (${Math.round(share)}%)"></span>`;
              }).join('')
            : '<span class="gap-stack-empty"></span>'}
        </div>
        <ul class="gap-chart-rows">
          ${areas.map(area => {
            const share = total > 0 ? Math.round((area.uncovered / total) * 100) : 0;
            const barWidth = maxArea > 0 ? (area.uncovered / maxArea) * 100 : 0;
            const color = areaColors[area.category] ?? '#536675';
            const isHighlighted = highlightArea && area.category === highlightArea;
            const amountDisplay = graphHref
              ? `<a class="gap-chart-link" href="${escape(graphHref)}?area=${encodeURIComponent(area.category)}#gap-summary"><strong>${money(area.uncovered)}</strong></a>`
              : `<strong>${money(area.uncovered)}</strong>`;
            return `<li class="gap-chart-row${isHighlighted ? ' highlighted' : ''}" data-gap-area="${escape(area.category)}">
              <div class="gap-chart-area">
                <span class="gap-swatch" style="background:${color}" aria-hidden="true"></span>
                <span><strong>${escape(area.category)}</strong> <span class="gap-chart-count">(${area.count} ${area.count === 1 ? 'gap' : 'gaps'})</span></span>
              </div>
              <div class="gap-bar-track" aria-hidden="true">
                <div class="gap-bar-fill" style="width:${barWidth.toFixed(2)}%;background:${color}"></div>
              </div>
              <div class="gap-chart-value">${amountDisplay} <span>(${share}%)</span></div>
            </li>`;
          }).join('')}
        </ul>
      </figure>`;
  }

  function summarizeBundle(selected) {
    const areaMap = new Map();
    let totalPremium = 0;
    let totalCoverage = 0;
    const clauses = [];
    const exclusions = [];

    for (const option of selected) {
      totalPremium += Number(option.premium || 0);
      for (const [risk, cover, limit, insurer] of option.covers) {
        const amount = Number(limit || 0);
        totalCoverage += amount;
        const group = areaMap.get(risk) ?? { category: risk, totalLimit: 0, items: [] };
        group.totalLimit += amount;
        group.items.push({ cover, limit: amount, insurer: insurer ?? option.providers, policyName: option.name });
        areaMap.set(risk, group);
      }
      for (const text of option.clauses ?? []) {
        clauses.push({ policyName: option.name, text });
      }
      if (option.exclusions) {
        exclusions.push({ policyName: option.name, text: option.exclusions });
      }
    }

    const orderedAreas = [];
    for (const category of ShieldDemoData.categories) {
      if (areaMap.has(category)) orderedAreas.push(areaMap.get(category));
    }
    for (const [category, group] of areaMap) {
      if (!ShieldDemoData.categories.includes(category)) orderedAreas.push(group);
    }

    return { totalPremium, totalCoverage, coverageByArea: orderedAreas, clauses, exclusions };
  }

  function renderBundleSummary(selected) {
    const summary = summarizeBundle(selected);
    const coverCount = summary.coverageByArea.reduce((sum, area) => sum + area.items.length, 0);

    return `
      <div class="bundle-totals">
        <div class="bundle-stat">
          <span class="bundle-stat-label">Total combined coverage</span>
          <strong class="bundle-stat-value">${money(summary.totalCoverage)}</strong>
          <span class="bundle-stat-meta">Across ${coverCount} ${coverCount === 1 ? 'cover item' : 'cover items'} in ${summary.coverageByArea.length} ${summary.coverageByArea.length === 1 ? 'area' : 'areas'}</span>
        </div>
        <div class="bundle-stat">
          <span class="bundle-stat-label">Total annual premium</span>
          <strong class="bundle-stat-value">${money(summary.totalPremium)} / year</strong>
          <span class="bundle-stat-meta">Across ${selected.length} selected ${selected.length === 1 ? 'policy' : 'policies'} (illustrative)</span>
        </div>
      </div>
      <div class="bundle-section">
        <h3>Combined coverage by risk area</h3>
        <ul class="plain-list">
          ${summary.coverageByArea.map(area => `
            <li>
              <div class="section-row">
                <strong>${escape(area.category)}</strong>
                <strong>${money(area.totalLimit)}</strong>
              </div>
              <ul class="bundle-sublist">
                ${area.items.map(item => `<li>${escape(item.cover)} · ${money(item.limit)} (${escape(item.policyName)}${item.insurer ? ` · ${escape(item.insurer)}` : ''})</li>`).join('')}
              </ul>
            </li>`).join('')}
        </ul>
      </div>
      <div class="bundle-section">
        <h3>Compiled policy clauses &amp; exclusions</h3>
        ${summary.clauses.length ? `
          <p class="bundle-subheading"><strong>Policy clauses (${summary.clauses.length})</strong></p>
          <ul class="plain-list clause-list">
            ${summary.clauses.map(clause => `
              <li><span class="badge neutral">${escape(clause.policyName)}</span> ${escape(clause.text)}</li>`).join('')}
          </ul>` : ''}
        ${summary.exclusions.length ? `
          <p class="bundle-subheading"><strong>Exclusions (${summary.exclusions.length})</strong></p>
          <ul class="plain-list clause-list">
            ${summary.exclusions.map(item => `
              <li><span class="badge warning">${escape(item.policyName)}</span> ${escape(item.text)}</li>`).join('')}
          </ul>` : ''}
      </div>`;
  }

  function isOptionPurchased(option, policies = state.policies) {
    if (!option) return false;
    return policies.some(policy =>
      policy.optionId === option.id ||
      policy.name === option.name ||
      option.covers.some(([, cover]) => policy.name === `${option.name} — ${cover}`)
    );
  }

  updateTicketNotifications = ShieldShell.render(root, page, state.profile.name || 'SME workspace', {
    claims: state.claims, storageKey: key, date, escape
  });
  if (!storageAvailable) {
    document.querySelectorAll('[data-storage-notice]').forEach(notice => {
      notice.hidden = false;
    });
  }

  return {
    storageKey: key, refresh, smeWorkspace,
    get state() { return state; },
    root, save, reset, escape, money, date, uid, notify, formValues, renewals,
    gapExposure, totalUncovered, gapBreakdown, renderGapChart,
    summarizeBundle, renderBundleSummary, isOptionPurchased
  };
})();

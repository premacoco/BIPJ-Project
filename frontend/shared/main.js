window.Shield = (() => {
  const key = 'sme-shield-demo-v1';
  const root = document.body.dataset.root ?? './';
  const page = document.body.dataset.page;
  let state = ShieldDemoData.create();
  let storageAvailable = true;
  let updateTicketNotifications;

  function refresh() {
    try {
      const saved = localStorage.getItem(key);
      state = { ...ShieldDemoData.create(), ...JSON.parse(saved) };
      if (saved) ShieldDemoData.updateSavedLabels(state);
    } catch {
      storageAvailable = false;
    }
    if (!Array.isArray(state.bundle)) state.bundle = [];
  }
  refresh();

  function save() {
    try {
      localStorage.setItem(key, JSON.stringify(state));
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

  function renderGapChart(gaps = state.gaps, { heading = 'Total coverage gap' } = {}) {
    const { total, areas } = gapBreakdown(gaps);
    const uncoveredCount = areas.reduce((sum, area) => sum + area.count, 0);
    const maxArea = Math.max(...areas.map(area => area.uncovered), 0);

    return `
      <figure class="gap-chart" role="group" aria-label="${escape(heading)} and breakdown by area">
        <div class="gap-chart-header">
          <div>
            <p class="gap-chart-label">${escape(heading)}</p>
            <p class="gap-chart-total">${money(total)}</p>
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
            return `<li class="gap-chart-row">
              <div class="gap-chart-area">
                <span class="gap-swatch" style="background:${color}" aria-hidden="true"></span>
                <span><strong>${escape(area.category)}</strong> <span class="gap-chart-count">(${area.count} ${area.count === 1 ? 'gap' : 'gaps'})</span></span>
              </div>
              <div class="gap-bar-track" aria-hidden="true">
                <div class="gap-bar-fill" style="width:${barWidth.toFixed(2)}%;background:${color}"></div>
              </div>
              <div class="gap-chart-value"><strong>${money(area.uncovered)}</strong> <span>(${share}%)</span></div>
            </li>`;
          }).join('')}
        </ul>
      </figure>`;
  }

  updateTicketNotifications = ShieldShell.render(root, page, state.profile.name, {
    claims: state.claims, storageKey: key, date, escape
  });
  if (!storageAvailable) {
    document.querySelectorAll('[data-storage-notice]').forEach(notice => {
      notice.hidden = false;
    });
  }

  return {
    storageKey: key, refresh,
    get state() { return state; },
    root, save, reset, escape, money, date, uid, notify, formValues, renewals,
    gapExposure, totalUncovered, gapBreakdown, renderGapChart
  };
})();

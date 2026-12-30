window.Shield = (() => {
  const smeWorkspace = window.ShieldSmeWorkspace ?? null;
  const reviewMonitor = window.ShieldReview;
  const key = smeWorkspace ? `sme-shield-workspace-${smeWorkspace.id}` : 'sme-shield-demo-v1';
  const emptyProfile = { name: '', uen: '', industry: '', address: '', website: '' };
  const root = document.body.dataset.root ?? './';
  const page = document.body.dataset.page;
  let state = initialState();
  let storageAvailable = true;
  let updateTicketNotifications;
  let updateBundleCart;
  let showToast;
  let insuranceOptions = window.ShieldInsuranceOptions ?? ShieldDemoData.insuranceOptions;
  const newBadgeTimers = new WeakMap();

  function initialState() {
    const records = ShieldDemoData.create();
    if (smeWorkspace?.sample) {
      records.claims = structuredClone(smeWorkspace.sample.claims);
      records.nextClaimNumber = 1 + Math.max(0, ...records.claims.map(claim => claim.number));
    }
    return records;
  }

  function mergeIssuedPolicies(policies) {
    smeWorkspace.issuedPolicies = policies;
    const activePolicies = policies.filter(policy => !policy.cancelledOn);
    // Simulated renewals are displayed in the SME workspace. Claim routing uses the issued records above.
    state.policies = window.ShieldRenewal?.applySimulatedTerms(activePolicies, state.reviewMonitor?.renewalHistory) ?? activePolicies;
  }

  async function updateIssuedPolicies(method, body) {
    const response = await fetch(ShieldShell.accountPath('/api/auth/issued-policies'), {
      method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error ?? 'Your issued policies could not be updated.');
    mergeIssuedPolicies(result.policies);
  }

  async function refreshInsuranceOptions() {
    const response = await fetch(ShieldShell.accountPath('/api/auth/insurance-options'));
    if (!response.ok) throw new Error('Could not refresh insurance options.');
    const { options } = await response.json();
    if (JSON.stringify(insuranceOptions) === JSON.stringify(options)) return false;
    insuranceOptions = options;
    updateBundleCart?.();
    return true;
  }

  function newOptionBadge({ publishedAt }) {
    if (!Number.isFinite(publishedAt)) return '';
    const expires = publishedAt + 48 * 60 * 60 * 1000;
    const now = Date.now();
    return publishedAt <= now && now < expires ? `<span class="badge" data-new-option-until="${expires}">New</span>` : '';
  }

  function expireNewOptionBadges(container) {
    clearTimeout(newBadgeTimers.get(container));
    const now = Date.now();
    let nextExpiry = Infinity;
    for (const badge of container.querySelectorAll('[data-new-option-until]')) {
      const expires = Number(badge.dataset.newOptionUntil);
      if (expires <= now) badge.remove();
      else nextExpiry = Math.min(nextExpiry, expires);
    }
    if (Number.isFinite(nextExpiry)) {
      newBadgeTimers.set(container, setTimeout(() => expireNewOptionBadges(container), nextExpiry - now));
    }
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
    if (smeWorkspace) mergeIssuedPolicies(smeWorkspace.issuedPolicies ?? []);
    if (!smeWorkspace && window.ShieldRenewal) state.policies = ShieldRenewal.applySimulatedTerms(state.policies, state.reviewMonitor?.renewalHistory);
    if (!Array.isArray(state.bundle)) state.bundle = [];
    reviewMonitor?.init(state);
    if (reviewMonitor && smeWorkspace?.accountEmail) {
      reviewMonitor.setPreferences(state, state.reviewMonitor.frequency, smeWorkspace.accountEmail);
    }
  }
  refresh();
  const browserReset = document.getElementById('reset-demo');
  if (smeWorkspace && browserReset) {
    browserReset.hidden = true;
    const resetRow = browserReset.closest('.reset-row');
    if (resetRow) resetRow.hidden = true;
  }
  if (smeWorkspace && !smeWorkspace.sample) {
    document.querySelectorAll('.demo-banner:not([data-storage-notice]), .claims-sample-note').forEach(banner => {
      banner.hidden = true;
    });
  }

  function save() {
    updateTicketNotifications?.(state.claims, state.reviewMonitor?.notifications ?? []);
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
    updateBundleCart?.();
    return true;
  }

  function reset() {
    state = ShieldDemoData.create();
    reviewMonitor?.init(state);
    if (smeWorkspace) state.profile = smeWorkspace.businessProfile ?? { ...emptyProfile };
    if (smeWorkspace) mergeIssuedPolicies(smeWorkspace.issuedPolicies ?? []);
    save();
    updateBundleCart?.();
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

  function setFeedback(element, message, tone = '') {
    if (!element) return;
    element.textContent = message;
    if (!message || !tone) delete element.dataset.tone;
    else element.dataset.tone = tone;
    element.setAttribute('role', message && tone === 'error' ? 'alert' : 'status');
  }

  function notify(id, message, tone = '') {
    setFeedback(document.getElementById(id), message, tone);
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

  function matchingOptionForPolicy(policy) {
    if (!policy) return null;
    return insuranceOptions.find(option =>
      policy.optionId === option.id ||
      policy.name === option.name ||
      option.covers.some(([, cover]) => policy.name === `${option.name} — ${cover}`)
    ) ?? null;
  }

  function isPurchasedPolicy(policy) {
    return Boolean(policy?.optionId || policy?.source === 'Sample bundle checkout' || matchingOptionForPolicy(policy));
  }

  function allocateGapCoverage(gaps = state.gaps, policies = state.policies) {
    const verifiedIds = new Set(
      gaps.filter(gap => gap?.status === 'Verified addressed' && gap.policyId).map(gap => gap.policyId)
    );
    const pool = policies
      .filter(policy => isPurchasedPolicy(policy) || verifiedIds.has(policy.id))
      .map(policy => ({
        policy,
        option: matchingOptionForPolicy(policy),
        purchased: isPurchasedPolicy(policy),
        remaining: Math.max(0, Number(policy.limit || 0))
      }));

    const entries = gaps.map(gap => ({
      gap,
      estimated: Math.max(0, Number(gap?.uncoveredAmount ?? ShieldDemoData.gapEstimates?.[gap?.id] ?? 0)),
      covered: 0,
      applied: []
    }));

    function apply(entry, item) {
      const need = entry.estimated - entry.covered;
      if (need <= 0 || item.remaining <= 0) return;
      const amount = Math.min(need, item.remaining);
      entry.covered += amount;
      item.remaining -= amount;
      const existing = entry.applied.find(record => record.policy.id === item.policy.id);
      if (existing) existing.amount += amount;
      else entry.applied.push({ policy: item.policy, amount });
    }

    for (const entry of entries) {
      if (entry.gap?.status !== 'Verified addressed' || !entry.gap.policyId) continue;
      const linked = pool.find(item => item.policy.id === entry.gap.policyId && item.policy.category === entry.gap.category);
      if (linked) apply(entry, linked);
    }

    const prioritisedEntries = [...entries].sort((first, second) =>
      Number(second.gap?.severity === 'High') - Number(first.gap?.severity === 'High')
    );

    for (const entry of prioritisedEntries) {
      for (const item of pool) {
        if (!item.purchased || item.policy.category !== entry.gap?.category) continue;
        if (item.option?.targetGaps?.includes(entry.gap?.id)) apply(entry, item);
      }
    }

    for (const entry of prioritisedEntries) {
      for (const item of pool) {
        if (!item.purchased || item.policy.category !== entry.gap?.category) continue;
        apply(entry, item);
      }
    }

    return new Map(entries.map(entry => {
      const uncovered = Math.max(0, entry.estimated - entry.covered);
      const appliedPolicies = entry.applied.map(record => record.policy);
      return [entry.gap, {
        estimated: entry.estimated,
        covered: entry.covered,
        uncovered,
        applied: entry.applied,
        policies: appliedPolicies,
        policy: appliedPolicies[0] ?? null
      }];
    }));
  }

  function gapExposure(gap, gaps = state.gaps, policies = state.policies) {
    if (!gap) return { estimated: 0, covered: 0, uncovered: 0, applied: [], policies: [], policy: null };
    const list = gaps.includes(gap) ? gaps : [...gaps.filter(item => item?.id !== gap.id), gap];
    return allocateGapCoverage(list, policies).get(gap);
  }

  function totalUncovered(gaps = state.gaps) {
    const allocations = allocateGapCoverage(gaps, state.policies);
    return gaps.reduce((sum, gap) => sum + (allocations.get(gap)?.uncovered ?? 0), 0);
  }

  const areaColors = {
    Cyber: '#0c6257',
    'Supply chain': '#b85412',
    Assets: '#1f5a7a',
    Liability: '#6a4c93'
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

  const shellHooks = ShieldShell.render(root, page, state.profile.name || 'SME workspace', {
    claims: state.claims,
    reviews: state.reviewMonitor?.notifications ?? [],
    storageKey: key,
    date,
    escape,
    money,
    getCart() {
      const validIds = new Set(insuranceOptions.filter(option => !isOptionPurchased(option)).map(option => option.id));
      const selected = [...new Set(state.bundle)]
        .filter(id => validIds.has(id))
        .map(id => insuranceOptions.find(option => option.id === id))
        .filter(Boolean);
      selected.push(...(window.ShieldRenewal?.cartItems(state) ?? []));
      return { selected, summary: summarizeBundle(selected) };
    },
    removeCartItem(id) {
      const removedOption = insuranceOptions.find(item => item.id === id);
      const removedRenewal = (state.renewalCart ?? []).find(item => item.id === id);
      if (state.bundle.includes(id)) {
        state.bundle = state.bundle.filter(itemId => itemId !== id);
        state.autoBundleApplied = false;
      }
      state.renewalCart = (state.renewalCart ?? []).filter(item => item.id !== id);
      save();
      const removedName = removedOption?.name || removedRenewal?.offer?.policyName || 'Policy';
      const remaining = [...new Set(state.bundle)].filter(itemId => {
        const opt = insuranceOptions.find(item => item.id === itemId);
        return opt && !isOptionPurchased(opt);
      }).length + (window.ShieldRenewal?.cartItems(state).length ?? 0);
      showToast?.({
        title: 'Removed from cart',
        message: remaining
          ? `${removedName} removed · ${remaining} ${remaining === 1 ? 'item' : 'items'} left in cart`
          : `${removedName} removed · Cart is now empty`,
        tone: 'neutral'
      });
      window.dispatchEvent(new CustomEvent('shield:bundle-updated'));
    }
  });
  updateTicketNotifications = shellHooks?.updateTickets;
  updateBundleCart = shellHooks?.updateCart;
  showToast = shellHooks?.showToast;
  if (reviewMonitor) {
    function checkReviewSchedule() {
      if (reviewMonitor.checkDue(state)) {
        save();
        document.dispatchEvent(new CustomEvent('shield-review-updated'));
      }
    }
    checkReviewSchedule();
    save();
    setInterval(checkReviewSchedule, 60000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) checkReviewSchedule(); });
    window.addEventListener('storage', event => {
      if (event.key !== key) return;
      refresh();
      updateTicketNotifications?.(state.claims, state.reviewMonitor.notifications);
      updateBundleCart?.();
    });
  }
  if (!storageAvailable) {
    document.querySelectorAll('[data-storage-notice]').forEach(notice => {
      notice.hidden = false;
    });
  }

  return {
    storageKey: key, refresh, smeWorkspace,
    get state() { return state; },
    get insuranceOptions() { return insuranceOptions; },
    refreshInsuranceOptions, newOptionBadge, expireNewOptionBadges,
    root, save, reset, escape, money, date, uid, notify, setFeedback, formValues, renewals, updateIssuedPolicies,
    toast: options => showToast?.(options),
    gapExposure, totalUncovered, gapBreakdown, renderGapChart,
    summarizeBundle, renderBundleSummary, isOptionPurchased, isPurchasedPolicy
  };
})();

/* Continuous monitoring only. Does not write to Risk X-Ray findings or assessments. */
window.ShieldReview = (() => {
  const fields = {
    employees: { label: 'Employee headcount', numeric: true, implication: 'Review employee declarations and employer liability cover.' },
    revenue: { label: 'Annual revenue', numeric: true, money: true, implication: 'Review turnover declarations and business interruption assumptions. Revenue is not a property exposure.' },
    equipment: { label: 'Equipment and business assets', numeric: true, money: true, implication: 'Compare replacement value with applicable property or equipment limits.' },
    inventory: { label: 'Inventory', numeric: true, money: true, implication: 'Compare stock value with applicable property or stock limits.' },
    locations: { label: 'Business locations / expansion', implication: 'Check that every premises is declared on the property and liability schedules.' },
    activities: { label: 'Products, services and activities', implication: 'Review declared activities, product liability and exclusions.' },
    operations: { label: 'Operational changes', implication: 'Review operating hours, suppliers, safety controls and relevant policy conditions.' }
  };
  const baseline = { employees: 12, revenue: 1200000, equipment: 80000, inventory: 40000,
    locations: '1 retail premises in Singapore', activities: 'Retail and wholesale of household goods', operations: 'Daytime retail, local suppliers and online orders' };
  const today = () => ShieldDemoData.dateFromToday();
  const stamp = () => new Date().toISOString();
  const uid = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const money = value => new Intl.NumberFormat('en-SG', { style: 'currency', currency: 'SGD', maximumFractionDigits: 0 }).format(value);
  function intervalMonths(cadence, customMonths) {
    if (cadence === 'Monthly') return 1;
    if (cadence === 'Quarterly') return 3;
    const months = Number(customMonths);
    if (cadence !== 'Custom' || !Number.isInteger(months) || months < 1 || months > 120) throw new Error('Enter a custom review period between 1 and 120 whole months.');
    return months;
  }
  function frequencyLabel(frequency, customMonths) {
    return frequency === 'Custom' ? `Every ${customMonths} ${Number(customMonths) === 1 ? 'month' : 'months'}` : frequency;
  }
  function nextDate(date, cadence, customMonths) {
    const [year, month, day] = date.split('-').map(Number);
    const next = new Date(Date.UTC(year, month - 1 + intervalMonths(cadence, customMonths), 1));
    const last = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate();
    next.setUTCDate(Math.min(day, last));
    return next.toISOString().slice(0, 10);
  }
  function init(state) {
    if (state.reviewMonitor) return state.reviewMonitor;
    const cadence = state.reminder?.cadence === 'Monthly' ? 'Monthly' : 'Quarterly';
    state.reviewMonitor = { version: 1, business: { ...baseline }, baselineDate: today(),
      lastBusinessUpdate: null, lastReview: null, frequency: cadence, email: '',
      nextReview: state.reminder?.date || nextDate(today(), cadence), notifications: [], assessment: null };
    return state.reviewMonitor;
  }
  function diff(previous, updated) {
    return Object.entries(fields).filter(([key]) => previous[key] !== updated[key]).map(([key, field]) => {
      const delta = field.numeric ? updated[key] - previous[key] : null;
      const percent = field.numeric && previous[key] !== 0 ? delta / previous[key] * 100 : null;
      return { key, type: field.label, previous: previous[key], updated: updated[key], delta, percent,
        significant: field.numeric ? (percent === null ? delta !== 0 : Math.abs(percent) >= 20) : true,
        implication: field.implication };
    });
  }
  function validate(business) {
    for (const [key, field] of Object.entries(fields)) {
      const value = business[key];
      if (field.numeric ? (!Number.isFinite(value) || value < 0 || value > 1e12 || (key === 'employees' && !Number.isInteger(value)))
        : (typeof value !== 'string' || !value.trim() || value.length > 1000)) throw new Error('Enter a valid value for ' + field.label + '.');
    }
  }
  // Policy records lack structured insured-item schedules. Match explicit property/stock/equipment
  // descriptions, keep shared limits shared, and never add potentially overlapping limits together.
  function policyFields(policy) {
    if (policy.category !== 'Assets') return [];
    const name = policy.name.toLowerCase();
    if (/hire|rental|temporary/.test(name)) return [];
    if (/property|contents/.test(name)) return ['equipment', 'inventory'];
    if (/stock|inventory/.test(name)) return ['inventory'];
    if (/equipment|machinery|plant/.test(name)) return ['equipment'];
    return [];
  }
  function assess(state, business, changes, on = today()) {
    const eligible = state.policies.filter(p => p.renewal >= on && Number.isFinite(Number(p.limit)) && Number(p.limit) >= 0)
      .map(p => ({ policy: p, fields: policyFields(p) })).filter(p => p.fields.length);
    const groups = new Map();
    for (const key of ['equipment', 'inventory']) {
      const candidates = eligible.filter(p => p.fields.includes(key));
      const specific = candidates.filter(p => p.fields.length === 1 && Number(p.policy.limit) >= business[key]);
      const best = (specific.length ? specific : candidates).sort((a, b) => Number(b.policy.limit) - Number(a.policy.limit))[0];
      const id = best?.policy.id || 'missing-' + key;
      if (!groups.has(id)) groups.set(id, { policy: best?.policy ?? null, fields: [] });
      groups.get(id).fields.push(key);
    }
    const checks = [...groups.entries()].map(([id, group]) => {
      const exposure = group.fields.reduce((sum, key) => sum + business[key], 0);
      const limit = Number(group.policy?.limit || 0);
      return { key: id, policyId: group.policy?.id ?? '', policy: group.policy?.name ?? 'No applicable active policy recorded',
        insurer: group.policy?.insurer ?? '', fields: group.fields, exposure, limit, shortfall: Math.max(0, exposure - limit),
        previousExposure: group.fields.reduce((sum, key) => sum + init(state).business[key], 0),
        explanation: `Compared ${group.fields.map(key => fields[key].label.toLowerCase()).join(' + ')} with one applicable limit. Shared limits are not counted twice; overlapping policies are not added together. Confirm insured items, exclusions and valuation with the insurer.`,
        action: group.policy ? 'Review the policy limit and declared assets; consider an endorsement before renewal.' : 'Review insurance options and record applicable asset coverage.' };
    });
    return { date: on, checks, gaps: checks.filter(check => check.shortfall > 0),
      recommendations: changes.filter(change => !['equipment', 'inventory'].includes(change.key)).map(change => ({ title: change.type, explanation: change.implication })) };
  }
  function emailFor(notification) {
    if (notification.type === 'periodic') return { subject: 'Reminder – Your Business Insurance Review Is Due',
      body: `It is time for your ${notification.frequency.toLowerCase()} business insurance review, scheduled for ${notification.due}. Your business may have changed since your last assessment.\n\nPlease open Review & Renewal → Business Change Tracker and choose Report Business Changes or Update Financial Data to ensure your existing coverage remains appropriate.` };
    const c = notification.coverage;
    return { subject: 'Action Required – Potential Insurance Coverage Gap Detected',
      body: `Your ${c.fields.map(key => fields[key].label.toLowerCase()).join(' and ')} exposure changed from ${money(c.previousExposure)} to ${money(c.exposure)}.\n\nAffected policy: ${c.policy}\nExisting coverage limit: ${money(c.limit)}\nUpdated business exposure: ${money(c.exposure)}\nPotential coverage shortfall: ${money(c.shortfall)}\n\nLosses above the applicable limit may need to be funded by your business. ${c.action}\n\nOpen Review & Renewal to review the affected coverage. Figures are illustrative and subject to policy terms.` };
  }
  function addNotification(state, data) {
    const monitor = init(state);
    const notification = { ...data, id: uid(), createdAt: stamp(), read: false, resolvedAt: null };
    notification.email = { ...emailFor(notification), to: monitor.email, status: monitor.email ? 'Simulated delivery' : 'Awaiting notification email', simulatedAt: monitor.email ? stamp() : null };
    monitor.notifications.unshift(notification);
    return notification;
  }
  function checkDue(state, on = today(), simulated = false) {
    const monitor = init(state);
    if (on < monitor.nextReview || monitor.notifications.some(n => n.type === 'periodic' && (!n.resolvedAt || n.due === monitor.nextReview))) return false;
    addNotification(state, { type: 'periodic', title: 'Your business insurance review is due', due: monitor.nextReview, frequency: frequencyLabel(monitor.frequency, monitor.customMonths), simulated });
    return true;
  }
  function setPreferences(state, frequency, email, customMonths = state.reviewMonitor?.customMonths ?? 6) {
    if (!['Monthly', 'Quarterly', 'Custom'].includes(frequency) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) throw new Error('Choose a review frequency and enter a valid notification email.');
    intervalMonths(frequency, customMonths);
    const monitor = init(state);
    const changed = frequency !== monitor.frequency || (frequency === 'Custom' && Number(customMonths) !== monitor.customMonths);
    monitor.frequency = frequency;
    if (frequency === 'Custom') monitor.customMonths = Number(customMonths);
    monitor.email = email;
    if (changed) monitor.nextReview = nextDate(monitor.lastReview || monitor.baselineDate, frequency, monitor.customMonths);
    state.reminder = { cadence: frequency, customMonths: monitor.customMonths, date: monitor.nextReview };
    for (const n of monitor.notifications.filter(n => n.email.status === 'Awaiting notification email')) {
      n.email.to = email; n.email.status = 'Simulated delivery'; n.email.simulatedAt = stamp();
    }
    checkDue(state);
  }
  function confirm(state, business, source, details = '', documentName = '', on = today()) {
    validate(business);
    const monitor = init(state);
    checkDue(state, on); // The time trigger is evaluated independently, before completing this review.
    const changes = diff(monitor.business, business);
    const assessment = assess(state, business, changes, on);
    const reviewId = uid();
    for (const change of changes) state.changes.push({ ...change, id: uid(), reviewId, date: on,
      detectedAt: stamp(), source, details, documentName, major: false, reassessed: true });
    for (const n of monitor.notifications) {
      if (n.type === 'periodic' && !n.resolvedAt) n.resolvedAt = stamp();
    }
    syncGapNotifications(state, assessment);
    monitor.business = { ...business };
    if (changes.length) monitor.lastBusinessUpdate = on;
    monitor.lastReview = on;
    monitor.nextReview = nextDate(on, monitor.frequency, monitor.customMonths);
    monitor.assessment = { ...assessment, source, reviewId, completedAt: stamp() };
    state.reminder = { cadence: monitor.frequency, customMonths: monitor.customMonths, date: monitor.nextReview };
    return assessment;
  }
  function syncGapNotifications(state, assessment) {
    const monitor = init(state);
    const active = new Set(assessment.gaps.map(gap => gap.key));
    for (const n of monitor.notifications) {
      if (n.type === 'gap' && !n.resolvedAt && !active.has(n.coverage.key)) n.resolvedAt = stamp();
    }
    for (const coverage of assessment.gaps) {
      const existing = monitor.notifications.find(n => n.type === 'gap' && !n.resolvedAt && n.coverage.key === coverage.key);
      if (existing) { existing.coverage = coverage; existing.updatedAt = stamp(); }
      else addNotification(state, { type: 'gap', title: 'Potential coverage gap: ' + coverage.policy, coverage });
    }
  }
  return { fields, baseline, init, diff, validate, assess, confirm, checkDue, setPreferences, nextDate, frequencyLabel, policyFields, syncGapNotifications };
})();

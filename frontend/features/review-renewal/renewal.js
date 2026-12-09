/* Local renewal simulation. Updates the selected policy in place; no insurer transaction. */
window.ShieldRenewal = (() => {
  const today = () => ShieldDemoData.dateFromToday();
  const uid = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  function snapshot(state) {
    return JSON.stringify({ policies: state.policies, business: ShieldReview.init(state).business });
  }
  function quote(state, policyId, on = today(), updateTiming) {
    const policy = state.policies.find(p => p.id === policyId);
    if (!policy) throw new Error('This policy is no longer available.');
    if (!Number.isFinite(Number(policy.limit)) || Number(policy.limit) < 0) throw new Error('This policy needs a valid coverage limit before renewal.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(policy.renewal) || !Number.isFinite(Date.parse(policy.renewal))) throw new Error('This policy needs a valid expiry date before renewal.');
    const dueBy = new Date(`${on}T00:00:00Z`);
    dueBy.setUTCDate(dueBy.getUTCDate() + 45);
    if (updateTiming !== undefined && !['renewal', 'now'].includes(updateTiming)) throw new Error('Choose when to update coverage.');
    if (updateTiming && (policy.cancelledOn || policy.renewal <= on || (policy.startsOn && policy.startsOn > on))) throw new Error('Coverage updates require an active policy.');
    if (!updateTiming && policy.renewal > dueBy.toISOString().slice(0, 10)) throw new Error('This policy is not due for renewal within 45 days.');
    const start = policy.renewal < on ? on : policy.renewal;
    const renewal = ShieldReview.nextDate(start, 'Custom', 12);
    const monitor = ShieldReview.init(state);
    const projected = { ...state, policies: state.policies.map(p => p.id === policyId ? { ...p, renewal } : p) };
    const existing = ShieldReview.assess(projected, monitor.business, [], on);
    const scope = ShieldReview.policyFields(policy);
    const exposure = scope.reduce((sum, key) => sum + monitor.business[key], 0);
    const limit = Number(policy.limit);
    const assignedExposure = existing.checks.find(check => check.policyId === policyId)?.exposure ?? 0;
    const recommendedLimit = Math.max(limit, assignedExposure);
    const adjusted = ShieldReview.assess({ ...projected, policies: projected.policies.map(p => p.id === policyId ? { ...p, limit: recommendedLimit } : p) }, monitor.business, [], on);
    const premium = amount => Math.max(300, Math.round(amount * 0.008));
    return { policyId, policyName: policy.name, insurer: policy.insurer, expiry: policy.renewal, start, renewal,
      limit, exposure, scope, recommendedLimit, existing, adjusted, existingPremium: premium(limit),
      adjustedPremium: premium(recommendedLimit), snapshot: snapshot(state), quotedOn: on, updateTiming };
  }
  function confirm(state, offer, choice, acknowledgeGap, on = today()) {
    if (!['existing', 'adjusted'].includes(choice)) throw new Error('Choose a renewal coverage option.');
    if (offer.snapshot !== snapshot(state) || offer.quotedOn !== on) throw new Error('Policy or business information changed. Reopen Review Renewal for an updated summary.');
    const current = quote(state, offer.policyId, on, offer.updateTiming);
    if (current.updateTiming === 'now' && choice !== 'adjusted') throw new Error('Choose the recommended coverage adjustment.');
    if (choice === 'adjusted' && current.recommendedLimit === current.limit) throw new Error('No quantified coverage adjustment is available for this policy.');
    const assessment = choice === 'adjusted' ? current.adjusted : current.existing;
    if (assessment.gaps.length && !acknowledgeGap) throw new Error('Acknowledge the remaining coverage gaps before confirming.');
    const policy = state.policies.find(p => p.id === current.policyId);
    const completedAt = new Date().toISOString();
    const record = { id: uid(), policyId: policy.id, policyName: policy.name, insurer: policy.insurer, completedAt,
      previousExpiry: policy.renewal, start: current.start, renewal: current.renewal, previousLimit: Number(policy.limit),
      limit: choice === 'adjusted' ? current.recommendedLimit : current.limit,
      premium: choice === 'adjusted' ? current.adjustedPremium : current.existingPremium,
      choice, simulated: true, remainingGaps: assessment.gaps.map(gap => ({ ...gap })) };
    if (current.updateTiming) {
      record.updateTiming = current.updateTiming;
      record.status = current.updateTiming === 'now' ? 'requested' : 'scheduled';
      // Checkout cannot approve an endorsement: this prototype has no insurer approval API.
      if (record.status === 'scheduled') record.effectiveDate = current.start;
    } else {
      policy.limit = record.limit;
      policy.renewal = record.renewal;
    }
    const monitor = ShieldReview.init(state);
    (monitor.renewalHistory ??= []).unshift(record);
    // Reuse coverage calculations and alerts without completing a separate business check-in.
    const refreshed = ShieldReview.assess(state, monitor.business, [], on);
    ShieldReview.syncGapNotifications(state, refreshed);
    monitor.assessment = { ...refreshed, recommendations: monitor.assessment?.recommendations ?? [],
      source: 'Simulated policy renewal', completedAt, renewalId: record.id };
    return record;
  }
  function validateCart(state, item) {
    if (!item || item.offer?.snapshot !== snapshot(state) || item.offer.quotedOn !== today()) throw new Error('A renewal offer has changed or expired. Remove it from the cart and review the renewal again.');
    const q = quote(state, item.offer.policyId, today(), item.offer.updateTiming);
    if (q.updateTiming === 'now' && item.choice !== 'adjusted') throw new Error('Choose the recommended coverage adjustment.');
    if (!['existing', 'adjusted'].includes(item.choice) || (item.choice === 'adjusted' && q.recommendedLimit === q.limit)) throw new Error('Review the renewal coverage choice again.');
    if ((item.choice === 'adjusted' ? q.adjusted : q.existing).gaps.length && !item.acknowledgeGap) throw new Error('Review and acknowledge the renewal coverage gaps.');
    return q;
  }
  function addToCart(state, offer, choice, acknowledgeGap) {
    const item = { id: 'renewal:' + offer.policyId, offer, choice, acknowledgeGap };
    validateCart(state, item);
    state.renewalCart = [...(state.renewalCart ?? []).filter(entry => entry.id !== item.id), item];
    return item;
  }
  function cartItems(state) {
    return (state.renewalCart ?? []).map(item => ({ id: item.id, name: (item.offer.updateTiming === 'now' ? 'Endorsement request — ' : 'Renewal — ') + item.offer.policyName,
      providers: item.offer.insurer, premium: item.choice === 'adjusted' ? item.offer.adjustedPremium : item.offer.existingPremium,
      renewalItem: item, covers: [[state.policies.find(p => p.id === item.offer.policyId)?.category ?? 'Assets', 'Renewal coverage', item.choice === 'adjusted' ? item.offer.recommendedLimit : item.offer.limit, item.offer.insurer]] }));
  }
  function completeCart(state, paymentReference) {
    const items = state.renewalCart ?? [];
    items.forEach(item => validateCart(state, item));
    // Validate the whole order first, then stage all renewals before committing any records.
    const staged = JSON.parse(JSON.stringify(state));
    const records = items.map(item => {
      const record = confirm(staged, quote(staged, item.offer.policyId, today(), item.offer.updateTiming), item.choice, item.acknowledgeGap);
      record.paymentReference = paymentReference;
      return record;
    });
    state.policies = staged.policies;
    state.reviewMonitor = staged.reviewMonitor;
    state.renewalCart = [];
    return records;
  }
  function applySimulatedTerms(policies, history = [], on = today()) {
    const byId = new Map(policies.map(policy => [policy.id, policy]));
    for (const renewal of [...history].reverse()) {
      const policy = byId.get(renewal.policyId);
      if (renewal.status === 'requested' || (renewal.status === 'scheduled' && (!renewal.effectiveDate || renewal.effectiveDate > on))) continue;
      if (!renewal.simulated || !policy || policy.cancelledOn || policy.renewal !== renewal.previousExpiry ||
          Number(policy.limit) !== renewal.previousLimit) continue;
      byId.set(policy.id, { ...policy, limit: renewal.limit, renewal: renewal.renewal });
    }
    return [...byId.values()];
  }
  function recommend(state, on = today()) {
    const monitor = ShieldReview.init(state);
    const assessment = ShieldReview.assess(state, monitor.business, [], on);
    const dueBy = new Date(`${on}T00:00:00Z`);
    dueBy.setUTCDate(dueBy.getUTCDate() + 45);
    return { assessment, policies: state.policies.map(policy => {
      const check = assessment.checks.find(c => c.policyId === policy.id);
      const due = policy.renewal <= dueBy.toISOString().slice(0, 10);
      const gap = check?.shortfall > 0;
      return { policy, check, due, gap, recommendedLimit: Math.max(Number(policy.limit), check?.exposure ?? 0),
        action: due ? (gap ? 'Renew with recommended coverage adjustments' : 'Review renewal with existing coverage') : 'Review an adjustment to the current policy' };
    }).filter(item => item.gap || item.due) };
  }
  return { quote, confirm, validateCart, addToCart, cartItems, completeCart, applySimulatedTerms, recommend };
})();

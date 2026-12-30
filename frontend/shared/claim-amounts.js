const ClaimAmounts = (() => {
  const maxItems = 10;
  const maxCents = 99_999_999_999;
  const currency = new Intl.NumberFormat('en-SG', {
    style: 'currency', currency: 'SGD', minimumFractionDigits: 2
  });
  const format = cents => currency.format(cents / 100);
  const validCents = cents => Number.isSafeInteger(cents) && cents >= 0 && cents <= maxCents;
  const total = (items = []) => items.reduce((sum, { amount }) => sum + amount, 0);

  function parse(value) {
    if (typeof value !== 'string' || !/^\d{1,9}(?:\.\d{1,2})?$/.test(value.trim())) return null;
    return Math.round(Number(value) * 100);
  }

  function expensesFrom(items) {
    if (!Array.isArray(items) || !items.length || items.length > maxItems) return null;
    if (!items.every(item => typeof item?.description === 'string' && item.description.trim() &&
        item.description.length <= 140 && validCents(item.amount) && item.amount > 0)) return null;
    return items.map(({ description, amount }) => ({ description: description.trim(), amount }));
  }

  function decisionFor(expenses, decisions, policies, excesses) {
    if (!expenses?.length || !Array.isArray(decisions) || decisions.length !== expenses.length) {
      return { error: 'Review every claimed expense before recording the decision.' };
    }
    if (!Array.isArray(excesses)) return { error: 'Enter an excess for each policy used.' };
    const eligible = new Map(policies.map(policy => [policy.id, policy]));
    const deductions = new Map();
    for (const { policyId, excess } of excesses.map(item => item ?? {})) {
      if (!eligible.has(policyId) || deductions.has(policyId) || !validCents(excess)) {
        return { error: 'Enter one valid excess for each policy used, including 0 if none applies.' };
      }
      deductions.set(policyId, excess);
    }
    const coveredByPolicy = new Map();
    const items = [];
    for (const [index, expense] of expenses.entries()) {
      const { allocations, reason } = decisions[index] ?? {};
      if (!Array.isArray(allocations) || allocations.length > eligible.size || typeof reason !== 'string' || reason.length > 300) {
        return { error: 'Check the policy allocations and reason for each expense.' };
      }
      const used = new Set();
      const assigned = [];
      let covered = 0;
      for (const { policyId, covered: amount } of allocations.map(item => item ?? {})) {
        if (!validCents(amount)) {
          return { error: 'Choose a different linked policy for each allocation on an expense and enter a valid amount.' };
        }
        if (amount === 0 && !policyId) continue;
        const policy = eligible.get(policyId);
        if (!policy || used.has(policyId)) {
          return { error: 'Choose a different linked policy for each allocation on an expense and enter a valid amount.' };
        }
        used.add(policyId);
        covered += amount;
        if (!amount) continue;
        coveredByPolicy.set(policyId, (coveredByPolicy.get(policyId) ?? 0) + amount);
        assigned.push({ policyId, policy: `${policy.number} · ${policy.name}`, covered: amount });
      }
      if (covered > expense.amount) return { error: 'The combined covered amount for an expense cannot exceed the amount claimed.' };
      if (covered < expense.amount && !reason.trim()) return { error: 'Explain any reduction to a claimed expense.' };
      items.push({ ...expense, allocations: assigned, covered, reason: reason.trim() });
    }

    const applied = [];
    for (const [policyId, covered] of coveredByPolicy) {
      const policy = eligible.get(policyId);
      const limit = Math.round(policy.limit * 100);
      const excess = deductions.get(policyId);
      if (!Number.isSafeInteger(limit) || limit < 0) return { error: 'A selected policy has an invalid limit.' };
      if (excess === undefined) return { error: 'Enter an excess for each policy used, including 0 if none applies.' };
      const eligibleAmount = Math.min(covered, limit);
      applied.push({ policyId, policy: `${policy.number} · ${policy.name}`, covered, limit, excess,
        excessDeducted: Math.min(eligibleAmount, excess), approved: Math.max(0, eligibleAmount - excess) });
    }
    const claimed = total(items);
    const covered = items.reduce((sum, item) => sum + item.covered, 0);
    const approved = applied.reduce((sum, policy) => sum + policy.approved, 0);
    const excessDeducted = applied.reduce((sum, policy) => sum + policy.excessDeducted, 0);
    const status = approved === 0 ? 'Declined' : approved === claimed ? 'Approved' : 'Partially approved';
    return { items, claimed, covered, policies: applied, excessDeducted, approved, status };
  }

  function renderDecision({ items, claimed, covered, limit, excess, approved, policy, policies, excessDeducted }) {
    const { escape } = Shield;
    const statusTone = approved === 0 ? 'declined' : approved < claimed ? 'partial' : 'approved';
    return `<dl class="claim-amount-summary">
      <div><dt>Claimed</dt><dd>${format(claimed)}</dd></div>
      <div><dt>Covered before limit and excess</dt><dd>${format(covered)}</dd></div>
      ${policies ? `<div><dt>Excess deducted</dt><dd>${format(excessDeducted)}</dd></div>`
        : `<div><dt>Applicable limit</dt><dd>${format(limit)}</dd></div>
           <div><dt>Policy excess</dt><dd>${format(excess)}</dd></div>`}
      <div class="claim-amount-approved" data-status="${statusTone}"><dt>Approved</dt><dd>${format(approved)}</dd></div>
    </dl>
    ${policies ? policies.length ? `<details class="record-disclosure"><summary>Policy breakdown</summary>
      <ul class="plain-list">${policies.map(policy => `<li><strong>${escape(policy.policy)}</strong>
        <p>${format(policy.covered)} covered · ${format(policy.limit)} limit · ${format(policy.excess)} excess</p>
        <p><strong>${format(policy.approved)} approved</strong></p></li>`).join('')}</ul>
    </details>` : '' : `<p>Policy applied · ${escape(policy)}</p>`}
    <details class="record-disclosure"><summary>Expense breakdown</summary>
      <ul class="plain-list">${items.map(item => {
        const result = item.covered === 0 ? 'Not covered' : item.covered === item.amount ? 'Covered' : 'Partly covered';
        return `<li><strong>${escape(item.description)}</strong>
          <p>${result} · ${format(item.covered)} of ${format(item.amount)}</p>
          ${item.allocations?.map(allocation =>
            `<p>${escape(allocation.policy)} · ${format(allocation.covered)} covered</p>`).join('') ?? ''}
          ${item.reason ? `<p>${escape(item.reason)}</p>` : ''}</li>`;
      }).join('')}</ul>
    </details>`;
  }

  return { maxItems, format, total, parse, expensesFrom, decisionFor, renderDecision };
})();

if (typeof module !== 'undefined') module.exports = ClaimAmounts;

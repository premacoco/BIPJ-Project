window.InsurerDecision = (() => {
  const { escape } = Shield;

  function allocationFields(policies, maxAmount, extra = false) {
    return `<div class="claim-policy-allocation" data-policy-allocation>
      <label>Policy<select name="policyId" required>
        ${policies.length === 1 ? '' : '<option value="">Choose an issued policy</option>'}
        ${policies.map(policy => `<option value="${escape(policy.id)}">${escape(policy.number)} · ${escape(policy.name)}</option>`).join('')}
      </select></label>
      <label>Covered amount (SGD)<input name="covered" type="number" inputmode="decimal" min="0" max="${(maxAmount / 100).toFixed(2)}" step="0.01" required></label>
      ${extra ? '<button type="button" class="secondary" data-remove-allocation>Remove policy allocation</button>' : ''}
    </div>`;
  }

  function decisionForm(ticket) {
    const policies = ticket.issuedPolicies ?? [];
    if (!ticket.expenses?.length) return '<p class="empty-state">Waiting for the SME to enter the claim amount.</p>';
    if (!policies.length) return '<p class="empty-state">An issued policy must be linked before you can record a decision.</p>';
    return `<form id="claim-decision">
      <p>Total claimed · <strong>${ClaimAmounts.format(ClaimAmounts.total(ticket.expenses))}</strong></p>
      <p>Allocate the covered amount for each expense. Enter 0 and give a reason if the expense is excluded.</p>
      <div class="stack">${ticket.expenses.map((item, index) => `
        <fieldset class="claim-review-item" data-review-item="${index}">
          <legend>${escape(item.description)} · ${ClaimAmounts.format(item.amount)}</legend>
          <div class="stack" data-policy-allocations>${allocationFields(policies, item.amount)}</div>
          ${policies.length > 1 ? '<button type="button" class="secondary" data-add-allocation>Add another policy</button>' : ''}
          <label>Reason for reduction
            <input name="itemReason" maxlength="300" placeholder="Required if covered amount is below claimed amount">
            <span class="decision-field-hint" data-reduction-hint>Optional when covering the full claimed amount.</span>
          </label>
        </fieldset>`).join('')}</div>
      <p class="decision-field-hint" data-excess-placeholder>Policy excesses will appear here once you allocate a covered amount above $0.00.</p>
      <fieldset class="claim-review-item stack" data-policy-excesses hidden>
        <legend>Policy excesses</legend>
        <p>Enter the excess stated in each policy, or 0 if none applies.</p>
        ${policies.map(policy => `<label data-policy-excess="${escape(policy.id)}" hidden>
          ${escape(policy.number)} · ${escape(policy.name)} excess (SGD)
          <input name="excess" type="number" inputmode="decimal" min="0" max="999999999.99" step="0.01" placeholder="0.00" required disabled>
        </label>`).join('')}
      </fieldset>
      <label>Overall decision summary shared with the SME<textarea name="reason" rows="3" maxlength="1000" placeholder="Summarise the coverage outcome and any policy limits or excesses applied" required></textarea></label>
      <output data-decision-preview aria-live="polite"></output>
      <button type="submit">Record decision</button>
    </form>`;
  }

  function decisionInput(form) {
    return {
      status: 'Record decision',
      reason: form.elements.namedItem('reason').value,
      excesses: [...form.querySelectorAll('[data-policy-excess]:not([hidden])')].map(label => ({
        policyId: label.dataset.policyExcess,
        excess: ClaimAmounts.parse(label.querySelector('input').value)
      })),
      items: [...form.querySelectorAll('[data-review-item]')].map(item => ({
        allocations: [...item.querySelectorAll('[data-policy-allocation]')].map(row => ({
          policyId: row.querySelector('[name="policyId"]').value,
          covered: ClaimAmounts.parse(row.querySelector('[name="covered"]').value)
        })),
        reason: item.querySelector('[name="itemReason"]').value
      }))
    };
  }

  function updateDecisionForm(form, ticket) {
    form.dataset.editing = 'true';
    if (!ticket) return;
    for (const row of form.querySelectorAll('[data-policy-allocation]')) {
      const covered = ClaimAmounts.parse(row.querySelector('[name="covered"]').value);
      const select = row.querySelector('[name="policyId"]');
      if (select) select.required = covered === null || covered > 0;
    }
    const items = [...form.querySelectorAll('[data-review-item]')];
    items.forEach((itemEl, index) => {
      const expense = ticket.expenses?.[index];
      const reasonInput = itemEl.querySelector('[name="itemReason"]');
      const hint = itemEl.querySelector('[data-reduction-hint]');
      if (!expense || !reasonInput) return;
      const amounts = [...itemEl.querySelectorAll('[name="covered"]')].map(el => ClaimAmounts.parse(el.value));
      const allValid = amounts.length > 0 && amounts.every(value => value !== null);
      const totalCovered = allValid ? amounts.reduce((sum, value) => sum + value, 0) : null;
      const needsReason = totalCovered !== null && totalCovered < expense.amount;
      reasonInput.required = needsReason;
      if (hint) {
        if (needsReason) {
          hint.textContent = 'Required — covered amount is below the claimed amount.';
          hint.dataset.tone = 'warning';
        } else {
          hint.textContent = 'Optional when covering the full claimed amount.';
          delete hint.dataset.tone;
        }
      }
    });
    const used = new Set(decisionInput(form).items.flatMap(item => item.allocations)
      .filter(allocation => allocation.covered > 0 && allocation.policyId).map(allocation => allocation.policyId));
    form.querySelector('[data-policy-excesses]').hidden = used.size === 0;
    const excessPlaceholder = form.querySelector('[data-excess-placeholder]');
    if (excessPlaceholder) excessPlaceholder.hidden = used.size > 0;
    for (const label of form.querySelectorAll('[data-policy-excess]')) {
      label.hidden = !used.has(label.dataset.policyExcess);
      label.querySelector('input').disabled = label.hidden;
    }
    const input = decisionInput(form);
    const decision = ClaimAmounts.decisionFor(ticket.expenses, input.items, ticket.issuedPolicies, input.excesses);
    const preview = form.querySelector('[data-decision-preview]');
    if (decision.error) {
      Shield.setFeedback(preview, decision.error, 'info');
    } else {
      Shield.setFeedback(
        preview,
        `${ClaimAmounts.format(decision.covered)} covered · ${ClaimAmounts.format(decision.approved)} approved · ${decision.status}`
      );
    }
  }

  function changeAllocation(allocation, ticket) {
    if (!ticket) return;
    const item = allocation.closest('[data-review-item]');
    const rows = item.querySelector('[data-policy-allocations]');
    const add = item.querySelector('[data-add-allocation]');
    if (allocation === add) {
      if (rows.children.length >= ticket.issuedPolicies.length) return;
      const amount = ticket.expenses[Number(item.dataset.reviewItem)].amount;
      rows.insertAdjacentHTML('beforeend', allocationFields(ticket.issuedPolicies, amount, true));
      rows.lastElementChild.querySelector('select').focus();
    } else {
      allocation.closest('[data-policy-allocation]').remove();
    }
    add.disabled = rows.children.length >= ticket.issuedPolicies.length;
    if (allocation !== add) add.focus();
    updateDecisionForm(add.form, ticket);
  }

  return { decisionForm, decisionInput, updateDecisionForm, changeAllocation };
})();

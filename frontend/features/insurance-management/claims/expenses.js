window.ClaimExpenses = (() => {
  const { anchor } = ClaimRecords;
  const { expenseRow, renderExpenses, updateSummary, updateSubmission } = ClaimView;
  const list = document.getElementById('claim-list');

  function updateExpenseTotal(form) {
    const amounts = new FormData(form).getAll('amount');
    const total = amounts.reduce((sum, amount) => sum + (ClaimAmounts.parse(amount) ?? 0), 0);
    form.querySelector('[data-expense-total]').textContent = `Total claimed · ${ClaimAmounts.format(total)}`;
    form.querySelector('[data-add-expense]').disabled = amounts.length >= ClaimAmounts.maxItems;
  }

  list.addEventListener('input', event => {
    if (event.target.name === 'amount' && event.target.form?.matches('[data-expense-form]')) {
      updateExpenseTotal(event.target.form);
    }
  });

  list.addEventListener('click', event => {
    const button = event.target.closest('[data-add-expense], [data-remove-expense]');
    if (!button) return;
    const form = button.form;
    if (button.matches('[data-add-expense]')) {
      const rows = form.querySelector('[data-expense-rows]');
      if (rows.children.length >= ClaimAmounts.maxItems) return;
      rows.insertAdjacentHTML('beforeend', expenseRow(null, true));
      rows.lastElementChild.querySelector('input').focus();
    } else {
      button.closest('[data-expense-row]').remove();
      form.querySelector('[data-add-expense]').focus();
    }
    updateExpenseTotal(form);
  });

  async function save(form, article, claim, delivery, submitting) {
    const values = new FormData(form);
    const expenses = ClaimAmounts.expensesFrom(values.getAll('description').map((description, index) =>
      ({ description, amount: ClaimAmounts.parse(values.getAll('amount')[index]) })));
    const message = form.querySelector('[data-expense-feedback]');
    if (!expenses) {
      Shield.setFeedback(message, 'Enter a description and a positive SGD amount for each expense.', 'error');
      return;
    }
    const button = form.querySelector('[type="submit"]');
    button.disabled = true;
    Shield.setFeedback(message, '');
    try {
      if (claim.tickets?.length) {
        if (submitting.has(claim.id)) return;
        submitting.add(claim.id);
        try {
          await delivery.recordExpenses(claim, expenses);
        } finally {
          submitting.delete(claim.id);
        }
      } else {
        const previous = claim.expenses;
        claim.expenses = expenses;
        delete claim.suggestedExpenses;
        if (!Shield.save()) {
          claim.expenses = previous;
          throw new Error('Unable to save expenses in this browser.');
        }
        article.querySelector('[data-claim-expenses]').innerHTML = renderExpenses(claim);
        updateSummary(article, claim);
        updateSubmission(article, claim, { openWhenReady: true });
      }
      const saved = document.getElementById(anchor(claim));
      if (saved) {
        const inlineStatus = saved.querySelector('[data-expenses-status]');
        Shield.setFeedback(inlineStatus ?? saved.querySelector('[data-claim-feedback]'), 'Claimed expenses saved.', 'success');
      }
    } catch (error) {
      Shield.setFeedback(message, error.message, 'error');
    } finally {
      button.disabled = false;
    }
  }

  return { save };
})();

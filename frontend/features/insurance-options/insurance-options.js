(() => {
  const options = ShieldDemoData.insuranceOptions;
  const form = document.getElementById('options-filters');
  const list = document.getElementById('insurance-options');
  const bundleList = document.getElementById('bundle-list');
  const bundleTotal = document.getElementById('bundle-total');
  const bundleHint = document.getElementById('bundle-hint');
  const proceedButton = document.getElementById('proceed-payment');
  const gapCategory = new URLSearchParams(window.location.search).get('category');
  if (ShieldDemoData.categories.includes(gapCategory)) form.elements.namedItem('category').value = gapCategory;

  const validIds = new Set(options.map(option => option.id));
  Shield.state.bundle = [...new Set(Shield.state.bundle)].filter(id => validIds.has(id));

  function selectedOptions() {
    return Shield.state.bundle.map(id => options.find(option => option.id === id)).filter(Boolean);
  }

  function renderBundle() {
    const selected = selectedOptions();
    const hasSelection = selected.length > 0;
    const summary = Shield.summarizeBundle(selected);

    bundleTotal.textContent = hasSelection
      ? `${selected.length} ${selected.length === 1 ? 'policy' : 'policies'} · ${Shield.money(summary.totalCoverage)} total cover`
      : '0 policies selected';
    bundleList.innerHTML = hasSelection
      ? `<ul class="plain-list">${selected.map(option => `
          <li class="bundle-item">
            <div>
              <strong>${Shield.escape(option.name)}</strong>
              <p>${Shield.escape(option.providers)} · ${Shield.money(option.premium)} / year (illustrative)</p>
            </div>
            <button type="button" class="secondary" data-remove-option="${Shield.escape(option.id)}" aria-label="Remove ${Shield.escape(option.name)} from bundle">Remove</button>
          </li>`).join('')}</ul>
        ${Shield.renderBundleSummary(selected)}`
      : '<p class="empty-state">No policies selected yet. Use “Add to bundle” on any option above.</p>';

    proceedButton.disabled = !hasSelection;
    proceedButton.setAttribute('aria-disabled', String(!hasSelection));
    bundleHint.textContent = hasSelection
      ? `Total coverage: ${Shield.money(summary.totalCoverage)} · Total annual premium: ${Shield.money(summary.totalPremium)} (illustrative)`
      : 'Select at least one policy to proceed to payment.';
  }

  function render() {
    const { category, budget } = Shield.formValues(form);
    if (!form.checkValidity()) {
      Shield.notify('options-note', 'Enter an annual budget between 0 and 10,000,000 SGD.');
      list.innerHTML = '';
      return;
    }

    const matches = options.filter(option =>
      (!category || option.covers.some(([risk]) => risk === category)) &&
      (budget === '' || option.premium <= Number(budget))
    );
    const relevantGaps = Shield.state.gaps.filter(gap => !category || gap.category === category);
    const uncovered = Shield.totalUncovered(relevantGaps);
    const gapNote = uncovered > 0
      ? ` · Estimated uncovered gap amount${category ? ` (${category})` : ''}: ${Shield.money(uncovered)}`
      : '';
    Shield.notify('options-note', `${matches.length} fictional ${matches.length === 1 ? 'option' : 'options'} shown${gapNote}`);
    list.innerHTML = matches.length ? matches.map(option => {
      const inBundle = Shield.state.bundle.includes(option.id);
      return `
      <article class="panel option">
        <h2>${Shield.escape(option.name)}</h2>
        <p>${Shield.escape(option.providers)}</p>
        <p><strong>${Shield.money(option.premium)}</strong> / year (illustrative)</p>
        <ul class="plain-list">${option.covers.map(([risk, cover, limit]) =>
          `<li><strong>${Shield.escape(risk)}</strong><p>${Shield.escape(cover)} · ${Shield.money(limit)}</p></li>`).join('')}</ul>
        ${option.clauses?.length ? `
          <details>
            <summary>Key clauses (${option.clauses.length})</summary>
            <ul class="option-clauses">${option.clauses.map(clause => `<li>${Shield.escape(clause)}</li>`).join('')}</ul>
          </details>` : ''}
        <p class="exclusions"><strong>Example exclusions</strong><br>${Shield.escape(option.exclusions)}</p>
        <div class="option-actions">
          <button type="button" data-add-option="${Shield.escape(option.id)}"${inBundle ? ' disabled aria-pressed="true"' : ''}>${inBundle ? 'Added to bundle' : 'Add to bundle'}</button>
        </div>
      </article>`;
    }).join('') : '<p class="empty-state">No fictional options match your filters. Try a higher budget or a different category.</p>';
  }

  list.addEventListener('click', event => {
    const button = event.target.closest('[data-add-option]');
    if (!button) return;

    const id = button.dataset.addOption;
    const option = options.find(item => item.id === id);
    if (!option || Shield.state.bundle.includes(id)) return;

    Shield.state.bundle.push(id);
    Shield.save();
    Shield.notify('bundle-feedback', `${option.name} added to your bundle.`);
    render();
    renderBundle();
  });

  bundleList.addEventListener('click', event => {
    const button = event.target.closest('[data-remove-option]');
    if (!button) return;

    const id = button.dataset.removeOption;
    const option = options.find(item => item.id === id);
    Shield.state.bundle = Shield.state.bundle.filter(itemId => itemId !== id);
    Shield.save();
    Shield.notify('bundle-feedback', option ? `${option.name} removed from your bundle.` : 'Policy removed from your bundle.');
    render();
    renderBundle();
  });

  proceedButton.addEventListener('click', () => {
    if (!selectedOptions().length) return;
    window.location.href = './payment.html';
  });

  form.addEventListener('input', render);
  form.addEventListener('submit', event => event.preventDefault());
  render();
  renderBundle();
})();

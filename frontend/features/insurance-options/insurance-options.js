(() => {
  const options = ShieldDemoData.insuranceOptions;
  const form = document.getElementById('options-filters');
  const list = document.getElementById('insurance-options');
  const tabList = document.querySelector('.option-tabs');
  const recommendedCountBadge = document.getElementById('count-recommended');
  const allCountBadge = document.getElementById('count-all');
  const bundleList = document.getElementById('bundle-list');
  const bundleTotal = document.getElementById('bundle-total');
  const bundleHint = document.getElementById('bundle-hint');
  const proceedButton = document.getElementById('proceed-payment');
  const params = new URLSearchParams(window.location.search);
  const gapCategory = params.get('category');
  if (ShieldDemoData.categories.includes(gapCategory)) form.elements.namedItem('category').value = gapCategory;

  function availableOptions() {
    return options.filter(option => !Shield.isOptionPurchased(option));
  }

  function cleanBundle() {
    const unpurchasedIds = new Set(availableOptions().map(option => option.id));
    Shield.state.bundle = [...new Set(Shield.state.bundle)].filter(id => unpurchasedIds.has(id));
  }
  cleanBundle();

  function uncoveredGaps() {
    return Shield.state.gaps.filter(gap => Shield.gapExposure(gap).uncovered > 0);
  }

  function evaluateGapFit(option, openGaps) {
    const limitsByCategory = new Map();
    for (const [risk, , limit] of option.covers) {
      limitsByCategory.set(risk, (limitsByCategory.get(risk) ?? 0) + Number(limit || 0));
    }

    const matchedGaps = openGaps.filter(gap => {
      if ((limitsByCategory.get(gap.category) ?? 0) <= 0) return false;
      if (Array.isArray(option.targetGaps)) {
        const isKnownFinding = Object.hasOwn(ShieldDemoData.gapEstimates, gap.id);
        return isKnownFinding ? option.targetGaps.includes(gap.id) : true;
      }
      return true;
    });

    const needByCategory = new Map();
    for (const gap of matchedGaps) {
      const { uncovered } = Shield.gapExposure(gap);
      needByCategory.set(gap.category, (needByCategory.get(gap.category) ?? 0) + uncovered);
    }

    let coveredGapAmount = 0;
    let totalMatchedNeed = 0;
    for (const [risk, needed] of needByCategory) {
      totalMatchedNeed += needed;
      coveredGapAmount += Math.min(needed, limitsByCategory.get(risk) ?? 0);
    }

    const highPriorityMatches = matchedGaps.filter(gap => gap.severity === 'High').length;
    const categoryOverlap = openGaps.filter(gap => (limitsByCategory.get(gap.category) ?? 0) > 0).length;

    return {
      isRecommended: matchedGaps.length > 0,
      matchedGaps,
      coveredGapAmount,
      totalMatchedNeed,
      fullyCoversMatched: matchedGaps.length > 0 && coveredGapAmount >= totalMatchedNeed,
      highPriorityMatches,
      categoryOverlap
    };
  }

  function compareRankedOptions(first, second) {
    return (
      Number(second.fit.isRecommended) - Number(first.fit.isRecommended) ||
      second.fit.matchedGaps.length - first.fit.matchedGaps.length ||
      second.fit.coveredGapAmount - first.fit.coveredGapAmount ||
      second.fit.highPriorityMatches - first.fit.highPriorityMatches ||
      second.fit.categoryOverlap - first.fit.categoryOverlap ||
      first.option.premium - second.option.premium
    );
  }

  const requestedTab = params.get('tab');
  const initialCategory = ShieldDemoData.categories.includes(gapCategory) ? gapCategory : '';
  const initialHasRecommended = availableOptions()
    .filter(option => !initialCategory || option.covers.some(([risk]) => risk === initialCategory))
    .some(option => evaluateGapFit(option, uncoveredGaps()).isRecommended);
  let activeTab = requestedTab === 'all' || requestedTab === 'recommended'
    ? requestedTab
    : (initialHasRecommended ? 'recommended' : 'all');

  function updateTabUi() {
    tabList.querySelectorAll('[role="tab"]').forEach(tab => {
      const selected = tab.dataset.tab === activeTab;
      tab.setAttribute('aria-selected', String(selected));
    });
    list.setAttribute('aria-labelledby', activeTab === 'recommended' ? 'tab-recommended' : 'tab-all');
  }

  function selectedOptions() {
    const available = availableOptions();
    return Shield.state.bundle.map(id => available.find(option => option.id === id)).filter(Boolean);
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
    cleanBundle();
    updateTabUi();

    const { category, budget } = Shield.formValues(form);
    if (!form.checkValidity()) {
      Shield.notify('options-note', 'Enter an annual budget between 0 and 10,000,000 SGD.');
      list.innerHTML = '';
      return;
    }

    const matchesFilter = option =>
      (!category || option.covers.some(([risk]) => risk === category)) &&
      (budget === '' || option.premium <= Number(budget));

    const openGaps = uncoveredGaps();
    const unpurchasedMatches = availableOptions()
      .filter(matchesFilter)
      .map(option => ({ option, fit: evaluateGapFit(option, openGaps) }))
      .sort(compareRankedOptions);

    const hiddenPurchasedCount = options.filter(option => Shield.isOptionPurchased(option) && matchesFilter(option)).length;
    const recommendedMatches = unpurchasedMatches.filter(entry => entry.fit.isRecommended);

    recommendedCountBadge.textContent = String(recommendedMatches.length);
    allCountBadge.textContent = String(unpurchasedMatches.length);

    const visibleEntries = activeTab === 'recommended' ? recommendedMatches : unpurchasedMatches;
    const relevantGaps = openGaps.filter(gap => !category || gap.category === category);
    const uncovered = Shield.totalUncovered(relevantGaps);

    const notes = [
      `${visibleEntries.length} ${activeTab === 'recommended' ? 'recommended' : 'available'} ${visibleEntries.length === 1 ? 'policy' : 'policies'} shown`
    ];
    if (hiddenPurchasedCount > 0) {
      notes.push(`${hiddenPurchasedCount} already purchased hidden`);
    }
    if (uncovered > 0) {
      notes.push(`Estimated uncovered gap${category ? ` (${category})` : ''}: ${Shield.money(uncovered)}`);
    }
    Shield.notify('options-note', notes.join(' · '));

    if (!visibleEntries.length) {
      if (activeTab === 'recommended' && !openGaps.length) {
        list.innerHTML = '<p class="empty-state">No open coverage gaps are currently flagged. <a href="../risk-xray/index.html">Run AI Risk X-Ray</a> to get tailored recommendations, or view the <strong>All available</strong> tab.</p>';
      } else if (activeTab === 'recommended' && unpurchasedMatches.length > 0) {
        list.innerHTML = '<p class="empty-state">No unpurchased policies directly match your open gaps under the current filters. Try a higher budget or switch to <strong>All available</strong>.</p>';
      } else if (hiddenPurchasedCount > 0) {
        list.innerHTML = '<p class="empty-state">You have already purchased all policies matching these filters. Review them in <a href="../policies-gaps/policies.html">My policies &amp; gaps</a>.</p>';
      } else {
        list.innerHTML = '<p class="empty-state">No fictional options match your filters. Try a higher budget or a different category.</p>';
      }
      return;
    }

    list.innerHTML = visibleEntries.map(({ option, fit }) => {
      const inBundle = Shield.state.bundle.includes(option.id);
      const gapTitles = fit.matchedGaps.map(gap => Shield.escape(gap.title)).join(', ');
      const badgeLabel = fit.matchedGaps.length > 1 ? 'Top gap match' : 'Recommended';
      return `
      <article class="panel option${fit.isRecommended ? ' option-recommended' : ''}">
        <div class="option-header">
          <h2>${Shield.escape(option.name)}</h2>
          ${fit.isRecommended ? `<span class="badge">${badgeLabel}</span>` : ''}
        </div>
        <p>${Shield.escape(option.providers)}</p>
        <p><strong>${Shield.money(option.premium)}</strong> / year (illustrative)</p>
        ${fit.isRecommended ? `
          <p class="option-gap-fit">
            <strong>Addresses ${fit.matchedGaps.length === 1 ? 'gap' : `${fit.matchedGaps.length} gaps`}:</strong> ${gapTitles}<br>
            Covers up to <strong>${Shield.money(fit.coveredGapAmount)}</strong> of your uncovered exposure
          </p>` : ''}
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
    }).join('');
  }

  list.addEventListener('click', event => {
    const button = event.target.closest('[data-add-option]');
    if (!button) return;

    const id = button.dataset.addOption;
    const option = availableOptions().find(item => item.id === id);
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

  tabList.addEventListener('click', event => {
    const tab = event.target.closest('[data-tab]');
    if (!tab || tab.dataset.tab === activeTab) return;
    activeTab = tab.dataset.tab;
    render();
  });

  tabList.addEventListener('keydown', event => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    activeTab = activeTab === 'recommended' ? 'all' : 'recommended';
    render();
    document.getElementById(activeTab === 'recommended' ? 'tab-recommended' : 'tab-all')?.focus();
  });

  form.addEventListener('input', render);
  form.addEventListener('submit', event => event.preventDefault());
  render();
  renderBundle();
})();

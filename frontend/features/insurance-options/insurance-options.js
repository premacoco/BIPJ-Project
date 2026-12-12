(() => {
  const form = document.getElementById('options-filters');
  const list = document.getElementById('insurance-options');
  const tabList = document.querySelector('.option-tabs');
  const recommendedCountBadge = document.getElementById('count-recommended');
  const allCountBadge = document.getElementById('count-all');
  const customBundlePanel = document.getElementById('custom-bundle-panel');
  const bundleList = document.getElementById('bundle-list');
  const bundleTotal = document.getElementById('bundle-total');
  const bundleHint = document.getElementById('bundle-hint');
  const proceedButton = document.getElementById('proceed-payment');
  const params = new URLSearchParams(window.location.search);
  const gapCategory = params.get('category');
  if (ShieldDemoData.categories.includes(gapCategory)) form.elements.namedItem('category').value = gapCategory;

  function availableOptions() {
    return Shield.insuranceOptions.filter(option => !Shield.isOptionPurchased(option));
  }

  function cleanBundle() {
    const unpurchasedIds = new Set(availableOptions().map(option => option.id));
    Shield.state.bundle = [...new Set(Shield.state.bundle)].filter(id => unpurchasedIds.has(id));
  }
  cleanBundle();

  function uncoveredGaps() {
    return Shield.state.gaps.filter(gap => Shield.gapExposure(gap).uncovered > 0);
  }

  function buildCustomisedBundle(available = availableOptions(), openGaps = uncoveredGaps()) {
    if (!openGaps.length || !available.length) return null;

    const needByCategory = new Map();
    let totalNeed = 0;
    for (const gap of openGaps) {
      const { uncovered } = Shield.gapExposure(gap);
      needByCategory.set(gap.category, (needByCategory.get(gap.category) ?? 0) + uncovered);
      totalNeed += uncovered;
    }

    const candidates = available.filter(option =>
      option.covers.some(([risk, , limit]) => Number(limit || 0) > 0 && needByCategory.has(risk))
    );
    if (!candidates.length) return null;

    function optionMatchesGap(option, gap) {
      const hasCategoryCover = option.covers.some(([risk, , limit]) => risk === gap.category && Number(limit || 0) > 0);
      if (!hasCategoryCover) return false;
      if (Array.isArray(option.targetGaps) && Object.hasOwn(ShieldDemoData.gapEstimates, gap.id)) {
        return option.targetGaps.includes(gap.id);
      }
      return true;
    }

    function scoreCombo(combo) {
      const directLimits = new Map();
      const allLimits = new Map();
      let totalPremium = 0;

      for (const plan of combo) {
        totalPremium += Number(plan.premium || 0);
        for (const [risk, , limit] of plan.covers) {
          const amount = Number(limit || 0);
          allLimits.set(risk, (allLimits.get(risk) ?? 0) + amount);
          const targetsOpenInCategory = openGaps.some(gap => gap.category === risk && optionMatchesGap(plan, gap));
          if (targetsOpenInCategory) {
            directLimits.set(risk, (directLimits.get(risk) ?? 0) + amount);
          }
        }
      }

      const matchedGaps = openGaps.filter(gap => combo.some(plan => optionMatchesGap(plan, gap)));
      let directCovered = 0;
      let totalCovered = 0;
      let overinsuredAmount = 0;
      for (const [risk, needed] of needByCategory) {
        const directLimit = directLimits.get(risk) ?? 0;
        const totalLimit = allLimits.get(risk) ?? 0;
        directCovered += Math.min(needed, directLimit);
        totalCovered += Math.min(needed, totalLimit);
        overinsuredAmount += Math.max(0, totalLimit - needed);
      }
      const shortfall = Math.max(0, totalNeed - totalCovered);

      const gapCoverage = openGaps.map(gap => {
        const { uncovered } = Shield.gapExposure(gap);
        const matchingPlans = combo.filter(plan => optionMatchesGap(plan, gap));
        const fallbackPlans = matchingPlans.length
          ? matchingPlans
          : combo.filter(plan => plan.covers.some(([risk, , limit]) => risk === gap.category && Number(limit || 0) > 0));
        return { gap, uncovered, plans: fallbackPlans };
      });

      return {
        options: [...combo],
        matchedGapCount: matchedGaps.length,
        directCovered,
        totalCovered,
        totalNeed,
        shortfall,
        overinsuredAmount,
        fullyCoversDirect: matchedGaps.length === openGaps.length && directCovered >= totalNeed,
        fullyCoversAmount: shortfall === 0,
        totalPremium,
        gapCoverage
      };
    }

    function isBetter(candidate, best) {
      if (!best) return true;
      return (
        Number(candidate.fullyCoversAmount) - Number(best.fullyCoversAmount) ||
        Number(candidate.fullyCoversDirect) - Number(best.fullyCoversDirect) ||
        best.shortfall - candidate.shortfall ||
        candidate.directCovered - best.directCovered ||
        candidate.matchedGapCount - best.matchedGapCount ||
        best.totalPremium - candidate.totalPremium ||
        best.overinsuredAmount - candidate.overinsuredAmount ||
        best.options.length - candidate.options.length
      ) > 0;
    }

    let best = null;
    const maxSize = Math.min(4, candidates.length);

    function search(startIndex, current) {
      if (current.length > 0) {
        const scored = scoreCombo(current);
        const redundant = current.length > 1 && current.some((_, idx) => {
          const smaller = scoreCombo(current.filter((__, otherIdx) => otherIdx !== idx));
          return smaller.fullyCoversAmount === scored.fullyCoversAmount &&
            smaller.shortfall === scored.shortfall &&
            smaller.directCovered === scored.directCovered &&
            smaller.matchedGapCount === scored.matchedGapCount &&
            smaller.totalCovered === scored.totalCovered;
        });
        if (!redundant && isBetter(scored, best)) best = scored;
      }
      if (current.length === maxSize) return;
      for (let i = startIndex; i < candidates.length; i += 1) {
        current.push(candidates[i]);
        search(i + 1, current);
        current.pop();
      }
    }

    search(0, []);
    return best;
  }

  function syncAutoCustomisedBundle() {
    const openGaps = uncoveredGaps();
    const recommendation = buildCustomisedBundle(availableOptions(), openGaps);
    if (!recommendation) return null;

    const signature = `${openGaps.map(gap => `${gap.id}:${Shield.gapExposure(gap).uncovered}`).join('|')}=>${recommendation.options.map(option => option.id).join(',')}`;
    const shouldAutoApply =
      (!Shield.state.bundle.length && Shield.state.autoBundleSignature !== signature) ||
      (Shield.state.autoBundleApplied && Shield.state.autoBundleSignature !== signature);

    if (shouldAutoApply) {
      Shield.state.bundle = recommendation.options.map(option => option.id);
      Shield.state.autoBundleSignature = signature;
      Shield.state.autoBundleApplied = true;
      Shield.save();
    }
    return recommendation;
  }
  syncAutoCustomisedBundle();

  function renderCustomisedBundle() {
    const allGaps = Shield.state.gaps;
    const openGaps = uncoveredGaps();
    if (!allGaps.length) {
      customBundlePanel.hidden = true;
      customBundlePanel.innerHTML = '';
      return;
    }

    customBundlePanel.hidden = false;
    if (!openGaps.length) {
      customBundlePanel.innerHTML = `
        <div class="section-row">
          <h2 id="custom-bundle-heading">Customised gap bundle</h2>
          <span class="badge">100% covered</span>
        </div>
        <p>All flagged coverage gaps from your Risk X-Ray assessment are currently covered by your policies (${Shield.money(0)} remaining gap).</p>`;
      return;
    }

    const recommendation = buildCustomisedBundle(availableOptions(), openGaps);
    if (!recommendation) {
      customBundlePanel.innerHTML = `
        <div class="section-row">
          <h2 id="custom-bundle-heading">Customised gap bundle</h2>
          <span class="badge warning">Remaining gap: ${Shield.money(Shield.totalUncovered(openGaps))}</span>
        </div>
        <p>No additional unpurchased plans are available to cover the remaining gap exposure.</p>`;
      return;
    }

    const recommendedIds = recommendation.options.map(option => option.id);
    const currentIds = Shield.state.bundle;
    const isExactBundleSelected = recommendedIds.length === currentIds.length &&
      recommendedIds.every(id => currentIds.includes(id));
    const summary = Shield.summarizeBundle(recommendation.options);
    const coverageBadge = recommendation.fullyCoversAmount
      ? (recommendation.overinsuredAmount > 0
        ? `Covers 100% (+${Shield.money(recommendation.overinsuredAmount)} over-insured buffer)`
        : `Covers 100% of ${Shield.money(recommendation.totalNeed)} gaps`)
      : `Covers ${Shield.money(recommendation.totalCovered)} of ${Shield.money(recommendation.totalNeed)} gaps`;

    customBundlePanel.innerHTML = `
      <div class="section-row">
        <div>
          <h2 id="custom-bundle-heading">Customised bundle for your coverage gaps</h2>
          <p>Automatically combines ${recommendation.options.length} ${recommendation.options.length === 1 ? 'policy plan' : 'different policy plans'} to address your open Risk X-Ray findings at the lowest combined annual premium.</p>
        </div>
        <span class="badge ${recommendation.fullyCoversAmount ? '' : 'warning'}">${coverageBadge}</span>
      </div>
      <div class="tailored-grid">
        ${recommendation.options.map(option => `
          <div class="tailored-plan-card">
            <strong>${Shield.escape(option.name)}</strong>
            <p>${Shield.escape(option.providers)} · <strong>${Shield.money(option.premium)}</strong> / year</p>
            <p>${option.covers.map(([risk, cover, limit]) => `${Shield.escape(risk)}: ${Shield.escape(cover)} (${Shield.money(limit)})`).join(' · ')}</p>
          </div>`).join('')}
      </div>
      <ul class="tailored-gap-list" aria-label="Gaps covered by this customised bundle">
        ${recommendation.gapCoverage.map(({ gap, uncovered, plans }) => `
          <li><span class="badge neutral">${Shield.escape(gap.title)} (${Shield.money(uncovered)}) → ${plans.map(plan => Shield.escape(plan.name)).join(' + ')}</span></li>`).join('')}
      </ul>
      <div class="actions">
        <button type="button" id="apply-custom-bundle"${isExactBundleSelected ? ' disabled aria-pressed="true"' : ''}>
          ${isExactBundleSelected ? 'Customised bundle selected' : 'Select customised bundle'}
        </button>
        <a class="button secondary" href="#bundle-panel">Review bundle (${Shield.money(summary.totalPremium)} / year · ${Shield.money(summary.totalCoverage)} cover)</a>
      </div>`;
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
    let overinsuredAmount = 0;
    for (const [risk, needed] of needByCategory) {
      const limit = limitsByCategory.get(risk) ?? 0;
      totalMatchedNeed += needed;
      coveredGapAmount += Math.min(needed, limit);
      overinsuredAmount += Math.max(0, limit - needed);
    }
    const shortfall = Math.max(0, totalMatchedNeed - coveredGapAmount);

    const highPriorityMatches = matchedGaps.filter(gap => gap.severity === 'High').length;
    const categoryOverlap = openGaps.filter(gap => (limitsByCategory.get(gap.category) ?? 0) > 0).length;

    return {
      isRecommended: matchedGaps.length > 0,
      matchedGaps,
      coveredGapAmount,
      totalMatchedNeed,
      shortfall,
      overinsuredAmount,
      fullyCoversMatched: matchedGaps.length > 0 && shortfall === 0,
      highPriorityMatches,
      categoryOverlap
    };
  }

  function compareRankedOptions(first, second) {
    return (
      Number(second.fit.isRecommended) - Number(first.fit.isRecommended) ||
      second.fit.matchedGaps.length - first.fit.matchedGaps.length ||
      Number(second.fit.fullyCoversMatched) - Number(first.fit.fullyCoversMatched) ||
      second.fit.coveredGapAmount - first.fit.coveredGapAmount ||
      second.fit.highPriorityMatches - first.fit.highPriorityMatches ||
      second.fit.categoryOverlap - first.fit.categoryOverlap ||
      first.option.premium - second.option.premium ||
      first.fit.overinsuredAmount - second.fit.overinsuredAmount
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

    const hiddenPurchasedCount = Shield.insuranceOptions.filter(option => Shield.isOptionPurchased(option) && matchesFilter(option)).length;
    const recommendedMatches = unpurchasedMatches.filter(entry => entry.fit.isRecommended);

    recommendedCountBadge.textContent = String(recommendedMatches.length);
    allCountBadge.textContent = String(unpurchasedMatches.length);

    const visibleEntries = activeTab === 'recommended' ? recommendedMatches : unpurchasedMatches
      .sort((first, second) => (second.option.publishedAt ?? 0) - (first.option.publishedAt ?? 0));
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
        ${option.image ? `<img class="option-image" src="${Shield.escape(Shield.root + option.image)}" alt="" loading="lazy">` : ''}
        <div class="option-header">
          <h2>${Shield.escape(option.name)}</h2>
          <div class="option-badges">
            ${Shield.newOptionBadge(option)}
            ${fit.isRecommended ? `<span class="badge">${badgeLabel}</span>` : ''}
          </div>
        </div>
        <p>${Shield.escape(option.providers)}</p>
        <p><strong>${Shield.money(option.premium)}</strong> / year (illustrative)</p>
        ${fit.isRecommended ? `
          <p class="option-gap-fit">
            <strong>Addresses:</strong> ${gapTitles}<br>
            ${fit.fullyCoversMatched
              ? (fit.overinsuredAmount > 0
                ? `Covers 100% (<strong>+${Shield.money(fit.overinsuredAmount)}</strong> over-insured buffer above ${Shield.money(fit.totalMatchedNeed)})`
                : `Covers 100% of ${Shield.money(fit.totalMatchedNeed)}`)
              : `Covers <strong>${Shield.money(fit.coveredGapAmount)}</strong> of ${Shield.money(fit.totalMatchedNeed)} (${Shield.money(fit.shortfall)} under-insured)`}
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
    Shield.expireNewOptionBadges(list);
  }

  list.addEventListener('click', event => {
    const button = event.target.closest('[data-add-option]');
    if (!button) return;

    const id = button.dataset.addOption;
    const option = availableOptions().find(item => item.id === id);
    if (!option || Shield.state.bundle.includes(id)) return;

    Shield.state.bundle.push(id);
    Shield.state.autoBundleApplied = false;
    Shield.save();
    Shield.notify('bundle-feedback', `${option.name} added to your bundle.`);
    const cartCount = selectedOptions().length + (window.ShieldRenewal?.cartItems(Shield.state).length ?? 0);
    Shield.toast?.({
      title: 'Policy added to cart',
      message: `${option.name} (${Shield.money(option.premium)} / yr) · ${cartCount} ${cartCount === 1 ? 'item' : 'items'} in cart`,
      openCart: true
    });
    render();
    renderBundle();
    renderCustomisedBundle();
  });

  bundleList.addEventListener('click', event => {
    const button = event.target.closest('[data-remove-option]');
    if (!button) return;

    const id = button.dataset.removeOption;
    const option = Shield.insuranceOptions.find(item => item.id === id);
    Shield.state.bundle = Shield.state.bundle.filter(itemId => itemId !== id);
    Shield.state.autoBundleApplied = false;
    Shield.save();
    Shield.notify('bundle-feedback', option ? `${option.name} removed from your bundle.` : 'Policy removed from your bundle.');
    const remaining = selectedOptions().length + (window.ShieldRenewal?.cartItems(Shield.state).length ?? 0);
    Shield.toast?.({
      title: 'Removed from cart',
      message: remaining
        ? `${option?.name || 'Policy'} removed · ${remaining} ${remaining === 1 ? 'item' : 'items'} left in cart`
        : `${option?.name || 'Policy'} removed · Cart is now empty`,
      tone: 'neutral'
    });
    render();
    renderBundle();
    renderCustomisedBundle();
  });

  customBundlePanel.addEventListener('click', event => {
    if (!event.target.closest('#apply-custom-bundle')) return;
    const recommendation = buildCustomisedBundle(availableOptions(), uncoveredGaps());
    if (!recommendation) return;

    Shield.state.bundle = recommendation.options.map(option => option.id);
    Shield.state.autoBundleApplied = true;
    Shield.save();
    Shield.notify('bundle-feedback', `Customised gap bundle selected (${recommendation.options.map(option => option.name).join(' + ')}).`);
    Shield.toast?.({
      title: 'Bundle added to cart',
      message: `${recommendation.options.map(option => option.name).join(' + ')} (${recommendation.options.length} ${recommendation.options.length === 1 ? 'policy' : 'policies'})`,
      openCart: true
    });
    render();
    renderBundle();
    renderCustomisedBundle();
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
  window.addEventListener('shield:bundle-updated', () => {
    cleanBundle();
    render();
    renderBundle();
    renderCustomisedBundle();
  });
  if (window.ShieldInsuranceOptions) {
    window.addEventListener('focus', async () => {
      Shield.expireNewOptionBadges(list);
      const changed = await Shield.refreshInsuranceOptions().catch(() => false);
      if (!changed) return;
      cleanBundle();
      syncAutoCustomisedBundle();
      render();
      renderBundle();
      renderCustomisedBundle();
    });
  }
  render();
  renderBundle();
  renderCustomisedBundle();
})();

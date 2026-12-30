window.bindClaimIntake = function bindClaimIntake(onDraftSaved) {
  const { date, escape, notify } = Shield;
  const intake = document.getElementById('incident-form');
  const intakePanel = document.getElementById('incident-panel');
  const report = document.getElementById('report-incident');
  const today = ShieldDemoData.dateFromToday;
  const { matchingPacks, refresh } = ClaimRecords;
  const aiStatusUrl = ShieldShell.accountPath('/api/ai/status');
  const aiAssistUrl = ShieldShell.accountPath('/api/ai/claim-assist');
  const analyseAiButton = document.getElementById('analyse-incident-ai');
  const aiStatusBadge = document.getElementById('ai-status-badge');
  const aiRoutingPreview = document.getElementById('ai-routing-preview');
  const intakeExpensesDisclosure = document.getElementById('intake-expenses-disclosure');
  const intakeExpenseRows = document.getElementById('intake-expense-rows');
  const intakeAddExpense = document.getElementById('intake-add-expense');
  const intakeExpenseTotal = document.getElementById('intake-expense-total');
  let pendingAiRouting = null;
  let aiStatusChecked = false;

  intake.elements.namedItem('incidentDate').value = today();
  intake.elements.namedItem('incidentDate').max = today();

  function intakeExpenseRowHtml(item = null, removable = true) {
    const amountVal = item?.amountSgd !== null && item?.amountSgd !== undefined && Number.isFinite(Number(item.amountSgd)) && Number(item.amountSgd) > 0
      ? Number(item.amountSgd).toFixed(2)
      : '';
    return `<div class="claim-expense-row" data-intake-expense-row>
      <label>Expense description<input name="intakeExpenseDescription" maxlength="140" placeholder="e.g. Emergency repair or recovery cost" value="${escape(item?.description ?? '')}"></label>
      <label>Amount (SGD)<input name="intakeExpenseAmount" type="number" inputmode="decimal" min="0.01" max="999999999.99" step="0.01" placeholder="0.00" value="${amountVal}"></label>
      ${removable ? '<button type="button" class="secondary" data-remove-intake-expense>Remove item</button>' : ''}
    </div>`;
  }

  function refreshIntakeExpenseTotal() {
    if (!intakeExpenseRows || !intakeExpenseTotal) return;
    const rows = [...intakeExpenseRows.querySelectorAll('[data-intake-expense-row]')];
    let total = 0;
    for (const row of rows) {
      const val = row.querySelector('[name="intakeExpenseAmount"]')?.value ?? '';
      total += ClaimAmounts.parse(val) ?? 0;
    }
    intakeExpenseTotal.textContent = `Total claimed · ${ClaimAmounts.format(total)}`;
    if (intakeAddExpense) intakeAddExpense.disabled = rows.length >= ClaimAmounts.maxItems;
  }

  function setIntakeExpenseItems(items = []) {
    if (!intakeExpenseRows) return;
    if (!items.length) {
      intakeExpenseRows.innerHTML = '';
      if (intakeExpensesDisclosure) intakeExpensesDisclosure.open = false;
      refreshIntakeExpenseTotal();
      return;
    }
    intakeExpenseRows.innerHTML = items.slice(0, ClaimAmounts.maxItems)
      .map((item, index) => intakeExpenseRowHtml(item, items.length > 1 || index > 0))
      .join('');
    if (intakeExpensesDisclosure) intakeExpensesDisclosure.open = true;
    refreshIntakeExpenseTotal();
  }

  function collectIntakeExpenses() {
    if (!intakeExpenseRows) return { expenses: null, suggestedExpenses: null, invalid: false };
    const rows = [...intakeExpenseRows.querySelectorAll('[data-intake-expense-row]')];
    const complete = [];
    const partial = [];
    for (const row of rows) {
      const description = (row.querySelector('[name="intakeExpenseDescription"]')?.value ?? '').trim();
      const rawAmount = (row.querySelector('[name="intakeExpenseAmount"]')?.value ?? '').trim();
      if (!description && !rawAmount) continue;
      if (!description && rawAmount) return { invalid: true, message: 'Enter an expense description for each SGD amount.' };
      if (rawAmount) {
        const cents = ClaimAmounts.parse(rawAmount);
        if (!cents || cents <= 0) return { invalid: true, message: 'Enter a valid positive SGD amount (up to 2 decimal places) for each claimed expense.' };
        complete.push({ description, amount: cents });
      } else {
        partial.push({ description, amount: null });
      }
    }
    const validated = complete.length ? ClaimAmounts.expensesFrom(complete) : null;
    if (complete.length && !validated) {
      return { invalid: true, message: 'Check your claimed expense descriptions and SGD amounts.' };
    }
    return {
      expenses: validated,
      suggestedExpenses: partial.length ? partial : null,
      invalid: false
    };
  }

  function clearAiIntakeState() {
    pendingAiRouting = null;
    if (aiRoutingPreview) {
      aiRoutingPreview.hidden = true;
      aiRoutingPreview.innerHTML = '';
      aiRoutingPreview.className = 'ai-routing-card';
    }
    for (const el of intake.querySelectorAll('.ai-autofilled')) {
      el.classList.remove('ai-autofilled');
    }
    setIntakeExpenseItems([]);
  }

  async function checkAiStatus() {
    if (aiStatusChecked || !aiStatusBadge || typeof fetch !== 'function') return;
    aiStatusChecked = true;
    try {
      const response = await fetch(aiStatusUrl);
      if (!response.ok) return;
      const result = await response.json();
      if (result.configured) {
        aiStatusBadge.textContent = `Groq AI ready · ${result.model}`;
        aiStatusBadge.className = 'badge';
      } else {
        aiStatusBadge.textContent = 'Set GROQ_API_KEY in .env to enable AI';
        aiStatusBadge.className = 'badge warning';
      }
    } catch {
      // Offline or static file preview; keep default badge.
    }
  }

  function policiesForAiAnalysis() {
    const rawPolicies = Shield.smeWorkspace?.issuedPolicies ?? Shield.state.policies ?? [];
    return rawPolicies.map(policy => {
      const matchingOption = Shield.insuranceOptions.find(option =>
        policy.optionId === option.id ||
        policy.name === option.name ||
        option.covers.some(([, cover]) => policy.name === `${option.name} — ${cover}`)
      );
      return {
        id: policy.id,
        number: policy.number ?? '',
        name: policy.name,
        insurer: policy.insurer,
        category: policy.category,
        limit: policy.limit,
        startsOn: policy.startsOn ?? '2000-01-01',
        renewal: policy.renewal,
        cancelledOn: policy.cancelledOn ?? null,
        clauses: policy.clauses ?? matchingOption?.clauses ?? [],
        exclusions: policy.exclusions ?? matchingOption?.exclusions ?? ''
      };
    });
  }

  function renderIntakeAiPreview(result) {
    if (!aiRoutingPreview) return;
    const toneClass = result.coverageStatus === 'unmatched'
      ? 'ai-routing-unmatched'
      : result.coverageStatus === 'partial'
        ? 'ai-routing-partial'
        : '';
    aiRoutingPreview.className = `ai-routing-card ${toneClass}`.trim();
    const primary = result.primaryPolicy;
    const secondary = (result.recommendedPolicies ?? []).slice(1);
    const badgeClass = result.coverageStatus === 'unmatched'
      ? 'badge danger'
      : result.coverageStatus === 'covered'
        ? 'badge'
        : 'badge warning';
    const badgeLabel = result.coverageStatus === 'unmatched'
      ? 'No matching active policy'
      : result.coverageStatus === 'partial'
        ? 'Partial cover / check limit'
        : 'Best policy match found';

    aiRoutingPreview.innerHTML = `
      <div class="section-row">
        <strong>${primary
          ? `Recommended policy: ${escape(primary.name)} (${escape(primary.insurer)})`
          : `No active ${escape(result.category.toLowerCase())} policy found`}</strong>
        <span class="${badgeClass}">${escape(badgeLabel)}</span>
      </div>
      <p>${escape(result.routingReasoning)}</p>
      ${primary ? `<p class="claim-row-meta">${primary.number ? `${escape(primary.number)} · ` : ''}Limit ${Shield.money(primary.limit)} · Suggested evidence: <strong>${escape(result.suggestedDocumentType)}</strong></p>` : ''}
      ${secondary.length ? `<p class="claim-row-meta">Additional eligible cover: ${secondary.map(policy => `${escape(policy.name)} (${escape(policy.insurer)}, ${Shield.money(policy.limit)})`).join(', ')}</p>` : ''}
      ${!primary ? `<p class="claim-row-meta">You can still save this incident as a draft and <a href="../insurance-options/index.html?category=${encodeURIComponent(result.category)}">explore ${escape(result.category.toLowerCase())} coverage options</a>.</p>` : ''}`;
    aiRoutingPreview.hidden = false;
  }

  async function runAiIncidentAnalysis() {
    const descriptionField = intake.elements.namedItem('description');
    const description = descriptionField.value.trim();
    if (!description) {
      notify('incident-feedback', 'Describe what was impacted first so Groq AI can analyse your policies.', 'error');
      descriptionField.focus();
      return;
    }

    analyseAiButton.disabled = true;
    const originalLabel = analyseAiButton.textContent;
    analyseAiButton.textContent = 'Analysing policies with Groq AI…';
    notify('incident-feedback', 'Checking your active policies and extracting claim details…', 'info');

    try {
      if (Shield.smeWorkspace) await Shield.updateIssuedPolicies('GET');
      refresh();
      const response = await fetch(aiAssistUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          description,
          today: today(),
          incidentDateHint: intake.elements.namedItem('incidentDate').value || today(),
          policies: policiesForAiAnalysis()
        })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(result.error || 'Groq AI could not analyse this incident right now.');
      }

      pendingAiRouting = {
        provider: result.provider,
        model: result.model,
        coverageStatus: result.coverageStatus,
        primaryPolicyId: result.primaryPolicy?.id ?? null,
        primaryPolicy: result.primaryPolicy ?? null,
        recommendedPolicyIds: result.recommendedPolicyIds ?? [],
        recommendedPolicies: result.recommendedPolicies ?? [],
        recommendedInsurers: result.recommendedInsurers ?? [],
        recommendedInsurerKeys: result.recommendedInsurerKeys ?? [],
        routingReasoning: result.routingReasoning ?? '',
        suggestedDocumentType: result.suggestedDocumentType ?? ''
      };

      const categoryField = intake.elements.namedItem('category');
      const dateField = intake.elements.namedItem('incidentDate');
      if (ShieldDemoData.categories.includes(result.category)) {
        categoryField.value = result.category;
        categoryField.classList.add('ai-autofilled');
      }
      if (result.incidentDate) {
        dateField.value = result.incidentDate;
        dateField.classList.add('ai-autofilled');
      }

      setIntakeExpenseItems(result.expenses ?? []);
      renderIntakeAiPreview(result);

      if (aiStatusBadge && result.model) {
        aiStatusBadge.textContent = `Groq AI · ${result.model}`;
        aiStatusBadge.className = 'badge';
      }
      notify('incident-feedback', result.primaryPolicy
        ? `Fields auto-filled and routed to ${result.primaryPolicy.name} (${result.primaryPolicy.insurer}). Review and click Save draft.`
        : `Category and date auto-filled (${result.category}). No active ${result.category.toLowerCase()} policy matched on ${date(result.incidentDate)}.`,
      result.primaryPolicy ? 'success' : 'warning');
      Shield.toast?.({
        title: result.primaryPolicy ? 'Claim routed by Groq AI' : 'Coverage gap flagged by Groq AI',
        message: result.primaryPolicy
          ? `Best match: ${result.primaryPolicy.name} (${result.primaryPolicy.insurer})`
          : `No active ${result.category.toLowerCase()} policy covers this incident date.`,
        tone: result.primaryPolicy ? 'success' : 'neutral'
      });
    } catch (error) {
      notify('incident-feedback', error.message, 'error');
    } finally {
      analyseAiButton.disabled = false;
      analyseAiButton.textContent = originalLabel;
    }
  }

  analyseAiButton?.addEventListener('click', runAiIncidentAnalysis);

  intake.addEventListener('click', event => {
    const sampleChip = event.target.closest('[data-ai-sample]');
    if (sampleChip) {
      const descriptionField = intake.elements.namedItem('description');
      descriptionField.value = sampleChip.dataset.aiSample;
      descriptionField.focus();
      notify('incident-feedback', 'Sample incident loaded. Click “Analyse & route with AI” to route it against your policies.', 'info');
      return;
    }
    const removeRow = event.target.closest('[data-remove-intake-expense]');
    if (removeRow) {
      removeRow.closest('[data-intake-expense-row]')?.remove();
      refreshIntakeExpenseTotal();
    }
  });

  intakeAddExpense?.addEventListener('click', () => {
    if (!intakeExpenseRows) return;
    if (intakeExpenseRows.children.length >= ClaimAmounts.maxItems) return;
    intakeExpenseRows.insertAdjacentHTML('beforeend', intakeExpenseRowHtml(null, true));
    intakeExpenseRows.lastElementChild?.querySelector('input')?.focus();
    refreshIntakeExpenseTotal();
  });

  intakeExpenseRows?.addEventListener('input', event => {
    if (event.target.name === 'intakeExpenseAmount') refreshIntakeExpenseTotal();
  });

  function clearAiRoutingPreviewOnly() {
    if (!pendingAiRouting) return;
    pendingAiRouting = null;
    if (aiRoutingPreview) {
      aiRoutingPreview.hidden = true;
      aiRoutingPreview.innerHTML = '';
      aiRoutingPreview.className = 'ai-routing-card';
    }
    for (const el of intake.querySelectorAll('.ai-autofilled')) {
      el.classList.remove('ai-autofilled');
    }
    notify('incident-feedback', 'Category or date changed. Click “Analyse & route with AI” again if you want updated routing.', 'info');
  }

  intake.elements.namedItem('category')?.addEventListener('change', clearAiRoutingPreviewOnly);
  intake.elements.namedItem('incidentDate')?.addEventListener('change', clearAiRoutingPreviewOnly);

  function toggleIntake(open) {
    intakePanel.hidden = !open;
    report.setAttribute('aria-expanded', String(open));
    if (open) {
      checkAiStatus();
      intakePanel.scrollIntoView?.({ block: 'start' });
      intake.elements.namedItem('description').focus();
    }
  }

  function openIntakeFromHash() {
    if (['#incident-form', '#incident-panel'].includes(window.location.hash)) {
      toggleIntake(true);
    }
  }

  report.addEventListener('click', () => toggleIntake(intakePanel.hidden));
  document.getElementById('cancel-incident').addEventListener('click', () => {
    intake.reset();
    intake.elements.namedItem('incidentDate').value = today();
    clearAiIntakeState();
    notify('incident-feedback', '');
    toggleIntake(false);
    report.focus();
  });
  window.addEventListener('hashchange', openIntakeFromHash);
  openIntakeFromHash();

  intake.addEventListener('submit', async event => {
    event.preventDefault();
    const incident = Shield.formValues(intake);
    if (!incident.description) {
      notify('incident-feedback', 'Describe the fictional incident.', 'error');
      return;
    }
    const collectedExpenses = collectIntakeExpenses();
    if (collectedExpenses.invalid) {
      notify('incident-feedback', collectedExpenses.message, 'error');
      return;
    }

    const submit = intake.querySelector('[type="submit"]');
    submit.disabled = true;
    try {
      if (Shield.smeWorkspace) await Shield.updateIssuedPolicies('GET');
    } catch (error) {
      notify('incident-feedback', error.message, 'error');
      return;
    } finally {
      submit.disabled = false;
    }
    refresh();
    const { state } = Shield;
    const claim = {
      category: incident.category,
      incidentDate: incident.incidentDate,
      description: incident.description,
      ...(pendingAiRouting ? { aiRouting: pendingAiRouting } : {}),
      ...(collectedExpenses.expenses ? { expenses: collectedExpenses.expenses } : {}),
      ...(collectedExpenses.suggestedExpenses ? { suggestedExpenses: collectedExpenses.suggestedExpenses } : {}),
      id: Shield.uid(),
      number: state.nextClaimNumber,
      status: 'Draft',
      history: [{
        date: today(),
        status: pendingAiRouting?.primaryPolicy
          ? `Draft created · AI routed to ${pendingAiRouting.primaryPolicy.name}`
          : 'Draft created'
      }]
    };
    claim.packs = matchingPacks(claim);
    state.claims.push(claim);
    state.nextClaimNumber += 1;
    Shield.save();
    intake.reset();
    clearAiIntakeState();
    intake.elements.namedItem('incidentDate').value = today();
    notify('incident-feedback', '');
    toggleIntake(false);
    onDraftSaved(claim);
  });
};

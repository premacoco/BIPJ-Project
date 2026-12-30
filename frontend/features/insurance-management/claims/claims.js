(() => {
  const { date, notify } = Shield;
  const intake = document.getElementById('incident-form');
  const intakePanel = document.getElementById('incident-panel');
  const report = document.getElementById('report-incident');
  const list = document.getElementById('claim-list');
  const filters = document.getElementById('claim-filters');
  const search = document.getElementById('claim-search');
  const insurerFilter = document.getElementById('claim-insurer');
  const today = ShieldDemoData.dateFromToday;
  const { statuses, group, statusLabel, reference, anchor, recipients, matchingPacks, refresh } = ClaimRecords;
  const { renderClaim, renderExpenses, updateSummary, updateSubmission } = ClaimView;
  const delivery = createClaimDelivery(updateReviews);
  const { syncTickets, pollReviews, deliveryFeedback } = delivery;
  const submitting = new Set();

  intake.elements.namedItem('incidentDate').value = today();
  intake.elements.namedItem('incidentDate').max = today();
  const requestedFilter = new URLSearchParams(window.location.search).get('status');
  let activeFilter = ['draft', 'open', 'resolved'].includes(requestedFilter) ? requestedFilter : 'all';

  function updateReviews(updates) {
    refresh();
    const byId = new Map(updates.map(ticket => [ticket.id, ticket]));
    const changed = [];
    let filterChanged = false;
    for (const claim of Shield.state.claims) {
      const previousGroup = group(claim);
      let updated = false;
      for (const ticket of claim.tickets ?? []) {
        const { review, expenses } = byId.get(delivery.ticketId(claim, ticket.number)) ?? {};
        if (expenses && JSON.stringify(expenses) !== JSON.stringify(claim.expenses)) {
          claim.expenses = expenses;
          updated = true;
        }
        if (review && JSON.stringify(ticket.review) !== JSON.stringify(review)) {
          ticket.review = review;
          updated = true;
        }
      }
      if (!updated) continue;
      changed.push(claim);
      if (activeFilter !== 'all' && previousGroup !== group(claim)) filterChanged = true;
    }
    if (!changed.length) return;
    Shield.save();
    if (filterChanged) {
      render();
      return;
    }
    updateFilters();
    for (const claim of changed) {
      const article = document.getElementById(anchor(claim));
      if (!article) continue;
      updateSummary(article, claim);
      const expensesSection = article.querySelector('[data-claim-expenses]');
      if (claim.expenses && expensesSection?.querySelector('[data-expense-form]')) {
        expensesSection.innerHTML = renderExpenses(claim);
      }
      updateSubmission(article, claim);
    }
  }

  function createTickets(claim, form) {
    const selected = new Set(form.getAll('recipient'));
    const documents = claim.documents ?? [];
    return recipients(claim).flatMap((recipient, index) => {
      if (!selected.has(recipient.key)) return [];
      const included = new Set(form.getAll(`documents-${recipient.key}`));
      return [{
        insurer: recipient.insurer,
        number: `TKT-${String(claim.number).padStart(3, '0')}-${String(index + 1).padStart(2, '0')}`,
        date: today(),
        documents: documents.filter((document, position) => included.has(String(position)))
      }];
    });
  }

  async function submitClaim(id, form, selected) {
    const feedback = form.querySelector('[data-submission-feedback]');
    const button = form.querySelector('button');
    const selectedCount = selected.getAll('recipient').length;
    feedback.textContent = 'Checking the policies for your incident date…';
    try {
      await Shield.updateIssuedPolicies('GET');
      refresh();
      const claim = Shield.state.claims.find(record => record.id === id);
      if (!claim || claim.tickets?.length) return;
      const tickets = createTickets(claim, selected);
      if (tickets.length !== selectedCount) {
        render();
        revealClaimTarget(`${anchor(claim)}-submission`);
        notify('claim-list-feedback', 'The policy matches changed. Review the draft before submitting.');
        return;
      }
      if (!Shield.save()) throw new Error('The browser could not save your claim draft. Try again when storage is available.');

      const delivered = await delivery.sendTickets(claim, tickets);
      if (!delivered.length) throw new Error('The insurer could not be matched to a policy in effect on the incident date. Your draft is saved.');

      refresh();
      const draftIndex = Shield.state.claims.findIndex(record => record.id === id);
      const current = draftIndex < 0 ? claim : Shield.state.claims.splice(draftIndex, 1)[0];
      Shield.state.claims.push(current);
      current.tickets = delivered;
      current.status = 'Submitted';
      current.history.push({ date: today(), status: 'Submission tickets created' });
      const saved = Shield.save();
      if (activeFilter !== 'all') activeFilter = 'open';
      if (!matchesInsurer(current)) insurerFilter.value = '';
      render();
      revealClaimTarget(`${anchor(current)}-tickets`);
      notify('claim-list-feedback', `Ticket references · ${delivered.map(ticket => ticket.number).join(', ')}.`);
      deliveryFeedback(saved ? (delivered.length === tickets.length ? 'Tickets delivered to the selected insurers.'
        : 'Tickets delivered to the insurers with matching policies. Check the ticket list for recipients.')
        : 'The insurers received the tickets. This browser could not save the ticket references.');
    } catch (error) {
      feedback.textContent = error.message;
    } finally {
      button.disabled = false;
      submitting.delete(id);
    }
  }

  function claimInsurers(claim) {
    return (claim.tickets?.length ? claim.tickets : claim.packs).map(record => record.insurer).filter(Boolean);
  }

  function matchesInsurer(claim) {
    return !insurerFilter.value || claimInsurers(claim).some(name => ShieldDemoData.insurerKey(name) === insurerFilter.value);
  }

  function updateInsurerOptions() {
    const selected = insurerFilter.value;
    const names = new Map();
    for (const claim of Shield.state.claims) {
      for (const name of claimInsurers(claim)) {
        const key = ShieldDemoData.insurerKey(name);
        if (key && !names.has(key)) names.set(key, name.trim());
      }
    }
    insurerFilter.replaceChildren(new Option('All insurers', ''), ...[...names].sort((a, b) =>
      a[1].localeCompare(b[1])).map(([key, name]) => new Option(name, key)));
    insurerFilter.value = names.has(selected) ? selected : '';
  }

  function updateFilters() {
    const claims = Shield.state.claims.filter(matchesInsurer);
    const counts = { all: claims.length, draft: 0, open: 0, resolved: 0 };
    for (const claim of claims) counts[group(claim)] += 1;
    for (const button of filters.querySelectorAll('[data-claim-filter]')) {
      const status = button.dataset.claimFilter;
      button.setAttribute('aria-pressed', String(status === activeFilter));
      button.querySelector('strong').textContent = counts[status];
    }
  }

  function render() {
    const opened = [...list.querySelectorAll('details[open][id]')].map(disclosure => disclosure.id);
    const query = search.value.trim().toLowerCase();
    updateInsurerOptions();
    const claims = Shield.state.claims.filter(claim => {
      if (!matchesInsurer(claim) || (activeFilter !== 'all' && group(claim) !== activeFilter)) return false;
      if (!query) return true;
      const fields = [reference(claim), claim.category, claim.description,
        ...claim.packs.flatMap(pack => [pack.insurer, pack.policy]),
        ...(claim.tickets ?? []).flatMap(ticket => [ticket.number, ticket.insurer])];
      return fields.join(' ').toLowerCase().includes(query);
    });
    updateFilters();
    const filtered = query || insurerFilter.value || activeFilter !== 'all';
    notify('claim-results', `${claims.length} ${claims.length === 1 ? 'claim' : 'claims'} shown`);
    list.innerHTML = claims.length ? claims.reverse().map(renderClaim).join('') : `<div class="claim-queue-empty">
      <h3>${filtered ? 'No matching claims' : 'No claims yet'}</h3>
      <p>${filtered ? 'Try a different search, status or insurer.' : 'Report an incident to create your first claim draft.'}</p>
    </div>`;
    for (const id of opened) {
      const disclosure = document.getElementById(id);
      if (disclosure) disclosure.open = true;
    }
  }

  filters.addEventListener('click', event => {
    const button = event.target.closest('[data-claim-filter]');
    if (!button) return;
    activeFilter = button.dataset.claimFilter;
    notify('claim-list-feedback', '');
    refresh();
    render();
  });

  search.addEventListener('input', () => {
    refresh();
    render();
  });
  insurerFilter.addEventListener('change', () => {
    refresh();
    render();
  });

  function toggleIntake(open) {
    intakePanel.hidden = !open;
    report.setAttribute('aria-expanded', String(open));
    if (open) intake.elements.namedItem('category').focus();
  }

  report.addEventListener('click', () => toggleIntake(intakePanel.hidden));
  document.getElementById('cancel-incident').addEventListener('click', () => {
    toggleIntake(false);
    report.focus();
  });

  function revealClaimTarget(id) {
    const target = document.getElementById(id);
    if (!target || !list.contains(target)) return;
    target.closest('[data-claim]').open = true;
    target.closest('details').open = true;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'start' });
  }

  function revealHash() {
    const target = window.location.hash.slice(1);
    if (!target) return;
    if (!list.contains(document.getElementById(target)) && Shield.state.claims.some(claim =>
      target === anchor(claim) || target.startsWith(`${anchor(claim)}-`) ||
      claim.tickets?.some(ticket => target === `ticket-${ticket.number}`))) {
      activeFilter = 'all';
      search.value = '';
      insurerFilter.value = '';
      render();
    }
    revealClaimTarget(target);
  }

  intake.addEventListener('submit', async event => {
    event.preventDefault();
    const incident = Shield.formValues(intake);
    if (!incident.description) {
      notify('incident-feedback', 'Describe the fictional incident.');
      return;
    }

    const submit = intake.querySelector('[type="submit"]');
    submit.disabled = true;
    try {
      if (Shield.smeWorkspace) await Shield.updateIssuedPolicies('GET');
    } catch (error) {
      notify('incident-feedback', error.message);
      return;
    } finally {
      submit.disabled = false;
    }
    refresh();
    const { state } = Shield;
    const claim = {
      ...incident, id: Shield.uid(), number: state.nextClaimNumber, packs: matchingPacks(incident), status: 'Draft',
      history: [{ date: today(), status: 'Draft created' }]
    };
    state.claims.push(claim);
    state.nextClaimNumber += 1;
    Shield.save();
    intake.reset();
    intake.elements.namedItem('incidentDate').value = today();
    if (activeFilter !== 'all') activeFilter = 'draft';
    if (!matchesInsurer(claim)) insurerFilter.value = '';
    search.value = '';
    notify('incident-feedback', '');
    notify('claim-list-feedback', `${reference(claim)} draft saved.`);
    toggleIntake(false);
    render();
    revealClaimTarget(anchor(claim));
  });

  list.addEventListener('click', event => {
    const button = event.target.closest('[data-remove-claim]');
    if (!button) return;

    const { claim: id } = button.closest('[data-claim]').dataset;
    if (submitting.has(id)) return;
    refresh();
    const { state } = Shield;
    const index = state.claims.findIndex(claim => claim.id === id);
    if (index === -1) return;

    const number = reference(state.claims[index]);
    if (!window.confirm(`Remove ${number} and its checklists, document records, tickets, and status history from this browser?`)) return;

    state.claims.splice(index, 1);
    Shield.save();
    syncTickets();
    render();
    filters.querySelector('[aria-pressed="true"]').focus();
    notify('claim-list-feedback', `${number} removed.`);
  });

  list.addEventListener('change', event => {
    const { pack, item } = event.target.dataset;
    if (pack === undefined || item === undefined) return;
    const article = event.target.closest('[data-claim]');
    refresh();
    const claim = Shield.state.claims.find(claim => claim.id === article.dataset.claim);
    if (!claim) { render(); return; }
    claim.packs[pack].items[item].done = event.target.checked;
    Shield.save();
    updateSummary(article, claim);
    article.querySelector('[data-claim-feedback]').textContent = 'Checklist updated.';
  });

  list.addEventListener('submit', async event => {
    event.preventDefault();
    const article = event.target.closest('[data-claim]');
    refresh();
    const claim = Shield.state.claims.find(claim => claim.id === article.dataset.claim);
    if (!claim) { render(); return; }
    const feedback = article.querySelector('[data-claim-feedback]');
    if (event.target.matches('[data-expense-form]')) {
      return ClaimExpenses.save(event.target, article, claim, delivery, submitting);
    }
    if (event.target.matches('[data-submission-form]')) {
      if (!Shield.smeWorkspace || claim.tickets?.length || submitting.has(claim.id)) return;
      const form = event.target;
      const selected = new FormData(form);
      if (!claim.expenses?.length) {
        form.querySelector('[data-submission-feedback]').textContent = 'Save the claimed expenses before submitting.';
        article.querySelector('[data-expense-form] input')?.focus();
        return;
      }
      if (!selected.has('recipient')) {
        form.querySelector('[data-submission-feedback]').textContent = 'Select at least one insurer to create a submission ticket.';
        form.querySelector('[name="recipient"]').focus();
        return;
      }
      form.querySelector('button').disabled = true;
      submitting.add(claim.id);
      return delivery.enqueue(() => submitClaim(claim.id, form, selected));
    }
    if (event.target.matches('[data-document-response]')) {
      return ClaimEvidence.share(event.target, claim, feedback, delivery);
    }
    if (event.target.matches('[data-document-form]')) {
      return ClaimEvidence.record(event.target, claim, feedback);
    }

    const { status } = Shield.formValues(event.target);
    if (claim.tickets?.length || !statuses.includes(status)) return;
    if (status === claim.status) {
      feedback.textContent = 'Status is already up to date.';
      return;
    }
    claim.status = status;
    claim.history.push({ date: today(), status });
    Shield.save();
    if (activeFilter !== 'all' && group(claim) !== activeFilter) {
      render();
      filters.querySelector('[aria-pressed="true"]').focus();
      notify('claim-list-feedback', `${reference(claim)} status saved as ${statusLabel(status)}.`);
      return;
    }
    updateFilters();
    updateSummary(article, claim);
    updateSubmission(article, claim);
    const entry = document.createElement('li');
    entry.textContent = `${date(today())} · ${statusLabel(status)}`;
    article.querySelector('[data-claim-history]').prepend(entry);
    feedback.textContent = 'Manual status saved.';
  });

  refresh();
  render();
  syncTickets();
  window.addEventListener('focus', pollReviews);
  window.setInterval(pollReviews, 3000);
  window.addEventListener('hashchange', revealHash);
  revealHash();
})();

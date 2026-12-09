(() => {
  const { escape, money, date } = Shield;
  const options = Shield.insuranceOptions;
  const container = document.getElementById('payment-content');

  const selectedOptions = [...new Set(Shield.state.bundle)]
    .map(id => options.find(option => option.id === id))
    .filter(option => option && !Shield.isOptionPurchased(option));
  const renewalItems = ShieldRenewal.cartItems(Shield.state);
  const selected = [...selectedOptions, ...renewalItems];
  const checkoutSnapshot = () => JSON.stringify({
    bundle: Shield.state.bundle, renewalCart: Shield.state.renewalCart,
    policies: Shield.state.policies, business: Shield.state.reviewMonitor.business
  });
  const orderSnapshot = checkoutSnapshot();

  if (!selected.length) {
    container.innerHTML = `
      <section class="panel">
        <h2>No policies selected</h2>
        <p class="empty-state">Select at least one policy option before accessing the payment page.</p>
        <p><a class="button" href="./index.html">Return to insurance options</a></p>
      </section>`;
    window.location.replace('./index.html');
    return;
  }

  const { totalPremium } = Shield.summarizeBundle(selected);
  const workspace = Shield.smeWorkspace;
  const loginProfile = workspace?.businessProfile ?? Shield.state.profile ?? {};
  const defaultOrganisation = loginProfile.name || '';
  const defaultAddress = loginProfile.address || loginProfile.location || '';
  const defaultEmail = workspace?.accountEmail || loginProfile.email || '';

  container.innerHTML = `
    <div class="two-columns">
      <section class="panel" aria-labelledby="order-heading">
        <div class="section-row">
          <h2 id="order-heading">Bundle summary</h2>
          <a href="./index.html">Edit selection</a>
        </div>
        <ul class="plain-list">
          ${selected.map(option => `
            <li>
              <div class="section-row">
                <strong>${escape(option.name)}</strong>
                <strong>${money(option.premium)} / year</strong>
              </div>
              <p>${escape(option.providers)}</p>
              ${option.renewalItem ? `<p>${option.renewalItem.offer.updateTiming === 'now' ? 'Requested coverage (subject to insurer approval)' : 'Renewal coverage'}: ${money(option.covers[0][2])} · ${option.renewalItem.offer.updateTiming === 'now' ? 'Effective date: awaiting insurer confirmation' : 'Effective date: ' + date(option.renewalItem.offer.start) + ' · Proposed expiry: ' + date(option.renewalItem.offer.renewal)} · ${option.renewalItem.choice === 'adjusted' ? 'Recommended adjustment' : 'Existing coverage'}</p>${(option.renewalItem.choice === 'adjusted' ? option.renewalItem.offer.adjusted : option.renewalItem.offer.existing).gaps.length ? '<p class="badge warning">Coverage gaps remain; acknowledged during renewal review.</p>' : ''}` : ''}
            </li>`).join('')}
        </ul>
        ${Shield.renderBundleSummary(selected)}
      </section>
      <section class="panel" aria-labelledby="checkout-heading">
        <h2 id="checkout-heading">Fictional payment details</h2>
        ${(defaultOrganisation || defaultAddress)
          ? '<p>Organisation and billing details have been pre-filled from your account profile.</p>'
          : ''}
        <form id="payment-form">
          <label>Payment method
            <select name="method" required>
              <option>Corporate card</option>
              <option>PayNow Corporate</option>
              <option>GIRO</option>
            </select>
          </label>
          <label>Card number (fictional)
            <input name="cardNumber" type="text" inputmode="numeric" autocomplete="off" required minlength="13" maxlength="23" placeholder="0000 0000 0000 0000">
          </label>
          <label>Billing organisation
            <input name="organisation" required maxlength="100" value="${escape(defaultOrganisation)}">
          </label>
          <label>Billing address
            <textarea name="billingAddress" rows="2" required maxlength="300" placeholder="Registered business or billing address">${escape(defaultAddress)}</textarea>
          </label>
          <label>Billing email (fictional)
            <input name="email" type="email" required maxlength="120" value="${escape(defaultEmail)}" placeholder="finance@example.test">
          </label>
          <label class="checkbox">
            <input type="checkbox" name="confirm" required>
            I understand this checkout uses fictional payment information.
          </label>
          <p class="feedback" id="payment-feedback" role="status"></p>
          <div class="actions">
            <button type="submit">Record sample payment (${money(totalPremium)})</button>
            <a class="button secondary" href="./index.html">Back to options</a>
          </div>
        </form>
      </section>
    </div>`;

  window.addEventListener('shield:bundle-updated', () => {
    const remaining = [...new Set(Shield.state.bundle)]
      .map(id => options.find(option => option.id === id))
      .filter(option => option && !Shield.isOptionPurchased(option));
    if (!remaining.length && !ShieldRenewal.cartItems(Shield.state).length) {
      window.location.replace('./index.html');
    } else {
      window.location.reload();
    }
  });

  const form = document.getElementById('payment-form');
  const submit = form.querySelector('[type="submit"]');
  let paid = false;

  async function autofillFromSession() {
    if (typeof fetch !== 'function') return;
    try {
      const sessionUrl = globalThis.ShieldShell?.accountPath
        ? ShieldShell.accountPath('/api/auth/session')
        : '/api/auth/session';
      const response = await fetch(sessionUrl);
      if (!response.ok) return;
      const account = await response.json();
      if (account?.role !== 'sme') return;

      const emailField = form.elements.namedItem('email');
      const orgField = form.elements.namedItem('organisation');
      if (emailField && !emailField.value && account.email) {
        emailField.value = account.email;
      }
      if (orgField && !orgField.value && account.displayName) {
        orgField.value = account.displayName;
      }
    } catch {
      // Static preview or offline session; synchronous profile defaults remain in place.
    }
  }
  autofillFromSession();

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (paid || submit.disabled) return;
    const { method, cardNumber, organisation, billingAddress, email, confirm } = Shield.formValues(form);
    const cardLength = cardNumber.replace(/\s+/g, '').length;
    if (!organisation || !billingAddress || !email || confirm !== 'on') {
      Shield.notify('payment-feedback', 'Complete the sample billing details and confirm the checkout notice.');
      return;
    }
    if (cardLength < 13 || cardLength > 19) {
      Shield.notify('payment-feedback', 'Enter a card number between 13 and 19 characters.');
      return;
    }

    const reference = `PAY-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    let renewed;
    let beforeUncovered;
    submit.disabled = true;
    Shield.notify('payment-feedback', 'Recording your policy selections…');
    try {
      if (workspace && renewalItems.length) await Shield.updateIssuedPolicies('GET');
      Shield.refresh();
      if (checkoutSnapshot() !== orderSnapshot) {
        throw new Error('Your cart, policies or business information changed. Reload checkout; review stale renewals again if needed.');
      }
      const renewalState = { ...Shield.state };
      renewed = renewalItems.length ? ShieldRenewal.completeCart(renewalState, reference) : [];
      beforeUncovered = new Map(Shield.state.gaps.map(gap => [gap.id,
        Shield.gapExposure(gap, Shield.state.gaps, renewalState.policies).uncovered]));

      if (workspace && selectedOptions.length) {
        await Shield.updateIssuedPolicies('POST', { optionIds: selectedOptions.map(option => option.id) });
      }
      if (renewed.length) {
        Shield.state.reviewMonitor = renewalState.reviewMonitor;
        Shield.state.renewalCart = renewalState.renewalCart;
        Shield.state.policies = ShieldRenewal.applySimulatedTerms(Shield.state.policies, renewalState.reviewMonitor.renewalHistory);
      }
    } catch (error) {
      Shield.notify('payment-feedback', error.message);
      return;
    } finally {
      submit.disabled = false;
    }

    if (!workspace) {
      const startsOn = ShieldDemoData.dateFromToday();
      const renewal = ShieldDemoData.dateFromToday(365);
      for (const option of selectedOptions) {
        for (const [risk, cover, limit, insurer] of option.covers) {
          Shield.state.policies.push({
            id: Shield.uid(), optionId: option.id, name: `${option.name} — ${cover}`,
            insurer, category: risk, limit, startsOn, renewal, source: 'Sample bundle checkout',
            clauses: [...option.clauses], exclusions: option.exclusions
          });
        }
      }
    }

    const today = ShieldDemoData.dateFromToday();
    for (const gap of Shield.state.gaps) {
      const previous = beforeUncovered.get(gap.id) ?? 0;
      const current = Shield.gapExposure(gap);
      if (current.uncovered >= previous) continue;
      const appliedNames = current.applied.map(({ policy }) => policy.name).join(', ');
      if (current.uncovered === 0) {
        gap.status = 'Verified addressed';
        gap.policyId = current.policy?.id ?? '';
        gap.history.push({ date: today, message: `Covered by purchased policy (${appliedNames})` });
      } else {
        if (gap.status === 'Open') gap.status = 'In review';
        gap.history.push({ date: today, message: `Partially covered by purchased policy (${money(previous - current.uncovered)} applied via ${appliedNames})` });
      }
    }

    Shield.state.bundle = [];
    if (renewed.length) {
      const monitor = ShieldReview.init(Shield.state);
      const assessment = ShieldReview.assess(Shield.state, monitor.business, []);
      ShieldReview.syncGapNotifications(Shield.state, assessment);
      monitor.assessment = { ...monitor.assessment, ...assessment };
    }
    const stored = Shield.save();
    paid = true;
    const updateOutcomes = renewed.filter(record => record.updateTiming).map(record => ({
      record,
      title: record.updateTiming === 'renewal' ? 'Renewal Scheduled' : 'Endorsement Request Submitted',
      message: record.updateTiming === 'renewal'
        ? (record.choice === 'existing' ? 'Your policy will renew with your existing coverage when your current policy expires.' : 'Your policy will renew with the updated coverage when your current policy expires.')
        : 'Your request has been submitted for insurer review. We’ll confirm when your updated coverage takes effect.'
    }));
    const singleUpdate = selected.length === 1 && updateOutcomes.length === 1;
    const legacyRenewals = renewed.filter(record => !record.updateTiming);

    container.innerHTML = `
      <section class="panel" aria-live="polite">
        <div class="section-row">
          <h2>${singleUpdate ? escape(updateOutcomes[0].title) : 'Payment record created'}</h2>
          <span class="badge">${escape(reference)}</span>
        </div>
        <p>Sample payment of <strong>${money(totalPremium)}</strong> via <strong>${escape(method)}</strong> on ${date(today)} for <strong>${escape(organisation)}</strong> (${escape(email)}).</p>
        <p><strong>Billing address:</strong> ${escape(billingAddress)}</p>
        ${selectedOptions.length ? '<p>The selected fictional cover items have been added to your policy records and applied against your coverage gaps.</p>' : ''}
        ${workspace && selectedOptions.length ? '<p>Each insurer can see the cover it issued in its policy records.</p>' : ''}
        ${updateOutcomes.map(({ record, title, message }) => `${singleUpdate ? '' : '<h3>' + escape(title) + ' — ' + escape(record.policyName) + '</h3>'}<p>${escape(message)}</p>${record.updateTiming === 'renewal' && record.effectiveDate ? '<p>Renewal effective date: <strong>' + date(record.effectiveDate) + '</strong></p>' : ''}`).join('')}
        ${legacyRenewals.length ? `<p>${legacyRenewals.length} simulated renewal(s) completed. Existing policy records have been updated and renewal history saved with reference ${escape(reference)}.</p>` : ''}
        ${renewed.length ? '<a class="button" href="../review-renewal/index.html#renewal-history">View renewal history</a>' : ''}
        ${stored ? '' : '<p class="badge warning">Browser storage is unavailable. This sample payment and policy updates may be lost when you leave.</p>'}
        <div class="actions">
          <a class="button" href="../policies-gaps/policies.html">Review policies &amp; gaps</a>
          <a class="button secondary" href="./index.html">Back to insurance options</a>
        </div>
      </section>`;
  });
})();

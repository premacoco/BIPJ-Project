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
  const defaultUen = loginProfile.uen || '';
  const defaultAddress = loginProfile.address || loginProfile.location || '';
  const defaultEmail = workspace?.accountEmail || loginProfile.email || '';
  const defaultQrReference = `SGQR-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

  function renderSampleQrSvg(seed) {
    const size = 21;
    let hash = 2166136261;
    for (let i = 0; i < seed.length; i += 1) {
      hash ^= seed.charCodeAt(i);
      hash = Math.imul(hash, 16777619) >>> 0;
    }
    const inFinder = (r, c, r0, c0) => r >= r0 && r < r0 + 7 && c >= c0 && c < c0 + 7;
    const finderDark = (r, c, r0, c0) => {
      const dr = r - r0;
      const dc = c - c0;
      return dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4);
    };
    let path = '';
    for (let r = 0; r < size; r += 1) {
      for (let c = 0; c < size; c += 1) {
        let dark = false;
        if (inFinder(r, c, 0, 0)) dark = finderDark(r, c, 0, 0);
        else if (inFinder(r, c, 0, 14)) dark = finderDark(r, c, 0, 14);
        else if (inFinder(r, c, 14, 0)) dark = finderDark(r, c, 14, 0);
        else if ((r === 7 && (c <= 7 || c >= 13)) || (c === 7 && (r <= 7 || r >= 13)) ||
                 (r === 13 && c <= 7) || (c === 13 && r <= 7)) {
          dark = false;
        } else if (r === 6 || c === 6) {
          dark = (r + c) % 2 === 0;
        } else if (r === 13 && c === 8) {
          dark = true;
        } else {
          const cellHash = Math.imul(hash ^ ((r * 31 + c) * 2654435761), 2246822519) >>> 0;
          dark = ((cellHash >>> 3) & 1) === 1;
        }
        if (dark) path += `M${c + 2} ${r + 2}h1v1h-1z`;
      }
    }
    return `<svg class="qr-code-svg" viewBox="0 0 25 25" role="img" aria-label="Sample QR payment code">` +
      `<rect width="25" height="25" rx="1.2" fill="#ffffff"/>` +
      `<path d="${path}" fill="#102e37"/>` +
      `</svg>`;
  }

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
              <option value="Corporate card">Corporate card</option>
              <option value="QR code payment">QR code payment</option>
              <option value="GIRO">GIRO</option>
            </select>
          </label>
          <div class="method-fields" data-method-fields="Corporate card">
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
          </div>
          <div class="method-fields" data-method-fields="QR code payment" hidden>
            <div class="qr-payment-box">
              <div class="qr-code-frame" data-qr-svg>
                ${renderSampleQrSvg(`${defaultQrReference}:${totalPremium}`)}
              </div>
              <div class="qr-meta">
                <span class="badge">Sample QR payment</span>
                <strong>SME SHIELD AI PTE. LTD.</strong>
                <p class="qr-amount">Amount due: <strong>${money(totalPremium)}</strong></p>
                <p>Sample UEN: <strong>202601234K</strong> · Ref: <strong data-qr-ref-preview>${escape(defaultQrReference)}</strong></p>
                <p class="qr-hint">Scan this sample QR code with your corporate banking app, then confirm the fictional transaction reference below.</p>
              </div>
            </div>
            <label>QR transaction reference (fictional)
              <input name="qrReference" required maxlength="40" value="${escape(defaultQrReference)}" placeholder="e.g. SGQR-8F4K2M" disabled>
            </label>
            <label>Billing organisation
              <input name="organisation" required maxlength="100" value="${escape(defaultOrganisation)}" disabled>
            </label>
            <label>Billing address
              <textarea name="billingAddress" rows="2" required maxlength="300" placeholder="Registered business or billing address" disabled>${escape(defaultAddress)}</textarea>
            </label>
            <label>Billing email (fictional)
              <input name="email" type="email" required maxlength="120" value="${escape(defaultEmail)}" placeholder="finance@example.test" disabled>
            </label>
          </div>
          <div class="method-fields" data-method-fields="GIRO" hidden>
            <div class="giro-mandate-note">
              <span class="badge">Sample GIRO Direct Debit</span>
              <p>Set up a fictional Interbank GIRO arrangement with <strong>SME SHIELD AI PTE. LTD.</strong> for automatic premium deduction.</p>
            </div>
            <div class="form-grid">
              <label>Bank name
                <select name="giroBank" required disabled>
                  <option value="">Select corporate bank</option>
                  <option value="DBS / POSB">DBS / POSB</option>
                  <option value="OCBC Bank">OCBC Bank</option>
                  <option value="United Overseas Bank (UOB)">United Overseas Bank (UOB)</option>
                  <option value="Standard Chartered Bank">Standard Chartered Bank</option>
                  <option value="Maybank Singapore">Maybank Singapore</option>
                  <option value="HSBC Singapore">HSBC Singapore</option>
                </select>
              </label>
              <label>Bank account number (fictional)
                <input name="giroAccountNumber" type="text" inputmode="numeric" autocomplete="off" required minlength="7" maxlength="20" placeholder="001-234567-8" disabled>
              </label>
            </div>
            <div class="form-grid">
              <label>Bank account holder name
                <input name="giroAccountHolder" required maxlength="100" value="${escape(defaultOrganisation)}" placeholder="Registered company name" disabled>
              </label>
              <label>Business UEN / entity reference
                <input name="giroUen" required maxlength="30" value="${escape(defaultUen)}" placeholder="e.g. 202412345K" disabled>
              </label>
            </div>
            <label>Deduction frequency
              <select name="giroFrequency" required disabled>
                <option value="Annual deduction">Annual deduction (${money(totalPremium)} / year)</option>
                <option value="Monthly instalments">Monthly instalments (12 × ${money(Math.ceil(totalPremium / 12))})</option>
              </select>
            </label>
            <label>Account holder registered address
              <textarea name="giroAddress" rows="2" required maxlength="300" placeholder="Registered business address on bank mandate" disabled>${escape(defaultAddress)}</textarea>
            </label>
            <label>GIRO deduction advice email (fictional)
              <input name="giroEmail" type="email" required maxlength="120" value="${escape(defaultEmail)}" placeholder="finance@example.test" disabled>
            </label>
            <label class="checkbox">
              <input type="checkbox" name="giroAuthorise" required disabled>
              I authorise sample GIRO direct debit deductions from the nominated corporate bank account.
            </label>
          </div>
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
  const queryAll = selector => (typeof form.querySelectorAll === 'function' ? [...form.querySelectorAll(selector)] : []);
  const methodSelect = form.elements.namedItem('method');
  let paid = false;

  function syncPaymentMethodFields(clearFeedback = false) {
    const activeMethod = methodSelect?.value || 'Corporate card';
    for (const section of queryAll('[data-method-fields]')) {
      const isActive = section.dataset.methodFields === activeMethod;
      section.hidden = !isActive;
      const controls = typeof section.querySelectorAll === 'function'
        ? section.querySelectorAll('input, select, textarea')
        : [];
      for (const control of controls) {
        control.disabled = !isActive;
      }
    }
    if ('textContent' in submit) {
      submit.textContent = activeMethod === 'GIRO'
        ? `Record sample GIRO arrangement (${money(totalPremium)})`
        : `Record sample payment (${money(totalPremium)})`;
    }
    if (clearFeedback) {
      const feedbackEl = document.getElementById('payment-feedback');
      if (feedbackEl && 'textContent' in feedbackEl) feedbackEl.textContent = '';
    }
  }
  syncPaymentMethodFields();
  methodSelect?.addEventListener?.('change', () => syncPaymentMethodFields(true));

  const qrRefInput = queryAll('input[name="qrReference"]')[0];
  const qrRefPreview = queryAll('[data-qr-ref-preview]')[0];
  const qrSvgWrap = queryAll('[data-qr-svg]')[0];
  qrRefInput?.addEventListener?.('input', () => {
    const nextRef = qrRefInput.value.trim() || defaultQrReference;
    if (qrRefPreview) qrRefPreview.textContent = nextRef;
    if (qrSvgWrap) qrSvgWrap.innerHTML = renderSampleQrSvg(`${nextRef}:${totalPremium}`);
  });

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

      const emailFields = queryAll('input[name="email"], input[name="giroEmail"]');
      const orgFields = queryAll('input[name="organisation"], input[name="giroAccountHolder"]');
      for (const field of emailFields) {
        if (!field.value && account.email) field.value = account.email;
      }
      for (const field of orgFields) {
        if (!field.value && account.displayName) field.value = account.displayName;
      }
    } catch {
      // Static preview or offline session; synchronous profile defaults remain in place.
    }
  }
  autofillFromSession();

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (paid || submit.disabled) return;
    const values = Shield.formValues(form);
    const method = values.method || 'Corporate card';
    if (!['Corporate card', 'QR code payment', 'GIRO'].includes(method)) {
      Shield.notify('payment-feedback', 'Select a valid sample payment method.');
      return;
    }
    const isGiro = method === 'GIRO';
    const isQr = method === 'QR code payment';
    const payerOrganisation = isGiro ? (values.giroAccountHolder || '') : (values.organisation || '');
    const payerAddress = isGiro ? (values.giroAddress || '') : (values.billingAddress || '');
    const payerEmail = isGiro ? (values.giroEmail || '') : (values.email || '');

    if (!payerOrganisation || !payerAddress || !payerEmail || values.confirm !== 'on') {
      Shield.notify('payment-feedback', isGiro
        ? 'Complete all sample GIRO account details and confirm the checkout notice.'
        : 'Complete the sample billing details and confirm the checkout notice.');
      return;
    }
    if (method === 'Corporate card') {
      const cardLength = (values.cardNumber || '').replace(/\s+/g, '').length;
      if (cardLength < 13 || cardLength > 19) {
        Shield.notify('payment-feedback', 'Enter a card number between 13 and 19 characters.');
        return;
      }
    } else if (isQr) {
      const qrReference = (values.qrReference || '').trim();
      if (qrReference.length < 4) {
        Shield.notify('payment-feedback', 'Enter a fictional QR transaction reference (at least 4 characters).');
        return;
      }
    } else if (isGiro) {
      const giroDigits = (values.giroAccountNumber || '').replace(/[\s-]+/g, '');
      if (!values.giroBank || !values.giroUen || !values.giroFrequency) {
        Shield.notify('payment-feedback', 'Select a GIRO bank, enter your business UEN and choose a deduction frequency.');
        return;
      }
      if (!/^\d{7,16}$/.test(giroDigits)) {
        Shield.notify('payment-feedback', 'Enter a fictional bank account number between 7 and 16 digits.');
        return;
      }
      if (values.giroAuthorise !== 'on') {
        Shield.notify('payment-feedback', 'Authorise the sample GIRO direct debit mandate to proceed.');
        return;
      }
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

    const maskedGiroAccount = isGiro
      ? `•••• ${(values.giroAccountNumber || '').replace(/[\s-]+/g, '').slice(-4)}`
      : '';

    container.innerHTML = `
      <section class="panel" aria-live="polite">
        <div class="section-row">
          <h2>${singleUpdate ? escape(updateOutcomes[0].title) : 'Payment record created'}</h2>
          <span class="badge">${escape(reference)}</span>
        </div>
        <p>Sample payment of <strong>${money(totalPremium)}</strong> via <strong>${escape(method)}</strong> on ${date(today)} for <strong>${escape(payerOrganisation)}</strong> (${escape(payerEmail)}).</p>
        ${isQr ? `<p><strong>QR transaction reference:</strong> ${escape(values.qrReference.trim())}</p>` : ''}
        ${isGiro ? `<p><strong>GIRO mandate:</strong> ${escape(values.giroBank)} (${escape(maskedGiroAccount)}) · UEN ${escape(values.giroUen)} · ${escape(values.giroFrequency)}</p>` : ''}
        <p><strong>${isGiro ? 'Registered address' : 'Billing address'}:</strong> ${escape(payerAddress)}</p>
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

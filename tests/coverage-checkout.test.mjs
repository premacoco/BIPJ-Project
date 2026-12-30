import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { webcrypto } from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';

// Exercise the existing checkout controller with real renewal/policy rules.
function checkout(timing, { workspace = false, fail = false, choice = 'adjusted' } = {}) {
  const content = { innerHTML: '' };
  const button = { disabled: false };
  const form = { elements: { namedItem: () => null }, querySelector: () => button,
    addEventListener(type, handler) { this[type] = handler; } };
  const feedback = [];
  const context = { Date, Intl, crypto: webcrypto,
    document: { getElementById: id => id === 'payment-content' ? content : form },
    addEventListener() {}, location: { replace() {}, reload() {} } };
  context.window = context;
  const read = path => readFileSync(new URL('../frontend/' + path, import.meta.url), 'utf8');
  for (const path of ['shared/demo-data.js', 'shared/review-monitor.js', 'features/review-renewal/renewal.js']) {
    runInNewContext(read(path), context);
  }
  const state = context.ShieldDemoData.create();
  context.ShieldReview.init(state).business.equipment = 200000;
  state.bundle = [];
  // Gap updates work even when renewal is more than 45 days away.
  state.policies[0].renewal = context.ShieldDemoData.dateFromToday(120);
  const original = JSON.stringify(state.policies);
  context.ShieldRenewal.addToCart(state,
    context.ShieldRenewal.quote(state, 'policy-1', undefined, timing), choice, true);
  const values = { method: 'Corporate card', cardNumber: '0000000000000000', organisation: 'Sample SME',
    billingAddress: 'Sample address', email: 'owner@example.test', confirm: 'on' };
  context.Shield = { state, insuranceOptions: [], smeWorkspace: workspace ? {} : null,
    escape: value => String(value ?? ''), money: value => '$' + value, date: value => value,
    summarizeBundle: selected => ({ totalPremium: selected.reduce((sum, item) => sum + item.premium, 0) }),
    renderBundleSummary: () => '', formValues: () => values, refresh() {}, save: () => true,
    notify: (id, message) => feedback.push(message), gapExposure: () => ({ uncovered: 0 }),
    async updateIssuedPolicies() { if (fail) throw new Error('Checkout failed'); } };
  runInNewContext(read('features/insurance-options/payment.js'), context);
  return { state, context, content, feedback, values, original,
    submit: () => form.submit({ preventDefault() {} }) };
}

test('successful renewal checkout schedules the chosen coverage until the expiry date', async () => {
  for (const workspace of [false, true]) {
    const f = checkout('renewal', { workspace });
    await f.submit();
    const record = f.state.reviewMonitor.renewalHistory[0];
    assert.match(f.content.innerHTML, /<h2>Renewal Scheduled<\/h2>/);
    assert.match(f.content.innerHTML, /Your policy will renew with the updated coverage when your current policy expires\./);
    assert.ok(f.content.innerHTML.includes(record.effectiveDate));
    assert.equal(JSON.stringify(f.state.policies), f.original);
    const before = f.context.ShieldRenewal.applySimulatedTerms(f.state.policies, [record], f.context.ShieldDemoData.dateFromToday(119));
    assert.equal(before[0].limit, 150000);
    const effective = f.context.ShieldRenewal.applySimulatedTerms(f.state.policies, [record], record.effectiveDate);
    assert.equal(effective[0].limit, record.limit);
    assert.equal(effective[0].renewal, record.renewal);
    assert.equal(f.state.renewalCart.length, 0);
    await f.submit();
    assert.equal(f.state.reviewMonitor.renewalHistory.length, 1);
  }
});

test('successful immediate update submits a request without claiming approval or applying cover', async () => {
  const f = checkout('now', { workspace: true });
  await f.submit();
  assert.match(f.content.innerHTML, /<h2>Endorsement Request Submitted<\/h2>/);
  assert.match(f.content.innerHTML, /Your request has been submitted for insurer review. We’ll confirm when your updated coverage takes effect\./);
  assert.doesNotMatch(f.content.innerHTML, /Mid-Term Endorsement Confirmed|Renewal Scheduled|renewal\(s\) completed/);
  const record = f.state.reviewMonitor.renewalHistory[0];
  assert.equal(record.updateTiming, 'now');
  assert.equal(record.status, 'requested');
  assert.equal(record.effectiveDate, undefined);
  assert.equal(JSON.stringify(f.state.policies), f.original);
  assert.equal(JSON.stringify(f.context.ShieldRenewal.applySimulatedTerms(f.state.policies, [record], '2099-01-01')), f.original);
});

test('existing coverage choice completes scheduled renewal and retains its limit', async () => {
  const f = checkout('renewal', { choice: 'existing' });
  await f.submit();
  const record = f.state.reviewMonitor.renewalHistory[0];
  assert.equal(record.choice, 'existing');
  assert.equal(record.limit, record.previousLimit);
  assert.equal(record.status, 'scheduled');
  assert.match(f.content.innerHTML, /<h2>Renewal Scheduled<\/h2>/);
  assert.match(f.content.innerHTML, /Your policy will renew with your existing coverage/);
  assert.equal(JSON.stringify(f.state.policies), f.original);
});

for (const timing of ['renewal', 'now']) {
  test(`${timing}: failed, invalid, stale and abandoned checkout show no success`, async () => {
    for (const outcome of ['failed', 'invalid', 'stale', 'abandoned']) {
      const f = checkout(timing, { workspace: true, fail: outcome === 'failed' });
      if (outcome === 'invalid') f.values.confirm = '';
      if (outcome === 'stale') f.state.reviewMonitor.business.equipment += 1;
      if (outcome !== 'abandoned') await f.submit();
      assert.doesNotMatch(f.content.innerHTML, /Renewal Scheduled|Endorsement Request Submitted|Mid-Term Endorsement Confirmed/);
      assert.equal(JSON.stringify(f.state.policies), f.original);
      assert.equal(f.state.reviewMonitor.renewalHistory, undefined);
      assert.equal(f.state.renewalCart.length, 1);
    }
  });
}

function bundleCheckout() {
  const content = { innerHTML: '' };
  const feedbackEl = { textContent: '' };
  const button = { disabled: false, textContent: '' };
  const methodListeners = {};
  const methodSelect = {
    value: 'Corporate card',
    addEventListener(type, handler) { methodListeners[type] = handler; }
  };
  const makeSection = (method, hidden) => {
    const controls = [{ disabled: hidden }, { disabled: hidden }];
    return {
      dataset: { methodFields: method },
      hidden,
      controls,
      querySelectorAll: () => controls
    };
  };
  const sections = [
    makeSection('Corporate card', false),
    makeSection('QR code payment', true),
    makeSection('GIRO', true)
  ];
  const form = {
    elements: { namedItem: name => (name === 'method' ? methodSelect : null) },
    querySelector: () => button,
    querySelectorAll: selector => (selector === '[data-method-fields]' ? sections : []),
    addEventListener(type, handler) { this[type] = handler; }
  };
  const feedback = [];
  const context = {
    Date, Intl, crypto: webcrypto,
    document: {
      getElementById: id => {
        if (id === 'payment-content') return content;
        if (id === 'payment-feedback') return feedbackEl;
        return form;
      }
    },
    addEventListener() {}, location: { replace() {}, reload() {} }
  };
  context.window = context;
  const read = path => readFileSync(new URL('../frontend/' + path, import.meta.url), 'utf8');
  for (const path of ['shared/demo-data.js', 'shared/review-monitor.js', 'features/review-renewal/renewal.js']) {
    runInNewContext(read(path), context);
  }
  const state = context.ShieldDemoData.create();
  context.ShieldReview.init(state);
  const option = context.ShieldDemoData.insuranceOptions[0];
  state.bundle = [option.id];
  let values = {};
  context.Shield = {
    state,
    insuranceOptions: context.ShieldDemoData.insuranceOptions,
    smeWorkspace: null,
    isOptionPurchased: () => false,
    uid: () => webcrypto.randomUUID(),
    escape: value => String(value ?? ''),
    money: value => '$' + value,
    date: value => value,
    summarizeBundle: selected => ({ totalPremium: selected.reduce((sum, item) => sum + item.premium, 0) }),
    renderBundleSummary: () => '',
    formValues: () => values,
    refresh() {},
    save: () => true,
    notify: (id, message) => {
      feedbackEl.textContent = message;
      feedback.push(message);
    },
    gapExposure: () => ({ uncovered: 0, applied: [] })
  };
  runInNewContext(read('features/insurance-options/payment.js'), context);
  return {
    state, content, button, sections, methodSelect, feedback, feedbackEl,
    setValues(next) { values = next; },
    changeMethod(next) {
      methodSelect.value = next;
      methodListeners.change?.();
    },
    submit: () => form.submit({ preventDefault() {} })
  };
}

test('checkout markup replaces PayNow Corporate with QR code payment and renders GIRO fields', () => {
  const f = bundleCheckout();
  assert.doesNotMatch(f.content.innerHTML, /PayNow Corporate/);
  assert.match(f.content.innerHTML, /<option value="QR code payment">QR code payment<\/option>/);
  assert.match(f.content.innerHTML, /class="qr-code-svg"/);
  assert.match(f.content.innerHTML, /name="qrReference"/);
  assert.match(f.content.innerHTML, /name="giroBank"/);
  assert.match(f.content.innerHTML, /name="giroAccountNumber"/);
  assert.match(f.content.innerHTML, /name="giroAccountHolder"[^>]*value="Meridian Goods"/);
  assert.match(f.content.innerHTML, /name="giroUen"[^>]*value="SAMPLE-001"/);
  assert.match(f.content.innerHTML, /name="giroFrequency"/);
  assert.match(f.content.innerHTML, /name="giroAuthorise"/);

  assert.equal(f.sections[0].hidden, false);
  assert.equal(f.sections[1].hidden, true);
  assert.equal(f.sections[2].hidden, true);

  f.changeMethod('QR code payment');
  assert.equal(f.sections[0].hidden, true);
  assert.equal(f.sections[0].controls.every(control => control.disabled), true);
  assert.equal(f.sections[1].hidden, false);
  assert.equal(f.sections[1].controls.every(control => !control.disabled), true);
  assert.equal(f.sections[2].hidden, true);

  f.changeMethod('GIRO');
  assert.equal(f.sections[1].hidden, true);
  assert.equal(f.sections[2].hidden, false);
  assert.equal(f.sections[2].controls.every(control => !control.disabled), true);
  assert.match(f.button.textContent, /Record sample GIRO arrangement/);
});

test('QR code payment validates transaction reference and completes checkout without card number', async () => {
  const f = bundleCheckout();
  const initialCount = f.state.policies.length;
  f.changeMethod('QR code payment');

  f.setValues({
    method: 'QR code payment',
    qrReference: 'AB',
    organisation: 'Meridian Goods',
    billingAddress: '10 Anson Road, Singapore 079903',
    email: 'finance@meridian.test',
    confirm: 'on'
  });
  await f.submit();
  assert.equal(f.state.policies.length, initialCount);
  assert.match(f.feedback.at(-1), /QR transaction reference/);

  f.setValues({
    method: 'QR code payment',
    qrReference: 'SGQR-9X4K2P',
    organisation: 'Meridian Goods',
    billingAddress: '10 Anson Road, Singapore 079903',
    email: 'finance@meridian.test',
    confirm: 'on'
  });
  await f.submit();
  assert.ok(f.state.policies.length > initialCount);
  assert.equal(f.state.bundle.length, 0);
  assert.match(f.content.innerHTML, /<h2>Payment record created<\/h2>/);
  assert.match(f.content.innerHTML, /via <strong>QR code payment<\/strong>/);
  assert.match(f.content.innerHTML, /<strong>QR transaction reference:<\/strong> SGQR-9X4K2P/);
});

test('GIRO validates direct debit fields and completes checkout with masked account mandate', async () => {
  const f = bundleCheckout();
  const initialCount = f.state.policies.length;
  f.changeMethod('GIRO');

  const validGiro = {
    method: 'GIRO',
    giroBank: 'DBS / POSB',
    giroAccountNumber: '001-234567-8',
    giroAccountHolder: 'Meridian Goods',
    giroUen: 'SAMPLE-001',
    giroFrequency: 'Annual deduction',
    giroAddress: '10 Anson Road, Singapore 079903',
    giroEmail: 'finance@meridian.test',
    giroAuthorise: 'on',
    confirm: 'on'
  };

  f.setValues({ ...validGiro, giroAccountNumber: '12345' });
  await f.submit();
  assert.equal(f.state.policies.length, initialCount);
  assert.match(f.feedback.at(-1), /bank account number between 7 and 16 digits/);

  f.setValues({ ...validGiro, giroAuthorise: '' });
  await f.submit();
  assert.equal(f.state.policies.length, initialCount);
  assert.match(f.feedback.at(-1), /Authorise the sample GIRO direct debit mandate/);

  f.setValues(validGiro);
  await f.submit();
  assert.ok(f.state.policies.length > initialCount);
  assert.equal(f.state.bundle.length, 0);
  assert.match(f.content.innerHTML, /<h2>Payment record created<\/h2>/);
  assert.match(f.content.innerHTML, /via <strong>GIRO<\/strong>/);
  assert.match(f.content.innerHTML, /DBS \/ POSB \(•••• 5678\) · UEN SAMPLE-001 · Annual deduction/);
  assert.match(f.content.innerHTML, /<strong>Registered address:<\/strong> 10 Anson Road, Singapore 079903/);
});

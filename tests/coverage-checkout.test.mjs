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

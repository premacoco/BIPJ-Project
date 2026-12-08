import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { webcrypto } from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';

const context = { crypto: webcrypto, Date, Intl };
context.window = context;
for (const file of ['frontend/shared/demo-data.js', 'frontend/shared/review-monitor.js', 'frontend/features/review-renewal/renewal.js']) {
  runInNewContext(readFileSync(new URL('../' + file, import.meta.url), 'utf8'), context);
}
const R = context.ShieldReview;
const renewal = context.ShieldRenewal;
test('without a gap renewal is recommended only at the 45-day boundary or earlier expiry', () => {
  const state = context.ShieldDemoData.create();
  R.init(state);
  const on = context.ShieldDemoData.dateFromToday();
  const expiry = days => {
    const value = new Date(`${on}T00:00:00Z`);
    value.setUTCDate(value.getUTCDate() + days);
    return value.toISOString().slice(0, 10);
  };
  const policy = state.policies[0];
  policy.renewal = expiry(46);
  assert.equal(renewal.recommend(state, on).assessment.gaps.length, 0);
  assert.equal(renewal.recommend(state, on).policies.some(item => item.policy.id === policy.id), false);
  assert.throws(() => renewal.quote(state, policy.id, on), /not due/);
  for (const days of [45, 0]) {
    policy.renewal = expiry(days);
    const item = renewal.recommend(state, on).policies.find(item => item.policy.id === policy.id);
    assert.equal(item.gap, false);
    assert.equal(item.action, 'Review renewal with existing coverage');
    assert.equal(renewal.quote(state, policy.id, on).policyId, policy.id);
  }
});
test('recommendations combine current gaps and expiry without changing records', () => {
  const state = context.ShieldDemoData.create();
  const monitor = R.init(state);
  const on = context.ShieldDemoData.dateFromToday();
  state.policies[0].renewal = R.nextDate(on, 'Custom', 6);
  monitor.business.equipment = 190000;
  const before = JSON.stringify(state);
  let recommendation = renewal.recommend(state, on).policies.find(item => item.policy.id === state.policies[0].id);
  assert.equal(recommendation.gap, true);
  assert.equal(recommendation.due, false);
  assert.match(recommendation.action, /adjustment to the current policy/);
  assert.equal(JSON.stringify(state), before);
  state.policies[0].renewal = on;
  recommendation = renewal.recommend(state, on).policies.find(item => item.policy.id === state.policies[0].id);
  assert.equal(recommendation.action, 'Renew with recommended coverage adjustments');
  monitor.business.equipment = 80000;
  recommendation = renewal.recommend(state, on).policies.find(item => item.policy.id === state.policies[0].id);
  assert.equal(recommendation.action, 'Review renewal with existing coverage');
});
test('separately covered inventory does not inflate the property renewal recommendation', () => {
  const state = context.ShieldDemoData.create();
  const on = context.ShieldDemoData.dateFromToday();
  R.init(state).business.inventory = 150000;
  state.policies[0].renewal = on;
  state.policies.push({ id: 'stock', name: 'Stock insurance', category: 'Assets', insurer: 'Sample', limit: 200000, renewal: R.nextDate(on, 'Custom', 12) });
  const offer = renewal.quote(state, state.policies[0].id);
  assert.equal(offer.existing.gaps.length, 0);
  assert.equal(offer.recommendedLimit, offer.limit);
});
function fresh(equipment = 80000) {
  const state = context.ShieldDemoData.create();
  const monitor = R.init(state);
  monitor.business.equipment = equipment;
  monitor.email = 'owner@example.test';
  return state;
}
test('existing coverage renewal updates one record and persists a confirmation without changing check-in dates', () => {
  const state = fresh();
  state.gaps.push({ id: 'teammate-gap' });
  state.xray = { traits: ['retail'] };
  const monitor = state.reviewMonitor;
  const before = JSON.stringify([state.policies[1], state.gaps, state.xray, monitor.nextReview, monitor.lastReview]);
  const offer = renewal.quote(state, 'policy-1');
  const record = renewal.confirm(state, offer, 'existing', false);
  assert.equal(state.policies.length, 2);
  assert.equal(state.policies[0].id, 'policy-1');
  assert.equal(state.policies[0].limit, 150000);
  assert.equal(state.policies[0].renewal, R.nextDate(offer.expiry, 'Custom', 12));
  assert.equal(record.premium, 1200);
  assert.equal(JSON.stringify([state.policies[1], state.gaps, state.xray, monitor.nextReview, monitor.lastReview]), before);
  assert.equal(JSON.parse(JSON.stringify(state)).reviewMonitor.renewalHistory[0].id, record.id);
  assert.throws(() => renewal.confirm(state, offer, 'existing', false), /changed/);
});
test('retaining insufficient coverage requires explicit acknowledgement and leaves gap outstanding', () => {
  const state = fresh(200000);
  const offer = renewal.quote(state, 'policy-1');
  assert.equal(offer.existing.gaps[0].shortfall, 90000);
  const before = JSON.stringify(state);
  assert.throws(() => renewal.confirm(state, offer, 'existing', false), /Acknowledge/);
  assert.equal(JSON.stringify(state), before);
  renewal.confirm(state, offer, 'existing', true);
  assert.equal(state.policies[0].limit, 150000);
  assert.ok(state.reviewMonitor.notifications.some(n => n.type === 'gap' && !n.resolvedAt));
});
test('recommended adjustment removes shortfall and resolves gap alert without completing periodic review', () => {
  const state = fresh(200000);
  R.confirm(state, state.reviewMonitor.business, 'Manual check-in');
  R.checkDue(state, state.reviewMonitor.nextReview, true);
  const schedule = state.reviewMonitor.nextReview;
  const offer = renewal.quote(state, 'policy-1');
  assert.equal(offer.recommendedLimit, 240000);
  assert.equal(offer.adjusted.gaps.length, 0);
  const record = renewal.confirm(state, offer, 'adjusted', false);
  assert.equal(state.policies[0].limit, 240000);
  assert.equal(record.premium, 1920);
  assert.ok(state.reviewMonitor.notifications.find(n => n.type === 'gap').resolvedAt);
  assert.ok(!state.reviewMonitor.notifications.find(n => n.type === 'periodic').resolvedAt);
  assert.equal(state.reviewMonitor.nextReview, schedule);
});
test('expired policy renews from today and can be assessed with its proposed term', () => {
  const state = fresh(200000);
  state.policies[0].renewal = '2020-01-31';
  const offer = renewal.quote(state, 'policy-1');
  assert.equal(offer.start, context.ShieldDemoData.dateFromToday());
  assert.equal(offer.recommendedLimit, 240000);
  renewal.confirm(state, offer, 'adjusted', false);
  assert.equal(state.reviewMonitor.assessment.gaps.length, 0);
});
test('stale offers cannot overwrite changes from another feature or business update', () => {
  for (const change of [state => { state.policies[0].limit = 160000; }, state => { state.reviewMonitor.business.inventory = 50000; }, state => { state.policies = []; }]) {
    const state = fresh();
    const offer = renewal.quote(state, 'policy-1');
    change(state);
    const before = JSON.stringify(state);
    assert.throws(() => renewal.confirm(state, offer, 'existing', true), /changed/);
    assert.equal(JSON.stringify(state), before);
  }
});
test('unmodelled cargo policy keeps its limit and cannot promise automatic adjustments', () => {
  const state = fresh();
  state.policies[1].renewal = context.ShieldDemoData.dateFromToday(10);
  const offer = renewal.quote(state, 'policy-2');
  assert.equal(offer.scope.length, 0);
  assert.equal(offer.recommendedLimit, 75000);
  assert.throws(() => renewal.confirm(state, offer, 'adjusted', false), /No quantified/);
  renewal.confirm(state, offer, 'existing', false);
  assert.equal(state.policies[1].limit, 75000);
});
test('renewal window and invalid policy data are rejected', () => {
  const state = fresh();
  assert.throws(() => renewal.quote(state, 'missing'), /no longer/);
  assert.throws(() => renewal.quote(state, 'policy-2'), /45 days/);
  state.policies[0].limit = NaN;
  assert.throws(() => renewal.quote(state, 'policy-1'), /valid coverage/);
});
test('adding renewal to cart leaves policy unchanged; payment completes renewal once with reference', () => {
  const state = fresh(200000);
  const before = JSON.stringify(state.policies);
  renewal.addToCart(state, renewal.quote(state, 'policy-1'), 'adjusted', false);
  assert.equal(JSON.stringify(state.policies), before);
  assert.equal(state.reviewMonitor.renewalHistory, undefined);
  assert.equal(renewal.cartItems(state)[0].premium, 1920);
  renewal.addToCart(state, renewal.quote(state, 'policy-1'), 'adjusted', false);
  assert.equal(state.renewalCart.length, 1);
  const persisted = JSON.parse(JSON.stringify(state));
  const records = renewal.completeCart(persisted, 'PAY-DEMO');
  assert.equal(records.length, 1);
  assert.equal(persisted.policies.length, 2);
  assert.equal(persisted.policies[0].limit, 240000);
  assert.equal(persisted.reviewMonitor.renewalHistory[0].paymentReference, 'PAY-DEMO');
  assert.equal(persisted.renewalCart.length, 0);
  assert.equal(renewal.completeCart(persisted, 'PAY-AGAIN').length, 0);
  assert.equal(persisted.reviewMonitor.renewalHistory.length, 1);
});
test('stale renewal checkout fails without partial policy or history updates', () => {
  const state = fresh();
  renewal.addToCart(state, renewal.quote(state, 'policy-1'), 'existing', false);
  state.reviewMonitor.business.equipment = 300000;
  const before = JSON.stringify(state);
  assert.throws(() => renewal.completeCart(state, 'PAY-DEMO'), /changed or expired/);
  assert.equal(JSON.stringify(state), before);
});

test('local renewal terms can be reapplied to issued policies without changing the insurer records', () => {
  const state = fresh(200000);
  const issued = JSON.parse(JSON.stringify(state.policies));
  renewal.addToCart(state, renewal.quote(state, 'policy-1'), 'adjusted', false);
  renewal.completeCart(state, 'PAY-DEMO');
  const updated = renewal.applySimulatedTerms(issued, state.reviewMonitor.renewalHistory);
  assert.equal(updated[0].renewal, state.policies[0].renewal);
  assert.equal(updated[0].limit, 240000);
  assert.equal(issued[0].limit, 150000);
  assert.equal(updated[1], issued[1]);

  const amended = { ...issued[0], limit: 170000 };
  assert.equal(renewal.applySimulatedTerms([amended], state.reviewMonitor.renewalHistory)[0], amended);
});

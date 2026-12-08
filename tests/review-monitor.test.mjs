import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { webcrypto } from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';

const context = { crypto: webcrypto, Date, Intl };
context.window = context;
for (const file of ['frontend/shared/demo-data.js', 'frontend/shared/review-monitor.js']) {
  runInNewContext(readFileSync(new URL('../' + file, import.meta.url), 'utf8'), context);
}
const R = context.ShieldReview;
const today = context.ShieldDemoData.dateFromToday();
function fresh() {
  const state = context.ShieldDemoData.create();
  const m = R.init(state);
  m.email = 'owner@example.test';
  state.policies[0].renewal = '2099-12-31';
  return state;
}
const update = (state, values, source = 'Manual check-in') => R.confirm(state, { ...state.reviewMonitor.business, ...values }, source);

test('manual equipment change triggers gap before scheduled review and records evidence', () => {
  const state = fresh();
  state.policies[0].limit = 80000;
  state.reviewMonitor.business.inventory = 0;
  const result = update(state, { equipment: 120000 });
  assert.equal(result.gaps[0].shortfall, 40000);
  assert.equal(state.reviewMonitor.notifications.length, 1);
  const alert = state.reviewMonitor.notifications[0];
  assert.equal(alert.type, 'gap');
  assert.equal(alert.email.to, 'owner@example.test');
  assert.equal(alert.email.status, 'Simulated delivery');
  assert.match(alert.email.body, /40,000/);
  assert.ok(state.reviewMonitor.nextReview > today);
  assert.equal(state.changes[0].source, 'Manual check-in');
  assert.equal(state.changes[0].percent, 50);
});
test('financial upload confirms through the same reassessment and history', () => {
  const state = fresh();
  const result = R.confirm(state, { ...state.reviewMonitor.business, equipment: 190000 }, 'Financial upload', '', 'summary.pdf');
  assert.equal(result.gaps[0].shortfall, 80000);
  assert.equal(state.changes[0].source, 'Financial upload');
  assert.equal(state.changes[0].documentName, 'summary.pdf');
  assert.equal(state.reviewMonitor.notifications[0].type, 'gap');
});
test('revenue/headcount change does not create a property gap', () => {
  const state = fresh();
  const result = update(state, { revenue: 5000000, employees: 25 });
  assert.equal(result.gaps.length, 0);
  assert.equal(result.recommendations.length, 2);
  assert.equal(state.reviewMonitor.notifications.length, 0);
});
for (const frequency of ['Monthly', 'Quarterly']) test(frequency + ' reminder is independent of gaps and de-duplicated', () => {
  const state = fresh();
  R.setPreferences(state, frequency, 'owner@example.test');
  assert.equal(R.checkDue(state, today), false);
  assert.equal(R.checkDue(state, state.reviewMonitor.nextReview, true), true);
  assert.equal(R.checkDue(state, state.reviewMonitor.nextReview, true), false);
  assert.equal(state.reviewMonitor.notifications.length, 1);
  assert.equal(state.reviewMonitor.notifications[0].type, 'periodic');
  assert.equal(state.reviewMonitor.notifications[0].frequency, frequency);
  assert.equal(state.reviewMonitor.notifications[0].email.status, 'Simulated delivery');
});
test('outstanding gap and periodic reminder coexist', () => {
  const state = fresh();
  update(state, { equipment: 200000 });
  R.checkDue(state, state.reviewMonitor.nextReview, true);
  assert.equal(state.reviewMonitor.notifications.filter(n => !n.resolvedAt).length, 2);
  assert.ok(state.reviewMonitor.notifications.some(n => n.type === 'gap'));
  assert.ok(state.reviewMonitor.notifications.some(n => n.type === 'periodic'));
});
test('successful reassessment completes reminder and advances next review from completion', () => {
  const state = fresh();
  R.setPreferences(state, 'Monthly', 'owner@example.test');
  R.checkDue(state, state.reviewMonitor.nextReview, true);
  const result = update(state, {});
  assert.equal(result.gaps.length, 0);
  assert.equal(state.reviewMonitor.lastReview, today);
  assert.equal(state.reviewMonitor.nextReview, R.nextDate(today, 'Monthly'));
  assert.ok(state.reviewMonitor.notifications[0].resolvedAt);
  assert.equal(state.reminder.date, state.reviewMonitor.nextReview);
  assert.equal(state.changes.length, 0);
});
test('unresolved gap generates one notification, preserves email, and can recur after resolution', () => {
  const state = fresh();
  update(state, { equipment: 200000 });
  const email = state.reviewMonitor.notifications[0].email.body;
  update(state, { equipment: 220000 });
  assert.equal(state.reviewMonitor.notifications.length, 1);
  assert.equal(state.reviewMonitor.notifications[0].coverage.exposure, 260000);
  assert.equal(state.reviewMonitor.notifications[0].email.body, email);
  update(state, { equipment: 80000 });
  assert.ok(state.reviewMonitor.notifications[0].resolvedAt);
  update(state, { equipment: 200000 });
  assert.equal(state.reviewMonitor.notifications.length, 2);
});
test('shared property limit is applied once, unrelated cargo limit cannot cover assets', () => {
  const state = fresh();
  state.policies[1].limit = 1000000;
  const result = update(state, { equipment: 120000, inventory: 80000 });
  assert.equal(result.checks.length, 1);
  assert.equal(result.gaps[0].shortfall, 50000);
});
test('separate stock and equipment policies allocate each exposure once', () => {
  const state = fresh();
  state.policies.push({ id: 'stock', name: 'Stock insurance', category: 'Assets', limit: 200000, renewal: '2099-12-31' });
  const result = update(state, { equipment: 120000, inventory: 180000 });
  assert.equal(result.gaps.length, 0);
  assert.equal(result.checks.reduce((sum, c) => sum + c.exposure, 0), 300000);
});
test('expired policies and missing asset coverage cannot falsely pass', () => {
  const state = fresh();
  state.policies[0].renewal = '2000-01-01';
  const result = update(state, {});
  assert.equal(result.gaps.reduce((sum, gap) => sum + gap.shortfall, 0), 120000);
  assert.ok(result.gaps.every(gap => gap.limit === 0));
});
test('adequate specific equipment policy leaves shared property limit available for inventory', () => {
  const state = fresh();
  state.policies.push({ id: 'equipment', name: 'Equipment cover', category: 'Assets', limit: 100000, renewal: '2099-12-31' });
  assert.equal(update(state, { equipment: 80000, inventory: 150000 }).gaps.length, 0);
});
test('same scheduled review is not notified again after completion', () => {
  const state = fresh();
  update(state, {});
  R.checkDue(state, state.reviewMonitor.nextReview, true);
  update(state, {});
  assert.equal(R.checkDue(state, state.reviewMonitor.nextReview, true), false);
});
test('calendar months clamp correctly at month ends and leap years', () => {
  assert.equal(R.nextDate('2025-01-31', 'Monthly'), '2025-02-28');
  assert.equal(R.nextDate('2024-01-31', 'Monthly'), '2024-02-29');
  assert.equal(R.nextDate('2026-11-30', 'Quarterly'), '2027-02-28');
});
test('custom months persist, drive reminders and reset the schedule after completion', () => {
  const state = fresh();
  R.setPreferences(state, 'Custom', 'owner@example.test', 6);
  assert.equal(state.reviewMonitor.nextReview, R.nextDate(today, 'Custom', 6));
  assert.equal(R.nextDate('2026-08-31', 'Custom', 6), '2027-02-28');
  R.checkDue(state, state.reviewMonitor.nextReview, true);
  assert.equal(state.reviewMonitor.notifications[0].frequency, 'Every 6 months');
  const restored = JSON.parse(JSON.stringify(state));
  update(restored, {});
  assert.equal(restored.reminder.customMonths, 6);
  assert.equal(restored.reviewMonitor.nextReview, R.nextDate(today, 'Custom', 6));
  R.setPreferences(restored, 'Custom', 'owner@example.test', 2);
  assert.equal(restored.reviewMonitor.nextReview, R.nextDate(today, 'Custom', 2));
  for (const invalid of [0, -1, 1.5, 121, '']) assert.throws(() => R.setPreferences(restored, 'Custom', 'owner@example.test', invalid));
});
test('preferences changing frequency recalculate from last completion', () => {
  const state = fresh();
  update(state, {});
  R.setPreferences(state, 'Monthly', 'another@example.test');
  assert.equal(state.reviewMonitor.nextReview, R.nextDate(today, 'Monthly'));
  R.setPreferences(state, 'Quarterly', 'another@example.test');
  assert.equal(state.reviewMonitor.nextReview, R.nextDate(today, 'Quarterly'));
});
test('legacy history and teammate findings survive migration, confirmation and serialization', () => {
  const state = fresh();
  state.changes.push({ id: 'legacy', type: 'New supplier', details: 'Existing record', major: true });
  state.xray = { traits: ['example'], reviewedChanges: [] };
  state.gaps = [{ id: 'joel-gap', source: 'AI Risk X-Ray' }];
  const before = JSON.stringify([state.xray, state.gaps, state.policies]);
  update(state, { equipment: 200000 });
  assert.equal(JSON.stringify([state.xray, state.gaps, state.policies]), before);
  const persisted = JSON.parse(JSON.stringify(state));
  assert.equal(R.init(persisted).notifications.length, 1);
  assert.equal(persisted.changes[0].id, 'legacy');
});
test('invalid data rejected; percentage change from zero is explicit', () => {
  const state = fresh();
  assert.throws(() => update(state, { equipment: -1 }));
  assert.throws(() => update(state, { employees: 1.5 }));
  assert.throws(() => update(state, { locations: '' }));
  state.reviewMonitor.business.inventory = 0;
  const changes = R.diff(state.reviewMonitor.business, { ...state.reviewMonitor.business, inventory: 100 });
  assert.equal(changes[0].percent, null);
  assert.equal(changes[0].significant, true);
});
test('email remains pending until preferences supply an address', () => {
  const state = fresh();
  state.reviewMonitor.email = '';
  update(state, { equipment: 200000 });
  assert.equal(state.reviewMonitor.notifications[0].email.status, 'Awaiting notification email');
  R.setPreferences(state, 'Quarterly', 'owner@example.test');
  assert.equal(state.reviewMonitor.notifications[0].email.status, 'Simulated delivery');
  assert.equal(state.reviewMonitor.notifications[0].email.to, 'owner@example.test');
});

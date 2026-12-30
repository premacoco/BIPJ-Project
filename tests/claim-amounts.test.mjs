import assert from 'node:assert/strict';
import test from 'node:test';
import amounts from '../frontend/shared/claim-amounts.js';
import { createPreviewDelivery } from '../backend/src/features/insurer-workspace/preview-delivery.js';

const expenses = [
  { description: 'Repair stockroom door', amount: 180_000 },
  { description: 'Optional finishing work', amount: 20_050 }
];
const full = expenses.map(item => ({ covered: item.amount, reason: '' }));
const allocate = (policyId, covered) => ({ policyId, covered });

test('claim decisions use cents, apply the linked limit and deduct the excess once', () => {
  assert.equal(amounts.parse('200.50'), 20_050);
  assert.equal(amounts.parse('200.501'), null);
  const decide = (items, limit, excess) => amounts.decisionFor(expenses,
    items.map(({ covered, reason }) => ({ allocations: [allocate('property', covered)], reason })),
    [{ id: 'property', number: 'POL-0001', name: 'Property', limit }], [{ policyId: 'property', excess }]);
  assert.equal(decide(full, 5_000, 0).status, 'Approved');
  const decision = decide([
    full[0], { covered: 0, reason: 'Optional work is excluded.' }
  ], 1_700, 30_000);
  assert.equal(decision.covered, 180_000);
  assert.equal(decision.claimed, 200_050);
  assert.equal(decision.approved, 140_000);
  assert.equal(decision.status, 'Partially approved');
  assert.equal(decide(full, 5_000, 300_000).status, 'Declined');
  for (const invalid of [[], [{ covered: 0, reason: '' }, full[1]], [{ covered: 180_001, reason: '' }, full[1]]]) {
    assert.ok(decide(invalid, 5_000, 0).error);
  }
});

test('a split expense uses each linked policy limit and excess once across the whole ticket', () => {
  const policies = [
    { id: 'property', number: 'POL-0001', name: 'Property', limit: 1_450, insurer: 'Harbour Assurance' },
    { id: 'premises', number: 'POL-0002', name: 'Temporary premises', limit: 1_000, insurer: 'Harbour Assurance' }
  ];
  const items = [
    { allocations: [allocate('property', 140_000), allocate('premises', 40_000)], reason: '' },
    { allocations: [allocate('property', 20_050)], reason: '' }
  ];
  const excesses = [{ policyId: 'property', excess: 10_000 }, { policyId: 'premises', excess: 5_000 }];
  const delivery = createPreviewDelivery(() => policies);
  delivery.publish({ source: 'sample-source-1', tickets: [{
    id: 'ticket', number: 'TKT-001-01', insurer: 'Harbour Assurance', date: '2026-12-01',
    incidentDate: '2026-12-01', category: 'Assets', description: 'Storm damage', documents: [], expenses
  }] }, 'sme-1', 'Meridian Goods');
  const review = fields => delivery.recordReview('Harbour Assurance', { id: 'ticket', ...fields });
  assert.equal(review({ status: 'In review' }).status, 200);
  const outcome = { status: 'Record decision', reason: 'Reviewed', items, excesses };
  assert.equal(review({ ...outcome, excesses: excesses.slice(0, 1) }).status, 400);
  for (const invalid of [
    [allocate('property', 140_000), allocate('premises', 40_001)],
    [allocate('property', 140_000), allocate('property', 40_000)],
    [allocate('property', 140_000), allocate('unlinked', 40_000)]
  ]) {
    assert.equal(review({ ...outcome, items: [{ ...items[0], allocations: invalid }, items[1]] }).status, 400);
  }
  assert.equal(review(outcome).status, 200);
  const decision = delivery.updates('sample-source-1', 'sme-1')[0].review.decision;
  assert.equal(decision.approved, 170_000);
  assert.equal(decision.status, 'Partially approved');
  assert.equal(decision.excessDeducted, 15_000);
  assert.deepEqual(decision.policies.map(policy => policy.approved), [135_000, 35_000]);
  assert.equal(decision.items[0].allocations.length, 2);
});

test('legacy tickets accept expenses once and share a validated insurer decision with the SME', () => {
  const policy = { id: 'property', number: 'POL-0001', name: 'Property', insurer: 'Harbour Assurance', limit: 150_000 };
  const delivery = createPreviewDelivery(() => [policy]);
  const source = 'sample-source-1';
  const organisation = 'sme-1';
  const ticket = {
    id: 'claim-1:ticket-1', number: 'TKT-001-01', insurer: policy.insurer, date: '2026-12-01',
    incidentDate: '2026-12-01', category: 'Assets', description: 'Storm damage', documents: []
  };
  const publish = ticket => delivery.publish({ source, tickets: [ticket] }, organisation, 'Meridian Goods');
  assert.equal(publish(ticket)[0].expenses, undefined);
  const review = fields => delivery.recordReview(policy.insurer, { id: ticket.id, ...fields });
  assert.equal(review({ status: 'In review' }).status, 200);
  const outcome = { status: 'Record decision', policyId: policy.id, reason: 'Reviewed', items: full, excess: 30_000 };
  assert.equal(review(outcome).status, 400);
  const saveExpenses = { source, ids: [ticket.id], expenses };
  assert.equal(delivery.recordExpenses(saveExpenses, 'another-organisation').status, 400);
  assert.equal(delivery.recordExpenses(saveExpenses, organisation).status, 200);
  assert.equal(delivery.recordExpenses(saveExpenses, organisation).status, 409);
  assert.equal(review({ ...outcome, policyId: 'another-policy' }).status, 400);
  assert.equal(review(outcome).ticket.review.status, 'Partially approved');
  const [updated] = publish(ticket);
  assert.deepEqual(updated.expenses, expenses);
  assert.equal(updated.review.decision.approved, 170_050);
  assert.equal(delivery.forInsurer('Another insurer').length, 0);
  assert.equal(review(outcome).status, 409);
});

test('insurer tickets stay in receipt order across same-day submissions and reviews', () => {
  const policy = { number: 'POL-0001', name: 'Property', insurer: 'Harbour Assurance' };
  const delivery = createPreviewDelivery(() => [policy]);
  const ticket = {
    insurer: policy.insurer, date: '2026-12-01', incidentDate: '2026-12-01',
    category: 'Assets', description: 'Storm damage', documents: []
  };
  const first = { ...ticket, id: 'first', number: 'TKT-003-01' };
  const second = { ...ticket, id: 'second', number: 'TKT-002-01' };
  const last = { ...ticket, id: 'last', number: 'TKT-001-01' };
  const firstSource = 'claim-source-1';
  const secondSource = 'claim-source-2';
  delivery.publish({ source: firstSource, tickets: [first] }, 'sme-1', 'First SME');
  delivery.publish({ source: secondSource, tickets: [second] }, 'sme-2', 'Second SME');
  delivery.publish({ source: firstSource, tickets: [last, first] }, 'sme-1', 'First SME');
  assert.equal(delivery.recordReview(policy.insurer, { id: first.id, status: 'In review' }).status, 200);
  assert.deepEqual(delivery.forInsurer(policy.insurer).map(ticket => ticket.id), ['last', 'second', 'first']);
});

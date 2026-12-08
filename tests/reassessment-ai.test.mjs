import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';

const context = { Date, Intl, setTimeout: resolve => resolve() };
context.window = context;
for (const file of ['frontend/shared/demo-data.js', 'frontend/shared/review-monitor.js', 'frontend/features/review-renewal/reassessment-ai.js']) {
  runInNewContext(readFileSync(new URL('../' + file, import.meta.url), 'utf8'), context);
}
test('simulated qualitative insights preserve authoritative calculations and state', async () => {
  const state = context.ShieldDemoData.create();
  const R = context.ShieldReview;
  const original = R.init(state).business;
  const updated = { ...original, locations: 'Two retail premises', activities: 'Retail and installation services', operations: 'Night deliveries', equipment: 900000 };
  const changes = R.diff(original, updated);
  const assessment = R.assess(state, updated, changes);
  const before = JSON.stringify({ state, assessment });
  const progress = [];
  const result = await context.ShieldReassessmentAI.analyse({ changes, policies: state.policies, assessment }, step => progress.push(step));
  assert.equal(progress.length, 3);
  assert.equal(result.simulated, true);
  assert.equal(result.insights.length, 4);
  assert.match(result.summary, /shortfall/);
  assert.match(result.insights.find(i => i.updated === updated.locations).explanation, /premises/);
  assert.match(result.insights.find(i => i.updated === updated.activities).explanation, /professional liability/);
  assert.match(result.insights.find(i => i.updated === updated.operations).explanation, /operating hours/);
  assert.equal(JSON.stringify({ state, assessment }), before);
});
test('unchanged business with adequate cover does not imply comprehensive protection', async () => {
  const state = context.ShieldDemoData.create();
  const business = context.ShieldReview.init(state).business;
  const assessment = context.ShieldReview.assess(state, business, []);
  const result = await context.ShieldReassessmentAI.analyse({ changes: [], policies: state.policies, assessment });
  assert.equal(assessment.gaps.length, 0);
  assert.equal(result.insights.length, 0);
  assert.match(result.summary, /No business values changed/);
  assert.match(result.summary, /does not establish/);
});

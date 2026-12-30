import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';

function fixture() {
  const context = { Date, Intl };
  context.window = context;
  for (const path of ['shared/demo-data.js', 'shared/review-monitor.js', 'features/review-renewal/accounting-sync.js']) {
    runInNewContext(readFileSync(new URL('../frontend/' + path, import.meta.url), 'utf8'), context);
  }
  return { A: context.ShieldAccounting, R: context.ShieldReview, state: context.ShieldDemoData.create() };
}

test('sync requires a connection and only merges supported financial fields', () => {
  const { A, R, state } = fixture();
  assert.throws(() => A.sync(state), /Connect/);
  A.connect(state);
  A.setScenario(state, 'stable');
  assert.equal(A.sync(state).length, 0);
  R.init(state).business.locations = 'Two manually declared premises';
  R.init(state).business.employees = 19;
  const draft = A.draft(state);
  assert.equal(draft.locations, 'Two manually declared premises');
  assert.equal(draft.employees, 19);
  assert.throws(() => A.setScenario(state, 'unknown'), /valid sample/);
});

test('saved connection resumes a due check and repeated syncs do not compound growth', () => {
  const { A, state } = fixture();
  const start = Date.parse('2026-12-09T01:00:00Z');
  A.connect(state);
  A.setAuto(state, true, start);
  const restored = JSON.parse(JSON.stringify(state));
  assert.equal(A.due(restored, start + A.interval - 1), false);
  assert.equal(A.due(restored, start + A.interval), true);
  A.sync(restored, start + A.interval);
  const figures = JSON.stringify(A.init(restored).snapshot);
  A.sync(restored, start + A.interval * 2);
  assert.equal(JSON.stringify(A.init(restored).snapshot), figures);
  assert.equal(A.due(restored, start + A.interval * 2), false);
  A.setAuto(restored, false);
  assert.equal(A.due(restored, start + A.interval * 10), false);
  A.disconnect(restored);
  assert.throws(() => A.draft(restored), /Sync/);
});

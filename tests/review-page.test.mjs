import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { webcrypto } from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const html = read('frontend/features/review-renewal/index.html');

// A small DOM boundary for exercising the actual page controller, not browser layout.
function fixture() {
  const element = () => ({
    innerHTML: '', textContent: '', value: '', hidden: false, checked: false,
    handlers: {}, classList: { toggle() {} }, dataset: {},
    addEventListener(type, fn) { this.handlers[type] = fn; },
    setAttribute() {}, focus() { this.focused = true; }, scrollIntoView() { this.scrolled = true; },
    querySelector() { return this.option ??= element(); }
  });
  const ids = new Map([...html.matchAll(/\bid="([^"]+)"/g)].map(m => [m[1], element()]));
  const get = id => { assert.ok(ids.has(id), 'Missing page element: ' + id); return ids.get(id); };
  for (const [id, names] of Object.entries({
    'business-change-form': ['employees', 'revenue', 'equipment', 'inventory', 'locations', 'activities', 'operations', 'details'],
    'financial-form': ['revenue', 'equipment', 'inventory'],
    'reminder-form': ['cadence', 'customMonths', 'email'],
    'renewal-form': ['coverage', 'acknowledge', 'updateTiming']
  })) {
    const form = get(id);
    form.elements = Object.assign(names.map(() => element()), Object.fromEntries(names.map(name => [name, element()])));
    form.reset = () => { form.elements.coverage.value = 'existing'; form.elements.acknowledge.checked = false; };
  }
  get('upload-scenario').value = 'growth';
  get('accounting-scenario').value = 'growth';
  get('coverage-recommendations').hidden = true;
  const methods = ['manual', 'upload', 'accounting'].map(method => Object.assign(element(), { dataset: { method } }));
  const documentHandlers = {};
  const cart = element();
  let tick;
  const context = { Date, Intl, crypto: webcrypto, structuredClone, setTimeout: fn => fn(), setInterval: fn => { tick = fn; },
    document: { getElementById: get, querySelectorAll: () => methods, querySelector: () => cart,
      addEventListener: (type, handler) => { documentHandlers[type] = handler; } },
    addEventListener() {}, location: { reload() {} }, ShieldShell: { accountPath: () => '' } };
  context.window = context;
  for (const file of ['shared/demo-data.js', 'shared/review-monitor.js', 'features/review-renewal/renewal.js', 'features/review-renewal/reassessment-ai.js', 'features/review-renewal/accounting-sync.js']) {
    runInNewContext(read('frontend/' + file), context);
  }
  const state = context.ShieldDemoData.create();
  context.ShieldReview.init(state);
  context.Shield = { state, escape: value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;'),
    money: value => '$' + value, date: value => value, refresh() {}, save: () => true,
    formValues: form => Object.fromEntries(Object.entries(form.elements).filter(([key]) => !/^\d+$/.test(key)).map(([key, field]) => [key, field.value])),
    renewals: () => context.ShieldRenewal.recommend(state).policies.filter(p => p.due).map(p => p.policy) };
  runInNewContext(read('frontend/features/review-renewal/review-renewal.js'), context);
  const fire = (id, type = 'click', target = {}) => get(id).handlers[type]({ preventDefault() {}, stopPropagation() { target.propagationStopped = true; }, target });
  const action = attribute => documentHandlers.click({ target: { closest: selector => selector === attribute ? {} : null } });
  return { context, state, get, fire, methods, cart, action, tick: () => tick() };
}

test('sample Xero sync stages financial changes and confirms through coverage reassessment', async () => {
  const f = fixture();
  f.methods[2].handlers.click();
  assert.equal(f.get('accounting-panel').hidden, false);
  assert.equal(f.get('manual-panel').hidden, true);
  await f.fire('connect-accounting');
  assert.match(f.get('accounting-status').textContent, /Connected.*simulated/);
  const before = structuredClone(f.state.reviewMonitor.business);
  await f.fire('sync-accounting');
  assert.deepEqual({ ...f.state.reviewMonitor.business }, before, 'Sync must not overwrite confirmed business records');
  assert.equal(f.get('review-accounting').disabled, false);
  await f.fire('review-accounting');
  assert.match(f.get('preview-source').textContent, /Xero sample sync/);
  assert.match(f.get('comparison').innerHTML, /Equipment and business assets/);
  await f.fire('confirm-changes');
  assert.ok(f.state.reviewMonitor.business.equipment > before.equipment);
  assert.equal(f.state.reviewMonitor.business.employees, before.employees);
  assert.equal(f.state.reviewMonitor.business.locations, before.locations);
  assert.match(f.get('change-history').innerHTML, /Xero sample sync/);
  assert.ok(f.state.reviewMonitor.assessment.gaps.length > 0);
  await f.fire('sync-accounting');
  assert.match(f.get('accounting-feedback').textContent, /0 financial change/);
});

test('automatic sample sync pauses for drafts and disconnect prevents future syncs', async () => {
  const f = fixture();
  await f.fire('connect-accounting');
  f.get('accounting-auto').checked = true;
  await f.fire('accounting-auto', 'change');
  const connection = f.state.reviewMonitor.accounting;
  connection.nextSync = '2000-01-01T00:00:00.000Z';
  f.tick();
  assert.ok(connection.snapshot);
  assert.match(f.get('accounting-feedback').textContent, /Automatic sample sync completed/);
  await f.fire('review-accounting');
  connection.nextSync = '2000-01-01T00:00:00.000Z';
  f.tick();
  assert.equal(connection.nextSync, '2000-01-01T00:00:00.000Z', 'Do not replace data while a draft is under review');
  await f.fire('disconnect-accounting');
  assert.equal(f.get('change-preview').hidden, true);
  assert.equal(connection.connected, false);
  assert.equal(connection.autoSync, false);
  assert.equal(connection.snapshot, null);
  f.tick();
  assert.equal(connection.lastSync, null);
});

test('page anchors and accessible control references remain valid', () => {
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
  assert.equal(new Set(ids).size, ids.length, 'Duplicate IDs');
  for (const match of html.matchAll(/(?:href="#|aria-controls="|aria-labelledby=")([^" ]+)"/g)) {
    assert.ok(ids.includes(match[1]), 'Missing target: ' + match[1]);
  }
});

test('manual check-in renders comparisons, insights, alerts, recommendations and expandable history', async () => {
  const f = fixture();
  assert.match(f.get('renewals').innerHTML, /<table>/);
  f.methods[0].handlers.click();
  assert.equal(f.get('manual-panel').hidden, false);
  const fields = f.get('business-change-form').elements;
  for (const [key, value] of Object.entries(f.state.reviewMonitor.business)) fields[key].value = value;
  fields.equipment.value = 900000;
  await f.fire('business-change-form', 'submit');
  assert.match(f.get('comparison').innerHTML, /Significant change/);
  await f.fire('confirm-changes');
  assert.equal(f.state.reviewMonitor.business.equipment, 900000);
  assert.match(f.get('assessment-results').innerHTML, /AI-assisted assessment summary/);
  assert.match(f.get('assessment-results').innerHTML, /review-facts/);
  assert.match(f.get('change-history').innerHTML, /<details class="activity-entry">/);
  assert.ok(Number(f.get('action-count').textContent) > 0);
  f.action('[data-review-recommendations]');
  assert.equal(f.get('coverage-recommendations').hidden, false);
  assert.match(f.get('recommended-plans').innerHTML, /Recommended limit/);
  await f.fire('close-recommendations');
  assert.equal(f.get('coverage-recommendations').hidden, true);
});

test('financial sample and preference controls still drive the existing workflows', async () => {
  const f = fixture();
  f.methods[1].handlers.click();
  await f.fire('sample-upload');
  assert.equal(f.get('financial-form').hidden, false);
  assert.match(f.get('financial-fields').innerHTML, /name="equipment"/);
  assert.match(f.get('scan-feedback').textContent, /Simulated extraction ready/);
  const prefs = f.get('reminder-form').elements;
  prefs.cadence.value = 'Custom'; prefs.customMonths.value = '6'; prefs.email.value = 'demo@example.test';
  prefs.cadence.handlers.change();
  assert.equal(f.get('custom-period').hidden, false);
  await f.fire('reminder-form', 'submit');
  assert.equal(f.state.reviewMonitor.customMonths, 6);
  await f.fire('simulate-due');
  const count = f.state.reviewMonitor.notifications.length;
  await f.fire('simulate-due');
  assert.equal(f.state.reviewMonitor.notifications.length, count);
});

test('renewal view retains cancellation, cart handoff and completed transaction history', async () => {
  const f = fixture();
  const policy = f.state.policies[0];
  const target = { closest: () => ({ dataset: { renewPolicy: policy.id } }) };
  await f.fire('renewals', 'click', target);
  assert.equal(f.get('renewal-review').hidden, false);
  assert.match(f.get('renewal-summary').innerHTML, /Proposed expiry/);
  assert.match(f.get('renewal-outcome').innerHTML, /Mock annual premium/);
  await f.fire('cancel-renewal');
  assert.equal(f.get('renewal-review').hidden, true);
  await f.fire('renewals', 'click', target);
  f.get('renewal-form').elements.acknowledge.checked = true;
  await f.fire('renewal-form', 'submit');
  assert.equal(f.state.renewalCart.length, 1);
  assert.equal(f.cart.open, true);
  assert.match(f.get('renewal-success').innerHTML, /Renewal successfully added to cart/);
  assert.match(f.get('renewal-success').innerHTML, /data-view-renewal-cart>View cart<\/a>/);
  f.cart.open = false;
  const viewCartLink = { closest: selector => selector === '[data-view-renewal-cart]' ? {} : null };
  await f.fire('renewal-success', 'click', viewCartLink);
  assert.equal(viewCartLink.propagationStopped, true, 'View cart must not trigger the shell outside-click close handler');
  assert.equal(f.cart.open, true, 'View cart opens the cart even if it was closed');
  assert.equal(f.cart.querySelector('summary').focused, true, 'View cart moves keyboard focus to the cart');
  assert.equal(f.cart.scrolled, true, 'View cart brings the cart into view');
  assert.equal(f.get('renewal-success').textContent, '');
  f.context.ShieldRenewal.completeCart(f.state, 'PAY-VIEW-TEST');
  const prefs = f.get('reminder-form').elements;
  prefs.email.value = 'demo@example.test';
  await f.fire('reminder-form', 'submit');
  assert.match(f.get('renewal-history').innerHTML, /PAY-VIEW-TEST/);
  assert.match(f.get('renewal-history').innerHTML, /<details class="activity-entry">/);
});

test('active gap review offers both timings, preserves selection in cart, and cancels without completion', async () => {
  const f = fixture();
  f.state.reviewMonitor.business.equipment = 200000;
  const policy = f.state.policies[0];
  const before = JSON.stringify(f.state.policies);
  // The due-policy entry point also offers both options when there is an active gap.
  await f.fire('renewals', 'click', { closest: () => ({ dataset: { renewPolicy: policy.id } }) });
  assert.equal(f.get('coverage-update-timing').hidden, false);
  assert.equal(f.get('renewal-form').elements.updateTiming.value, 'renewal');
  f.get('renewal-form').elements.updateTiming.value = 'now';
  f.get('renewal-form').elements.updateTiming.handlers.change();
  await f.fire('cancel-renewal');
  assert.equal(f.state.renewalCart, undefined);
  assert.equal(f.state.reviewMonitor.renewalHistory, undefined);
  assert.equal(JSON.stringify(f.state.policies), before);
  await f.fire('renewals', 'click', { closest: () => ({ dataset: { renewPolicy: policy.id } }) });
  f.get('renewal-form').elements.updateTiming.value = 'now';
  f.get('renewal-form').elements.updateTiming.handlers.change();
  f.get('renewal-form').elements.acknowledge.checked = true;
  await f.fire('renewal-form', 'submit');
  assert.equal(f.state.renewalCart[0].offer.updateTiming, 'now');
  assert.match(f.get('renewal-success').innerHTML, /Complete sample checkout to submit your request/);
  assert.equal(JSON.stringify(f.state.policies), before);
  f.context.ShieldRenewal.completeCart(f.state, 'PAY-REQUEST');
  f.get('reminder-form').elements.email.value = 'demo@example.test';
  await f.fire('reminder-form', 'submit');
  assert.match(f.get('renewal-history').innerHTML, /Endorsement request submitted/);
  assert.doesNotMatch(f.get('renewal-history').innerHTML, /Simulated renewal completed/);
});

test('renewal coverage selector allows both choices and updates the quote and cart', async () => {
  for (const choice of ['existing', 'adjusted']) {
    const f = fixture();
    f.state.reviewMonitor.business.equipment = 200000;
    const policy = f.state.policies[0];
    await f.fire('renewals', 'click', { closest: () => ({ dataset: { renewPolicy: policy.id } }) });
    const fields = f.get('renewal-form').elements;
    assert.equal(fields.coverage.disabled, false);
    assert.equal(fields.coverage.querySelector('[value="adjusted"]').disabled, false);
    fields.coverage.value = choice;
    fields.coverage.handlers.change();
    assert.ok(f.get('renewal-outcome').innerHTML.includes(choice === 'existing' ? '$150000' : '$240000'));
    assert.equal(fields.acknowledge.required, choice === 'existing');
    fields.acknowledge.checked = true;
    await f.fire('renewal-form', 'submit');
    assert.equal(f.state.renewalCart[0].choice, choice);
    assert.equal(f.state.renewalCart[0].offer.updateTiming, 'renewal');
  }
});

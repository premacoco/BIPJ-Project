import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import test from 'node:test';

test('bindClaimIntake opens #incident-panel for #incident-form hash and resets on cancel', () => {
  const windowListeners = new Map();
  const cancelListeners = new Map();
  const fieldListeners = new Map();
  let resetCalled = false;
  const incidentDate = {
    value: '',
    max: '',
    addEventListener(type, fn) { fieldListeners.set(`incidentDate:${type}`, fn); }
  };
  const category = {
    value: 'Assets',
    addEventListener(type, fn) { fieldListeners.set(`category:${type}`, fn); }
  };
  const description = { value: 'Old text', focus() {} };
  const intake = {
    elements: {
      namedItem(name) {
        if (name === 'incidentDate') return incidentDate;
        if (name === 'category') return category;
        if (name === 'description') return description;
        return null;
      }
    },
    reset() { resetCalled = true; description.value = ''; },
    addEventListener() {},
    querySelectorAll: () => []
  };
  const intakePanel = { hidden: true, scrollIntoView() {} };
  const reportAttrs = new Map();
  const report = {
    addEventListener() {},
    setAttribute(k, v) { reportAttrs.set(k, v); },
    focus() {}
  };
  const cancelButton = {
    addEventListener(type, fn) { cancelListeners.set(type, fn); }
  };
  const byId = {
    'incident-form': intake,
    'incident-panel': intakePanel,
    'report-incident': report,
    'cancel-incident': cancelButton
  };
  const ctx = {
    window: {
      location: { hash: '#incident-form' },
      addEventListener(type, fn) { windowListeners.set(type, fn); }
    },
    document: { getElementById: id => byId[id] ?? null },
    Shield: { date: d => d, escape: s => String(s ?? ''), notify() {}, state: { policies: [] } },
    ShieldDemoData: { dateFromToday: () => '2026-12-30', categories: ['Cyber', 'Supply chain', 'Assets', 'Liability'] },
    ShieldShell: { accountPath: p => p },
    ClaimRecords: { matchingPacks: () => [], refresh() {} },
    ClaimAmounts: { maxItems: 10, parse: () => null, format: () => '$0.00' }
  };
  ctx.window.Shield = ctx.Shield;
  runInNewContext(readFileSync('frontend/features/insurance-management/claims/intake.js', 'utf8'), ctx);
  ctx.window.bindClaimIntake(() => {});

  assert.equal(intakePanel.hidden, false);
  assert.equal(reportAttrs.get('aria-expanded'), 'true');
  assert.ok(windowListeners.has('hashchange'));
  assert.ok(fieldListeners.has('category:change'));
  assert.ok(fieldListeners.has('incidentDate:change'));

  cancelListeners.get('click')();
  assert.equal(resetCalled, true);
  assert.equal(intakePanel.hidden, true);
  assert.equal(incidentDate.value, '2026-12-30');
});

test('app-shell ticket notifications include insurer decisions and open document requests', () => {
  const summaryAttrs = new Map();
  const content = {
    innerHTML: '',
    querySelectorAll(selector) {
      if (selector === '[data-ticket-notification] + [data-ticket-unread]') {
        return Array.from({ length: (this.innerHTML.match(/data-ticket-unread/g) ?? []).length });
      }
      return [];
    }
  };
  const count = { hidden: true, textContent: '' };
  const menu = {
    open: false,
    querySelector(selector) {
      if (selector === '[data-ticket-notifications]') return content;
      if (selector === '[data-ticket-count]') return count;
      if (selector === 'summary') return { setAttribute(k, v) { summaryAttrs.set(k, v); } };
      return null;
    },
    addEventListener() {},
    contains: () => false
  };
  const shell = {
    innerHTML: '',
    classList: { toggle: () => false, remove() {}, contains: () => false },
    querySelector(selector) {
      if (selector === '[data-organisation]') return { textContent: '' };
      if (selector === '[data-sme-notifications]') return menu;
      if (selector === '.nav-toggle') return { addEventListener() {}, setAttribute() {} };
      return null;
    }
  };
  const ctx = {
    window: { location: { pathname: '/features/insurance-management/dashboard.html' }, addEventListener() {} },
    document: {
      querySelector(selector) {
        if (selector === '[data-app-shell]') return shell;
        if (selector === 'main') return { addEventListener() {} };
        return null;
      },
      addEventListener() {}
    },
    localStorage: { getItem: () => null, setItem() {} }
  };
  runInNewContext(readFileSync('frontend/shared/app-shell.js', 'utf8'), ctx);
  ctx.window.ShieldShell.render('../../', 'dashboard', 'Meridian Goods', {
    claims: [{
      id: 'clm-1',
      tickets: [{
        number: 'TKT-001-01',
        insurer: 'Harbour Assurance',
        date: '2026-12-20',
        review: {
          status: 'Approved',
          decision: { approved: 45000 },
          requests: [{ id: '1', name: 'Repair quotation', response: null }]
        }
      }]
    }],
    storageKey: 'test-key',
    date: d => d,
    escape: s => String(s ?? '')
  });

  assert.match(content.innerHTML, /Ticket TKT-001-01 — Approved/);
  assert.match(content.innerHTML, /450\.00 approved/);
  assert.match(content.innerHTML, /Document requested on TKT-001-01: Repair quotation/);
  assert.match(content.innerHTML, /Ticket TKT-001-01 created successfully/);
  assert.equal(count.textContent, '3');
  assert.equal(count.hidden, false);
});

test('SME workspace hides sample banners for non-demo accounts and renders inline expense status', () => {
  const mainSource = readFileSync('frontend/shared/main.js', 'utf8');
  assert.match(mainSource, /smeWorkspace && !smeWorkspace\.sample/);
  assert.match(mainSource, /\.demo-banner:not\(\[data-storage-notice\]\), \.claims-sample-note/);

  const viewSource = readFileSync('frontend/features/insurance-management/claims/view.js', 'utf8');
  assert.match(viewSource, /data-expenses-status/);
});

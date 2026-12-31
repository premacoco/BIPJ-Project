import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import test from 'node:test';

test('SME Overview dashboard polls for insurer claim updates and refreshes counts and actions', async () => {
  const elements = {
    metrics: { innerHTML: '' },
    'next-step': { innerHTML: '' },
    'dashboard-alerts': { innerHTML: '' },
    'claim-actions': { innerHTML: '' },
    'reset-demo': { addEventListener() {} }
  };
  const orgEl = { textContent: '' };
  let savedCount = 0;
  let intervalMs = null;
  let pollPromise = null;

  const claim = {
    id: 'clm-1',
    number: 1,
    status: 'Submitted',
    tickets: [{
      number: 'TKT-001-01',
      insurer: 'Harbour Assurance',
      review: { status: 'In review', requests: [] }
    }]
  };

  const state = {
    profile: { name: 'Meridian Goods', industry: 'Retail & wholesale' },
    xray: null,
    bcp: null,
    gaps: [],
    policies: [],
    claims: [claim],
    reminder: { date: '2027-01-15' },
    changes: []
  };

  const ctx = {
    window: {
      addEventListener() {},
      setInterval(_fn, ms) { intervalMs = ms; },
      confirm: () => false
    },
    document: {
      getElementById: id => elements[id],
      querySelector: selector => (selector === '[data-organisation]' ? orgEl : null)
    },
    Shield: {
      smeWorkspace: { id: 'sme-1', sample: { source: 'sample-source-1234' } },
      storageKey: 'sme-shield-workspace-sme-1',
      state,
      root: '../../',
      escape: s => String(s ?? ''),
      date: d => d,
      money: v => `$${v}`,
      renewals: () => [],
      gapExposure: () => ({ uncovered: 0 }),
      totalUncovered: () => 0,
      save() { savedCount += 1; return true; },
      notify() {}
    },
    ShieldDemoData: { dateFromToday: () => '2026-12-31' },
    ShieldShell: { accountPath: path => `/account/as/sme-1${path}` },
    ClaimRecords: {
      group: item => (item.tickets?.[0]?.review?.status === 'Approved' ? 'resolved' : 'open'),
      reference: item => `CLM-00${item.number}`,
      nextAction: item => {
        const req = item.tickets?.[0]?.review?.requests?.find(r => !r.response);
        return req ? { label: `Harbour Assurance requested ${req.name}`, target: 'ticket-TKT-001-01', link: 'Open ticket' } : null;
      },
      refresh() {}
    },
    fetch(url) {
      assert.equal(url, '/account/as/sme-1/api/preview/claim-tickets');
      pollPromise = Promise.resolve({
        ok: true,
        async json() {
          return {
            updates: [{
              id: 'clm-1:TKT-001-01',
              review: {
                status: 'Documents requested',
                requests: [{ id: '1', name: 'Repair quotation', response: null }]
              }
            }]
          };
        }
      });
      return pollPromise;
    }
  };

  runInNewContext(readFileSync('frontend/features/insurance-management/dashboard/dashboard.js', 'utf8'), ctx);
  assert.equal(intervalMs, 3000);
  await pollPromise;
  await new Promise(resolve => setImmediate(resolve));

  assert.equal(savedCount, 1);
  assert.equal(claim.tickets[0].review.status, 'Documents requested');
  assert.match(elements['claim-actions'].innerHTML, /Harbour Assurance requested Repair quotation/);
});

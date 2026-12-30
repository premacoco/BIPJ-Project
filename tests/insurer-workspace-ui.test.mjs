import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ClaimAmounts from '../frontend/shared/claim-amounts.js';
import { createPreviewDelivery } from '../backend/src/features/insurer-workspace/preview-delivery.js';

test('ClaimAmounts.decisionFor allows declining an expense with $0 without forcing a policy choice', () => {
  const policies = [
    { id: 'pol-1', number: 'POL-001', name: 'Property cover', limit: 150000 },
    { id: 'pol-2', number: 'POL-002', name: 'Equipment cover', limit: 80000 }
  ];
  const expenses = [{ description: 'Uncovered cosmetic trim', amount: 50000 }];

  const declined = ClaimAmounts.decisionFor(
    expenses,
    [{ allocations: [{ policyId: '', covered: 0 }], reason: 'Wear and tear is excluded.' }],
    policies,
    []
  );
  assert.equal(declined.error, undefined);
  assert.equal(declined.status, 'Declined');
  assert.equal(declined.approved, 0);

  const missingPolicyOnPositive = ClaimAmounts.decisionFor(
    expenses,
    [{ allocations: [{ policyId: '', covered: 25000 }], reason: 'Partial' }],
    policies,
    []
  );
  assert.ok(missingPolicyOnPositive.error, 'Positive covered amounts must still specify a policy.');
});

test('preview-delivery allows resuming review from Documents requested', () => {
  const delivery = createPreviewDelivery(() => [{
    id: 'pol-1',
    number: 'POL-001',
    name: 'Property cover',
    insurer: 'Harbour Assurance',
    limit: 150000
  }]);

  delivery.publish({
    source: 'test-source-1234',
    tickets: [{
      id: 'clm-1:TKT-001-01',
      number: 'TKT-001-01',
      insurer: 'Harbour Assurance',
      date: '2026-12-20',
      category: 'Assets',
      incidentDate: '2026-12-19',
      description: 'Water damage in stockroom',
      documents: [],
      expenses: [{ description: 'Repair', amount: 50000 }]
    }]
  }, 'sme-1', 'Meridian Goods');

  let res = delivery.recordReview('Harbour Assurance', { id: 'clm-1:TKT-001-01', status: 'In review' });
  assert.equal(res.status, 200);

  res = delivery.recordReview('Harbour Assurance', {
    id: 'clm-1:TKT-001-01',
    status: 'Documents requested',
    document: 'Repair quotation'
  });
  assert.equal(res.status, 200);
  assert.equal(res.ticket.review.status, 'Documents requested');

  res = delivery.recordReview('Harbour Assurance', { id: 'clm-1:TKT-001-01', status: 'In review' });
  assert.equal(res.status, 200);
  assert.equal(res.ticket.review.status, 'In review');
});

test('insurer views share consistent notification bells, page headers and demo banner gating', () => {
  for (const path of [
    'backend/src/views/insurer/overview.html',
    'backend/src/views/insurer/claims.html',
    'backend/src/views/insurer/policies.html'
  ]) {
    const html = readFileSync(path, 'utf8');
    assert.match(html, /id="insurer-notifications"/, `${path} includes notification menu`);
    assert.match(html, /id="insurer-unread"/, `${path} includes unread badge`);
    assert.match(html, /class="[^"]*page-header[^"]*"/, `${path} includes page-header`);
  }

  const claimsHtml = readFileSync('backend/src/views/insurer/claims.html', 'utf8');
  assert.match(claimsHtml, /class="demo-banner" \{\{demoBannerHidden\}\}/);

  const inboxJs = readFileSync('frontend/features/insurer-workspace/claims/inbox.js', 'utf8');
  assert.match(inboxJs, /\['Documents received', 'received'\]/);
  assert.match(inboxJs, /Loading claim ticket…/);
  assert.match(inboxJs, /Resume review anyway/);
  assert.doesNotMatch(inboxJs, /href="\/features\/insurance-management\/claims\.html"/);
});

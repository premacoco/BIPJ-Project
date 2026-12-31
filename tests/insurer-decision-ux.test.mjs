import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import ClaimAmounts from '../frontend/shared/claim-amounts.js';

test('InsurerDecision renders clear excess placeholder, reduction hint and overall summary label', () => {
  const ctx = {
    window: {},
    Shield: { escape: s => String(s ?? ''), setFeedback() {} },
    ClaimAmounts
  };
  runInNewContext(readFileSync('frontend/features/insurer-workspace/claims/decision-form.js', 'utf8'), ctx);
  const html = ctx.window.InsurerDecision.decisionForm({
    expenses: [{ description: 'Door repair', amount: 50000 }],
    issuedPolicies: [{ id: 'pol-1', number: 'POL-0001', name: 'Property cover', limit: 150000 }]
  });

  assert.match(html, /data-excess-placeholder/);
  assert.match(html, /data-reduction-hint/);
  assert.match(html, /Overall decision summary shared with the SME/);
  assert.match(html, /placeholder="0\.00"/);
});

test('InsurerDecision marks per-expense reduction reason required and guides the insurer live when reducing coverage', () => {
  let previewMessage = '';
  let previewTone = '';
  const ctx = {
    window: {},
    Shield: {
      escape: s => String(s ?? ''),
      setFeedback(_el, message, tone = '') {
        previewMessage = message;
        previewTone = tone;
      }
    },
    ClaimAmounts
  };
  runInNewContext(readFileSync('frontend/features/insurer-workspace/claims/decision-form.js', 'utf8'), ctx);

  const policySelect = { value: 'pol-1', required: true };
  const coveredInput = { value: '300.00' };
  const reasonInput = { value: '', required: false };
  const reductionHint = { textContent: '', dataset: {} };
  const excessInput = { value: '', disabled: true };
  const excessLabel = { dataset: { policyExcess: 'pol-1' }, hidden: true, querySelector: () => excessInput };
  const excessesFieldset = { hidden: true };
  const excessPlaceholder = { hidden: false };
  const preview = {};
  const allocationRow = {
    querySelector: sel => (sel === '[name="covered"]' ? coveredInput : sel === '[name="policyId"]' ? policySelect : null)
  };
  const reviewItem = {
    querySelector(sel) {
      if (sel === '[name="itemReason"]') return reasonInput;
      if (sel === '[data-reduction-hint]') return reductionHint;
      return null;
    },
    querySelectorAll(sel) {
      if (sel === '[name="covered"]') return [coveredInput];
      if (sel === '[data-policy-allocation]') return [allocationRow];
      return [];
    }
  };
  const form = {
    dataset: {},
    elements: { namedItem: name => (name === 'reason' ? { value: '' } : null) },
    querySelector(sel) {
      if (sel === '[data-policy-excesses]') return excessesFieldset;
      if (sel === '[data-excess-placeholder]') return excessPlaceholder;
      if (sel === '[data-decision-preview]') return preview;
      return null;
    },
    querySelectorAll(sel) {
      if (sel === '[data-policy-allocation]') return [allocationRow];
      if (sel === '[data-review-item]') return [reviewItem];
      if (sel === '[data-policy-excess]') return [excessLabel];
      if (sel === '[data-policy-excess]:not([hidden])') return excessLabel.hidden ? [] : [excessLabel];
      return [];
    }
  };

  const ticket = {
    expenses: [{ description: 'Door repair', amount: 50000 }],
    issuedPolicies: [{ id: 'pol-1', number: 'POL-0001', name: 'Property cover', limit: 150000 }]
  };

  ctx.window.InsurerDecision.updateDecisionForm(form, ticket);
  assert.equal(reasonInput.required, true);
  assert.equal(reductionHint.dataset.tone, 'warning');
  assert.match(reductionHint.textContent, /Required/i);
  assert.equal(excessesFieldset.hidden, false);
  assert.equal(excessPlaceholder.hidden, true);
  assert.equal(excessInput.disabled, false);
  assert.equal(previewTone, 'info');
  assert.ok(previewMessage.length > 0);
});

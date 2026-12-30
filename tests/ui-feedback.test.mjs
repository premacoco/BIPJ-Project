import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import ClaimAmounts from '../frontend/shared/claim-amounts.js';

test('shared stylesheet defines distinct error, warning, info, success and invalid-field styles', () => {
  const css = readFileSync('frontend/shared/styles.css', 'utf8');
  assert.match(css, /--danger:\s*#[0-9a-f]{6}/i);
  assert.match(css, /\.feedback\[data-tone="error"\]/);
  assert.match(css, /\.feedback\[data-tone="warning"\]/);
  assert.match(css, /\.feedback\[data-tone="success"\]/);
  assert.match(css, /\.feedback\[data-tone="info"\]/);
  assert.match(css, /\[aria-invalid="true"\]/);
  assert.match(css, /\.badge\.danger\b/);
  assert.match(css, /output\[data-tone="error"\]/);
  assert.match(css, /\.claim-amount-approved\[data-status="declined"\]/);
});

test('ClaimAmounts.renderDecision tags approved, partial and declined outcomes with matching status tones', () => {
  globalThis.Shield = { escape: value => String(value ?? '') };
  try {
    const declinedHtml = ClaimAmounts.renderDecision({
      items: [{ description: 'Door repair', amount: 50000, covered: 0, allocations: [], reason: 'Excluded' }],
      claimed: 50000,
      covered: 0,
      policies: [],
      excessDeducted: 0,
      approved: 0
    });
    assert.match(declinedHtml, /class="claim-amount-approved" data-status="declined"/);

    const partialHtml = ClaimAmounts.renderDecision({
      items: [{ description: 'Door repair', amount: 50000, covered: 40000, allocations: [], reason: 'Depreciation' }],
      claimed: 50000,
      covered: 40000,
      policies: [{ policy: 'POL-1 · Property', covered: 40000, limit: 15000000, excess: 5000, approved: 35000 }],
      excessDeducted: 5000,
      approved: 35000
    });
    assert.match(partialHtml, /class="claim-amount-approved" data-status="partial"/);

    const approvedHtml = ClaimAmounts.renderDecision({
      items: [{ description: 'Door repair', amount: 50000, covered: 50000, allocations: [], reason: '' }],
      claimed: 50000,
      covered: 50000,
      policies: [{ policy: 'POL-1 · Property', covered: 50000, limit: 15000000, excess: 0, approved: 50000 }],
      excessDeducted: 0,
      approved: 50000
    });
    assert.match(approvedHtml, /class="claim-amount-approved" data-status="approved"/);
  } finally {
    delete globalThis.Shield;
  }
});

test('auth.js renders failed login responses with error tone and alert role', async () => {
  const listeners = new Map();
  const feedbackAttrs = new Map();
  const feedback = {
    textContent: '',
    dataset: {},
    setAttribute(name, value) { feedbackAttrs.set(name, value); }
  };
  const submitButton = { disabled: false };
  const form = {
    action: '/api/auth/login',
    elements: { namedItem: () => null },
    getAttribute(name) { return name === 'action' ? '/api/auth/login' : null; },
    querySelector(selector) { return selector === 'button[type="submit"]' ? submitButton : null; },
    addEventListener(type, fn) { listeners.set(type, fn); },
    reset() {}
  };

  const script = readFileSync('frontend/features/authentication/auth.js', 'utf8');
  runInNewContext(script, {
    URLSearchParams,
    FormData: class {
      entries() {
        return [['email', 'wrong@example.test'], ['password', 'WrongPass123']][Symbol.iterator]();
      }
      [Symbol.iterator]() { return this.entries(); }
    },
    window: {
      location: { search: '', hash: '', assign() {} },
      addEventListener() {}
    },
    document: {
      querySelector(selector) { return selector === '[data-account-form]' ? form : null; },
      getElementById(id) { return id === 'account-feedback' ? feedback : null; }
    },
    fetch: async () => ({
      ok: false,
      status: 401,
      async json() { return { error: 'Email or password is incorrect.' }; }
    })
  });

  const onSubmit = listeners.get('submit');
  assert.ok(onSubmit, 'Expected submit listener on login form.');
  await onSubmit({ preventDefault() {} });

  assert.equal(feedback.textContent, 'Email or password is incorrect.');
  assert.equal(feedback.dataset.tone, 'error');
  assert.equal(feedbackAttrs.get('role'), 'alert');
  assert.equal(submitButton.disabled, false);
});

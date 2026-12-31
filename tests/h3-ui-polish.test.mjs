import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import test from 'node:test';

test('insurer profile topbar includes organisation and policies/inbox cards carry status accents', () => {
  const profileHtml = readFileSync('backend/src/views/profile.html', 'utf8');
  assert.match(profileHtml, /<span class="organisation">\{\{organisation\}\}<\/span>/);

  const policiesCss = readFileSync('frontend/features/insurer-workspace/policies/policies.css', 'utf8');
  assert.match(policiesCss, /\.insurer-policy\[data-status="renewing"\]/);
  assert.match(policiesCss, /box-shadow:\s*inset 4px 0 0 var\(--policy-accent\)/);

  const insurerClaimsCss = readFileSync('frontend/features/insurer-workspace/claims/claims.css', 'utf8');
  assert.match(insurerClaimsCss, /\.insurer-ticket-card\[data-status="declined"\]/);
  const inboxJs = readFileSync('frontend/features/insurer-workspace/claims/inbox.js', 'utf8');
  assert.match(inboxJs, /class="insurer-ticket-card section-row" data-status="/);
});

test('pending SME document requests highlight with Action needed badge and amber accent', () => {
  const viewJs = readFileSync('frontend/features/insurance-management/claims/view.js', 'utf8');
  const claimsCss = readFileSync('frontend/features/insurance-management/claims/claims.css', 'utf8');
  assert.match(viewJs, /<section class="claim-requests" data-pending="\$\{hasPending\}">/);
  assert.match(viewJs, /Action needed/);
  assert.match(claimsCss, /\.claim-requests\[data-pending="true"\]/);
});

test('SME Overview metric cards support attention/active tones and Claims actions show status badges', () => {
  const dashCss = readFileSync('frontend/features/insurance-management/dashboard/dashboard.css', 'utf8');
  const dashJs = readFileSync('frontend/features/insurance-management/dashboard/dashboard.js', 'utf8');
  assert.match(dashCss, /\.metric\[data-tone="attention"\]/);
  assert.match(dashCss, /\.metric\[data-tone="active"\]/);
  assert.match(dashJs, /class="claim-action-head"/);
});

test('signup and reset-password show live password match status while typing', () => {
  const signupHtml = readFileSync('frontend/signup.html', 'utf8');
  const resetHtml = readFileSync('frontend/reset-password.html', 'utf8');
  assert.match(signupHtml, /data-password-match/);
  assert.match(resetHtml, /data-password-match/);

  const passwordListeners = new Map();
  const confirmListeners = new Map();
  const confirmAttrs = new Map();
  const passwordInput = {
    value: 'Secret123',
    addEventListener(type, fn) { passwordListeners.set(type, fn); }
  };
  const confirmInput = {
    value: '',
    addEventListener(type, fn) { confirmListeners.set(type, fn); },
    setAttribute(k, v) { confirmAttrs.set(k, v); },
    removeAttribute(k) { confirmAttrs.delete(k); }
  };
  const hint = { textContent: '', dataset: {} };
  const form = {
    action: '/api/auth/signup',
    elements: {
      namedItem(name) {
        if (name === 'password') return passwordInput;
        if (name === 'confirmPassword') return confirmInput;
        return null;
      }
    },
    getAttribute: () => '/api/auth/signup',
    querySelector(sel) {
      if (sel === '[data-password-match]') return hint;
      if (sel === 'button[type="submit"]') return { disabled: false };
      return null;
    },
    addEventListener() {}
  };

  runInNewContext(readFileSync('frontend/features/authentication/auth.js', 'utf8'), {
    URLSearchParams,
    window: { location: { search: '', hash: '', assign() {} }, addEventListener() {} },
    document: {
      querySelector: sel => (sel === '[data-account-form]' ? form : null),
      getElementById: () => ({ textContent: '', dataset: {}, setAttribute() {} })
    },
    fetch: async () => ({ ok: false, json: async () => ({}) })
  });

  confirmInput.value = 'Secret999';
  confirmListeners.get('input')();
  assert.equal(hint.textContent, 'Passwords do not match.');
  assert.equal(hint.dataset.tone, 'error');
  assert.equal(confirmAttrs.get('aria-invalid'), 'true');

  confirmInput.value = 'Secret123';
  confirmListeners.get('input')();
  assert.equal(hint.textContent, 'Passwords match.');
  assert.equal(hint.dataset.tone, 'success');
  assert.equal(confirmAttrs.has('aria-invalid'), false);
});

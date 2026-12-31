import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import test from 'node:test';

test('auth pages include password visibility toggles and active nav markers', () => {
  const loginHtml = readFileSync('frontend/login.html', 'utf8');
  const signupHtml = readFileSync('frontend/signup.html', 'utf8');
  const resetHtml = readFileSync('frontend/reset-password.html', 'utf8');
  const verifyHtml = readFileSync('frontend/verify-reset-code.html', 'utf8');

  assert.match(loginHtml, /href="\.\/login\.html" aria-current="page"/);
  assert.match(loginHtml, /data-toggle-password/);
  assert.doesNotMatch(loginHtml, /autocomplete="off"/);

  assert.match(signupHtml, /href="\.\/signup\.html" aria-current="page"/);
  assert.equal((signupHtml.match(/data-toggle-password/g) ?? []).length, 2);
  assert.doesNotMatch(signupHtml, /local wireframe/i);

  assert.equal((resetHtml.match(/data-toggle-password/g) ?? []).length, 2);
  assert.match(verifyHtml, />Verify code</);
});

test('auth.js toggles password visibility and updates aria-pressed', () => {
  const listeners = new Map();
  let focused = false;
  const passwordInput = { type: 'password', focus() { focused = true; } };
  const attrs = new Map([['aria-pressed', 'false'], ['aria-label', 'Show password']]);
  const toggle = {
    textContent: 'Show',
    closest(selector) {
      if (selector === '[data-toggle-password]') return toggle;
      if (selector === '.password-field') return { querySelector: () => passwordInput };
      return null;
    },
    getAttribute(name) { return attrs.get(name) ?? null; },
    setAttribute(name, value) { attrs.set(name, value); }
  };
  const form = {
    action: '/api/auth/login',
    elements: { namedItem: () => null },
    getAttribute: name => (name === 'action' ? '/api/auth/login' : null),
    querySelector: selector => (selector === 'button[type="submit"]' ? { disabled: false } : null),
    addEventListener(type, fn) { listeners.set(type, fn); },
    reset() {}
  };

  runInNewContext(readFileSync('frontend/features/authentication/auth.js', 'utf8'), {
    URLSearchParams,
    window: { location: { search: '', hash: '', assign() {} }, addEventListener() {} },
    document: {
      querySelector: selector => (selector === '[data-account-form]' ? form : null),
      getElementById: () => ({ textContent: '', dataset: {}, setAttribute() {} })
    },
    fetch: async () => ({ ok: false, json: async () => ({}) })
  });

  listeners.get('click')({ target: toggle });
  assert.equal(passwordInput.type, 'text');
  assert.equal(toggle.textContent, 'Hide');
  assert.equal(attrs.get('aria-pressed'), 'true');
  assert.equal(attrs.get('aria-label'), 'Hide password');
  assert.equal(focused, true);
});

test('password-reset.js strips non-digits and marks filled and active OTP slots', () => {
  const codeListeners = new Map();
  const codeInput = {
    value: '',
    required: true,
    inputMode: 'numeric',
    addEventListener(type, fn) { codeListeners.set(type, fn); },
    removeAttribute() {}
  };
  const slots = Array.from({ length: 6 }, () => ({ textContent: '', dataset: {} }));
  const form = {
    hidden: true,
    dataset: { passwordReset: 'verify' },
    elements: { code: codeInput, namedItem: () => null },
    querySelectorAll: selector => (selector === '.otp-slots span' ? slots : []),
    querySelector: () => ({ disabled: false }),
    addEventListener() {}
  };
  const emailNote = { textContent: '', hidden: true };
  const doc = {
    activeElement: codeInput,
    querySelector: selector => (selector === '[data-password-reset]' ? form : null),
    getElementById: id => (id === 'reset-email-note' ? emailNote : { textContent: '', dataset: {}, setAttribute() {} })
  };

  runInNewContext(readFileSync('frontend/features/authentication/password-reset.js', 'utf8'), {
    window: { location: { assign() {}, replace() {} }, addEventListener() {} },
    document: doc,
    sessionStorage: {
      getItem: () => JSON.stringify({ requestId: 'req-1', email: 'user@example.test', sample: false })
    }
  });

  codeInput.value = '12a 34b';
  codeListeners.get('input')();
  assert.equal(codeInput.value, '1234');
  assert.deepEqual(slots.map(s => s.textContent), ['1', '2', '3', '4', '', '']);
  assert.deepEqual(slots.map(s => s.dataset.filled), ['true', 'true', 'true', 'true', 'false', 'false']);
  assert.deepEqual(slots.map(s => s.dataset.active), ['false', 'false', 'false', 'false', 'true', 'false']);
});

test('business-lookup.js matches partial business names and UENs case-insensitively', async () => {
  const ctx = { window: {} };
  runInNewContext(readFileSync('frontend/features/account-management/business-lookup.js', 'utf8'), ctx);
  const { findByUenOrName } = ctx.window.ShieldBusinessLookup;

  const partial = await findByUenOrName('meridian');
  assert.equal(partial?.name, 'Meridian Goods');
  assert.equal(partial?.uen, 'T26LL1234D');

  const exactUen = await findByUenOrName('t26lp0142k');
  assert.equal(exactUen?.name, 'AIP Crossroad Limited Partnership');
  assert.match(exactUen?.address, /^9 Temasek Boulevard/);

  assert.equal(await findByUenOrName('   '), null);
});

test('normal SME signup signs the user in immediately and opens the workspace landing flow', async () => {
  const { Readable } = await import('node:stream');
  const { createAuth } = await import('../backend/src/auth.js');
  const { handleAuth } = createAuth({}, { demoEnabled: true });

  const payload = JSON.stringify({
    accountType: 'sme',
    email: 'fresh.owner@newco.example',
    displayName: 'Fresh Owner',
    password: 'Password123',
    confirmPassword: 'Password123'
  });

  const request = Readable.from([Buffer.from(payload)]);
  request.method = 'POST';
  request.headers = {
    origin: 'http://127.0.0.1:8080',
    'content-type': 'application/json'
  };

  let statusCode = 0;
  let responseHeaders = {};
  let responseBody = '';
  const response = {
    writeHead(status, headers = {}) {
      statusCode = status;
      responseHeaders = headers;
      return this;
    },
    end(chunk = '') {
      responseBody += chunk;
    }
  };

  await handleAuth(request, response, '/api/auth/signup', 'http://127.0.0.1:8080');
  assert.equal(statusCode, 201);
  assert.ok(responseHeaders['Set-Cookie'], 'Expected session cookie on signup.');
  const body = JSON.parse(responseBody);
  assert.match(body.destination, /^\/account\/as\/[a-f0-9-]{36}\/account\/sme$/);
});

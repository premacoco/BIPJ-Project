(() => {
  const key = 'shield-password-reset';
  const form = document.querySelector('[data-password-reset]');
  const step = form.dataset.passwordReset;
  const feedback = document.getElementById('reset-feedback');
  function setFeedback(message, tone = '') {
    if (!feedback) return;
    feedback.textContent = message;
    if (!message || !tone) delete feedback.dataset.tone;
    else feedback.dataset.tone = tone;
    feedback.setAttribute('role', message && tone === 'error' ? 'alert' : 'status');
  }
  let pending;
  try {
    pending = JSON.parse(sessionStorage.getItem(key));
  } catch {
    pending = null;
  }

  if (step === 'request') {
    window.addEventListener('pageshow', event => {
      if (event.persisted) form.reset();
    });
  } else if (!pending?.requestId || !pending.email) {
    setFeedback('Request a reset code to continue.', 'warning');
    return;
  } else if (step === 'complete' && !pending.resetToken) {
    window.location.replace('./verify-reset-code.html');
    return;
  } else if (step === 'verify') {
    if (pending.resetToken) {
      window.location.replace('./reset-password.html');
      return;
    }
    const emailNote = document.getElementById('reset-email-note');
    emailNote.textContent = pending.sample
      ? 'Enter any code or leave the boxes empty to try the reset.'
      : `If ${pending.email} is registered, its six-digit code is in the preview terminal. It expires after 10 minutes.`;
    emailNote.hidden = false;
    const code = form.elements.code;
    if (pending.sample) {
      code.required = false;
      code.inputMode = 'text';
      code.removeAttribute('pattern');
    }
    const slots = [...form.querySelectorAll('.otp-slots span')];
    const showCode = () => {
      if (!pending.sample) {
        const digitsOnly = code.value.replace(/\D/g, '').slice(0, 6);
        if (code.value !== digitsOnly) code.value = digitsOnly;
      }
      const focused = document.activeElement === code;
      const activeIndex = focused ? Math.min(code.value.length, slots.length - 1) : -1;
      slots.forEach((slot, index) => {
        const char = code.value[index] ?? '';
        slot.textContent = char;
        slot.dataset.filled = String(Boolean(char));
        slot.dataset.active = String(index === activeIndex);
      });
    };
    code.addEventListener('input', showCode);
    code.addEventListener('focus', showCode);
    code.addEventListener('blur', showCode);
    code.addEventListener('keyup', showCode);
    code.addEventListener('click', showCode);
    showCode();
  }
  form.hidden = false;

  form.addEventListener('click', event => {
    const toggle = event.target.closest?.('[data-toggle-password]');
    if (!toggle) return;
    const input = toggle.closest('.password-field')?.querySelector('input');
    if (!input) return;
    const reveal = input.type === 'password';
    input.type = reveal ? 'text' : 'password';
    toggle.textContent = reveal ? 'Hide' : 'Show';
    toggle.setAttribute('aria-pressed', String(reveal));
    toggle.setAttribute('aria-label', (toggle.getAttribute('aria-label') || 'Show password').replace(/^(Show|Hide)/, reveal ? 'Hide' : 'Show'));
    input.focus();
  });

  const passwordField = form.elements.namedItem('password');
  const confirmPassword = form.elements.namedItem('confirmPassword');
  const passwordMatchHint = form.querySelector('[data-password-match]');
  function updatePasswordMatch() {
    if (!confirmPassword || !passwordField) return;
    if (!confirmPassword.value) {
      confirmPassword.removeAttribute('aria-invalid');
      if (passwordMatchHint) {
        passwordMatchHint.textContent = '';
        delete passwordMatchHint.dataset.tone;
      }
      return;
    }
    const matches = passwordField.value === confirmPassword.value;
    if (matches) confirmPassword.removeAttribute('aria-invalid');
    else confirmPassword.setAttribute('aria-invalid', 'true');
    if (passwordMatchHint) {
      passwordMatchHint.textContent = matches ? 'Passwords match.' : 'Passwords do not match.';
      passwordMatchHint.dataset.tone = matches ? 'success' : 'error';
    }
  }
  passwordField?.addEventListener('input', updatePasswordMatch);
  confirmPassword?.addEventListener('input', updatePasswordMatch);
  const submit = form.querySelector('button[type="submit"]');
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(form));
    if (step === 'complete' && fields.password !== fields.confirmPassword) {
      confirmPassword?.setAttribute('aria-invalid', 'true');
      setFeedback('Passwords must match.', 'error');
      confirmPassword?.focus();
      return;
    }
    if (step === 'request') fields.email = fields.email.trim().toLowerCase();
    else Object.assign(fields, pending);

    submit.disabled = true;
    setFeedback('');
    try {
      const response = await fetch(form.action, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(fields)
      });
      const result = await response.json();
      if (!response.ok) {
        setFeedback(result.error || 'Could not complete the request.', 'error');
        return;
      }
      if (step === 'request') {
        const sample = result.sample === true;
        const sameRequest = pending?.email === fields.email && pending.requestId === result.requestId && pending.sample === sample;
        const request = sameRequest ? pending : { email: fields.email, requestId: result.requestId, sample };
        sessionStorage.setItem(key, JSON.stringify(request));
        window.location.assign(request.resetToken ? './reset-password.html' : './verify-reset-code.html');
      } else if (step === 'verify') {
        sessionStorage.setItem(key, JSON.stringify({ ...pending, resetToken: result.resetToken }));
        window.location.replace('./reset-password.html');
      } else {
        sessionStorage.removeItem(key);
        window.location.assign(result.destination);
      }
    } catch {
      setFeedback('Could not complete the request. Open this page through the local preview and try again.', 'error');
    } finally {
      submit.disabled = false;
    }
  });
})();

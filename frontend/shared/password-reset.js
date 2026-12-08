(() => {
  const key = 'shield-password-reset';
  const form = document.querySelector('[data-password-reset]');
  const step = form.dataset.passwordReset;
  const feedback = document.getElementById('reset-feedback');
  let pending;
  try {
    pending = JSON.parse(sessionStorage.getItem(key));
  } catch {
    pending = null;
  }

  if (step === 'request') {
    if (pending?.email) form.elements.email.value = pending.email;
    fetch('/api/auth/demo').then(response => response.ok ? response.json() : null).then(demo => {
      if (!demo?.enabled) return;
      document.getElementById('issued-reset-option').hidden = false;
      form.elements.issuedCode.disabled = false;
    }).catch(() => { /* The reset form remains available. */ });
  } else if (!pending?.requestId || !pending.email) {
    feedback.textContent = 'Request a reset code to continue.';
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
    const showCode = () => slots.forEach((slot, index) => { slot.textContent = code.value[index] ?? ''; });
    code.addEventListener('input', showCode);
    showCode();
  }
  form.hidden = false;

  const submit = form.querySelector('button[type="submit"]');
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(form));
    if (step === 'complete' && fields.password !== fields.confirmPassword) {
      feedback.textContent = 'Passwords must match.';
      form.elements.confirmPassword.focus();
      return;
    }
    if (step === 'request') fields.email = fields.email.trim().toLowerCase();
    else Object.assign(fields, pending);

    submit.disabled = true;
    feedback.textContent = '';
    try {
      const response = await fetch(form.action, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(fields)
      });
      const result = await response.json();
      if (!response.ok) {
        feedback.textContent = result.error;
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
      feedback.textContent = 'Could not complete the request. Open this page through the local preview and try again.';
    } finally {
      submit.disabled = false;
    }
  });
})();

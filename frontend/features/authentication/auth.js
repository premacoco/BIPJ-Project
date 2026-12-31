(() => {
  const form = document.querySelector('[data-account-form]');
  if (!form) return;

  function setFeedback(element, message, tone = '') {
    if (!element) return;
    element.textContent = message;
    if (!message || !tone) delete element.dataset.tone;
    else element.dataset.tone = tone;
    element.setAttribute('role', message && tone === 'error' ? 'alert' : 'status');
  }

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

  const accountType = form.elements.namedItem('accountType');
  if (accountType) {
    const invite = form.querySelector('[data-insurer-invite]');
    const code = form.elements.namedItem('inviteCode');
    const requestInvite = form.querySelector('[data-request-insurer-invite]');
    const inviteFeedback = form.querySelector('[data-insurer-invite-feedback]');
    const inviteHelp = form.querySelector('#invite-help');
    const standardHelp = inviteHelp.textContent;
    function updateInvite() {
      const sample = accountType.value === 'sample-insurer';
      const insurer = sample || accountType.value === 'insurer';
      invite.hidden = !insurer;
      code.disabled = !insurer;
      code.required = insurer && !sample;
      requestInvite.hidden = sample;
      inviteHelp.textContent = sample
        ? 'Use a fictional email. You can enter any invite code or leave it blank.'
        : standardHelp;
    }
    accountType.addEventListener('change', () => {
      code.value = '';
      setFeedback(inviteFeedback, '');
      updateInvite();
    });
    updateInvite();
    fetch('/api/auth/demo').then(response => response.ok ? response.json() : null).then(demo => {
      if (!demo?.enabled) return;
      for (const [role, label] of [['sme', 'SME (business setup)'], ['insurer', 'Insurer (issued invite)']]) {
        const sample = accountType.querySelector(`option[value="sample-${role}"]`);
        const standard = accountType.querySelector(`option[value="${role}"]`);
        standard.textContent = label;
        standard.before(sample);
        sample.hidden = false;
        sample.disabled = false;
      }
    }).catch(() => { /* Standard signup remains available. */ });

    const email = form.elements.namedItem('email');
    let lastInviteEmail = '';
    email.addEventListener('input', () => {
      if (lastInviteEmail && email.value.trim().toLowerCase() !== lastInviteEmail) {
        lastInviteEmail = '';
        setFeedback(inviteFeedback, '');
      }
    });
    requestInvite.addEventListener('click', async () => {
      if (!email.reportValidity()) return;
      const recipient = email.value.trim();
      requestInvite.disabled = true;
      setFeedback(inviteFeedback, '');
      try {
        const response = await fetch('/api/auth/insurer-invites', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: recipient })
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.error ?? 'Could not request an insurer invite.');
        if (accountType.value !== 'insurer') return;
        code.value = '';
        lastInviteEmail = recipient.toLowerCase();
        setFeedback(
          inviteFeedback,
          `Code issued for ${recipient} at ${result.organisation}. Check the preview terminal. It expires in ${result.expiresInMinutes} minutes.`,
          'success'
        );
        code.focus();
      } catch (error) {
        if (accountType.value === 'insurer') {
          setFeedback(inviteFeedback, error.message || 'Could not request an insurer invite.', 'error');
        }
      } finally {
        requestInvite.disabled = false;
      }
    });
    const displayName = form.elements.namedItem('displayName');
    const useSuggestion = form.querySelector('[data-suggest-name]');
    let suggestion = '';
    function suggestName() {
      const words = email.value.trim().split('@')[0].split('+')[0].split(/[._-]/);
      const looksLikeName = email.validity.valid && email.value.includes('@') &&
        words.length > 1 && words.every(word => /^\p{L}+$/u.test(word));
      suggestion = looksLikeName ? words.map(word => word[0].toUpperCase() + word.slice(1).toLowerCase()).join(' ') : '';
      useSuggestion.hidden = !suggestion || Boolean(displayName.value.trim()) || suggestion.length > 80;
      useSuggestion.textContent = `Use ${suggestion}`;
    }
    email.addEventListener('input', suggestName);
    displayName.addEventListener('input', suggestName);
    useSuggestion.addEventListener('click', () => {
      displayName.value = suggestion;
      useSuggestion.hidden = true;
      displayName.focus();
    });
    suggestName();
  }

  const feedback = document.getElementById('account-feedback');
  const search = new URLSearchParams(window.location.search);
  const sampleAccounts = document.getElementById('sample-accounts');
  if (sampleAccounts) {
    fetch('/api/auth/demo').then(response => response.ok ? response.json() : null).then(demo => {
      if (!demo?.enabled) return;
      sampleAccounts.hidden = false;
      const wasReset = search.get('sampleReset') === '1';
      sampleAccounts.open = wasReset || window.location.hash === '#sample-accounts';
      document.getElementById('sample-reset-feedback').hidden = !wasReset;
    }).catch(() => { /* The standard login form is usable without sample accounts. */ });
  }
  if (form.getAttribute('action') === '/api/auth/login') {
    window.addEventListener('pageshow', event => {
      if (event.persisted) form.reset();
    });
    if (search.get('registered') === '1') setFeedback(feedback, 'Account created. Log in to continue.', 'success');
    if (search.get('reset') === '1') setFeedback(feedback, 'Password updated. Log in with your new password.', 'success');
    if (search.get('samplePasswordReset') === '1') setFeedback(feedback, 'Reset walkthrough complete. Create a sample account to try saving a new password.', 'success');
  }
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
    if ('confirmPassword' in fields && fields.password !== fields.confirmPassword) {
      confirmPassword?.setAttribute('aria-invalid', 'true');
      setFeedback(feedback, 'Passwords must match.', 'error');
      confirmPassword?.focus();
      return;
    }
    submit.disabled = true;
    setFeedback(feedback, '');
    try {
      const response = await fetch(form.action, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fields)
      });
      if (response.status >= 500) throw new Error('Server error');
      const result = await response.json();
      if (response.ok) window.location.assign(result.destination);
      else setFeedback(feedback, result.error || 'Could not complete the request.', 'error');
    } catch {
      setFeedback(feedback, 'Open the project through the local preview server and try again.', 'error');
    } finally {
      submit.disabled = false;
    }
  });
})();

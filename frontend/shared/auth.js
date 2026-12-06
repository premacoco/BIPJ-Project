(() => {
  const form = document.querySelector('[data-account-form]');
  if (!form) return;

  const accountType = form.elements.namedItem('accountType');
  if (accountType) {
    const invite = form.querySelector('[data-insurer-invite]');
    const code = form.elements.namedItem('inviteCode');
    function updateInvite() {
      const insurer = accountType.value === 'insurer';
      invite.hidden = !insurer;
      code.disabled = !insurer;
      code.required = insurer;
    }
    accountType.addEventListener('change', updateInvite);
    updateInvite();

    const email = form.elements.namedItem('email');
    const requestInvite = form.querySelector('[data-request-insurer-invite]');
    const inviteFeedback = form.querySelector('[data-insurer-invite-feedback]');
    requestInvite.addEventListener('click', async () => {
      if (!email.reportValidity()) return;
      const recipient = email.value.trim();
      requestInvite.disabled = true;
      inviteFeedback.textContent = '';
      try {
        const response = await fetch('/api/auth/insurer-invites', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: recipient })
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? 'Could not request an insurer invite.');
        code.value = '';
        inviteFeedback.textContent = `Code issued for ${recipient} at ${result.organisation}. Check the preview terminal. It expires in ${result.expiresInMinutes} minutes.`;
        code.focus();
      } catch (error) {
        inviteFeedback.textContent = error.message;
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
      document.getElementById('sample-reset-feedback').hidden = search.get('sampleReset') !== '1';
    }).catch(() => { /* The standard login form is usable without sample accounts. */ });
  }
  const registered = search.get('registered') === '1';
  if (registered && form.getAttribute('action') === '/api/auth/login') {
    feedback.textContent = 'Account created. Log in to continue.';
  }
  const submit = form.querySelector('button[type="submit"]');
  form.addEventListener('submit', async event => {
    event.preventDefault();
    submit.disabled = true;
    feedback.textContent = '';
    try {
      const response = await fetch(form.action, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(Object.fromEntries(new FormData(form)))
      });
      if (response.status >= 500) throw new Error('Server error');
      const result = await response.json();
      if (response.ok) window.location.assign(result.destination);
      else feedback.textContent = result.error;
    } catch {
      feedback.textContent = 'Open the project through the local preview server and try again.';
    } finally {
      submit.disabled = false;
    }
  });
})();

(() => {
  const shell = document.querySelector('[data-profile-shell]');
  if (shell) ShieldShell.bindNavigation(shell);

  let initialized = false;
  function init() {
    if (initialized) return;
    const card = document.querySelector('[data-personal-profile]');
    if (!card || card.hidden) return;
    initialized = true;

  card.innerHTML = `
    <h2 id="profile-details-heading">Personal details</h2>
    <div class="profile-identity" hidden>
      <span class="profile-initials" aria-hidden="true"></span>
      <div class="profile-identity-text">
        <strong id="profile-name"></strong>
        <p id="profile-email"></p>
      </div>
      <button type="button" class="secondary" id="edit-profile-name">Edit name</button>
    </div>
    <form id="profile-name-form" class="profile-edit" action="/api/auth/profile" hidden>
      <label>Display name<input name="displayName" autocomplete="name" maxlength="80" required></label>
      <div class="actions">
        <button type="submit">Save name</button>
        <button type="button" class="secondary" id="cancel-profile-edit">Cancel</button>
      </div>
    </form>
    <p class="feedback" id="profile-name-feedback" role="status"></p>`;

  const identity = card.querySelector('.profile-identity');
  const initials = card.querySelector('.profile-initials');
  const name = document.getElementById('profile-name');
  const email = document.getElementById('profile-email');
  const edit = document.getElementById('edit-profile-name');
  const form = document.getElementById('profile-name-form');
  const cancel = document.getElementById('cancel-profile-edit');
  const input = form.elements.namedItem('displayName');
  const submit = form.querySelector('[type="submit"]');
  const feedback = document.getElementById('profile-name-feedback');
  let savedName = '';

  function setFeedback(message, tone = '') {
    feedback.textContent = message;
    if (!message || !tone) delete feedback.dataset.tone;
    else feedback.dataset.tone = tone;
    feedback.setAttribute('role', message && tone === 'error' ? 'alert' : 'status');
  }

  function renderName(displayName) {
    savedName = displayName;
    name.textContent = displayName || 'Add your name';
    const words = (displayName || email.textContent).trim().split(/\s+/);
    const first = Array.from(words[0])[0] ?? '';
    const last = words.length > 1 ? Array.from(words.at(-1))[0] : '';
    initials.textContent = (first + last).toUpperCase();
  }

  async function loadPersonalDetails() {
    try {
      const response = await fetch(ShieldShell.accountPath('/api/auth/session'));
      if (!response.ok) throw new Error('Could not load your personal details.');
      const account = await response.json();
      if (!account.role) {
        window.location.replace('/login.html');
        return;
      }
      email.textContent = account.email;
      renderName(account.displayName);
      identity.hidden = false;
    } catch (error) {
      setFeedback(error.message, 'error');
    }
  }
  loadPersonalDetails();

  function finishEditing() {
    form.hidden = true;
    edit.hidden = false;
    edit.focus();
  }

  edit.addEventListener('click', () => {
    input.value = savedName;
    setFeedback('');
    edit.hidden = true;
    form.hidden = false;
    input.focus();
  });
  cancel.addEventListener('click', finishEditing);

  form.addEventListener('submit', async event => {
    event.preventDefault();
    submit.disabled = true;
    cancel.disabled = true;
    setFeedback('');
    try {
      const response = await fetch(ShieldShell.accountPath(form.getAttribute('action')), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ displayName: input.value.trim() })
      });
      if (response.status === 401) {
        window.location.assign('/login.html');
        return;
      }
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? 'Could not save your name.');
      renderName(result.displayName);
      document.querySelectorAll('[data-account-name]').forEach(label => {
        label.textContent = savedName;
        label.hidden = false;
      });
      finishEditing();
      setFeedback('Name updated.', 'success');
    } catch (error) {
      setFeedback(error.message, 'error');
    } finally {
      submit.disabled = false;
      cancel.disabled = false;
    }
  });
  }

  window.ShieldPersonalProfile = { init };
  init();
})();

(() => {
  const name = document.getElementById('profile-name');
  const edit = document.getElementById('edit-profile-name');
  const form = document.getElementById('profile-name-form');
  const cancel = document.getElementById('cancel-profile-edit');
  const input = form.elements.namedItem('displayName');
  const submit = form.querySelector('[type="submit"]');
  const feedback = document.getElementById('profile-name-feedback');
  let savedName = name.textContent;
  if (!savedName) name.textContent = 'Add your name';

  ShieldShell.bindNavigation(document.querySelector('[data-profile-shell]'));
  if (document.body.dataset.accountRole === 'sme') {
    document.getElementById('profile-organisation').textContent = Shield.state.profile.name;
    document.getElementById('profile-business-link').hidden = false;
  }

  function finishEditing() {
    form.hidden = true;
    edit.hidden = false;
    edit.focus();
  }

  edit.addEventListener('click', () => {
    input.value = savedName;
    feedback.textContent = '';
    edit.hidden = true;
    form.hidden = false;
    input.focus();
  });
  cancel.addEventListener('click', finishEditing);

  form.addEventListener('submit', async event => {
    event.preventDefault();
    submit.disabled = true;
    cancel.disabled = true;
    feedback.textContent = '';
    try {
      const response = await fetch(form.action, {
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
      savedName = result.displayName;
      name.textContent = savedName;
      finishEditing();
      feedback.textContent = 'Name updated.';
    } catch (error) {
      feedback.textContent = error.message;
    } finally {
      submit.disabled = false;
      cancel.disabled = false;
    }
  });
})();

(() => {
  const form = document.getElementById('profile-form');
  for (const [field, value] of Object.entries(Shield.state.profile)) {
    form.elements.namedItem(field).value = value;
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    const profile = Shield.formValues(form);
    if (!profile.name || !profile.uen) {
      Shield.notify('profile-feedback', 'Enter a business name and UEN.');
      return;
    }
    Shield.state.profile = profile;
    Shield.save();
    document.querySelector('[data-organisation]').textContent = profile.name;
    Shield.notify('profile-feedback', 'Business profile saved.');
  });
})();

(() => {
  const form = document.getElementById('profile-form');
  const website = form.elements.namedItem('website');
  const businessName = form.elements.namedItem('name');
  const useSuggestion = document.getElementById('use-company-name');
  for (const [field, value] of Object.entries(Shield.state.profile)) {
    const input = form.elements.namedItem(field);
    if (input) input.value = value;
  }

  function companyFromWebsite(value) {
    try {
      const url = new URL(value);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
      const parts = url.hostname.replace(/\.$/, '').split('.');
      const countrySuffix = parts.at(-1).length === 2 &&
        ['com', 'co', 'net', 'org', 'gov', 'edu', 'ac'].includes(parts.at(-2));
      const label = parts.at(countrySuffix ? -3 : -2) ?? '';
      if (!/^[a-z0-9-]+$/.test(label) || !/[a-z]/.test(label) || label.startsWith('xn--')) return '';
      return label.split('-').filter(Boolean).map(word => word[0].toUpperCase() + word.slice(1)).join(' ');
    } catch {
      return '';
    }
  }

  let suggestion = '';
  function updateSuggestion() {
    suggestion = companyFromWebsite(website.value);
    useSuggestion.hidden = !suggestion || businessName.value.trim().toLowerCase() === suggestion.toLowerCase();
    useSuggestion.textContent = `Use ${suggestion}`;
  }
  website.addEventListener('input', updateSuggestion);
  businessName.addEventListener('input', updateSuggestion);
  useSuggestion.addEventListener('click', () => {
    businessName.value = suggestion;
    updateSuggestion();
    businessName.focus();
  });
  updateSuggestion();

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

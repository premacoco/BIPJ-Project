(() => {
  const options = [
    {
      name: 'Digital operations', providers: 'Summit Digital (Demo)',
      premium: 680, covers: [['Cyber', 'Incident response and data recovery', 50000]],
      exclusions: 'Known incidents and outages limited to third-party platforms.'
    },
    {
      name: 'Stock and shipments', providers: 'Harbour Assurance and Strait Mutual (Demo)',
      premium: 1050, covers: [['Assets', 'Stock and contents', 100000], ['Supply chain', 'Goods in transit', 50000]],
      exclusions: 'Routine wear, packaging faults and loss caused solely by shipment delays.'
    },
    {
      name: 'Continuity bundle', providers: 'Summit Digital and Harbour Assurance (Demo)',
      premium: 1680, covers: [['Cyber', 'Incident response', 100000], ['Assets', 'Equipment and contents', 200000], ['Supply chain', 'Named supplier interruption', 75000]],
      exclusions: 'Unlisted suppliers and equipment that fails through routine wear.'
    }
  ];
  const form = document.getElementById('options-filters');
  const list = document.getElementById('insurance-options');
  const gapCategory = new URLSearchParams(window.location.search).get('category');
  if (ShieldDemoData.categories.includes(gapCategory)) form.elements.namedItem('category').value = gapCategory;

  function render() {
    const { category, budget } = Shield.formValues(form);
    if (!form.checkValidity()) {
      Shield.notify('options-note', 'Enter an annual budget between 0 and 10,000,000 SGD.');
      list.innerHTML = '';
      return;
    }

    const matches = options.filter(option =>
      (!category || option.covers.some(([risk]) => risk === category)) &&
      (budget === '' || option.premium <= Number(budget))
    );
    const relevantGaps = Shield.state.gaps.filter(gap => !category || gap.category === category);
    const uncovered = Shield.totalUncovered(relevantGaps);
    const gapNote = uncovered > 0
      ? ` · Estimated uncovered gap amount${category ? ` (${category})` : ''}: ${Shield.money(uncovered)}`
      : '';
    Shield.notify('options-note', `${matches.length} fictional ${matches.length === 1 ? 'option' : 'options'} shown${gapNote}`);
    list.innerHTML = matches.length ? matches.map(option => `
      <article class="panel option">
        <h2>${option.name}</h2>
        <p>${option.providers}</p>
        <p><strong>${Shield.money(option.premium)}</strong> / year (illustrative)</p>
        <ul class="plain-list">${option.covers.map(([risk, cover, limit]) =>
          `<li><strong>${risk}</strong><p>${cover} · ${Shield.money(limit)}</p></li>`).join('')}</ul>
        <p class="exclusions"><strong>Example exclusions</strong><br>${option.exclusions}</p>
      </article>`).join('') : '<p class="empty-state">No fictional options match your filters. Try a higher budget or a different category.</p>';
  }

  form.addEventListener('input', render);
  form.addEventListener('submit', event => event.preventDefault());
  render();
})();

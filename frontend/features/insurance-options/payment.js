(() => {
  const { escape, money, date } = Shield;
  const options = ShieldDemoData.insuranceOptions;
  const container = document.getElementById('payment-content');

  const selected = [...new Set(Shield.state.bundle)]
    .map(id => options.find(option => option.id === id))
    .filter(Boolean);

  if (!selected.length) {
    container.innerHTML = `
      <section class="panel">
        <h2>No policies selected</h2>
        <p class="empty-state">Select at least one policy option before accessing the payment page.</p>
        <p><a class="button" href="./index.html">Return to insurance options</a></p>
      </section>`;
    window.location.replace('./index.html');
    return;
  }

  const totalPremium = selected.reduce((sum, option) => sum + option.premium, 0);

  container.innerHTML = `
    <div class="two-columns">
      <section class="panel" aria-labelledby="order-heading">
        <div class="section-row">
          <h2 id="order-heading">Bundle summary</h2>
          <a href="./index.html">Edit selection</a>
        </div>
        <ul class="plain-list">
          ${selected.map(option => `
            <li>
              <div class="section-row">
                <strong>${escape(option.name)}</strong>
                <strong>${money(option.premium)} / year</strong>
              </div>
              <p>${escape(option.providers)}</p>
              <p>${option.covers.map(([risk, cover, limit]) => `${escape(risk)}: ${escape(cover)} (${money(limit)})`).join(' · ')}</p>
            </li>`).join('')}
        </ul>
        <div class="section-row">
          <strong>Total annual premium (illustrative)</strong>
          <strong>${money(totalPremium)}</strong>
        </div>
      </section>
      <section class="panel" aria-labelledby="checkout-heading">
        <h2 id="checkout-heading">Fictional payment details</h2>
        <form id="payment-form">
          <label>Payment method
            <select name="method" required>
              <option>Corporate card (Demo)</option>
              <option>PayNow Corporate (Demo)</option>
              <option>GIRO (Demo)</option>
            </select>
          </label>
          <label>Billing organisation
            <input name="organisation" required maxlength="100" value="${escape(Shield.state.profile.name)}">
          </label>
          <label>Billing email (fictional)
            <input name="email" type="email" required maxlength="120" placeholder="finance@demo-sme.example">
          </label>
          <label class="checkbox">
            <input type="checkbox" name="confirm" required>
            I understand this is a simulated prototype checkout and no real payment or insurance policy is issued.
          </label>
          <p class="feedback" id="payment-feedback" role="status"></p>
          <div class="actions">
            <button type="submit">Confirm demo payment (${money(totalPremium)})</button>
            <a class="button secondary" href="./index.html">Back to options</a>
          </div>
        </form>
      </section>
    </div>`;

  const form = document.getElementById('payment-form');
  form.addEventListener('submit', event => {
    event.preventDefault();
    const { method, organisation, email, confirm } = Shield.formValues(form);
    if (!organisation || !email || confirm !== 'on') {
      Shield.notify('payment-feedback', 'Complete all fictional billing fields and confirm the demo notice.');
      return;
    }

    const renewalDate = ShieldDemoData.dateFromToday(365);
    for (const option of selected) {
      for (const [risk, cover, limit] of option.covers) {
        Shield.state.policies.push({
          id: Shield.uid(),
          name: `${option.name} — ${cover}`,
          insurer: option.providers,
          category: risk,
          limit,
          renewal: renewalDate,
          source: 'Demo bundle checkout'
        });
      }
    }

    Shield.state.bundle = [];
    Shield.save();

    const reference = `DEMO-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    const today = ShieldDemoData.dateFromToday();
    container.innerHTML = `
      <section class="panel" aria-live="polite">
        <div class="section-row">
          <h2>Demo payment recorded</h2>
          <span class="badge">${escape(reference)}</span>
        </div>
        <p>Simulated payment of <strong>${money(totalPremium)}</strong> via <strong>${escape(method)}</strong> on ${date(today)} for <strong>${escape(organisation)}</strong> (${escape(email)}).</p>
        <p>The selected fictional cover items have been added to your policy records. Open <strong>My policies &amp; gaps</strong> to verify them against any flagged coverage gaps.</p>
        <div class="actions">
          <a class="button" href="../policies-gaps/policies.html">Review policies &amp; gaps</a>
          <a class="button secondary" href="./index.html">Back to insurance options</a>
        </div>
      </section>`;
  });
})();

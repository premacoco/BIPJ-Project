(() => {
  const { escape, money, date } = Shield;
  const options = ShieldDemoData.insuranceOptions;
  const container = document.getElementById('payment-content');

  const selected = [...new Set(Shield.state.bundle)]
    .map(id => options.find(option => option.id === id))
    .filter(option => option && !Shield.isOptionPurchased(option));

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

  const { totalPremium } = Shield.summarizeBundle(selected);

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
            </li>`).join('')}
        </ul>
        ${Shield.renderBundleSummary(selected)}
      </section>
      <section class="panel" aria-labelledby="checkout-heading">
        <h2 id="checkout-heading">Fictional payment details</h2>
        <form id="payment-form">
          <label>Payment method
            <select name="method" required>
              <option>Corporate card</option>
              <option>PayNow Corporate</option>
              <option>GIRO</option>
            </select>
          </label>
          <label>Card number (fictional)
            <input name="cardNumber" type="text" inputmode="numeric" autocomplete="off" required minlength="13" maxlength="23" placeholder="0000 0000 0000 0000">
          </label>
          <label>Billing organisation
            <input name="organisation" required maxlength="100" value="${escape(Shield.state.profile.name)}">
          </label>
          <label>Billing email (fictional)
            <input name="email" type="email" required maxlength="120" placeholder="finance@example.test">
          </label>
          <label class="checkbox">
            <input type="checkbox" name="confirm" required>
            I understand this checkout records sample policy selections and payment details in this browser.
          </label>
          <p class="feedback" id="payment-feedback" role="status"></p>
          <div class="actions">
            <button type="submit">Record sample payment (${money(totalPremium)})</button>
            <a class="button secondary" href="./index.html">Back to options</a>
          </div>
        </form>
      </section>
    </div>`;

  const form = document.getElementById('payment-form');
  form.addEventListener('submit', event => {
    event.preventDefault();
    const { method, cardNumber, organisation, email, confirm } = Shield.formValues(form);
    const cardLength = cardNumber.replace(/\s+/g, '').length;
    if (!organisation || !email || confirm !== 'on') {
      Shield.notify('payment-feedback', 'Complete the sample billing details and confirm the checkout notice.');
      return;
    }
    if (cardLength < 13 || cardLength > 19) {
      Shield.notify('payment-feedback', 'Enter a card number between 13 and 19 characters.');
      return;
    }

    const renewalDate = ShieldDemoData.dateFromToday(365);
    for (const option of selected) {
      for (const [risk, cover, limit, insurer] of option.covers) {
        Shield.state.policies.push({
          id: Shield.uid(),
          optionId: option.id,
          name: `${option.name} — ${cover}`,
          insurer,
          category: risk,
          limit,
          renewal: renewalDate,
          source: 'Sample bundle checkout'
        });
      }
    }

    Shield.state.bundle = [];
    Shield.save();

    const reference = `PAY-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    const today = ShieldDemoData.dateFromToday();
    container.innerHTML = `
      <section class="panel" aria-live="polite">
        <div class="section-row">
          <h2>Payment record created</h2>
          <span class="badge">${escape(reference)}</span>
        </div>
        <p>Sample payment of <strong>${money(totalPremium)}</strong> via <strong>${escape(method)}</strong> on ${date(today)} for <strong>${escape(organisation)}</strong> (${escape(email)}).</p>
        <p>The selected fictional cover items have been added to your policy records. Open <strong>My policies &amp; gaps</strong> to verify them against any flagged coverage gaps.</p>
        <div class="actions">
          <a class="button" href="../policies-gaps/policies.html">Review policies &amp; gaps</a>
          <a class="button secondary" href="./index.html">Back to insurance options</a>
        </div>
      </section>`;
  });
})();

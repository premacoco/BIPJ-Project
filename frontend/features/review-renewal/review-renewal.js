(() => {
  const R = ShieldReview;
  const A = ShieldAccounting;
  const { escape: esc, money, date } = Shield;
  const $ = id => document.getElementById(id);
  const monitor = () => R.init(Shield.state);
  const icon = name => '<svg class="review-icon" aria-hidden="true" focusable="false"><use href="./review-icons.svg#' + name + '"></use></svg>';
  const empty = (name, text) => '<p class="empty-state review-empty">' + icon(name) + '<span>' + text + '</span></p>';
  const manual = $('business-change-form');
  const financial = $('financial-form');
  const preferences = $('reminder-form');
  function toggleCustomPeriod() {
    const custom = preferences.elements.cadence.value === 'Custom';
    $('custom-period').hidden = !custom;
    preferences.elements.customMonths.disabled = !custom;
    preferences.elements.customMonths.required = custom;
  }
  preferences.elements.cadence.addEventListener('change', toggleCustomPeriod);
  let pending = null;
  let renewalOffer = null;
  const renewalForm = $('renewal-form');
  function closeRenewal() { renewalOffer = null; $('renewal-review').hidden = true; }
  function renderRenewalOutcome() {
    if (!renewalOffer) return;
    const adjusted = renewalForm.elements.coverage.value === 'adjusted';
    const outcome = adjusted ? renewalOffer.adjusted : renewalOffer.existing;
    const limit = adjusted ? renewalOffer.recommendedLimit : renewalOffer.limit;
    const premium = adjusted ? renewalOffer.adjustedPremium : renewalOffer.existingPremium;
    $('renewal-outcome').innerHTML = facts([['Proposed coverage', money(limit)], ['Mock annual premium', money(premium)]]) +
      (outcome.gaps.length ? '<p class="badge warning">' + (adjusted ? 'Remaining potential coverage gaps' : 'Retaining existing coverage leaves potential coverage gaps') + '</p>' + outcome.gaps.map(coverage).join('') : '<p class="review-success">No quantified asset shortfall in this renewal scenario.</p>') +
      (!renewalOffer.scope.length ? '<p>This policy does not have a quantified exposure model in this prototype. Review its terms separately; no automatic limit adjustment is proposed.</p>' : '');
    $('renewal-gap-ack').hidden = !outcome.gaps.length;
    renewalForm.elements.acknowledge.required = Boolean(outcome.gaps.length);
    renewalForm.elements.acknowledge.checked = false;
  }
  function openRenewal(policyId, recommended = false, updateTiming) {
    if (processing) return;
    try {
      Shield.refresh();
      renewalOffer = ShieldRenewal.quote(Shield.state, policyId, ShieldDemoData.dateFromToday(), updateTiming);
      const policy = Shield.state.policies.find(p => p.id === policyId);
      if (!updateTiming && renewalOffer.recommendedLimit > renewalOffer.limit && !policy.cancelledOn && policy.renewal > ShieldDemoData.dateFromToday() && (!policy.startsOn || policy.startsOn <= ShieldDemoData.dateFromToday())) {
        updateTiming = 'renewal';
        renewalOffer = ShieldRenewal.quote(Shield.state, policyId, ShieldDemoData.dateFromToday(), updateTiming);
      }
      const q = renewalOffer;
      renewalForm.reset();
      $('coverage-update-timing').hidden = !updateTiming;
      $('coverage-update-notice').hidden = !updateTiming;
      renewalForm.elements.coverage.disabled = updateTiming === 'now';
      if (updateTiming) renewalForm.elements.updateTiming.value = updateTiming;
      message('renewal-cart-label', updateTiming === 'now' ? 'Add endorsement request to cart' : 'Add renewal to cart');
      message('renewal-checkout-notice', updateTiming ? 'Simulated coverage update. Premiums are mock estimates. Complete sample checkout to schedule renewal or submit an endorsement request. No real payment or insurer transaction occurs.' : 'Simulated renewal. Premiums are mock estimates. Add the renewal to your cart and complete sample checkout to update the policy. No real payment or insurer transaction occurs.');
      renewalForm.elements.coverage.querySelector('[value="adjusted"]').disabled = q.recommendedLimit === q.limit;
      if ((recommended || updateTiming) && q.recommendedLimit > q.limit) renewalForm.elements.coverage.value = 'adjusted';
      $('renewal-summary').innerHTML = '<div class="section-row"><h3>' + esc(q.policyName) + '</h3><span>' + esc(q.insurer) + '</span></div>' +
        facts([['Existing coverage', money(q.limit)], ['Current expiry', date(q.expiry)], updateTiming === 'now' ? ['Endorsement effective date', 'Awaiting insurer confirmation'] : ['Proposed expiry', date(q.renewal)]]) + (updateTiming === 'now' ? '<p>Your current policy term remains unchanged while the request is under review.</p>' : '<p>One-year term from ' + date(q.start) + '</p>') +
        (q.expiry < ShieldDemoData.dateFromToday() ? '<p class="badge warning">Expired policy: the simulated new term starts today. This does not cover a previous lapse.</p>' : '') +
        '<p>Latest completed business / coverage review: <strong>' + (monitor().lastReview ? date(monitor().lastReview) : 'Not completed yet — sample business data used') + '</strong></p>' +
        '<p>Update your information through the existing tracker, then reopen this renewal to refresh the offer.</p><a href="#business-tracker" id="renewal-update-business">Update business information</a>' +
        '<p>Recommended limit: ' + money(q.recommendedLimit) + '. Mock premiums use 0.8% of the chosen limit, minimum ' + money(300) + ' per year. Recommendations address recorded asset values; other policies and exclusions may need separate review.</p>';
      message('renewal-feedback', '');
      $('renewal-review').hidden = false;
      renderRenewalOutcome();
      focus('renewal-review');
    } catch (error) { message('renewal-success', error.message); }
  }
  $('renewals').addEventListener('click', event => {
    const button = event.target.closest('[data-renew-policy]');
    if (button) openRenewal(button.dataset.renewPolicy);
  });
  $('renewal-summary').addEventListener('click', event => {
    if (event.target.closest('#renewal-update-business')) closeRenewal();
  });
  renewalForm.elements.coverage.addEventListener('change', renderRenewalOutcome);
  renewalForm.elements.updateTiming.addEventListener('change', () => {
    if (renewalOffer) openRenewal(renewalOffer.policyId, true, renewalForm.elements.updateTiming.value);
  });
  $('cancel-renewal').addEventListener('click', closeRenewal);
  $('renewal-success').addEventListener('click', event => {
    if (event.target.closest('[data-view-renewal-cart]')) {
      event.preventDefault();
      // This link sits outside the cart; do not let the shell's outside-click
      // handler close the dropdown immediately after we open it.
      event.stopPropagation();
      const cart = document.querySelector('[data-bundle-cart]');
      cart.open = true;
      cart.querySelector('summary').focus();
      cart.scrollIntoView({ behavior: 'smooth', block: 'start' });
      message('renewal-success', '');
    } else if (event.target.closest('[data-dismiss-renewal-flash]')) {
      message('renewal-success', '');
      document.querySelector('[data-bundle-cart]').querySelector('summary').focus();
    }
  });
  renewalForm.addEventListener('submit', event => {
    event.preventDefault();
    if (!renewalOffer || processing) return;
    try {
      Shield.refresh();
      ShieldRenewal.addToCart(Shield.state, renewalOffer, renewalForm.elements.coverage.value, renewalForm.elements.acknowledge.checked);
      const endorsement = renewalOffer.updateTiming === 'now';
      const notice = save();
      closeRenewal();
      render();
      $('renewal-success').innerHTML = icon('check') + '<div><strong>' + (endorsement ? 'Endorsement request added to cart.' : 'Renewal successfully added to cart.') + '</strong><p>' + (endorsement ? 'Complete sample checkout to submit your request for insurer review.' : 'Complete sample checkout to finish your renewal.') + esc(notice) + '</p><a href="#sme-cart-heading" data-view-renewal-cart>View cart</a></div><button type="button" class="text-button" data-dismiss-renewal-flash aria-label="Dismiss renewal success message">Dismiss</button>';
      document.querySelector('[data-bundle-cart]').open = true;
      Shield.toast?.({
        title: endorsement ? 'Endorsement added to cart' : 'Renewal added to cart',
        message: `${renewalOffer.policyName} added to your bundle cart.`,
        openCart: true
      });
      $('renewal-success').focus();
    } catch (error) { message('renewal-feedback', error.message); }
  });
  let selectedMethod = null;
  let documentName = '';
  let processing = false;
  let uploadSequence = 0;
  let registeredEmail = Shield.smeWorkspace?.accountEmail || '';
  const display = (key, value) => R.fields[key]?.money ? money(value) : String(value ?? '—');
  const timestamp = value => new Date(value).toLocaleString('en-SG');
  // Presentation helpers only; assessment and renewal rules remain in their existing modules.
  const facts = entries => '<dl class="review-facts">' + entries.map(([label, value, warning]) =>
    '<div' + (warning ? ' class="needs-attention"' : '') + '><dt>' + esc(label) + '</dt><dd>' + esc(value) + '</dd></div>').join('') + '</dl>';
  const deadline = expiry => {
    const days = Math.round((Date.parse(expiry) - Date.parse(ShieldDemoData.dateFromToday())) / 86400000);
    return days < 0 ? Math.abs(days) + ' days overdue' : days === 0 ? 'Due today' : 'Due in ' + days + ' days';
  };
  const message = (id, value) => { $(id).textContent = value; };
  const focus = id => { $(id).focus(); $(id).scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  function save() { return Shield.save() ? '' : ' Browser storage is unavailable; changes are only held for this page.'; }
  function renderAccounting() {
    const c = A.init(Shield.state);
    const changes = A.changes(Shield.state);
    message('accounting-tracker-status', !c.connected ? 'No accounting software connected' :
      !c.snapshot ? 'Sample Xero connected - ready to sync' : changes.length + ' financial change(s) awaiting review');
    $('accounting-status').textContent = c.connected ? 'Connected to ' + c.organisation + ' - simulated' : 'Not connected';
    $('connect-accounting').hidden = c.connected;
    $('disconnect-accounting').hidden = !c.connected;
    $('accounting-controls').hidden = !c.connected;
    $('accounting-auto').checked = c.autoSync;
    $('accounting-scenario').value = c.scenario;
    $('review-accounting').disabled = !c.connected || !c.snapshot;
    message('accounting-sync-dates', 'Last sample sync: ' + (c.lastSync ? timestamp(c.lastSync) : 'Not synced yet') +
      (c.autoSync && c.nextSync ? ' | Next check: ' + timestamp(c.nextSync) : ' | Automatic checks off'));
    $('accounting-snapshot').innerHTML = c.connected && c.snapshot ?
      '<p class="badge ' + (changes.some(c => c.significant) ? 'warning' : 'neutral') + '">' + icon(changes.length ? 'alert' : 'check') +
      ' ' + changes.length + ' financial change(s) awaiting review</p>' + facts([['Sample annual revenue', money(c.snapshot.revenue)], ['Sample equipment value', money(c.snapshot.equipment)], ['Sample inventory value', money(c.snapshot.inventory)]]) : '';
  }
  function syncAccounting(automatic = false) {
    if (processing || pending) {
      if (!automatic) message('accounting-feedback', 'Finish or go back from your current change review before syncing again.');
      return;
    }
    try {
      Shield.refresh();
      if (automatic && !A.due(Shield.state)) return;
      const changes = A.sync(Shield.state);
      const notice = save();
      renderAccounting();
      message('accounting-feedback', (automatic ? 'Automatic sample sync completed. ' : 'Sample sync completed. ') +
        changes.length + ' financial change(s) detected. Review synced figures to confirm the update.' + notice);
    } catch (error) { message('accounting-feedback', error.message); }
  }
  $('connect-accounting').addEventListener('click', () => {
    if (processing) return;
    Shield.refresh();
    A.connect(Shield.state);
    const notice = save();
    renderAccounting();
    message('accounting-feedback', 'Sample Xero organisation connected. Choose Sync now to load fictional financial figures.' + notice);
  });
  $('disconnect-accounting').addEventListener('click', () => {
    if (processing) return;
    Shield.refresh();
    A.disconnect(Shield.state);
    if (pending?.source === 'Xero sample sync') invalidate();
    const notice = save();
    renderAccounting();
    message('accounting-feedback', 'Sample Xero disconnected. Automatic checks stopped. Previously confirmed business records remain in your history.' + notice);
    $('connect-accounting').focus();
  });
  $('accounting-scenario').addEventListener('change', () => {
    if (processing) return;
    const scenario = $('accounting-scenario').value;
    Shield.refresh();
    A.setScenario(Shield.state, scenario);
    const notice = save();
    renderAccounting();
    message('accounting-feedback', 'Sample scenario saved. Sync now or wait for the next automatic check to detect it.' + notice);
  });
  $('accounting-auto').addEventListener('change', () => {
    if (processing) return;
    const enabled = $('accounting-auto').checked;
    try {
      Shield.refresh();
      A.setAuto(Shield.state, enabled);
      const notice = save();
      renderAccounting();
      message('accounting-feedback', (enabled ? 'Automatic sample checks enabled while this page stays open.' : 'Automatic sample checks turned off.') + notice);
    } catch (error) { renderAccounting(); message('accounting-feedback', error.message); }
  });
  $('sync-accounting').addEventListener('click', () => syncAccounting());
  $('review-accounting').addEventListener('click', () => {
    if (processing) return;
    try {
      Shield.refresh();
      selectedMethod = 'accounting';
      previewUpdate(A.draft(Shield.state), 'Xero sample sync', 'Fictional Xero figures in SGD. Sample sync: ' + A.init(Shield.state).lastSync);
    } catch (error) { message('accounting-feedback', error.message); }
  });
  function fields(container, keys, values) {
    $(container).innerHTML = keys.map(key => {
      const f = R.fields[key];
      return '<label>' + esc(f.label) + (f.money ? ' (SGD)' : '') +
        (f.numeric ? '<input type="number" name="' + key + '" min="0" max="1000000000000" step="' + (key === 'employees' ? '1' : '.01') + '" required value="' + esc(values[key]) + '">'
          : '<textarea name="' + key + '" required maxlength="1000" rows="2">' + esc(values[key]) + '</textarea>') + '</label>';
    }).join('');
  }
  function fillManual() { fields('business-fields', Object.keys(R.fields), monitor().business); }
  function invalidate() { pending = null; $('change-preview').hidden = true; }
  function choose(method) {
    if (processing) return;
    uploadSequence++;
    $('sample-upload').disabled = false;
    $('scan-drop').setAttribute('aria-busy', 'false');
    invalidate();
    selectedMethod = method;
    $('manual-panel').hidden = method !== 'manual';
    $('upload-panel').hidden = method !== 'upload';
    $('accounting-panel').hidden = method !== 'accounting';
    document.querySelectorAll('[data-method]').forEach(button => button.setAttribute('aria-expanded', String(button.dataset.method === method)));
    if (method === 'manual') fillManual();
    focus(method + '-title');
  }
  function comparison(changes) {
    if (!changes.length) return '<p class="empty-state">No changes detected. Confirm to reassess your current coverage and complete this review.</p>';
    return '<div class="table-wrap" tabindex="0" role="region" aria-label="Business change comparison"><table><thead><tr><th>Change</th><th>Previous</th><th>Updated</th><th>Magnitude</th><th>Potential insurance implication</th></tr></thead><tbody>' +
      changes.map(c => '<tr class="' + (c.significant ? 'review-significant' : '') + '"><td>' + esc(c.type) +
        (c.significant ? '<br><span class="badge warning">Significant change</span>' : '') + '</td><td>' + esc(display(c.key, c.previous)) + '</td><td>' + esc(display(c.key, c.updated)) +
        '</td><td>' + esc(c.delta === null ? 'Qualitative change' : (c.delta >= 0 ? '+' : '') + display(c.key, c.delta) + ' · ' + (c.percent === null ? 'New value (previously zero)' : (c.percent >= 0 ? '+' : '') + c.percent.toFixed(1) + '%')) +
        '</td><td>' + esc(c.implication) + '</td></tr>').join('') + '</tbody></table></div>';
  }
  function buildPreview(form, source) {
    const updated = { ...monitor().business };
    const values = Shield.formValues(form);
    for (const key of Object.keys(R.fields)) if (key in values) updated[key] = R.fields[key].numeric ? Number(values[key]) : values[key];
    previewUpdate(updated, source, values.details || '');
  }
  function previewUpdate(updated, source, details) {
    try { R.validate(updated); } catch (error) { message('change-feedback', error.message); return; }
    pending = { updated, source, details, documentName: source === 'Financial upload' ? documentName : '', baseline: JSON.stringify(monitor().business) };
    message('preview-source', source + (pending.documentName ? ' · ' + pending.documentName + ' · Simulated extraction' : '') + ' · Detected ' + date(ShieldDemoData.dateFromToday()));
    $('comparison').innerHTML = comparison(R.diff(monitor().business, updated));
    $('change-preview').hidden = false;
    focus('change-preview');
  }
  function coverage(check) {
    // Visualise the recorded asset comparison only, not overall policy adequacy.
    const percent = check.exposure > 0 ? Math.max(0, Math.min(100, check.limit / check.exposure * 100)) : null;
    const visual = percent === null ? '' : '<div class="coverage-visual' + (check.shortfall > 0 ? ' has-shortfall' : '') + '"><div class="section-row"><span>' + icon('shield') + 'Recorded asset exposure within limit</span><strong>' + Math.floor(percent) + '%</strong></div><meter min="0" max="100" value="' + percent + '" aria-label="Recorded asset exposure within policy limit">' + Math.floor(percent) + '%</meter><p class="review-note">' + (check.shortfall > 0 ? 'Potential shortfall: ' + money(check.shortfall) + '. Review the recommendation below.' : 'Recorded asset exposure is within this limit.') + '</p></div>';
    return '<div class="coverage-heading"><strong>' + esc(check.policy) + '</strong>' + (check.insurer ? '<span>' + esc(check.insurer) + '</span>' : '') + '</div>' +
      facts([['Existing limit', money(check.limit)], ['Updated exposure', money(check.exposure)], ['Estimated shortfall', money(check.shortfall), check.shortfall > 0]]) + visual +
      '<details><summary>View recommendation and explanation</summary><p>' + esc(check.explanation) + '</p><p>' + (check.shortfall ? 'Losses above this limit may have to be funded by your business. ' + esc(check.action) : 'The recorded exposure is within this applicable limit. Recheck declared items when renewing.') + '</p></details>';
  }
  function renderAssessment() {
    const result = monitor().assessment;
    $('assessment-results').innerHTML = !result ? empty('shield', 'Complete an update method to reassess coverage against your existing policies.')
      : '<div class="stack"><p class="assessment-status ' + (result.gaps.length ? 'needs-attention' : 'review-success') + '">' +
        icon(result.gaps.length ? 'alert' : 'check') + (result.gaps.length ? result.gaps.length + ' potential coverage shortfall(s) identified' : 'Reassessment successful — no potential coverage gaps identified in the assessed asset limits.') + '</p>' +
        '<p>Completed ' + date(result.date) + ' · ' + esc(result.source) + '. Based on policy records at that time.</p>' +
        (result.aiAnalysis ? '<article class="assessment-insights"><div class="section-row"><h3>AI-assisted assessment summary</h3><span class="review-note">Simulated insights</span></div><p>' + esc(result.aiAnalysis.summary) + '</p>' + result.aiAnalysis.insights.map(insight =>
          '<details><summary>' + esc(insight.title) + '</summary><p>Previous: ' + esc(insight.previous) + '</p><p>Updated: ' + esc(insight.updated) + '</p><p>' + esc(insight.explanation) + '</p><p>' +
          (insight.policies.length ? 'Policy candidates to review: ' + esc(insight.policies.join(', ')) + '.' : 'No specific policy match identified for this change; review the relevant schedules with your insurer.') +
          '</p><p>Simulated guidance does not verify policy wording or establish an additional coverage gap.</p></details>').join('') + '</article>' : '') +
        '<button type="button" class="secondary" data-review-recommendations>Review recommended coverage</button>' +
        '<div class="coverage-checks">' + result.checks.map(c => '<article class="coverage-check" id="coverage-' + esc(c.key) + '">' + coverage(c) + '</article>').join('') + '</div>' +
        (!result.aiAnalysis && result.recommendations.length ? '<h3>Other recommended policy reviews</h3>' + result.recommendations.map(r => '<details class="managed-record"><summary>' + esc(r.title) + ' — review declaration</summary><p>' + esc(r.explanation) + '</p><p>No quantified coverage gap is inferred from this change.</p></details>').join('') : '') +
        '<p class="review-note">Prototype comparison uses policy names and categories to infer asset scope. Actual cover depends on schedules, exclusions and valuation. Revenue and staffing are not compared directly with property limits.</p></div>';
  }
  function notificationCard(n, history) {
    const status = n.resolvedAt ? (n.type === 'periodic' ? 'Review completed' : 'Resolved by reassessment') : 'Outstanding';
    return '<article class="review-notification ' + n.type + (n.read ? ' is-read' : '') + '"' + (history ? ' id="notification-' + esc(n.id) + '"' : '') + '>' +
      '<div class="section-row"><span class="badge ' + (n.type === 'gap' ? 'warning' : '') + '">' + icon(n.type === 'gap' ? 'alert' : 'calendar') + (n.type === 'gap' ? 'Coverage gap alert' : 'Periodic review reminder') + '</span><span>' + status + ' · ' + (n.read ? 'Read' : 'Unread') + '</span></div>' +
      '<h3>' + esc(n.title) + '</h3><p>' + esc(timestamp(n.createdAt)) + (n.simulated ? ' · Scheduled-date simulation' : '') + '</p>' +
      (n.type === 'gap' ? coverage(n.coverage) : '<p>' + esc(n.frequency) + ' review scheduled for ' + date(n.due) + '. Update your business information using a tracker method above.</p>') +
      '<div class="actions">' + (n.type === 'gap' ? '<button type="button" class="secondary" data-review-recommendations>Review recommended coverage</button>' : '<a href="#business-tracker">Open Business Change Tracker</a>') +
      '<button type="button" class="secondary" data-read="' + esc(n.id) + '">' + (n.read ? 'Mark unread' : 'Mark read') + '</button></div>' +
      (history ? '<details><summary>Email preview · ' + esc(n.email.status) + '</summary><p><strong>Simulation only — no actual email delivery.</strong></p><p>To: ' + esc(n.email.to || 'Save a notification email in preferences') + '</p><p>Subject: ' + esc(n.email.subject) + '</p><pre class="email-preview">' + esc(n.email.body) + '</pre>' +
        (n.email.simulatedAt ? '<p>Simulated at ' + esc(timestamp(n.email.simulatedAt)) + '</p>' : '') +
        (n.updatedAt ? '<p>Latest coverage figures were refreshed at ' + esc(timestamp(n.updatedAt)) + '. This preview preserves the original email; no duplicate was generated.</p>' : '') + '</details>'
        : '<a href="#notification-' + esc(n.id) + '">View email preview</a>') + '</article>';
  }
  function renderNotifications() {
    const all = monitor().notifications;
    $('action-count').textContent = all.filter(n => !n.resolvedAt).length;
    $('outstanding-alerts').classList.toggle('has-outstanding', all.some(n => !n.resolvedAt));
    $('active-notifications').innerHTML = all.filter(n => !n.resolvedAt).map(n => notificationCard(n, false)).join('') || empty('check', 'No outstanding alerts. Coverage gaps and scheduled reminders will appear here independently.');
    $('notifications').innerHTML = all.map(n => notificationCard(n, true)).join('') || empty('bell', 'No notifications yet.');
  }
  function renderRecommendations() {
    const result = ShieldRenewal.recommend(Shield.state);
    $('recommended-plans').innerHTML = result.policies.map(item => '<article class="managed-record"><h3>' + esc(item.policy.name) + '</h3><p>' + esc(item.policy.insurer) + ' · Expiry: ' + date(item.policy.renewal) + '</p><p><strong>' + esc(item.action) + '</strong></p>' +
      (item.check ? coverage(item.check) : '<p>No quantified asset exposure is assigned to this policy. Review its terms and declarations.</p>') +
      '<p>Current limit: ' + money(item.policy.limit) + ' · Recommended limit: ' + money(item.recommendedLimit) + '</p>' +
      (item.gap && !item.policy.cancelledOn && item.policy.renewal > ShieldDemoData.dateFromToday() && (!item.policy.startsOn || item.policy.startsOn <= ShieldDemoData.dateFromToday()) ? '<div class="actions"><button type="button" data-coverage-update="' + esc(item.policy.id) + '" data-update-timing="renewal">Update at Renewal</button><button type="button" class="secondary" data-coverage-update="' + esc(item.policy.id) + '" data-update-timing="now">Update Coverage Now (Mid-Term Endorsement)</button></div>' : item.due ? '<p>This policy is due within 45 days or overdue. Review the renewal proposal and remaining gaps before checkout.</p><button type="button" data-recommended-renewal="' + esc(item.policy.id) + '">' + icon('refresh') + 'Review Renewal</button>' :
        '<p>Expiry is more than 45 days away. Ask the insurer to review an endorsement for the recorded shortfall now, rather than waiting for renewal. This prototype records renewals through checkout; an endorsement requires insurer confirmation.</p>') + '</article>').join('') +
      result.assessment.gaps.filter(gap => !gap.policyId).map(gap => '<article class="managed-record"><h3>Applicable coverage needed</h3>' + coverage(gap) + '<p>No existing policy can be renewed to address this exposure. Review available insurance options.</p><a href="../insurance-options/index.html">Explore insurance options</a></article>').join('') +
      (monitor().assessment?.recommendations ?? []).map(item => '<article class="managed-record"><h3>' + esc(item.title) + '</h3><p>' + esc(item.explanation) + '</p><p>Review policy terms with the insurer before choosing an adjustment or renewal. This change alone does not establish a quantified gap.</p></article>').join('');
    if (!$('recommended-plans').innerHTML) $('recommended-plans').innerHTML = '<p class="review-success">No current quantified shortfall or renewal due within 45 days. Continue scheduled business reviews.</p>';
  }
  $('close-recommendations').addEventListener('click', () => { $('coverage-recommendations').hidden = true; });
  function render() {
    const m = monitor();
    $('review-summary').innerHTML = [['Last business update', m.lastBusinessUpdate ? date(m.lastBusinessUpdate) : 'Sample baseline · ' + date(m.baselineDate)], ['Last coverage review', m.lastReview ? date(m.lastReview) : 'Not completed yet'], ['Next scheduled review', date(m.nextReview)]].map(([label, value], index) => '<dl><dt>' + icon(['business', 'shield', 'calendar'][index]) + label + '</dt><dd>' + value + '</dd></dl>').join('');
    preferences.elements.cadence.value = m.frequency;
    preferences.elements.customMonths.value = m.customMonths ?? 6;
    toggleCustomPeriod();
    preferences.elements.email.value = registeredEmail || m.email;
    message('preference-dates', 'Last completed review: ' + (m.lastReview ? date(m.lastReview) : 'Not completed yet') + ' · Next scheduled review: ' + date(m.nextReview));
    const renewals = Shield.renewals();
    $('renewals').innerHTML = renewals.length ? '<div class="table-wrap" tabindex="0" role="region" aria-label="Policies due for renewal"><table><thead><tr><th scope="col">Policy / insurer</th><th scope="col" class="numeric">Coverage limit</th><th scope="col">Expiry</th><th scope="col">Status</th><th scope="col"><span class="sr-only">Action</span></th></tr></thead><tbody>' + renewals.map(p => '<tr><td><strong>' + esc(p.name) + '</strong><p>' + esc(p.insurer) + '</p></td><td class="numeric">' + money(p.limit) + '</td><td>' + date(p.renewal) + '</td><td class="needs-attention">' + esc(deadline(p.renewal)) + '</td><td><button type="button" class="secondary" data-renew-policy="' + esc(p.id) + '" aria-label="Review Renewal for ' + esc(p.name) + '">' + icon('refresh') + 'Review Renewal</button></td></tr>').join('') + '</tbody></table></div>' : '<p class="empty-state">No renewals due within 45 days. Your policy records will appear here as their renewal dates approach.</p>';
    $('renewal-history').innerHTML = (m.renewalHistory ?? []).map(r => '<details class="activity-entry"><summary><span>' + esc(r.policyName) + '</span><span class="activity-meta">' + date(r.completedAt.slice(0, 10)) + ' · ' + (r.status === 'requested' ? 'Endorsement request submitted' : r.status === 'scheduled' ? 'Renewal scheduled' : 'Simulated renewal completed') + '</span></summary><div class="activity-detail"><p>' + esc(r.insurer) + ' · ' + esc(timestamp(r.completedAt)) + '</p>' + facts([['Previous expiry', date(r.previousExpiry)], [r.status === 'requested' ? 'Effective date' : 'New expiry', r.status === 'requested' ? 'Awaiting insurer confirmation' : date(r.renewal)], ['Mock annual premium', money(r.premium)]]) + (r.effectiveDate ? '<p>Renewal effective date: ' + date(r.effectiveDate) + '</p>' : '') + '<p>' + (r.updateTiming ? 'Proposed coverage: ' : 'Coverage: ') + money(r.previousLimit) + ' → ' + money(r.limit) + '</p>' + (r.paymentReference ? '<p>Sample payment reference: <strong>' + esc(r.paymentReference) + '</strong></p>' : '') + '<p>' + (r.choice === 'adjusted' ? 'Recommended coverage adjustment selected.' : 'Existing coverage retained.') + ' Remaining asset gaps at confirmation: ' + r.remainingGaps.length + '.</p></div></details>').join('') || '<p class="empty-state">No completed renewals yet. Complete sample checkout to record a renewal here.</p>';
    $('change-history').innerHTML = [...Shield.state.changes].reverse().map(c => '<details class="activity-entry"><summary><span>' + esc(c.type) + '</span><span class="activity-meta">' + date(c.date) + ' · ' + esc(c.source || 'Manual check-in (legacy record)') + '</span></summary><div class="activity-detail">' + (c.detectedAt ? '<p>Detected ' + esc(timestamp(c.detectedAt)) + '</p>' : '') +
      (c.key ? comparison([c]) : '') + (c.details ? '<p>' + esc(c.details) + '</p>' : '') + (c.documentName ? '<p>Document: ' + esc(c.documentName) + ' · Simulated extraction</p>' : '') +
      '<p class="review-note">' + (c.reassessed ? 'Reassessment completed' : 'Previous business change record') + '</p></div></details>').join('') || '<p class="empty-state">No confirmed business changes yet. Changes appear after you confirm a business check-in.</p>';
    renderAssessment();
    renderNotifications();
    renderAccounting();
    if (!$('coverage-recommendations').hidden) renderRecommendations();
  }
  document.querySelectorAll('[data-method]').forEach(button => button.addEventListener('click', () => choose(button.dataset.method)));
  for (const form of [manual, financial]) form.addEventListener('input', invalidate);
  manual.addEventListener('submit', event => { event.preventDefault(); buildPreview(manual, 'Manual check-in'); });
  financial.addEventListener('submit', event => { event.preventDefault(); buildPreview(financial, 'Financial upload'); });
  $('edit-changes').addEventListener('click', () => { invalidate(); focus(selectedMethod + '-title'); });
  $('confirm-changes').addEventListener('click', async () => {
    if (!pending || processing) return;
    const draft = pending;
    processing = true;
    for (const form of [manual, financial]) for (const control of form.elements) control.disabled = true;
    $('edit-changes').disabled = true;
    $('confirm-changes').disabled = true;
    $('assessment-progress').hidden = false;
    $('assessment-results').hidden = true;
    $('reassessment').setAttribute('aria-busy', 'true');
    focus('reassessment');
    try {
      Shield.refresh();
      if (JSON.stringify(monitor().business) !== draft.baseline) throw new Error('Business information changed in another tab. Open an update method and review the latest values again.');
      const snapshot = () => JSON.stringify([monitor().business, Shield.state.policies, monitor().assessment]);
      const before = snapshot();
      const changes = R.diff(monitor().business, draft.updated);
      const assessment = R.assess(Shield.state, draft.updated, changes);
      const aiAnalysis = await ShieldReassessmentAI.analyse({ changes, policies: structuredClone(Shield.state.policies), assessment }, step => {
        message('assessment-progress', step);
        message('change-feedback', step);
      });
      Shield.refresh();
      if (snapshot() !== before) throw new Error('Business or policy records changed during analysis. Open an update method and review the latest values again.');
      const result = R.confirm(Shield.state, draft.updated, draft.source, draft.details, draft.documentName);
      monitor().assessment.aiAnalysis = aiAnalysis;
      const notice = save();
      invalidate();
      closeRenewal();
      financial.hidden = true;
      $('manual-panel').hidden = true;
      $('upload-panel').hidden = true;
      $('accounting-panel').hidden = true;
      document.querySelectorAll('[data-method]').forEach(b => b.setAttribute('aria-expanded', 'false'));
      render();
      message('change-feedback', 'Reassessment completed. ' + (result.gaps.length ? 'Coverage gap alerts and simulated email previews are ready.' : 'No potential coverage gap identified in the assessed limits.') + ' Your next review date has been updated.' + notice);
      focus('reassessment');
    } catch (error) { invalidate(); message('change-feedback', error.message); }
    finally {
      processing = false;
      $('assessment-progress').hidden = true;
      $('assessment-results').hidden = false;
      $('reassessment').setAttribute('aria-busy', 'false');
      for (const form of [manual, financial]) for (const control of form.elements) control.disabled = false;
      $('edit-changes').disabled = false;
      $('confirm-changes').disabled = false;
    }
  });
  preferences.addEventListener('submit', event => {
    event.preventDefault();
    try {
      R.setPreferences(Shield.state, preferences.elements.cadence.value, registeredEmail || preferences.elements.email.value.trim(), preferences.elements.customMonths.value);
      const notice = save(); render();
      message('reminder-feedback', 'Review preferences saved. Email delivery is simulated.' + notice);
    } catch (error) { message('reminder-feedback', error.message); }
  });
  $('simulate-due').addEventListener('click', () => {
    const created = R.checkDue(Shield.state, monitor().nextReview, true);
    const notice = save(); renderNotifications();
    message('simulation-feedback', (created ? R.frequencyLabel(monitor().frequency, monitor().customMonths) + ' review reminder generated, with a simulated email preview.' : 'This review already has an outstanding reminder; no duplicate generated.') + notice);
  });
  document.addEventListener('click', event => {
    const update = event.target.closest('[data-coverage-update]');
    if (update) { openRenewal(update.dataset.coverageUpdate, true, update.dataset.updateTiming); return; }
    if (event.target.closest('[data-review-recommendations]')) {
      if (processing) return;
      Shield.refresh();
      // Reconcile old alerts with current policy records before showing next actions.
      R.syncGapNotifications(Shield.state, ShieldRenewal.recommend(Shield.state).assessment);
      save(); renderNotifications(); renderRecommendations();
      $('coverage-recommendations').hidden = false;
      focus('coverage-recommendations');
      return;
    }
    const renewal = event.target.closest('[data-recommended-renewal]');
    if (renewal) { openRenewal(renewal.dataset.recommendedRenewal, true); return; }
    const button = event.target.closest('[data-read]');
    if (!button) return;
    const n = monitor().notifications.find(n => n.id === button.dataset.read);
    if (n) { n.read = !n.read; save(); renderNotifications(); }
  });
  function loadFigures(name) {
    documentName = name;
    const business = { ...monitor().business };
    if ($('upload-scenario').value === 'growth') {
      const maxAssetLimit = Math.max(0, ...Shield.state.policies.filter(p => p.category === 'Assets').map(p => Number(p.limit) || 0));
      business.equipment = Math.max(business.equipment + 40000, maxAssetLimit + 40000);
      business.revenue = Math.round(business.revenue * 1.25);
      business.inventory = Math.round(business.inventory * 1.2);
    }
    fields('financial-fields', ['revenue', 'equipment', 'inventory'], business);
    message('document-name', 'Document: ' + name + ' · Simulated figures; edit to match your intended demonstration.');
    financial.hidden = false;
  }
  async function upload(file, sample = false) {
    if (processing) return;
    invalidate();
    financial.hidden = true;
    const sequence = ++uploadSequence;
    $('sample-upload').disabled = false;
    $('scan-drop').setAttribute('aria-busy', 'false');
    if (!sample && (!file || !/\.pdf$/i.test(file.name) || (file.type && file.type !== 'application/pdf') || file.size === 0 || file.size > 10 * 1024 * 1024)) {
      message('scan-feedback', 'Choose a non-empty PDF up to 10 MB.'); return;
    }
    $('sample-upload').disabled = true;
    $('scan-drop').setAttribute('aria-busy', 'true');
    message('scan-feedback', sample ? 'Preparing simulated financial figures…' : 'Reading your PDF locally…');
    try {
      let pages = null;
      if (sample) await new Promise(resolve => setTimeout(resolve, 450));
      else {
        const result = await SHIELD_PDF.readFile(file);
        if (SHIELD_PDF.looksScanned(result)) throw new Error('This PDF has no readable text layer. Choose a text PDF or use the sample financial update.');
        pages = result.pages;
      }
      if (sequence !== uploadSequence) return;
      loadFigures(sample ? 'Sample updated financial summary.pdf' : file.name);
      message('scan-feedback', (pages ? 'Read ' + pages + ' page(s). ' : '') + 'Simulated extraction ready. These figures are examples, not extracted financial values. Review and correct them below.');
    } catch (error) {
      if (sequence === uploadSequence) message('scan-feedback', error.message || 'Could not read this PDF. Try another document or the sample update.');
    } finally {
      if (sequence === uploadSequence) { $('sample-upload').disabled = false; $('scan-drop').setAttribute('aria-busy', 'false'); }
    }
  }
  $('sample-upload').addEventListener('click', () => upload(null, true));
  $('scan-file').addEventListener('change', event => upload(event.target.files[0]));
  $('upload-scenario').addEventListener('change', () => {
    uploadSequence++;
    $('sample-upload').disabled = false;
    $('scan-drop').setAttribute('aria-busy', 'false');
    invalidate(); financial.hidden = true;
    message('scan-feedback', 'Choose a PDF again or use the sample to apply this scenario.');
  });
  for (const type of ['dragenter', 'dragover', 'dragleave', 'drop']) $('scan-drop').addEventListener(type, event => {
    event.preventDefault();
    $('scan-drop').classList.toggle('is-drag', type === 'dragenter' || type === 'dragover');
    if (type === 'drop') upload(event.dataTransfer?.files?.[0]);
  });
  document.addEventListener('shield-review-updated', () => { renderNotifications(); });
  window.addEventListener('storage', event => {
    if (event.key !== Shield.storageKey) return;
    Shield.refresh(); invalidate(); closeRenewal(); render();
    message('change-feedback', 'Workspace records changed in another tab. Open an update method to use the latest values.');
  });
  window.addEventListener('pageshow', event => { if (event.persisted) window.location.reload(); });
  render();
  fillManual();
  // Browser-only simulation: no background server jobs or third-party API requests.
  function checkAccountingSync() {
    if (processing || pending || !A.due(Shield.state)) return;
    syncAccounting(true);
  }
  // A lightweight due-time check avoids delaying the first sync by an extra
  // minute when automatic checks are enabled between timer ticks.
  setInterval(checkAccountingSync, 1000);
  checkAccountingSync();
  if (registeredEmail) {
    preferences.elements.email.readOnly = true;
    message('email-context', 'Using your registered account email. Delivery is simulated; no email is actually sent.');
  }
  // Reuse the existing account endpoint; public demo users can choose a fictional address.
  if (!registeredEmail && ShieldShell.accountPath('')) {
    fetch(ShieldShell.accountPath('/api/auth/session')).then(response => {
      if (!response.ok) throw new Error('Session unavailable');
      return response.json();
    }).then(account => {
      if (!account.email) return;
      registeredEmail = account.email;
      preferences.elements.email.readOnly = true;
      R.setPreferences(Shield.state, monitor().frequency, registeredEmail);
      save(); render();
      message('email-context', 'Using your registered account email. Delivery is simulated; no email is actually sent.');
    }).catch(() => message('email-context', 'Could not load your registered email. Enter your notification email and save preferences.'));
  }
})();

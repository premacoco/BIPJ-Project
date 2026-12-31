(() => {
  const { escape, date, root, renewals } = Shield;
  const { group, reference, nextAction } = ClaimRecords;

  function render() {
    const { xray, bcp, gaps, policies, claims, reminder, changes } = Shield.state;
    const xrayPath = root + 'features/risk-xray/index.html';
    const assessmentPath = root + 'features/risk-assessment/index.html';
    const policiesPath = root + 'features/policies-gaps/policies.html';
    const claimsPath = './claims.html';
    const reviewsPath = root + 'features/review-renewal/index.html';
    const due = renewals();
    const openGaps = gaps.filter(gap => Shield.gapExposure(gap).uncovered > 0);
    const uncoveredTotal = Shield.totalUncovered(gaps);
    const draftClaims = claims.filter(claim => group(claim) === 'draft');
    const openClaims = claims.filter(claim => group(claim) === 'open');
    const today = ShieldDemoData.dateFromToday();
    const hasGaps = Boolean(xray || gaps.length);
    const metrics = [
      ['Active policy records', policies.filter(policy => policy.renewal >= today).length, policiesPath, '', ''],
      ['Open potential gaps', hasGaps ? openGaps.length : 'Pending', hasGaps ? policiesPath : xrayPath, hasGaps ? `${Shield.money(uncoveredTotal)} est. not covered` : '', hasGaps && openGaps.length > 0 ? 'attention' : ''],
      ['Renewals to review', due.length, reviewsPath, '', due.length > 0 ? 'attention' : ''],
      ['Draft claims', draftClaims.length, claimsPath + '?status=draft#claims-records', '', ''],
      ['Open claims', openClaims.length, claimsPath + '?status=open#claims-records', '', openClaims.length > 0 ? 'active' : '']
    ];
    document.getElementById('metrics').innerHTML = metrics.map(([label, value, href, detail = '', tone = '']) =>
      `<dl class="panel metric"${tone ? ` data-tone="${tone}"` : ''}><dt>${label}</dt><dd>${value}</dd>${detail ? `<dd class="metric-detail">${detail}</dd>` : ''}<dd><a href="${href}">View details<span class="sr-only"> for ${label.toLowerCase()}</span></a></dd></dl>`
    ).join('');

    const reassessmentDue = changes.some(change => change.major && !xray?.reviewedChanges?.includes(change.id));
    let next = [due.length ? 'Review your upcoming policy renewals' : 'Check your next coverage review', reviewsPath];
    if (reassessmentDue) next = ['Reassess coverage after a business change', xrayPath];
    else if (!bcp || bcp.industry !== Shield.state.profile.industry) next = ['Complete the risk and business continuity assessment', assessmentPath];
    else if (!xray) next = ['Run the sample Risk X-Ray assessment', xrayPath];
    document.getElementById('next-step').innerHTML = `<a href="${next[1]}">${next[0]}</a>`;

    const alerts = [`Coverage check-in · ${date(reminder.date)}`,
      ...due.slice(0, 3).map(policy => `${escape(policy.name)} renewal · ${date(policy.renewal)}`)];
    document.getElementById('dashboard-alerts').innerHTML =
      `<ul class="plain-list">${alerts.map(alert => `<li>${alert}</li>`).join('')}</ul>`;

    const actions = [...claims].reverse().flatMap(claim => {
      const action = nextAction(claim);
      if (!action) return [];
      const ticketStatus = claim.tickets?.length === 1 ? claim.tickets[0].review?.status : null;
      const badgeLabel = ticketStatus || ClaimRecords.statusLabel(claim.status);
      const badgeClass = ['Documents requested', 'Documents needed'].includes(ticketStatus || claim.status) ? 'badge warning' : 'badge neutral';
      return [`<li class="section-row">
        <div>
          <div class="claim-action-head"><strong>${reference(claim)}</strong><span class="${badgeClass}">${escape(badgeLabel)}</span></div>
          <p>${escape(action.label)}</p>
        </div>
        <a href="${claimsPath}#${encodeURIComponent(action.target)}">${action.link}<span class="sr-only"> for ${reference(claim)}</span></a>
      </li>`];
    });
    document.getElementById('claim-actions').innerHTML = actions.length
      ? `<ul class="plain-list">${actions.join('')}</ul>`
      : '<p class="empty-state">No claims need your attention right now.</p>';
    document.querySelector('[data-organisation]').textContent = Shield.state.profile.name;
  }

  document.getElementById('reset-demo').addEventListener('click', () => {
    if (!window.confirm('Restore the original sample records and clear your changes in this browser?')) return;
    Shield.reset();
    render();
    Shield.notify('reset-feedback', 'Sample records restored.', 'success');
  });

  window.addEventListener('pageshow', event => {
    if (event.persisted) window.location.reload();
  });

  let polling = false;
  async function pollClaimReviews() {
    if (polling || !Shield.smeWorkspace || typeof fetch !== 'function') return;
    const claims = Shield.state.claims ?? [];
    if (!claims.some(claim => claim.tickets?.length)) return;
    const source = Shield.smeWorkspace.sample?.source ?? (() => {
      try { return localStorage.getItem(`${Shield.storageKey}-ticket-source`); } catch { return null; }
    })();
    if (!source) return;

    polling = true;
    try {
      const response = await fetch(ShieldShell.accountPath('/api/preview/claim-tickets'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source })
      });
      if (!response.ok) return;
      const { updates } = await response.json();
      if (!Array.isArray(updates) || !updates.length) return;

      ClaimRecords.refresh();
      const byId = new Map(updates.map(ticket => [ticket.id, ticket]));
      let changed = false;
      for (const claim of Shield.state.claims) {
        for (const ticket of claim.tickets ?? []) {
          const update = byId.get(`${claim.id}:${ticket.number}`);
          if (!update) continue;
          if (update.expenses && JSON.stringify(update.expenses) !== JSON.stringify(claim.expenses)) {
            claim.expenses = update.expenses;
            changed = true;
          }
          if (update.review && JSON.stringify(ticket.review) !== JSON.stringify(update.review)) {
            ticket.review = update.review;
            changed = true;
          }
        }
      }
      if (changed) {
        Shield.save();
        render();
      }
    } catch {
      // Keep the latest cached dashboard state visible if the preview is temporarily unreachable.
    } finally {
      polling = false;
    }
  }

  render();
  if (Shield.smeWorkspace) {
    pollClaimReviews();
    window.addEventListener('focus', pollClaimReviews);
    window.setInterval(pollClaimReviews, 3000);
  }
})();

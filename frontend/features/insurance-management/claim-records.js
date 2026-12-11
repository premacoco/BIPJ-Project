window.ClaimRecords = (() => {
  const statuses = ['Draft', 'Documents needed', 'Ready to submit', 'Manually submitted', 'Under review', 'Resolved'];
  const finalReviews = new Set(['Approved', 'Partially approved', 'Declined', 'Review complete']);

  // Preserve the claim numbers shown before removal was available.
  function numberClaims() {
    const { state } = Shield;
    state.nextClaimNumber = state.claims.reduce((next, claim, index) => {
      claim.number ??= index + 1;
      return Math.max(next, claim.number + 1);
    }, state.nextClaimNumber ?? 1);
  }
  numberClaims();

  function matchingPacks(claim) {
    const { smeWorkspace, state } = Shield;
    const policies = smeWorkspace?.issuedPolicies ?? state.policies;
    return policies.filter(policy => ShieldDemoData.policyMatchesIncident(
      !smeWorkspace && !policy.startsOn ? { ...policy, startsOn: '2000-01-01' } : policy, claim
    )).map(policy => {
      const previous = claim.packs?.find(pack => pack.policyId ? pack.policyId === policy.id :
        pack.policy === policy.name && pack.insurer === policy.insurer);
      return {
        policy: policy.name, insurer: policy.insurer, policyId: policy.id, policyNumber: policy.number,
        items: ShieldDemoData.claimDocumentTypes[policy.category].map(label => ({
          label, done: previous?.items.some(item => item.label === label && item.done) ?? false
        }))
      };
    });
  }

  function refresh() {
    Shield.refresh();
    numberClaims();
    for (const claim of Shield.state.claims) {
      if (!claim.tickets?.length) claim.packs = matchingPacks(claim);
    }
  }

  function group(claim) {
    if (claim.tickets?.length) {
      return claim.tickets.every(ticket => finalReviews.has(ticket.review?.status)) ? 'resolved' : 'open';
    }
    if (claim.status === 'Draft') return 'draft';
    if (claim.status === 'Resolved') return 'resolved';
    return 'open';
  }

  function statusLabel(status) {
    return status === 'Documents needed' ? 'Missing checklist items' : status;
  }

  function reference(claim) {
    return `CLM-${String(claim.number).padStart(3, '0')}`;
  }

  function anchor(claim, packIndex) {
    return packIndex === undefined ? `claim-${claim.id}` : `claim-${claim.id}-checklist-${packIndex}`;
  }

  function recipients(claim) {
    const byInsurer = new Map();
    for (const pack of claim.packs) {
      const insurer = pack.insurer.trim();
      if (!insurer) continue;
      const key = ShieldDemoData.insurerKey(insurer);
      if (!byInsurer.has(key)) byInsurer.set(key, { key, insurer, policies: [] });
      const { policies } = byInsurer.get(key);
      const label = pack.policyNumber ? `${pack.policyNumber} · ${pack.policy}` : pack.policy;
      if (!policies.includes(label)) policies.push(label);
    }
    return [...byInsurer.values()];
  }

  function nextAction(claim) {
    if (claim.tickets?.length) {
      for (const ticket of claim.tickets) {
        const request = ticket.review?.requests.find(item => !item.response);
        if (request) {
          return {
            label: `${ticket.insurer} requested ${request.name}`,
            target: `ticket-${ticket.number}`,
            link: 'Open ticket'
          };
        }
      }
      if (!claim.expenses?.length && group(claim) === 'open') {
        return {
          label: 'Enter the amount claimed',
          target: `${anchor(claim)}-expenses`,
          link: 'Enter expenses'
        };
      }
      return null;
    }
    if (claim.status === 'Ready to submit') {
      return { label: 'Confirm the insurers and documents for this claim', target: `${anchor(claim)}-submission`, link: 'Review & submit' };
    }
    if (claim.status !== 'Draft' && claim.status !== 'Documents needed') return null;

    const packIndex = claim.packs.findIndex(pack => pack.items.some(item => !item.done));
    if (packIndex >= 0) {
      const item = claim.packs[packIndex].items.find(item => !item.done);
      return { label: `Missing item: ${item.label}`, target: anchor(claim, packIndex), link: 'Open checklist' };
    }

    const label = claim.packs.length ? 'Review the draft claim pack' : 'Review which policies may apply';
    return { label, target: anchor(claim), link: 'Review claim' };
  }

  return { statuses, finalReviews, group, statusLabel, reference, anchor, recipients, matchingPacks, nextAction, refresh };
})();

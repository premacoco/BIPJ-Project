window.ClaimRecords = (() => {
  const statuses = ['Draft', 'Documents needed', 'Ready to submit', 'Manually submitted', 'Under review', 'Resolved'];

  function group(claim) {
    if (claim.status === 'Draft') return 'draft';
    if (claim.status === 'Resolved') return 'resolved';
    return 'open';
  }

  function reference(claim) {
    // The demo keeps claims in creation order and appends new claims.
    const number = Shield.state.claims.indexOf(claim) + 1;
    return `CLM-${String(number).padStart(3, '0')}`;
  }

  function anchor(claim, packIndex) {
    return packIndex === undefined ? `claim-${claim.id}` : `claim-${claim.id}-checklist-${packIndex}`;
  }

  function nextAction(claim) {
    if (claim.status === 'Ready to submit') {
      return { label: 'Review the claim pack before submitting', target: anchor(claim), link: 'Review claim' };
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

  return { statuses, group, reference, anchor, nextAction };
})();

/* Presentation-only insights: never changes calculated limits, gaps or notifications. */
window.ShieldReassessmentAI = (() => {
  const steps = ['Analysing business changes...', 'Reviewing existing insurance coverage...', 'Generating personalised recommendations...'];
  const guidance = {
    locations: 'Check whether the updated premises are named on property and liability schedules. An undeclared location could require an endorsement; confirm this with the insurer before relying on cover.',
    activities: 'Check whether the updated products, services and activities are included in declared business activities. Review product liability, professional liability where relevant, and exclusions before choosing an adjustment or renewal.',
    operations: 'Review the updated operations against policy conditions, including operating hours, suppliers and safety controls. Ask the insurer whether an endorsement is needed before renewal.'
  };
  function simulate({ changes, policies, assessment }) {
    const insights = changes.map(change => ({
      title: change.type,
      previous: String(change.previous), updated: String(change.updated),
      explanation: guidance[change.key] || change.implication,
      // Names are candidates for review, not evidence that policy wording covers an activity.
      policies: policies.filter(p => p.renewal >= assessment.date &&
        (change.key === 'locations' ? /property|liability|premises/i.test(p.name) :
          change.key === 'activities' ? /liability|professional|product/i.test(p.name) :
          change.key === 'operations' ? /property|liability|interruption/i.test(p.name) :
          assessment.checks.some(c => c.policyId === p.id && c.fields.includes(change.key))))
        .map(p => p.name)
    }));
    return {
      simulated: true,
      summary: (changes.length ? changes.length + ' confirmed business change(s) reviewed.' : 'No business values changed; existing coverage was reviewed again.') +
        (assessment.gaps.length ? ' The rule-based assessment identified ' + assessment.gaps.length + ' potential asset coverage shortfall(s). Review the affected limits below and consider an endorsement or an adjusted renewal.' :
          ' No quantified shortfall was found in the assessed asset limits. This does not establish that all activities or locations are covered.'),
      insights
    };
  }
  // Future integration boundary: replace this async provider with an API adapter
  // returning { simulated, summary, insights }. Keep rule-based assessment authoritative.
  async function analyse(input, onProgress = () => {}) {
    for (const step of steps) {
      onProgress(step);
      await new Promise(resolve => setTimeout(resolve, 650));
    }
    return simulate(input);
  }
  return { analyse };
})();

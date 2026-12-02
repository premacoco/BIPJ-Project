window.ShieldDemoData = (() => {
  const dateFromToday = (offset = 0) => {
    const date = new Date();
    date.setDate(date.getDate() + offset);
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${date.getFullYear()}-${month}-${day}`;
  };

  const categories = ['Cyber', 'Supply chain', 'Assets'];

  const gapEstimates = {
    'cyber-recovery': 50000,
    'cargo-delay': 35000,
    'equipment-breakdown': 120000,
    'supplier-interruption': 75000,
    'vendor-outage': 80000
  };

  function create() {
    return {
      profile: {
        name: 'Meridian Goods (Demo)', uen: 'DEMO-001', industry: 'Retail & wholesale',
        headcount: '18', revenue: 'S$500k–S$1m', location: 'Singapore'
      },
      policies: [
        { id: 'policy-1', name: 'Commercial property', insurer: 'Harbour Assurance (Demo)', category: 'Assets', limit: 150000, renewal: dateFromToday(24), source: 'Sample record' },
        { id: 'policy-2', name: 'Marine cargo', insurer: 'Strait Mutual (Demo)', category: 'Supply chain', limit: 75000, renewal: dateFromToday(92), source: 'Sample record' }
      ],
      bcp: null,
      xray: null,
      gaps: [],
      claims: [],
      changes: [],
      reminder: { cadence: 'Quarterly', date: dateFromToday(30) }
    };
  }

  return { create, dateFromToday, categories, gapEstimates };
})();

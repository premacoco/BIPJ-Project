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

  const insuranceOptions = [
    {
      id: 'digital-operations',
      name: 'Digital operations',
      providers: 'Summit Digital (Demo)',
      premium: 680,
      covers: [['Cyber', 'Incident response and data recovery', 50000]],
      exclusions: 'Known incidents and outages limited to third-party platforms.'
    },
    {
      id: 'stock-shipments',
      name: 'Stock and shipments',
      providers: 'Harbour Assurance and Strait Mutual (Demo)',
      premium: 1050,
      covers: [['Assets', 'Stock and contents', 100000], ['Supply chain', 'Goods in transit', 50000]],
      exclusions: 'Routine wear, packaging faults and loss caused solely by shipment delays.'
    },
    {
      id: 'continuity-bundle',
      name: 'Continuity bundle',
      providers: 'Summit Digital and Harbour Assurance (Demo)',
      premium: 1680,
      covers: [['Cyber', 'Incident response', 100000], ['Assets', 'Equipment and contents', 200000], ['Supply chain', 'Named supplier interruption', 75000]],
      exclusions: 'Unlisted suppliers and equipment that fails through routine wear.'
    }
  ];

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
      bundle: [],
      claims: [],
      changes: [],
      reminder: { cadence: 'Quarterly', date: dateFromToday(30) }
    };
  }

  return { create, dateFromToday, categories, gapEstimates, insuranceOptions };
})();

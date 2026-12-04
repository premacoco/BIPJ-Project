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
      providers: 'Summit Digital',
      premium: 680,
      covers: [['Cyber', 'Incident response and data recovery', 50000, 'Summit Digital']],
      clauses: [
        'Includes 24-hour cyber incident response hotline and forensic triage.',
        'Covers restoration of cloud and point-of-sale data from verified backups.',
        'Claims must be notified within 72 hours of suspected breach discovery.'
      ],
      exclusions: 'Known incidents and outages limited to third-party platforms.'
    },
    {
      id: 'stock-shipments',
      name: 'Stock and shipments',
      providers: 'Harbour Assurance and Strait Mutual',
      premium: 1050,
      covers: [
        ['Assets', 'Stock and contents', 100000, 'Harbour Assurance'],
        ['Supply chain', 'Goods in transit', 50000, 'Strait Mutual']
      ],
      clauses: [
        'Provides warehouse-to-warehouse transit cover for declared retail stock.',
        'Values damaged stock and premises contents on a replacement-cost basis.',
        'Applies a S$1,000 deductible per transit or property claim.'
      ],
      exclusions: 'Routine wear, packaging faults and loss caused solely by shipment delays.'
    },
    {
      id: 'continuity-bundle',
      name: 'Continuity bundle',
      providers: 'Summit Digital and Harbour Assurance',
      premium: 1680,
      covers: [
        ['Cyber', 'Incident response', 100000, 'Summit Digital'],
        ['Assets', 'Equipment and contents', 200000, 'Harbour Assurance'],
        ['Supply chain', 'Named supplier interruption', 75000, 'Harbour Assurance']
      ],
      clauses: [
        'Applies a 72-hour waiting period to named supplier interruption claims.',
        'Covers emergency equipment hire and overtime recovery expenses.',
        'Includes an annual aggregate cyber response limit across listed systems.'
      ],
      exclusions: 'Unlisted suppliers and equipment that fails through routine wear.'
    }
  ];

  function create() {
    return {
      profile: {
        name: 'Meridian Goods', uen: 'SAMPLE-001', industry: 'Retail & wholesale',
        headcount: '18', revenue: 'S$500k–S$1m', location: 'Singapore'
      },
      policies: [
        { id: 'policy-1', name: 'Commercial property', insurer: 'Harbour Assurance', category: 'Assets', limit: 150000, renewal: dateFromToday(24), source: 'Sample record' },
        { id: 'policy-2', name: 'Marine cargo', insurer: 'Strait Mutual', category: 'Supply chain', limit: 75000, renewal: dateFromToday(92), source: 'Sample record' }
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

  function updateSavedLabels(state) {
    const oldInsurers = new Map([
      ['Harbour Assurance (Demo)', 'Harbour Assurance'],
      ['Strait Mutual (Demo)', 'Strait Mutual']
    ]);
    const insurersByPolicy = new Map(insuranceOptions.flatMap(option => option.covers.map(([, cover, , insurer]) =>
      [`${option.providers} (Demo) / ${option.name} — ${cover}`, insurer]
    )));
    const insurerName = (label, policy) =>
      insurersByPolicy.get(`${label} / ${policy}`) ?? oldInsurers.get(label) ?? label;

    if (state.profile.name === 'Meridian Goods (Demo)') state.profile.name = 'Meridian Goods';
    if (state.profile.uen === 'DEMO-001') state.profile.uen = 'SAMPLE-001';
    for (const policy of state.policies) {
      policy.insurer = insurerName(policy.insurer, policy.name);
      if (policy.source === 'Demo bundle checkout') policy.source = 'Sample bundle checkout';
      if (policy.source === 'Manual demo entry') policy.source = 'Manual entry';
    }
    for (const claim of state.claims) {
      for (const pack of claim.packs) pack.insurer = insurerName(pack.insurer, pack.policy);
    }
  }

  function insurerKey(name) {
    const key = name.trim().toLowerCase().replace(/\s+/g, ' ');
    const previousLabel = /^(harbour assurance|strait mutual|summit digital)(?: demo| \(demo\))$/.exec(key);
    return previousLabel?.[1] ?? key;
  }

  return { create, dateFromToday, categories, gapEstimates, insuranceOptions, updateSavedLabels, insurerKey };
})();

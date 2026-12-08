const shieldDemoData = (() => {
  const dateFromToday = (offset = 0) => {
    const date = new Date();
    date.setDate(date.getDate() + offset);
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${date.getFullYear()}-${month}-${day}`;
  };

  const categories = ['Cyber', 'Supply chain', 'Assets', 'Liability'];
  const claimDocumentTypes = {
    Cyber: ['Incident timeline and affected systems', 'Incident response report', 'Recovery invoices or cost estimates'],
    'Supply chain': ['Commercial invoice', 'Bill of lading or delivery record', 'Photos or records of the affected goods'],
    Assets: ['Photographs of damage', 'Asset inventory or proof of ownership', 'Repair or replacement quotations'],
    Liability: ['Medical or injury report', 'Incident witness statement', 'MOM work injury or third-party notice']
  };

  function policyMatchesIncident(policy, { category, incidentDate }) {
    if (!categories.includes(category) || typeof incidentDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(incidentDate)) return false;
    const day = new Date(incidentDate);
    if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== incidentDate || incidentDate > dateFromToday()) return false;
    return policy.category === category && Boolean(policy.startsOn) && policy.startsOn <= incidentDate &&
      incidentDate <= policy.renewal && (!policy.cancelledOn || incidentDate < policy.cancelledOn);
  }

  function policyRenewingSoon(policy) {
    return !policy.cancelledOn && policy.renewal >= dateFromToday() && policy.renewal <= dateFromToday(30);
  }

  const gapEstimates = {
    'cyber-recovery': 50000,
    'cargo-delay': 35000,
    'equipment-breakdown': 120000,
    'supplier-interruption': 75000,
    'vendor-outage': 80000,
    'wica-cover': 60000
  };

  const insuranceOptions = [
    {
      id: 'digital-operations',
      name: 'Digital operations',
      image: 'assets/options/digital-operations.svg',
      providers: 'Summit Digital',
      premium: 680,
      targetGaps: ['cyber-recovery'],
      covers: [['Cyber', 'Incident response and data recovery', 50000, 'Summit Digital']],
      clauses: [
        'Includes 24-hour cyber incident response hotline and forensic triage.',
        'Covers restoration of cloud and point-of-sale data from verified backups.',
        'Claims must be notified within 72 hours of suspected breach discovery.'
      ],
      exclusions: 'Known incidents and outages limited to third-party platforms.'
    },
    {
      id: 'freight-delay-plus',
      name: 'Freight & delivery delay cover',
      image: 'assets/options/freight-delay-plus.svg',
      providers: 'Strait Mutual',
      premium: 760,
      targetGaps: ['cargo-delay'],
      covers: [
        ['Supply chain', 'Delayed shipment revenue protection', 45000, 'Strait Mutual'],
        ['Supply chain', 'Urgent rerouting and expedite costs', 30000, 'Strait Mutual']
      ],
      clauses: [
        'Covers verified revenue loss when inbound or outbound freight is delayed beyond 48 hours.',
        'Reimburses approved air-freight or alternative carrier expedite charges.',
        'Requires carrier bill of lading and delay notice within 14 days.'
      ],
      exclusions: 'Delays caused by customs documentation errors or embargoed routes.'
    },
    {
      id: 'cloud-vendor-shield',
      name: 'Cloud & vendor outage cover',
      image: 'assets/options/cloud-vendor-shield.svg',
      providers: 'Summit Digital',
      premium: 940,
      targetGaps: ['vendor-outage', 'cyber-recovery'],
      covers: [
        ['Cyber', 'Third-party IT and cloud outage interruption', 90000, 'Summit Digital'],
        ['Cyber', 'Data restoration and breach response', 60000, 'Summit Digital']
      ],
      clauses: [
        'Covers business interruption from unplanned outages at named SaaS, hosting or managed IT vendors.',
        'Applies a 6-hour waiting period before downtime loss calculation begins.',
        'Includes emergency migration and forensic investigation support.'
      ],
      exclusions: 'Scheduled maintenance windows and legacy software past end-of-life support.'
    },
    {
      id: 'stock-shipments',
      name: 'Stock and shipments',
      image: 'assets/options/stock-shipments.svg',
      providers: 'Harbour Assurance and Strait Mutual',
      premium: 1050,
      targetGaps: [],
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
      id: 'retail-omni-guard',
      name: 'Omnichannel retail protection',
      image: 'assets/options/retail-omni-guard.svg',
      providers: 'Summit Digital and Strait Mutual',
      premium: 1520,
      targetGaps: ['cyber-recovery', 'cargo-delay'],
      covers: [
        ['Cyber', 'E-commerce recovery and POS restoration', 75000, 'Summit Digital'],
        ['Supply chain', 'Import and last-mile delivery delay cover', 40000, 'Strait Mutual']
      ],
      clauses: [
        'Combines online storefront cyber recovery with retail shipment delay protection.',
        'Covers payment gateway restoration and customer notification expenses.',
        'Applies a S$500 deductible per delayed consignment claim.'
      ],
      exclusions: 'Chargeback fraud and seasonal carrier surcharges without a verified transit delay.'
    },
    {
      id: 'supplier-resilience',
      name: 'Supplier & logistics resilience',
      image: 'assets/options/supplier-resilience.svg',
      providers: 'Harbour Assurance and Strait Mutual',
      premium: 1240,
      targetGaps: ['supplier-interruption', 'cargo-delay'],
      covers: [
        ['Supply chain', 'Contingent supplier premises interruption', 90000, 'Harbour Assurance'],
        ['Supply chain', 'Alternative freight and customs expedite', 40000, 'Strait Mutual']
      ],
      clauses: [
        'Extends business interruption cover to physical damage or shutdown at named tier-1 suppliers.',
        'Covers extra cost of working to source temporary substitute components.',
        'Applies a 48-hour waiting period for supplier premises disruption.'
      ],
      exclusions: 'Supplier insolvency, contract cancellation or unnamed secondary subcontractors.'
    },
    {
      id: 'machinery-breakdown',
      name: 'Machinery & plant breakdown',
      image: 'assets/options/machinery-breakdown.svg',
      providers: 'Harbour Assurance',
      premium: 1320,
      targetGaps: ['equipment-breakdown'],
      covers: [
        ['Assets', 'Standalone critical machinery breakdown', 150000, 'Harbour Assurance'],
        ['Assets', 'Temporary replacement plant hire', 40000, 'Harbour Assurance']
      ],
      clauses: [
        'Covers sudden mechanical or electrical breakdown of scheduled production machinery.',
        'Includes emergency air-freight of spare parts and temporary equipment rental.',
        'Requires manufacturer-recommended preventive maintenance logs.'
      ],
      exclusions: 'Gradual wear, corrosion, consumable tooling and non-scheduled portable tools.'
    },
    {
      id: 'continuity-bundle',
      name: 'Continuity bundle',
      image: 'assets/options/continuity-bundle.svg',
      providers: 'Summit Digital and Harbour Assurance',
      premium: 1680,
      targetGaps: ['cyber-recovery', 'supplier-interruption'],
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
    },
    {
      id: 'industrial-complete',
      name: 'Industrial operations complete',
      image: 'assets/options/industrial-complete.svg',
      providers: 'Harbour Assurance, Strait Mutual and Summit Digital',
      premium: 2680,
      targetGaps: ['equipment-breakdown', 'supplier-interruption', 'cyber-recovery'],
      covers: [
        ['Assets', 'Production machinery and plant breakdown', 180000, 'Harbour Assurance'],
        ['Supply chain', 'Key supplier shutdown and transit delay', 100000, 'Strait Mutual'],
        ['Cyber', 'Operational technology incident recovery', 75000, 'Summit Digital']
      ],
      clauses: [
        'All-in-one manufacturing cover across plant breakdown, named supplier shutdown and OT cyber recovery.',
        'Covers overtime wages and temporary outsourcing to meet customer delivery commitments.',
        'Single coordinated claims deductible of S$1,500 when one event triggers multiple sections.'
      ],
      exclusions: 'Intentional deferral of statutory safety inspections and unlisted overseas plants.'
    },
    {
      id: 'wica-workforce-shield',
      name: 'Workforce WICA & employer liability',
      image: 'assets/options/wica-workforce-shield.svg',
      providers: 'Harbour Assurance',
      premium: 620,
      targetGaps: ['wica-cover'],
      covers: [
        ['Liability', 'Work injury compensation (WICA statutory cover)', 100000, 'Harbour Assurance'],
        ['Liability', 'Employer common-law liability extension', 50000, 'Harbour Assurance']
      ],
      clauses: [
        'Covers statutory medical expenses, temporary incapacity wages and lump-sum compensation under Singapore MOM WICA limits.',
        'Automatically extends to newly hired full-time, part-time and contract employees within declared payroll.',
        'Includes legal defence costs for workplace injury claims.'
      ],
      exclusions: 'Self-inflicted injury, deliberate misconduct and injuries outside work scope.'
    },
    {
      id: 'public-product-liability',
      name: 'Public & product liability cover',
      image: 'assets/options/public-product-liability.svg',
      providers: 'Strait Mutual',
      premium: 880,
      targetGaps: [],
      covers: [
        ['Liability', 'Third-party bodily injury & property damage', 250000, 'Strait Mutual'],
        ['Liability', 'Defective product & premises liability', 100000, 'Strait Mutual']
      ],
      clauses: [
        'Indemnifies legal liability for accidental third-party injury or property damage on business premises.',
        'Covers defence costs and settlements arising from defective goods sold or supplied in Singapore.',
        'Applies a S$1,000 excess per third-party property damage claim.'
      ],
      exclusions: 'Fines, punitive damages, professional advice errors and contractual penalties.'
    },
    {
      id: 'sme-liability-bundle',
      name: 'SME Liability & WICA comprehensive',
      image: 'assets/options/sme-liability-bundle.svg',
      providers: 'Harbour Assurance and Strait Mutual',
      premium: 1280,
      targetGaps: ['wica-cover'],
      covers: [
        ['Liability', 'WICA statutory work injury & medical cover', 150000, 'Harbour Assurance'],
        ['Liability', 'Public & professional indemnity protection', 200000, 'Strait Mutual']
      ],
      clauses: [
        'Combines mandatory MOM WICA employee injury protection with broad public and professional liability.',
        'Includes crisis PR support and legal representation for regulatory inquiries.',
        'Waives payroll adjustment surcharges up to 15% mid-term workforce growth.'
      ],
      exclusions: 'Intentional statutory non-compliance and cyber-only data breaches.'
    }
  ];

  const sampleAddress = '10 Anson Road, #18-04 International Plaza, Singapore 079903';

  function create() {
    return {
      profile: {
        name: 'Meridian Goods', uen: 'SAMPLE-001', industry: 'Retail & wholesale',
        address: sampleAddress, website: ''
      },
      policies: [
        { id: 'policy-1', name: 'Commercial property', insurer: 'Harbour Assurance', category: 'Assets', limit: 150000, startsOn: dateFromToday(-341), renewal: dateFromToday(24), source: 'Sample record' },
        { id: 'policy-2', name: 'Marine cargo', insurer: 'Strait Mutual', category: 'Supply chain', limit: 75000, startsOn: dateFromToday(-273), renewal: dateFromToday(92), source: 'Sample record' }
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
    if (state.profile.name === 'Meridian Goods' && !state.profile.address) state.profile.address = sampleAddress;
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

  return { create, dateFromToday, categories, gapEstimates, insuranceOptions, updateSavedLabels, insurerKey,
    claimDocumentTypes, policyRenewingSoon, policyMatchesIncident };
})();

if (typeof window !== 'undefined') window.ShieldDemoData = shieldDemoData;
if (typeof module !== 'undefined') module.exports = shieldDemoData;

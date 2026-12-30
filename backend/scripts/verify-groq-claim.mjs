import { loadEnvFiles } from '../src/env.js';
import { createClaimAi } from '../src/features/insurance-management/claim-ai.js';

loadEnvFiles({ overrideEmpty: true });

const claimAi = createClaimAi();
const currentStatus = claimAi.status();

if (!currentStatus.configured) {
  console.error('GROQ_API_KEY is not set.');
  console.error('1. Open .env in the project root');
  console.error('2. Set GROQ_API_KEY=gsk_your_api_key_here');
  console.error('3. Re-run: node backend/scripts/verify-groq-claim.mjs');
  process.exitCode = 1;
} else {
  const customDescription = process.argv.slice(2).join(' ').trim();
  const description = customDescription ||
    'Yesterday a burst water pipe in our Anson Road stockroom damaged $8,400 of warehouse shelving equipment and ruined $3,150 of boxed retail stock.';

  const today = new Date().toISOString().slice(0, 10);
  const samplePolicies = [
    {
      id: 'policy-1',
      number: 'POL-HA-1001',
      name: 'Commercial property',
      insurer: 'Harbour Assurance',
      category: 'Assets',
      limit: 150000,
      startsOn: '2026-01-01',
      renewal: '2027-06-01',
      clauses: ['Covers accidental water damage, fire and fixtures at declared business premises.'],
      exclusions: 'Gradual wear, rust and unscheduled off-site transit.'
    },
    {
      id: 'policy-2',
      number: 'POL-SM-2004',
      name: 'Marine cargo',
      insurer: 'Strait Mutual',
      category: 'Supply chain',
      limit: 75000,
      startsOn: '2026-01-01',
      renewal: '2027-06-01',
      clauses: ['Covers physical loss or damage to goods while in sea or land transit.'],
      exclusions: 'Pure delay losses without physical cargo damage.'
    },
    {
      id: 'policy-3',
      number: 'POL-SD-3010',
      name: 'Digital operations — Incident response and data recovery',
      insurer: 'Summit Digital',
      category: 'Cyber',
      limit: 50000,
      startsOn: '2026-01-01',
      renewal: '2027-06-01',
      clauses: [
        'Includes 24-hour cyber incident response hotline and forensic triage.',
        'Covers restoration of cloud and point-of-sale data from verified backups.'
      ],
      exclusions: 'Known incidents prior to inception.'
    }
  ];

  console.log(`Testing Groq claim routing (${currentStatus.model})...`);
  console.log(`Incident: "${description}"\n`);

  try {
    const result = await claimAi.analyseIncident({
      description,
      today,
      policies: samplePolicies
    });
    console.log('AI Claim Routing Result:');
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    console.error('Groq AI check failed:', error.message);
    process.exitCode = 1;
  }
}

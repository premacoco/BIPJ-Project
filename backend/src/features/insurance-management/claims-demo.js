import { randomUUID } from 'node:crypto';
import demoData from '../../../../frontend/shared/demo-data.js';
import { createClaimEvidence } from '../insurer-workspace/claim-evidence.js';
import { createInsuranceCatalogue } from '../insurer-workspace/insurance-catalogue.js';
import { createInsurerAccess } from '../insurer-workspace/insurer-access.js';
import { createIssuedPolicies } from '../insurer-workspace/issued-policies.js';
import { createPreviewDelivery } from '../insurer-workspace/preview-delivery.js';
import { createAssessments } from '../risk-assessment/assessments.js';
import { createSmeOrganisations } from './sme-organisations.js';

export function createClaimsDemo() {
  const catalogue = createInsuranceCatalogue();
  const issuedPolicies = createIssuedPolicies(catalogue.list);
  const evidence = createClaimEvidence();
  const sample = {
    delivery: createPreviewDelivery(issuedPolicies.forTicket, evidence.isOwned),
    issuedPolicies,
    catalogue,
    evidence,
    insurerAccess: createInsurerAccess(),
    smeOrganisations: createSmeOrganisations(() => undefined),
    assessments: createAssessments(),
    source: randomUUID(),
    signupAccounts: new Map()
  };

  const profile = {
    name: 'Meridian Goods',
    uen: 'SAMPLE-001',
    industry: 'Retail & wholesale',
    address: '10 Anson Road, #18-04 International Plaza, Singapore 079903',
    website: ''
  };
  const sme = {
    id: randomUUID(), role: 'sme', email: 'sme@meridian-goods.example', displayName: 'Alex Tan', sample
  };
  sme.smeOrganisationId = sample.smeOrganisations.create(sme.email);
  sample.smeOrganisations.saveProfile(sme, profile);

  const insurer = {
    id: randomUUID(), role: 'insurer', email: 'claims@harbour-assurance.example', displayName: 'Mei Lim',
    organisation: 'Harbour Assurance', organisationDomain: 'harbour-assurance.example', sample
  };
  sample.insurerAccess.addAccount(insurer);
  sample.accounts = { sme, insurer };

  const date = demoData.dateFromToday();
  const [property] = demoData.create().policies.map(policy =>
    issuedPolicies.add(sme.smeOrganisationId, profile.name, { ...policy, clauses: [], exclusions: '' }));
  const temporaryPremises = issuedPolicies.add(sme.smeOrganisationId, profile.name, {
    id: 'policy-demo-temporary-premises', name: 'Temporary premises cover', insurer: insurer.organisation,
    category: 'Assets', limit: 30_000, startsOn: demoData.dateFromToday(-30), renewal: demoData.dateFromToday(365),
    source: 'Sample record',
    clauses: ['Covers temporary premises and relocation costs after covered damage makes the insured premises unusable.'],
    exclusions: 'Routine relocations and the cost of repairing the damaged property.'
  });
  const assetPolicies = [property, temporaryPremises];
  const photo = { name: 'stockroom-damage.jpg', type: 'Photographs of damage' };
  const quotation = { name: 'stockroom-door-repair.pdf', type: 'Repair or replacement quotations' };
  const inventory = { name: 'display-cabinet-inventory.pdf', type: 'Asset inventory or proof of ownership' };

  function claim(number, description, documents, attached) {
    const ticket = {
      number: `TKT-${String(number).padStart(3, '0')}-01`, insurer: insurer.organisation, date,
      policies: assetPolicies.map(policy => policy.name), policyIds: assetPolicies.map(policy => policy.id), documents: attached
    };
    return {
      id: randomUUID(), number, category: 'Assets', incidentDate: date, description,
      status: 'Submitted', documents, tickets: [ticket],
      packs: assetPolicies.map(policy => ({
        policy: policy.name, policyId: policy.id, insurer: ticket.insurer,
        items: [photo.type, inventory.type, quotation.type].map(label => ({ label, done: true }))
      })),
      history: [{ date, status: 'Draft created' }, { date, status: 'Submission tickets created' }]
    };
  }

  sample.claims = [
    claim(1, 'A storm damaged the stockroom door at Meridian Goods. The door frame needs repair.', [photo, quotation], [photo]),
    claim(2, 'Water leaked into the packing area and damaged stock shelving.', [], []),
    claim(3, 'A delivery trolley damaged a display cabinet in the shop.', [inventory], [])
  ];
  const ticketId = claim => `${claim.id}:${claim.tickets[0].number}`;
  sample.delivery.publish({
    source: sample.source,
    tickets: sample.claims.map(record => ({
      ...record.tickets[0], id: ticketId(record), business: profile.name, category: record.category,
      incidentDate: record.incidentDate, description: record.description
    }))
  }, sme.smeOrganisationId, profile.name);
  const first = ticketId(sample.claims[0]);
  const third = ticketId(sample.claims[2]);
  for (const id of [first, third]) sample.delivery.recordReview(insurer.organisation, { id, status: 'In review' });
  sample.delivery.recordReview(insurer.organisation, {
    id: first, status: 'Documents requested', document: 'Repair quotation', documentType: quotation.type
  });
  sample.delivery.recordReview(insurer.organisation, {
    id: third, status: 'Documents requested', document: 'Proof of ownership', documentType: inventory.type
  });
  sample.delivery.recordResponse({ source: sample.source, id: third, requestId: '1', document: inventory }, sme.smeOrganisationId);
  return sample;
}

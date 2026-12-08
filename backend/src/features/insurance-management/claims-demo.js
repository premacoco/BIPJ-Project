import { randomUUID } from 'node:crypto';
import { createClaimEvidence } from '../insurer-claims/claim-evidence.js';
import { createInsuranceCatalogue } from '../insurer-claims/insurance-catalogue.js';
import { createInsurerAccess } from '../insurer-claims/insurer-access.js';
import { createIssuedPolicies } from '../insurer-claims/issued-policies.js';
import { createPreviewDelivery } from '../insurer-claims/preview-delivery.js';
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
    source: randomUUID()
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

  const date = new Date().toISOString().slice(0, 10);
  const renewal = new Date(Date.now() + 24 * 86400000).toISOString().slice(0, 10);
  const property = issuedPolicies.add(sme.smeOrganisationId, profile.name, {
    id: 'policy-1', name: 'Commercial property', insurer: insurer.organisation, category: 'Assets',
    limit: 150000, startsOn: date, renewal, source: 'Sample record', clauses: [], exclusions: ''
  });
  const photo = { name: 'stockroom-damage.jpg', type: 'Photographs of damage' };
  const quotation = { name: 'stockroom-door-repair.pdf', type: 'Repair or replacement quotations' };
  const inventory = { name: 'display-cabinet-inventory.pdf', type: 'Asset inventory or proof of ownership' };

  function claim(number, description, documents, attached) {
    const ticket = {
      number: `TKT-${String(number).padStart(3, '0')}-01`, insurer: insurer.organisation, date,
      policies: [property.name], policyIds: [property.id], documents: attached
    };
    return {
      id: randomUUID(), number, category: 'Assets', incidentDate: date, description,
      status: 'Submitted', documents, tickets: [ticket],
      packs: [{
        policy: property.name, policyId: property.id, insurer: ticket.insurer,
        items: [photo.type, inventory.type, quotation.type].map(label => ({ label, done: true }))
      }],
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
  }, sme.smeOrganisationId);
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

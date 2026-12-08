import { randomUUID } from 'node:crypto';
import { createInsurerAccess } from '../insurer-claims/insurer-access.js';
import { createIssuedPolicies } from '../insurer-claims/issued-policies.js';
import { createPreviewDelivery } from '../insurer-claims/preview-delivery.js';
import { createAssessments } from '../risk-assessment/assessments.js';
import { createSmeOrganisations } from './sme-organisations.js';

export function createClaimsDemo() {
  const issuedPolicies = createIssuedPolicies();
  const sample = {
    delivery: createPreviewDelivery(issuedPolicies.forTicket),
    issuedPolicies,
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
  const ticket = {
    number: 'TKT-001-01', insurer: insurer.organisation, date, policies: [property.name],
    policyIds: [property.id], documents: [photo]
  };
  const claim = {
    id: randomUUID(), number: 1, category: 'Assets', incidentDate: date,
    description: 'A storm damaged the stockroom door at Meridian Goods. The door frame needs repair.',
    status: 'Submitted', documents: [photo, quotation], tickets: [ticket],
    packs: [{
      policy: property.name, policyId: property.id, insurer: ticket.insurer,
      items: [photo.type, 'Asset inventory or proof of ownership', quotation.type].map(label => ({ label, done: true }))
    }],
    history: [{ date, status: 'Draft created' }, { date, status: 'Submission tickets created' }]
  };
  const id = `${claim.id}:${ticket.number}`;
  sample.delivery.publish({
    source: sample.source,
    tickets: [{ ...ticket, id, business: profile.name, category: claim.category,
      incidentDate: claim.incidentDate, description: claim.description }]
  }, sme.smeOrganisationId);
  sample.delivery.recordReview(insurer.organisation, { id, status: 'In review' });
  sample.delivery.recordReview(insurer.organisation, { id, status: 'Documents requested', document: 'Repair quotation' });
  sample.claim = claim;
  return sample;
}

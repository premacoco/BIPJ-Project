import { randomUUID } from 'node:crypto';
import demoData from '../../../../frontend/shared/demo-data.js';
import { insurerKey } from './preview-delivery.js';

const { dateFromToday, insuranceOptions } = demoData;
const optionsById = new Map(insuranceOptions.map(option => [option.id, option]));

export function catalogueFor(organisation) {
  const key = insurerKey(organisation);
  return insuranceOptions.flatMap(option => {
    const covers = option.covers.filter(([, , , insurer]) => insurerKey(insurer) === key);
    if (!covers.length) return [];
    const { id, name, premium, clauses, exclusions } = option;
    return [{ id, name, premium, clauses, exclusions, covers, sharedPlan: covers.length !== option.covers.length }];
  });
}

export function createIssuedPolicies() {
  const policies = new Map();
  let nextNumber = 1;

  function add(organisationId, business, cover) {
    const policy = {
      ...cover, business, number: `POL-${String(nextNumber++).padStart(4, '0')}`, cancelledOn: null
    };
    policies.set(policy.id, { organisationId, policy });
    return policy;
  }

  function forSme(organisationId) {
    return [...policies.values()].filter(record => record.organisationId === organisationId).map(({ policy }) => policy);
  }

  function forInsurer(organisation) {
    const key = insurerKey(organisation);
    return [...policies.values()].map(({ policy }) => policy).filter(policy => insurerKey(policy.insurer) === key);
  }

  function checkout(organisationId, business, optionIds) {
    if (!Array.isArray(optionIds) || !optionIds.length || optionIds.length > optionsById.size ||
        !optionIds.every(id => optionsById.has(id))) {
      return { status: 400, error: 'Choose at least one available insurance option.' };
    }

    const activeOptionIds = new Set(forSme(organisationId).filter(policy => !policy.cancelledOn).map(policy => policy.optionId));
    for (const id of new Set(optionIds)) {
      if (activeOptionIds.has(id)) continue;
      const option = optionsById.get(id);
      for (const [category, cover, limit, insurer] of option.covers) {
        add(organisationId, business, {
          id: randomUUID(), optionId: id, name: `${option.name} — ${cover}`, insurer, category, limit,
          startsOn: dateFromToday(), renewal: dateFromToday(365), source: 'Sample bundle checkout',
          clauses: [...option.clauses], exclusions: option.exclusions
        });
      }
    }
    return { status: 200, policies: forSme(organisationId) };
  }

  function cancel(organisationId, id) {
    const record = policies.get(id);
    if (!record || record.organisationId !== organisationId) {
      return { status: 404, error: 'This policy is unavailable for your business.' };
    }
    record.policy.cancelledOn ??= dateFromToday();
    return { status: 200, policies: forSme(organisationId) };
  }

  function forTicket(organisationId, organisation, ids) {
    const key = insurerKey(organisation);
    return [...new Set(ids)].flatMap(id => {
      const record = policies.get(id);
      return record && record.organisationId === organisationId && insurerKey(record.policy.insurer) === key ? [record.policy] : [];
    });
  }

  return { add, forSme, forInsurer, checkout, cancel, forTicket };
}

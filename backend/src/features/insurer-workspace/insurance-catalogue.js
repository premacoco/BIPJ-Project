import { createHash } from 'node:crypto';
import demoData from '../../../../frontend/shared/demo-data.js';
import { insurerKey } from './preview-delivery.js';

export function createInsuranceCatalogue() {
  const options = new Map(demoData.insuranceOptions.map(option => [option.id, option]));

  function forInsurer(organisation) {
    const key = insurerKey(organisation);
    return [...options.values()].flatMap(option => {
      const covers = option.covers.filter(([, , , insurer]) => insurerKey(insurer) === key);
      if (!covers.length) return [];
      const { id, name, premium, clauses, exclusions, publishedAt, image } = option;
      return [{ id, name, premium, clauses, exclusions, publishedAt, image, covers, sharedPlan: covers.length !== option.covers.length }];
    });
  }

  function previewSync(organisation) {
    const key = insurerKey(organisation);
    const suffix = createHash('sha256').update(key).digest('hex').slice(0, 24);
    const id = `sample-interruption-extension-${suffix}`;
    if (options.has(id)) return { addition: null, limitChange: null };

    const addition = {
      id, name: 'Business interruption extension', providers: organisation, premium: 360,
      image: 'assets/options/continuity-bundle.svg',
      covers: [['Assets', 'Temporary premises and relocation costs', 30000, organisation]],
      clauses: ['Applies when covered damage makes the insured premises unusable.'],
      exclusions: 'Planned relocations and losses unrelated to covered damage.'
    };
    const plan = forInsurer(organisation)[0];
    const coverIndex = plan ? options.get(plan.id).covers.findIndex(([, , , insurer]) => insurerKey(insurer) === key) : -1;
    const limitChange = plan ? {
      id: plan.id, name: plan.name, coverIndex, cover: plan.covers[0][1],
      currentLimit: plan.covers[0][2], nextLimit: plan.covers[0][2] + 25000
    } : null;
    return { addition, limitChange };
  }

  function publishSync(organisation) {
    const { addition, limitChange } = previewSync(organisation);
    if (!addition) return false;
    if (limitChange) {
      const plan = options.get(limitChange.id);
      const covers = plan.covers.map(([category, cover, limit, insurer], index) =>
        [category, cover, index === limitChange.coverIndex ? limitChange.nextLimit : limit, insurer]);
      options.set(plan.id, { ...plan, covers });
    }
    options.set(addition.id, { ...addition, publishedAt: Date.now() });
    return true;
  }

  return { list: () => [...options.values()], forInsurer, previewSync, publishSync };
}

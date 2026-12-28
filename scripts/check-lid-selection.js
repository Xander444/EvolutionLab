import { lidSetup } from '../dist/lib/lid-schema.js';
import { lidSearch } from '../dist/lib/lid-search.js';

// Paired runs share the same input conditions and holdout within each seed.
// Keep all outcomes, including any that fail to beat the starting design.
const s = lidSetup();
s.cup.duration = 1;
s.budget = 'custom';
s.workers = 1;
console.log('seed,generations,evaluations,finalists,start,training_best,validation,holdout,viable,improved');
for (const seed of [42, 103, 907, 206, 1439]) {
  for (const n of [1, 3]) {
    const cfg = { ...s, seed, custom: seed === 42 ? [121, n, 33, 241] : [24, n, 8, 32] };
    const r = await lidSearch(cfg);
    console.log(
      [
        seed,
        n,
        r.evaluations,
        r.promoted.length,
        r.base.metrics.score,
        r.history.at(-1).best,
        r.validation.score,
        r.candidate.metrics.score,
        r.candidate.viable,
        r.improved,
      ].join(','),
    );
  }
}

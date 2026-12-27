import fs from 'node:fs';
import { lidSetup } from '../dist/lib/lid-schema.js';
import { lidSearch, lidCases, lidReference, lidReferences, lidEvaluate } from '../dist/lib/lid-search.js';
const s = lidSetup(JSON.parse(fs.readFileSync('examples/advanced-lid.json')));
const job = process.argv[2] || 'adaptive';
fs.mkdirSync('results/lids', { recursive: true });
const save = (name, data) => fs.writeFileSync('results/lids/' + name + '.json', JSON.stringify(data));
if (job === 'references') {
  const bank = lidCases(s, 80, 2);
  for (const [i, name] of Object.keys(lidReferences).entries()) {
    if (i % 3 !== +process.argv[3]) continue;
    const start = performance.now(),
      g = lidReference(name),
      row = lidEvaluate(s, g, bank, true);
    save('ref' + i, { name, g, ...row, seconds: (performance.now() - start) / 1000 });
    console.log(name, row.reason, row.metrics.mean, row.metrics.flow);
  }
} else {
  const start = performance.now();
  const report = await lidSearch(s, {
    algorithm: job,
    progress: (h) => console.log(h.generation || h.stage, h.evaluations, h.best, h.feasible),
  });
  save(job, { ...report, seconds: (performance.now() - start) / 1000 });
  console.log(report.g, report.candidate.reason, report.candidate.metrics);
}

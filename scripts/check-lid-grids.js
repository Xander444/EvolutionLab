// Run from the project root. Optionally pass another checkout's dist directory.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const mod = (k) => import(pathToFileURL(path.resolve(process.argv[2] || 'dist', 'lib/lid-' + k + '.js')));
const { lidSetup } = await mod('schema'),
  { lidReference } = await mod('search'),
  { lidMotion } = await mod('motion'),
  { simulateLid } = await mod('flow'),
  { lidGeometry } = await mod('shape');
const s = lidSetup();
const fixture = (name) => JSON.parse(fs.readFileSync('examples/' + name + '-lid.json')).lid;
const lids = {
  example: s.lid,
  plain: lidReference('Flat'),
  lip: lidReference('Lip'),
  simple: fixture('simple'),
  guard: fixture('evolved'),
};
const studies = {
  development: ['walk', 'turn', 'stairs', 'shake', 'sip', 'brake'],
  additional: ['fast', 'run', 'side', 'vehicle', 'blocked', 'return'],
};
const results = {};
for (const [study, motions] of Object.entries(studies)) {
  const cases = [];
  for (const motion of motions)
    for (const [name, lid] of Object.entries(lids)) {
      const cfg = { ...s, lid },
        geo = lidGeometry(cfg);
      const row = { name, motion };
      for (const l of [1, 2, 3]) {
        const w = lidMotion(cfg, { motion }, l);
        const { escaped, surface, error, flow, returned } = simulateLid(cfg, geo, w);
        row[l] = { escaped, surface, error, flow, returned };
      }
      cases.push(row);
    }
  const summary = {};
  for (const k of ['escaped', 'surface', 'flow', 'returned']) {
    const vals = cases.map((x) => Math.abs(x[2][k] - x[3][k]));
    summary[k] = { mean: vals.reduce((a, b) => a + b, 0) / vals.length, max: Math.max(...vals) };
  }
  summary.massResidual = Math.max(...cases.flatMap((x) => [x[1].error, x[2].error, x[3].error]));
  results[study] = { summary, cases };
}
console.log(JSON.stringify(results, null, 2));

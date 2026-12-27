import init from '../dist/vendor/manifold.js';
import { lidSetup } from '../dist/lib/lid-schema.js';
import { lidSolid, lidExport } from '../dist/lib/lid-solid.js';
import fs from 'node:fs';
const json = (path) => JSON.parse(fs.readFileSync(path));
const kernel = await init();
kernel.setup();
const tag = process.argv[2] === 'previous' ? 'simple' : 'evolved';
const g = json('results/lids/' + (tag === 'simple' ? 'previous' : 'adaptive') + '.json').g;
const s = lidSetup({
  ...json('examples/advanced-lid.json'),
  name: 'Extensive 42 · review prototype',
  lid: g,
  guard: g.guardEnabled,
});
fs.writeFileSync('examples/' + tag + '-lid.json', JSON.stringify(s, null, 2) + '\n');
const mesh = lidSolid(kernel, s, true);
console.log(mesh.volume, mesh.indices.length / 3);
fs.writeFileSync('results/lids/' + tag + '.stl', new Uint8Array(lidExport(mesh, 'stl')));
fs.writeFileSync('results/lids/' + tag + '.step', lidExport(mesh, 'step'));

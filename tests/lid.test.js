import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { lidSetup, lidGenes, lidRecord } from '../dist/lib/lid-schema.js';
const input = JSON.parse(fs.readFileSync(new URL('../examples/advanced-lid.json', import.meta.url)));
const s = lidSetup(input);
test('supplied v2 example round trips, preserves extensions and diagnoses invalid options', () => {
  assert.deepEqual(lidSetup(s), s);
  assert.deepEqual(s.warnings, []);
  const custom = lidSetup({ ...input, lid: { ...input.lid, extra: 5 }, note: 'x' });
  assert.equal(custom.lid.extra, 5);
  assert.equal(custom.warnings.length, 2);
  for (const bad of [
    { guard: false },
    { seed: -1 },
    { cup: { height: 3 } },
    { motion: 'unknown' },
    { searchSpace: { depth: [0, 6, 0.5] } },
    { lid: { guardEnabled: 1 } },
    { validation: { motions: [] } },
    { fluid: { density: 0 } },
    { locks: ['fake'] },
  ])
    assert.throws(() => lidSetup({ ...input, ...bad }));
  assert.throws(() =>
    lidRecord([
      [0, 1],
      [0, 2],
    ]),
  );
  assert.equal(lidRecord('t,x,y,z\n0,1,2,3\n1,2,3,4').length, 2);
});
test('mixed variables respect locks, conditional guards, categorical values and continuous dimensions', () => {
  const config = lidSetup({
    ...s,
    locks: ['width'],
    searchSpace: { ...s.searchSpace, shape: ['rounded', 'circle'], baffles: [0, 3, 1], depth: [2, 6, 0] },
  });
  const { decode, seed } = lidGenes(config);
  const g = decode({ ...seed, width: 7, depth: 3.123, guardEnabled: 0, gap: 0, shape: 1, baffles: 2 });
  assert.equal(g.depth, 3.123);
  assert.equal(g.gap, 4);
  assert.equal(g.width, 9);
  assert.equal(g.shape, 'circle');
  assert.equal(g.baffles, 0);
});
import init from '../dist/vendor/manifold.js';
import { lidGeometry } from '../dist/lib/lid-shape.js';
import { lidSolid, lidExport } from '../dist/lib/lid-solid.js';
test('connected manifold with through holes, recess, guard, baffles and lip', async () => {
  const kernel = await init();
  kernel.setup();
  for (const patch of [
    {},
    { slotElevation: -3, baffles: 1, drainWidth: 3 },
    { guardEnabled: false, lipHeight: 0, deckDome: 3, shape: 'ellipse', slotElevation: 5 },
  ]) {
    const setup = { ...s, lid: { ...s.lid, ...patch } },
      geo = lidGeometry(setup);
    const mesh = lidSolid(kernel, setup, false);
    assert.ok(Math.abs(geo.material - mesh.volume) < 0.3);
    assert.equal(lidExport(mesh, 'stl').byteLength, 84 + (mesh.indices.length / 3) * 50);
  }
});
import { lidFilm } from '../dist/lib/lid-film.js';
import { lidMotion, lidFrequency, lidRise, lidWeightsAt } from '../dist/lib/lid-motion.js';
import { simulateLid, lidPressure, lidOrifice } from '../dist/lib/lid-flow.js';
function trial(patch, motion, level = 1, opts = {}) {
  const cfg = { ...s, lid: { ...s.lid, ...patch } };
  return simulateLid(cfg, lidGeometry(cfg), lidMotion(cfg, { motion, ...opts }, level), true);
}
test('hydrostatics, signed outflow, first cylindrical mode, tilt and transverse acceleration', () => {
  assert.equal(lidPressure(1000, 9.81, 100), 981);
  assert.equal(lidPressure(1000, 9.81, 50), 490.5);
  assert.ok(Math.abs(lidOrifice(0.62, 20, -981, 1000) + 12.4 * Math.sqrt(1.962)) < 1e-10);
  assert.ok(Math.abs(lidFrequency(45, 90) - 3.186) < 0.01);
  const frame = lidMotion(s, { motion: 'sip', angle: 45 }).frames[240];
  assert.ok(Math.abs(lidRise(frame, lidWeightsAt(30, 0, 45)) - 30) < 1e-6);
  const a = lidMotion(s, { motion: 'brake', azimuth: 90 }).frames[9];
  assert.ok(a.by > 0 && Math.abs(a.bx) < 1e-9);
});
test('circular basin and communicating film cells conserve volume up to overflow', () => {
  const g = { ...s.lid, drainSlope: 0 },
    geo = lidGeometry(s, g),
    film = lidFilm(geo, g, s.fluid, 2);
  const still = { gz: 9.81, fx: 0, fy: 0 };
  assert.ok(Math.abs(film.capacity - (Math.PI * geo.lipR ** 2 * g.lipHeight) / 1000) < 1e-10);
  film.ml.set(film.area.map((a) => a * 2));
  for (let j = 0; j < 100; j++) assert.equal(film.step(still, 0.002), 0);
  assert.ok(film.ml.every((x, i) => Math.abs(x - 2 * film.area[i]) < 1e-9));
  film.ml.set(film.area.map((a) => a * 4));
  const vol = film.total();
  let loss = 0;
  for (let j = 0; j < 8000; j++) loss += film.step(still, 0.001);
  assert.ok(
    loss > 0 && Math.abs(film.total() + loss - vol) < 1e-8 && Math.abs(film.total() - film.capacity) < 0.15,
  );
});
test('drinking onset follows elevation, vent restriction reduces flow, guard adds resistance', () => {
  const raised = trial({ slotElevation: 6 }, 'sip'),
    lower = trial({ slotElevation: -4 }, 'sip'),
    base = trial({}, 'sip');
  assert.ok(lower.first < base.first && base.first < raised.first);
  assert.ok(lower.flow > base.flow && base.flow > raised.flow);
  assert.ok(
    trial({ vent: 1 }, 'sip').flow < base.flow && trial({ guardEnabled: false }, 'sip').flow > base.flow,
  );
  assert.ok(trial({ vent: 1 }, 'blocked').flow < trial({ vent: 1 }, 'sip').flow);
});
test('stationary cup, drainage, lip interception, no volume lost or double counted', () => {
  assert.equal(trial({}, 'still').escaped, 0);
  const flat = trial({ lipHeight: 0 }, 'walk', 2),
    lip = trial({}, 'walk', 2);
  assert.ok(flat.escaped > lip.escaped && lip.returned > 0);
  for (const r of [flat, lip, trial({ drainWidth: 4 }, 'return', 2), trial({}, 'tip'), trial({}, 'turn')]) {
    assert.ok(r.error < 1e-8);
    assert.ok(r.frames.every((f) => f.cup >= 0 && f.surface >= 0 && f.channel >= -1e-9));
  }
});
test('paired finer grids and shorter time steps agree for smooth drinking and symmetric acceleration', () => {
  const a = trial({}, 'sip', 2),
    b = trial({}, 'sip', 3),
    c = trial({}, 'sip', 2, { hz: 288 });
  assert.ok(Math.abs(a.flow - b.flow) < 0.2 && Math.abs(a.flow - c.flow) < 0.2);
  assert.ok(
    Math.abs(trial({}, 'walk', 2, { azimuth: 45 }).escaped - trial({}, 'walk', 2, { azimuth: -45 }).escaped) <
      0.03,
  );
});
import { lidSearch, lidCases, lidEvaluate } from '../dist/lib/lid-search.js';
test('sealed candidates fail, locked mixed search resumes exactly and holdout is separate', async () => {
  const cfg = lidSetup({
    ...s,
    cup: { ...s.cup, duration: 1 },
    locks: ['vent'],
    budget: 'custom',
    custom: [6, 2, 2, 4],
  });
  assert.equal(lidEvaluate({ ...cfg, blockage: 1 }, cfg.lid, lidCases(cfg, 2)).viable, false);
  let snap;
  const a = await lidSearch(cfg, {
    progress: (h, get) => {
      if (h.generation === 1) snap = structuredClone(get());
    },
  });
  const b = await lidSearch(cfg, { resume: snap });
  assert.deepEqual(b, a);
  assert.equal(a.g.vent, 2);
  assert.equal(a.evaluations, 12);
  assert.equal(a.candidate.rows.length, 4);
  assert.notEqual(a.candidate.rows[0].conditions.phase, lidCases(cfg, 2).cases[0].c.phase);
});
import { lidParticles, lidSection } from '../dist/lib/lid-section.js';
test('section intersects a triangle and an impermeable stationary vessel retains all particles', () => {
  const mesh = { vertices: [-2, -1, 0, 2, -1, 0, 0, 1, 0], indices: [0, 1, 2] };
  assert.deepEqual(lidSection(mesh, 0), [[1, 0, -1, 0]]);
  const cfg = { ...s, cup: { ...s.cup, height: 60, duration: 1, freeboard: 42 } };
  const result = lidParticles(cfg, lidMotion(cfg, { motion: 'still' }), mesh, 0, 3);
  for (const f of result.frames) {
    assert.equal(f.coords.length, 2 * result.initial);
    for (let i = 0; i < f.coords.length; i += 2)
      assert.ok(Math.abs(f.coords[i]) < 45 && f.coords[i + 1] > -60);
  }
});
import { transformParts, readSTL } from '../dist/lib/step-dialog.js';
test('slope gauge rejects a steep thin recess and formula constraints gate the search', () => {
  const thin = lidGeometry(s, { ...s.lid, deckThickness: 1, slotElevation: -5 });
  assert.ok(thin.normalGauge < 0.8 && thin.errors.length > 0);
  const rule = lidSetup({ ...s, constraints: ['width+2*over-22', 'mass-40'] });
  assert.ok(lidGeometry(rule).errors.length);
  assert.equal(lidGeometry(rule, { ...rule.lid, over: 5 }).errors.length, 0);
  assert.throws(() => lidSetup({ ...s, constraints: ['unknown+2'] }));
});
test('drain is bidirectional and every core field changes a measured response', () => {
  const d = trial({ drainWidth: 4, deckDome: -2 }, 'shake', 2);
  assert.ok(d.drainReturn > 0 && d.drainOut > 0);
  const sample = (patch) =>
    ['turn', 'sip', 'tip', 'shake'].flatMap((m) => {
      const r = trial(patch, m, 1);
      return [r.escaped, r.flow, r.returned, r.surface, r.vent, r.channel];
    });
  const base = sample({});
  for (const [k, v] of Object.entries({
    width: 11,
    depth: 5,
    vent: 3,
    gap: 2,
    over: 4,
    lipHeight: 0,
    lipWidth: 4,
    slotElevation: 4,
    ventElevation: 2,
    deckDome: 2,
    drainSlope: 12,
    drainWidth: 2,
    guardEnabled: false,
    slotOffset: 14,
    ventRadialFraction: 0.8,
    deckThickness: 2,
    guardInletWidth: 6,
  })) {
    assert.ok(
      sample({ [k]: v }).some((x, i) => Math.abs(x - base[i]) > 1e-7),
      k,
    );
  }
});
test('STL binary and ASCII input and rigid transform', () => {
  const mesh = { vertices: [1, 0, 0, 0, 1, 0, 0, 0, 1], indices: [0, 1, 2] };
  const a = readSTL(lidExport(mesh, 'stl'));
  const b = readSTL(
    new TextEncoder().encode('solid t\nvertex 1 0 0\nvertex 0 1 0\nvertex 0 0 1\nendsolid').buffer,
  );
  assert.deepEqual(a, b);
  const part = transformParts([a], [2, 0, 0, 90, 10, 20, 30])[0];
  assert.deepEqual([...part.vertices.slice(0, 3)], [10, 22, 30]);
});
import { Worker } from 'node:worker_threads';
import os from 'node:os';
import path from 'node:path';
test('standalone app runs its embedded parallel solver and CAD kernel without network access', async () => {
  const html = fs.readFileSync(new URL('../Evolution_Lab.html', import.meta.url), 'utf8');
  const source = JSON.parse(html.match(/window\.EVOLUTION_LID_SOURCE=(.*);\n/)[1]);
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'lid-case-')),
    file = path.join(folder, 'run.mjs');
  fs.writeFileSync(
    file,
    `import {parentPort,Worker as Thread} from 'node:worker_threads';
 globalThis.postMessage=m=>parentPort.postMessage(m);
 globalThis.Worker=class extends Thread{
 constructor(url){super(new URL(url));this.on('message',data=>this.onmessage?.({data}));this.on('error',e=>this.onerror?.(e))}
 };
 parentPort.on('message',data=>globalThis.onmessage({data}));\n` + source,
  );
  const setup = lidSetup({ ...s, cup: { ...s.cup, duration: 1 }, budget: 'custom', custom: [6, 1, 2, 4] });
  const w = new Worker(file);
  const request = (params) =>
    new Promise((resolve, reject) => {
      const next = (m) => {
        if (m.progress) return;
        w.off('message', next);
        if (m.error) reject(Error(m.error));
        else resolve(m);
      };
      w.on('message', next);
      w.on('error', reject);
      w.postMessage({ setup, ...params });
    });
  try {
    const { result } = await request({ action: 'search' });
    assert.deepEqual(result, await lidSearch(setup));
    const { mesh } = await request({ action: 'mesh' });
    assert.ok(mesh.volume > 10);
    assert.match(lidExport(mesh, 'step'), /FACETED_BREP/);
  } finally {
    await w.terminate();
    fs.rmSync(folder, { recursive: true });
  }
});
test('strategy selector runs each method at the same evaluation cap', async () => {
  for (const algorithm of ['adaptive', 'previous', 'random']) {
    const cfg = lidSetup({
      ...s,
      algorithm,
      cup: { ...s.cup, duration: 1 },
      budget: 'custom',
      custom: [6, 2, 2, 4],
    });
    const result = await lidSearch(cfg);
    assert.equal(result.algorithm, algorithm);
    assert.equal(result.evaluations, 12);
  }
  assert.throws(() => lidSetup({ ...s, algorithm: 'mystery' }));
});

test('centred drains have no preferred direction, off-axis slots span mirrored cells', () => {
  const g = { ...s.lid, drainWidth: 3, width: 14 };
  const geo = lidGeometry(s, g);
  for (const level of [1, 2, 3]) {
    const film = lidFilm(geo, g, s.fluid, level);
    const drain = film.footprint(geo.ports.find((p) => p.kind === 'drain'));
    assert.equal(drain.length, 1);
    assert.equal(film.x[drain[0].i], 0);
    assert.equal(film.y[drain[0].i], 0);
    const slot = film.footprint(geo.ports[0]);
    assert.ok(Math.abs(slot.reduce((n, x) => n + x.weight, 0) - 1) < 1e-12);
    assert.ok(Math.abs(slot.reduce((n, x) => n + x.weight * film.y[x.i], 0)) < 1e-10);
    if (level === 3) assert.ok(slot.length > 1);
  }
});

test('partly wet sloped deck preserves a level pool and inverts volume across the wet front', () => {
  const g = { ...s.lid, deckTilt: 4, deckDome: 1, drainWidth: 3, slotElevation: -3 };
  const geo = lidGeometry(s, g),
    film = lidFilm(geo, g, s.fluid, 2);
  const z = g.deckThickness - 0.2;
  for (let i = 0; i < film.ml.length; i++) {
    film.ml[i] = film.volumeAt(i, z);
    if (film.ml[i]) assert.ok(Math.abs(film.height(i) - z) < 1e-10);
  }
  const initial = film.ml.slice();
  assert.ok(initial.some((x) => x > 0) && initial.some((x) => x === 0));
  for (let i = 0; i < 50; i++) assert.equal(film.step({ gz: 9.81, fx: 0, fy: 0 }, 0.01), 0);
  assert.ok(film.ml.every((n, i) => Math.abs(n - initial[i]) < 1e-9));
});

import fs from 'node:fs';
import { rng, Evolution } from '../dist/lib/core.js';
import { lidSetup } from '../dist/lib/lid-schema.js';
import { lidCases, lidEvaluate, lidReference } from '../dist/lib/lid-search.js';
import { lidGeometry } from '../dist/lib/lid-shape.js';
import { lidMotion, lidFrequency } from '../dist/lib/lid-motion.js';
import { simulateLid, lidOrifice, lidPressure } from '../dist/lib/lid-flow.js';
import { lidFilm } from '../dist/lib/lid-film.js';
const tag = process.argv[3] === 'previous' ? 'simple' : 'evolved';
const s = lidSetup(JSON.parse(fs.readFileSync('examples/' + tag + '-lid.json')));
const save = (name, obj) =>
  fs.writeFileSync(
    'results/lids/' + (tag === 'simple' ? 'simple-' : '') + name + '.json',
    JSON.stringify(obj, null, 2),
  );
const r = rng(993721),
  uniform = (a, b) => a + (b - a) * r();
const trial = (cfg, motion, level = 2, opts = {}) =>
  simulateLid(cfg, lidGeometry(cfg), lidMotion(cfg, { motion, ...opts }, level));
if (process.argv[2] === 'mc') {
  const rows = [];
  for (let i = 0; i < 128; i++) {
    const setup = structuredClone(s);
    const changes = {};
    for (const key of [
      'width',
      'depth',
      'gap',
      'deckThickness',
      'vent',
      'drainWidth',
      'slotElevation',
      'lipHeight',
    ]) {
      changes[key] = uniform(-0.15, 0.15);
      setup.lid[key] += changes[key];
    }
    setup.fluid.dynamicViscosity = uniform(0.0005, 0.0014);
    setup.fluid.temperatureC = uniform(12, 70);
    setup.fluid.contactAngle = uniform(78, 102);
    setup.cup.cd = uniform(0.56, 0.68);
    setup.blockage = uniform(0, 0.5);
    setup.cup.frequency = uniform(1.5, 3.5);
    setup.cup.acceleration = uniform(1, 7);
    const test = {
      freeboard: uniform(5, 35),
      azimuth: uniform(0, 360),
      phase: uniform(0, 6.28),
      seed: i + 601,
    };
    const angle = uniform(35, 60),
      paired = { ...setup, lid: lidReference('Lip') };
    const motion = ['walk', 'turn', 'stairs', 'shake'][i % 4];
    const a = trial(setup, motion, 2, test),
      b = trial(paired, motion, 2, test);
    const nominal = trial({ ...s, lid: setup.lid }, 'sip'),
      drink = trial(setup, 'sip', 2, { angle });
    rows.push({
      changes,
      fluid: setup.fluid,
      cd: setup.cup.cd,
      blockage: setup.blockage,
      frequency: setup.cup.frequency,
      acceleration: setup.cup.acceleration,
      ...test,
      motion,
      angle,
      nominal: nominal.flow,
      flow: drink.flow,
      spill: a.escaped,
      lipSpill: b.escaped,
      retained: a.surface,
      extreme: a.extreme,
    });
  }
  save('uncertainty', rows);
} else if (process.argv[2] === 'ablate') {
  const table = {};
  const bank = lidCases(s, 32, 3, 2);
  for (const [name, patch] of Object.entries({
    winner: {},
    noLip: { lipHeight: 0 },
    noGuard: { guardEnabled: false },
    noDrain: { drainWidth: 0 },
    flush: { slotElevation: 0 },
    noDome: { deckDome: 0 },
    flatVent: { ventElevation: 0 },
    thicker: { deckThickness: 1.6 },
  })) {
    table[name] = lidEvaluate(s, { ...s.lid, ...patch }, bank).metrics;
  }
  save('ablation', table);
} else {
  const report = {};
  for (const [key, fn] of Object.entries({
    sphere: (x, y) => x * x + y * y,
    rosenbrock: (x, y) => (1 - x) ** 2 + 100 * (y - x * x) ** 2,
    rastrigin: (x, y) => 20 + x * x + y * y - 10 * (Math.cos(x * 2 * Math.PI) + Math.cos(y * 2 * Math.PI)),
  })) {
    const engine = new Evolution(
      {
        id: 'analytic',
        genes: ['x', 'y'].map((key) => ({ key, min: -5, max: 5 })),
        evaluate: ({ x, y }) => ({ viable: true, rank: [fn(x, y)], metrics: {} }),
      },
      { population: 40, generations: 80, adaptive: 2, seed: 42 },
    );
    for (let i = 0; i < 80; i++) {
      if (i) engine.breed();
      engine.population.forEach((_, j) => engine.evaluateOne(j));
      engine.finishGeneration();
    }
    report[key] = {
      error: engine.archive.result.rank[0],
      genes: engine.archive.genes,
      evaluations: engine.evaluations,
    };
  }
  const cfg = lidSetup(),
    g = { ...cfg.lid, drainSlope: 0 },
    geo = lidGeometry(cfg, g),
    film = lidFilm(geo, g, cfg.fluid, 2);
  const expected = (Math.PI * geo.lipR ** 2 * g.lipHeight) / 1000;
  film.ml.set(film.area.map((a) => 4 * a));
  for (let i = 0; i < 8000; i++) film.step({ gz: 9.81, fx: 0, fy: 0 }, 0.001);
  report.tests = {
    basinError: film.capacity - expected,
    overflowAfter8s: film.total() - expected,
    pressureError: lidPressure(1000, 9.81, 100) - 981,
    orificeError: lidOrifice(0.62, 20, 981, 1000) - 12.4 * Math.sqrt(1.962),
    frequency: lidFrequency(45, 90),
    atRest: trial(cfg, 'still').escaped,
  };
  for (const level of [1, 2, 3]) {
    const moving = trial(cfg, 'walk', level),
      drinking = trial(cfg, 'sip', level);
    report[level] = {
      walk: moving.escaped,
      drink: drinking.flow,
      winnerFlow: trial(s, 'sip', level).flow,
      retained: moving.surface,
    };
  }
  report.tests.halfStepChange = trial(cfg, 'sip', 2, { hz: 288 }).flow - report[2].drink;
  report.tests.symmetry = Math.abs(
    trial(cfg, 'walk', 2, { azimuth: 45 }).escaped - trial(cfg, 'walk', 2, { azimuth: -45 }).escaped,
  );
  save('checks', report);
}

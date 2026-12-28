import { Evolution, rng, randomGenes, clamp, compare } from './core.js';
import { lidSetup, lidBudgets, lidGenes, lidInitial } from './lid-schema.js';
import { lidGeometry } from './lid-shape.js';
import { lidMotion } from './lid-motion.js';
import { simulateLid } from './lid-flow.js';

export const lidReferences = {
  Flat: {},
  Spout: { slotElevation: 6, channelAngle: 20 },
  Guard: { guardEnabled: true, over: 4, gap: 3 },
  Lip: { lipHeight: 4 },
  Recess: { slotElevation: -3 },
  Raised: { slotElevation: 4 },
  Dome: { deckDome: 5 },
  'Concave drain': { deckDome: -3, drainWidth: 2, drainSlope: 4 },
  Labyrinth: { guardEnabled: true, baffles: 2, over: 9, channelAngle: 15 },
  Baffles: { guardEnabled: true, baffles: 2, over: 9 },
  'Lip and guard': { guardEnabled: true, lipHeight: 4 },
  'Previous 9 × 4': { guardEnabled: true },
};
export function lidReference(name) {
  return { ...lidInitial, guardEnabled: false, drainSlope: 0, lipHeight: 0, ...lidReferences[name] };
}
export function lidBudget(s) {
  return s.budget === 'custom' ? s.custom : lidBudgets[s.budget];
}
const lidMean = (a) => a.reduce((x, y) => x + y, 0) / (a.length || 1);
const lidSumError = (x, min, max) => Math.max(0, min - x, x - max);
// Give exploratory simulations a separate random stream from all selection
// stages, including holdout and sensitivity. Reuse the seed across designs.
export function lidTrialWaves(s, count, level, selected = false) {
  if (count === 1) return [lidMotion(s, {}, level)];
  return lidWaves(s, count, 4, level, selected);
}
export function* lidWaves(s, count, stage = 0, level = stage + 1, selected = false) {
  const v = s.validation,
    r = rng((s.seed ^ [0x91834, 0x71824, 0x499813, 0x73613, 0x52b8b1][stage]) >>> 0);
  const drink = ['sip', 'return', 'blocked'],
    carry = v.motions.filter((x) => !drink.includes(x));
  if (!carry.length) carry.push('walk');
  function stratify(values) {
    let bag = [];
    return () => {
      if (!bag.length) bag = values.slice();
      return bag.splice(Math.floor(r() * bag.length), 1)[0];
    };
  }
  const pick = Object.fromEntries(
    Object.entries(v)
      .filter(([, x]) => Array.isArray(x))
      .map(([k, x]) => [k, stratify(x)]),
  );
  const move = stratify(carry);

  for (let i = 0; i < count; i++) {
    const motion = selected
      ? s.motion
      : stage === 0 && i === 0 && !drink.includes(s.motion)
        ? s.motion
        : move();
    const opts = {
      motion,
      frequency: pick.frequency(),
      acceleration: pick.acceleration(),
      freeboard: pick.freeboard(),
      azimuth: pick.azimuthDegrees(),
      seed: (pick.seeds() ^ Math.floor(r() * 4294967296)) >>> 0,
      phase: r() * Math.PI * 2,
    };
    if (selected && drink.includes(motion)) {
      opts.angle = pick.sipAngles();
      opts.azimuth = s.azimuth;
    }
    yield lidMotion(s, opts, level);
  }
}
export function lidCases(s, count, stage = 0, level = stage + 1) {
  // Reuse short banks. For large studies replay the same seeded sequence
  // for each design, retaining only the metrics rather than every frame.
  const stream = () => lidWaves(s, count, stage, level);
  const cases = count <= 64 ? Array.from(stream()) : { [Symbol.iterator]: stream, length: count };
  const v = s.validation;
  const angles = stage === 0 ? [s.cup.angle] : [s.cup.angle, ...v.sipAngles];
  const drinks = angles.map((angle) => lidMotion(s, { motion: 'sip', angle, azimuth: 0 }, level));
  drinks.push(lidMotion(s, { motion: 'blocked', azimuth: 0 }, level));
  for (const motion of ['return'])
    if (v.motions.includes(motion)) drinks.push(lidMotion(s, { motion, azimuth: 0 }, level));
  return { cases, drinks };
}
export function lidEvaluate(s, g, bank, detail = false) {
  const cfg = { ...s, lid: g },
    geo = lidGeometry(cfg),
    v = s.validation,
    w = s.objective;
  const { material, complexity } = geo;
  if (geo.errors.length)
    return {
      viable: false,
      rank: [2, geo.errors.length, 1e6],
      reason: geo.errors.join(', '),
      metrics: { score: 1e6, material, complexity },
    };
  const run = (wave) => {
    const { frames, ...row } = simulateLid(cfg, geo, wave);
    return { ...row, conditions: wave.c, motion: wave.m };
  };
  const sip = bank.drinks.map(run),
    nominal = sip[0],
    flow = nominal.flow,
    blocked = sip.find((x) => x.motion === 'blocked').flow;
  const rows = Array.from(bank.cases, run);
  const arr = (k) => rows.map((x) => x[k]),
    spills = arr('escaped').sort((a, b) => a - b);
  const mean = lidMean(spills),
    worst = spills.at(-1),
    median = (spills[(spills.length - 1) >> 1] + spills[spills.length >> 1]) / 2;
  const retained = lidMean(arr('surface')),
    vent = lidMean(arr('vent')),
    returned = lidMean(arr('returned'));
  const violation =
    (lidSumError(flow, v.minSipFlow, v.maxSipFlow) + Math.max(0, 0.75 * v.minSipFlow - blocked)) /
      s.cup.target +
    Math.max(0, retained - v.maxRetainedSurfaceMl) / Math.max(0.1, v.maxRetainedSurfaceMl);
  const viable = violation <= 1e-9;
  const score =
    w.meanSpill * mean +
    w.worstSpill * worst +
    w.sipFlowSquaredError * ((flow - s.cup.target) / s.cup.tolerance) ** 2 +
    w.retainedSurfaceMl * retained +
    w.ventSpill * vent +
    (w.material * material) / 10;
  const times = arr('drainTime').filter((x) => x !== null);
  const usable = sip
    .filter((x) => x.motion === 'sip' && x.flow >= v.minSipFlow && x.flow <= v.maxSipFlow)
    .map((x) => x.conditions.angle);
  const metrics = {
    mean,
    worst,
    median,
    p95: spills[Math.ceil(0.95 * spills.length) - 1],
    retained,
    vent,
    returned,
    flow,
    blocked,
    score,
    material,
    complexity,
    onset: nominal.first,
    variation: nominal.variation,
    peak: nominal.peak,
    postSip: nominal.tail,
    pressure: nominal.airPeak,
    drain: times.length ? lidMean(times) : null,
    censored: rows.length - times.length,
    usable: usable.length ? [Math.min(...usable), Math.max(...usable)] : null,
    extreme: rows.filter((x) => x.extreme).length,
    error: rows.reduce((peak, x) => Math.max(peak, x.error), Math.max(...sip.map((x) => x.error))),
  };
  return {
    viable,
    rank: [viable ? 0 : 1, w.geometryFeasibilityFirst ? violation : 0, score + violation],
    metrics,
    reason: viable
      ? 'Within limits'
      : lidSumError(flow, v.minSipFlow, v.maxSipFlow)
        ? 'Drinking rate'
        : blocked < 0.75 * v.minSipFlow
          ? 'Restricted air'
          : 'Surface retention',
    ...(detail ? { rows, sip } : {}),
  };
}
function lidOrder(a, b) {
  return compare({ result: a, id: 0 }, { result: b, id: 0 });
}
export function lidFront(items, target) {
  const objective = (x) => [x.mean, x.worst, Math.abs(x.flow - target), x.retained, x.material, x.complexity];
  return items.filter(
    (x) =>
      x.viable &&
      !items.some(
        (y) =>
          y.viable &&
          y !== x &&
          objective(y.metrics).every((a, i) => a <= objective(x.metrics)[i]) &&
          objective(y.metrics).some((a, i) => a < objective(x.metrics)[i]),
      ),
  );
}
export async function lidSearch(
  input,
  { algorithm = input.algorithm ?? 'adaptive', progress = () => {}, resume = null, batch = null } = {},
) {
  const s = lidSetup(input),
    [population, generations, trainN, testN] = lidBudget(s),
    codec = lidGenes(s);
  if (!codec.genes.length) throw Error('Unlock a dimension before running.');
  const bank = batch ? null : lidCases(s, trainN);
  const seeds = Object.keys(lidReferences).map((name) => codec.encode(lidReference(name)));
  const task = {
    id: 'lid-v2',
    version: 2,
    genes: codec.genes,
    seed: codec.seed,
    initialSeeds: algorithm === 'adaptive' ? seeds : [],
    repair: (values) => {
      const g = codec.decode(values);
      if (algorithm === 'adaptive' && g.guardEnabled) {
        const lower = g.depth + Math.abs(Math.tan((g.channelAngle * Math.PI) / 180)) * g.deckThickness + 1;
        g.guardInletWidth = Math.max(g.guardInletWidth, lower);
        if (g.baffles) g.over = Math.max(g.over, (g.baffles + 1) * (g.deckThickness + 0.5));
      }
      if (algorithm === 'adaptive' && !s.locks.includes('deckThickness')) {
        const gauge = lidGeometry(s, g).normalGauge;
        if (gauge < s.validation.minWallThickness)
          g.deckThickness = Math.min(2.4, (g.deckThickness * s.validation.minWallThickness) / gauge + 0.099);
      }
      return codec.encode(g);
    },
    evaluate: (genes) => lidEvaluate(s, codec.decode(genes), bank),
  };
  const engine = new Evolution(task, { seed: s.seed, population, generations, adaptive: 2 });
  const cached = engine.cache,
    history = [],
    archive = [];
  if (resume) {
    if (JSON.stringify(resume.setup) !== JSON.stringify(s) || resume.algorithm !== algorithm)
      throw Error('Checkpoint setup mismatch');
    engine.restore(resume.state);
    for (const row of resume.history) history.push(row);
    for (const [key, result] of resume.cache) cached.set(key, result);
  }
  for (let generation = history.length; generation < generations; generation++) {
    if (generation) {
      if (
        algorithm === 'random' ||
        (algorithm === 'adaptive' && generation - engine.lastImprovement > 8 && generation % 5 === 0)
      ) {
        engine.generation++;
        engine.population = Array.from({ length: population }, () =>
          engine.create(randomGenes(task, engine.random), 'restart'),
        );
        if (algorithm !== 'random') engine.population[0] = structuredClone(engine.archive);
      } else engine.breed();
    }
    // Match paid evaluations across strategies, replacing cached proposals with immigrants.
    const jobs = engine.evaluationJobs(),
      known = new Set(jobs.map((x) => JSON.stringify(x.genes)));
    for (let i = 0; jobs.length < population && i < population * 5; i++) {
      const item = engine.create(randomGenes(task, engine.random), 'immigrant'),
        key = JSON.stringify(item.genes);
      if (cached.has(key) || known.has(key)) continue;
      jobs.push({ genes: item.genes, indices: [engine.population.length] });
      known.add(key);
      engine.population.push(item);
    }
    const results = batch
      ? await batch(jobs.map((j) => codec.decode(j.genes)))
      : jobs.map((j) => task.evaluate(j.genes));
    jobs.forEach((job, j) => job.indices.forEach((i) => engine.acceptEvaluation(i, results[j])));
    engine.population.sort(compare);
    engine.population.length = population;
    const h = engine.finishGeneration();
    const valid = engine.population.filter((x) => x.result.viable);
    history.push({
      generation: generation + 1,
      evaluations: engine.evaluations,
      feasible: valid.length / population,
      diversity: h.diversity,
      best: engine.archive.result.viable ? engine.archive.result.metrics.score : null,
      average: valid.length ? lidMean(valid.map((x) => x.result.metrics.score)) : null,
    });
    await progress({ stage: 'screen', ...history.at(-1), generations }, () => ({
      setup: s,
      state: engine.snapshot(),
      algorithm,
      history: history.slice(),
      cache: [...cached],
    }));
  }
  // The cache preserves evaluation order across checkpoint saves. Rank once,
  // then recover each earlier shortlist by its cumulative evaluation count.
  let ordinal = 0;
  for (const [key, result] of cached) {
    ordinal++;
    if (result.rank[0] < 2) archive.push({ ...result, g: codec.decode(JSON.parse(key)), ordinal });
  }
  if (!archive.length) throw Error('No constructible design. Check locks and manufacturing constraints.');
  archive.sort(lidOrder);
  const shortlist = [],
    seen = new Set();
  function include(x) {
    const key = JSON.stringify(x.g);
    if (!seen.has(key)) {
      seen.add(key);
      shortlist.push(x);
    }
  }
  function promoteThrough(generation) {
    const limit = history[generation - 1].evaluations;
    const pool = archive.filter((x) => x.ordinal <= limit);
    const leading = pool.slice(0, Math.min(8, Math.ceil(population / 4)));
    leading.forEach(include);
    const keys = new Set(leading.map((x) => JSON.stringify(x.g)));
    const other = pool.filter((x) => !keys.has(JSON.stringify(x.g)));
    const draw = rng(s.seed ^ 0x174bc);
    for (let i = 0; i < 2 && other.length; i++)
      include(other.splice(Math.floor(draw() * other.length), 1)[0]);
  }
  // Final leaders first, so ties favour the current search. Doubling the
  // interval bounds the number of extra validation rounds logarithmically.
  promoteThrough(generations);
  for (let step = 1; step < generations; step *= 2) promoteThrough(step);
  const intermediate = lidCases(s, Math.min(24, Math.max(trainN, Math.ceil(testN / 4))), 1);
  const promoted = [];
  for (const x of shortlist) {
    await progress({ stage: 'rerank', index: promoted.length + 1, total: shortlist.length });
    promoted.push({ ...lidEvaluate(s, x.g, intermediate), g: x.g, train: x.metrics });
  }
  promoted.sort(lidOrder);
  const winner = promoted[0],
    g = winner.g;
  // Lock the selection before generating any holdout observations.
  const tests = lidCases(s, testN, 2);
  await progress({ stage: 'holdout', index: 1, total: 2 });
  const base = lidEvaluate(s, s.lid, tests, true);
  await progress({ stage: 'holdout', index: 2, total: 2 });
  const candidate = lidEvaluate(s, g, tests, true);
  return {
    algorithm,
    g,
    history,
    trainN,
    testN,
    evaluations: engine.evaluations,
    base,
    candidate,
    train: winner.train,
    validation: winner.metrics,
    reranked: JSON.stringify(g) !== JSON.stringify(shortlist[0].g),
    promoted,
    front: lidFront(promoted, s.cup.target),
    improved: candidate.viable && lidOrder(candidate, base) < 0,
  };
}

// Paired one-variable perturbations of the current design. These are local
// derivatives in practice, not claims about population-wide importance.
export async function lidSensitivity(s, notify = () => {}) {
  const bank = lidCases(s, 5, 3, 2),
    codec = lidGenes({ ...s, locks: [] }),
    rows = [];
  for (const d of codec.genes) {
    const k = d.key,
      values = codec.seed;
    const step = d.integer ? 1 : 0.05 * (d.max - d.min);
    const a = codec.decode({ ...values, [k]: Math.max(d.min, values[k] - step) });
    const b = codec.decode({ ...values, [k]: Math.min(d.max, values[k] + step) });
    if (a[k] === b[k]) continue;
    const left = lidEvaluate(s, a, bank),
      right = lidEvaluate(s, b, bank);
    rows.push({
      key: k,
      lo: a[k],
      hi: b[k],
      spill: right.metrics.mean - left.metrics.mean,
      flow: right.metrics.flow - left.metrics.flow,
      retained: right.metrics.retained - left.metrics.retained,
      valid: left.rank[0] !== 2 && right.rank[0] !== 2,
    });
    await notify(k);
  }
  return rows;
}

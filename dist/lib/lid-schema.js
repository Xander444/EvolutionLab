import { compileExpression } from './expressions.js';
import { fluidCup, fluidBounds } from './fluid.js';
import { clamp } from './core.js';

// Ranges are editable search defaults. The outer limits protect the numerical domain.
export const lidRanges = {
  width: [6, 15, 0.5],
  depth: [2, 6, 0.5],
  vent: [1, 4, 0.1],
  gap: [1.5, 6, 0.5],
  over: [2, 10, 0.5],
  lipHeight: [0, 8, 0.5],
  lipWidth: [1, 5, 0.5],
  slotElevation: [-5, 10, 0.5],
  ventElevation: [-2, 8, 0.5],
  deckDome: [-4, 8, 0.5],
  drainSlope: [0, 15, 1],
  drainWidth: [0, 5, 0.5],
  guardEnabled: [false, true],
  slotOffset: [7, 18, 0.5],
  ventRadialFraction: [0.3, 0.8, 0.05],
  deckThickness: [0.8, 2.4, 0.2],
  guardInletWidth: [5, 12, 0.5],
  shape: ['rounded', 'rectangle', 'ellipse', 'circle'],
  baffles: [0, 3, 1],
  deckTilt: [-6, 6, 0.5],
  channelAngle: [-30, 30, 5],
  lipInset: [0, 3, 0.5],
  skirt: [false, true],
  ventCount: [1, 3, 1],
  slotCount: [1, 2, 1],
};
export const lidInitial = {
  width: 9,
  depth: 4,
  vent: 2,
  gap: 4,
  over: 7.5,
  lipHeight: 3,
  lipWidth: 2,
  slotElevation: 0,
  ventElevation: 0,
  deckDome: 0,
  drainSlope: 3,
  drainWidth: 0,
  guardEnabled: true,
  slotOffset: 11,
  ventRadialFraction: 0.6,
  deckThickness: 1.6,
  guardInletWidth: 9,
  shape: 'rounded',
  baffles: 0,
  deckTilt: 0,
  channelAngle: 0,
  lipInset: 0,
  skirt: false,
  ventCount: 1,
  slotCount: 1,
};
export const lidDrives = {
  walk: 'Walking',
  fast: 'Brisk walk',
  run: 'Running',
  sine: 'Sine',
  brake: 'Sudden stop',
  start: 'Sudden start',
  side: 'Sideways',
  turn: 'Turn',
  shake: 'Random shake',
  stairs: 'Stairs',
  vehicle: 'Vehicle braking',
  sip: 'Drink',
  return: 'Drink and return',
  blocked: 'Half vent · drink',
  still: 'Stationary',
  full: 'Near full',
  empty: 'Nearly empty',
  tip: 'Accidental tip',
  recorded: 'Motion samples',
};
export const lidBudgets = {
  quick: [12, 6, 4, 12],
  standard: [20, 15, 8, 32],
  extensive: [32, 36, 12, 80],
  research: [48, 60, 20, 160],
};
export const lidMethods = {
  concept: [0.1, 0.1],
  fdm: [1.2, 1],
  resin: [0.8, 0.6],
  injection: [1, 1],
  thermoform: [0.8, 1.5],
};
const lidLiquid = {
  density: 997,
  dynamicViscosity: 0.00089,
  surfaceTension: 0.072,
  gravity: 9.81,
  temperatureC: 25,
  contactAngle: 90,
};
const lidVal = {
  freeboard: [5, 10, 20, 35],
  motions: ['walk', 'sine', 'brake', 'sip', 'still'],
  frequency: [1.5, 2.1, 2.8, 3.5],
  acceleration: [1, 3, 5, 7],
  sipAngles: [25, 40, 55, 65],
  azimuthDegrees: [0, 45, 90, 135, 180],
  seeds: [42, 103, 907],
  minSipFlow: 10,
  maxSipFlow: 14,
  maxRetainedSurfaceMl: 0.5,
  minWallThickness: 0.8,
};
const lidWeights = {
  meanSpill: 0.6,
  worstSpill: 0.4,
  sipFlowSquaredError: 0.25,
  retainedSurfaceMl: 1,
  ventSpill: 1,
  material: 0,
  geometryFeasibilityFirst: true,
};
export function lidActive(k, g) {
  if (!g.guardEnabled && ['gap', 'over', 'baffles', 'guardInletWidth'].includes(k)) return false;
  if (!g.lipHeight && ['lipInset', 'lipWidth'].includes(k)) return false;
  return k !== 'width' || g.shape !== 'circle';
}
function lidCheck(ok, key) {
  if (!ok) throw Error('Invalid ' + key);
}
function lidNumber(n, min, max, key, int = false) {
  lidCheck(
    Number.isFinite(n) && n >= min && n <= max && (!int || Number.isInteger(n)),
    key + ' (' + min + ' to ' + max + ')',
  );
}
export function lidRecord(rows) {
  if (typeof rows === 'string') {
    if (rows.trim().startsWith('[')) return lidRecord(JSON.parse(rows));
    const lines = rows.trim().split(/\r?\n/);
    if (/^[a-z]/i.test(lines[0])) lines.shift();
    rows = lines.map((l) => l.split(',').map((v) => (v.trim() ? Number(v) : NaN)));
  }
  lidCheck(Array.isArray(rows) && rows.length > 1 && rows.length <= 20000, 'motion samples');
  return rows.map((row, i) => {
    lidCheck(
      Array.isArray(row) &&
        [2, 4, 7, 10, 13].includes(row.length) &&
        row.length === rows[0].length &&
        row.every(Number.isFinite) &&
        (i ? row[0] > rows[i - 1][0] : row[0] === 0) &&
        row[0] <= 30 &&
        row.slice(1).every((x, j) => Math.abs(x) <= [20, 20, 8, 70, 70, 360, 10, 10, 10, 80, 80, 80][j]),
      'motion sample ' + (i + 1),
    );
    return [...row];
  });
}
export function lidSetup(input = { format: 'fluid-lab-2' }) {
  lidCheck(input?.format === 'fluid-lab-2', 'experiment format');
  const defaults = {
    format: 'fluid-lab-2',
    name: 'Advanced Coffee Lid Optimization',
    budget: 'extensive',
    algorithm: 'adaptive',
    seed: 42,
    motion: 'walk',
    guard: true,
    locks: [],
    manufacturing: 'concept',
    record: null,
    workers: 2,
    custom: [16, 12, 6, 24],
    azimuth: 0,
    suctionPa: 0,
    blockage: 0,
    solidDensity: 1.24,
    constraints: [],
    sectionSolids: [],
    sensor: [-15, -10, 15, 10],
  };
  const s = { ...defaults, ...structuredClone(input) },
    warnings = [];
  const section = (key, base) => {
    const entries = s[key] === undefined ? {} : s[key];
    lidCheck(entries && typeof entries === 'object' && !Array.isArray(entries), key);
    for (const k of Object.keys(entries)) if (!Object.hasOwn(base, k)) warnings.push(key + '.' + k);
    s[key] = { ...base, ...entries };
    return s[key];
  };
  const c = section('cup', fluidCup),
    g = section('lid', { ...lidInitial, guardEnabled: s.guard }),
    f = section('fluid', lidLiquid),
    v = section('validation', {
      ...lidVal,
      minSipFlow: Math.max(0, c.target - c.tolerance),
      maxSipFlow: c.target + c.tolerance,
    }),
    w = section('objective', lidWeights);
  for (const k of Object.keys(s))
    if (
      !Object.hasOwn(defaults, k) &&
      !['cup', 'fluid', 'validation', 'lid', 'objective', 'searchSpace', 'warnings'].includes(k)
    )
      warnings.push(k);
  lidCheck(
    typeof s.name === 'string' &&
      s.name.length <= 200 &&
      typeof s.guard === 'boolean' &&
      (input.guard === undefined || s.guard === g.guardEnabled),
    'name or conflicting guard settings',
  );
  s.guard = g.guardEnabled;
  lidNumber(s.solidDensity, 0.01, 25, 'solid density');
  lidCheck(Array.isArray(s.constraints) && s.constraints.length <= 24, 'constraints');
  for (const rule of s.constraints) {
    lidCheck(typeof rule === 'string' && rule.length < 400, 'constraint');
    lidCheck(
      Number.isFinite(compileExpression(rule)({ ...c, ...g, material: 1, normalGauge: 1, mass: 1 })),
      'constraint ' + rule,
    );
  }
  lidCheck(
    Array.isArray(s.sensor) &&
      s.sensor.length === 4 &&
      s.sensor.every(Number.isFinite) &&
      s.sensor[0] < s.sensor[2] &&
      s.sensor[1] < s.sensor[3],
    'section sensor',
  );
  lidCheck(Array.isArray(s.sectionSolids) && s.sectionSolids.length <= 8, 'section solids');
  for (const item of s.sectionSolids) {
    lidCheck(
      typeof item.name === 'string' &&
        Number.isFinite(item.cut) &&
        Math.abs(item.cut) <= 35 &&
        Array.isArray(item.edges) &&
        item.edges.length > 0 &&
        item.edges.length <= 1500 &&
        item.edges.every(
          (edge) =>
            Array.isArray(edge) &&
            edge.length === 4 &&
            edge.every((x) => Number.isFinite(x) && Math.abs(x) <= 250) &&
            Math.hypot(edge[0] - edge[2], edge[1] - edge[3]) > 1e-8,
        ),
      'section boundaries',
    );
  }
  lidCheck(
    Object.hasOwn(lidMethods, s.manufacturing) && Object.hasOwn(lidDrives, s.motion),
    'process or motion',
  );
  if (s.record !== null) s.record = lidRecord(s.record);
  lidCheck(['adaptive', 'previous', 'random'].includes(s.algorithm), 'algorithm');
  lidCheck(s.budget === 'custom' || Object.hasOwn(lidBudgets, s.budget), 'budget');
  lidCheck(Array.isArray(s.custom) && s.custom.length === 4, 'custom budget');
  s.custom.forEach((x, i) => lidNumber(x, [6, 1, 2, 4][i], Number.MAX_SAFE_INTEGER, 'custom budget', true));
  lidNumber(s.workers, 1, 6, 'workers', true);
  lidNumber(s.seed, 0, 4294967295, 'seed', true);
  lidNumber(s.azimuth, -360, 360, 'azimuth');
  lidNumber(s.suctionPa, 0, 500, 'suction');
  lidNumber(s.blockage, 0, 1, 'blockage');
  for (const k of Object.keys(fluidCup)) lidNumber(c[k], fluidBounds[k][0], fluidBounds[k][1], k);
  for (const [k, [a, b]] of Object.entries({
    density: [500, 2000],
    dynamicViscosity: [0.0001, 0.1],
    surfaceTension: [0, 0.2],
    temperatureC: [0, 100],
    gravity: [1, 20],
    contactAngle: [0, 180],
  }))
    lidNumber(f[k], a, b, k);
  for (const [k, list] of Object.entries(lidVal)) {
    if (Array.isArray(list)) {
      lidCheck(Array.isArray(v[k]) && v[k].length && v[k].length <= 256, k);
      for (const x of v[k])
        if (k === 'motions') lidCheck(Object.hasOwn(lidDrives, x), k);
        else {
          const [lo, hi] = {
            freeboard: [1, c.height - 1],
            frequency: [0.25, 6],
            acceleration: [0, 12],
            sipAngles: [0, 70],
            azimuthDegrees: [-360, 360],
            seeds: [0, 4294967295],
          }[k];
          lidNumber(x, lo, hi, k, k === 'seeds');
        }
    } else lidNumber(v[k], 0, 100, k);
  }
  lidCheck(
    v.minSipFlow > 0 && v.minSipFlow <= v.maxSipFlow && v.sipAngles.some((x) => x > 0),
    'flow interval or drinking angles',
  );
  lidCheck(s.record || ![s.motion, ...v.motions].includes('recorded'), 'missing recorded motion');
  for (const k of Object.keys(lidWeights))
    if (k === 'geometryFeasibilityFirst') lidCheck(typeof w[k] === 'boolean', k);
    else lidNumber(w[k], 0, 1000, k);
  lidCheck(Array.isArray(s.locks) && s.locks.every((k) => Object.hasOwn(lidRanges, k)), 'locks');
  const baseRanges = Object.fromEntries(Object.entries(lidRanges).slice(0, 17));
  s.searchSpace = section('searchSpace', baseRanges);
  for (const key of Object.keys(s.searchSpace)) {
    if (!Object.hasOwn(baseRanges, key) && Object.hasOwn(lidRanges, key))
      warnings.splice(warnings.indexOf('searchSpace.' + key), 1);
  }
  for (const [k, range] of Object.entries(lidRanges)) {
    const r = Object.hasOwn(s.searchSpace, k) ? s.searchSpace[k] : range;
    lidCheck(Array.isArray(r) && r.length > 0, k + ' bounds');
    if (typeof range[0] !== 'number') {
      lidCheck(r.every((x) => range.includes(x)) && r.includes(g[k]) && new Set(r).size === r.length, k);
    } else {
      const integer = ['baffles', 'ventCount', 'slotCount'].includes(k);
      lidCheck(r.length === 3, k + ' bounds');
      lidNumber(r[0], range[0], range[1], k, integer);
      lidNumber(r[1], r[0], range[1], k, integer);
      lidNumber(r[2], 0, range[1] - range[0], k + ' step', integer);
      lidCheck(integer ? r[2] > 0 : r[2] === 0 || r[2] >= 0.0001, k + ' increment');
      lidNumber(g[k], r[0], r[1], k, integer);
      if (r[2] && Object.hasOwn(s.searchSpace, k))
        for (const x of [g[k], r[1]]) {
          const j = (x - r[0]) / r[2];
          lidCheck(Math.abs(j - Math.round(j)) < 1e-6, k + ' off search grid');
        }
    }
  }
  s.warnings = warnings.map((k) => 'Preserved but inactive: ' + k);
  return s;
}
export function lidGenes(s) {
  const genes = [];
  for (const [key, r] of Object.entries(s.searchSpace)) {
    if (
      !Object.hasOwn(lidRanges, key) ||
      s.locks.includes(key) ||
      r.length === 1 ||
      (!lidActive(key, s.lid) &&
        ['over', 'gap', 'guardInletWidth', 'baffles'].includes(key) &&
        (s.locks.includes('guardEnabled') || !s.searchSpace.guardEnabled.includes(true)))
    )
      continue;
    const categorical = typeof r[0] !== 'number',
      step = categorical ? 1 : r[2];
    if (!categorical && r[0] === r[1]) continue;
    genes.push({
      key,
      categorical,
      integer: !!step,
      min: step ? 0 : r[0],
      max: categorical ? r.length - 1 : step ? Math.round((r[1] - r[0]) / step) : r[1],
    });
  }
  const encode = (lid) =>
    Object.fromEntries(
      genes.map(({ key, categorical, min, max }) => {
        const r = s.searchSpace[key],
          x = lid[key];
        return [
          key,
          categorical ? Math.max(0, r.indexOf(x)) : clamp(r[2] ? Math.round((x - r[0]) / r[2]) : x, min, max),
        ];
      }),
    );
  const decode = (values) => {
    const g = { ...s.lid };
    for (const { key, categorical } of genes) {
      const r = s.searchSpace[key],
        v = values[key];
      g[key] = categorical ? r[v] : r[2] ? +(r[0] + r[2] * v).toFixed(9) : v;
    }
    for (const { key } of genes) if (!lidActive(key, g)) g[key] = s.lid[key];
    return g;
  };
  return { genes, seed: encode(s.lid), encode, decode };
}

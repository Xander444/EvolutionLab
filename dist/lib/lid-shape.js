import { compileExpression } from './expressions.js';
import { lidMethods } from './lid-schema.js';
import { clamp } from './core.js';

export const lidRad = Math.PI / 180;
export function lidGeometry(s, g = s.lid) {
  const r = s.cup.diameter / 2,
    t = g.deckThickness,
    lipR = r + 3 - g.lipInset - g.lipWidth;
  const slope = Math.tan(g.drainSlope * lidRad),
    tilt = Math.tan(g.deckTilt * lidRad),
    angle = Math.tan(g.channelAngle * lidRad);
  const width = g.shape === 'circle' ? g.depth : g.width,
    d = g.depth,
    span = width + (g.slotCount - 1) * (width + 2),
    gx = r - g.slotOffset;
  const ports = [];
  const area = {
    rounded: (width - d) * d + (Math.PI * d * d) / 4,
    circle: (Math.PI * d * d) / 4,
    ellipse: (Math.PI * width * d) / 4,
    rectangle: width * d,
  }[g.shape];
  const guard = { length: span + 2 * g.over, width: g.guardInletWidth + 2 * t, x: gx - (angle * t) / 2 };
  for (let i = 0; i < g.slotCount; i++)
    ports.push({
      kind: 'slot',
      x: gx,
      y: (i - (g.slotCount - 1) / 2) * (width + 2),
      w: width,
      d,
      area,
      angle,
      elevation: g.slotElevation,
    });
  for (let i = 0; i < g.ventCount; i++)
    ports.push({
      kind: 'vent',
      x: -r * g.ventRadialFraction,
      y: (i - (g.ventCount - 1) / 2) * (g.vent + 3),
      w: g.vent,
      d: g.vent,
      area: (Math.PI * g.vent ** 2) / 4,
      angle: 0,
      elevation: g.ventElevation,
    });
  if (g.drainWidth)
    ports.push({
      kind: 'drain',
      x: 0,
      y: 0,
      w: g.drainWidth,
      d: g.drainWidth,
      area: (Math.PI * g.drainWidth ** 2) / 4,
      angle: 0,
      elevation: 0,
    });
  // z = 0 at the nominal inner rim. Deform both faces to preserve vertical gauge.
  function bottom(x, y) {
    const a = Math.sqrt(x * x + y * y);
    const fade = clamp((r - a) / 5, 0, 1);
    let z = g.deckDome * Math.max(0, 1 - (a * a) / (r * r)) + tilt * y * fade - slope * Math.max(0, 12 - a);
    if (g.drainWidth)
      z -=
        0.6 * Math.max(0, 1 - Math.abs(y) / (g.drainWidth / 2 + 0.5)) * clamp((22 - Math.abs(x)) / 5, 0, 1);
    for (const p of ports)
      if (p.elevation) {
        const h = clamp(1 - Math.max(0, Math.abs(x - p.x) - p.d / 2, Math.abs(y - p.y) - p.w / 2) / 6, 0, 1);
        z += p.elevation * h * h * (3 - 2 * h);
      }
    return z * clamp(((g.lipHeight ? Math.min(lipR, r + 1) : r + 1) - a) / 3, 0, 1);
  }
  const top = (x, y) => bottom(x, y) + t;
  for (const p of ports) {
    p.z = top(p.x, p.y);
    p.inletZ = bottom(p.x - p.angle * t, p.y);
    p.sx = (top(p.x + 0.05, p.y) - top(p.x - 0.05, p.y)) * 10;
    p.sy = (top(p.x, p.y + 0.05) - top(p.x, p.y - 0.05)) * 10;
    p.length = Math.hypot(p.z - p.inletZ, t * p.angle);
  }
  const h = g.guardEnabled ? guard : null;
  const [gauge, feature] = lidMethods[s.manufacturing],
    min = Math.max(gauge, s.validation.minWallThickness);
  // A fixed vertical extrusion becomes thinner normal to a steep wall.
  // Probe transition centres and the rim, where the height field changes fastest.
  let maxSlope = 0;
  function probe(x, y) {
    const dx = (bottom(x + 0.1, y) - bottom(x - 0.1, y)) * 5;
    const dy = (bottom(x, y + 0.1) - bottom(x, y - 0.1)) * 5;
    maxSlope = Math.max(maxSlope, Math.hypot(dx, dy));
  }
  for (const p of ports)
    for (const sign of [-1, 1]) {
      probe(p.x + sign * (p.d / 2 + 3), p.y);
      probe(p.x, p.y + sign * (p.w / 2 + 3));
    }
  for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI) / 8;
    for (const radius of [9, r - 4, (g.lipHeight ? Math.min(r + 1, lipR) : r + 1) - 1.5])
      probe(radius * Math.cos(a), radius * Math.sin(a));
  }
  if (g.drainWidth) probe(4, g.drainWidth / 4);
  const normalGauge = t / Math.hypot(1, maxSlope);
  const errors = [];
  if (normalGauge < min - 1e-6) errors.push('Thin sloping wall');
  if (t < min || (g.lipHeight && g.lipWidth < min)) errors.push('Below minimum gauge');
  if ((g.lipHeight && g.lipWidth < feature) || ports.some((p) => Math.min(p.w, p.d) < feature))
    errors.push('Undersized feature');
  if (ports.some((p) => Math.hypot(p.x, p.y) + Math.hypot(p.w, p.d) / 2 > r + 4))
    errors.push('Opening outside deck');
  if (
    ports.some(
      (p) =>
        Math.hypot(Math.abs(p.x) + p.d / 2 + Math.abs(p.angle) * t, Math.abs(p.y) + p.w / 2) >
        Math.min(r, g.lipHeight ? lipR : r) - min,
    )
  )
    errors.push('Port intersects rim');
  if (h) {
    if (
      Math.hypot(h.x + h.width / 2, h.length / 2) > r - 0.5 ||
      g.guardInletWidth < d + Math.abs(angle) * t + 1
    )
      errors.push('Guard clearance');
    if ((g.baffles && g.over / (g.baffles + 1) < t + feature / 2) || g.gap * (g.baffles ? 0.45 : 1) < feature)
      errors.push('Baffle spacing');
    if (['injection', 'thermoform'].includes(s.manufacturing)) errors.push('Trapped tool under guard');
    if (s.manufacturing === 'fdm' && g.guardInletWidth > 10) errors.push('Unsupported bridge');
  }
  if (
    s.manufacturing === 'thermoform' &&
    (g.skirt || g.lipHeight > g.lipWidth || Math.abs(g.slotElevation) > 4)
  )
    errors.push('Deep draw or skirt');
  if (s.manufacturing === 'injection' && (g.skirt || g.lipHeight > 0 || g.channelAngle))
    errors.push('Draft or side action required');
  const material =
    (Math.PI * (r + 4) ** 2 - ports.reduce((a, p) => a + p.area, 0)) * t +
    Math.PI * ((lipR + g.lipWidth) ** 2 - lipR ** 2) * g.lipHeight +
    (h ? t * h.length * (h.width + 2 * g.gap) + 2 * g.baffles * t * g.guardInletWidth * g.gap * 0.55 : 0) +
    (g.skirt ? Math.PI * ((r + 4) ** 2 - (r + 4 - t) ** 2) * 5 : 0);
  const mass = (material / 1000) * s.solidDensity;
  for (const rule of s.constraints) {
    const residual = compileExpression(rule)({
      ...s.cup,
      ...g,
      material: material / 1000,
      normalGauge,
      mass,
    });
    if (!Number.isFinite(residual) || residual > 1e-8) errors.push('Constraint failed: ' + rule);
  }
  return {
    r,
    t,
    lipR,
    h,
    ports,
    mass,
    normalGauge,
    top,
    bottom,
    errors,
    material: material / 1000,
    complexity: ports.length + Number(!!h) * (3 + 2 * g.baffles) + Number(!!g.lipHeight) + Number(g.skirt),
  };
}

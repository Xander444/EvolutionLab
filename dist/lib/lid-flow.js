import { lidFilm } from './lid-film.js';
import { lidRise, lidWeightsAt } from './lid-motion.js';
import { clamp } from './core.js';
export const lidPressure = (rho, g, depthMM) => rho * g * depthMM * 0.001;
export const lidOrifice = (cd, area, dp, rho) =>
  Math.sign(dp) * cd * area * Math.sqrt((2 * Math.abs(dp)) / rho);

function lidPath(p, c, f, g, geo, blockage) {
  const a = p.area * (p.kind === 'vent' ? 1 - blockage : 1);
  const slot = p.kind === 'slot',
    guard = slot && g.guardEnabled;
  const diameter = slot ? (2 * p.w * p.d) / (p.w + p.d) : p.d;
  const inlet = (g.guardInletWidth * g.gap * 2) / g.slotCount;
  const l = guard ? g.over + p.w / 4 : 0;
  const pathD = (2 * g.guardInletWidth * g.gap) / (g.guardInletWidth + g.gap);
  // Loss and inertance expressed for Q in mL/s, A in mm² (Q/A in m/s).
  const K = guard ? 1 / (c.inletCd * inlet) ** 2 + (1 + 2 * g.baffles * (1 / 0.45 - 1) ** 2) / inlet ** 2 : 0;
  const loss = K + (1 + p.angle * p.angle) / (c.cd * (a || 1)) ** 2;
  const linear =
    ((32 * f.dynamicViscosity) / f.density) *
    1000 *
    (p.length / ((a || 1) * diameter ** 2) + l / (inlet * pathD ** 2));
  const inertia = 0.001 * (p.length / (a || 1) + l / inlet);
  const capillary = (-4 * f.surfaceTension * Math.cos((f.contactAngle * Math.PI) / 180)) / (diameter * 0.001);
  return {
    ...p,
    a,
    loss,
    linear,
    inertia,
    capillary,
    q: 0,
    fill: 0,
    capacity: a * p.length * 0.001,
    point: lidWeightsAt(p.x, p.y, geo.r),
  };
}
function lidRate(p, head, dt) {
  if (!p.a || !head) return 0;
  const linear = p.linear + p.inertia / dt;
  const rhs = Math.abs(head) + (Math.max(0, Math.sign(head) * p.q) * p.inertia) / dt;
  return (Math.sign(head) * 2 * rhs) / (linear + Math.sqrt(linear * linear + 2 * p.loss * rhs));
}
function lidDatum(geo, wave) {
  const n = [0, 48, 64, 128][wave.level],
    points = [],
    ceil = new Float64Array(n),
    offset = ceil.slice();
  // Equal-area rings, with exact mirror pairs in both axes.
  const sectors = wave.level === 1 ? 12 : 16;
  for (let i = 0; i < n; i++) {
    const ring = Math.floor(i / sectors),
      angle = (2 * Math.PI * ((i % sectors) + (ring % 2) / 2)) / sectors,
      r = geo.r * Math.sqrt(((ring + 0.5) * sectors) / n),
      x = r * Math.cos(angle),
      y = r * Math.sin(angle);
    ceil[i] = geo.bottom(x, y);
    points.push(lidWeightsAt(x, y, geo.r));
  }
  const h = wave.c.height;
  const maxLevel = ceil.reduce((a, b) => a + b, 0) / n;
  // Clip the column at both ends, then solve for the common pressure datum.
  return (frame, mean) => {
    let z = mean;
    mean = Math.min(maxLevel - 1e-5, mean);
    for (let i = 0; i < n; i++) offset[i] = lidRise(frame, points[i]);
    let lo = -5000,
      hi = 5000;
    for (let k = 0; k < 18; k++) {
      let amount = 0,
        wet = 0;
      for (let i = 0; i < n; i++) {
        const d = z + offset[i];
        if (d >= ceil[i]) amount += ceil[i];
        else if (d > -h) {
          amount += d;
          wet++;
        } else amount -= h;
      }
      const diff = mean * n - amount;
      if (Math.abs(diff) < 0.00001 * n) return z;
      if (diff > 0) lo = z;
      else hi = z;
      const next = z + diff / wet;
      z = next > lo && next < hi ? next : (lo + hi) / 2;
    }
    return z;
  };
}
export function simulateLid(s, geo, wave, trace = false) {
  const { c, level, sip, n, dt, m, r } = wave,
    g = s.lid,
    f = s.fluid,
    A = (Math.PI * r * r) / 1000;
  const film = lidFilm(geo, g, f, level),
    datum = lidDatum(geo, wave),
    initial = A * (c.height - c.freeboard);
  const paths = geo.ports.map((port) => {
    const p = lidPath(port, c, f, g, geo, m === 'blocked' ? Math.max(0.5, s.blockage) : s.blockage);
    p.cells = film.footprint(p);
    return p;
  });
  let cup = initial,
    escaped = 0,
    consumed = 0,
    returned = 0,
    vent = 0,
    drainReturn = 0,
    drainOut = 0,
    peak = 0,
    first = null,
    extreme = false,
    peakFilm = 0,
    error = 0,
    airPeak = 0;
  let lastSource = 0,
    sum = 0,
    sq = 0,
    count = 0,
    peakTime = 0,
    lastWet = 0,
    tail = 0;
  const frames = [],
    rhoAir = (1.225 * 288.15) / (273.15 + f.temperatureC);
  let surface = 0;
  for (let i = 0; i <= n; i++) {
    const frame = wave.frames[i],
      mean = cup / A - c.height,
      z = datum(frame, mean),
      gz = frame.gz;
    let airArea = 0,
      drive = 0,
      out = 0,
      flow = 0;
    if (
      Math.hypot(frame.bx - frame.tx, frame.by - frame.ty) > 0.5 ||
      Math.hypot(frame.bx, frame.by) * r > cup / A ||
      Math.abs(z) > c.height + 200
    )
      extreme = true;
    for (const p of paths) {
      let back = 0,
        covered = 0;
      for (const { i, weight, sill } of p.cells)
        if (film.ml[i] > sill + 1e-10) {
          back += weight * Math.max(0, film.height(i) - p.z);
          covered += weight;
        }
      const local = z + lidRise(frame, p.point);
      const range = Math.max(0.01, (Math.abs(frame.bx - p.sx) * p.d + Math.abs(frame.by - p.sy) * p.w) / 2);
      // Integrate the positive part of a linear pressure head across a port.
      const head = local - p.z;
      const positive = head >= range ? head : head <= -range ? 0 : (head + range) ** 2 / (4 * range);
      const mouth = sip && p.kind === 'slot' && i >= 0.08 * n && i <= 0.78 * n;

      const wet = clamp(0.5 + (local - p.inletZ) / (2 * range), 0, 1);
      p.mouth = mouth;
      p.head = (positive - back) * gz * 0.001 + (mouth && wet > 0 ? s.suctionPa / f.density : 0);
      if (p.head > 0) p.head = Math.max(0, p.head - p.capillary / f.density);
      if (p.head <= 0 && head < 0 && (p.fill > 0 || back > 0))
        p.head = -gz * 0.001 * Math.min(-head + back, back + p.length);
      if (!wet && !back && p.head > 0) p.head = 0;
      if (!mouth && p.fill < 0.5 * p.capacity) airArea += c.cd * p.a * (1 - wet) * Math.max(0, 1 - covered);
      if (p.a) drive = Math.max(drive, p.head);
    }
    // Quasi-steady common air pressure. Bisection balances displaced volume
    // against the air supplied by dry portions of the other openings.
    let low = 0,
      high = drive;
    if (drive && airArea) {
      for (let k = 0; k < 10; k++) {
        const dp = (low + high) / 2;
        let q = 0;
        for (const p of paths) if (p.head > dp) q += lidRate(p, p.head - dp, dt);
        if (q > airArea * Math.sqrt((2 * dp * f.density) / rhoAir)) low = dp;
        else high = dp;
      }
    }
    const drop = high;
    airPeak = Math.max(airPeak, drop * f.density);
    if (i)
      for (const p of paths) {
        p.q = lidRate(p, p.head > 0 ? Math.max(0, p.head - drop) : p.head, dt);
        if (p.q > 0) {
          const volume = Math.min(cup, dt * p.q);
          cup -= volume;
          const fill = Math.min(volume, p.capacity - p.fill);
          p.fill += fill;
          const delivered = volume - fill;
          out += delivered / dt;
          if (p.kind === 'vent') vent += delivered;
          if (p.kind === 'drain') drainOut += delivered;
          if (p.mouth) {
            consumed += delivered;
            flow += delivered / dt;
          } else {
            for (const { i, weight } of p.cells) film.ml[i] += weight * delivered;
            surface += delivered;
          }
        } else if (p.q < 0) {
          const request = -dt * p.q;
          let filmBack = 0;
          for (const { i, weight, sill } of p.cells) {
            const draw = Math.min(request * weight, Math.max(0, film.ml[i] - sill));
            film.ml[i] -= draw;
            filmBack += draw;
          }
          const v = filmBack + Math.min(request - filmBack, p.fill);
          surface -= filmBack;
          p.fill = Math.max(0, p.fill - (v - filmBack));
          cup += v;
          returned += filmBack;
          if (p.kind === 'drain') drainReturn += filmBack;
        }
      }
    if (i && surface > 1e-10) {
      const sub = level === 1 ? 1 : 2;
      for (let part = 0; part < sub; part++) {
        const lost = film.step(frame, dt / sub);
        escaped += lost;
        surface -= lost;
        if (i > 0.78 * n) tail += lost;
      }
    }
    peakFilm = Math.max(peakFilm, surface);
    if (out > 0.001) lastSource = frame.t;
    if (surface > 0.05) lastWet = frame.t;
    if (flow > 0 && first === null) first = frame.t;
    if (i >= 0.25 * n && i <= 0.68 * n) {
      sum += flow;
      sq += flow ** 2;
      count++;
    }
    if ((sip ? flow : out) > peak) {
      peak = sip ? flow : out;
      peakTime = frame.t;
    }
    if (trace || i === n) {
      const channel = paths.reduce((sum, p) => sum + p.fill, 0),
        retained = film.total();
      const residual = initial - cup - channel - retained - escaped - consumed;
      error = Math.max(error, Math.abs(residual));
      if (trace)
        frames.push({
          t: frame.t,
          cup,
          channel,
          surface: retained,
          returned,
          escaped,
          consumed,
          flow,
          out,
          vent,
          residual,
          z,
          airPa: drop * f.density,
          tx: frame.tx,
          ty: frame.ty,
          mx: frame.mx,
          my: frame.my,
          wz: frame.wz,
          angle: frame.angle,
          ax: frame.ax,
          ay: frame.ay,
          bx: frame.bx,
          by: frame.by,
          film: Array.from(film.ml),
        });
    }
  }
  const avg = sum / (count || 1);
  return {
    initial,
    cup,
    channel: paths.reduce((sum, p) => sum + p.fill, 0),
    surface: film.total(),
    escaped,
    consumed,
    returned,
    vent,
    drainOut,
    drainReturn,
    peakFilm,
    peak,
    peakTime,
    first,
    tail,
    flow: avg,
    variation: Math.sqrt(Math.max(0, sq / (count || 1) - avg * avg)),
    airPeak,
    extreme,
    error,
    drainTime: surface > 0.05 ? null : Math.max(0, lastWet - lastSource),
    frames,
  };
}

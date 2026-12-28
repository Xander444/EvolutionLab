// Finite volumes on annular sectors. Gravity drives edge velocities. Viscous
// shear and positive donor limits keep a wet/dry front from exporting more than it owns.
export function lidFilm(geo, g, f, level) {
  const rings = [0, 4, 8, 10][level],
    sectors = [0, 12, 24, 32][level],
    N = 1 + (rings - 1) * sectors;
  const R = g.lipHeight ? geo.lipR : geo.r + 4,
    dr = R / (rings - 0.5),
    da = (2 * Math.PI) / sectors;
  const x = new Float64Array(N),
    y = x.slice(),
    area = x.slice(),
    floor = x.slice(),
    ml = x.slice(),
    depth = x.slice(),
    delta = x.slice(),
    demand = x.slice();
  const edges = [],
    velocity = new Float64Array(2 * N),
    flux = velocity.slice(),
    crest = x.slice(),
    weir = x.slice();
  // One centre disk removes the arbitrary sector used for an axial drain.
  // Sample equal areas of each cell to tabulate volume vs. free-surface height.
  const storage = [],
    samples = level === 1 ? 2 : 4;
  for (let i = 0; i < N; i++) {
    const ring = i ? 1 + Math.floor((i - 1) / sectors) : 0,
      a = i ? ((i - 1) % sectors) * da : 0,
      r = dr * ring,
      inner = Math.max(0, r - dr / 2),
      outer = r + dr / 2,
      span = i ? da : 2 * Math.PI;
    x[i] = r * Math.cos(a);
    y[i] = r * Math.sin(a);
    area[i] = (span * (outer ** 2 - inner ** 2)) / 2000;
    crest[i] = geo.t + g.lipHeight;
    const heights = [];
    const na = i ? samples : 8;
    for (let m = 0; m < samples; m++) {
      const radius = Math.sqrt(inner ** 2 + ((outer ** 2 - inner ** 2) * (m + 0.5)) / samples);
      for (let j = 0; j < na; j++) {
        const theta = a + span * ((j + 0.5) / na - 0.5);
        heights.push(geo.top(radius * Math.cos(theta), radius * Math.sin(theta)));
      }
    }
    heights.sort((a, b) => a - b);
    floor[i] = heights.reduce((a, b) => a + b, 0) / heights.length;
    if (heights.at(-1) - heights[0] > 1e-9) {
      let sum = 0;
      storage[i] = heights.map((h, k) => {
        const volume = ((k * h - sum) * area[i]) / heights.length;
        sum += h;
        return { h, volume, inverse: heights.length / ((k + 1) * area[i]) };
      });
    }
    if (!i) continue;
    const j = i % sectors === 0 ? i - sectors + 1 : i + 1;
    edges.push([i, j, dr], [ring === 1 ? 0 : i - sectors, i, inner * da]);
  }
  function height(i, volume = ml[i]) {
    const curve = storage[i];
    if (!curve) return floor[i] + volume / area[i];
    let lo = 0,
      hi = curve.length;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (curve[mid].volume <= volume) lo = mid;
      else hi = mid;
    }
    const pt = curve[lo];
    return pt.h + (volume - pt.volume) * pt.inverse;
  }
  function volumeAt(i, z) {
    const curve = storage[i];
    if (!curve) return Math.max(0, z - floor[i]) * area[i];
    let sum = 0;
    for (const pt of curve) sum += Math.max(0, z - pt.h);
    return (sum * area[i]) / curve.length;
  }
  // Use the aperture footprint for pressure, delivery and reverse flow.
  function footprint(p) {
    const cells = new Map();
    let count = 0;
    for (let i = 0; i < 10; i++)
      for (let j = 0; j < 10; j++) {
        const u = (i - 4.5) / 5,
          v = (j - 4.5) / 5;
        if (p.kind !== 'slot' || g.shape === 'circle' || g.shape === 'ellipse') {
          if (u * u + v * v > 1) continue;
        } else if (g.shape === 'rounded' && u * u + Math.max(0, 1 + ((Math.abs(v) - 1) * p.w) / p.d) ** 2 > 1)
          continue;
        const x = p.x + (u * p.d) / 2,
          y = p.y + (v * p.w) / 2;
        const ring = Math.min(rings - 1, Math.round(Math.hypot(x, y) / dr));
        const cell = ring
          ? 1 + (ring - 1) * sectors + ((Math.round(Math.atan2(y, x) / da) + sectors) % sectors)
          : 0;
        cells.set(cell, (cells.get(cell) || 0) + 1);
        count++;
      }
    return Array.from(cells, ([i, n]) => ({ i, weight: n / count, sill: volumeAt(i, p.z) }));
  }
  const eta = x.slice();
  const links = edges.map(([a, b, width]) => {
    const dx = x[b] - x[a],
      dy = y[b] - y[a];
    return {
      a,
      b,
      width,
      dx,
      dy,
      len: Math.hypot(dx, dy),
      cross: (x[a] * dy - y[a] * dx) * 0.001,
      radial: (x[b] ** 2 + y[b] ** 2 - (x[a] ** 2 + y[a] ** 2)) * 0.0005,
    };
  });
  function nearest(p) {
    let best = Infinity,
      j = 0;
    for (let i = 0; i < N; i++) {
      const d = (x[i] - p.x) ** 2 + (y[i] - p.y) ** 2;
      if (d < best) {
        j = i;
        best = d;
      }
    }
    return j;
  }
  function advance(frame, dt) {
    const { fx, fy, gz, wz = 0, dz = 0 } = frame;
    demand.fill(0);
    delta.fill(0);
    for (let i = 0; i < N; i++) {
      depth[i] = ml[i] / area[i];
      eta[i] = height(i);
    }
    for (let k = 0; k < links.length; k++) {
      const { a, b, width, dx, dy, len, cross, radial } = links[k];
      const da = depth[a],
        db = depth[b];
      if (da + db < 1e-9) {
        velocity[k] = flux[k] = 0;
        continue;
      }
      const force = (gz * (eta[a] - eta[b]) + fx * dx + fy * dy - dz * cross + wz * wz * radial) / len;
      const drag = (3e6 * f.dynamicViscosity) / f.density / Math.max(0.01, Math.max(da, db) ** 2);
      let u = (velocity[k] + dt * force) / (1 + dt * drag);
      const donor = u > 0 ? a : b;
      if (depth[donor] < 1e-9) u = 0;
      velocity[k] = u;
      flux[k] = dt * u * width * depth[donor];
      demand[donor] += Math.abs(flux[k]);
    }
    for (let i = N - sectors; i < N; i++) {
      const head = eta[i] + ((fx * x[i] + fy * y[i]) * dr) / (2 * gz * (R - dr / 2)) - crest[i];
      weir[i] = head > 0 ? dt * 0.42 * R * da * head * Math.sqrt(2 * gz * head * 0.001) : 0;
      demand[i] += weir[i];
    }
    for (let i = 0; i < N; i++) demand[i] = demand[i] > ml[i] ? ml[i] / demand[i] : 1;
    for (let k = 0; k < links.length; k++) {
      const { a, b } = links[k],
        v = flux[k] * demand[flux[k] > 0 ? a : b];
      delta[a] -= v;
      delta[b] += v;
    }
    let loss = 0;
    for (let i = 0; i < N; i++) {
      const lost = weir[i] * demand[i];
      loss += lost;
      ml[i] = Math.max(0, ml[i] + delta[i] - lost);
    }
    return loss;
  }
  function step(frame, dt) {
    let loss = 0;
    while (dt > 1e-12) {
      // Limit travel per update using shallow-water wave speed and the
      // previous edge velocity. Depth is mm, speed m/s and length mm.
      let speed = 0,
        deep = 0;
      for (let k = 0; k < links.length; k++) speed = Math.max(speed, Math.abs(velocity[k]));
      for (let i = 0; i < N; i++) deep = Math.max(deep, ml[i] / area[i]);
      const size = dr * Math.min(1, 2 * Math.sin(da / 2));
      const step = Math.min(dt, (0.00065 * size) / (speed + Math.sqrt(frame.gz * deep * 0.001) + 1e-9));
      loss += advance(frame, step);
      dt -= step;
    }
    return loss;
  }
  return {
    x,
    height,
    volumeAt,
    footprint,
    y,
    ml,
    area,
    nearest,
    floor,
    step,
    velocity,
    links,
    R,
    total: () => ml.reduce((a, b) => a + b, 0),
    capacity: area.reduce((sum, a, i) => sum + volumeAt(i, crest[i]), 0),
  };
}

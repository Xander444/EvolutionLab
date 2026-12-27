// Finite volumes on annular sectors. Gravity drives edge velocities. Viscous
// shear and positive donor limits keep a wet/dry front from exporting more than it owns.
export function lidFilm(geo, g, f, level) {
  const rings = [0, 3, 5, 8][level],
    sectors = [0, 8, 16, 24][level],
    N = rings * sectors;
  const R = g.lipHeight ? geo.lipR : geo.r + 4,
    dr = R / rings,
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
  for (let i = 0; i < N; i++) {
    const ring = Math.floor(i / sectors),
      a = (i % sectors) * da,
      r = dr * (ring + 0.5);
    x[i] = r * Math.cos(a);
    y[i] = r * Math.sin(a);
    area[i] = (da * r * dr) / 1000;
    floor[i] = geo.top(x[i], y[i]);
    const j = i % sectors === sectors - 1 ? i - sectors + 1 : i + 1;
    edges.push([i, j, dr]);
    if (ring + 1 < rings) edges.push([i, i + sectors, (ring + 1) * dr * da]);
    crest[i] = geo.t + g.lipHeight;
  }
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
  function step(frame, dt) {
    const { fx, fy, gz, wz = 0, dz = 0 } = frame;
    demand.fill(0);
    delta.fill(0);
    for (let i = 0; i < N; i++) depth[i] = ml[i] / area[i];
    for (let k = 0; k < links.length; k++) {
      const { a, b, width, dx, dy, len, cross, radial } = links[k];
      const da = depth[a],
        db = depth[b];
      if (da + db < 1e-9) {
        velocity[k] = flux[k] = 0;
        continue;
      }
      const force =
        (gz * (floor[a] + da - floor[b] - db) + fx * dx + fy * dy - dz * cross + wz * wz * radial) / len;
      const drag = (3e6 * f.dynamicViscosity) / f.density / Math.max(0.01, Math.max(da, db) ** 2);
      let u = (velocity[k] + dt * force) / (1 + dt * drag);
      const donor = u > 0 ? a : b;
      if (depth[donor] < 1e-9) u = 0;
      velocity[k] = u;
      flux[k] = dt * u * width * depth[donor];
      demand[donor] += Math.abs(flux[k]);
    }
    for (let i = N - sectors; i < N; i++) {
      const head = floor[i] + depth[i] + ((fx * x[i] + fy * y[i]) * dr) / (2 * gz * (R - dr / 2)) - crest[i];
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
  return {
    x,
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
    capacity: area.reduce((sum, a, i) => sum + a * Math.max(0, crest[i] - floor[i]), 0),
  };
}

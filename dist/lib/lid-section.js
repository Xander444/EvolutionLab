// Diagnostic only. Intersect arbitrary triangle boundaries with a vertical
// section. A 2-D slice cannot represent bypass paths normal to that plane.
export function lidSection(mesh, cut = 0.013) {
  const v = mesh.vertices,
    f = mesh.indices,
    segments = [];
  for (let i = 0; i < f.length; i += 3) {
    const ends = [];
    for (let j = 0; j < 3; j++) {
      const a = 3 * f[i + j],
        b = 3 * f[i + ((j + 1) % 3)],
        u = v[a + 1],
        w = v[b + 1];
      if (u > cut === w > cut) continue;
      const k = (cut - u) / (w - u);
      ends.push(v[a] + k * (v[b] - v[a]), v[a + 2] + k * (v[b + 2] - v[a + 2]));
    }
    if (ends.length === 4 && Math.hypot(ends[2] - ends[0], ends[3] - ends[1]) > 1e-8) segments.push(ends);
  }
  return segments;
}
// Double density relaxation in mm, s. Near density supplies short range
// separation. A displacement cap bounds the step relative to solid skin.
export function lidParticles(s, wave, mesh, cut = 0.013, spacing = 2.2) {
  const r = Math.sqrt(Math.max(0, wave.r ** 2 - cut ** 2)),
    height = s.cup.height;
  if (r < 5 || spacing < 1.5 || spacing > 5)
    throw Error('Choose a slice through the bore and spacing from 1.5 to 5 mm');
  const walls = lidSection(mesh, cut);
  for (const part of s.sectionSolids) if (part.cut === cut) walls.push(...part.edges);
  walls.push([-r, 0, -r, -height], [-r, -height, r, -height], [r, -height, r, 0]);
  const h = spacing * 2,
    skin = 0.43 * spacing,
    stride = 512;
  const id = (x, y) => Math.floor(x / h) + stride * Math.floor(y / h);
  const solids = new Map(),
    hash = new Map(),
    frames = [];
  for (const [a, b, c, d] of walls) {
    const edge = { a, b, u: c - a, v: d - b, sq: (c - a) ** 2 + (d - b) ** 2 };
    for (
      let j = Math.floor((Math.min(a, c) - spacing) / h);
      j <= Math.floor((Math.max(a, c) + spacing) / h);
      j++
    )
      for (
        let k = Math.floor((Math.min(b, d) - spacing) / h);
        k <= Math.floor((Math.max(b, d) + spacing) / h);
        k++
      ) {
        const index = j + k * stride;
        if (!solids.has(index)) solids.set(index, []);
        solids.get(index).push(edge);
      }
  }
  const points = [];
  for (let x = -r + skin; x <= r - skin; x += spacing)
    for (let y = -height + skin; y < -wave.c.freeboard; y += spacing)
      points.push({ x, y, u: 0, v: 0, ox: x, oy: y, dx: 0, dy: 0 });
  const initial = points.length,
    sub = Math.ceil(wave.dt * 700),
    dt = wave.dt / sub;
  let escaped = 0;
  const neighbors = [],
    weights = [];
  for (let i = 0; i < wave.frames.length; i++) {
    const frame = wave.frames[i];
    if (i)
      for (let pass = 0; pass < sub; pass++) {
        hash.clear();
        for (let j = 0; j < points.length; j++) {
          const p = points[j];
          p.ox = p.x;
          p.oy = p.y;
          p.u += frame.fx * 1000 * dt;
          p.v -= frame.gz * 1000 * dt;
          const scale = Math.min(dt, (0.38 * skin) / (Math.hypot(p.u, p.v) || 1));
          p.x += p.u * scale;
          p.y += p.v * scale;
          p.dx = p.dy = 0;
          const key = id(p.x, p.y);
          p.next = hash.get(key);
          hash.set(key, j);
        }
        for (const p of points) {
          const key = id(p.x, p.y);
          let rho = 0,
            near = 0,
            count = 0;
          for (let a = -1; a <= 1; a++)
            for (let b = -1; b <= 1; b++) {
              for (let j = hash.get(key + a + b * stride); j !== undefined; j = points[j].next) {
                const q = points[j],
                  dist = (q.x - p.x) ** 2 + (q.y - p.y) ** 2;
                if (dist >= h * h || dist < 1e-12) continue;
                const w = 1 - Math.sqrt(dist) / h;
                neighbors[count] = q;
                weights[count++] = w;
                rho += w * w;
                near += w * w * w;
              }
            }
          for (let j = 0; j < count; j++) {
            const q = neighbors[j],
              w = weights[j];
            const k = (0.15 * ((rho - 1.5) * w + near * w * w * 0.35)) / (1 - w);
            const x = (q.x - p.x) * k,
              y = (q.y - p.y) * k;
            p.dx -= x;
            p.dy -= y;
            q.dx += x;
            q.dy += y;
          }
        }
        for (let j = points.length - 1; j >= 0; j--) {
          const p = points[j],
            alpha = Math.min(1, (0.38 * skin) / (Math.hypot(p.dx, p.dy) || 1));
          p.x += alpha * p.dx;
          p.y += alpha * p.dy;
          const edges = solids.get(id(p.x, p.y));
          if (edges)
            for (const e of edges) {
              const t = Math.max(0, Math.min(1, ((p.x - e.a) * e.u + (p.y - e.b) * e.v) / e.sq));
              const x = p.x - e.a - t * e.u,
                y = p.y - e.b - t * e.v,
                d2 = x * x + y * y;
              if (d2 < skin * skin && d2 > 0) {
                const push = skin / Math.sqrt(d2) - 1;
                p.x += push * x;
                p.y += push * y;
              }
            }
          p.u = ((p.x - p.ox) / dt) * 0.997;
          p.v = ((p.y - p.oy) / dt) * 0.997;
          if ((Math.abs(p.x) > wave.r + 5 && p.y < 0) || p.y < -height - 1 || Math.abs(p.x) > wave.r + 45) {
            points.splice(j, 1);
            escaped++;
          }
        }
      }
    if (i % Math.ceil(1 / (30 * wave.dt)) === 0 || i === wave.n) {
      const coords = new Float32Array(points.length * 2);
      points.forEach((p, j) => {
        coords[2 * j] = p.x;
        coords[2 * j + 1] = p.y;
      });
      const [x0, y0, x1, y1] = s.sensor;
      const sensor = points.filter((p) => p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1).length;
      frames.push({ t: frame.t, coords, escaped, sensor });
    }
  }
  return { frames, walls, initial, spacing };
}

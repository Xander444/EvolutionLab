import { lidSection } from './lid-section.js';
import { lidFilm } from './lid-film.js';
import { lidGeometry } from './lid-shape.js';
import { lidRise, lidWeightsAt } from './lid-motion.js';
export function lidGraph(canvas, series, at = 0) {
  const ctx = canvas.getContext('2d'),
    w = canvas.width,
    h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  const max = series.reduce((a, b) => Math.max(a, Math.abs(b)), 0.000001),
    min = series.reduce((a, b) => Math.min(a, b), 0);
  ctx.strokeStyle = '#d7e6ea';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    ctx.beginPath();
    ctx.moveTo(0, 8 + (i * (h - 18)) / 4);
    ctx.lineTo(w, 8 + (i * (h - 18)) / 4);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#098971';
  series.forEach((y, i) => {
    const x = (i * w) / Math.max(1, series.length - 1);
    ctx.lineTo(x, 8 + ((max - y) / (max - min)) * (h - 18));
  });
  ctx.stroke();
  ctx.fillStyle = '#ed8843';
  ctx.fillRect(at * w - 1, 0, 3, h);
}
export function lidView(canvas) {
  const ctx = canvas.getContext('2d'),
    layer = document.createElement('canvas');
  const w = (layer.width = canvas.width),
    h = (layer.height = canvas.height);
  let yaw = -0.8,
    tilt = 0.74,
    zoom = 1,
    section = false,
    cut = 0.013,
    start = null,
    mesh = null,
    cfg,
    trace,
    level,
    film,
    wall,
    geo,
    points,
    particles,
    index = 0;
  function project(x, y, z) {
    const u = x * Math.cos(yaw) - y * Math.sin(yaw),
      v = x * Math.sin(yaw) + y * Math.cos(yaw);
    const scale = (zoom * 350) / (geo.r + 5);
    return [
      w * 0.5 + scale * u,
      h * 0.53 - scale * (z * Math.cos(tilt) + v * Math.sin(tilt)),
      z * Math.sin(tilt) - v * Math.cos(tilt),
    ];
  }
  function cache() {
    const c = layer.getContext('2d');
    c.clearRect(0, 0, w, h);
    if (!mesh) return;
    const { vertices: v, indices: f } = mesh,
      points = [],
      triangles = [];
    for (let i = 0; i < v.length; i += 3) points.push(project(v[i], v[i + 1], v[i + 2]));
    for (let i = 0; i < f.length; i += 3) {
      const a = points[f[i]],
        b = points[f[i + 1]],
        d = points[f[i + 2]];
      if ((b[0] - a[0]) * (d[1] - a[1]) > (d[0] - a[0]) * (b[1] - a[1])) continue;
      const u = b.map((x, j) => x - a[j]),
        q = d.map((x, j) => x - a[j]);
      const nx = u[1] * q[2] - u[2] * q[1],
        ny = u[2] * q[0] - u[0] * q[2],
        nz = u[0] * q[1] - u[1] * q[0];
      const light = (0.3 * nx + 0.6 * ny - 0.7 * nz) / (Math.hypot(nx, ny, nz) || 1);
      triangles.push([a, b, d, a[2] + b[2] + d[2], light]);
    }
    triangles.sort((a, b) => a[3] - b[3]);
    c.lineWidth = 1;
    for (const [a, b, d, , l] of triangles) {
      c.beginPath();
      c.moveTo(a[0], a[1]);
      c.lineTo(b[0], b[1]);
      c.lineTo(d[0], d[1]);
      c.closePath();
      c.fillStyle = c.strokeStyle = 'hsl(173,32%,' + (50 + 33 * l) + '%)';
      c.fill();
      c.stroke();
    }
  }
  function draw(i = index) {
    index = i;
    ctx.clearRect(0, 0, w, h);
    if (!geo) return;
    const frame = trace?.frames[i],
      r = geo.r,
      H = cfg.cup.height;
    if (particles || section || !mesh) {
      const scale = Math.min((h - 70) / (H + 36), (w - 60) / (2 * r + 12)),
        x = (a) => w / 2 + a * scale,
        y = (b) => 35 + (28 - b) * scale;
      const line = (a, b, u, v) => {
        ctx.beginPath();
        ctx.moveTo(x(a), y(b));
        ctx.lineTo(x(u), y(v));
        ctx.stroke();
      };
      const R = Math.sqrt(Math.max(0, r * r - cut * cut));
      ctx.strokeStyle = '#68879a';
      ctx.lineWidth = 4;
      line(-R, 0, -R, -H);
      line(R, 0, R, -H);
      line(-R, -H, R, -H);
      ctx.fillStyle = '#3aa6db8c';
      if (particles) {
        const f =
          particles.frames[Math.round((i / (trace.frames.length - 1)) * (particles.frames.length - 1))];
        for (let k = 0; k < f.coords.length; k += 2) {
          ctx.beginPath();
          ctx.arc(x(f.coords[k]), y(f.coords[k + 1]), scale * 0.5 * particles.spacing, 0, 7);
          ctx.fill();
        }
        ctx.fillStyle = '#24536a';
        ctx.font = '21px sans-serif';
        ctx.fillText(f.escaped + ' particles left section · ' + f.sensor + ' in sensor', 22, h - 12);
      } else if (frame) {
        ctx.beginPath();
        ctx.moveTo(x(-R), y(-H));
        for (const p of points)
          ctx.lineTo(x(p.x), y(Math.max(-H, Math.min(geo.bottom(p.x, cut), frame.z + lidRise(frame, p)))));
        ctx.lineTo(x(R), y(-H));
        ctx.fill();
      }
      ctx.strokeStyle = '#175549';
      ctx.lineWidth = 2.5;
      for (const edge of wall || []) line(...edge);
      ctx.strokeStyle = '#ae5e16';
      for (const part of cfg.sectionSolids)
        if (part.cut === cut) for (const edge of part.edges) line(...edge);
      if (particles) {
        const [a, b, c, d] = cfg.sensor;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(x(a), y(b), x(c) - x(a), y(d) - y(b));
      }
      return;
    }
    ctx.drawImage(layer, 0, 0);
    if (frame && tilt > 0) {
      ctx.fillStyle = '#067fceae';
      for (let j = 0; j < frame.film.length; j++)
        if (frame.film[j] > 0.001) {
          const p = project(film.x[j], film.y[j], film.height(j, frame.film[j]));
          ctx.beginPath();
          ctx.arc(p[0], p[1], Math.min(24, Math.sqrt(frame.film[j]) * 45), 0, 7);
          ctx.fill();
        }
    }
  }
  function slice() {
    wall = mesh ? lidSection(mesh, cut) : [];
    const R = Math.sqrt(Math.max(0, geo.r ** 2 - cut ** 2));
    points = Array.from({ length: 101 }, (_, i) => lidWeightsAt((i / 50 - 1) * R, cut, geo.r));
  }
  canvas.onpointerdown = (e) => {
    start = [e.clientX, e.clientY, yaw, tilt];
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove = (e) => {
    if (start && mesh) {
      yaw = start[2] + (e.clientX - start[0]) * 0.012;
      tilt = Math.max(-1.56, Math.min(1.56, start[3] + (e.clientY - start[1]) * 0.012));
      cache();
      draw();
    }
  };
  canvas.onpointercancel = canvas.onpointerup = () => (start = null);
  return {
    draw,
    reset(s, l) {
      cfg = s;
      level = l;
      geo = lidGeometry(s);
      film = lidFilm(geo, s.lid, s.fluid, l);
      mesh = trace = particles = null;
      index = 0;
      slice();
      draw();
    },
    mesh(m) {
      mesh = m;
      slice();
      cache();
      draw();
    },
    trace(t) {
      trace = t;
      draw();
    },
    particles(p) {
      particles = p;
      draw();
    },
    section(y) {
      section = y !== null;
      cut = y ?? 0.013;
      particles = null;
      slice();
      draw();
    },
    zoom(z) {
      zoom = z;
      if (geo) {
        cache();
        draw();
      }
    },
  };
}

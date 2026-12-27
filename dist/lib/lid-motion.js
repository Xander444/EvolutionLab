import { rng, clamp } from './core.js';
import { lidRad } from './lid-shape.js';
import { fluidShape } from './fluid.js';

export function lidFrequency(r, depth, gravity = 9.81, root = 1.8411837813) {
  const k = (1000 * root) / r;
  return Math.sqrt(gravity * k * Math.tanh(k * depth * 0.001)) / (2 * Math.PI);
}
export function lidMotion(s, options = {}, level = 1) {
  const c = { ...s.cup, ...options },
    r = c.diameter / 2,
    g = s.fluid.gravity,
    m = c.motion || s.motion,
    az = (c.azimuth ?? s.azimuth) * lidRad;
  if (m === 'empty') c.freeboard = c.height * 0.85;
  if (m === 'full') c.freeboard = 2;
  const record = s.record,
    duration = m === 'recorded' ? record.at(-1)[0] : c.duration;
  const n = Math.ceil(duration * (c.hz || [0, 96, 144, 240][level])),
    dt = duration / n;
  const modes = [1.8411837813, 5.3314427735, 8.5363163663].map((root) => ({
    x: 0,
    y: 0,
    u: 0,
    v: 0,
    w: 2 * Math.PI * lidFrequency(r, c.height - c.freeboard, g, root),
    weight: 2 / (root * root - 1),
  }));
  const drive = rng((c.seed ?? s.seed) >>> 0);
  const phase = c.phase ?? 0,
    offset = drive() * 6.28;
  const frames = [];
  let lastX = 0,
    lastY = 0;
  let index = 0;
  for (let i = 0; i <= n; i++) {
    const t = i * dt,
      p = t / duration,
      w = 2 * Math.PI * t * c.frequency + phase,
      A = c.acceleration,
      walk =
        A *
        (Math.sin(w) + 0.22 * Math.sin(2 * w + 0.3) + 0.09 * Math.sin(w * 0.67 + offset)) *
        Math.min(1, t * 4);
    let x = walk,
      y = 0,
      z = 0,
      pitch = 0,
      roll = 0,
      yaw = 0,
      wx = 0,
      wy = 0,
      wz = 0,
      dx = 0,
      dy = 0,
      dz = 0;
    if (m === 'sine') x = A * Math.sin(w);
    if (m === 'still') x = 0;
    if (m === 'fast' || m === 'run') {
      const k = m === 'run' ? 1.6 : 1.2;
      x = k * A * Math.sin(k * w);
      z = 0.3 * x;
    }
    if (m === 'brake' || m === 'start' || m === 'vehicle') {
      const end = m === 'vehicle' ? 0.7 : 0.24;
      x = (m === 'start' ? 1 : -1) * (t < end ? A * Math.sin((Math.PI * t) / end) : 0);
    }
    if (m === 'side') {
      y = x;
      x = 0;
    }
    if (m === 'turn') {
      x = A * Math.cos(0.3 * w);
      y = A * Math.sin(0.3 * w);
      wz = 1.4;
    }
    if (m === 'shake') {
      x = A * (Math.sin(w) + 0.52 * Math.cos(w * 2.7 + offset));
      y = A * Math.sin(w * 1.4 + offset);
    }
    if (m === 'stairs') z = 0.7 * A * Math.sin(2 * w);
    const sip = ['sip', 'return', 'blocked'].includes(m);
    if (sip || m === 'tip') {
      x = 0;
      pitch =
        (m === 'tip' ? 65 : c.angle) *
        lidRad *
        (0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, 4 * p, (m === 'return' ? 2.8 : 4) * (1 - p))));
    }
    if (m === 'recorded') {
      while (index < record.length - 2 && t > record[index + 1][0]) index++;
      const a = record[index],
        b = record[index + 1],
        u = (t - a[0]) / (b[0] - a[0]);
      const at = (j) => (a[j] ?? 0) * (1 - u) + (b[j] ?? 0) * u;
      x = at(1);
      y = at(2);
      z = at(3);
      roll = at(4) * lidRad;
      pitch = at(5) * lidRad;
      yaw = at(6) * lidRad;
      wx = at(7);
      wy = at(8);
      wz = at(9);
      dx = at(10);
      dy = at(11);
      dz = at(12);
    }
    // Euler and centrifugal acceleration at mean surface above the bottom pivot.
    const arm = (c.height - c.freeboard) * 0.001;
    x += (dy + wx * wz) * arm;
    y += (-dx + wy * wz) * arm;
    z -= (wx * wx + wy * wy) * arm;
    const co = Math.cos(az + yaw),
      si = Math.sin(az + yaw);
    const ax = x * co - y * si,
      ay = x * si + y * co,
      gz = Math.max(0.15 * g, g * Math.cos(pitch) * Math.cos(roll) + z);
    const gx = g * (Math.sin(pitch) * co - Math.cos(pitch) * Math.sin(roll) * si),
      gy = g * (Math.sin(pitch) * si + Math.cos(pitch) * Math.sin(roll) * co);
    let bx = gx / gz,
      by = gy / gz;
    for (const a of modes) {
      if (i) {
        // Solve the damped modal oscillator at the midpoint of the step.
        // The forcing is averaged over both endpoints, avoiding a one-frame lead.
        const h = dt * a.w,
          scale = 1 / (1 + c.damping * h + (h * h) / 4),
          k = 0.5 * dt * a.w * a.w,
          midU = (a.u + k * ((a.weight * (lastX - ax / gz)) / 2 - a.x)) * scale,
          midV = (a.v + k * ((a.weight * (lastY - ay / gz)) / 2 - a.y)) * scale;
        a.x += dt * midU;
        a.y += dt * midV;
        a.u = 2 * midU - a.u;
        a.v = 2 * midV - a.v;
      }
      bx += a.x;
      by += a.y;
    }
    lastX = -ax / gz;
    lastY = -ay / gz;
    frames.push({
      t,
      ax,
      ay,
      gz,
      fx: gx - ax,
      fy: gy - ay,
      tx: gx / gz,
      ty: gy / gz,
      bx,
      by,
      mx: modes.map((a) => a.x),
      my: modes.map((a) => a.y),
      angle: pitch / lidRad,
      wz,
      dz,
    });
  }
  return { frames, c, n, dt, r, duration, m, sip: ['sip', 'return', 'blocked'].includes(m), level };
}
export function lidWeightsAt(x, y, r) {
  const a = Math.hypot(x, y) || 1;
  return { x, y, b: fluidShape(a / r).map((h) => (h * r) / a) };
}
export function lidRise(frame, p) {
  let h = p.x * frame.tx + p.y * frame.ty;
  for (let i = 0; i < 3; i++) h += p.b[i] * (frame.mx[i] * p.x + frame.my[i] * p.y);
  return h + (frame.wz ** 2 * (p.x ** 2 + p.y ** 2)) / (2000 * frame.gz);
}

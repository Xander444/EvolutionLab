import { lidSetup } from './lib/lid-schema.js';
import { lidGeometry } from './lib/lid-shape.js';
import { lidMotion } from './lib/lid-motion.js';
import { simulateLid } from './lib/lid-flow.js';
import { lidSolid, lidExport } from './lib/lid-solid.js';
import {
  lidTrialWaves,
  lidCases,
  lidEvaluate,
  lidSearch,
  lidBudget,
  lidSensitivity,
} from './lib/lid-search.js';
import { lidParticles } from './lib/lid-section.js';

let paused = false,
  release = null,
  bank = null,
  config = null;
function lidPool(s) {
  const workers = [];
  const count = Math.min(s.workers, Math.max(1, (globalThis.navigator?.hardwareConcurrency || 4) - 1));
  for (let i = 0; i < count; i++) {
    const worker = new Worker(import.meta.url, { type: 'module' });
    workers.push(worker);
    worker.postMessage({ action: 'init', setup: s });
  }
  return {
    close: () => workers.forEach((w) => w.terminate()),
    batch: async (genes) => {
      const results = [];
      await Promise.all(
        workers.map(
          (w, j) =>
            new Promise((resolve, reject) => {
              const subset = genes.filter((_, i) => i % count === j);
              w.onmessage = ({ data }) => {
                if (data.error) return reject(Error(data.error));
                data.forEach((r, i) => (results[j + i * count] = r));
                resolve();
              };
              w.onerror = () => reject(Error('Evaluation worker failed'));
              w.postMessage({ action: 'batch', subset });
            }),
        ),
      );
      return results;
    },
  };
}
globalThis.onmessage = async ({ data }) => {
  try {
    const { action } = data;
    if (action === 'pause') {
      paused = true;
      return;
    }
    if (action === 'resume') {
      paused = false;
      release?.();
      return;
    }
    if (action === 'batch') {
      postMessage(data.subset.map((g) => lidEvaluate(config, g, bank)));
      return;
    }
    const s = lidSetup(data.setup);
    if (action === 'init') {
      config = s;
      bank = lidCases(s, lidBudget(s)[2]);
      return;
    }
    if (action === 'sensitivity') {
      const rows = await lidSensitivity(s, (key) => postMessage({ progress: key }));
      postMessage({ rows });
      return;
    }
    if (action === 'simulate') {
      const { count, level } = data,
        geo = lidGeometry(s);
      if (geo.errors.length) throw Error(geo.errors.join(', '));
      if (!Number.isSafeInteger(count) || count < 1) throw Error('Invalid trial count');
      const waves = lidTrialWaves(s, count, level, data.selected);
      let worstCase;
      let sum = 0,
        worst = 0,
        deck = 0,
        flow = 0,
        error = 0,
        extreme = 0,
        i = 0,
        last = 0;
      for (const wave of waves) {
        const r = simulateLid(s, geo, wave);
        sum += r.escaped;
        if (!i || r.escaped > worst) {
          worst = r.escaped;
          worstCase = { trial: i + 1, motion: wave.m, conditions: wave.c };
        }
        deck += r.surface;
        flow += r.flow;
        error = Math.max(error, r.error);
        if (r.extreme) extreme++;
        i++;
        if (performance.now() - last > 150) {
          postMessage({ progress: { stage: 'trials', index: i, total: count } });
          last = performance.now();
        }
      }
      postMessage({
        result: {
          mean: sum / i,
          worst,
          worstCase,
          retained: deck / i,
          flow: flow / i,
          error,
          extreme,
          trials: i,
        },
      });
      return;
    }
    if (action === 'search') {
      const threads = Math.min(
        s.workers,
        Math.max(1, Math.floor(((globalThis.navigator?.hardwareConcurrency || 4) - 1) / (data.slots || 1))),
      );
      const pool = threads > 1 ? lidPool({ ...s, workers: threads }) : null;
      try {
        const result = await lidSearch(s, {
          resume: data.resume,
          batch: pool?.batch,
          progress: async (progress, snapshot) => {
            // Let the worker process pause messages between generations even in single-CPU mode.
            await new Promise((r) => setTimeout(r, 0));
            postMessage({ progress });
            if (paused && snapshot) {
              postMessage({ checkpoint: snapshot() });
              await new Promise((r) => (release = r));
            }
          },
        });
        postMessage({ result });
      } finally {
        pool?.close();
      }
    } else if (action === 'preview') {
      const wave = lidMotion(s, {}, data.level),
        geo = lidGeometry(s);
      postMessage({ trace: simulateLid(s, geo, wave, true) });
    } else if (action === 'section') {
      postMessage({ particles: lidParticles(s, lidMotion(s, {}, 1), data.mesh, data.cut) });
    } else if (action === 'mesh') {
      const init = globalThis.embeddedManifold || (await import('./vendor/manifold.js')).default;
      const kernel = await init(
        globalThis.manifoldBytes
          ? {
              wasmBinary: Uint8Array.from(atob(globalThis.manifoldBytes), (x) => x.charCodeAt(0)),
              locateFile: () => '',
            }
          : {},
      );
      kernel.setup();
      const mesh = lidSolid(kernel, s, !!data.format);
      if (data.format) postMessage({ file: lidExport(mesh, data.format) });
      else postMessage({ mesh }, [mesh.vertices.buffer, mesh.indices.buffer]);
    }
  } catch (err) {
    postMessage({ error: err.message || 'Fluid solver failed' });
  }
};

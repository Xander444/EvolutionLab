import { runFluid } from './lib/fluid.js';
import { fluidSearch, fluidTrialWaves } from './lib/fluid-search.js';

globalThis.onmessage = ({ data }) => {
  try {
    if (data.action === 'simulate') {
      const { lid, guard } = data.setup;
      const count = data.count ?? 1;
      if (!Number.isSafeInteger(count) || count < 1) throw Error('Invalid trial count');
      const waves = fluidTrialWaves(data.setup, count, data.selected);
      let worstCase;
      let sum = 0,
        worst = 0,
        peak = 0,
        vent = 0,
        extreme = 0,
        i = 0,
        last = 0;
      for (const wave of waves) {
        const r = runFluid(wave, lid, guard);
        sum += r.total;
        if (!i || r.total > worst) {
          worst = r.total;
          worstCase = { trial: i + 1, motion: wave.motion, conditions: wave.c };
        }
        peak = Math.max(peak, r.peak);
        vent += r.vent;
        if (r.extreme) extreme++;
        i++;
        if (performance.now() - last > 150) {
          postMessage({ progress: { stage: 'trials', index: i, total: count } });
          last = performance.now();
        }
      }
      postMessage({ result: { mean: sum / i, worst, worstCase, peak, vent: vent / i, extreme, trials: i } });
      return;
    }
    const result = fluidSearch(data, (progress) => postMessage({ progress }));
    postMessage({ result });
  } catch (error) {
    postMessage({ error: error.message });
  }
};

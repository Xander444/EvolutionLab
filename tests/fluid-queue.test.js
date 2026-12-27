import test from 'node:test';
import assert from 'node:assert/strict';
import { Worker } from 'node:worker_threads';
import { readFileSync } from 'node:fs';
import { FluidQueue } from '../dist/lib/fluid-queue.js';
import { lidSetup } from '../dist/lib/lid-schema.js';
import { lidCases, lidSearch, lidTrialWaves } from '../dist/lib/lid-search.js';
import { simulateLid } from '../dist/lib/lid-flow.js';
import { lidGeometry } from '../dist/lib/lid-shape.js';

function mock(limit = 2) {
  const workers = [];
  const q = new FluidQueue(
    () => {
      const w = {
        postMessage(data) {
          this.data = data;
        },
        terminate() {
          this.dead = true;
        },
        reply(data) {
          this.onmessage({ data });
        },
      };
      workers.push(w);
      return w;
    },
    () => {},
    limit,
  );
  return { q, workers };
}
test('1,000 independent snapshots share two slots and drain in insertion order', () => {
  const { q, workers } = mock();
  const draft = { action: 'search', setup: { lid: { width: 0 } } };
  for (let i = 0; i < 1000; i++) {
    draft.setup.lid.width = i;
    q.add(draft);
  }
  assert.equal(workers.length, 2);
  assert.equal(q.pending.size, 998);
  for (let i = 0; i < 1000; i++) {
    assert.equal(workers[i].data.setup.lid.width, i);
    workers[i].reply({ result: i });
    assert.ok(workers[i].dead);
    assert.ok(q.running.size <= 2);
  }
  assert.equal(q.running.size, 0);
  assert.deepEqual(
    [...q.jobs].map((j) => j.result),
    Array.from({ length: 1000 }, (_, i) => i),
  );
});
test('pause frees capacity, resume sends checkpoint, stale output cannot replace a result', () => {
  const { q, workers } = mock(1);
  const a = q.add({ action: 'search' }),
    b = q.add({ action: 'simulate' }),
    c = q.add({});
  q.stop(c);
  q.pause(a);
  assert.equal(workers[0].data.action, 'pause');
  workers[0].reply({ checkpoint: { state: { evaluations: 12 } } });
  assert.equal(a.status, 'paused');
  assert.equal(b.status, 'running');
  q.resume(a);
  workers[1].onerror({ message: 'bad run' });
  assert.equal(b.status, 'failed');
  assert.equal(workers[2].data.resume.state.evaluations, 12);
  workers[0].reply({ error: 'stale' });
  workers[2].reply({ result: 42 });
  assert.equal(a.result, 42);
  assert.equal(c.status, 'stopped');
  q.remove(a);
  assert.equal(q.jobs.size, 2);
});
test('a worker start error and cancellation release the next slot', () => {
  let n = 0;
  const q = new FluidQueue(
    () => {
      if (!n++) throw Error('busy');
      return { postMessage() {}, terminate() {} };
    },
    () => {},
    1,
  );
  assert.equal(q.add({}).status, 'failed');
  const b = q.add({}),
    c = q.add({});
  q.stop(b);
  assert.equal(c.status, 'running');
  assert.equal(b.status, 'stopped');
});
const s = lidSetup();
s.cup.duration = 1;
test('custom populations and generations exceed both legacy ceilings, with repeatable streamed motion banks', async () => {
  const cfg = lidSetup({ ...s, budget: 'custom', custom: [121, 301, 33, 241] });
  await assert.rejects(
    lidSearch(cfg, {
      batch: async (genes) => {
        assert.equal(genes.length, 121);
        throw Error('first population ready');
      },
    }),
    /first population ready/,
  );
  const bank = lidCases(s, 65, 2, 1);
  assert.deepEqual(
    Array.from(bank.cases, (x) => x.c),
    Array.from(bank.cases, (x) => x.c),
  );
  assert.throws(() => lidSetup({ ...cfg, custom: [121, 1, 3.5, 4] }));
});
test('offline batch worker matches direct simulation for 241 motions without retaining traces', async () => {
  const html = readFileSync(new URL('../Evolution_Lab.html', import.meta.url), 'utf8');
  const src = JSON.parse(html.match(/window.EVOLUTION_LID_SOURCE=(.*);\n/)[1]);
  const pre =
    "import {parentPort} from 'node:worker_threads';globalThis.postMessage=m=>parentPort.postMessage(m);parentPort.on('message',data=>globalThis.onmessage({data}));\n";
  const worker = new Worker(
    new URL('data:text/javascript;base64,' + Buffer.from(pre + src).toString('base64')),
  );
  try {
    const result = await new Promise((resolve, reject) => {
      worker.on('error', reject);
      worker.on('message', (m) => {
        if (m.error) reject(Error(m.error));
        if (m.result) resolve(m.result);
      });
      worker.postMessage({ action: 'simulate', count: 241, level: 1, setup: s });
    });
    const geo = lidGeometry(s);
    const spills = Array.from(lidTrialWaves(s, 241, 1), (w) => simulateLid(s, geo, w).escaped);
    assert.equal(result.trials, 241);
    assert.equal(result.mean, spills.reduce((a, b) => a + b, 0) / 241);
    assert.equal(result.worst, Math.max(...spills));
    assert.equal(result.worstCase.trial, spills.indexOf(result.worst) + 1);
    assert.ok(result.error < 1e-7);
    assert.equal(result.frames, undefined);
  } finally {
    await worker.terminate();
  }
});

test('selected motion sweeps preserve drinking tests and exploratory cases are separate from holdout', () => {
  const cfg = { ...s, motion: 'sip' };
  const waves = Array.from(lidTrialWaves(cfg, 8, 1, true));
  assert.ok(waves.every((w) => w.m === 'sip' && w.sip && w.c.azimuth === cfg.azimuth));
  assert.deepEqual(new Set(waves.map((w) => w.c.angle)), new Set(cfg.validation.sipAngles));
  assert.equal(lidTrialWaves(cfg, 1, 1)[0].c.angle, cfg.cup.angle);
  const batch = Array.from(lidTrialWaves(cfg, 8, 1), (w) => w.c);
  assert.ok(batch.every((w) => w.motion !== 'sip'));
  assert.notDeepEqual(
    batch,
    Array.from(lidCases(cfg, 8, 2, 1).cases, (w) => w.c),
  );
  assert.deepEqual(
    batch,
    Array.from(lidTrialWaves({ ...cfg, lid: { ...s.lid, width: 10 } }, 8, 1), (w) => w.c),
  );
});

test('longer runs retain early validation finalists and use a separate holdout', async () => {
  const run = (n) => lidSearch({ ...s, budget: 'custom', custom: [8, n, 2, 4] });
  const [first, second, third] = await Promise.all([1, 2, 3].map(run));
  const keys = new Set(third.promoted.map((x) => JSON.stringify(x.g)));
  assert.equal(keys.size, third.promoted.length);
  for (const prior of [first, second]) {
    for (const x of prior.promoted) assert.ok(keys.has(JSON.stringify(x.g)));
    assert.deepEqual(
      third.candidate.rows.map((r) => r.conditions),
      prior.candidate.rows.map((r) => r.conditions),
    );
  }
  assert.deepEqual(third.g, third.promoted[0].g);
});

test('a fluid checkpoint beyond generation 301 restores without a generation limit', async () => {
  // This isolates engine state and the cache from the expensive physical evaluator.
  const config = { ...s, budget: 'custom', custom: [6, 303, 2, 4] };
  let resume;
  const batch = async (designs) =>
    designs.map((g) => ({ viable: true, rank: [0, g.width], metrics: { score: g.width } }));
  const result = await lidSearch(config, {
    batch,
    progress(p, save) {
      if (p.generation === 302) resume = structuredClone(save());
    },
  });
  assert.equal(resume.state.history.length, 302);
  const restored = await lidSearch(config, { resume, batch });
  assert.deepEqual(restored, result);
});

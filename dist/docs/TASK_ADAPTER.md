# Adding a task

The reusable `Evolution` class accepts an object with an ID, model version, gene bounds, optional seed genome and synchronous evaluation function:

```js
{
  id: 'my-task', version: '1',
  genes: [{key: 'width', min: 10, max: 200, integer: false}],
  seed: {width: 80},
  evaluate(genes) {
    // Replace with a real calculation or simulator.
    const viable = genes.width >= 30;
    return {viable, rank: [viable ? 0 : 1, genes.width],
            metrics: {width: genes.width}, reason: viable ? 'Fits' : 'Too narrow'};
  }
}
```

Lower rank vectors are better, compared left-to-right. All rank values must be finite. Put constraint failures ahead of performance criteria. Failed candidates never breed. Independent genes are clipped to bounds; check coupled constraints in the evaluator. An optional task.repair(genes) can project candidates into a valid region before evaluation; document any such repair. Optional task.initialSeeds supplies diverse starting templates. Extremely narrow feasible regions may need a good seed, larger populations or reformulation.

`evaluate` is synchronous; a Node adapter can call a synchronous numerical solver. For asynchronous simulation, implement a queue that fills fitness results before selection; do not pass an unresolved Promise as a result. Use fixed shared cases for candidate comparison and separate validation cases. Increment the version when physics changes.

Run an adapter without the UI:

```sh
node scripts/run-task.js examples/task-adapter.js --population 48 --generations 60 --seed 42 --out results/my-task
```

To add a simulator to the browser workbench, register its factory in `dist/worker.js`, add the task option/controls in HTML and app.js, and provide a renderer and metric labels. Rebuild the offline HTML; add any new dependency modules in `scripts/package.py`. Include sanity checks, impossible-design controls and model sensitivity tests.

Formula tasks contain `name`, `description`, `genes`, optional `constants`, ordered `metrics`, `constraints`, and ordered `objectives`. Metrics may reference genes/constants and earlier metrics. Functions: abs, sqrt, sin, cos, tan, exp, log, min, max, pow. Operators + - * / ^ and parentheses; constants pi and e. Angles are radians; powers associate right-to-left and -2^2 is -4. No object properties, arbitrary functions or JS evaluation are allowed.

Constraints use `{expression, op:'<='|'>=', limit:number}`. Objectives use `{metric, direction:'min'|'max'|'target', target?:number}`. Undefined/non-finite evaluations fail. Formula tasks use midpoint genes as a seed. Units and the appropriateness of the mathematical model are the task author's responsibility.

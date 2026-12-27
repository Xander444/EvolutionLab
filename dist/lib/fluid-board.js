import { FluidQueue } from './fluid-queue.js';
import { download } from './export.js';

export function fluidBoard(
  root,
  { classic = false, worker, read, write, validate, show, error, level = () => 1 },
) {
  root.className = 'panel fluid-board';
  const slots = Math.max(1, Math.min(8, (globalThis.navigator?.hardwareConcurrency || 4) - 1));
  root.innerHTML = `<div class="fl-head">
  <div class="fl-tools"><select data-k="design" aria-label="Active design"></select>
  <input data-k="name" aria-label="Design name" placeholder="Design name">
  <button data-k="copy">Duplicate</button><button data-k="new">New</button><button data-k="remove">Remove</button>
  <button data-k="save">Save designs</button></div>
  <div class="fl-tools"><label>Parallel runs <input data-k="limit" type="number" min="1" max="${slots}" value="${Math.min(slots, 2)}"></label>
  <span data-k="total" role="status"></span></div></div>
  <div class="fl-tools"><select data-k="scope" aria-label="Designs to run"><option value="one">Current design</option><option value="all">All designs</option></select>
  <label>Simulations per design <input data-k="count" type="number" min="1" value="1"></label>
  <select data-k="trials" hidden aria-label="Batch motion"><option value="mix">Carry mix</option><option value="selected">Selected motion</option></select>
  <button class="primary" data-k="simulate">Simulate</button><button data-k="search">Evolve</button>
  <span data-k="note"></span></div>
  <div data-k="list" hidden><div class="fl-scroll"><table><thead><tr><th>Run</th><th>Test</th><th>Status</th><th>Mean mL</th><th>Worst mL</th><th>${classic ? 'Peak mL/s' : 'Deck mL'}</th><th>${classic ? 'Bench' : 'Sip'} mL/s</th><th>Actions</th></tr></thead><tbody></tbody></table></div>
  <div class="fl-tools"><button data-k="csv">Results CSV</button><button data-k="clear">Clear finished</button></div></div>`;
  const field = (k) => root.querySelector('[data-k="' + k + '"]');
  const body = root.querySelector('tbody'),
    rows = new Map(),
    designs = [];
  let current,
    serial = 0;
  const queue = new FluidQueue(worker, update, +field('limit').value);
  const label = (d) => d.name.trim() || 'Design ' + d.id;
  function select(d) {
    current = d;
    const select = field('design');
    if (select.options.length !== designs.length) {
      select.replaceChildren();
      for (const x of designs) select.add(new Option(label(x), x.id));
    }
    field('design').value = d.id;
    field('name').value = d.name;
    field('remove').disabled = designs.length === 1;
    write(d.setup, d.pin, d.level, d.checkpoint);
  }
  function add(setup, name, checkpoint, pin, resolution = level()) {
    const d = {
      id: ++serial,
      name: name || 'Design ' + serial,
      setup: validate(setup),
      pin,
      level: resolution,
      checkpoint,
    };
    designs.push(d);
    select(d);
    return d;
  }
  function sync(setup, pin, checkpoint) {
    if (current) Object.assign(current, { setup, pin, checkpoint, level: level() });
  }
  function load(data, name) {
    if (data.format === 'fluid-designs') {
      if (!Array.isArray(data.designs) || !data.designs.length || data.classic !== classic)
        throw Error('Open this design set in the matching lab.');
      const batch = data.designs.map((d) => ({
        setup: validate(d.setup),
        name: String(d.name),
        level: [1, 2, 3].includes(d.level) ? d.level : level(),
      }));
      for (const d of batch) designs.push({ ...d, id: ++serial });
      select(designs.at(-batch.length));
    } else add(data, name);
  }
  field('design').onchange = (e) => select(designs.find((d) => d.id === +e.target.value));
  field('name').oninput = (e) => {
    current.name = e.target.value;
    field('design').selectedOptions[0].textContent = label(current);
  };
  field('copy').onclick = () =>
    add(structuredClone(current.setup), label(current) + ' copy', null, current.pin);
  field('new').onclick = () => add();
  field('remove').onclick = () => {
    if (designs.length > 1) {
      const i = designs.indexOf(current);
      designs.splice(i, 1);
      select(designs[i] || designs.at(-1));
    }
  };
  field('save').onclick = () =>
    download(
      'fluid-designs.json',
      JSON.stringify({
        format: 'fluid-designs',
        classic,
        designs: designs.map((d) => ({ name: label(d), setup: d.setup, level: d.level })),
      }),
    );
  field('limit').onchange = (e) => {
    if (e.target.checkValidity() && e.target.valueAsNumber >= 1) queue.limit = +e.target.value;
    e.target.value = queue.limit;
    queue.pump();
  };
  function note() {
    const single = +field('count').value <= 1;
    field('trials').hidden = single;
    field('note').textContent =
      (single
        ? 'One uses the selected motion.'
        : field('trials').value === 'selected'
          ? 'Vary conditions while keeping each design’s motion.'
          : 'Sample a mix of carrying motions.') + ' Evolution uses each design’s budget.';
  }
  note();
  field('count').oninput = field('trials').onchange = note;
  function submit(action, all = false, resume = null) {
    try {
      read();
      const count = action === 'simulate' ? +field('count').value : 1;
      if (!Number.isSafeInteger(count) || count < 1)
        throw Error('Enter a positive whole number of simulations.');
      error('');
      for (const d of all ? designs : [current]) {
        const job = queue.add({
          action,
          classic,
          name: label(d),
          design: d.id,
          setup: d.setup,
          level: d.level,
          count,
          selected: action === 'simulate' && (count === 1 || field('trials').value === 'selected'),
          checkpoint: resume,
        });
        d.latest = job.id;
      }
    } catch (e) {
      error(e.message);
    }
  }
  for (const k of ['simulate', 'search']) field(k).onclick = () => submit(k, field('scope').value === 'all');
  const fmt = (n) => (Number.isFinite(n) ? n.toFixed(3) : '—');
  const metrics = (j) => j.result?.candidate?.metrics || j.result || {};
  function status(j) {
    if (j.error) return j.error;
    if (j.status === 'done') {
      if (j.action === 'search')
        return !j.result.candidate.viable ? 'Failed limits' : j.result.improved ? 'Improved' : 'No gain';
      return j.result.extreme ? 'Done · large waves' : 'Done';
    }
    const p = j.progress;
    if (!p || j.status !== 'running') return j.status;
    if (p.stage === 'screen') {
      const rate = ((p.evaluations - j.prior) * 1000) / Math.max(1, performance.now() - j.start);
      return (
        'Gen ' +
        p.generation +
        '/' +
        p.generations +
        ' · ' +
        p.evaluations +
        ' designs · ' +
        rate.toFixed(1) +
        '/s · best ' +
        fmt(p.best) +
        ' · avg ' +
        fmt(p.average) +
        ' · ' +
        Math.round(p.feasible * 100) +
        '% feasible · diversity ' +
        fmt(p.diversity)
      );
    }
    return p.stage ? p.stage + ' ' + p.index + '/' + p.total : 'Gen ' + p.n + '/' + p.generations;
  }
  function openJob(j) {
    if (
      current.id !== j.design ||
      JSON.stringify(current.setup) !== JSON.stringify(j.setup) ||
      j.level !== level()
    )
      add(structuredClone(j.setup), j.name + ' #' + j.id, null, null, j.level);
    if (j.action === 'search' && j.result) show(j.result);
  }
  function update(j) {
    let row = rows.get(j);
    if (j.status === 'removed') {
      row.remove();
      rows.delete(j);
    } else {
      if (!row) {
        row = body.insertRow(0);
        rows.set(j, row);
        for (let i = 0; i < 8; i++) row.insertCell();
        row.cells[0].textContent = '#' + j.id + ' ' + j.name;
        row.cells[1].textContent =
          j.action === 'search'
            ? 'Evolve · ' + j.setup.budget
            : (j.count === 1
                ? j.setup.motion
                : j.count + ' × ' + (j.selected ? j.setup.motion : 'carry mix')) +
              (classic ? '' : ' · ' + ['', 'fast', 'mid', 'fine'][j.level]);
      }
      row.cells[2].textContent = status(j);
      const m = metrics(j);
      for (const [i, k] of ['mean', 'worst', classic ? 'peak' : 'retained', 'flow'].entries())
        row.cells[i + 3].textContent = fmt(m[k]);
      const worst = m.worstCase;
      if (worst && j.count > 1) {
        const detail = document.createElement('details'),
          title = document.createElement('summary');
        title.textContent = fmt(m.worst);
        detail.append(
          title,
          'Trial ' +
            worst.trial +
            ' · ' +
            worst.motion +
            ' · ' +
            fmt(worst.conditions.freeboard) +
            ' mm freeboard',
        );
        row.cells[4].replaceChildren(detail);
      }
      const actions = row.cells[7],
        key = j.status + (j.progress?.stage || '');
      if (actions.dataset.state === key) return;
      actions.dataset.state = key;
      actions.replaceChildren();
      function button(text, fn) {
        const b = document.createElement('button');
        b.textContent = text;
        b.onclick = fn;
        actions.append(b);
      }
      if (
        j.status === 'running' &&
        !classic &&
        j.action === 'search' &&
        (!j.progress || j.progress.stage === 'screen')
      )
        button('Pause', () => queue.pause(j));
      if (j.status === 'paused') {
        button('Resume', () => queue.resume(j));
        button('Checkpoint', () =>
          download(
            'lid-checkpoint.json',
            JSON.stringify({ format: 'lid-checkpoint', checkpoint: j.checkpoint }),
          ),
        );
      }
      if (['queued', 'running', 'pausing'].includes(j.status)) button('Stop', () => queue.stop(j));
      else {
        button(j.action === 'search' && j.result ? 'Report' : 'Open design', () => openJob(j));
        if (j.result)
          button('JSON', () =>
            download(
              'fluid-run-' + j.id + '.json',
              JSON.stringify({
                setup: j.setup,
                level: j.level,
                count: j.count,
                selected: j.selected,
                report: j.result,
              }),
            ),
          );
        if (j.status !== 'paused')
          button('Repeat', () =>
            queue.add({
              action: j.action,
              classic,
              design: j.design,
              name: j.name,
              setup: j.setup,
              count: j.count,
              selected: j.selected,
              level: j.level,
            }),
          );
        button('Remove', () => queue.remove(j));
      }
      if (
        j.status === 'done' &&
        j.action === 'search' &&
        current?.latest === j.id &&
        JSON.stringify(current.setup) === JSON.stringify(j.setup)
      )
        show(j.result);
    }
    field('list').hidden = !rows.size;
    field('total').textContent =
      queue.running.size + ' active · ' + queue.pending.size + ' queued · ' + rows.size + ' total';
  }
  field('clear').onclick = () => {
    for (const j of queue.jobs) if (['done', 'stopped', 'failed'].includes(j.status)) queue.remove(j);
  };
  field('csv').onclick = () => {
    const data = [
      'run,design,mode,motion,seed,resolution,trials,mean_ml,worst_ml,deck_ml,flow_ml_s,score,extreme,worst_trial,worst_motion,worst_freeboard_mm,peak_ml_s',
    ];
    for (const j of queue.jobs)
      if (j.result) {
        const m = metrics(j);
        const name = j.name.replace(/^([\s=+@-])/, "'$1").replaceAll('"', '""');
        data.push(
          [
            j.id,
            '"' + name + '"',
            j.action,
            j.action === 'search' ? 'holdout' : j.selected ? j.setup.motion : 'carry mix',
            j.setup.seed,
            classic ? 'classic' : j.action === 'search' ? 'holdout' : j.level,
            j.result.testN || j.count,
            m.mean,
            m.worst,
            m.retained,
            m.flow,
            m.score,
            m.extreme,
            m.worstCase?.trial,
            m.worstCase?.motion,
            m.worstCase?.conditions.freeboard,
            classic && j.action === 'simulate' ? m.peak : undefined,
          ].join(','),
        );
      }
    download('fluid-runs.csv', data.join('\n'), 'text/csv');
  };
  return { add, load, sync, submit };
}

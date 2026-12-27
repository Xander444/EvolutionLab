import {
  lidSetup,
  lidDrives,
  lidBudgets,
  lidRanges,
  lidActive,
  lidRecord,
  lidMethods,
} from './lid-schema.js';
import { lidReferences, lidReference, lidBudget } from './lid-search.js';
import { lidSection } from './lid-section.js';
import { lidView, lidGraph } from './lid-view.js';
import { lidGeometry } from './lid-shape.js';
import { fluidCup } from './fluid.js';
import { stepFields } from './step-dialog.js';
import { stepFluid } from './step-parts.js';
import { download } from './export.js';

const lidLabel = (k) => k.replace(/([A-Z])/g, ' $1').replace(/^./, (x) => x.toUpperCase());
const lidOptions = (map) =>
  Object.entries(map)
    .map(([key, label]) => '<option value="' + key + '">' + label + '</option>')
    .join('');
const lidFmt = (x) => (Number.isFinite(x) ? x.toFixed(3) : '—');
const lidCSV = (rows, keys) =>
  [keys.join(','), ...rows.map((row) => keys.map((k) => row[k] ?? '').join(','))].join('\n');
const lidUnits = {
  frequency: 'Hz',
  acceleration: 'm/s²',
  angle: '°',
  duration: 's',
  target: 'mL/s',
  tolerance: '± mL/s',
  density: 'kg/m³',
  dynamicViscosity: 'Pa·s',
  surfaceTension: 'N/m',
  gravity: 'm/s²',
  temperatureC: '°C',
  contactAngle: '°',
  azimuth: '°',
  suctionPa: 'Pa',
  drainSlope: '°',
  channelAngle: '°',
  solidDensity: 'g/cm³',
  deckTilt: '°',
};
function lidPanel() {
  const opts = (keys) => lidOptions(Object.fromEntries(keys.map((x) => [x, lidLabel(x)])));
  return `<div class="fl-title"><div><div class="eyebrow">FLUID LAB / 02</div><h1>Lid workbench</h1></div>
 <div class="fl-tools"><button id="lClassic">Classic lab</button><label class="file-button">Load setup<input id="lLoad" type="file" accept=".json"></label><button id="lSave">Save setup</button>
 <select id="lFormat" aria-label="Export format">${opts(['step', 'stl', 'obj', 'scad'])}</select><button id="lCAD">Export CAD</button></div></div>
 <p id="lError" role="alert"></p>
 <div class="fl-layout"><aside class="panel l-side">
 <nav class="switches"><button id="lDesign" aria-pressed="true">Design</button><button id="lExperiment" aria-pressed="false">Experiment</button></nav>
 <fieldset id="lForm">
 <div id="lDimensions">
 <div class="fl-head"><h2>Geometry</h2><span>mm · lock ✓</span></div>
 <select id="lReference" aria-label="Reference designs"><option value="">Choose a reference…</option>${opts(Object.keys(lidReferences))}</select>
 <button id="lImport">Import STEP / STL</button>
 <div id="lFields"></div>
 <label class="fl-select">Manufacturing<select id="lMethod">${lidOptions({ concept: 'Concept', fdm: 'FDM', resin: 'Resin', injection: 'Injection moulding', thermoform: 'Thermoforming' })}</select></label>
 <p id="lFit"></p>
 <details><summary>Constraints and section fixtures</summary>
 <p>Enter one expression per line. Each must be ≤ 0. Use dimensions, material (cm³), mass (g) and normalGauge. For example, width + 2 * over - 28</p>
 <textarea id="lRules" rows="3" aria-label="Design constraints"></textarea>
 <p>Section-only particle sensor in mm · left, bottom, right, top</p>
 <input id="lSensor" aria-label="Particle sensor bounds">
 <button id="lApplyRules">Apply</button><div id="lFixtures"></div></details>
 <details><summary>Search ranges and increments</summary><p>Min, max, step. Zero step is continuous. Add optional keys such as shape or baffles to evolve them. Unlisted optional fields stay fixed.</p>
 <textarea rows="14" id="lRanges" aria-label="Search space"></textarea><button id="lEditRanges">Apply ranges</button></details></div>
 <div id="lConditions" hidden>
 <div class="fl-head"><h2>Motion &amp; fluid</h2></div>
 <label class="fl-select">Preview motion<select id="lMotion">${lidOptions(lidDrives)}</select></label>
 <label class="file-button">Import motion<input id="lRecord" type="file" accept=".csv,.json"></label>
 <div id="lTests"></div>
 <details><summary>Validation and weights</summary><p>Flow limits apply to the nominal sip. The retained limit applies to mean surface volume.</p><textarea rows="14" id="lLimits" aria-label="Validation and objective"></textarea><button id="lEditLimits">Apply criteria</button></details>
 <label class="fl-select">Search method<select id="lAlgorithm"><option value="adaptive">Adaptive · feature seeds</option><option value="previous">Previous · standard evolution</option><option value="random">Random baseline</option></select></label>
 <label class="fl-select">Search budget<select id="lBudget">${opts([...Object.keys(lidBudgets), 'custom'])}</select></label>
 <label class="fl-field" id="lCustomGroup">Population, generations, training, holdout<input id="lCustom"></label>
 </div></fieldset>
 <p id="lWork"></p>
 <div class="fl-tools"><button class="primary" id="lRun">Evolve lid</button><button id="lPause" hidden>Pause</button><button id="lStop" hidden>Stop</button><button id="lCheckpoint" hidden>Save checkpoint</button></div>
 <p id="lProgress" role="status"></p></aside>
 <div class="fl-display"><section class="panel fl-sim">
 <div class="fl-head"><h2 id="lTitle">Walking</h2><div class="fl-tools"><select id="lLevel" aria-label="Solver resolution"><option value="1">Fast</option><option value="2" selected>Intermediate</option><option value="3">Fine grid</option></select><button id="lPin">Pin baseline</button></div></div>
 <div id="lViews"><canvas width="840" height="590" id="lMesh" aria-label="Lid mesh"></canvas><canvas hidden width="840" height="590" id="lBaseline" aria-label="Baseline lid"></canvas></div>
 <div class="fl-tools l-tools"><select id="lMode" aria-label="Rendering"><option value="mesh">3D lid</option><option value="cut">Cup section</option><option value="particles">Particle study · 2D</option></select>
 <label id="lZoomLabel">Zoom <input type="range" id="lZoom" value="1" min=".5" max="2" step=".05"></label>
 <label id="lSliceLabel" hidden>Section y <input type="range" id="lSlice" value="0" min="-35" max="35"></label>
 <button id="lParticle" hidden>Run section</button><span id="lStatus"></span></div>
 <div id="lMetrics" class="fl-metrics"></div>
 <div class="fl-player">
 <div class="fl-head"><select id="lPlot" aria-label="Trace series">${lidOptions({ escaped: 'External spill · mL', flow: 'Drinking · mL/s', surface: 'On deck · mL', returned: 'Returned · mL', channel: 'Channel · mL', cup: 'Cup · mL', consumed: 'Consumed · mL', airPa: 'Air pressure drop · Pa', residual: 'Volume error · mL' })}</select><b id="lPoint"></b><button id="lTrace">Trace CSV</button></div>
 <canvas width="900" height="104" id="lChart"></canvas>
 <div class="fl-tools"><button id="lPlay">Play</button><button id="lRestart" aria-label="Restart">↺</button><button id="lStep" aria-label="Single step">+1</button>
 <input id="lTime" type="range" value="0" min="0" max="0" aria-label="Time">
 <span id="lClock"></span><select id="lSpeed" aria-label="Playback speed"><option>.25</option><option>.5</option><option selected>1</option><option>2</option></select></div>
 <p id="lCaution"></p></div></section>
 <section class="panel fl-results" id="lResults" hidden>
 <div class="fl-head"><h2>Search results</h2><div class="fl-tools"><button id="lReport">Results JSON</button><button id="lRows">Trials CSV</button></div></div>
 <p id="lDecision"></p><div id="lCompare"></div><h3>Best feasible score ↓</h3><canvas width="900" height="104" id="lTrend"></canvas>
 <label>Holdout motion <select id="lTrial"></select></label><p id="lTrialInfo"></p>
 <h3>Pareto choices · intermediate tests</h3>
 <svg id="lScatter" viewBox="0 0 580 178" role="img" aria-label="Intermediate spill and sip flow"></svg><div id="lFront"></div><p>Choose a row to apply its geometry. Only the selected finalist received the fine-grid holdout test.</p></section>
 <section class="panel fl-results"><div class="fl-head"><h2>Local sensitivity</h2><button id="lSensitivity">Test current lid</button></div>
 <p>Changes from the lower to the upper value, one field at a time. Includes locked fields. Five paired intermediate motions plus the drinking tests.</p><div class="fl-scroll" id="lSlopes"></div></section>
 <details class="panel fl-guide"><summary>Assumptions and field guide</summary>
 <p>Lengths are mm. Freeboard measures the air gap below the nominal rim. Cd and inlet Cd describe discharge losses. Contact angle controls capillary entry pressure. Set measured viscosity and density separately. Temperature adjusts air density. Blockage is a fraction from 0 to 1.</p>
 <p>All three grids use modal slosh plus a surface film. Markers indicate pooled volume at cell centres. The optional particle section is qualitative and ignores paths outside its plane, including side inlets. The search excludes that diagnostic.</p>
 <p>High waves, glugging, extreme tilt and small passages need physical verification. CAD is a clamped test fixture without a qualified seal. Use cold water only. Save JSON to preserve parameters alongside CAD.</p></details>
 </div></div>`;
}
export function installLid(openStep, toggle, classic) {
  const el = (id) => document.getElementById('l' + id),
    root = document.getElementById('lidV2');
  root.innerHTML = lidPanel();
  const view = lidView(el('Mesh')),
    baseView = lidView(el('Baseline'));
  let setup, mesh, trace, comparison, pin, report, run, checkpoint, animation, source;
  const workers = new Map();
  function kill(key) {
    workers.get(key)?.terminate();
    workers.delete(key);
  }
  function error(msg) {
    el('Error').textContent = msg || setup?.warnings.join(' · ') || '';
  }
  function launch(key, args, done) {
    kill(key);
    if (!source)
      source = window.EVOLUTION_LID_SOURCE
        ? URL.createObjectURL(new Blob([window.EVOLUTION_LID_SOURCE], { type: 'text/javascript' }))
        : new URL('../lid-worker.js', import.meta.url);
    const w = new Worker(source, { type: 'module' });
    workers.set(key, w);
    const fail = (message) => {
      kill(key);
      if (key === 'run') busy(false);
      if (key === 'export') el('CAD').disabled = false;
      error(message);
    };
    w.onerror = (e) => fail(e.message || 'Worker failed');
    w.onmessage = ({ data }) => {
      if (data.error) return fail(data.error);
      if (!data.progress && !data.checkpoint) kill(key);
      done(data);
    };
    w.postMessage({ setup, ...args });
    return w;
  }
  const stop = () => {
    cancelAnimationFrame(animation);
    animation = 0;
    el('Play').textContent = 'Play';
  };
  function point(i) {
    if (!trace) return;
    el('Time').value = i;
    view.draw(i);
    if (comparison) baseView.draw(i);
    const f = trace.frames[i],
      key = el('Plot').value;
    el('Clock').textContent = f.t.toFixed(2) + ' s';
    el('Point').textContent =
      (key === 'residual' ? f[key].toExponential(2) : lidFmt(f[key])) +
      (comparison ? ' / ' + lidFmt(comparison.frames[i][key]) : '');
    lidGraph(
      el('Chart'),
      trace.frames.map((x) => x[key]),
      i / (trace.frames.length - 1),
    );
  }
  el('Play').onclick = () => {
    if (animation || !trace) return stop();
    const start = performance.now(),
      i = +el('Time').value === trace.frames.length - 1 ? 0 : +el('Time').value;
    const tick = (now) => {
      const j = Math.min(
        trace.frames.length - 1,
        i + Math.floor(((now - start) * 0.001 * Number(el('Speed').value)) / trace.frames[1].t),
      );
      point(j);
      if (j === trace.frames.length - 1) stop();
      else animation = requestAnimationFrame(tick);
    };
    el('Play').textContent = 'Pause';
    animation = requestAnimationFrame(tick);
  };
  el('Time').oninput = () => {
    stop();
    point(+el('Time').value);
  };
  el('Restart').onclick = () => {
    stop();
    point(0);
  };
  el('Step').onclick = () => {
    stop();
    point(Math.min(+el('Time').max, +el('Time').value + 1));
  };
  el('Plot').onchange = () => point(+el('Time').value);
  el('Chart').onclick = (e) => {
    stop();
    point(Math.round((e.offsetX / el('Chart').clientWidth) * +el('Time').max));
  };
  el('Zoom').oninput = () => [view, baseView].forEach((v) => v.zoom(+el('Zoom').value));
  function mode() {
    const cut = el('Mode').value !== 'mesh',
      particle = el('Mode').value === 'particles';
    kill('particle');
    el('SliceLabel').hidden = !cut;
    el('ZoomLabel').hidden = cut;
    el('Particle').hidden = !particle;
    el('Status').textContent = particle
      ? 'Qualitative slice · no transverse flow'
      : cut
        ? 'Section · modal surface'
        : 'Drag to rotate · blue shows pools';
    for (const v of [view, baseView])
      if (v === view || comparison) v.section(cut ? +el('Slice').value || 0.013 : null);
  }
  el('Mode').onchange = el('Slice').oninput = mode;
  el('Particle').onclick = () => {
    if (!mesh || !trace) return error('Wait for a valid mesh and motion.');
    if (workers.has('particle')) {
      kill('particle');
      mode();
      return;
    }
    el('Status').textContent = 'Solving particles… click Run again to cancel';
    launch('particle', { action: 'section', cut: +el('Slice').value || 0.013, mesh }, ({ particles }) => {
      view.particles(particles);
      el('Status').textContent = particles.initial + ' particles · qualitative only';
      point(0);
    });
  };
  function metrics() {
    if (!trace) return;
    el('Metrics').innerHTML = [
      ['Escaped', 'escaped'],
      ['On deck', 'surface'],
      ['Returned', 'returned'],
      ['Consumed', 'consumed'],
    ]
      .map(
        ([name, k]) =>
          '<div>' +
          name +
          ' · mL<strong>' +
          lidFmt(trace[k]) +
          (comparison ? '<small> / ' + lidFmt(comparison[k]) + '</small>' : '') +
          '</strong></div>',
      )
      .join('');
    el('Caution').textContent =
      (comparison ? 'Left / right values show current / pinned lid. ' : '') +
      'Peak ' +
      lidFmt(trace.peak) +
      ' mL/s · volume error ' +
      trace.error.toExponential(2) +
      ' mL. ' +
      (trace.extreme
        ? 'Large displacement. Linear slosh may be unreliable.'
        : 'Reduced model · no physical validation.');
    point(+el('Time').value);
  }
  function preview() {
    stop();
    mesh = trace = comparison = null;
    for (const key of ['particle', 'mesh', 'preview', 'base', 'baseMesh']) kill(key);
    const level = +el('Level').value,
      geo = lidGeometry(setup);
    el('Play').disabled = false;
    el('Time').value = el('Time').max = 0;
    el('Metrics').textContent = 'Solving motion…';
    el('Title').textContent = lidDrives[setup.motion];
    el('Fit').textContent =
      geo.errors.join(' · ') ||
      'Estimated solid volume ' +
        geo.material.toFixed(2) +
        ' cm³ · ' +
        geo.mass.toFixed(1) +
        ' g · sampled minimum ' +
        geo.normalGauge.toFixed(2) +
        ' mm';
    el('CAD').disabled = !!geo.errors.length;
    el('Baseline').hidden = !pin;
    view.reset(setup, level);
    mode();
    if (!geo.errors.length)
      launch('mesh', { action: 'mesh' }, (data) => {
        mesh = data.mesh;
        view.mesh(mesh);
      });
    launch('preview', { action: 'preview', level }, (data) => {
      trace = data.trace;
      el('Time').max = trace.frames.length - 1;
      metrics();
    });
    if (pin) {
      const other = {
        ...setup,
        lid: pin.lid,
        guard: pin.guard,
        searchSpace: pin.searchSpace,
        locks: pin.locks,
      };
      baseView.reset(other, level);
      launch('baseMesh', { action: 'mesh', setup: other }, (data) => baseView.mesh(data.mesh));
      launch('base', { action: 'preview', setup: other, level }, (data) => {
        comparison = data.trace;
        mode();
        metrics();
      });
    }
  }
  function field(group, k) {
    const obj = group ? setup[group] : setup,
      v = obj[k],
      range = lidRanges[k],
      name = lidLabel(k) + (lidUnits[k] ? ' (' + lidUnits[k] + ')' : '');
    const row = document.createElement('div');
    row.className = 'fl-field';
    const label = document.createElement('label');
    label.textContent = name;
    row.append(label);
    const input = document.createElement(typeof v === 'string' ? 'select' : 'input');
    label.htmlFor = input.id = 'lid-' + k;
    if (typeof v === 'string') for (const option of range) input.add(new Option(option, option));
    else if (typeof v === 'boolean') {
      input.type = 'checkbox';
      input.checked = v;
    } else {
      input.type = 'number';
      input.step = group === 'lid' ? setup.searchSpace[k]?.[2] || 'any' : 'any';
      if (group === 'lid') {
        const [min, max] = setup.searchSpace[k] || range;
        input.min = min;
        input.max = max;
      }
    }
    input.value = v;
    row.append(input);
    input.onchange = () => {
      const value =
        typeof v === 'number' ? input.valueAsNumber : typeof v === 'boolean' ? input.checked : input.value;
      change(
        (s) => {
          (group ? s[group] : s)[k] = value;
          if (k === 'guardEnabled') s.guard = value;
        },
        input,
        k === 'guardEnabled' || k === 'lipHeight' || k === 'shape' || k === 'lipWidth',
      );
    };
    if (group === 'lid') {
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.setAttribute('aria-label', 'Lock ' + name);
      box.checked = setup.locks.includes(k) || !setup.searchSpace[k];
      box.disabled = !setup.searchSpace[k];
      box.title = box.disabled ? 'Fixed until added to search space' : 'Keep fixed during evolution';
      box.onchange = () =>
        change((s) => (s.locks = box.checked ? [...s.locks, k] : s.locks.filter((x) => x !== k)), box);
      row.append(box);
      if (!lidActive(k, setup.lid)) {
        input.disabled = true;
        row.title = 'Inactive for the current opening, guard or lip';
        row.classList.add('l-off');
      }
    }
    return row;
  }
  function group(host, title, section, keys, open = false) {
    const details = document.createElement('details'),
      body = document.createElement('div');
    details.open = open;
    body.className = section === 'lid' ? 'fl-dims' : 'fl-pair';
    details.innerHTML = '<summary>' + title + '</summary>';
    for (const k of keys) body.append(field(section, k));
    details.append(body);
    el(host).append(details);
  }
  function fields() {
    const opened = [...root.querySelectorAll('#lFields details,#lTests details')].map((x) => x.open);
    el('Fields').replaceChildren();
    el('Tests').replaceChildren();
    const dims = (name, keys, open) => group('Fields', name, 'lid', keys.split(' '), open);
    dims('Drinking opening', 'shape width depth slotOffset slotElevation channelAngle slotCount', true);
    dims(
      'Deck and drainage',
      'lipHeight lipWidth lipInset deckDome deckTilt deckThickness drainSlope drainWidth skirt',
      true,
    );
    dims(
      'Vent and guard',
      'vent ventElevation ventRadialFraction ventCount guardEnabled gap over guardInletWidth baffles',
    );
    group('Fields', 'Cup', 'cup', ['diameter', 'height']);
    group('Fields', 'Material', '', ['solidDensity']);
    el('Rules').value = setup.constraints.join('\n');
    el('Sensor').value = setup.sensor.join(',');
    el('Fixtures').replaceChildren(
      ...setup.sectionSolids.map((part, index) => {
        const b = document.createElement('button');
        b.textContent = 'Remove ' + part.name + ' · y ' + part.cut;
        b.onclick = () => change((s) => s.sectionSolids.splice(index, 1), null, true);
        return b;
      }),
    );
    group('Tests', 'Test conditions', 'cup', Object.keys(fluidCup).slice(2), true);
    group('Tests', 'Motion and mouth', '', ['azimuth', 'suctionPa', 'blockage'], true);
    group('Tests', 'Fluid properties', 'fluid', [
      'density',
      'dynamicViscosity',
      'surfaceTension',
      'gravity',
      'temperatureC',
      'contactAngle',
    ]);
    group('Tests', 'Search', '', ['seed', 'workers'], true);
    root
      .querySelectorAll('#lFields details,#lTests details')
      .forEach((d, i) => (d.open = opened[i] ?? d.open));
    el('Ranges').value = JSON.stringify(setup.searchSpace, null, 1).replace(
      /\[\s+([^\]]+)\]/g,
      (_, v) => '[' + v.trim().replace(/\s+/g, ' ') + ']',
    );
    el('Limits').value = JSON.stringify(
      { validation: setup.validation, objective: setup.objective },
      null,
      2,
    );
    el('Motion').value = setup.motion;
    el('Method').value = setup.manufacturing;
    el('Budget').value = setup.budget;
    el('Algorithm').value = setup.algorithm;
    el('Custom').value = setup.custom.join(',');
  }
  el('Sensitivity').onclick = () => {
    if (workers.has('slopes')) {
      kill('slopes');
      el('Sensitivity').textContent = 'Test current lid';
      el('Slopes').textContent = 'Cancelled';
      return;
    }
    el('Sensitivity').textContent = 'Stop';
    el('Slopes').textContent = 'Preparing cases…';
    launch('slopes', { action: 'sensitivity' }, (data) => {
      if (data.progress) {
        el('Slopes').textContent = 'Checked ' + lidLabel(data.progress);
        return;
      }
      el('Sensitivity').textContent = 'Test current lid';
      el('Slopes').innerHTML =
        '<table><thead><tr><th>Field</th><th>Low → high</th><th>Δ spill · mL</th><th>Δ sip · mL/s</th><th>Δ deck · mL</th></tr></thead><tbody>' +
        data.rows
          .map(
            (x) =>
              '<tr><td>' +
              lidLabel(x.key) +
              '</td><td>' +
              x.lo +
              ' → ' +
              x.hi +
              '</td>' +
              (x.valid
                ? [x.spill, x.flow, x.retained].map((v) => '<td>' + lidFmt(v) + '</td>').join('')
                : '<td colspan="3">Geometry limit</td>') +
              '</tr>',
          )
          .join('') +
        '</tbody></table>';
    });
  };
  function apply(data, rebuild = true) {
    setup = lidSetup(data);
    kill('slopes');
    el('Sensitivity').textContent = 'Test current lid';
    el('Slopes').replaceChildren();
    error('');
    checkpoint = null;
    el('Checkpoint').hidden = true;
    el('Run').textContent = 'Evolve lid';
    el('Run').disabled = false;
    el('Results').hidden = true;
    el('Progress').textContent = '';
    if (rebuild) fields();
    const [p, n, a, b] = lidBudget(setup);
    el('Work').textContent =
      p +
      ' × ' +
      n +
      ' generations · up to ' +
      p * n +
      ' evaluations · ' +
      a +
      ' training and ' +
      b +
      ' holdout motions';
    el('CustomGroup').hidden = setup.budget !== 'custom';
    preview();
  }
  function change(edit, input, rebuild = false) {
    try {
      const s = structuredClone(setup);
      edit(s);
      apply(s, rebuild);
    } catch (e) {
      fields();
      error(e.message + ' Previous values restored.');
    }
  }
  for (const [id, k] of [
    ['Motion', 'motion'],
    ['Method', 'manufacturing'],
    ['Budget', 'budget'],
    ['Algorithm', 'algorithm'],
  ])
    el(id).onchange = (e) => change((s) => (s[k] = e.target.value));
  el('Custom').onchange = (e) => change((s) => (s.custom = e.target.value.split(',').map(Number)));
  el('ApplyRules').onclick = () =>
    change(
      (s) => {
        s.constraints = el('Rules')
          .value.split(/\n/)
          .filter((x) => x.trim());
        s.sensor = el('Sensor').value.split(',').map(Number);
      },
      null,
      true,
    );
  el('EditRanges').onclick = () =>
    change((s) => (s.searchSpace = JSON.parse(el('Ranges').value)), null, true);
  el('EditLimits').onclick = () =>
    change(
      (s) => {
        const d = JSON.parse(el('Limits').value);
        s.validation = d.validation;
        s.objective = d.objective;
      },
      null,
      true,
    );
  el('Reference').onchange = (e) => {
    const name = e.target.value;
    if (name)
      change(
        (s) => {
          s.lid = { ...s.lid, ...lidReference(name) };
          s.guard = s.lid.guardEnabled;
        },
        null,
        true,
      );
    e.target.value = '';
  };
  el('Level').onchange = preview;
  el('Pin').onclick = () => {
    pin = pin ? null : setup;
    el('Pin').textContent = pin ? 'Clear pin' : 'Pin baseline';
    preview();
  };
  const panel = (design) => {
    el('Dimensions').hidden = !design;
    el('Conditions').hidden = design;
    el('Design').setAttribute('aria-pressed', design);
    el('Experiment').setAttribute('aria-pressed', !design);
  };
  el('Design').onclick = () => panel(true);
  el('Experiment').onclick = () => panel(false);
  el('Classic').onclick = () => {
    stop();
    toggle(false);
  };
  el('Save').onclick = () => download('lid.json', JSON.stringify(setup, null, 2));
  el('Trace').onclick = () => {
    if (trace)
      download(
        'trace.csv',
        lidCSV(
          trace.frames,
          Object.keys(trace.frames[0]).filter((k) => typeof trace.frames[0][k] === 'number'),
        ),
        'text/csv',
      );
  };
  el('CAD').onclick = () => {
    const format = el('Format').value;
    el('CAD').disabled = true;
    el('Status').textContent = 'Building fine mesh…';
    launch('export', { action: 'mesh', format }, ({ file }) => {
      el('CAD').disabled = false;
      el('Status').textContent = 'CAD ready · mm';
      download('lid.' + format, file, 'application/octet-stream');
    });
  };
  function busy(active) {
    el('Form').disabled = el('Load').disabled = active;
    el('Stop').hidden = el('Pause').hidden = !active;
    el('Run').hidden = active;
    el('Pause').textContent = 'Pause';
    el('Pause').disabled = false;
    if (!active) run = null;
  }
  function show(result) {
    report = result;
    el('Results').hidden = false;
    const { base, candidate, validation, train } = report;
    el('Decision').textContent =
      (result.improved
        ? 'Finalist improved on the holdout. '
        : candidate.viable
          ? 'No holdout improvement. '
          : 'Failed holdout · ' + candidate.reason + '. ') +
      result.testN +
      ' paired motions · ' +
      candidate.metrics.extreme +
      ' large-wave cases. ' +
      (report.reranked ? 'Reranking changed the selection. ' : '') +
      'Simulation only.';
    const keys = ['mean', 'worst', 'flow', 'blocked', 'retained', 'vent', 'material', 'score'];
    const table = (id, rows, buttons) => {
      const box = el(id);
      box.className = 'fl-scroll';
      box.innerHTML =
        '<table><thead><tr><th>Design</th>' +
        ['Mean mL', 'Worst', 'Sip mL/s', 'Blocked', 'Deck mL', 'Vent', 'cm³', 'Score ↓']
          .map((k) => '<th>' + k + '</th>')
          .join('') +
        '</tr></thead><tbody>' +
        rows
          .map(
            ([name, m], i) =>
              '<tr><td>' +
              (buttons ? '<button data-row="' + i + '">' + name + '</button>' : name) +
              '</td>' +
              keys.map((k) => '<td>' + lidFmt(m[k]) + '</td>').join('') +
              '</tr>',
          )
          .join('') +
        '</tbody></table>';
      for (const b of box.querySelectorAll('button'))
        b.onclick = () => {
          const g = rows[b.dataset.row][2];
          pin = setup;
          el('Pin').textContent = 'Clear pin';
          apply({ ...setup, lid: g, guard: g.guardEnabled });
          el('Progress').textContent = 'Candidate applied. Starting lid pinned.';
          panel(true);
        };
    };
    table('Compare', [
      ['Start · holdout', base.metrics],
      ['Final · holdout', candidate.metrics],
      ['Final · training', train],
      ['Final · intermediate', validation],
    ]);
    table(
      'Front',
      report.front.map((x, i) => [
        JSON.stringify(x.g) === JSON.stringify(report.g) ? 'Finalist' : 'Option ' + (i + 1),
        x.metrics,
        x.g,
      ]),
      true,
    );
    const scores = report.history.map((x) => x.best).filter(Number.isFinite);
    lidGraph(el('Trend'), scores.length ? scores : [0]);
    const trial = el('Trial');
    trial.replaceChildren(
      ...candidate.rows.map((row, i) => new Option(i + 1 + ' · ' + lidDrives[row.motion], i)),
    );
    trial.onchange = () => {
      const row = candidate.rows[+trial.value],
        a = base.rows?.[+trial.value],
        c = row.conditions;
      el('TrialInfo').textContent =
        c.freeboard +
        ' mm freeboard · ' +
        c.azimuth +
        '° · ' +
        c.acceleration +
        ' m/s² · ' +
        c.frequency +
        ' Hz. Spill ' +
        lidFmt(row.escaped) +
        ' vs ' +
        lidFmt(a?.escaped) +
        ' mL. Deck ' +
        lidFmt(row.surface) +
        ' mL. Returned ' +
        lidFmt(row.returned) +
        ' mL.';
    };
    trial.onchange();
    const candidates = report.promoted.filter((x) => Number.isFinite(x.metrics.mean));
    const maxQ = Math.max(...candidates.map((x) => x.metrics.flow), setup.cup.target) * 1.1;
    const maxS = Math.max(...candidates.map((x) => x.metrics.mean), 0.001) * 1.05;
    el('Scatter').innerHTML =
      '<path d="M54 12V145H566" stroke="#9cb2bd" fill="none"/><g fill="#375467" font-size="11"><text x="55" y="171">0</text><text x="260" y="171">Drink · mL/s</text><text x="520" y="171">' +
      lidFmt(maxQ) +
      '</text><text x="0" y="12">' +
      lidFmt(maxS) +
      '</text><text x="0" y="80">Spill mL</text></g>' +
      candidates
        .map(
          (x) =>
            '<circle cx="' +
            (54 + (510 * x.metrics.flow) / maxQ) +
            '" cy="' +
            (145 - (130 * x.metrics.mean) / maxS) +
            '" r="5" fill="' +
            (x.viable ? '#008675' : '#d57c42') +
            '"><title>' +
            lidFmt(x.metrics.mean) +
            ' mL / ' +
            lidFmt(x.metrics.flow) +
            ' mL/s</title></circle>',
        )
        .join('');
    el('Progress').textContent = result.evaluations + ' evaluations complete.';
  }
  el('Report').onclick = () => download('lid-results.json', JSON.stringify({ setup, report }, null, 2));
  el('Rows').onclick = () => {
    const rows = [...report.candidate.rows, ...report.candidate.sip].map(({ conditions, ...row }) => ({
      ...conditions,
      ...row,
    }));
    download('trials.csv', lidCSV(rows, Object.keys(rows[0])), 'text/csv');
  };
  el('Run').onclick = () => {
    if (run) return;
    busy(true);
    error('');
    el('Results').hidden = true;
    el('Progress').textContent = 'Preparing scenarios…';
    const start = performance.now(),
      prior = checkpoint?.state.evaluations || 0;
    run = launch('run', { action: 'search', resume: checkpoint }, (data) => {
      if (data.checkpoint) {
        checkpoint = data.checkpoint;
        el('Pause').textContent = 'Resume';
        el('Pause').disabled = false;
        el('Checkpoint').hidden = false;
        el('Progress').textContent = 'Paused at generation ' + checkpoint.history.length;
        return;
      }
      if (data.progress) {
        const p = data.progress,
          rate = ((p.evaluations - prior) * 1000) / (performance.now() - start);
        if (p.stage !== 'screen') el('Pause').disabled = true;
        el('Progress').textContent =
          p.stage === 'screen'
            ? 'Gen ' +
              p.generation +
              '/' +
              p.generations +
              ' · ' +
              p.evaluations +
              ' evaluations · ' +
              rate.toFixed(1) +
              '/s · ~' +
              Math.ceil(((p.generations - p.generation) * lidBudget(setup)[0]) / rate) +
              ' s screening · best ' +
              lidFmt(p.best) +
              ' · average ' +
              lidFmt(p.average) +
              ' · ' +
              Math.round(p.feasible * 100) +
              '% feasible · diversity ' +
              lidFmt(p.diversity)
            : (p.stage === 'rerank' ? 'Intermediate check ' : 'Fine holdout ') + p.index + '/' + p.total;
        return;
      }
      busy(false);
      checkpoint = null;
      el('Run').textContent = 'Evolve lid';
      el('Checkpoint').hidden = true;
      show(data.result);
    });
  };
  el('Pause').onclick = () => {
    if (el('Pause').textContent === 'Resume') {
      run.postMessage({ action: 'resume' });
      el('Pause').textContent = 'Pause';
    } else {
      el('Pause').disabled = true;
      run.postMessage({ action: 'pause' });
    }
  };
  el('Checkpoint').onclick = () =>
    download('lid-checkpoint.json', JSON.stringify({ format: 'lid-checkpoint', checkpoint }));
  el('Stop').onclick = () => {
    kill('run');
    busy(false);
    el('Progress').textContent = 'Stopped.';
    el('Run').textContent = checkpoint ? 'Resume checkpoint' : 'Evolve lid';
  };
  function open(data) {
    if (data && run) throw Error('Stop the advanced run before loading a new project.');
    if (data?.format === 'lid-checkpoint') {
      apply(data.checkpoint.setup);
      checkpoint = data.checkpoint;
      el('Run').textContent = 'Resume checkpoint';
    } else if (data || !setup) apply(data || lidSetup());
    toggle(true);
  }
  for (const id of ['Load', 'Record'])
    el(id).onchange = async (e) => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file) return;
      try {
        if (file.size > 12000000) throw Error('Choose a file under 12 MB');
        const text = await file.text();
        if (run) return;
        if (id === 'Record') apply({ ...setup, record: lidRecord(text), motion: 'recorded' });
        else {
          const data = JSON.parse(text);
          if (data.format === 'fluid-lab-1') {
            classic(data);
            stop();
            toggle(false);
          } else open(data);
        }
      } catch (e) {
        error(e.message);
      }
    };
  el('Import').onclick = () =>
    openStep({
      roles: [
        ['fixture', 'Fixed boundary · current particle slice'],
        ['lid', 'Flat lid · detect'],
        ['cup', 'Cup bore'],
        ['slot', 'Slot tool'],
        ['guard', 'Guard'],
        ['vent', 'Vent tool'],
        ...[
          'diameter',
          'height',
          ...Object.keys(lidRanges).filter((k) => typeof setup.lid[k] === 'number'),
        ].map((k) => ['map-' + k, 'Measure · ' + lidLabel(k)]),
      ],
      preview(role, geo, name, options) {
        if (role === 'fixture') {
          const cut = +el('Slice').value || 0.013;
          const edges = geo.meshes.flatMap((m) => lidSection({ vertices: m.v, indices: m.indices }, cut));
          if (!edges.length || edges.length > 1500)
            throw Error('Choose a slice that intersects 1–1,500 edges.');
          return {
            description:
              edges.length +
              ' edges at y = ' +
              cut +
              ' mm. Particle study only. Place above the initial liquid. Excluded from CAD and scoring.',
            apply() {
              apply({ ...setup, sectionSolids: [...setup.sectionSolids, { name, edges, cut }] });
              el('Mode').value = 'particles';
              mode();
            },
          };
        }
        const key = role.startsWith('map-') ? role.slice(4) : null;
        const fit = key ? { [key]: geo.size[0] } : stepFluid(geo, role, setup.lid);
        const axis = document.createElement('select');
        if (key) {
          for (const [i, label] of ['X', 'Y', 'Z'].entries()) axis.add(new Option(label, i));
          options.append(axis);
        }
        const rows = Object.keys(fit)
          .filter((k) => k !== 'guard')
          .map((k) => [k, lidLabel(k), fit[k], setup.searchSpace[k]?.[2] || 'any']);
        const get = stepFields(options, rows);
        axis.onchange = () => (options.querySelector('input').value = geo.size[axis.value]);
        return {
          description:
            'Review measured values. Import transfers dimensions only. Load JSON for the full design.',
          apply() {
            const next = structuredClone(setup);
            for (const [k, v] of Object.entries(get()))
              (Object.hasOwn(fluidCup, k) ? next.cup : next.lid)[k] = v;
            if ('guard' in fit) next.guard = next.lid.guardEnabled = fit.guard;
            apply(next);
          },
        };
      },
    });
  return { open, stop };
}

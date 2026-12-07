"""Report the complete side-priority rerun, without choosing a winner on holdout."""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
read = lambda name: json.loads((ROOT / 'dist/data' / name).read_text())
seeds = [20261251, 20261252, 20261253]
runs = [read(f'v6-benchmark-0-{seed}.json') for seed in seeds]
bank_names = ['unseen', 'secondBank', 'thirdBank']

def aggregate(metrics):
    return {
        'n': sum(m['n'] for m in metrics),
        'delivered': sum(m['delivered'] for m in metrics),
        'goodFinishes': sum(m['goodFinishes'] for m in metrics),
        'poses': [dict(pose=pose, n=sum(next(p for p in m['poseMetrics'] if p['pose'] == pose)['n'] for m in metrics),
                       goodFinishes=sum(next(p for p in m['poseMetrics'] if p['pose'] == pose)['goodFinishes'] for m in metrics))
                  for pose in [13, 14, 12]]}

entries = [('96 mm reference', aggregate([runs[0]['tests'][name]['baselineMetrics'] for name in bank_names]))]
previous = read('v6-previous-comparison.json')
entries += [('Previous v5 example', aggregate([t['metrics'] for t in previous['tests'].values()]))]
entries += [(f'Crossover {r["seed"]}', aggregate([r['tests'][name]['metrics'] for name in bank_names])) for r in runs]
summary = {'model': 'planar-transport-v6', 'trainingPerCandidate': {'left': 360, 'right': 360, 'upright': 180},
           'holdoutSeeds': [902781, 902782, 902783], 'holdoutPerDesign': {'left': 3600, 'right': 3600, 'upright': 1800},
           'exampleSeed': seeds[0], 'results': dict(entries),
           'note': 'First seed selected before holdout. Shared paired cases across designs; not independent repetitions per design. Uncalibrated model.'}
(ROOT / 'dist/data/v6-summary.json').write_text(json.dumps(summary, indent=2))
lines = ['# Version 6 — repeated left/right tests', '',
         'The normal test set now prioritizes the two physically observed resting sides: **40% left, 40% right and 20% upright**. The additional model-predicted contact remains an optional diagnostic. Both end-first approach directions are balanced within each side. These weights allocate test effort; they are not measured physical frequencies.', '',
         '## Test budget', '',
         '| Stage | Left | Right | Upright |', '|---|---:|---:|---:|',
         '| Quick preset, per candidate across 3 sets | 180 | 180 | 90 |',
         '| Thorough preset, per candidate across 3 sets | 720 | 720 | 360 |',
         '| This rerun, per candidate across 3 sets | 360 | 360 | 180 |',
         '| Each fresh validation bank, per finalist | 1,200 | 1,200 | 600 |',
         '| Three validation banks, per finalist | **3,600** | **3,600** | **1,800** |', '',
         'Three crossover searches used seeds 20261251–20261253, 24 candidates, 20 generations and three 300-case training sets. Every candidate within a search receives identical cases. Cached duplicate genomes and preserved elites do not count as new physical evidence. Conditions vary across cases: offset, yaw, speed, wall/floor friction, centre of mass and size. Offset/yaw boundaries remain explicit cases.', '',
         'Both sides must meet the passage threshold in every training set. Eligible candidates rank first by the weaker side in the weakest set, then the weakest overall set, overall good finishes, passages and secondary costs. This prevents upright successes or one easier side from masking a weak side.', '',
         '## Fresh paired results', '',
         'The three frozen finalists, the previous v5 example and the exact 96 mm reference receive the same three unseen banks: 902781, 902782 and 902783. There are 9,000 unique conditions per design, shared across all designs. Reusing a bank for several designs does not create independent conditions. The first crossover seed remains the downloadable example; it was selected before inspecting holdout results.', '',
         'Good finish means upright at any heading or either end within ±5°. Failed passages stay in the denominator.', '',
         '| Design | Left good / 3,600 | Right good / 3,600 | Upright good / 1,800 | Total passages / 9,000 |',
         '|---|---:|---:|---:|---:|']
for label, m in entries:
    cells = [f'{p["goodFinishes"]} ({p["goodFinishes"]/p["n"]:.1%})' for p in m['poses']]
    lines.append(f'| {label} | {" | ".join(cells)} | {m["delivered"]} |')
lines += ['', 'The new first-seed example improves left-side alignment over the reference and previous example, but its right-side performance remains poor and is slightly below the previous example. **No reliably aligning design is established.** Larger samples make that weakness clearer; they do not repair the uncalibrated physics. The original reference still has higher total passage than the new candidates.', '',
          '## Numerical and 3D checks', '',
          'Each finalist also receives separate 600-case no-recovery, expanded-contact, all-roll stress and paired timestep checks. The 240/480 Hz comparison uses exactly the same inputs (seed 902787).', '',
          '| Search seed | Good at 240 Hz / 600 | Good at 480 Hz / 600 | Changed good-finish classifications |', '|---|---:|---:|---:|']
for r in runs:
    a, b = r['tests']['coarse'], r['tests']['fine']
    changed = sum(x['goodFinish'] != y['goodFinish'] for x, y in zip(a['rows'], b['rows']))
    lines.append(f'| {r["seed"]} | {a["metrics"]["goodFinishes"]} | {b["metrics"]["goodFinishes"]} | {changed} |')
lines += ['', 'A separate native Godot/Jolt 3D audit at 240 Hz uses 600 fresh paired conditions (seed 902791): 240 left, 240 right and 120 upright for each design. This permits rocking and tipping; browser trials freeze pitch and roll.', '',
          '| Native design | Left good / 240 | Right good / 240 | Upright good / 120 | Passages / 600 | Numerical failures |', '|---|---:|---:|---:|---:|---:|']
for label, filename in [('96 mm reference', 'v6-reference-3d-600.json'), ('Frozen first finalist', 'v6-candidate-3d-600.json')]:
    r = read(filename)
    good = [sum(x['goodFinish'] for x in r['rows'] if x['pose'] == p) for p in [13, 14, 12]]
    lines.append(f'| {label} | {good[0]} | {good[1]} | {good[2]} | {r["counts"]["delivered"]} | {r["counts"]["numerical"]} |')
lines += ['', 'All cases, including numerical failures, remain counted. Neither the planar nor native model has been calibrated to measured friction, COM and physical alignment. The native audit has compound convex collision geometry and no rail-overlap audit. These results must not be presented as physical reliability or a proven optimum.', '',
          '## Interface, export and compatibility', '',
          'The settings display actual per-side training counts. Unseen tests show a separate table for each starting pose with both approach-direction counts. Validation uses the currently entered unseen-case count. Replay labels use actual generated poses. Design JSON and STEP solid exports remain available; STEP uses the exact segmented simulated contour in millimetres. Old v5 run scores cannot resume under v6; import design dimensions and recalculate instead.', '',
          '64 automated checks passed, including sampling quotas, distinct holdout conditions, worst-side ranking, failure denominators, worker equivalence, pause/resume, old-checkpoint rejection and offline execution. Browser QA checked preset counts and separate side-result tables. Historical balance and CAD validation remain in BENCHMARK_V5.md.', '',
          '## Reproduce', '', '```sh',
          'node scripts/benchmark-v6.js --seeds=20261251,20261252,20261253 --workers=1 --concurrent=3 --cases=300 --generations=20 --population=24 --adaptive=0',
          'node scripts/compare-previous-v6.js',
          'python3 scripts/audit-3d.py --cases 600 --jobs 4 --hz 240 --pose-mode resting --seed 902791 --out dist/data/v6-reference-3d-600.json',
          'python3 scripts/audit-3d.py --design dist/data/example-design.json --cases 600 --jobs 4 --hz 240 --pose-mode resting --seed 902791 --out dist/data/v6-candidate-3d-600.json',
          'python3 scripts/report-v6.py', 'python3 scripts/package.py', 'npm test', '```', '']
(ROOT / 'docs/BENCHMARK.md').write_text('\n'.join(lines))
print(json.dumps(summary, indent=2))

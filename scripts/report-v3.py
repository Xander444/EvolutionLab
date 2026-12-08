"""Regenerate the current benchmark report from completed v3 runs."""
from pathlib import Path
import json
root=Path(__file__).resolve().parents[1]
r=json.loads((root/'dist/data/v3-benchmark.json').read_text())
runs=r['runs']
if [v['seed'] for v in runs]!=[20261213,20261214,20261215]:raise SystemExit('Expected the three completed 60-generation benchmark runs.')
pct=lambda n,d:f'{n}/{d} ({100*n/d:.1f}%)'
s='''# Evolution Lab v3 — measured simulation results

Good finish means arrival upright at any heading, or either end first within ±5°. Every attempted case remains in the denominator. These are virtual case fractions, not measured physical success probabilities.

Three searches used 48 candidates × 60 generations × 300 training cases, with 2 evaluator workers each and 3 simultaneous searches. The first listed seed was designated the downloadable example before inspecting unseen results. Each frozen winner received the same 600 unseen cases and a matching no-recovery test. These shared banks are not 1,800 independent trials. Repeated comparisons with this bank make it development data for any future design tuning.

## Unseen good finishes

| Design | Good finishes | Passages | Upright / end A / end B good finishes | Good finishes without recovery |
|---|---:|---:|---:|---:|
'''
b=runs[0]['tests']['unseen']['baselineMetrics'];b0=runs[0]['tests']['noRecovery']['baselineMetrics']
def line(name,m,no):
 f=m['finishCounts'];return f"| {name} | {pct(m['goodFinishes'],m['n'])} | {pct(m['delivered'],m['n'])} | {f['upright']} / {f['end-a-first']} / {f['end-b-first']} | {pct(no['goodFinishes'],no['n'])} |\n"
s+=line('Printed curve translated to 96 mm',b,b0)
for v in runs:s+=line(str(v['seed']),v['tests']['unseen']['metrics'],v['tests']['noRecovery']['metrics'])
s+='''
End A and end B correspond to head and base for the bundled irregular object. The case bank contains 200 initially upright cases and 400 side-lying cases; this mixture is an assumption, not a measured pickup distribution. The planar solver cannot tip an object into a different standing/lying state. The native audit below can, and classifies the final state.

The simulated search winners are not certified replacements for the printed reference. Compare good finishes, not just passage. The user's real 96 mm prototype reportedly performs better than the simulated endpoint scores; the model remains uncalibrated and this discrepancy must be resolved before trusting predicted gains.

## Recovery and timestep checks

| Design | First-try passages | Recovered passages | Good finishes recovered | Total recovery attempts |
|---|---:|---:|---:|---:|
'''
for name,m in [('96 mm reference',b)]+[(str(v['seed']),v['tests']['unseen']['metrics']) for v in runs]:s+=f"| {name} | {m['firstPass']} | {m['recovered']} | {m['goodRecovered']} | {m['recoveryAttempts']} |\n"
s+='\nRecovery is bounded to two retreat/jog/return attempts per case. It does not force a better pose. The no-recovery comparison uses exactly the same initial conditions; its timeout omits the extra time budget reserved for possible retries. Small differences in first-try counts can therefore also come from longer allowed transit.\n\n| Seed | Good finishes at 240 Hz | Good finishes at 480 Hz | Changed status | Changed good-finish verdict |\n|---|---:|---:|---:|---:|\n'
for v in runs:
 full=json.loads((root/f"dist/data/v3-benchmark-{v['seed']}.json").read_text());a=full['tests']['coarse'];b1=full['tests']['fine'];changed=sum(x['status']!=y['status'] for x,y in zip(a['rows'],b1['rows']));good=sum(x['goodFinish']!=y['goodFinish'] for x,y in zip(a['rows'],b1['rows']));s+=f"| {v['seed']} | {a['metrics']['goodFinishes']}/120 | {b1['metrics']['goodFinishes']}/120 | {changed}/120 | {good}/120 |\n"
s+='''
These are a separate 120-case seed, shared between timesteps. Numerical sensitivity is not physical validation. Search bounds: 310 mm maximum clear width, 360 mm maximum length, 92–120 mm exit. Operating inputs: ±50 mm offset, ±90° side yaw, 120–300 mm/s, wall friction 0.08–0.35 and floor friction 0.20–0.65. Defaults are assumptions. Stratified boundary cases and uniform trial scale variation of 0.970–1.035 are included.

## Independent native 3D audit

The 3D runner uses the original compound convex mesh, gravity, actual roll/pitch changes and moving rails. Upright means positive base-to-top axis within 15° of vertical at any heading; inverted objects do not count. Other good finishes require either axial direction within ±5° and within 45° of horizontal. These tilt thresholds are explicit assumptions. The wall band remains the unconfirmed 52–77 mm height.

| Design / timestep | Passages | Good finishes | Upright / end A / end B | Numerical failures |
|---|---:|---:|---:|---:|
'''
for name,path in [('96 mm reference / 240 Hz','reference-3d-240.json'),('96 mm reference / 480 Hz','reference-3d-480.json'),('Frozen first search / 240 Hz','candidate-3d-240.json')]:
 p=root/'dist/data'/path
 if not p.exists():continue
 a=json.loads(p.read_text());f=a['finishCounts'];s+=f"| {name} | {a['counts']['delivered']}/{a['cases']} | {pct(a['goodFinishes'],a['cases'])} | {f['upright']} / {f['end-a-first']} / {f['end-b-first']} | {a['counts']['numerical']} |\n"
s+='''
The reference test uses seed 591837 and four native jobs. The same final-axis classifier was cross-checked against every native output. 3D scores cannot be substituted for planar scores: the dynamics differ. Compound hulls, approximate COM/inertia, rigid materials and no rail-overlap rejection remain limitations. Contact-engine and job-layout changes can alter trajectories. No real-world accuracy claim follows from these counts.

## Execution speed

'''
p=json.loads((root/'dist/data/performance-v3.json').read_text())
s+=f"A 16-design × 180-case benchmark took {p['serialMS']/1000:.2f} s with serial evaluation and {p['parallelMS']/1000:.2f} s with four workers: **{p['speedup']:.2f}× measured speedup**, with identical results. Worker startup was {p['workerStartupMS']/1000:.2f} s. Spatial contact indexing separately measured {p['spatial']['speedup']:.2f}× faster than scanning every rail, again with identical results. Hardware, CPU quotas and competing runs affect throughput; this is not a promised device speed.\n"
s+='''
## Reproduce and inspect

```sh
npm test
node scripts/benchmark-v3.js --seeds=20261213,20261214,20261215 --workers=2 --concurrent=3 --generations=60 --population=48 --cases=300
python3 scripts/audit-3d.py --cases 120 --jobs 4 --hz 240 --out dist/data/reference-3d-240.json
python3 scripts/audit-3d.py --cases 120 --jobs 4 --hz 480 --out dist/data/reference-3d-480.json
python3 scripts/report-v3.py
```

The app offers no-recovery and finer-timestep checks, a 96 mm reference button, editable end names, portable checkpoints and paired JSON/CSV exports. Browser QA covered the parallel run/replay flow before the final label changes; a fresh visual pass was unavailable after the execution environment restarted. Final code checks include native classifier agreement, embedded offline module workers, all three accepted finish states, cancellation and deterministic parallel evolution. Historical v2 data and report are retained separately; their settings and scores are not interchangeable with v3.
'''
(root/'docs/BENCHMARK_V3.md').write_text(s)
print('Updated docs/BENCHMARK_V3.md')

from pathlib import Path
import json
root=Path(__file__).resolve().parents[1]
r=json.loads((root/'dist/data/v4-benchmark.json').read_text());runs=r['runs']
if r['model']!='planar-transport-v4':raise SystemExit('Expected v4 results')
percent=lambda n,d:f'{n}/{d} ({100*n/d:.1f}%)'
s='''# Version 4 — observed resting poses

Normal side-lying starts use the two left/right families confirmed by the user. The contact outlines include nominal settled tilt from a separate floor-only audit. All twelve original fixed rolls are retained in a separate stress mode. Upright and either end within ±5° still count as good finishes; all attempted cases remain in the denominator.

Three quick searches used 24 candidates × 20 generations × 144 training cases, with two workers per search and three concurrent searches. Frozen winners were tested on the same new 600-case bank (seed 773219), containing 200 left-side, 200 right-side and 200 upright starts. Equal frequencies are an assumption, not a measured pickup distribution. The first seed was selected as the downloadable example before examining unseen results. These are shared cases, not 1,800 independent tests.

## Normal tests

| Design | Good finishes | All passages | Upright / head-first / base-first good finishes | Numerical failures |
|---|---:|---:|---:|---:|
'''
def row(label,m):
 f=m['finishCounts'];return f"| {label} | {percent(m['goodFinishes'],m['n'])} | {percent(m['delivered'],m['n'])} | {f['upright']} / {f['end-a-first']} / {f['end-b-first']} | {m['numerical']} |\n"
b=runs[0]['tests']['unseen']['baselineMetrics'];s+=row('Printed curve, translated to 96 mm',b)
for v in runs:s+=row(str(v['seed']),v['tests']['unseen']['metrics'])
s+='''
This correction makes the reference's passage rate much closer to the user's reported physical passage. The model still fails to reproduce their reported high alignment. Near-perfect passage does **not** mean near-perfect good finishes. The small candidate improvements do not establish an optimal physical design, especially with unknown wall height/friction and numerical failures in some candidate trials.

## Separate roll stress

| Design | Good finishes in all-roll stress | Passages in all-roll stress |
|---|---:|---:|
'''
for label,v in [('96 mm reference',runs[0]['tests']['rollStress']['baselineMetrics'])]+[(str(a['seed']),a['tests']['rollStress']['metrics']) for a in runs]:s+=f"| {label} | {percent(v['goodFinishes'],v['n'])} | {percent(v['delivered'],v['n'])} |\n"
s+='''
The stress bank preserves speed, yaw, offset, friction, COM and scale case by case; only pose selection changes. Unstable fixed rolls are deliberately included here. These numbers must not be blended into the normal score or described as measured failure probabilities.

## Effect of settled tilt

'''
a=json.loads((root/'dist/data/resting-reference-comparison.json').read_text());old=a['nominalMetrics'];new=a['metrics']
s+=f"Using just the two old horizontal side slices gave {percent(old['delivered'],old['n'])} passages and {percent(old['goodFinishes'],old['n'])} good finishes for the reference. Using the two settled approximations on exactly the same inputs gave {percent(new['delivered'],new['n'])} passages and {percent(new['goodFinishes'],new['n'])} good finishes. The geometry changed, not the acceptance rule.\n"
s+='''
The contact band is still an unconfirmed 52–77 mm. The new contours are narrower at that height and permit many misaligned passages. This explains the changed virtual result; it does not prove that this contact band matches the real mechanism. See [resting-pose extraction and limitations](RESTING_POSES.md).

## Numerical checks

| Seed | Good finishes at 240 Hz | Good finishes at 480 Hz | Changed good-finish verdicts / 120 |
|---|---:|---:|---:|
'''
for v in runs:
 full=json.loads((root/f"dist/data/v4-benchmark-{v['seed']}.json").read_text());a,b=full['tests']['coarse'],full['tests']['fine'];changed=sum(x['goodFinish']!=y['goodFinish'] for x,y in zip(a['rows'],b['rows']));s+=f"| {v['seed']} | {a['metrics']['goodFinishes']}/120 | {b['metrics']['goodFinishes']}/120 | {changed}/120 |\n"
s+='\nThe timestep comparison uses seed 883219. Matching counts alone do not imply identical cases or physical accuracy.\n\n## Native 3D reference check\n\n| Timestep | Passages | Good finishes | Numerical failures |\n|---|---:|---:|---:|\n'
for hz in [240,480]:
 a=json.loads((root/f'dist/data/resting-reference-3d-{hz}.json').read_text());s+=f"| {hz} Hz | {a['counts']['delivered']}/120 | {a['goodFinishes']}/120 | {a['counts']['numerical']} |\n"
s+='''
Both native checks use seed 591837 and four jobs. They start from the same two representative side poses and allow real roll/pitch changes. Upright means the positive base-to-top axis is within 15° of vertical; otherwise the final heading must be within ±5° of either end direction and within 45° of horizontal. The native initial bases were checked against the same source normals as the planar geometry. Native scores are not interchangeable with planar scores.

The unit suite checks side balance, full heading coverage, unchanged paired input conditions, stress separation, projected COM, native pose mapping, checkpoint rejection, offline worker packaging, and deterministic parallel results. Browser automation was unavailable for this update; browser visual QA was not performed. Historical v2/v3 reports and data are retained separately.

Reproduce the searches with `node scripts/benchmark-v4.js --seeds=20261221,20261222,20261223 --workers=2 --concurrent=3 --generations=20 --population=24 --cases=144`. Run `python3 scripts/report-v4.py` to regenerate this report. The native and contour-extraction commands are in RESTING_POSES.md. All scores remain uncalibrated simulation counts.
'''
(root/'docs/BENCHMARK.md').write_text(s);print('Updated v4 benchmark report')

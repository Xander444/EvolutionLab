from pathlib import Path
import json
root=Path(__file__).resolve().parents[1]
r=json.loads((root/'dist/data/benchmark.json').read_text())
s='''# Evolution Lab v2 — simulation benchmark

Three independently seeded searches, 48 candidates × 60 generations × 144 stratified training cases. Each frozen winner is compared with the exact reference on the same 600 unseen operating cases and 600 wider stress cases. The first run is the saved example; it was selected before looking at holdout results. The banks are shared between runs, not 1,800 independent cases. These are simulated case fractions, not measured physical reliability.

| Design | Family | Training alignment | Unseen passage | Unseen alignment | Wider stress passage |
|---|---|---:|---:|---:|---:|
'''
b=r['runs'][0]['baseline'];z=r['runs'][0]['stress']['baseline']
s+=f"| Reference | Original contour | — | {b['delivered']}/{b['n']} | {b['aligned']}/{b['side']} ({100*b['alignedRate']:.1f}%) | {z['delivered']}/{z['n']} |\n"
for x in r['runs']:
 t=x['training'];v=x['validation'];z=x['stress']['metrics']
 s+=f"| Seed {x['seed']} | {'Curved' if x['genes']['curve'] else 'Angular'} | {t['aligned']}/{t['side']} ({100*t['alignedRate']:.1f}%) | {v['delivered']}/{v['n']} | {v['aligned']}/{v['side']} ({100*v['alignedRate']:.1f}%) | {z['delivered']}/{z['n']} |\n"
s+='\nAlignment counts delivered side cases within ±15°, divided by **all** side cases including failures. Upright cases affect passage only. Passage has priority over alignment. A candidate that loses passages should not be selected solely for a better alignment score.\n\n'
s+='Operating cases: ±130 mm offset, ±90° side yaw, 120–300 mm/s, wall friction 0.08–0.35 and floor friction 0.20–0.65. Stress: ±130 mm, ±90°, 90–400 mm/s, wall friction to 0.60 and floor friction down to 0.15. Stratified interior cases and explicit offset/yaw boundary cases are included.\n\n'
previous_path=root/'dist/data/previous-comparison.json'
if previous_path.exists():
 previous=json.loads(previous_path.read_text())
 v=previous['operating'];z=previous['stress']
 s+='## Previous search candidate on the same final model\n\n'
 s+=f"The previous published search candidate passes {v['delivered']}/{v['n']} operating cases and {z['delivered']}/{z['n']} stress cases, with {v['aligned']}/{v['side']} aligned operating deliveries. This uses v2 physics and the same held-out banks as the new searches; it is not a comparison of percentages from different physics versions. The separately listed reference is the original sampled design.\n\n"
s+='## Time-step sensitivity\n\n| Seed | Cases | Changed passage outcomes | Aligned at 240 Hz | Aligned at 480 Hz |\n|---|---:|---:|---:|---:|\n'
for x in r['runs']:
 t=x['timestep'];s+=f"| {x['seed']} | {t['cases']} | {t['outcomesChanged']} | {t['coarse']['aligned']} | {t['fine']['aligned']} |\n"
s+='''
## What changed

The old handoff check was limited to a fixed station within the straight section. V2 measures at the actual outlet. New case banks cover boundary approaches. New designs are repaired into monotone convergence, and several distinct profile templates seed the population. Deep contacts no longer silently skip vertex constraints. The model explicitly counts numerical failures.

The score cannot overcome geometric ambiguity: the bundled object's length and width are similar, allowing many angled poses through an opening that also admits aligned poses. A high passage score therefore does not imply reliable alignment. Neither these searches nor time-step checks prove an optimum or validate unmodeled 3D effects.

Tests cover evolution, formula parsing, portability, objects, geometry repair, case stratification, actual outlet traversal, worker pause/resume/extension and exports. Browser QA covers user-facing run and replay controls. Source/config/genes and all counts are in `dist/data/benchmark.json`; the first full checkpoint and paired results are also included. Reproduce with the commands in README.md.
'''
(root/'docs/BENCHMARK_V2.md').write_text(s)

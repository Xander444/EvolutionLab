# Evolution Lab v2 — simulation benchmark

Three independently seeded searches, 48 candidates × 60 generations × 144 stratified training cases. Each frozen winner is compared with the exact reference on the same 600 unseen operating cases and 600 wider stress cases. The first run is the saved example; it was selected before looking at holdout results. The banks are shared between runs, not 1,800 independent cases. These are simulated case fractions, not measured physical reliability.

| Design | Family | Training alignment | Unseen passage | Unseen alignment | Wider stress passage |
|---|---|---:|---:|---:|---:|
| Reference | Original contour | — | 467/600 | 83/400 (20.8%) | 465/600 |
| Seed 20261201 | Curved | 27/96 (28.1%) | 600/600 | 120/400 (30.0%) | 600/600 |
| Seed 20261202 | Angular | 43/96 (44.8%) | 600/600 | 110/400 (27.5%) | 600/600 |
| Seed 20261203 | Curved | 40/96 (41.7%) | 600/600 | 104/400 (26.0%) | 600/600 |

Alignment counts delivered side cases within ±15°, divided by **all** side cases including failures. Upright cases affect passage only. Passage has priority over alignment. A candidate that loses passages should not be selected solely for a better alignment score.

Operating cases: ±130 mm offset, ±90° side yaw, 120–300 mm/s, wall friction 0.08–0.35 and floor friction 0.20–0.65. Stress: ±130 mm, ±90°, 90–400 mm/s, wall friction to 0.60 and floor friction down to 0.15. Stratified interior cases and explicit offset/yaw boundary cases are included.

## Previous search candidate on the same final model

The previous published search candidate passes 436/600 operating cases and 444/600 stress cases, with 92/400 aligned operating deliveries. This uses v2 physics and the same held-out banks as the new searches; it is not a comparison of percentages from different physics versions. The separately listed reference is the original sampled design.

## Time-step sensitivity

| Seed | Cases | Changed passage outcomes | Aligned at 240 Hz | Aligned at 480 Hz |
|---|---:|---:|---:|---:|
| 20261201 | 120 | 0 | 32 | 32 |
| 20261202 | 120 | 0 | 28 | 29 |
| 20261203 | 120 | 0 | 28 | 28 |

## What changed

The old handoff check was limited to a fixed station within the straight section. V2 measures at the actual outlet. New case banks cover boundary approaches. New designs are repaired into monotone convergence, and several distinct profile templates seed the population. Deep contacts no longer silently skip vertex constraints. The model explicitly counts numerical failures.

The score cannot overcome geometric ambiguity: the bundled object's length and width are similar, allowing many angled poses through an opening that also admits aligned poses. A high passage score therefore does not imply reliable alignment. Neither these searches nor time-step checks prove an optimum or validate unmodeled 3D effects.

Tests cover evolution, formula parsing, portability, objects, geometry repair, case stratification, actual outlet traversal, worker pause/resume/extension and exports. Browser QA covers user-facing run and replay controls. Source/config/genes and all counts are in `dist/data/benchmark.json`; the first full checkpoint and paired results are also included. Reproduce with the commands in README.md.

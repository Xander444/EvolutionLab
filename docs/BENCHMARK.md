# Version 6 — repeated left/right tests

The normal test set now prioritizes the two physically observed resting sides: **40% left, 40% right and 20% upright**. The additional model-predicted contact remains an optional diagnostic. Both end-first approach directions are balanced within each side. These weights allocate test effort; they are not measured physical frequencies.

## Test budget

| Stage | Left | Right | Upright |
|---|---:|---:|---:|
| Quick preset, per candidate across 3 sets | 180 | 180 | 90 |
| Thorough preset, per candidate across 3 sets | 720 | 720 | 360 |
| This rerun, per candidate across 3 sets | 360 | 360 | 180 |
| Each fresh validation bank, per finalist | 1,200 | 1,200 | 600 |
| Three validation banks, per finalist | **3,600** | **3,600** | **1,800** |

Three crossover searches used seeds 20261251–20261253, 24 candidates, 20 generations and three 300-case training sets. Every candidate within a search receives identical cases. Cached duplicate genomes and preserved elites do not count as new physical evidence. Conditions vary across cases: offset, yaw, speed, wall/floor friction, centre of mass and size. Offset/yaw boundaries remain explicit cases.

Both sides must meet the passage threshold in every training set. Eligible candidates rank first by the weaker side in the weakest set, then the weakest overall set, overall good finishes, passages and secondary costs. This prevents upright successes or one easier side from masking a weak side.

## Fresh paired results

The three frozen finalists, the previous v5 example and the exact 96 mm reference receive the same three unseen banks: 902781, 902782 and 902783. There are 9,000 unique conditions per design, shared across all designs. Reusing a bank for several designs does not create independent conditions. The first crossover seed remains the downloadable example; it was selected before inspecting holdout results.

Good finish means upright at any heading or either end within ±5°. Failed passages stay in the denominator.

| Design | Left good / 3,600 | Right good / 3,600 | Upright good / 1,800 | Total passages / 9,000 |
|---|---:|---:|---:|---:|
| 96 mm reference | 398 (11.1%) | 266 (7.4%) | 1795 (99.7%) | 8984 |
| Previous v5 example | 524 (14.6%) | 301 (8.4%) | 1800 (100.0%) | 9000 |
| Crossover 20261251 | 701 (19.5%) | 283 (7.9%) | 1784 (99.1%) | 8920 |
| Crossover 20261252 | 619 (17.2%) | 287 (8.0%) | 1782 (99.0%) | 8932 |
| Crossover 20261253 | 418 (11.6%) | 278 (7.7%) | 1752 (97.3%) | 8627 |

The new first-seed example improves left-side alignment over the reference and previous example, but its right-side performance remains poor and is slightly below the previous example. **No reliably aligning design is established.** Larger samples make that weakness clearer; they do not repair the uncalibrated physics. The original reference still has higher total passage than the new candidates.

## Numerical and 3D checks

Each finalist also receives separate 600-case no-recovery, expanded-contact, all-roll stress and paired timestep checks. The 240/480 Hz comparison uses exactly the same inputs (seed 902787).

| Search seed | Good at 240 Hz / 600 | Good at 480 Hz / 600 | Changed good-finish classifications |
|---|---:|---:|---:|
| 20261251 | 189 | 190 | 7 |
| 20261252 | 184 | 176 | 10 |
| 20261253 | 159 | 155 | 12 |

A separate native Godot/Jolt 3D audit at 240 Hz uses 600 fresh paired conditions (seed 902791): 240 left, 240 right and 120 upright for each design. This permits rocking and tipping; browser trials freeze pitch and roll.

| Native design | Left good / 240 | Right good / 240 | Upright good / 120 | Passages / 600 | Numerical failures |
|---|---:|---:|---:|---:|---:|
| 96 mm reference | 21 | 23 | 120 | 599 | 1 |
| Frozen first finalist | 26 | 24 | 120 | 598 | 2 |

All cases, including numerical failures, remain counted. Neither the planar nor native model has been calibrated to measured friction, COM and physical alignment. The native audit has compound convex collision geometry and no rail-overlap audit. These results must not be presented as physical reliability or a proven optimum.

## Interface, export and compatibility

The settings display actual per-side training counts. Unseen tests show a separate table for each starting pose with both approach-direction counts. Validation uses the currently entered unseen-case count. Replay labels use actual generated poses. Design JSON and STEP solid exports remain available; STEP uses the exact segmented simulated contour in millimetres. Old v5 run scores cannot resume under v6; import design dimensions and recalculate instead.

64 automated checks passed, including sampling quotas, distinct holdout conditions, worst-side ranking, failure denominators, worker equivalence, pause/resume, old-checkpoint rejection and offline execution. Browser QA checked preset counts and separate side-result tables. Historical balance and CAD validation remain in BENCHMARK_V5.md.

## Reproduce

```sh
node scripts/benchmark-v6.js --seeds=20261251,20261252,20261253 --workers=1 --concurrent=3 --cases=300 --generations=20 --population=24 --adaptive=0
node scripts/compare-previous-v6.js
python3 scripts/audit-3d.py --cases 600 --jobs 4 --hz 240 --pose-mode resting --seed 902791 --out dist/data/v6-reference-3d-600.json
python3 scripts/audit-3d.py --design dist/data/example-design.json --cases 600 --jobs 4 --hz 240 --pose-mode resting --seed 902791 --out dist/data/v6-candidate-3d-600.json
python3 scripts/report-v6.py
python3 scripts/package.py
npm test
```

## Version 6.1 mirrored-wall run

The optional Mirror walls setting uses the entire left contour reflected across the centreline. It is enforced in both search modes, collision geometry and CAD exports. Independent-wall results above retain their original meaning.

One separate crossover search used seed 20261261, 24 candidates, 20 generations and three 300-case training sets (360 left, 360 right and 180 upright cases per candidate). The frozen winner then received three fresh 3,000-case banks: 902801, 902802 and 902803. The exact asymmetric reference received identical cases. No selection used these holdout banks.

| Design | Left good / 3,600 | Right good / 3,600 | Upright good / 1,800 | Passages / 9,000 |
|---|---:|---:|---:|---:|
| Mirrored finalist | 524 (14.6%) | 314 (8.7%) | 1800 (100.0%) | 9000 |
| Exact 96 mm reference | 361 (10.0%) | 260 (7.2%) | 1798 (99.9%) | 8989 |

These are planar screening results, not physical reliability. Mirroring is a design constraint, not a promise of improved performance; side alignment is still poor despite high passage counts. These banks differ from the independent-wall comparison above, so those percentages are not a paired symmetry comparison.

Reproduce with `node scripts/benchmark-mirror.js --workers=4`. Full cases and outcomes: `dist/data/mirror-benchmark-0-20261261.json`; loadable design: `dist/data/mirror-example-design.json`.

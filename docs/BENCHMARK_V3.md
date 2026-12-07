# Evolution Lab v3 — measured simulation results

Good finish means arrival upright at any heading, or either end first within ±5°. Every attempted case remains in the denominator. These are virtual case fractions, not measured physical success probabilities.

Three searches used 48 candidates × 60 generations × 300 training cases, with 2 evaluator workers each and 3 simultaneous searches. The first listed seed was designated the downloadable example before inspecting unseen results. Each frozen winner received the same 600 unseen cases and a matching no-recovery test. These shared banks are not 1,800 independent trials. Repeated comparisons with this bank make it development data for any future design tuning.

## Unseen good finishes

| Design | Good finishes | Passages | Upright / end A / end B good finishes | Good finishes without recovery |
|---|---:|---:|---:|---:|
| Printed curve translated to 96 mm | 277/600 (46.2%) | 474/600 (79.0%) | 199 / 49 / 29 | 259/600 (43.2%) |
| 20261213 | 271/600 (45.2%) | 444/600 (74.0%) | 199 / 48 / 24 | 257/600 (42.8%) |
| 20261214 | 237/600 (39.5%) | 489/600 (81.5%) | 200 / 22 / 15 | 235/600 (39.2%) |
| 20261215 | 285/600 (47.5%) | 479/600 (79.8%) | 200 / 55 / 30 | 268/600 (44.7%) |

End A and end B correspond to head and base for the bundled irregular object. The case bank contains 200 initially upright cases and 400 side-lying cases; this mixture is an assumption, not a measured pickup distribution. The planar solver cannot tip an object into a different standing/lying state. The native audit below can, and classifies the final state.

The simulated search winners are not certified replacements for the printed reference. Compare good finishes, not just passage. The user's real 96 mm prototype reportedly performs better than the simulated endpoint scores; the model remains uncalibrated and this discrepancy must be resolved before trusting predicted gains.

## Recovery and timestep checks

| Design | First-try passages | Recovered passages | Good finishes recovered | Total recovery attempts |
|---|---:|---:|---:|---:|
| 96 mm reference | 437 | 37 | 17 | 295 |
| 20261213 | 416 | 28 | 14 | 339 |
| 20261214 | 468 | 21 | 2 | 239 |
| 20261215 | 449 | 30 | 16 | 282 |

Recovery is bounded to two retreat/jog/return attempts per case. It does not force a better pose. The no-recovery comparison uses exactly the same initial conditions; its timeout omits the extra time budget reserved for possible retries. Small differences in first-try counts can therefore also come from longer allowed transit.

| Seed | Good finishes at 240 Hz | Good finishes at 480 Hz | Changed status | Changed good-finish verdict |
|---|---:|---:|---:|---:|
| 20261213 | 58/120 | 58/120 | 2/120 | 2/120 |
| 20261214 | 50/120 | 49/120 | 2/120 | 1/120 |
| 20261215 | 54/120 | 52/120 | 1/120 | 2/120 |

These are a separate 120-case seed, shared between timesteps. Numerical sensitivity is not physical validation. Search bounds: 310 mm maximum clear width, 360 mm maximum length, 92–120 mm exit. Operating inputs: ±50 mm offset, ±90° side yaw, 120–300 mm/s, wall friction 0.08–0.35 and floor friction 0.20–0.65. Defaults are assumptions. Stratified boundary cases and uniform trial scale variation of 0.970–1.035 are included.

## Independent native 3D audit

The 3D runner uses the original compound convex mesh, gravity, actual roll/pitch changes and moving rails. Upright means positive base-to-top axis within 15° of vertical at any heading; inverted objects do not count. Other good finishes require either axial direction within ±5° and within 45° of horizontal. These tilt thresholds are explicit assumptions. The wall band remains the unconfirmed 52–77 mm height.

| Design / timestep | Passages | Good finishes | Upright / end A / end B | Numerical failures |
|---|---:|---:|---:|---:|
| 96 mm reference / 240 Hz | 117/120 | 46/120 (38.3%) | 40 / 2 / 4 | 1 |
| 96 mm reference / 480 Hz | 118/120 | 48/120 (40.0%) | 40 / 5 / 3 | 0 |
| Frozen first search / 240 Hz | 117/120 | 44/120 (36.7%) | 40 / 1 / 3 | 1 |

The reference test uses seed 591837 and four native jobs. The same final-axis classifier was cross-checked against every native output. 3D scores cannot be substituted for planar scores: the dynamics differ. Compound hulls, approximate COM/inertia, rigid materials and no rail-overlap rejection remain limitations. Contact-engine and job-layout changes can alter trajectories. No real-world accuracy claim follows from these counts.

## Execution speed

A 16-design × 180-case benchmark took 20.00 s with serial evaluation and 8.87 s with four workers: **2.25× measured speedup**, with identical results. Worker startup was 0.27 s. Spatial contact indexing separately measured 1.20× faster than scanning every rail, again with identical results. Hardware, CPU quotas and competing runs affect throughput; this is not a promised device speed.

## Reproduce and inspect

```sh
npm test
node scripts/benchmark-v3.js --seeds=20261213,20261214,20261215 --workers=2 --concurrent=3 --generations=60 --population=48 --cases=300
python3 scripts/audit-3d.py --cases 120 --jobs 4 --hz 240 --out dist/data/reference-3d-240.json
python3 scripts/audit-3d.py --cases 120 --jobs 4 --hz 480 --out dist/data/reference-3d-480.json
python3 scripts/report-v3.py
```

The app offers no-recovery and finer-timestep checks, a 96 mm reference button, editable end names, portable checkpoints and paired JSON/CSV exports. Browser QA covered the parallel run/replay flow before the final label changes; a fresh visual pass was unavailable after the execution environment restarted. Final code checks include native classifier agreement, embedded offline module workers, all three accepted finish states, cancellation and deterministic parallel evolution. Historical v2 data and report are retained separately; their settings and scores are not interchangeable with v3.

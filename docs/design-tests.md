# How close does Evolution Lab get to the optimum?

**Strict passed all 280 formula runs at 40 generations and all 280 at 160 generations.** A further 100 fresh seeds per problem passed at 40 generations. The carton guide matched the best training count in five out of five runs. The selected widths averaged one percentage point below the audit set's best width.

## Formula accuracy

Counts are passes out of 20 seeds with population 24. The comparison uses [the previous release](https://github.com/Xander444/EvolutionLab/tree/c5c21799238fcbd3bec1c77eea156c37373a9c05) on the same seeds, bounds and acceptance criteria. G40 and G160 are separate runs. Each pass requires feasibility and an absolute gap no larger than the tolerance in the objective's units, allowing 1e-9 for rounding. Case 12 must reject every design.

| Case | Target | Tolerance | Previous G40 | Strict G40 | Previous G160 | Strict G160 |
|---|---:|---:|---:|---:|---:|---:|
| 01 Sensor calibration | 0 squared error | 0.0001 | 20 | 20 | 20 | 20 |
| 02 Open tray | 3,032,302.466 mm³ | 100 mm³ | 20 | 20 | 20 | 20 |
| 03 Closed can | 55,358.104 mm² | 1 mm² | 20 | 20 | 20 | 20 |
| 04 Extrusion cuts | 2,585 mm | Exact | 20 | 20 | 20 | 20 |
| 05 Minimum perimeter | 120 | 0.12 | 5 | 20 | 9 | 20 |
| 06 Gear teeth | 25 and 75 | Exact | 20 | 20 | 20 | 20 |
| 07 Rosenbrock valley | 0 | 0.001 | 2 | 20 | 10 | 20 |
| 08 Multiple equal minima | 0 | 0.001 | 17 | 20 | 20 | 20 |
| 09 Four coupled variables | 0 | 0.01 | 1 | 20 | 8 | 20 |
| 10 Rugged surface | 0 | 0.01 | 17 | 20 | 20 | 20 |
| 11 Tight fit | 0 squared error | 0.01 | 0 | 20 | 0 | 20 |
| 12 Impossible bounds | Reject | — | 20 | 20 | 20 | 20 |
| 13 Duck clearance | 96 mm | 0.01 mm | 3 | 20 | 12 | 20 |
| 14 Straight funnel | 75 mm offset | 0.1 mm | 3 | 20 | 9 | 20 |
| **Total** | | | **168** | **280** | **208** | **280** |

The answers are in the test harness only. The search receives the variables, formulas, constraints and objective directions. The imported benchmark scripts produced the same scores and evaluation counts as the repository runner. The runner also compares each search with independent uniform samples using the same count of evaluations. Case 04 is solved by enumerating all 100 assignments. Case 06 has 7,921 combinations, which exceeds both budgets.

For case 11 the design must satisfy |x + y − 60| ≤ 0.01. A pass also requires getting within 0.1 of (20, 40) in Euclidean distance. In case 13 the 86 mm base plus 5 mm clearance on each side gives 96 mm. In case 14 a 96 mm throat, 175 mm taper and maximum slope 0.4 allow a mouth of 236 mm and an offset of (236 − 86)/2 = 75 mm. These are geometric bounds. They say nothing about collisions, rotation or jams.

## Case 15 • Simulated carton guide

Using the original guide harness, lock all dimensions except exit width. The carton is 120 × 60 mm. The search has six designs and two generations. The test harness restricts widths to 1 mm increments from 65 to 81 mm. A separate exhaustive sweep checks all 17 options on each training set. These are training finalists before the app's optional manual validation and strict confirmation decision.

| Seed | Width (mm) | Best training count found | Exhaustive best | Accurate on audit set |
|---|---:|---:|---:|---:|
| 1 | 73 | 47/50 | 47/50 | 440/500 |
| 2 | 73 | 45/50 | 45/50 | 440/500 |
| 3 | 71 | 47/50 | 47/50 | 440/500 |
| 4 | 78 | 46/50 | 46/50 | 429/500 |
| 5 | 67 | 46/50 | 46/50 | 436/500 |

Each run evaluated 10 distinct widths. Several widths tied on training. The 81 mm start scored 405/500 (81.0%) on the common audit set, the finalists averaged 437/500 (87.4%) and the exhaustive winner at 74 mm scored 442/500 (88.4%). **None of the five selected the exact audit winner.** These are repeated comparisons on the same 500 cases, so the five rows do not constitute 2,500 independent trials. The audit optimum is specific to this set. Reserve fresh validation trials for build decisions.

## Runtime and search changes

On Node 24.24.0 in the test workspace, the 560 formula searches had a median engine time of about 17 ms and a 95th percentile of 25 ms. Carton searches took 179–289 ms each. The full benchmark including random controls and the independent sweeps took about 15 seconds. Times depend on hardware. They exclude browser rendering and do not estimate full 3D runtime.

- Strict uses some of each generation's slots to estimate local slopes and variable interactions. A local quadratic step or a gradient step proposes improvements. Projecting onto estimated constraint boundaries can recover a legal point when the entire population fails. Every proposal goes through the original evaluator. A failed candidate cannot breed.
- If the best point stops changing, progressively finer coordinate scans search other regions. A single unlocked guide dimension gets an initial range sweep. Transport simulation retains its existing scoring and confirmation checks.
- The formula coordinator runs arithmetic in a background worker and bundles progress updates. In a paired Node worker test on case 11 with seeds 1–5, the median time from start message to final generation fell from 308 to 9 ms at G40 and from 525 to 27 ms at G160. The earlier version started four additional evaluators and loaded 3D support under the default duck settings. The new path skips both for formulas.

## Repeat the tests

Run with Node 24 from the repository root.

```sh
npm test
npm run benchmark:designs
npm run benchmark:designs -- --fresh
```

The default benchmark runs seeds 1–20 at both budgets and the five guide searches. The fresh run uses seeds 20001–20100 at G40 for the 14 formulas. Each command exits with a failure if any required target is missed. Individual run gaps and random controls go to `results/designs` and `results/designs-fresh`. Infinity means no feasible design was found.

[Original seed results](https://github.com/Xander444/EvolutionLab/blob/main/docs/measurements/formulas.csv) · [Fresh seed results](https://github.com/Xander444/EvolutionLab/blob/main/docs/measurements/fresh.csv) · [Guide sweep](https://github.com/Xander444/EvolutionLab/blob/main/docs/measurements/guide.json) · [Test definitions](https://github.com/Xander444/EvolutionLab/blob/main/tests/design-cases.json)

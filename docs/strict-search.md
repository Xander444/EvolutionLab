# Does evolution beat the starting design?

Strict mode makes a separate decision after breeding. You can inspect the **training best** even when the app keeps your starting geometry. For a robot, start with full 3D, the observed side poses, a 5° target and zero allowed passage loss. Lock the 96 mm exit if it is a hardware requirement.

## What changed

- The search skips duplicate templates, refines unlocked dimensions with progressively smaller steps during stagnation, and retries previously evaluated offspring. Training still rejects infeasible guides. Among eligible designs, the score weights overall good finishes at 55%, the weakest side within a set at 30%, and the weakest set at 15%. These are engineering choices.
- Flat parts approach from both ends. They no longer receive the duck's upright exemption in Strict mode. A duck can still finish upright at any heading or aligned with either end first.
- One finalist and the starting geometry face identical fresh trials. Normal trials use your settings. Stress increases offset by 37.5% up to 200 mm and adds up to 30° of yaw toward 90°. Zero ranges stay fixed. Each set uses the configured training set size limited to 150–500 cases in planar mode or 25–100 in 3D. Two designs on two sets add four times that many simulations.
- Neither set may lose accurate finishes overall or by initial pose, or increase numerical failures. By default neither can lose passages. The optional allowance is in percentage points and each affected set must gain more accurate finishes than the number of passages lost. Each pose must meet the passage threshold in normal conditions. Under stress, if the starting pose already misses that threshold, the candidate must at least match its passage count.
- Across matched trials, count only gains and losses in good finishes. Require a positive net gain of at least twice the square root of gains plus losses. This is a screening rule. Repeated searches and structured edge cases prevent interpreting it as a confidence guarantee. Extending a run refreshes the comparison. Reserve an independent validation seed for final evaluation.
- For all-integer formula tasks the engine enumerates the complete grid if it fits the population times generations budget. Larger or continuous tasks use evolutionary search.

The design borrows local refinement from [SciPy's evolutionary optimizer](https://docs.scipy.org/doc/scipy/reference/generated/scipy.optimize.differential_evolution.html) and the separation of selection and final testing from [scikit-learn's evaluation guidance](https://scikit-learn.org/stable/modules/cross_validation.html). The implementation uses its own coordinate mutations and paired simulation checks.

## Experiment

Run `node scripts/benchmark-strict.js` with Node 24. The planar experiments used seeds 1234, 5678 and 9012, ten designs over five generations and two training sets of 25. Each row totals three independent 500-case evaluation sets shared by all strategies. These were separate from training and confirmation. The original modes used their original training schedule. Strict spent extra simulations on confirmation. This compares outcomes at equal search settings, with different total runtime.

| Accurate finishes out of 1,500 | Start | Crossover | Adaptive | Strict finalist | Strict selection, zero passage loss allowed |
| --- | ---: | ---: | ---: | ---: | ---: |
| 120 × 60 mm carton, 68 mm exit locked | 1,317 | 1,317 | 1,320 | 1,322 | 1,317 |
| Same carton, 96 mm exit adjustable from 65 to 96 mm | 979 | 1,293 | 1,314 | 1,328 | 1,100 |
| Duck, planar, 96 mm reference | 441 | 461 | 479 | 473 | 470 |

Strict retained seven of nine starts. For the locked carton, the measured differences were small. For the adjustable carton, two candidates lost passages in confirmation. With a five-point allowance all three passed and the selected total rose to 1,328. Leave the allowance at zero if a stalled part is expensive.

The accepted seed 9012 carton improved from 315 to 436 accurate finishes out of 500. The accepted planar duck improved from 149 to 178. Adaptive achieved the most duck finishes in aggregate. These small experiments show the cost of conservative selection. They do not establish a universally superior strategy.

## Cutting stock

The four-bar task in `scripts/bars.json` has 100 possible integer assignments including infeasible ones. With 20 individuals over ten generations and seeds 1–20, the best peak usage of 2,585 mm was found in 13 runs with crossover, 16 with adaptive and all 20 with Strict. Enumeration makes this result exact for the specified integer model.

## Try the two selected candidates

Save [strict-duck.json](https://xander444.github.io/EvolutionLab/data/strict-duck.json) or [strict-carton.json](https://xander444.github.io/EvolutionLab/data/strict-carton.json) and choose **Load design JSON**. The carton benchmark used the straight 96 mm carton guide as the start. The separate manual validation feature compares against the bundled CAD reference.

The duck candidate has a 212 mm mouth and a 97.76 mm exit. It was evolved in planar mode. The saved file opens in 3D for further testing. With the full contact model at seed 919012, it scored 16/50 against the reference's 14/50. This small difference is inconclusive. Run `CHECK_3D=1 node scripts/benchmark-strict.js irregular` to repeat the transfer check. Use fresh seeds and a physical trial before committing to a print.

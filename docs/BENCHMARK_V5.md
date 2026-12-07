# Version 5 — balance discovery, robust search and CAD export

These are uncalibrated simulation results, not physical success probabilities. The original 96 mm translated reference remains unchanged. A good finish is upright at any heading, or either end within ±5°. All attempts remain in the denominator.

## Balance audit

720 initial roll/pitch directions covered the sphere, with varied yaw, COM (28/38/48 mm), friction and drop height. After 8 seconds, 656/720 met the quiet-window criteria. Ten clusters were then tested in 36 perturbations each at both 240 and 480 Hz: **1,440 floor-only trials in total**. Cluster frequency is not physical occurrence probability.

One additional tilted side contact passed the conservative inclusion criteria. It returned within 12° in 30/36 trials at 240 Hz and 26/36 at 480 Hz; at COM 28 and 38 mm it returned 12/12 at both rates. The default expanded pose set includes this contact only over COM 28–38 mm. The original-mesh near-floor support check gave margins of 5.63 and 4.95 mm at those COM values. A 0.25 mm contact band was used, so this is supporting evidence, not an exact stability proof.

The two physically observed side families and upright are retained. Another tilted cluster returned 24/36 at 240 Hz but only 7/36 at 480 Hz and was excluded. Rare clusters were not promoted merely because they became temporarily quiet. See [all balance decisions](../dist/data/object.json) and [pose method](RESTING_POSES.md).

## Search comparison

Both strategies used 24 candidates × 20 generations, three independent 48-case training sets (144 cases per candidate), and the same three seeds. Rank prioritizes the weakest training set, then overall good finishes, passage, angle error and recovery cost. Six searches ran as two batches of three concurrent jobs with one worker each. This matches generation/candidate budgets, not exact unique evaluations or wall-clock time.

Frozen winners were tested on two shared, unseen 600-case banks (901771 and 901772). Each bank contains 200 upright attempts and 400 side attempts, split approximately equally among the three selected side profiles. Equal weights are assumptions. The same holdout cases are reused across winners; this is not 3,600 independent conditions.

| Strategy | Seed | Bank 1 good / 600 | Bank 2 good / 600 | Bank 1 passages / 600 |
|---|---:|---:|---:|---:|
| 96 mm reference | — | 232 | 240 | 600 |
| Crossover | 20261241 | 243 | 247 | 600 |
| Crossover | 20261242 | 231 | 238 | 600 |
| Crossover | 20261243 | 254 | 254 | 600 |
| Adaptive | 20261241 | 240 | 237 | 600 |
| Adaptive | 20261242 | 231 | 238 | 600 |
| Adaptive | 20261243 | 233 | 245 | 600 |

Crossover mean over the six winner-bank results: **40.75%**. This average is descriptive, not an independent-sample reliability estimate.

Adaptive mean over the six winner-bank results: **39.56%**. This average is descriptive, not an independent-sample reliability estimate.

Adaptive search did not improve held-out results here. **Crossover remains the default**; adaptive is an experimental alternative, with local mutations, grouped crossover, diverse-parent selection, duplicate avoidance and extra exploration after stagnation. Both modes use the improved categorical inheritance, shared training sets, rejection rules and independent validation. The downloadable example is the first crossover seed (20261241), not the seed with the best holdout result. Its performance remains far from the user’s reported physical alignment, so no new shape is recommended as optimal.

## Timestep and native checks

| Crossover seed | Good at 240 Hz / 120 | Good at 480 Hz / 120 | Changed classifications |
|---|---:|---:|---:|
| 20261241 | 45 | 46 | 1 |
| 20261242 | 46 | 46 | 0 |
| 20261243 | 47 | 47 | 0 |

A separate 480 Hz native 3D reference audit, using the expanded pose set, delivered 120/120 objects and recorded 42/120 good finishes, with 0 numerical failures. It permits tipping and rocking; the browser freezes roll/pitch. Neither audit is physically calibrated.

## CAD verification

19 STEP exports (38 solids) were imported independently with CadQuery / Open CASCADE: all valid. Tests covered three curve families, three wall stocks, asymmetric bends, and the exact 96 mm reference. Volumes agree within 0.02 mm³ and all bounding extents within 0.0001 mm. STEP stores solid geometry in mm, with the simulated segmented inner contour. It does not contain a parametric feature history or mounting details. [CAD validation data](../dist/data/cad-validation.json).

## Reproduce

```sh
node scripts/benchmark-v5.js --seeds=20261241,20261242,20261243 --workers=1 --concurrent=3 --cases=48 --generations=20 --population=24 --adaptive=0
node scripts/benchmark-v5.js --seeds=20261241,20261242,20261243 --workers=1 --concurrent=3 --cases=48 --generations=20 --population=24 --adaptive=1
python3 scripts/verify-cad.py
npm test
```

Historical v4 data and example files are retained. Old run fitness cannot resume as v5. Save or import a design’s dimensions and evaluate them again.

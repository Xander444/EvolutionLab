# Version 4 — observed resting poses

Normal side-lying starts use the two left/right families confirmed by the user. The contact outlines include nominal settled tilt from a separate floor-only audit. All twelve original fixed rolls are retained in a separate stress mode. Upright and either end within ±5° still count as good finishes; all attempted cases remain in the denominator.

Three quick searches used 24 candidates × 20 generations × 144 training cases, with two workers per search and three concurrent searches. Frozen winners were tested on the same new 600-case bank (seed 773219), containing 200 left-side, 200 right-side and 200 upright starts. Equal frequencies are an assumption, not a measured pickup distribution. The first seed was selected as the downloadable example before examining unseen results. These are shared cases, not 1,800 independent tests.

## Normal tests

| Design | Good finishes | All passages | Upright / head-first / base-first good finishes | Numerical failures |
|---|---:|---:|---:|---:|
| Printed curve, translated to 96 mm | 231/600 (38.5%) | 599/600 (99.8%) | 199 / 25 / 7 | 0 |
| 20261221 | 244/600 (40.7%) | 590/600 (98.3%) | 198 / 37 / 9 | 3 |
| 20261222 | 228/600 (38.0%) | 600/600 (100.0%) | 200 / 23 / 5 | 0 |
| 20261223 | 250/600 (41.7%) | 583/600 (97.2%) | 198 / 38 / 14 | 6 |

This correction makes the reference's passage rate much closer to the user's reported physical passage. The model still fails to reproduce their reported high alignment. Near-perfect passage does **not** mean near-perfect good finishes. The small candidate improvements do not establish an optimal physical design, especially with unknown wall height/friction and numerical failures in some candidate trials.

## Separate roll stress

| Design | Good finishes in all-roll stress | Passages in all-roll stress |
|---|---:|---:|
| 96 mm reference | 261/600 (43.5%) | 462/600 (77.0%) |
| 20261221 | 228/600 (38.0%) | 420/600 (70.0%) |
| 20261222 | 234/600 (39.0%) | 600/600 (100.0%) |
| 20261223 | 226/600 (37.7%) | 401/600 (66.8%) |

The stress bank preserves speed, yaw, offset, friction, COM and scale case by case; only pose selection changes. Unstable fixed rolls are deliberately included here. These numbers must not be blended into the normal score or described as measured failure probabilities.

## Effect of settled tilt

Using just the two old horizontal side slices gave 405/600 (67.5%) passages and 265/600 (44.2%) good finishes for the reference. Using the two settled approximations on exactly the same inputs gave 599/600 (99.8%) passages and 231/600 (38.5%) good finishes. The geometry changed, not the acceptance rule.

The contact band is still an unconfirmed 52–77 mm. The new contours are narrower at that height and permit many misaligned passages. This explains the changed virtual result; it does not prove that this contact band matches the real mechanism. See [resting-pose extraction and limitations](RESTING_POSES.md).

## Numerical checks

| Seed | Good finishes at 240 Hz | Good finishes at 480 Hz | Changed good-finish verdicts / 120 |
|---|---:|---:|---:|
| 20261221 | 52/120 | 51/120 | 1/120 |
| 20261222 | 46/120 | 48/120 | 2/120 |
| 20261223 | 51/120 | 50/120 | 3/120 |

The timestep comparison uses seed 883219. Matching counts alone do not imply identical cases or physical accuracy.

## Native 3D reference check

| Timestep | Passages | Good finishes | Numerical failures |
|---|---:|---:|---:|
| 240 Hz | 118/120 | 44/120 | 2 |
| 480 Hz | 120/120 | 44/120 | 0 |

Both native checks use seed 591837 and four jobs. They start from the same two representative side poses and allow real roll/pitch changes. Upright means the positive base-to-top axis is within 15° of vertical; otherwise the final heading must be within ±5° of either end direction and within 45° of horizontal. The native initial bases were checked against the same source normals as the planar geometry. Native scores are not interchangeable with planar scores.

The unit suite checks side balance, full heading coverage, unchanged paired input conditions, stress separation, projected COM, native pose mapping, checkpoint rejection, offline worker packaging, and deterministic parallel results. Browser automation was unavailable for this update; browser visual QA was not performed. Historical v2/v3 reports and data are retained separately.

Reproduce the searches with `node scripts/benchmark-v4.js --seeds=20261221,20261222,20261223 --workers=2 --concurrent=3 --generations=20 --population=24 --cases=144`. Run `python3 scripts/report-v4.py` to regenerate this report. The native and contour-extraction commands are in RESTING_POSES.md. All scores remain uncalibrated simulation counts.

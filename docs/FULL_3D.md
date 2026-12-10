# Full 3D contact

The guide starts at the floor so the head can make wall contact in either side-lying pose. Planar mode uses outlines projected from the same 0–77 mm height band. Full 3D tests the assembled collider as its pose changes.

## Complete geometry

The assembled source STL bounds are 86 × 94.501 × 100.800 mm. Its circular base is 86 mm in diameter and extends from 0 to 19 mm above the source origin. Both base bands are included, followed by six body/head bands. Eight convex shapes approximate the complete duck; concavities within each band are filled. The separate receiver 3MF is not attached.

Closed, mitered solid prisms cover every wall segment, including its sides, ends, top and underside, with 6 mm stock and a 0–77 mm wall band at the original scale. Gravity, floor friction, multiple simultaneous contacts, continuous collision detection, free translation/roll/pitch/yaw, and acceleration-limited guide motion are simulated with Rapier 3D 0.21.0. The engine and its Apache-2.0 license are vendored, including offline WASM. No external CDN or artificial aligning torque is used.

Every step checks penetration against the floor and walls. Excessive penetration counts as numerical failure. Validation and replays count solver samples for the head and the base. Replay projects the actually rotated compound hulls; darker bands identify the base.

## Assumptions and scoring

This is an uncalibrated rigid-body model. Mass is assumed 100 g; angular inertia uses the enclosing box approximation. Side COM varies 28–48 mm above the base, with 36 mm for upright starts. Friction and slight size variation follow the UI ranges. Actual hollow construction, mass distribution, compliance and friction require measurements. Solver agreement alone is not physical validation.

The body settles for one second before feeding. The optimizer can reuse the settled solver state for repeated training cases, with a 12 MiB limit per worker. Every candidate still runs the full collision simulation. The two observed sides receive 40% of trials each, with 20% upright; both approach directions vary independently. When the COM reaches the outlet, the part of the collider within the wall height must fit across the opening. This measures the handoff plane, not fully cleared and settled downstream motion. Good finish means positive upright within 15°, or either axial direction within the yaw target (5° default) with pitch at most 45°.

A separate task version prevents planar scores becoming 3D scores. Switching models clears the run; planar-only APIs reject 3D evaluation requests. Outline options apply only to planar mode. Full 3D supports the bundled mesh, while arbitrary imported 2D outlines remain planar.

## Testing and reproduction

Tests cover the base dimensions, full-height mirrored walls, active base contact, multiple simultaneous contacts, changing pitch, absence of wall contacts when walls are raised above the duck, deterministic repeat trials and worker-count independence, and rejection of falsely aligned inverted finishes.

Run `npm test`. The hosted and offline browser builds were also exercised through 3D evolution, mirroring, paired validation and contact reporting. A later final browser check was blocked by an account usage limit.

Run `node scripts/benchmark-full3d.js`, then `node scripts/verify-full3d.js` and `node scripts/report-full3d.js` to rebuild the frozen example and report. Selection precedes three independent holdout banks. Default UI search coverage remains 180 trials on each side per candidate across three banks; default unseen coverage is 1,200 per side. Full 3D is substantially slower than planar screening.

Upstream references: [colliders](https://rapier.rs/docs/user_guides/javascript/colliders/) and [contact manifolds](https://rapier.rs/docs/user_guides/javascript/advanced_collision_detection_js/).

## Refined funnel and pre-exit recovery

The refined preset keeps the 235 mm mouth, 113 mm outlet, 360 mm length, and 0–77 mm wall band. It softens the right-wall bends and adjusts the left-wall bends. It also uses a 44 mm retreat and 27 mm lateral jog. Within the final 100 mm, a duck whose long axis is within 45° of horizontal and more than 16° off the exit axis can trigger one pre-exit recovery. The attempt counts against the existing retry budget. The robot would need position and heading feedback to make that decision.

These finalists were frozen before two 220-case banks at 240 Hz (seeds 711259 and 789311) and a separate 140-case bank at 480 Hz (seed 850769). Both 240 Hz modes use the same seeds and 120–300 mm/s feed range. Aligned counts include side starts that pass within 5° of either axial direction. Upright finishes are counted separately.

| Measure | Earlier tuned funnel | Geometry alone | Refined preset |
|---|---:|---:|---:|
| Full 3D left aligned | 21 / 176 | 17 / 176 | 22 / 176 |
| Full 3D right aligned | 26 / 176 | 37 / 176 | 38 / 176 |
| Full 3D passages | 303 / 440 | 332 / 440 | 337 / 440 |
| Planar left aligned | 19 / 176 | 15 / 176 | 34 / 176 |
| Planar right aligned | 27 / 176 | 46 / 176 | 37 / 176 |
| Planar passages | 252 / 440 | 281 / 440 | 291 / 440 |
| 480 Hz 3D side aligned | 17 / 112 | 13 / 112 | 23 / 112 |

The geometry-only finalist used a different set of bends and a 115 mm outlet. The refined preset produced more aligned finishes overall at both 3D step sizes and in planar mode. At 240 Hz it improved right-side 3D alignment more than left-side alignment. These are simulation results.

### Other changes tested

The search tried 93 wall variations, different stall recovery timings and motions, and six feed-speed ranges. With the refined bends held fixed across the same 440 cases, standard recovery produced 52 aligned side finishes and 318 passages. A 44 mm retreat with a 27 mm jog produced 54 aligned finishes and 346 passages. Adding the pre-exit trigger raised aligned finishes to 60, with 337 passages.

On two separate 230-case banks (seeds 881447 and 967243), the earlier funnel produced 65 aligned finishes and 324 passages. Slowing that funnel to 90–180 mm/s produced 60 and 317, respectively. The refined bends with stall-only recovery at 0.4 s, a 43 mm retreat, a 29 mm jog and 135 mm/s recovery produced 72 aligned finishes and 365 passages on those banks. It uses the original 120–300 mm/s feed range.

Adding the pre-exit trigger to the faster stall recovery gave the highest 240 Hz alignment count on the 440-case comparison, 62 instead of 60. It produced 330 passages versus 337 for the selected preset. At 480 Hz it aligned 21 of 112 side starts versus 23, and in planar mode it aligned 59 of 352 versus 71. The preset uses the recovery settings that performed best across the checks.

Changing wall height alone did not improve alignment in the tested comparison. Raising the wall top to 88 mm produced 30 aligned finishes versus 33 at 77 mm over 290 matched cases (seeds 756991 and 808603).

## Tuned floor-level funnel

The tuned asymmetric profile has a 235 mm mouth, 113 mm outlet and 360 mm length. The search screened 75 symmetric and asymmetric profiles directly in 3D and retested 15 finalists on a different training bank. Selection favored good finishes on the weaker side and penalized passage rates below 65%. The selected geometry was frozen before evaluation on two unseen banks of 200 cases each (seeds 619839 and 727013). All designs received the same conditions at 240 Hz.

| Mode and result | Tuned funnel | Previous 3D example | 96 mm reference |
|---|---:|---:|---:|
| 3D left good finishes | 17 / 160 | 6 / 160 | 8 / 160 |
| 3D right good finishes | 34 / 160 | 21 / 160 | 27 / 160 |
| 3D total passages | 293 / 400 | 317 / 400 | 265 / 400 |
| Planar left good finishes | 20 / 160 | 21 / 160 | 23 / 160 |
| Planar right good finishes | 31 / 160 | 15 / 160 | 23 / 160 |
| Planar total passages | 234 / 400 | 285 / 400 | 253 / 400 |

The tuned profile increased good finishes on both sides in 3D, with fewer total passages than the previous example. Its 3D left-side passage rate was 103/160, just below 65%. Planar results favored the right side. These trials use modeled friction and mass properties. Use **Load tuned 3D funnel** to inspect, refine, or export the candidate.

## Historical candidate results for the raised-wall model

These archived tests used 52–77 mm walls. Search seed 20261277, 12 candidates, 6 generations, two 100-case training banks, mirrored walls. Each evaluated design saw 80 trials on each side and 40 upright. Selection was frozen before the three 1,000-case holdout banks (904801–904803).

| Starting pose | Candidate good / attempts | Reference good / attempts | Candidate passage |
|---|---:|---:|---:|
| Upright | 598 / 600 (99.7%) | 564 / 600 (94.0%) | 598 / 600 |
| Left side | 83 / 1200 (6.9%) | 90 / 1200 (7.5%) | 1185 / 1200 |
| Right side | 115 / 1200 (9.6%) | 103 / 1200 (8.6%) | 1199 / 1200 |

The search did not establish an improvement on both sides. Overall gains including upright starts do not conceal weak side alignment. The candidate is an inspectable experiment and does not replace the reference. Numerical failures remain counted: 18 candidate, 21 reference.

The base contacted a wall in 1295 of 3,000 candidate trials, with up to 41 simultaneous wall contacts. This confirms active volumetric contact, not exact physical fidelity.

A separate 300-case step-size check (seed 904811) changed 4 outcome classifications and 9 good-finish classifications from 240 to 480 Hz. Good finishes: 74/300 and 79/300. Numerical sensitivity and assumed mass properties prevent a calibrated real-world reliability claim.

Import `dist/data/full3d-example-design.json` to retest the historical candidate with floor-level walls. The archived holdouts are in `dist/data/full3d-validation.json` and retain each bank seed and case index.

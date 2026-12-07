# Full 3D contact (v6.2)

The previous browser model projected all geometry intersecting the 52–77 mm guide band into a convex planar outline, then froze roll/pitch. The band was not an infinitely thin slice, and the base was included in the source, but changing contacts as the duck rocks could not be represented. Full projected outline mode was also not a substitute for 3D contact.

## Complete geometry

The assembled source STL bounds are 86 × 94.501 × 100.800 mm. Its circular base is 86 mm in diameter and extends from 0 to 19 mm above the source origin. Both base bands are included, followed by six body/head bands. Eight convex shapes approximate the complete duck; concavities within each band are filled. The separate receiver 3MF is not attached.

Closed, mitered solid prisms cover every wall segment, including its sides, ends, top and underside, with 6 mm stock and the saved 52–77 mm guide height. That height describes the actual walls; it never clips the duck collider. Gravity, floor friction, multiple simultaneous contacts, continuous collision detection, free translation/roll/pitch/yaw, and acceleration-limited guide motion are simulated with Rapier 3D 0.21.0. The engine and its Apache-2.0 license are vendored, including offline WASM. No external CDN or artificial aligning torque is used.

Every step audits contact penetration against floor and walls. Excessive penetration is a numerical failure and remains in the denominator. Contact counters are accumulated solver samples, not independent impact events. Replay projects the actually rotated compound hulls; darker bands identify the base.

## Assumptions and scoring

This is an uncalibrated rigid-body model. Mass is assumed 100 g; angular inertia uses the enclosing box approximation. Side COM varies 28–48 mm above the base, with 36 mm for upright starts. Friction and slight size variation follow the UI ranges. Actual hollow construction, mass distribution, compliance and friction require measurements. Solver agreement alone is not physical validation.

The body settles for one second before feeding. The two observed sides receive 40% of trials each, with 20% upright; both approach directions vary independently. Delivery is measured when the COM reaches the actual outlet, inside the opening, without the whole body clearing above the guide. This measures the handoff plane, not fully cleared and settled downstream motion. Good finish means positive upright within 15°, or either axial direction within the yaw target (5° default) with pitch at most 45°.

A separate task version prevents planar scores becoming 3D scores. Switching models clears the run; planar-only APIs reject 3D evaluation requests. Outline options apply only to planar mode. Full 3D supports the bundled mesh, while arbitrary imported 2D outlines remain planar.

## Testing and reproduction

Tests cover the base dimensions, full-height mirrored walls, active base contact, multiple simultaneous contacts, changing pitch, absence of wall contacts when walls are raised above the duck, deterministic repeat trials and worker-count independence, and rejection of falsely aligned inverted finishes.

Run `npm test`. The hosted and offline browser builds were also exercised through 3D evolution, mirroring, paired validation and contact reporting. A later final browser check was blocked by an account usage limit.

Run `node scripts/benchmark-full3d.js`, then `node scripts/verify-full3d.js` and `node scripts/report-full3d.js` to rebuild the frozen example and report. Selection precedes three independent holdout banks. Default UI search coverage remains 180 trials on each side per candidate across three banks; default unseen coverage is 1,200 per side. Full 3D is substantially slower than planar screening.

Upstream references: [colliders](https://rapier.rs/docs/user_guides/javascript/colliders/) and [contact manifolds](https://rapier.rs/docs/user_guides/javascript/advanced_collision_detection_js/).

## Frozen candidate results

Search seed 20261277, 12 candidates, 6 generations, two 100-case training banks, mirrored walls. Each evaluated design saw 80 trials on each side and 40 upright. Selection was frozen before the three 1,000-case holdout banks (904801–904803).

| Starting pose | Candidate good / attempts | Reference good / attempts | Candidate passage |
|---|---:|---:|---:|
| Upright | 598 / 600 (99.7%) | 564 / 600 (94.0%) | 598 / 600 |
| Left side | 83 / 1200 (6.9%) | 90 / 1200 (7.5%) | 1185 / 1200 |
| Right side | 115 / 1200 (9.6%) | 103 / 1200 (8.6%) | 1199 / 1200 |

The search did not establish an improvement on both sides. Overall gains including upright starts do not conceal weak side alignment. The candidate is an inspectable experiment and does not replace the reference. Numerical failures remain counted: 18 candidate, 21 reference.

The base contacted a wall in 1295 of 3,000 candidate trials, with up to 41 simultaneous wall contacts. This confirms active volumetric contact, not exact physical fidelity.

A separate 300-case step-size check (seed 904811) changed 4 outcome classifications and 9 good-finish classifications from 240 to 480 Hz. Good finishes: 74/300 and 79/300. Numerical sensitivity and assumed mass properties prevent a calibrated real-world reliability claim.

Use **Load tested 3D example** to inspect the frozen run, combined holdouts, side failure maps and replays. JSON exports retain each original bank seed and case index.

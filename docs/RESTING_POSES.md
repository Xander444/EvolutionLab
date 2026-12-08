# Resting poses and side-priority tests — version 6

Left and right side families remain physically observed. The optional expanded diagnostic set adds **one model-predicted tilted side contact**, not another physically confirmed observation. Upright is sampled separately and accepted at any heading. Both end-first headings count within ±5°.

## Search and confirmation

A floor-only Godot/Jolt audit uses the supplied compound mesh proxy, with no guide present. It starts from 720 approximately uniform sphere normals (full roll and pitch coverage), independent random yaw, COM values 28/38/48 mm, friction 0.25/0.45/0.65 and drops 0.8/8/25 mm. It runs for eight seconds with sleeping disabled. Acceptance requires at least 0.65 seconds below 1 mm/s and 1°/s in the final 0.75 seconds, normal drift below 0.5°, and floor penetration at most 1 mm. 656 cases met those criteria.

Complete-linkage clustering limits each cluster diameter to 12°. The representative is an observed medoid, not an averaged direction. Each of ten clusters gets 36 follow-up trials: 0°, 3° and 7° perturbations in four azimuths, at three COM levels. All 360 follow-ups are repeated at 240 and 480 Hz. A return requires the quiet criteria and a final normal within 12° of the candidate. Duplicate zero-degree starts intentionally check yaw sensitivity.

A new contact is included only if it returns at least 24/36 at **both** timesteps, and at least 8/12 at each of two COM levels, with positive original-STL support margin of at least 0.25 mm. That support check uses mesh points within 0.25 mm of the floor. This finite-thickness approximation and these thresholds are screening choices, not proof of all equilibria.

The included cluster returned 30/36 and 26/36; at COM 28 and 38 mm it returned 12/12 in both checks. Its source up normal is approximately (−0.8650, 0.4587, −0.2032), so its base-to-top axis is about 11.7° below horizontal. Its original-mesh support margins at COM 28/38/48 are 5.63/4.95/0.73 mm. It is less robust at high COM, so its browser cases use **28–38 mm**. Continuous values between those tested endpoints are an interpolation assumption.

The other notable candidate changed from 24/36 returns at 240 Hz to 7/36 at 480 Hz, and fails the tighter support check; it remains in the audit but is not included in ordinary cases. All exclusions, not just successful candidates, are retained in the data. Cluster counts must never be used as physical occurrence probabilities.

## Simulation modes

- **Expanded model contacts (diagnostic)**: left, right and the additional tilted contact; equal side-profile weights. “Model-confirmed” means it passed the finite checks above.
- **Left + right sides (priority, default)**: only left and right, equally weighted, as reported physically.
- **All roll angles (stress)**: the original twelve nominal roll slices, including unstable starts.

Every complete five-case block contains four side trials and one upright trial. Default mode uses 40% left, 40% right and 20% upright; the other modes divide their 80% side budget equally among selected profiles. These are test priorities, not measured occurrence frequencies. Left/right counts and both end-first directions are balanced separately. Arbitrary small counts differ by at most one per side. The ranking uses the weaker side within the weakest training bank. The added pose’s COM range is coupled to its stability evidence. Mode comparisons involving that pose therefore change both contact geometry and its COM range. Observed-only versus all-roll stress preserves the other case conditions exactly.

The original observed medoid profiles remain at indices 13/14; upright remains 12 and the added profile is 15. All contact slices use the original STL transformed to their representative orientation and clipped to the assumed **52–77 mm wall band**. Source Z is the base-to-top axis. Source coordinates map to native (x,z,−y), with projected COM and a full rotation basis retained. The browser still freezes roll/pitch; it cannot predict transitions between these states. Use native 3D or physical tests for those transitions.

## Reproduce

Requires Godot with Jolt, Python NumPy/SciPy, and Node:

```sh
python3 scripts/discover-balance.py --count 720 --jobs 4 --hz 240 --out dist/data/balance-discovery.json
python3 scripts/discover-balance.py --confirm dist/data/balance-discovery.json --jobs 4 --hz 240 --out dist/data/balance-confirmation-240.json
python3 scripts/discover-balance.py --confirm dist/data/balance-discovery.json --jobs 4 --hz 480 --out dist/data/balance-confirmation-480.json
python3 scripts/include-balance-poses.py
python3 scripts/audit-3d.py --pose-mode confirmed --cases 120 --jobs 4 --hz 480 --out dist/data/confirmed-reference-3d-480.json
```

Native contact trajectories may vary with engine build and job layout. Recorded engine: Godot 4.7.2, four jobs. Re-extraction or changed mass/contact assumptions requires new search and validation results. Actual material friction, mass distribution and guide height still need measurement. The old v4 pose report is retained separately.

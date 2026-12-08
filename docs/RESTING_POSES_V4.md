# Observed resting poses — version 4

The user confirmed that the physical object rests on its **left or right side**. Normal simulation now samples those two side families, independently of whether the head or base initially faces the outlet. Arbitrary starting yaw is retained. Upright remains a third starting category and is a good finish at any heading.

Left and right are balanced, with counts differing by at most one. The existing case mixture remains one third upright and two thirds side-lying; neither that mixture nor equal side frequency has been measured. Do not interpret it as the real pickup distribution. Which side an object rests on is distinct from which end reaches the outlet first.

## Contact geometry

A floor-only native audit sampled the two nominal side starts and upright starts, with varied yaw, COM, scale and friction. After four seconds, 113 of 120 cases met linear speed below 1 mm/s and angular speed below 1°/s; seven were still moving. The full audit is retained, including those seven. No guide score was used to choose the poses.

For each side family, a medoid of the quiet final upward directions supplies a representative resting pose. This is an actual sampled direction rather than an average that might itself be unsupported. The original STL is transformed into that pose, put on the floor, and sliced through the 52–77 mm guide-contact band. Longitudinal COM is projected consistently into the tilted footprint. The two approximations have axial pitches of about −19.9° and −18.0°, and contact widths of about 85.3 and 84.1 mm. These are model predictions, not measurements of the printed setup.

The browser keeps each representative roll/pitch fixed during a trial. Changing COM in the browser does not update its resting tilt; actual rocking and changes between resting states need native 3D or physical tests. Compound convex native hulls, approximate mass distribution and unconfirmed guide height remain limitations. The user's observation determines which side families to sample; simulation is not used to invent their occurrence probabilities.

## Stress mode and compatibility

**All roll angles (stress)** retains the original twelve nominal fixed-roll slices, including unstable postures. It is deliberately separate from the normal score. For a given seed, switching pose mode preserves every case's heading, offset, speed, friction, COM and scale. Only pose selection changes. Arbitrary primitive/imported planar outlines use one footprint; twelve duplicate poses do not create additional coverage.

The native coordinate mapping was also corrected. Source (x,y,z) maps to native (x,z,−y); the original roll-index convention differed between the two solvers. Both now use the same underlying pose, and native starts can use the full basis of the representative settled pose. Old native counts and v3 fitness are historical, not comparable current scores.

Model version `planar-transport-v4` rejects old checkpoint fitness. The downloadable example is recomputed. Original slices, old benchmark results and the v3 example are retained for provenance.

## Reproduce

```sh
# Floor-only settling always starts from the two original nominal side slices.
python3 scripts/audit-3d.py --cases 120 --jobs 4 --settle-only --out dist/data/stable-settling.json
# Requires NumPy and SciPy; regenerate the two nominal resting contours.
python3 scripts/extract-resting-poses.py
node scripts/benchmark-v4.js --seeds=20261221,20261222,20261223 --workers=2 --concurrent=3 --generations=20 --population=24 --cases=144
python3 scripts/audit-3d.py --cases 120 --jobs 4 --hz 240 --out dist/data/resting-reference-3d-240.json
python3 scripts/audit-3d.py --pose-mode all --cases 120 --jobs 4 --hz 240 --out results/all-roll-3d.json
npm test
```

Native contact trajectories can vary with engine build and job layout. Record both. Rebuilding resting contours changes the model input: recalculate prior scores rather than reusing cached fitness.

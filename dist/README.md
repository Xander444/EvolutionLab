# Evolution Lab

A general evolutionary optimizer with a visual object-transport simulator and a formula task editor. Moving objects and design objects have editable names. Different tasks can reuse the selection, crossover, mutation, rejection and checkpoint engine by supplying their own evaluator.

## Floor-level duck contact

The bundled duck now defaults to **full 3D contact** for evolution, unseen validation and replay. The full collision shape includes the 86 mm diameter, 19 mm high base. Eight convex bands approximate the assembled STL. Closed wall prisms extend from the floor to 77 mm at the original scale. The head can contact the walls in both resting side poses, and the 3D outlet check uses the collider within the wall height. The duck can rock and tip freely. Planar mode remains available, with separate scores.

**Refine selected design** starts a local search. Side failure maps show good finishes / attempts by offset and yaw; select a cell to replay its hardest case. **Load refined 3D funnel** imports the revised wall bends and pre-exit recovery settings. **Load tuned 3D funnel** loads the earlier design. Use **Test selected design** after editing speed or recovery settings to test those values without starting a new search. Switch modes to compare the same design on fresh cases. Small refinement runs try changes to both wall bends and overall dimensions. See [3D geometry, assumptions and results](docs/FULL_3D.md).

The default tests prioritize the two physically observed sides: 40% left, 40% right and 20% upright. The expanded set with a model-predicted tilted contact and all-roll stress remain separate diagnostic options. This is model evidence, not physical confirmation. Earlier checkpoints use a different contact model. Reload their design JSON and recalculate scores. The default objective is a good finish: upright at any heading, or either end first within ±5°, with up to two bounded recovery attempts. Rename End A and End B to match your object. The exact translated 96 mm curved reference is retained. Searches and validation use 1–8 browser workers; the source runner also supports independent concurrent searches. See [resting-pose changes](docs/RESTING_POSES.md), [physics, recovery and calibration](docs/PHYSICS_V3.md) and [benchmark results](docs/BENCHMARK.md).

## Open the program

Use the hosted app or unzip the download and open **Evolution_Lab.html**. This single-file edition embeds the code, worker, object geometry and example designs. No installation, network connection or API key is needed. If a browser restricts local workers, run `python3 serve.py` and open the displayed URL.

1. Name your objects. In **Object shape & size**, choose the bundled irregular object, rectangle, ellipse, capsule or imported outline. Press **Apply object** after geometry edits.
2. Set the allowed dimensions and operating conditions. **Quick explore** uses 12 candidates × 6 generations in 3D (24 × 20 in planar mode), with 150 cases per training set (three sets by default), totaling 180 left-side and 180 right-side trials per candidate. **Thorough search** uses 24 × 20 in 3D (48 × 60 in planar mode), with 600 per set, totaling 720 trials per side per candidate. Default unseen testing uses 3,000 cases (1,200 per side); the thorough preset uses 9,000 (3,600 per side). Case counts are not physical success probabilities.
3. Optionally enable **Mirror walls** to constrain one wall to the reflection of the other. Press **Start evolution**. Candidates are tested on the same training cases; failures cannot breed. Pause, inspect a candidate, scrub or slow down its replay, and edit dimensions manually.
4. Test the frozen winner on unseen cases and wider stress conditions. **New test seed** creates a fresh bank for the next comparison. The reference receives exactly the same cases.
5. Save a run, restore it, or add generations. Download STEP solids, SVG, concept STL, design JSON and paired test results. Use Load design JSON to restore editable parameters without reusing stale scores. The example buttons load the dimensions of previously tested designs for a fresh run.

The browser stores the last completed generation. Save a JSON checkpoint for a portable copy of its object settings, names, conditions, genomes, ancestry and random state. Mid-generation progress is not included until the generation finishes. Geometry and settings edits apply to a new experiment; Resume retains the existing experiment's settings. Changing object geometry resets the displayed run but leaves the latest browser autosave available. Run scores depend on the contact model. Earlier checkpoint scores need recalculation.

## Mirrored walls

**Mirror walls** is off by default. Turning it on uses the complete left inner contour for both walls, reflected across the centreline, including the reference curve family. Evolution has four shared bend controls instead of eight independent ones; crossover, mutation, repair and immigrants retain the constraint. Replay, collision rails and STEP/STL/SVG export all use this same contour.

Changing the toggle starts a fresh experiment and clears displayed scores. Save the current run first if you need a portable copy. Run checkpoints and design JSON retain the setting. Turning it off allows the walls to evolve independently again. **View 96 mm reference** and paired reference tests always retain the exact original asymmetric reference for comparison.

Run `node scripts/benchmark-mirror.js --workers=4` to reproduce the separate mirrored benchmark with three unseen banks (3,600 trials per side in total). Its results and design are separate from the existing independent-wall example.

## Objects and custom tasks

Normal tests of the bundled irregular object use the two reported side families equally. Expanded diagnostic tests add one model-predicted contact with equal weights among their three side families. Their nominal contact slices include tilt from a separate floor-only 3D settling audit; the original twelve roll slices remain available under **All roll angles (stress)**. Upright starts are sampled separately, at any heading. Equal side weights and the 20% upright mix are deliberate test priorities, not measured occurrence frequencies. Both end-first approach directions have balanced counts within each side. Position, yaw, speed, friction, COM and size vary independently of the side assignment. Its **Planar contact band at guide level** uses contact geometry extracted from the floor to 77 mm; the pale replay outline shows the full projection. **Full projected outline** is a different planar envelope assumption. Uniform scaling also scales the contact height band, centre of mass and inertia.

Primitive objects use an extruded planar footprint. Their upright test category uses the same footprint, rather than inventing an unknown third dimension. Capsules can be horizontal or vertical. Custom outline JSON is either `[[x,y], ...]` or `{"points":[[x,y], ...]}` in millimetres. The import accepts 3–256 points, converts concavity into a convex hull, and normalizes its origin. The centre of mass is assumed at the bounding-box centre; uniform planar area determines yaw inertia about it. Set appropriate dimensions and friction for your application.

**Task studio** accepts bounded real/integer variables, constants, derived metrics, constraints and ordered objectives. The beam example minimizes mass subject to deflection. Expressions are explicitly parsed; no JavaScript evaluation or property access is accepted. For other numerical models, implement `examples/task-adapter.js` following `docs/TASK_ADAPTER.md`. Arbitrary tasks need a valid evaluator; this program does not infer reliable physics from a written description.

## How the optimizer searches

The engine uses seeded randomness, tournament selection, categorical inheritance, continuous blending, Gaussian mutation, elites and immigrants. Three independent shared training sets reduce dependence on one lucky bank. Experimental adaptive mode adds local refinement, coherent wall inheritance, diverse parents, duplicate avoidance and more exploration after stagnation. Crossover remains the default; adaptive did not outperform it in the historical v5 comparison. The v6 rerun uses crossover with the larger observed-side test budget. Failed populations reseed. Optional task-specific repair and starting templates keep useful search regions reachable. The transport task permits bounded offset curves, preserves the exact translated reference family, and seeds early/late convergence, angular and curved families. Geometry checks reject pinches and extreme slopes.

Rank order is strict: geometry feasibility and passage threshold for each side in every training set; lowest side good-finish rate in any set; lowest overall set good-finish rate; overall good finishes; passages; RMS angle; retries; time; length. Upright or one easy side cannot hide failure on the other. Per-pose and per-approach counts are included in exported results, with separate left/right tables in Unseen tests. A good finish means either end within ±5° or upright at any heading at the outlet; starting direction does not need to be preserved. Every attempt remains in the denominator. The angle target is editable. Templates are starting points, not certified solutions. The displayed best candidate is best on this finite training bank, not a proven global optimum.

Training uses stratified offset, yaw, speed, friction and COM ranges with explicit offset/yaw boundary cases. Defaults: ±50 mm offset, ±90° end-first yaw, 120–300 mm/s, wall friction 0.08–0.35, floor friction 0.20–0.65. The source object's COM is sampled 28–48 mm from its local origin; these are assumptions. All candidates receive identical conditions. Frozen winners use an independently seeded test bank; repeatedly tuning against that bank makes it development data.

## Planar physics and geometry (fast mode)

Two simulated walls have 6 mm stock. CAD export stock is adjustable outward from the simulated inner contour; changing stock does not re-run outside-contact physics. Genes change entry/exit widths, convergence and straight lengths, independent intermediate bends and angular/curved interpolation. The translated reference is 208 mm entry, 96 mm exit and 295 mm long, with the unshifted source preserved in `source-data/current-contour.json` and the translated sample in `dist/data/object.json`. All displayed dimensions are clear interior dimensions.

The solver uses rigid planar translation/yaw, twelve default frictional impulse iterations, a nominal 1/240 s step and a maximum 2 mm feed displacement per step. Deep interpenetration is rejected as numerical failure. **Arrival is measured when the object's COM reaches the actual outlet**, with the projected contact outline within the exit width (0.25 mm tolerance). Changing the straight length now changes the traversed path. Other outcomes are stalled, timed out, missed, or numerical failure. Upright cases count as good finishes at any heading; the secondary side-only alignment metric excludes them.

A nearly round object can fit an exit in many headings. The diagnostic checks sampled orientations that remain geometrically admissible. It explains why a narrower opening may jam without reliably aligning an object. It is not an exhaustive guarantee of continuous 3D behaviour.

Pitch and roll are fixed in the browser. Robot feed changes during acceleration-limited retreat and lateral recovery. There is no tipping, wall climbing, elasticity, powered intake, moving terrain or multiple-object simulation in the browser. A separate native Godot/Jolt runner permits full 3D rotation and is included for independent audits. Friction, COM and inertia need measurement. STEP solids and concept STLs use the active contact-height band and contain no mounting holes, fillets or strength verification. Units are mm; X follows travel, Y is transverse and Z is height.

## Tests and source

Node 20+; no npm dependencies:

```sh
node --test tests/*.test.js
node scripts/run-task.js examples/beam-task.json --generations 30 --out results/beam
node scripts/run-task.js examples/task-adapter.js --generations 30 --out results/target
node scripts/benchmark-v6.js --workers=4
python3 scripts/audit-3d.py --cases 120 --jobs 4
python3 scripts/package.py
```

`dist/lib/core.js`: general evolution. `objects.js`: shapes and model construction. `poses.js`: observed side starts and separate roll stress. `finish.js`: final-pose acceptance. `transport.js`: built-in contact simulation. `expressions.js`: formula task. `worker.js`: background execution. `app.js`: interface. `export.js`: SVG/STL/CSV. `cad.js`: direct STEP solid export. `scripts/package.py`: self-contained HTML and ZIP.

`source-data/object.stl` is the original source mesh; its SHA-256 is retained. The older C++ solver is included solely as provenance. See `docs/BENCHMARK.md` for measured virtual results and limitations. User-added names, models and results stay on the device.

The current benchmark runner writes a checkpoint after each completed generation in `results/`. Rerunning the same command resumes compatible checkpoints. Use `--concurrent` and comma-separated `--seeds` to run independent searches together.

## STEP and editable designs

Select a candidate (or **View 96 mm reference**) in Population, set CAD wall stock, and choose **STEP solids**. It downloads two independent solid walls in millimetres with the exact segmented inner contour tested by the simulation. Curved paths are approximated by short straight segments; the export does not silently replace them with a different spline. The Z positions retain the active contact band. Add mounting holes, support brackets and fillets in your CAD program.

Save **Design JSON** alongside STEP to reload the dimensions and names in this app. STEP preserves geometry, not a parametric history. Use **Load design JSON**, then test again under the current model. Formula tasks export their task/run data; STEP is available for the built-in wall-transport design. Direct STEP was independently checked with Open CASCADE on 19 examples / 38 valid solids. Run `python3 scripts/verify-cad.py` with CadQuery installed to reproduce.

## GitHub Pages

In **Settings → Pages**, select **GitHub Actions** as the publishing source.
The **Deploy Evolution Lab to GitHub Pages** workflow tests the app and
publishes `dist/` on pushes to `main`. It can also be run from the Actions tab.
The app uses relative URLs for its workers, data, and downloads so it works
under the repository path `/EvolutionLab/`.

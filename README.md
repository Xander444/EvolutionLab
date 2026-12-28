# Evolution Lab

[Open the simulator on GitHub Pages](https://xander444.github.io/EvolutionLab/) · [Offline program and source](https://xander444.github.io/EvolutionLab/downloads/Evolution_Lab.zip)

A general evolutionary optimizer with a visual object-transport simulator, a cup and lid fluid model and a formula task editor. Moving objects and design objects have editable names. Different tasks can reuse the selection, crossover, mutation, rejection and checkpoint engine by supplying their own evaluator.

## Advanced fluid experiments

Open **Fluids** in this checkout. Duplicate or import designs, choose **All designs**, enter **Simulations per design** and select **Simulate**. Select **Evolve** to queue separate searches. Set budgets in **Experiment** and use **Save designs** before closing the tab. [Example JSON](examples/advanced-lid.json) · [Field guide and schema](docs/fluid-lab-2.md) · [Measured comparison, CAD and cold-water test procedure](docs/lid-study.md). The study covers two evolved finalists, 12 references and random search. Predictions are provisional. Use **Classic lab** to retain the original simulation.

## Design and Experiment

Choose the task above the editor. Switching between **Design** and **Experiment** preserves the active task, draft, applied geometry and search state. Changing the actual task, applying new geometry or starting a new search invalidates results that depended on the previous model. Save a run before replacing its inputs.

- **Object transport** edits the moving part and guide separately. A new moving part keeps the current guide. Apply or revert guide previews before running.
- **Custom formula task** generates a design editor for each variable. Edit starting values and bounds, check constraints and objective values, then apply. The optional task JSON field `seed` maps gene names to starting values. Exhaustive integer grids still enumerate all combinations.
- **Fluids** keeps cup and lid geometry in Design and motion, calibration, target flow and search budgets in Experiment.

## STEP component import

Select **Import STEP components**, add one or more .step, .stp or .stl files and select the assembly bodies to use. Choose the travel, lateral and up axes in that order. Reversing travel or flipping up preserves handedness. Parts keep their file coordinates. The preview and dimensions use millimetres. Separate files must share a coordinate system to be used together. The component list stays in this tab until cleared or reloaded. Save applied dimensions or collider data with the relevant design, task or setup.

| Component | Representation used |
| --- | --- |
| Moving object | One convex collider per selected solid in 3D and a combined convex outline in planar mode. The imported orientation starts on the floor. Both ends are tested. |
| Guide pair | A sampled fit of the inner profiles to the editor's curve families. Check the displayed maximum sampled error, envelope, stock and height before applying. |
| Individual guide | Select left or right as viewed on the canvas. The existing exit gap locates one wall. Entry, lengths and curve family are shared, so check the opposite side too. |
| Formula variable | Map a selected extent to a starting value. Check the units and bounds. Repeat to assign additional variables. |
| Cup, lid, guard, vent or slot | Detect a cylindrical bore or flat lid openings, or map an extent to any geometry field. Verify rounded measurements and subtract cup floor thickness from overall height where needed. |

The importer uses the CAD kernel locally in a worker, with a 40 MB limit per file. There is no CAD upload. Body count, mesh complexity and model dimensions are bounded. STEP does not imply a new evaluator. Complex surfaces, fluid channels, contact cavities and material properties require separate modeling. Keep originals for exact CAD. Motion assumes a centred mass, box inertia and a 100 g body. Directional sampling keeps up to 192 vertices per convex body and 48 bodies per moving part. Separate concave shapes into convex components before importing for 3D.

The hosted and offline readers use [occt-import-js 0.0.23](https://github.com/kovacsv/occt-import-js) and [Open CASCADE Technology](https://dev.opencascade.org/). The unmodified wrapper, compressed WASM binary and both license files are in `dist/vendor`. To replace the reader, copy the wrapper from its npm package, compress `occt-import-js.wasm` with `gzip -9cn` into `dist/vendor/occt.wasm.gz` and rerun `python3 scripts/package.py`.

## Fluid simulation

[Open Fluids](https://xander444.github.io/EvolutionLab/#fluids) to simulate lateral slosh, leakage and pouring. Start with the coffee lid, change the bore and fill level, or import a recorded acceleration CSV. Pin a design, lock dimensions and evolve against paired motion tests while preserving drinking flow. Export time traces, settings, validation results and OpenSCAD geometry. The offline version includes the same solver.

This reduced cylindrical model is intended for design screening. Confirm results on a clamped cold-water fixture. [Model, examples, search budgets and limitations](docs/fluids.md)

## Strict search

The app now checks the training winner against your starting design on fresh normal and stress cases. Keep **Allowed passage loss** at zero to protect throughput. The Population tab shows the decision and lets you inspect either guide. Small integer formula tasks use complete enumeration when the budget allows.

For a formula task, choose **Standard** for 24 designs over 40 generations. **Thorough** keeps 24 designs and runs 160 generations. Strict estimates slopes and variable interactions, repairs constraint violations and scans other regions when progress stalls. Each probe spends a population slot and is checked by the same evaluator as a regular candidate.

[15 design benchmarks and runtime measurements](docs/design-tests.md) · [Guide selection rules](docs/strict-search.md)

## Design and compare funnels

1. Drag an entry, exit or wall point on the drawing, or enter values in **Design**. The four bend controls sit at 20%, 40%, 60% and 80% of the taper. **Scanned** deforms the original profile. **Smooth** and **Angular** use interpolated and straight sections.
2. Click a lock to hold a dimension fixed during evolution. Use the three dots for a minimum or maximum. To keep the printed 96 mm gap, lock **Exit** at 96. To prevent a narrower pinch anywhere, set **Minimum gap** to 96 too. **Mirror walls** shares the entire left contour.
3. **Envelope & wall material** controls the inside width, length, minimum gap, maximum exit, slope, stock and wall height. The width is measured from the centreline to each inside face and doubled. Allow extra space for the outside material. A height of zero uses the model height. **Apply changes** makes the preview the seed for the next run. **Undo** restores the last applied design.
4. Use **Test 20 cases** for a quick comparison. **Pin design** keeps up to four variants in the current tab. Select a pin to overlay it. The table only compares scores from matching objects, sampling, motion and solver settings. A different seed or case count requires retesting. **Files & CAD** includes design JSON, STEP, SVG and STL.
5. Under **Experiment**, choose **Pilot** for a 6 × 2 search with ten cases per candidate. Use **Standard** or **Thorough** for more coverage. Large automatic tests are opt-in. Load a fresh test seed under **Unseen tests** before checking the finalist.

**Calibration.** 3D uses the same guide height and stock as the solid exports. Planar mode uses the chosen stock and a fixed outline, so changing wall height requires a 3D run to see its effect. The nominal clearance readout subtracts the scaled 86 mm base diameter from the narrowest inside gap. It excludes tilt, friction and manufacturing variation. In **Test conditions & calibration**, enter the measured duck centre of mass along its longitudinal axis in mm from the bottom of the base. Zero keeps the original sampled side values and the approximate upright value. Size variation is a symmetric percentage. Zero fixes the nominal scale and −1 keeps the legacy −3% to +3.5% sampling. The inertia approximation remains unchanged.

**Performance.** 3D workers batch candidates by case. They restore the same settled world before each guide starts moving. Validation stores only the most recent completed reference bank and invalidates it when the object, seed or simulation conditions change. Testing the reference by itself evaluates it once. Run `node scripts/benchmark-validation.js` for two candidate checks and one reference check with the same 20 cases and two workers. Set `ROWS=1` to include each result. The full suite runs with `npm test`. Rebuild downloads using `python3 scripts/package.py`.

## Floor-level duck contact

The bundled duck now defaults to **full 3D contact** for evolution, unseen validation and replay. The full collision shape includes the 86 mm diameter, 19 mm high base. Eight convex bands approximate the assembled STL. By default closed wall prisms extend from the floor to 77 mm at the original scale. The head can contact the walls in both resting side poses, and the 3D outlet check uses the collider within the wall height. The duck can rock and tip freely. Planar mode remains available, with separate scores.

**Refine selected design** starts a local search. Side failure maps show good finishes / attempts by offset and yaw; select a cell to replay its hardest case. **Refined 3D** imports the revised wall bends and pre-exit recovery settings. **Tuned 3D** loads the earlier design. Use **Test selected design** after editing speed or recovery settings to test those values without starting a new search. Switch modes to compare the same design on fresh cases. Small refinement runs try changes to both wall bends and overall dimensions. See [3D geometry, assumptions and results](docs/FULL_3D.md).

The default tests prioritize the two physically observed sides: 40% left, 40% right and 20% upright. The expanded set with a model-predicted tilted contact and all-roll stress remain separate diagnostic options. This is model evidence, not physical confirmation. Earlier checkpoints use a different contact model. Reload their design JSON and recalculate scores. The default objective is a good finish: upright at any heading, or either end first within ±5°, with up to two bounded recovery attempts. Rename End A and End B to match your object. The exact translated 96 mm curved reference is retained. Searches and validation use 1–8 browser workers; the source runner also supports independent concurrent searches. See [resting-pose changes](docs/RESTING_POSES.md), [physics, recovery and calibration](docs/PHYSICS_V3.md) and [benchmark results](docs/BENCHMARK.md).

## Open the program

Use the hosted app or unzip the download and open **Evolution_Lab.html**. This single-file edition embeds the code, worker, object geometry and example designs. No installation, network connection or API key is needed. If a browser restricts local workers, run `python3 serve.py` and open the displayed URL.

1. Name your objects. In **Moving object & names**, choose the bundled irregular object, rectangle, ellipse, capsule or imported outline. Press **Apply object** after geometry edits.
2. Set the allowed dimensions and operating conditions. **Standard** uses 12 candidates × 6 generations in 3D (24 × 20 in planar mode), with 150 cases per training set (three sets by default), totaling 180 left-side and 180 right-side trials per candidate. **Thorough** uses 24 × 20 in 3D (48 × 60 in planar mode), with 600 per set, totaling 720 trials per side per candidate. Standard unseen testing uses 3,000 cases (1,200 per side); the thorough preset uses 9,000 (3,600 per side). Case counts are not physical success probabilities.

   Choose **Planar · screening** to unlock three additional presets in Experiment. Each uses the existing object, constraints, and starting design.

   | Preset | Population × generations | Cases × sets per design | Maximum training trials | Unseen cases |
   | --- | ---: | ---: | ---: | ---: |
   | Explore | 96 × 40 | 75 × 2 | 576,000 | 1,500 |
   | Precision | 12 × 12 | 1,200 × 4 | 691,200 | 15,000 |
   | Extensive | 48 × 60 | 1,200 × 4 | 13,824,000 | 15,000 |

   Use Explore to sample many shapes and Precision to refine a promising one. Extensive keeps Thorough’s population and generations while testing each candidate on 4,800 cases. Allow time for a long run. Confirmation and unseen tests are additional. More samples reduce sampling noise, but planar physics still omits 3D effects. Switching a planar-only preset to full 3D selects Pilot. Custom sizes remain editable.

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

The engine uses seeded randomness, tournament selection, categorical inheritance, continuous blending, Gaussian mutation, elites and immigrants. Three independent shared training sets reduce dependence on one lucky bank. Experimental adaptive mode adds local refinement, coherent wall inheritance, diverse parents, duplicate avoidance and more exploration after stagnation. Strict is the app default. The historical v5 comparison favored crossover over adaptive. The v6 rerun uses crossover with the larger observed-side test budget. Failed populations reseed. Optional task-specific repair and starting templates keep useful search regions reachable. The transport task permits bounded offset curves, preserves the exact translated reference family, and seeds early/late convergence, angular and curved families. Geometry checks reject pinches and extreme slopes.

All guide strategies check geometry and minimum passage for each side in each set. Strict weights accuracy across all trials, the weakest side in a set and the weakest set at 55%, 30% and 15%. The earlier modes prioritize the weakest side and set. Upright or one easy side cannot hide failure on the other. Per-pose and per-approach counts are included in exported results, with separate left/right tables in Unseen tests. A good finish means either end within ±5° or upright at any heading at the outlet; starting direction does not need to be preserved. Every attempt remains in the denominator. The angle target is editable. Templates are starting points, not certified solutions. The displayed best candidate is best on this finite training bank, not a proven global optimum.

Training uses stratified offset, yaw, speed, friction and COM ranges with explicit offset/yaw boundary cases. Defaults: ±50 mm offset, ±90° end-first yaw, 120–300 mm/s, wall friction 0.08–0.35, floor friction 0.20–0.65. The source object's COM is sampled 28–48 mm from its local origin; these are assumptions. All candidates receive identical conditions. Frozen winners use an independently seeded test bank; repeatedly tuning against that bank makes it development data.

## Planar physics and geometry (fast mode)

Both walls default to 6 mm stock. The planar solver uses half the selected thickness for the contact radius. The 3D solver uses the same mitered wall vertices as the CAD export. Genes change entry/exit widths, convergence and straight lengths, independent intermediate bends and angular/curved interpolation. The translated reference is 208 mm entry, 96 mm exit and 295 mm long, with the unshifted source preserved in `source-data/current-contour.json` and the translated sample in `dist/data/object.json`. All displayed dimensions are clear interior dimensions.

The solver uses rigid planar translation/yaw, twelve default frictional impulse iterations, a nominal 1/240 s step and a maximum 2 mm feed displacement per step. Deep interpenetration is rejected as numerical failure. **Arrival is measured when the object's COM reaches the actual outlet**, with the projected contact outline within the exit width (0.25 mm tolerance). Changing the straight length now changes the traversed path. Other outcomes are stalled, timed out, missed, or numerical failure. Upright cases count as good finishes at any heading; the secondary side-only alignment metric excludes them.

A nearly round object can fit an exit in many headings. The diagnostic checks sampled orientations that remain geometrically admissible. It explains why a narrower opening may jam without reliably aligning an object. It is not an exhaustive guarantee of continuous 3D behaviour.

Planar mode fixes pitch and roll. Robot feed changes during acceleration-limited retreat and lateral recovery. There is no tipping, wall climbing, elasticity, powered intake, moving terrain or multiple-object simulation in planar mode. A separate native Godot/Jolt runner permits full 3D rotation and is included for independent audits. Friction, COM and inertia need measurement. STEP solids and concept STLs use the active contact-height band and contain no mounting holes, fillets or strength verification. Units are mm; X follows travel, Y is transverse and Z is height.

## Tests and source

The download includes the simulator, source and regression fixtures. Large historical benchmark outputs remain in [the repository data directory](https://github.com/Xander444/EvolutionLab/tree/main/dist/data) for reproducing old reports.

Node 20+; no npm dependencies:

```sh
node --test tests/*.test.js
npm run benchmark:designs
node scripts/run-task.js examples/beam-task.json --adaptive 2 --generations 40 --out results/beam
node scripts/run-task.js examples/task-adapter.js --generations 30 --out results/target
node scripts/benchmark-v6.js --workers=4
python3 scripts/audit-3d.py --cases 120 --jobs 4
python3 scripts/package.py
```

`dist/lib/core.js`: general evolution. `objects.js`: shapes and model construction. `poses.js`: observed side starts and separate roll stress. `finish.js`: final-pose acceptance. `transport.js`: built-in contact simulation. `expressions.js`: formula task. `worker.js`: background execution. `app.js`: interface. `export.js`: SVG/STL/CSV. `cad.js`: direct STEP solid export. `scripts/package.py`: self-contained HTML and ZIP.

`source-data/object.stl` is the original source mesh; its SHA-256 is retained. The older C++ solver is included solely as provenance. See `docs/BENCHMARK.md` for measured virtual results and limitations. User-added names, models and results stay on the device.

The v6 benchmark runner writes a checkpoint after each completed generation in `results/`. Rerunning the same command resumes compatible checkpoints. Use `--concurrent` and comma-separated `--seeds` to run independent searches together.

## STEP and editable designs

Select a candidate (or **View 96 mm reference**) in Population, set stock under **Envelope & wall material**, apply changes and choose **Files & CAD** then **STEP solids**. It downloads two independent solid walls in millimetres with the exact segmented inner contour tested by the simulation. Curved paths are approximated by short straight segments; the export does not silently replace them with a different spline. The Z positions retain the active contact band. Add mounting holes, support brackets and fillets in your CAD program.

Save **Design JSON** alongside STEP to reload the dimensions and names in this app. STEP preserves geometry, not a parametric history. Use **Load design JSON**, then test again under the current model. Formula tasks export their task/run data; STEP is available for the built-in wall-transport design. Direct STEP was independently checked with Open CASCADE on 19 examples / 38 valid solids. Run `python3 scripts/verify-cad.py` with CadQuery installed to reproduce.

## GitHub Pages

In **Settings → Pages**, select **GitHub Actions** as the publishing source.
The **Deploy Evolution Lab to GitHub Pages** workflow tests the app and
publishes `dist/` on pushes to `main`. It can also be run from the Actions tab.
The app uses relative URLs for its workers, data, and downloads so it works
under the repository path `/EvolutionLab/`.

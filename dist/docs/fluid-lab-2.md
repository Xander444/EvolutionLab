# Advanced lid workbench

Open **Fluids** from this branch's standalone HTML or locally served dist directory. Choose **Load setup** for [the supplied example](https://github.com/Xander444/EvolutionLab/blob/main/examples/advanced-lid.json). The classic and advanced workspaces keep independent state. Loading a v1 file selects Classic lab and retains the original one-axis model. Loading a v2 file selects Advanced lab. Navigation preserves edits, the camera and runs. Save setup before closing the page.

## Run multiple designs

Choose **Duplicate** for a variation, **New** for a default lid, or **Load setup** to add JSON files. Name the designs and switch between them in the selector. **Save designs** exports the named inputs and grid choices. Load that file to append the set. Save before closing the tab. Runs, pins and results live in the tab only.

- Select **Current design** or **All designs**. **Simulate** at 1 uses each selected motion as previewed. For 2 or more, choose **Carry mix** to sample carrying motions or **Selected motion** to vary conditions while preserving each design’s motion. Advanced drinking sweeps use the validation sip angles and keep the configured azimuth. Expand the worst volume to see its trial number, motion and freeboard. The run JSON includes its conditions. Batch simulation uses a separate random stream from optimization and holdout. Use matching seeds, resolutions and validation settings for paired comparisons. Identical inputs replay the same trials. Mean and worst are escaped volumes in Advanced. Classic measures total outflow, including pours.
- **Evolve** queues one independent optimization per selected design. Under **Experiment → Custom**, set designs per generation, generations, training and holdout counts separately. The sidebar action starts the current design only. Classic supports the same simulation counts with its own mix of fill, motion and flow variations. Classic evolution keeps its preset budgets.
- **Parallel runs** sets simultaneous jobs per lab. Extra work waits in order. Reducing the value lets active jobs finish. Edits and removals leave submitted snapshots intact. Stop a queued or active job, or pause an advanced search at a generation boundary and download its checkpoint. Resume it here or load the checkpoint later.
- Use **Report** or **Open design** to inspect the original setup. If the active design has changed, the lab opens a separate copy. Export individual results as JSON or all completed rows as CSV. Evolution rows report the candidate on held-out motions, including candidates that missed a constraint.
- There is no preset ceiling on design count, queued runs or advanced trial counts. Browser memory and available time still apply. Simulation batches accumulate summaries. Evolution stores populations, evaluated designs and per-trial holdout results. Clear finished runs to free memory.

## Large search check

With the default advanced setup, seed 42, a 1 second duration, one worker and a custom budget of `[121, 1, 33, 241]`, the search evaluated 121 designs in a single generation. It used 33 training motions and 241 separate holdout motions. The starting score was 0.65975 and the selected score was 0.35752. The run took 13.7 seconds with Node 24 on a shared machine. This tests capacity and selection from a single population. It does not test improvement over successive generations or predict runtime for longer motions.

## Does a longer search help?

The search saves early finalists for a second comparison. It takes the leading designs and two exploratory picks from the first generation, each doubling of that generation count, and the end of the run. Duplicate designs are scored just once on the same intermediate validation motions. This adds validation work as the search grows. The solver fixes its choice before computing either holdout score.

Run `node scripts/check-lid-selection.js` for this comparison. All rows use 1 second motions. Seed 42 uses the large search settings above. The other rows use 24 designs per generation, 8 training motions and 32 holdout motions. Compare scores within rows. Lower is better.

| Seed | Starting lid | One generation | Three generations |
| ---: | ---: | ---: | ---: |
| 42 | 0.6598 | 0.3575 | 0.3575 |
| 103 | 0.7520 | 0.6376 | 0.6363 |
| 907 | 0.7923 | 1.1372 | 0.6415 |
| 206 | 0.4432 | 0.3528 | 0.1633 |
| 1439 | 0.4590 | 0.3997 | 0.1305 |

Seed 42 was the diagnostic case. Before retaining early finalists, the three-generation search dropped the first winner and scored 0.4967. The revised search retained that design. On the four additional seeds three generations beat one, but the one-generation candidate for seed 907 was worse than the original. This small sample does not guarantee improvement on future motions. Use the holdout decision and inspect the individual trials before applying a candidate.

## Solver revision 2

Use setup files to start a new run. Earlier optimizer checkpoints have incompatible scores and cannot be resumed under this model. The liquid solver adapts the [HEC-RAS subgrid storage concept](https://www.hec.usace.army.mil/confluence/rasdocs/d2sd/ras2dsedtr/6.5/numerical-methods/subgrid-concept) and the idea of [adaptive stepping used in Landlab](https://landlab.readthedocs.io/en/latest/user_guide/overland_flow_user_guide.html) to a circular deck. Neither project supplies lid-specific calibration.

Five lids (default, flat, raised lip, simple and guarded prototypes) were tested with a common default cup, liquid and seed across 12 motions. The table compares mean absolute differences between intermediate and fine runs, using the same 60 cases per version. Resolution changes both spatial and temporal sampling.

| Quantity | Original solver | Revision 2 |
| --- | ---: | ---: |
| Spill (mL) | 0.0591 | 0.0444 |
| Liquid remaining on deck (mL) | 0.1783 | 0.1113 |
| Flow over the reporting interval (mL/s) | 0.0128 | 0.0029 |
| Gross return (mL) | 0.7215 | 0.4663 |

The first six motions informed development. On the six additional motions alone, mean spill disagreement fell from 0.0367 to 0.0207 mL. Some cases got worse. The largest remaining differences across both groups were 0.812 mL spilled, 1.109 mL on deck and 5.875 mL returned. The worst final volume residual across all 180 new simulations was below 4 × 10⁻¹² mL. Agreement between grids does not establish physical accuracy. Treat small design differences as unresolved and verify with measured cold-water trials.

Run `node scripts/check-lid-grids.js` from the repository root for the per-case values. To reproduce the original column pass the path to the `dist` directory from commit `d07c6ab` as the first argument. The [earlier optimization study](lid-study.md) used the previous model.

## Workflow

1. Choose a reference or load a JSON file. Pin the starting design. Use **Design** to change dimensions, bounds, manufacturing assumptions and locks. A grey dimension is inactive. A disabled lock means the optional parameter has no search range yet.
2. Drag the lid to inspect the generated solid. Select **Cup section** and move the plane to inspect holes and guard connections. Dots on the lid denote computed pools with illustrative radii. The section traces the modal free surface. Use the selector beside the chart to inspect escaped, consumed, channel, pressure and conservation traces. Scrub with the timeline or click the plot.
3. In **Experiment**, select a preview motion. Choose the test distributions separately under **Validation and weights**. Apply each JSON editor before changing another setting. Quick is useful for checking a configuration. Extensive uses the historical study budget with the current solver. Select adaptive, previous or random under **Search method** (JSON key algorithm). Run each from the same original setup to compare. Worker count applies to screening. Screening progress reports measured evaluations per second.
4. Choose **Evolve lid**. Pause at a generation boundary to save a checkpoint. Load its JSON and choose **Resume checkpoint**. Stop terminates the coordinator. Separate tabs can run independent projects. The classic, advanced and transport workers can also run independently. Within a workspace, use Parallel runs to set the number of active jobs.
5. Read the training, intermediate and holdout scores. The initial and final holdout rows use the same motions. Inspect individual trials, then choose an intermediate Pareto row to apply it. Export results before changing the design. **Local sensitivity** perturbs the current dimensions, including locks, on a separate small paired bank. Clean geometry is necessary even when the nominal score looks good.
6. Save setup alongside STEP, STL, OBJ or OpenSCAD. Only setup JSON retains design variables, motion, bounds and objectives. STEP is a faceted solid with planar faces and explicit millimetres. STL has no embedded unit convention. SCAD exports a polyhedron.

## JSON contract

The [executable schema](../dist/lib/lid-schema.js) defines numeric limits and defaults. The minimum file is `{"format":"fluid-lab-2"}`. Values outside the validated domain fail import. Unknown keys are retained and reported as inactive. A file's name is metadata. Supply ordinary JSON numbers, arrays and Booleans. Never rely on numeric strings.

| Field | Meaning |
| --- | --- |
| seed, workers, budget | Unsigned 32-bit seed, 1–6 evaluation workers, quick / standard / extensive / research / custom. A custom array supplies population (≥6), generations (≥1), training motions (≥2), holdout motions (≥4). |
| cup | Bore diameter, height and freeboard in mm. Frequency Hz, acceleration m/s², damping ratio, tilt angle in degrees, duration seconds, discharge coefficients cd and inletCd. Target and tolerance in mL/s. Classic v1 still uses percent tolerance. |
| lid | Rounded slot width and depth, rear vent diameter, side-fed gap and overhang, guard inlet width, Boolean guardEnabled, slot offset from bore edge, ventRadialFraction of radius, deckThickness, lipHeight and lipWidth, slotElevation and ventElevation, deckDome, drainSlope (degrees), drainWidth. Positive elevations raise the outlet. Negative elevations recess it. guard and lid.guardEnabled must agree when both supplied. |
| Optional lid fields | shape (rounded, circle, ellipse, rectangle), 0–3 baffles, 1–3 vents via ventCount, 1–2 slots via slotCount, deckTilt and channelAngle in degrees, lipInset, skirt. A circle uses depth as diameter. An absent guard removes its parts and losses. Setting lipHeight to 0 removes its capacity. A positive drainWidth cuts a central hole and shallow groove. The central slope can still form a basin without a hole. |
| searchSpace, locks | Numeric triples [minimum, maximum, step]. Step 0 allows continuous dimensions. Counts are integers. Categorical and Boolean values use explicit arrays. Endpoints and initial values must be on the grid. The 17 core ranges default to the supplied example. Optional dimensions evolve only when listed. For example add `"shape":["rounded","ellipse"], "baffles":[0,3,1]`. Locks are an array of lid keys. |
| constraints | Up to 24 arithmetic expressions. Each must be ≤0. Use numeric lid and cup keys, material (cm³), mass (g), normalGauge (mm), min, max and elementary functions. Example `["width + 2*over - 26","mass - 25"]`. Constraints always apply, including those referencing inactive dimensions. Multiply by guardEnabled for a conditional limit. |
| manufacturing, solidDensity | concept, fdm, resin, injection or thermoform. Estimated mass uses g/cm³ and full solid fill. Defaults to 1.24. |
| fluid | Density kg/m³, dynamicViscosity Pa·s, gravity m/s², surfaceTension N/m, contactAngle degrees, temperatureC °C. Temperature adjusts air density only. Enter temperature-specific liquid properties explicitly. |
| motion, record | Preset identifier from lidDrives or recorded. azimuth in degrees rotates the excitation. suctionPa is optional during the mouth window. blockage removes a fraction [0,1] of vent area. |
| validation | Stratified arrays for carry motions, frequency, acceleration, freeboard, azimuthDegrees and seeds. Sip trials are separate, with angle sweeps from sipAngles. Min and max sip flow constrain the nominal angle. Half-blocked flow must reach 75% of the minimum. Mean final deck volume is capped by maxRetainedSurfaceMl. minWallThickness sets the sampled gauge floor. |
| objective | Nonnegative weights on meanSpill, worstSpill, sipFlowSquaredError, retainedSurfaceMl, ventSpill and material. Volume terms are in units of 1 mL. Flow error is divided by tolerance before squaring. Material uses 10 cm³. The explicit vent weight adds a penalty for liquid crossing the vent even when it returns. Set it to 0 to avoid this extra charge. geometryFeasibilityFirst prioritizes violation magnitude within the infeasible tier. Invalid geometry always fails. |
| sectionSolids, sensor | Optional fixed section edges saved relative to rim centre in mm. Sensor rectangle [left,bottom,right,top] counts particles in the diagnostic only. |

Recorded CSV may have one header. JSON accepts arrays of rows. Use a consistent prefix of 2, 4, 7, 10 or 13 columns. Time starts at zero and increases strictly to at most 30 s, up to 20,000 rows. Columns are time, ax, ay, az, roll, pitch, yaw, wx, wy, wz, alphaX, alphaY, alphaZ. Use seconds, m/s² excluding gravity, degrees, rad/s and rad/s². Missing channels are zero. Angular rates and accelerations are independent inputs. Interpolation is linear. A recorded trace is deterministic. Provide additional traces for independent real-world validation.

## Numerical assumptions

- Three pairs of horizontal cylindrical modes use implicit midpoint integration with the first three derivative roots of J₁ and the starting fill. Frequency follows ω² = gk tanh(kh). Gravity and excitation are resolved into cup axes. Rotation adds Euler and centrifugal terms at an approximate pivot. The model clips vertical gravity at 0.15 g and does not solve inversion, free fall or wave breaking.
- For each timestep the solver clips columns against the deck and base and solves for the pressure datum. Signed pressure, an approximate wetted fraction, air exchange through dry port area, liquid inertia, viscous and local losses govern transfer. Guard baffles add contractions. Air pressure is quasi-steady. All-inlets-wet events can stop bulk flow. Glugging, bubble entry, guard priming and trapped gas are unresolved. The mouth consumes slot output only between 8% and 78% of a drink. The reported sip rate averages the 25–68% interval. Off-angle delivery and mouth fit are approximate.
- The top film uses annular control volumes, inertial edge velocities, viscous drag, a perimeter weir and donor limits. Liquid can travel back through openings. The ledger is initial = cup + channel + surface + escaped + consumed. Returned and gross vent volume are cumulative transfers, never additional holdings. Error is in mL. The trace checks each step and search summaries check endpoints. Aim for error below 10⁻⁸ mL on the regression cases.
- Fast, intermediate and fine use 96/144/240 Hz, 48/64/128 pressure samples and 37/169/289 film cells. The upper two grids take at least two film steps per motion frame. Each grid further limits its step using the previous maximum edge velocity, gravity wave speed and smallest cell spacing. The pressure and inertia equations use SI conversions at their boundaries. Geometry is kept in mm and volumes in mL. The centre is a disk. The solver distributes each opening across the cells it overlaps using a 10 × 10 footprint sample. Each cell stores a piecewise linear volume versus elevation curve from equal-area samples. Reverse flow draws only from volume above the opening sill. Thin rivulets, contact-line pinning and small recesses are not resolved reliably. Increasing resolution may reverse a ranking.
- **Particle study** uses independent 2D double-density relaxation with spatial hashing, bounded travel and triangle-section collision segments. It counts particles without converting them to volume. It cannot model out-of-plane passages, the mouth boundary, gas flow or full 3D splash. Use fixtures above the initial water. Imported segments exclude their interior only through collision, so initialization inside a solid is invalid. This qualitative diagnostic does not certify CFD accuracy or enter ranking.
- Solid generation uses Manifold 3.4.0 (vendored Apache 2.0 license). The basic solid kit exposes boxes, cylinders, cones, spheres, extrusion, revolution, rings, height shells and Boolean operations. Preview uses 144 angular divisions and radial spacing ≤1.2 mm. Export uses 384 and ≤0.55 mm, with 64-sided rounded tools and simplification tolerances 0.09/0.028 mm. Those are sampling parameters, not guaranteed maximum error. Compare measured sections with CAD before fabrication. The solver samples the same height function and evaluates analytic ports. Guard losses are lumped.
- Process presets check minimum gauge and feature size, sampled slopes, clearances and selected undercut, draw or bridging risks. They omit stress, thermal deflection, detailed tool removal, rim fit, hygiene and seal validation. The flange and optional skirt are test features. STEP and STL import transfers measured dimensions or fixed plane sections. Full parametric reconstruction, general editable assemblies, arbitrary-volume CFD, WebGPU and automatic tooling design remain outside this implementation.

See [reference trials, numerical errors and prototype protocol](lid-study.md). Further reading includes [Dodge's slosh reference](https://www2.swri.org/www2/fluid-slosh/dodge-sp-106-update.pdf) and [USBR orifice relationships](https://www.usbr.gov/tsc/techreferences/mands/wmm/chap02_08.html).

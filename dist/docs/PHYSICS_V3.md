# Physics, recovery and concurrency

The objective is a **good finish** at the outlet: upright at any azimuth, end A first within ±5°, or end B first within ±5°. End A and end B can be renamed; on the bundled object they correspond to head and base. Classification uses final pose, regardless of starting pose. The combined percentage divides good finishes by all attempts, including failures. The current model is v4. Version 2/3 checkpoint scores are not interchangeable with it; see RESTING_POSES.md for the latest pose correction. The program refuses to resume their saved fitness scores.

## What is known from the physical prototype

The supplied curved pieces were printed without changing their shapes, then translated inward until the straight gap measured 96 mm. For the saved 128 mm reference, that moves each complete piece inward by 16 mm and reduces the entrance from 240 to 208 mm. Length, thickness and local wall slopes are preserved. The user reports that all objects tested passed with high accuracy. The number of trials, measured final angles, rail height, floor material, feed method and starting-pose frequencies are not yet available. Left/right side families have been confirmed by the user. The observation is retained as qualitative evidence; it has not been converted into an invented success percentage.

## Browser model

- Exact reference family: the original sampled curve can be seeded, evolved, replayed and exported. It is no longer flattened by monotone repair. Shallow offsets and return bends are permitted; pinches and extreme wall slopes are rejected. The two generic profile families remain available.
- Corrected trial scale: longitudinal and transverse dimensions, COM offsets, contact-patch length and yaw inertia scale consistently. Previously, trial-to-trial size variation changed width only.
- Contact integration: adjustable 4–32 impulse iterations, 240/480/960 Hz presets, a configurable penetration rejection threshold (2 mm default, maximum 3 mm), and 0.25 mm outlet clearance tolerance. Rejection is a numerical failure, not a physical jam.
- Recovery: a detected stall can trigger a bounded retreat, lateral jog and return. Defaults: two attempts, 30 mm retreat, 18 mm jog, 100 mm/s command speed, 1000 mm/s² acceleration. Coordinates stay continuous. There is no automatic straightening, forced orientation or reset of the initial pose. Commands and object-relative velocities account for acceleration of the robot coordinate frame. The floor provides friction; walls provide contact impulses.
- Replay records recovery phases and attempts. Reports distinguish first-try passages, recovered passages, aligned side cases and total retry cost. A failed or misaligned side trial remains in the alignment denominator. Upright trials affect passage and useful delivery but are excluded from the side-heading percentage.
- Arrival is measured at the actual outlet when the COM reaches its plane and the contact outline is inside the opening. This is a presentation test; it does not simulate a claw completing a pickup.

The browser model remains planar: roll and pitch are fixed. It cannot establish rocking, rail climbing, deformation or a real success probability. More iterations improve numerical resolution, not physical calibration. A finite collection of passing cases cannot prove a global optimum.

## Selection order

First apply geometry constraints and the minimum recovered-passage threshold (65% by default, editable). Among survivors, minimize:

1. Failed good finishes: all trials minus accepted upright or either-end arrivals.
2. Failed passages after allowed recovery.
3. RMS heading error among delivered side trials.
4. Total recovery attempts.
5. Mean passage time, then overall length.

Thus an accurately delivered object can outweigh an easily delivered but badly angled object. Recovery is permitted and counted, not treated as free. The passage threshold can be raised if eventual throughput remains unacceptable. The ±5° target stays fixed during each experiment.

## Concurrent runs

The browser coordinator dispatches independent candidates and paired test batches to 1–8 evaluator workers. Object geometry and trial settings are sent once to each worker. Identical candidate genes share a cache result. Breeding happens only after the generation completes, using a single seeded random stream and stable ordering. Parallel scheduling therefore does not alter genomes or scores. Cancellation terminates the pool; completed candidates can resume. If nested workers are unavailable, the program falls back to one worker and displays a notice. The downloadable HTML embeds both worker programs and requires no network access.

For independent searches at the command line:

```sh
node scripts/benchmark-v4.js --seeds=20261221,20261222,20261223 --workers=2 --concurrent=3 --generations=60 --population=48 --cases=300
```

`workers` is per search; `concurrent` limits simultaneous searches. Keep the product near the machine's available CPU capacity. More threads are not guaranteed to be faster. Checkpoints are written atomically after each generation. Reusing a seed with changed settings is refused unless `--resume=false` is explicitly supplied. The first listed seed becomes the bundled example, before unseen results are inspected.

Quick explore uses 72 training cases for responsiveness. Thorough search uses 300; a short training bank can overfit. All three benchmark seeds share the same unseen banks, so their test cases must not be added together as independent evidence.

## Native 3D audit

The package includes a separate Godot 4/Jolt audit for the bundled mesh. It allows full rigid-body rotation, gravity, settling and contact with the floor and moving guides. It uses eight compound convex source-mesh hulls, continuous collision detection and closed mitered rail surfaces without internal segment caps. Primitive and arbitrary imported objects are rejected instead of silently substituting the bundled object.

Units are 100 mm per Godot unit, with correspondingly scaled gravity. The default Jolt penetration slop would equal 2 mm in these units. The audit explicitly uses 0.1 mm slop, 0.2 mm speculative-contact distance, eight position iterations and twenty velocity iterations. Floor penetration beyond 1 mm rejects a trial. COM is assumed 28–48 mm along the side object's base-to-top axis, or 36 mm above the base for upright starts. Uniform mass distribution and compound hulls are approximations. The audit does not yet measure rail penetration or deformable contact.

```sh
python3 scripts/audit-3d.py --cases 120 --jobs 4 --hz 240 --out results/reference-3d-240.json
python3 scripts/audit-3d.py --cases 120 --jobs 4 --hz 480 --out results/reference-3d-480.json
python3 scripts/audit-3d.py --design exported-design.json --cases 120 --jobs 4
```

Use `--rail-bottom` and `--rail-top` to match measured mounting heights. Set `--retries=0` for a comparison without recovery. Initial conditions are sampled reproducibly, then the object settles for one second before guide motion. Full 3D contact is not deterministic to the same standard as the JavaScript solver; changing process layout or engine build can alter contact trajectories. Keep engine version, job count and seed in comparison records.

In 3D, upright means the positive base-to-top axis is within 15° of vertical, at any heading; upside-down is excluded. Otherwise, either end must meet the yaw target and be within 45° of horizontal. These tilt limits are explicit modelling assumptions, not measurements. The browser cannot change its fixed standing/lying state, whereas the 3D audit classifies the final state even if it changes during travel.

The audit reports its own model, settings, inputs and every trial. It is not used to inflate the browser score. Agreement with the user's physical experiment remains unverified, particularly for the strict ±5° endpoint criterion.

## Verification and calibration

The test suite covers both acceptable axial directions, arbitrary upright heading, inverted rejection, final-pose changes, all-attempt denominators, exact wall translation, uniform scaling, impossible openings remaining blocked through retries, motion continuity, rank priorities, duplicate caching, serial/parallel equality, cancellation, checkpoint continuation and paired validation. The UI exposes a no-recovery test and 480 Hz verification on the same case seed. Export JSON/CSV to compare outcomes instead of comparing only aggregate percentages.

For a physical comparison, record the initial pose, approach offset/speed, final heading, first-try result, corrective action, final result and elapsed time. Measure wall mounting height and floor/rail friction separately. Fit assumptions using one set of measurements, then test against new physical trials. A model adjusted merely to reproduce a desired high percentage would not validate the mechanism.

References: https://docs.godotengine.org/en/4.7/classes/class_projectsettings.html and https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Using_web_workers .

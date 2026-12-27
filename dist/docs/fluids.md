# Classic cup and lid experiments

**Advanced lab** opens the [v2 workbench](fluid-lab-2.md). Select **Classic lab** for the v1 controls documented below.

[Open Fluids](https://xander444.github.io/EvolutionLab/#fluids) or open the standalone Evolution_Lab.html and select **Fluids**. The simulation runs locally. The Design workspace and its autosave stay separate.

## First comparison

1. Start with Coffee, Walking and a 10 mm air gap. The replay opens at peak combined outflow. Play or drag the time slider. The graph separates slot flow from rear vent flow. The drawing follows the cup, so a tilt changes the displayed surface.
2. Compare the unguarded row with the current lid. They share the same slot, vent and motion. Pin the current lid to compare another geometry under the same conditions. Pinning stores geometry only.
3. Set the target drinking rate and allowed deviation. Lock any dimensions that must stay fixed. Select **Evolve lid**. A background worker scores the candidates. The starting lid and training champion then face the same fresh tests. Inspect both mean and worst spill before applying. Applying pins the prior geometry. Changes to inputs clear old search results.
4. Try **Pour / sip**. Total poured is intentional delivery, including any vent loss. The bench rate uses a constant 25 mm liquid head, so it can differ from the moving pour. Use **Check at 480 Hz** to see whether halving the step changes the total appreciably. A small difference checks time resolution only.
5. Save setup JSON to rerun an experiment, including motion samples, locks and seed. Results JSON also contains training score history and paired trial details. Trace CSV contains the current 240 Hz simulation. A SCAD file opens in OpenSCAD and generates a flat test plate with a 4 mm radial flange. It does not model a rim seal or snap fit. Clamp to a fixture and use cold water for bench tests only.

## Motion input and calibration

Walking combines a sinusoid, its second harmonic and a slower perturbation. Steady shaking isolates a frequency. Sudden stop applies a 240 ms half-sine pulse. The slow pour ramps to the requested angle, holds and returns. At rest is a zero-flow check. Recorded motion accepts comma-separated time in seconds and signed **horizontal** acceleration along the diameter in m/s², with an optional header. Positive acceleration raises the vent side. Remove gravity and sensor bias before importing. The axis should stay level. Example

```csv
time_s,accel_m_s2
0,0
0.06,2.5
0.12,4
0.24,0
2,0
```

Use 2–20,000 finite samples from zero to at most 30 seconds, strictly increasing in time, within ±15 m/s². Values interpolate linearly. High-frequency content above the simulation bandwidth can alias. Imported data stays in the browser unless you export it.

The bore is the inner diameter of a cylindrical vessel. The slot centre sits 11 mm inside the wall. The vent is opposite at 60% of the radius. Each guard entrance is 9 mm wide by the inlet gap. Overhang is the length beyond each slot end. Coffee reproduces the earlier 9 × 4 mm slot, 2 mm vent, 4 mm gap and 7.5 mm overhang. High flow changes the geometry and target. Unguarded keeps the coffee opening but omits the underside channel.

Measure free decay after a small impulse to estimate damping. Compare unguarded flow with a fixed liquid head to fit the slot coefficient first, then repeat with the guard to estimate the inlet coefficient. Validate on different fills and motions. Weigh lost liquid and check the vent separately. A difference smaller than measurement uncertainty is inconclusive.

## Model and boundaries

The solver represents the first three antisymmetric free-surface modes of a circular cylinder. For radius R, starting depth h and gravity g, the angular frequency squared is g k tanh(k h), with kR equal to the first three positive roots of the derivative of J1. The modal amplitudes obey damped forced oscillator equations. A lateral acceleration a drives an equilibrium wall amplitude of −(a/g) R 2/((kR)² − 1) per mode. A semi-implicit step updates velocities and displacements at 240 Hz. Pour uses a quasi-static inclined plane. Integration across 24 circular chords adjusts the pressure datum so the clipped profile preserves remaining volume. The solver removes both slot and vent discharge from the next time step.

Positive head at an outlet drives a lumped flow network with a backward Euler inertia term and quadratic losses. With Q in mL/s, areas in mm² and H in mm, the balance is 0.01962 H = 2 I dQ/dt + K Q². The liquid path sums 1/(Cd A)² over slot and equivalent parallel entrances. Air returning through the other aperture adds its loss with a 0.0012 density ratio. The inertia I sums 0.001 L/A over the liquid path using a 1.6 mm deck and approximate guard travel of overhang plus one quarter of slot width. Dry ports stop flow. Default coefficients and damping are estimates.

This is a reduced model for comparing cylindrical vessels. It omits breaking waves, capillary films, spray, guard priming, compressible air pockets, viscosity changes, rim leaks and two-way coupling of lid impacts into wave modes. Large excursions and exposed bottoms trigger a caution. Treat all output as screening estimates. A guard's 60° line-of-sight rule is a geometric constraint, not a measured splash reduction.

## Search and validation

| Budget | Population × generations | Training motions | Unseen motions |
| --- | ---: | ---: | ---: |
| Pilot | 10 × 6 | 4 | 12 |
| Standard | 18 × 16 | 10 | 30 |
| Extensive | 32 × 36 | 24 | 80 |

The five adjustable dimensions use 0.5 mm increments except for the vent at 0.1 mm. An unguarded search keeps the guard off. Each run shares excitation histories among designs. The training set includes the chosen motion and variations in frequency, drive, damping, air gap and discharge coefficients, interspersed with stops, walking and steady shaking. Recorded motion retains its original acceleration samples in its share of the test mix. Rest and pour use walking during optimization. A separate seeded stream draws unseen variations. Repeated searches with the same seed reuse the same tests, so change seeds for final checks.

Constraints require a guard overhang of at least √3 times the gap plus 0.5 mm, bore clearance, flow within the selected tolerance, and at least 75% of target at half vent area and with one blocked inlet separately. Feasibility ranks first. The objective is 0.75 × mean spill + 0.25 × worst spill + 0.25 × squared deviation from target drinking flow. Weights are design choices. An improvement means a feasible candidate scored lower on unseen tests or replaced an infeasible start. The app leaves the decision to apply it to you.

With default settings, Standard and seed 42, the 30 unseen tests gave mean spill of 9.41 mL for Coffee and 9.01 mL for the candidate. Estimated bench flow fell from 12.00 to 11.83 mL/s. The candidate used an 8.5 × 4.5 mm slot, 1.7 mm vent, 4 mm gap and 10 mm overhang. These numbers depend on uncalibrated assumptions. To check the solver and the offline worker run `node --test tests/fluid.test.js`.

### References

- [Mayer and Krechetnikov on walking with coffee](https://pubmed.ncbi.nlm.nih.gov/22680548/)
- [NASA report on cylindrical tank slosh](https://ntrs.nasa.gov/citations/19650026841)
- [US Bureau of Reclamation on orifice discharge and calibration](https://www.usbr.gov/tsc/techreferences/mands/wmm/chap02_08.html)

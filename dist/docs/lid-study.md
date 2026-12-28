# Which lid should we prototype?

> Historical study using the first advanced solver (commit d07c6ab). The [revised solver and 60-case comparison](fluid-lab-2.md#solver-revision-2) change the grid and transfer model. Recheck rankings before choosing a prototype.

**Start with a 4 mm lip as a control. Test the unguarded finalist next.** The model predicts a large reduction in spill just from adding the lip. It has much less evidence for ranking the two evolved designs. Both rely on a recessed opening that a user's mouth may have trouble reaching. No one has tested these fixtures with liquid yet.

| Fixture | Editable setup | Solid | Print mesh |
| --- | --- | --- | --- |
| Unguarded, previous search | [simple-lid.json](https://github.com/Xander444/EvolutionLab/blob/main/examples/simple-lid.json) | [simple.step](https://github.com/Xander444/EvolutionLab/blob/main/benchmarks/lids/simple.step) | [simple.stl](https://github.com/Xander444/EvolutionLab/blob/main/benchmarks/lids/simple.stl) |
| Guarded, updated search | [evolved-lid.json](https://github.com/Xander444/EvolutionLab/blob/main/examples/evolved-lid.json) | [evolved.step](https://github.com/Xander444/EvolutionLab/blob/main/benchmarks/lids/evolved.step) | [evolved.stl](https://github.com/Xander444/EvolutionLab/blob/main/benchmarks/lids/evolved.stl) |

The simpler fixture has an 11 × 3.5 mm rounded slot recessed 5 mm, a 6 mm lip, 1.5 mm vent and a 2.2 mm deck. The updated search chose a 10 × 4 mm slot recessed 5 mm, a 7 mm lip, 1 mm vent, a 2 mm drain and a 4.5 mm side-entry gap. Its deck is 1.6 mm thick. The raised rim may interfere with lip contact. Neither design includes a qualified attachment or seal.

## Equal-budget comparison

One run per method, seed 42. Each screened 1,152 unique proposals with the same mixed-variable representation, constraints, simulation and cache policy. A proposal rejected by the geometry check still counts. The previous method uses the existing Evolution engine on the new variables. The update adds reference seeds and geometry repairs. Random uses independent immigrants after a common reference-seeded starting generation. Neither optimizer gets a larger evaluation budget. Every method screened 12 carry trials plus a nominal and half-blocked sip per candidate, then selected among eight leading and two randomly sampled designs using 20 intermediate carry trials and a drinking sweep. The selected design was frozen before 80 fine-grid carry cases. Independent seeds and phases do not prevent identical stationary conditions or repeated deterministic braking motions.

| Search | Screen score | Intermediate | Holdout ↓ | Elapsed s |
| --- | ---: | ---: | ---: | ---: |
| Previous | 0.0064 | 0.206 | **0.296** | 65.6 |
| Updated | 0.0030 | 0.072 | 0.351 | 68.1 |
| Random | 0.0523 | 0.260 | 0.742 | 54.0 |

Measured wall time in Node 24 on a shared executor with other jobs running. Runtime includes selection and holdout. Scores at different stages use different motion banks and grid sizes. The updated method won training and lost on holdout. One seed cannot establish optimizer superiority. The intermediate check changed the updated and random selections. Treat that as a warning about low-resolution rankings.

## Same 80 carry trials and drinking protocol

Volumes in mL. Flow in mL/s. Deck is mean retained volume at the end. Blocked is nominal drinking with half the air vent area available. The previous 9 × 4 benchmark transfers the old guarded design's main dimensions into the common test flange and uniform gauge. It is an approximation of the old fixture.

| Design | Mean spill | Worst | Sip | Blocked | Deck | Material cm³ | Screening |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Flat | 0.325 | 3.194 | 12.173 | 10.640 | 0.085 | 12.012 | Within limits |
| Spout | 0.257 | 3.221 | 10.512 | 9.306 | 0.126 | 12.012 | Within limits |
| Guard | 0.288 | 3.477 | 9.966 | 9.079 | 0.076 | 12.507 | Drinking rate |
| Lip | 0.018 | 0.330 | 12.173 | 10.640 | 0.233 | 14.374 | Within limits |
| Recess | 0.302 | 3.538 | 12.690 | 11.089 | 0.066 | 12.012 | Within limits |
| Raised | 0.211 | 2.941 | 11.443 | 10.006 | 0.118 | 12.012 | Within limits |
| Dome | 2.774 | 35.395 | 11.509 | 10.053 | 0.128 | 12.012 | Within limits |
| Concave drain | 0.187 | 2.977 | 12.859 | 11.819 | 0.288 | 12.007 | Within limits |
| Labyrinth | 0.267 | 3.181 | 9.302 | 8.574 | 0.074 | 13.011 | Drinking rate |
| Baffles | 0.273 | 3.250 | 9.463 | 8.698 | 0.075 | 13.011 | Drinking rate |
| Lip and guard | 0.009 | 0.205 | 10.763 | 9.668 | 0.220 | 15.150 | Within limits |
| Previous 9 × 4 | 0.307 | 3.791 | 10.763 | 9.668 | 0.079 | 12.787 | Within limits |
| Updated search | 0.004 | 0.183 | 11.979 | 11.897 | 0.271 | 17.882 | Within limits |
| Previous search | 0.003 | 0.098 | 12.030 | 8.736 | 0.129 | 24.273 | Within limits |
| Random | 0.034 | 0.978 | 11.350 | 11.344 | 0.296 | 24.391 | Within limits |

[All metrics and runtimes](https://github.com/Xander444/EvolutionLab/blob/main/benchmarks/lids/comparisons.csv) · [Stress cases](https://github.com/Xander444/EvolutionLab/blob/main/benchmarks/lids/stress.csv) · [Raw JSON, generation histories and checks](https://github.com/Xander444/EvolutionLab/blob/main/benchmarks/lids/trials.zip). The CSV includes median, 95th percentile, flow standard deviation, vent outflow, return volume, estimated material, score and screening result. Drain time is an approximate tail from the last source above 0.001 mL/s to the last sample above 0.05 mL. Cases still wet at cutoff are counted separately. Dry runs contribute zero, so a small mean does not establish quick drainage. The three unconventional guards marked “Drinking rate” fell below 10 mL/s. All rows use the conceptual manufacturing preset.

## What made the difference?

On 32 new intermediate carry trials, removing the simpler lid's lip increased mean spill from 0.0027 to 0.2084 mL. Removing its dome slightly reduced spill to 0.0016 mL. The dome's benefit is unresolved. Removing the guarded design's drain reduced nominal sip flow from 12.04 to 7.86 mL/s because the drain also admits air. Removing its guard pushed flow up to 14.55. Compare the ablation files in the archive. Fields absent from a candidate have no effect when removed again.

The unguarded design has fewer features but uses about 36% more solid volume. Its half-blocked flow of 8.74 clears the configured robustness floor of 7.5 and misses the full 10–14 target. The guarded design maintained 11.90. Undercuts and inaccessible channels make that design harder to manufacture, remove supports from and clean. Both designs need draft and tooling review. In particular, passing a conceptual thickness check says little about thermoform thinning.

## Uncertainty and ranking reversal

The 128 paired intermediate trials used independent seed 993721, 32 each for walking, turning, shaking and stairs. Geometry deviations were uniform ±0.15 mm on eight dimensions. Fixed-design nominal 48° tests with only these deviations stayed in band 128/128 for each finalist. That measures flow alone. The variable-angle test also changed Cd, contact angle, air temperature, viscosity and vent blockage. Flow stayed in band in 73/128 unguarded and 74/128 guarded trials. Ranges include 35–60° tilt, 0–50% vent blockage and 5–35 mm carry freeboard. Angles and air restriction need independent physical testing.

| Mean external mL | Unguarded | Guarded | 4 mm lip control |
| --- | ---: | ---: | ---: |
| Walking | 0.0014 | 0.0017 | 0.0105 |
| Turning | 0.3058 | 0.5794 | 0.3534 |
| Shaking | 0.0018 | <0.0001 | 0.0109 |
| Stairs | 0.0021 | 0.0018 | 0.0214 |
| Overall | **0.0777** | 0.1457 | 0.0990 |

Turning dominated the losses. The control shared the environmental draws with nominal dimensions. Only the finalists received geometry noise. The model flagged **109/128** stress cases and **38/80** holdout cases as large displacement. Fine differences are unresolved. No real cup was measured. The 2D particle slice was excluded from scoring.

## Numerical audit

| Check | Measured value |
| --- | --- |
| Static cup | 0 mL escaped |
| 100 mm water head and ideal 20 mm² opening | 0 Pa and 0 mL/s arithmetic error against the formulas |
| 90 mm bore, 90 mm fill first natural frequency | 3.186559 Hz |
| Circular basin, radius 46 mm, height 3 mm | 19.94283 mL capacity, zero arithmetic difference from πr²h |
| Overfill by 1 mm, after 8 s | 0.05020 mL above static capacity |
| ±45° walk symmetry | 0 mL difference |
| Nominal sip, 144 to 288 Hz | −0.00166 mL/s change |
| Finalist ledger residuals on holdout | under 4 × 10⁻¹² mL at sampled endpoints |
| Sphere, Rosenbrock, Rastrigin, 2 variables | objective gaps 6.86 × 10⁻⁹, 1.56 × 10⁻⁵, 6.02 × 10⁻⁶ |

The numerical checks validate implementation identities and simple limiting cases. The 2D objectives used the common engine at population 40 for 80 generations, seed 42 on [−5,5]². The higher grids roughly agree on nominal sip (10.72, 10.81, 10.76 mL/s for the example). Walking spill estimates are 0, 0.113 and 0.101 mL, while end retention is 0.177, 0.511 and 0.857 mL. **Surface retention has not converged.** The thin-film grid and pressure sampling can change a design's apparent feasibility.

CadQuery reimported each STEP as one valid solid. VTK found zero open or non-manifold edges. The reimported STEP and STL volumes agreed within 0.01 mm³ for each (24,264.30 and 17,914.76 mm³). These checks establish file consistency, not fit or strength.

## Proposed cold-water protocol

1. Measure the real bore, rim and freeboard. Use the same clamped flange and gasket on the flat, 4 mm lip, unguarded and guarded fixtures. Inspect actual wall gauge, holes and clearances. Check for seam leaks at rest.
2. Weigh each fixture dry. Use room-temperature dyed water, a catch tray and a separate collection vessel for deliberate pouring. Set 5, 10, 20 and 35 mm freeboard. Randomize lid order. Repeat each comparison at least five times.
3. Record acceleration while walking, turning and stopping. Reproduce identical motions on the fixture with the opening toward, across and away from the motion. Weigh collected spill, then wet lid and remaining cup separately. Repeat after a 10 s drain interval. Record scale resolution and repeatability.
4. On a tilt jig, time onset and weigh delivery over the middle of each hold at 25°, 40°, 48°, 55° and 65°. Repeat with half the vent blocked and record residual drips on return. Check whether the high rim obstructs the intended flow path using a surrogate mouth fixture.
5. Calibrate Cd and damping on separate trials. Reserve new turns and fill levels for validation. If predicted differences fall inside measurement scatter, retain the simpler control. Keep prototypes out of beverage service pending independent material, heat, retention and seal testing.

## Reproduction

Run in the repository root with Node 24. Archives contain raw observations from the measured run. Repeated wall times will vary.

```sh
for method in adaptive previous random; do node scripts/lid-study.js "$method"; done
for group in 0 1 2; do node scripts/lid-study.js references "$group"; done
for method in adaptive previous; do
  node scripts/lid-cad.js "$method"
  node scripts/lid-uncertainty.js mc "$method"
  node scripts/lid-uncertainty.js ablate "$method"
done
node scripts/lid-uncertainty.js checks
python3 scripts/lid-report.py
# Optional independent verification requires CadQuery and VTK
python3 scripts/lid-verify.py simple
python3 scripts/lid-verify.py evolved
```

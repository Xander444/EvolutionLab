"""Archive raw trials plus two spreadsheet-ready extracts after running lid-study."""
import csv
import json
from pathlib import Path
import zipfile

source = Path("results/lids")
out = Path("benchmarks/lids")
out.mkdir(parents=True, exist_ok=True)
def load(name):
    return json.loads((source / (name + ".json")).read_text())

with zipfile.ZipFile(out / "trials.zip", "w", zipfile.ZIP_DEFLATED) as archive:
    for f in sorted(source.glob("*.json")):
        archive.write(f, f.name)

with (out / "comparisons.csv").open("w") as f:
    w = csv.writer(f)
    w.writerow("name,mean_ml,median_ml,worst_ml,p95_ml,sip_ml_s,sd_ml_s,half_vent_ml_s,vent_ml,retained_ml,returned_ml,drain_s,censored_n,material_cm3,concept_pass,reason,elapsed_s,score".split(","))
    for name in [f"ref{i}" for i in range(12)] + ["adaptive", "previous", "random"]:
        data = load(name)
        row = data.get("candidate", data)
        m = row["metrics"]
        w.writerow([data.get("name", name)] + [m[k] for k in "mean median worst p95 flow variation blocked vent retained returned drain censored material".split()] +
                   [row["viable"], row["reason"], data["seconds"], m["score"]])
with (out / "stress.csv").open("w") as f:
    w = csv.writer(f)
    w.writerow("motion,seed,freeboard_mm,frequency_hz,accel_m_s2,azimuth_deg,tilt_deg,blockage,simple_ml,guarded_ml,control_ml,simple_flow_ml_s,guarded_flow_ml_s,large_wave".split(","))
    for a,b in zip(load("simple-uncertainty"),load("uncertainty"),strict=True):
        keys = "motion seed freeboard frequency acceleration azimuth angle blockage".split()
        assert all(a[k] == b[k] for k in keys)
        w.writerow([a[k] for k in keys]+[a["spill"], b["spill"], a["lipSpill"], a["flow"], b["flow"], a["extreme"]])

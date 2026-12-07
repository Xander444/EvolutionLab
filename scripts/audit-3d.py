"""Independent native audit. Requires Godot 4 with Jolt, no Python dependencies.
Example: python3 scripts/audit-3d.py --cases 120 --jobs 4 --hz 240
"""
import argparse, concurrent.futures, json, pathlib, shutil, subprocess, tempfile, os
ROOT=pathlib.Path(__file__).resolve().parents[1]
p=argparse.ArgumentParser();p.add_argument('--cases',type=int,default=120);p.add_argument('--jobs',type=int,default=4);p.add_argument('--hz',type=int,choices=[120,240,480],default=240);p.add_argument('--seed',type=int,default=591837);p.add_argument('--design',help='Exported design JSON; omitted means 96 mm printed reference');p.add_argument('--retries',type=int,default=2);p.add_argument('--rail-bottom',type=float);p.add_argument('--rail-top',type=float);p.add_argument('--pose-mode',choices=['resting','all','confirmed']);p.add_argument('--settle-only',action='store_true');p.add_argument('--out',default='results/3d-audit.json');a=p.parse_args()
if not 1<=a.jobs<=8 or not 3<=a.cases<=3000 or not 0<=a.retries<=4:raise SystemExit('Use 1–8 jobs, 3–3000 cases, and 0–4 retries.')
if not shutil.which('godot'):raise SystemExit('Install Godot 4 with Jolt and add godot to PATH.')
code="""import fs from 'node:fs';import {createObject} from './dist/lib/objects.js';import {defaultTransport,designPoints,makeCases,createTransportTask} from './dist/lib/transport.js';const d=createObject(JSON.parse(fs.readFileSync('dist/data/object.json')));const spec=process.env.AUDIT_DESIGN?JSON.parse(fs.readFileSync(process.env.AUDIT_DESIGN)):null;if(spec?.objectSpec&&spec.objectSpec.kind!=='irregular')throw Error('Native audit currently supports only the bundled mesh, not primitive/custom outlines.');if(spec?.objectSpec?.scale&&spec.objectSpec.scale!==100)throw Error('Native audit requires 100% source-mesh scale.');const g=spec?.genes||d.baseline,c={...defaultTransport,...spec?.transportConfig,poseMode:process.env.AUDIT_POSE_MODE===''?(spec?.transportConfig?.poseMode??0):+process.env.AUDIT_POSE_MODE,recoveryMax:+process.env.AUDIT_RETRIES};createTransportTask(d,c);console.log(JSON.stringify({config:c,contour:spec?designPoints(g,spec.originalContour):d.originalContour,outlet:g.taper+g.sleeve,gap:g.throat,low:spec?.railBand?.[0]??d.railBottom,high:spec?.railBand?.[1]??d.railTop,cases:makeCases(+process.env.AUDIT_CASES,+process.env.AUDIT_SEED,c,d)}));"""
env=dict(os.environ,AUDIT_POSE_MODE='' if a.pose_mode is None else {'resting':'0','all':'1','confirmed':'2'}[a.pose_mode],AUDIT_CASES=str(a.cases),AUDIT_SEED=str(a.seed),AUDIT_RETRIES=str(a.retries),AUDIT_DESIGN=str(pathlib.Path(a.design).resolve()) if a.design else '')
setup=json.loads(subprocess.check_output(['node','--input-type=module','-e',code],cwd=ROOT,env=env,text=True));setup['hz']=a.hz;setup['settleOnly']=a.settle_only
if a.rail_bottom is not None: setup['low']=a.rail_bottom
if a.rail_top is not None: setup['high']=a.rail_top
if not 0<=setup['low']<setup['high']<=200:raise SystemExit('Require 0 ≤ rail bottom < rail top ≤ 200 mm.')
source=json.loads((ROOT/'dist/data/object.json').read_text())
for c in setup['cases']:
 if a.settle_only:c['pose']=source['shapes'][c['pose']].get('originalRollIndex',c['pose'])
 c['com3d']=36 if c['orientation']=='upright' else c['com']
 shape=source['shapes'][c['pose']];projection=shape.get('comProjection',[1,0]);c['nativeBasis']=shape.get('nativeBasis')
 c['startDistance']=max(100,max(((x-c['com']*projection[0])**2+(y-c['com']*projection[1])**2)**.5*c['scale'] for x,y in shape['contact']))+10
# No shared Godot cache/import writes: prepare the project once, then use copies.
base=ROOT/'scripts/physics3d'
init=subprocess.run(['godot','--headless','--editor','--path',str(base),'--import'],capture_output=True,text=True,timeout=90)
if init.returncode or 'SCRIPT ERROR' in init.stderr:raise SystemExit(init.stdout+init.stderr)
with tempfile.TemporaryDirectory(prefix='evolution-3d-') as temp:
 temp=pathlib.Path(temp)
 def run(i):
  work=temp/str(i);shutil.copytree(base,work)
  cases=setup['cases'][i::a.jobs];request=work/'request.json';request.write_text(json.dumps({**setup,'cases':cases}));result=work/'result.jsonl'
  r=subprocess.run(['godot','--headless','--path',str(work),'--fixed-fps',str(a.hz),'--',str(request),str(result)],capture_output=True,text=True,timeout=180)
  if r.returncode or 'SCRIPT ERROR' in r.stderr or 'ERROR:' in r.stderr:raise RuntimeError(r.stdout+r.stderr)
  rows=[json.loads(line) for line in result.read_text().splitlines()]
  if len(rows)!=len(cases):raise RuntimeError('Incomplete 3D output')
  return rows
 with concurrent.futures.ThreadPoolExecutor(max_workers=a.jobs) as executor:rows=sum(executor.map(run,range(a.jobs)),[])
rows.sort(key=lambda r:r['id']);counts={k:sum(r['status']==k for r in rows) for k in ['delivered','stalled','timeout','bypass','numerical','settled','unsettled']};side=sum(r['orientation']!='upright' for r in rows);aligned=sum(r['aligned'] and r['orientation']!='upright' for r in rows)
report={'model':'native-3d-jolt-v3','engine':subprocess.check_output(['godot','--version'],text=True).strip(),'seed':a.seed,'hz':a.hz,'cases':a.cases,'jobs':a.jobs,'counts':counts,'side':side,'aligned':aligned,'alignedRate':aligned/side,'goodFinishes':sum(r['goodFinish'] for r in rows),'goodFinishRate':sum(r['goodFinish'] for r in rows)/len(rows),'finishCounts':{state:sum(r['goodFinish'] and r['finishState']==state for r in rows) for state in ['upright','end-a-first','end-b-first']},'useful':sum(r['useful'] for r in rows),'recovered':sum(r['recovered'] for r in rows),'recoveryAttempts':sum(r['retries'] for r in rows),'startPoseCounts':{str(pose):sum(r['pose']==pose for r in rows) for pose in sorted(set(r['pose'] for r in rows))},'input':setup,'rows':rows,'limitations':'Independent uncalibrated 3D audit, not interchangeable with planar scores. Compound convex source-mesh collision, uniform mass approximation/custom COM, rigid rails, no deformation. Upright COM assumed 36 mm above base; side COM varies 28–48 mm. One-second pre-feed settling (four seconds for settle-only check); normal side starts use the two user-observed resting sides, all-roll stress is optional; 1 mm floor penetration rejection. No rail-overlap audit. Success checks actual outlet at the specified centre of mass, configured yaw target (5° default) and side pitch ≤45°; upright means positive base-to-top axis within 15° of vertical, at any azimuth; either axial direction within the yaw target counts, regardless of initial pose.'}
out=ROOT/a.out;out.parent.mkdir(parents=True,exist_ok=True);out.write_text(json.dumps(report,indent=2));print(json.dumps({k:v for k,v in report.items() if k not in ['input','rows']}))

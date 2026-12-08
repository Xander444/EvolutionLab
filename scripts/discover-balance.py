"""Floor-only broad pose search and perturbation confirmation. NumPy/SciPy + Godot."""
from pathlib import Path
import argparse, json, math, os, shutil, subprocess, tempfile, concurrent.futures
import numpy as np
from scipy.cluster.hierarchy import linkage, fcluster
ROOT=Path(__file__).resolve().parents[1]
p=argparse.ArgumentParser();p.add_argument('--count',type=int,default=720);p.add_argument('--jobs',type=int,default=4);p.add_argument('--hz',type=int,default=240);p.add_argument('--seed',type=int,default=490317);p.add_argument('--seconds',type=float,default=8);p.add_argument('--out',default='dist/data/balance-discovery.json');p.add_argument('--confirm',help='Discovery JSON to perturb candidate clusters');a=p.parse_args()
if not 1<=a.jobs<=8 or not 24<=a.count<=4000 or a.hz not in [240,480] or not 2<=a.seconds<=20:raise SystemExit('Invalid bounds')
rng=np.random.default_rng(a.seed)
def basis(up,yaw=0):
 up=np.asarray(up,float);up/=np.linalg.norm(up)
 forward=np.array([0.,0.,1.])-up[2]*up
 if np.linalg.norm(forward)<1e-6:forward=np.array([1.,0.,0.])-up[0]*up
 forward/=np.linalg.norm(forward);lateral=np.cross(up,forward)
 b=np.array([[lateral[0],lateral[2],-lateral[1]],[up[0],up[2],-up[1]],[forward[0],forward[2],-forward[1]]]);rot=np.array([[math.cos(yaw),0,math.sin(yaw)],[0,1,0],[-math.sin(yaw),0,math.cos(yaw)]])
 return (rot@b).T.tolist()
cases=[]
if a.confirm:
 src=json.loads(Path(a.confirm).read_text())
 for cluster in src['clusters']:
  normal=np.array(cluster['sourceUp']);x=np.cross(normal,[0,0,1.])
  if np.linalg.norm(x)<.1:x=np.cross(normal,[1.,0,0])
  x/=np.linalg.norm(x);y=np.cross(normal,x)
  for deg in [0,3,7]:
   for az in [0,90,180,270]:
    for com in [28,38,48]:
     d=math.radians(deg);t=math.radians(az);up=normal*math.cos(d)+(x*math.cos(t)+y*math.sin(t))*math.sin(d)
     cases.append({'id':len(cases),'cluster':cluster['id'],'perturbDegrees':deg,'com':com,'friction':.4,'dropMM':.8,'sourceUp':up.tolist(),'basis':basis(up,float(rng.uniform(0,2*math.pi)))})
else:
 # Uniform normals cover every roll/pitch; yaw is independently randomized.
 for i in range(a.count):
  z=1-2*(i+.5)/a.count;theta=i*math.pi*(3-math.sqrt(5));up=[math.sqrt(1-z*z)*math.cos(theta),math.sqrt(1-z*z)*math.sin(theta),z]
  cases.append({'id':i,'com':[28,38,48][i%3],'friction':[.25,.45,.65][(i//3)%3],'dropMM':[.8,8,25][(i//9)%3],'sourceUp':up,'basis':basis(up,float(rng.uniform(0,2*math.pi)))})
base=ROOT/'scripts/physics3d'
# Import once; each subprocess receives its own project/cache.
r=subprocess.run(['godot','--headless','--editor','--path',str(base),'--import'],capture_output=True,text=True,timeout=120)
if r.returncode or 'SCRIPT ERROR' in r.stderr:raise RuntimeError(r.stdout+r.stderr)
with tempfile.TemporaryDirectory(prefix='balance-') as temp:
 temp=Path(temp)
 def run(i):
  work=temp/str(i);shutil.copytree(base,work);project=work/'project.godot';project.write_text(project.read_text().replace('res://world.tscn','res://balance.tscn'))
  request=work/'request.json';result=work/'result.jsonl';subset=cases[i::a.jobs];request.write_text(json.dumps({'hz':a.hz,'seconds':a.seconds,'cases':subset}))
  r=subprocess.run(['godot','--headless','--path',str(work),'--fixed-fps',str(a.hz),'--',str(request),str(result)],capture_output=True,text=True,timeout=300)
  if r.returncode or 'ERROR:' in r.stderr:raise RuntimeError(r.stdout+r.stderr)
  rows=[json.loads(x) for x in result.read_text().splitlines()]
  if len(rows)!=len(subset):raise RuntimeError('Incomplete settling audit')
  return rows
 with concurrent.futures.ThreadPoolExecutor(max_workers=a.jobs) as pool:rows=sum(pool.map(run,range(a.jobs)),[])
for row in rows:row['id']=int(row['id'])
rows.sort(key=lambda x:x['id']);good=[r for r in rows if r['stable']];normals=np.array([r['sourceUp'] for r in good]);clusters=[]
if len(good):
 labels=fcluster(linkage(normals,method='complete'),2*math.sin(math.radians(12)/2),criterion='distance') if len(good)>1 else [1]
 for label in sorted(set(labels)):
  ids=np.where(np.array(labels)==label)[0];n=normals[ids];medoid=int(np.argmin(np.linalg.norm(n[:,None]-n[None,:],axis=2).sum(1)));row=good[ids[medoid]];members=[good[i]['id'] for i in ids]
  clusters.append({'id':len(clusters),'sourceUp':row['sourceUp'],'count':len(ids),'representative':row['id'],'members':members,'comValues':sorted(set(cases[i]['com'] for i in members))})
report={'schema':'balance-audit-1','engine':subprocess.check_output(['godot','--version'],text=True).strip(),'hz':a.hz,'seed':a.seed,'jobs':a.jobs,'seconds':a.seconds,'cases':cases,'rows':rows,'stable':len(good),'clusters':clusters,'notes':'Model-predicted floor equilibria; not physical confirmation. Quiet for >=0.65 of final 0.75 s; orientation drift <0.5 deg; floor penetration <=1 mm. Cluster diameter <=12 degrees; counts depend on the arbitrary seed/COM/drop distribution and are not physical occurrence probabilities.'}
if a.confirm:
 confirmations=[]
 for cluster in src['clusters']:
  rr=[r for r in rows if cases[r['id']]['cluster']==cluster['id']];up=np.array(cluster['sourceUp']);kept=[r for r in rr if r['stable'] and math.degrees(math.acos(np.clip(np.dot(up,r['sourceUp']),-1,1)))<=12]
  confirmations.append({'cluster':cluster['id'],'attempts':len(rr),'stable':sum(r['stable'] for r in rr),'returned':len(kept),'byCOM':{str(c):sum(cases[r['id']]['com']==c for r in kept) for c in [28,38,48]}})
 report['confirmation']=confirmations
out=ROOT/a.out;out.parent.mkdir(parents=True,exist_ok=True);out.write_text(json.dumps(report,indent=2));print(json.dumps({k:v for k,v in report.items() if k not in ['cases','rows']},indent=2))

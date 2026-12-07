"""Conservatively include equilibria that survive both independent timestep checks.
Model evidence only; occurrence rates and mass distribution remain unmeasured.
"""
from pathlib import Path
import json,numpy as np
from scipy.spatial import ConvexHull
ROOT=Path(__file__).resolve().parents[1]
d=json.loads((ROOT/'dist/data/object.json').read_text());discovery=json.loads((ROOT/'dist/data/balance-discovery.json').read_text())
checks=[json.loads((ROOT/f'dist/data/balance-confirmation-{hz}.json').read_text()) for hz in [240,480]]
raw=(ROOT/'source-data/object.stl').read_bytes();mesh=np.frombuffer(raw[84:],dtype=[('n','3<f4'),('v','(3,3)<f4'),('a','<u2')])['v'].astype(float)-[-7,19.25,0]
shapes=d['shapes'][:15];poses=list(d['restingSidePoses']);report=[]
def polygon(points):
 q=points[ConvexHull(points).vertices];original=q.copy()
 while len(q)>10:
  a=np.roll(q,1,0);b=np.roll(q,-1,0);v=b-a;err=np.abs(v[:,0]*(q-a)[:,1]-v[:,1]*(q-a)[:,0])/np.linalg.norm(v,axis=1);i=np.argmin(err)
  if err[i]>.1:break
  q=np.delete(q,i,0)
 normals=np.c_[np.cos(np.linspace(0,2*np.pi,1441)),np.sin(np.linspace(0,2*np.pi,1441))]
 return q.round(5).tolist(),float(np.max(np.max(original@normals.T,axis=0)-np.max(q@normals.T,axis=0)))
for c in discovery['clusters']:
 u=np.array(c['sourceUp']);u/=np.linalg.norm(u);f=np.array([0.,0.,1.])-u[2]*u
 if np.linalg.norm(f)<1e-5:f=np.array([1.,0.,0.])-u[0]*u
 f/=np.linalg.norm(f);l=np.cross(u,f);axes=np.array([f,l,u]);p=mesh@axes.T;p[:,:,2]-=p[:,:,2].min();v=p.reshape(-1,3)
 confirmation=[x['confirmation'][c['id']] for x in checks]
 support=ConvexHull(v[v[:,2]<.25,:2]).equations
 margins={str(com):float(np.min(-(support[:,:2]@np.array([com*f[2],com*l[2]])+support[:,2]))) for com in [28,38,48]}
 reliable=[com for com in [28,38,48] if all(x['byCOM'][str(com)]>=8 for x in confirmation) and margins[str(com)]>=.25]
 upright=u[2]>.966;existing=any(np.degrees(np.arccos(np.clip(np.dot(u,x['sourceUp']),-1,1)))<12 for x in d['restingSidePoses'])
 # >=2/3 returns at BOTH timesteps, for at least two COM levels, plus support margin.
 include=not upright and not existing and all(x['returned']>=24 for x in confirmation) and len(reliable)>=2
 decision='existing upright' if upright else 'existing observed side family' if existing else 'included model-predicted side contact' if include else 'not repeatable enough; retained in audit only'
 report.append(dict(cluster=c['id'],decision=decision,returns=[x['returned'] for x in confirmation],attemptsPerHz=36,sourceUp=u.tolist(),supportMargin025MM=margins,repeatableCOMLevels=reliable))
 if not include:continue
 low,high=d['railBottom'],d['railTop'];points=[v[(v[:,2]>=low)&(v[:,2]<=high),:2]]
 for h in [low,high]:
  for i,j in [(0,1),(1,2),(2,0)]:
   a,b=p[:,i],p[:,j];mask=(a[:,2]-h)*(b[:,2]-h)<0;a,b=a[mask],b[mask];t=(h-a[:,2])/(b[:,2]-a[:,2]);points.append(a[:,:2]+(b[:,:2]-a[:,:2])*t[:,None])
 contact,error=polygon(np.concatenate(points));full,_=polygon(v[:,:2]);index=len(shapes);name=f'Additional tilted side {index-14}'
 native=[[l[0],u[0],f[0]],[l[2],u[2],f[2]],[-l[1],-u[1],-f[1]]]
 shapes.append(dict(name=name,contact=contact,full=full,sourceAxes=axes.tolist(),nativeBasis=native,comProjection=[float(f[2]),float(l[2])],simplificationErrorMM=error,balanceCluster=c['id']))
 poses.append(dict(index=index,name=name+' (model)',sourceUp=u.tolist(),comRange=[min(reliable),max(reliable)],evidence='Two timesteps, perturbation tests, original-mesh support check; not observed physically.'))
d['shapes']=shapes;d['confirmedRestingPoses']=poses;d['balanceEvidence']={'discoveryStarts':720,'perturbationStarts':720,'timesteps':[240,480],'selection':'At least 24/36 returns within 12 degrees at each timestep, >=8/12 at each of at least two COM levels, and original mesh support margin >=0.25 mm using a 0.25 mm near-floor contact band. Upright/existing families are not duplicated. These thresholds are screening criteria, not a proof.','clusters':report,'weights':'Equal selected-pose weights are assumptions, not discovery frequencies. Added pose samples only its repeatable COM range; other observed poses retain the full COM range.'}
(ROOT/'dist/data/object.json').write_text(json.dumps(d,separators=(',',':')))
print(json.dumps({'poses':poses,'decisions':report},indent=2))

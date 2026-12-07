from pathlib import Path
import json, hashlib, sys
import numpy as np
from scipy.spatial import ConvexHull
ROOT=Path(__file__).resolve().parents[1]
SOURCE=Path(sys.argv[1]) if len(sys.argv)>1 else ROOT/'source-data/object.stl'
raw=SOURCE.read_bytes()
f=np.frombuffer(raw[84:],dtype=[('n','3<f4'),('v','(3,3)<f4'),('a','<u2')])['v'].astype(float)
f-=np.array([-7,19.25,0])
RAIL_BOTTOM, RAIL_TOP = 0, 77
def hull(p):
 q=p[ConvexHull(p).vertices];original=q.copy()
 while len(q)>10:
  a=np.roll(q,1,0);b=np.roll(q,-1,0);v=b-a
  dist=np.abs(v[:,0]*(q-a)[:,1]-v[:,1]*(q-a)[:,0])/np.linalg.norm(v,axis=1);i=np.argmin(dist)
  if dist[i]>.12: break
  q=np.delete(q,i,0)
 normals=np.array([[np.cos(t),np.sin(t)] for t in np.linspace(0,2*np.pi,1441)])
 error=np.max(np.max(original@normals.T,axis=0)-np.max(q@normals.T,axis=0))
 return q.round(4).tolist(),float(error)
def shape(axes,name):
 p=(f.reshape(-1,3)@np.array(axes).T).reshape(-1,3,3);p[:,:,2]-=p[:,:,2].min();v=p.reshape(-1,3)
 pts=[v[(v[:,2]>=RAIL_BOTTOM)&(v[:,2]<=RAIL_TOP),:2]]
 for h in (RAIL_BOTTOM, RAIL_TOP):
  for i,j in ((0,1),(1,2),(2,0)):
   a,b=p[:,i],p[:,j];mask=(a[:,2]-h)*(b[:,2]-h)<0;a,b=a[mask],b[mask];t=(h-a[:,2])/(b[:,2]-a[:,2]);pts.append(a[:,:2]+(b[:,:2]-a[:,:2])*t[:,None])
 poly,err=hull(np.concatenate(pts));full,_=hull(v[:,:2])
 return dict(name=name,contact=poly,full=full,simplificationErrorMM=err)
shapes=[]
for t in np.radians(np.arange(0,360,30)):
 up=np.array([-np.cos(t),-np.sin(t),0]);forward=np.array([0,0,1]);left=np.cross(up,forward)
 shapes.append(shape([forward,left,up],f'side {round(np.degrees(t))} deg'))
shapes.append(shape([[1,0,0],[0,1,0],[0,0,1]],'upright'))
contour=json.loads((ROOT/'source-data/current-contour.json').read_text())
def interp(arr,x): return float(np.interp(x,np.array(arr)[:,0],np.array(arr)[:,1]))
base=dict(mouth=240,throat=128,taper=175,sleeve=120,curve=1)
for side in ('left','right'):
 for k,t in enumerate([.2,.4,.6,.8],1):base[f'{side}{k}']=round(interp(contour[side],175*t)-(120+(64-120)*t),4)
data=dict(source='Supplied assembled Bundled object STL',sha256=hashlib.sha256(raw).hexdigest(),units='mm',railBottom=RAIL_BOTTOM,railTop=RAIL_TOP,railThickness=6,shapes=shapes,baseline=base,originalContour=contour,notes='Planar contact slices only; fixed roll/pitch. Upright is not allowed to tip. Base receiver 3MF is not attached.')
existing=ROOT/'dist/data/object.json'
if existing.exists():
 old=json.loads(existing.read_text())
 if old.get('sha256')==data['sha256']:
  for key in ['baseline','originalContour','previousReference','benchObservation','restingSidePoses','restingPoseEvidence','confirmedRestingPoses','balanceEvidence']:
   if key in old:data[key]=old[key]
  for saved in old.get('shapes',[])[13:]:
   profile=shape(saved['sourceAxes'],saved['name'])
   shapes.append({**saved,**profile})
existing.write_text(json.dumps(data,separators=(',',':')))
print('Extracted',len(shapes),'shapes; maximum simplification',max(s['simplificationErrorMM'] for s in shapes),'mm')

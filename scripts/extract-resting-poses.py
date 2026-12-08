"""Build two nominal resting-pose contact slices from a floor-only 3D audit.
The user supplies which pose families occur; this does NOT infer frequencies or
select favourable funnel outcomes. Requires NumPy and SciPy for geometry only.
"""
from pathlib import Path
import json, numpy as np
from scipy.spatial import ConvexHull
ROOT=Path(__file__).resolve().parents[1]
source=ROOT/'dist/data/object.json';data=json.loads(source.read_text())
audit=json.loads((ROOT/'dist/data/stable-settling.json').read_text())
raw=(ROOT/'source-data/object.stl').read_bytes()
mesh=np.frombuffer(raw[84:],dtype=[('n','3<f4'),('v','(3,3)<f4'),('a','<u2')])['v'].astype(float)-[-7,19.25,0]
def hull(points):
 q=points[ConvexHull(points).vertices];original=q.copy()
 while len(q)>10:
  a=np.roll(q,1,0);b=np.roll(q,-1,0);v=b-a
  error=np.abs(v[:,0]*(q-a)[:,1]-v[:,1]*(q-a)[:,0])/np.linalg.norm(v,axis=1)
  i=np.argmin(error)
  if error[i]>.10:break
  q=np.delete(q,i,0)
 normals=np.c_[np.cos(np.linspace(0,2*np.pi,1441)),np.sin(np.linspace(0,2*np.pi,1441))]
 err=np.max(np.max(original@normals.T,axis=0)-np.max(q@normals.T,axis=0))
 return q.round(5).tolist(),float(err)
def contour(axes):
 p=mesh@axes.T;p[:,:,2]-=p[:,:,2].min();v=p.reshape(-1,3)
 low,high=data['railBottom'],data['railTop'];points=[v[(v[:,2]>=low)&(v[:,2]<=high),:2]]
 for height in [low,high]:
  for i,j in [(0,1),(1,2),(2,0)]:
   a,b=p[:,i],p[:,j];mask=(a[:,2]-height)*(b[:,2]-height)<0;a,b=a[mask],b[mask]
   t=(height-a[:,2])/(b[:,2]-a[:,2]);points.append(a[:,:2]+(b[:,:2]-a[:,:2])*t[:,None])
 contact,err=hull(np.concatenate(points));full,_=hull(v[:,:2]);return contact,full,err
shapes=data['shapes'][:13];poses=[]
for family,label in [(0,'Left side'),(6,'Right side')]:
 rows=[r for r in audit['rows'] if r['pose']==family and r['status']=='settled']
 if len(rows)<10:raise ValueError('Insufficient quiet settling cases for a representative pose')
 # Native local (x,y,z) maps to source (x,-z,y). Choose an observed medoid,
 # not an averaged normal which might itself be unstable.
 normals=np.array([[r['restingUpLocal'][0],-r['restingUpLocal'][2],r['restingUpLocal'][1]] for r in rows]);normals/=np.linalg.norm(normals,axis=1)[:,None]
 index=np.argmin(np.linalg.norm(normals[:,None]-normals[None,:],axis=2).sum(1));up=normals[index]
 forward=np.array([0.,0.,1.])-up[2]*up;forward/=np.linalg.norm(forward);lateral=np.cross(up,forward)
 axes=np.array([forward,lateral,up]);contact,full,err=contour(axes)
 # Columns of the proper rotation from native mesh coordinates to robot coordinates.
 native=[ [lateral[0],up[0],forward[0]], [lateral[2],up[2],forward[2]], [-lateral[1],-up[1],-forward[1]] ]
 i=len(shapes);shapes.append(dict(name=label+' (settled approximation)',contact=contact,full=full,simplificationErrorMM=err,comProjection=[float(forward[2]),float(lateral[2])],sourceAxes=axes.tolist(),nativeBasis=native,representativeCase=rows[index]['id'],settledSamples=len(rows),originalRollIndex=family))
 poses.append(dict(index=i,name=label,sourceUp=up.tolist()))
data['shapes']=shapes;data['restingSidePoses']=poses
data['restingPoseEvidence'].update(representation='Two medoid resting poses from floor-only native audit; nominal 3D tilt included in planar slices. Dynamic roll/pitch remain frozen in browser.',settlingAudit='stable-settling.json',settlingCriteria='After four seconds: linear speed <1 mm/s and angular speed <1 deg/s. 113/120 quiet, 7 still moving; those are retained in the report.',weights='Equal left/right frequency is an assumption, not simulated or measured frequency.')
source.write_text(json.dumps(data,separators=(',',':')))
print(json.dumps([{'name':s['name'],'pitchDegrees':float(np.degrees(np.arcsin(s['sourceAxes'][2][2]))),'width':max(p[1] for p in s['contact'])-min(p[1] for p in s['contact']),'errorMM':s['simplificationErrorMM'],'representativeCase':s['representativeCase']} for s in shapes[13:]],indent=2))

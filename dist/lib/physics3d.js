import RAPIER from '../vendor/rapier.mjs';
import {duckHulls} from './duck-hulls.js';
import {designPoints,defaultTransport,PHYSICS_3D_VERSION} from './transport.js';
import {classifyFinish} from './finish.js';
export {PHYSICS_3D_VERSION};
await RAPIER.init();
const vec=(x=0,y=0,z=0)=>({x,y,z}), identity={x:0,y:0,z:0,w:1};
function multiply(a,b){return{x:a.w*b.x+a.x*b.w+a.y*b.z-a.z*b.y,y:a.w*b.y-a.x*b.z+a.y*b.w+a.z*b.x,z:a.w*b.z+a.x*b.y-a.y*b.x+a.z*b.w,w:a.w*b.w-a.x*b.x-a.y*b.y-a.z*b.z}}
function axisRotation(axis,angle){const s=Math.sin(angle/2);return{x:axis.x*s,y:axis.y*s,z:axis.z*s,w:Math.cos(angle/2)}}
export function rotate(q,p){const t=vec(2*(q.y*p.z-q.z*p.y),2*(q.z*p.x-q.x*p.z),2*(q.x*p.y-q.y*p.x));return vec(p.x+q.w*t.x+q.y*t.z-q.z*t.y,p.y+q.w*t.y+q.z*t.x-q.x*t.z,p.z+q.w*t.z+q.x*t.y-q.y*t.x)}
function fromBasis(b){const m=b[0][0]+b[1][1]+b[2][2];let x,y,z,w;if(m>0){const s=Math.sqrt(m+1)*2;w=s/4;x=(b[1][2]-b[2][1])/s;y=(b[2][0]-b[0][2])/s;z=(b[0][1]-b[1][0])/s}else{let i=0;if(b[1][1]>b[i][i])i=1;if(b[2][2]>b[i][i])i=2;const j=(i+1)%3,k=(i+2)%3,s=Math.sqrt(1+b[i][i]-b[j][j]-b[k][k])*2,a=[];a[i]=s/4;a[j]=(b[i][j]+b[j][i])/s;a[k]=(b[i][k]+b[k][i])/s;[x,y,z]=a;w=(b[j][k]-b[k][j])/s}return{x,y,z,w}}
export function initialRotation(q,shape){const tilt=q.orientation==='upright'?identity:multiply(axisRotation(vec(1,0,0),Math.PI/2),axisRotation(vec(0,1,0),-q.pose*Math.PI/6-Math.PI/2));return multiply(axisRotation(vec(0,1,0),q.yaw),shape.nativeBasis?fromBasis(shape.nativeBasis):tilt)}
// Closed convex prisms cover the entire guide wall, including its ends, top and underside.
// Shared miter vertices match the CAD solid; no rail is reduced to a height slice.
export function wallPrisms(contour,low,high,stock=6){const out=[];for(const [side,sign] of [['left',-1],['right',1]]){const p=contour[side].map(([z,x])=>[sign*x,z]),normals=p.slice(1).map((b,i)=>{const a=p[i],dx=b[0]-a[0],dz=b[1]-a[1],l=Math.hypot(dx,dz);return[sign*dz/l,-sign*dx/l]});const outer=p.map((a,i)=>{const aN=normals[Math.max(0,i-1)],bN=normals[Math.min(i,normals.length-1)],n=[aN[0]+bN[0],aN[1]+bN[1]],den=n[0]*bN[0]+n[1]*bN[1];return[a[0]+stock*n[0]/den,a[1]+stock*n[1]/den]});for(let i=0;i<p.length-1;i++)out.push({side,vertices:[low,high].flatMap(y=>[p[i],p[i+1],outer[i+1],outer[i]].map(([x,z])=>[x/100,y/100,z/100]))})}return out}
// At the handoff plane, check the lateral extent of the compound collider
// within the wall band. Intersections of convex hull edges with the band
// boundaries can be extrema too, so include segments straddling either plane.
function fitsOutlet(hulls, pose, guideX, low, high, halfGap) {
 let overlapsBand=false;
 for (const hull of hulls) {
  const vertices=hull.map(p=>rotate(pose.r,p));
  const minY=Math.min(...vertices.map(p=>p.y))+pose.p.y;
  const maxY=Math.max(...vertices.map(p=>p.y))+pose.p.y;
  if (minY>high || maxY<low) continue;
  overlapsBand=true;
  const insideGap=x=>Math.abs(x+pose.p.x-guideX)<=halfGap;
  const outside=vertices.filter(p=>!insideGap(p.x));
  for (const p of outside) {
   const height=p.y+pose.p.y;
   if (height>=low && height<=high) return false;
   const plane=height<low?low:high;
   for (const b of vertices) {
    const otherHeight=b.y+pose.p.y;
    if ((height-plane)*(otherHeight-plane)>=0) continue;
    const t=(plane-height)/(otherHeight-height);
    if (!insideGap(p.x+(b.x-p.x)*t)) return false;
   }
  }
 }
 return overlapsBand;
}

export function create3DTrial(g,q,data,{config={},original=null,trace=false,settledCases=null,auditWallContacts=true}={}) {
 if(data.objectSpec?.kind&&data.objectSpec.kind!=='irregular'&&!data.stepHulls)throw Error('Full 3D requires a STEP solid or the bundled mesh. Use planar mode for imported outlines.');
 const c={...defaultTransport,...config},dt=c.dt,scale=(data.objectSpec?.scale||100)/100*q.scale;
 const top=c.wallHeight||data.railTop;
 const material=(d,mu)=>d.setFriction(mu).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min).setRestitution(0);
 const hulls=(data.stepHulls||duckHulls).map(h=>h.map(([x,y,z])=>vec(x*scale,y*scale,z*scale))),points=hulls.flat();
 const rotation=data.stepHulls?axisRotation(vec(0,1,0),q.yaw):initialRotation(q,data.shapes[q.pose]);
 const com=vec(0,(c.comHeight||(data.stepHulls?data.objectSpec.height/2:q.orientation==='upright'?36*(data.objectSpec?.scale||100)/100:q.com))*q.scale/100,0),rcom=rotate(rotation,com);
 const cached=settledCases?.get(q);
 let world, body, colliders, steps, distance, maxDepth;
 if (cached) {
  world=RAPIER.World.restoreSnapshot(cached.snapshot);
  body=world.getRigidBody(cached.bodyHandle);
  colliders=cached.colliderHandles.map(handle=>world.getCollider(handle));
  ({steps,distance,maxDepth}=cached);
 } else {
  world=new RAPIER.World(vec(0,-98.0665,0));
  world.timestep=dt;
  world.lengthUnit=1;
  world.numSolverIterations=c.solverIterations;
  world.integrationParameters.normalizedAllowedLinearError=.0005;
  world.integrationParameters.normalizedPredictionDistance=.002;
  const floor=world.createCollider(material(RAPIER.ColliderDesc.cuboid(15,.25,30).setTranslation(0,-.25,0),q.floor));
  const rotated=points.map(p=>rotate(rotation,p));
  distance=Math.max(110,...rotated.map(p=>(p.z-rcom.z)*100+10));
  const pos=vec(q.offset/100-rcom.x,-Math.min(...rotated.map(p=>p.y))+.008,-distance/100-rcom.z);
  const bounds=['x','y','z'].map(k=>Math.max(...points.map(p=>p[k]))-Math.min(...points.map(p=>p[k]))),mass=.1;
  const inertia=vec(mass*(bounds[1]**2+bounds[2]**2)/12,mass*(bounds[0]**2+bounds[2]**2)/12,mass*(bounds[0]**2+bounds[1]**2)/12);
  body=world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(pos.x,pos.y,pos.z).setRotation(rotation).setCanSleep(false).setCcdEnabled(true).setAdditionalMassProperties(mass,com,inertia,identity));
  colliders=hulls.map(h=>world.createCollider(material(RAPIER.ColliderDesc.convexHull(new Float32Array(h.flatMap(({x,y,z})=>[x,y,z]))).setDensity(0),1),body));
  maxDepth=0;
  const auditFloor=m=>{for(let i=0;i<m.numContacts();i++)maxDepth=Math.max(maxDepth,-100*m.contactDist(i))};
  // The duck starts upstream of the guide. Reuse this one-second floor-only
  // state for repeated optimizer cases; every candidate still gets full CCD.
  for (steps=0;steps*dt<1 && maxDepth<=c.penetrationLimit;steps++) {
   world.step();
   for (const col of colliders) world.contactPair(col,floor,auditFloor);
  }
  if (settledCases && !settledCases.full) {
   settledCases.set(q,{snapshot:world.takeSnapshot(),bodyHandle:body.handle,colliderHandles:colliders.map(col=>col.handle),steps,distance,maxDepth});
  }
 }
 const guide=world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
 const wallHandles=new Set();
 for(const prism of wallPrisms(designPoints(g,original),data.railBottom,top,c.wallStock)){
  const col=world.createCollider(material(RAPIER.ColliderDesc.convexHull(new Float32Array(prism.vertices.flat())),q.wall),guide);
  wallHandles.add(col.handle);
 }
 let time=0,status=maxDepth>c.penetrationLimit?'numerical':null,retries=0,recoveryStart=-Infinity,direction=1,feed=vec(),oldStation=-distance,oldYaw=0,sampleTime=0,stalled=0;
 let baseContacts=0,headContacts=0,wallContacts=0,maxSimultaneousContacts=0,contactHeightMin=Infinity,contactHeightMax=-Infinity;
 const frames=[],duration=(c.retreatMM+2*c.jogMM)/c.recoverySpeed,cap=(distance+g.taper+g.sleeve+350)/q.speed+c.recoveryMax*(duration+c.retreatMM/q.speed+1);
 function state() {
  const p=body.translation(),r=body.rotation(),cm=rotate(r,com),gp=guide.translation();
  return {p,r,gp,x:(p.z+cm.z-gp.z)*100,y:(p.x+cm.x-gp.x)*100,height:(p.y+cm.y)*100};
 }
 const bodyAxis=s=>rotate(s.r,data.stepHulls?vec(0,0,1):vec(0,1,0));
 const yawDegrees=axis=>Math.atan2(Math.abs(axis.x),Math.abs(axis.z))*180/Math.PI;
 function capture(s) {
  const axis=bodyAxis(s);
  frames.push({time:Math.max(0,time),x:s.x,y:s.y,angle:Math.atan2(axis.x,axis.z),position:[(s.p.x-s.gp.x)*100,s.p.y*100,(s.p.z-s.gp.z)*100],rotation:s.r,scale,phase:time-recoveryStart<duration?'recovery':'feed',retries,feedX:feed.z,feedY:feed.x});
 }
 let contacts=0,part=0,wall=false;
 const auditContact=m=>{
  for(let i=0;i<m.numContacts();i++)maxDepth=Math.max(maxDepth,-100*m.contactDist(i));
  if(!wall || !auditWallContacts)return;
  const count=m.numSolverContacts();
  for(let i=0;i<count;i++){
   const p=m.solverContactPoint(i);
   contacts++;
   wallContacts++;
   if(!data.stepHulls&&part<2)baseContacts++;
   if(!data.stepHulls&&part>=hulls.length-2)headContacts++;
   contactHeightMin=Math.min(contactHeightMin,p.y*100);
   contactHeightMax=Math.max(contactHeightMax,p.y*100);
  }
 };
 const auditPair=other=>{wall=auditWallContacts && wallHandles.has(other.handle);world.contactPair(colliders[part],other,auditContact)};
 let alignmentRetry=false;
 const retryYaw=Math.max(c.angleTarget,c.retryYaw);
 const retreat=c.retreatMM/c.recoverySpeed,jog=c.jogMM/c.recoverySpeed,frameEvery=Math.max(1,Math.round(1/(dt*30)));
 function beginRecovery(offset){
  retries++;
  recoveryStart=time;
  direction=(offset>=0?-1:1)*(retries%2?1:-1);
  stalled=0;
 }
 function step(){
  if(status)return false;
  time=Math.max(0,steps*dt-1);
  const age=time-recoveryStart;
  let targetX=0,targetZ=q.speed;
  if(age<retreat)targetZ=-c.recoverySpeed;
  else if(age<duration){
   targetX=(age<retreat+jog?direction:-direction)*c.recoverySpeed;
   targetZ=0;
  }
  const dx=targetX-feed.x,dz=targetZ-feed.z,f=Math.min(1,c.driveAcceleration*dt/(Math.hypot(dx,dz)||1));
  feed.x+=dx*f;
  feed.z+=dz*f;
  const gp=guide.translation();
  guide.setNextKinematicTranslation(vec(gp.x-feed.x*dt/100,0,gp.z-feed.z*dt/100));

  world.step();
  steps++;
  const s=state();
  contacts=0;
  for(part=0;part<colliders.length;part++)world.contactPairsWith(colliders[part],auditPair);
  maxSimultaneousContacts=Math.max(maxSimultaneousContacts,contacts);

  if(!Number.isFinite(s.x+s.y+s.height)||maxDepth>c.penetrationLimit)status='numerical';
  else if(s.x>=g.taper+g.sleeve){
   const fits=fitsOutlet(hulls,s,s.gp.x,data.railBottom/100,top/100,(g.throat/2+c.clearanceTolerance)/100);
   status=fits?'delivered':'bypass';
  }else if(Math.abs(s.y)>Math.max(600,g.mouth+150))status='bypass';
  const remaining=g.taper+g.sleeve-s.x;
  if(!status&&c.retryMargin>0&&!alignmentRetry&&retries<c.recoveryMax&&remaining>0&&remaining<c.retryMargin&&age>duration+.3){
   const axis=bodyAxis(s);
   if(Math.abs(axis.y)<Math.SQRT1_2&&yawDegrees(axis)>retryYaw){
    alignmentRetry=true;
    beginRecovery(s.y);
   }
  }
  if(time-sampleTime>=.1){
   const yaw=yawDegrees(bodyAxis(s));
   if(Math.abs(s.x-oldStation)<.2&&Math.abs(yaw-oldYaw)<.15&&time-recoveryStart>duration+.3)stalled+=time-sampleTime;
   else stalled=0;
   sampleTime=time;
   oldStation=s.x;
   oldYaw=yaw;
   if(stalled>c.stallTime&&!status){
    if(retries<c.recoveryMax)beginRecovery(s.y);
    else status='stalled';
   }
  }
  if(time>cap&&!status)status='timeout';
  if(trace&&(steps%frameEvery===0||status))capture(s);
  return !status;
 }
 function result(){const s=state(),a=bodyAxis(s),axis={forward:a.z,side:a.x,up:a.y},finish=classifyFinish(axis,c.angleTarget);if(trace&&!frames.length)capture(s);return{id:q.id,orientation:q.orientation,pose:q.pose,poseName:q.poseName||data.shapes[q.pose].name,group:q.group,status:status||'timeout',yaw:yawDegrees(a),pitch:Math.asin(Math.min(1,Math.abs(a.y)))*180/Math.PI,time,offset:s.y,maxDepth,retries,heading:Math.atan2(a.x,a.z),axis,finishState:finish.state,goodFinish:status==='delivered'&&finish.good,firstPass:status==='delivered'&&!retries,recovered:status==='delivered'&&retries>0,aligned:status==='delivered'&&finish.good&&finish.state!=='upright',alignmentRetry,baseContacts,headContacts,wallContacts,maxSimultaneousContacts,contactHeightRange:wallContacts?[contactHeightMin,contactHeightMax]:null,frames:trace?frames:undefined,model:PHYSICS_3D_VERSION}}
 return {step,result,free:()=>world.free(),world,body,guide,colliders,points};
}
export function simulate3D(g,q,data,options={}){const trial=create3DTrial(g,q,data,options);try{while(trial.step());return trial.result()}finally{trial.free()}}

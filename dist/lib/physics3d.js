import RAPIER from '../vendor/rapier.mjs';
import {duckHulls} from './duck-hulls.js';
import {designPoints,defaultTransport} from './transport.js';
import {classifyFinish} from './finish.js';
export const PHYSICS_3D_VERSION='rapier-full-solid-v1';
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
export function create3DTrial(g,q,data,{config={},original=null,trace=false}={}){
 if(data.objectSpec?.kind&&data.objectSpec.kind!=='irregular')throw Error('Full 3D requires the bundled assembled duck mesh. Use planar mode for imported outlines.');
 const c={...defaultTransport,...config},dt=c.dt,scale=(data.objectSpec?.scale||100)/100*q.scale;
 const world=new RAPIER.World(vec(0,-98.0665,0));world.timestep=dt;world.lengthUnit=1;world.numSolverIterations=c.solverIterations;world.integrationParameters.normalizedAllowedLinearError=.0005;world.integrationParameters.normalizedPredictionDistance=.002;
 const material=(d,mu)=>d.setFriction(mu).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min).setRestitution(0);
 world.createCollider(material(RAPIER.ColliderDesc.cuboid(15,.25,30).setTranslation(0,-.25,0),q.floor));
 const guide=world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
 const wallHandles=new Set();for(const prism of wallPrisms(designPoints(g,original),data.railBottom,data.railTop)){const col=world.createCollider(material(RAPIER.ColliderDesc.convexHull(new Float32Array(prism.vertices.flat())),q.wall),guide);wallHandles.add(col.handle)}
 const points=duckHulls.flat().map(a=>vec(...a.map(v=>v*scale))),rotation=initialRotation(q,data.shapes[q.pose]),rotated=points.map(p=>rotate(rotation,p));
 const com=vec(0,(q.orientation==='upright'?36*(data.objectSpec?.scale||100)/100:q.com)*q.scale/100,0),rcom=rotate(rotation,com);
 const distance=Math.max(110,...rotated.map(p=>(p.z-rcom.z)*100+10));
 const pos=vec(q.offset/100-rcom.x,-Math.min(...rotated.map(p=>p.y))+.008,-distance/100-rcom.z);
 const bounds=['x','y','z'].map(k=>Math.max(...points.map(p=>p[k]))-Math.min(...points.map(p=>p[k]))),mass=.1;
 const inertia=vec(mass*(bounds[1]**2+bounds[2]**2)/12,mass*(bounds[0]**2+bounds[2]**2)/12,mass*(bounds[0]**2+bounds[1]**2)/12);
 const body=world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(pos.x,pos.y,pos.z).setRotation(rotation).setCanSleep(false).setCcdEnabled(true).setAdditionalMassProperties(mass,com,inertia,identity));
 const colliders=duckHulls.map(h=>world.createCollider(material(RAPIER.ColliderDesc.convexHull(new Float32Array(h.flatMap(v=>v.map(x=>x*scale)))).setDensity(0),1),body));
 let steps=0,time=0,status=null,retries=0,recoveryStart=-Infinity,direction=1,feed=vec(),oldStation=-distance,oldYaw=0,sampleTime=0,stalled=0,maxDepth=0,baseContacts=0,wallContacts=0,maxSimultaneousContacts=0,contactHeightMin=Infinity,contactHeightMax=-Infinity;
 const frames=[],duration=(c.retreatMM+2*c.jogMM)/c.recoverySpeed,cap=(distance+g.taper+g.sleeve+350)/q.speed+c.recoveryMax*(duration+c.retreatMM/q.speed+1);
 function state(){const p=body.translation(),r=body.rotation(),cm=rotate(r,com),gp=guide.translation(),axis=rotate(r,vec(0,1,0));return{p,r,axis,x:(p.z+cm.z-gp.z)*100,y:(p.x+cm.x-gp.x)*100,height:(p.y+cm.y)*100,yaw:Math.atan2(Math.abs(axis.x),Math.abs(axis.z))*180/Math.PI,pitch:Math.asin(Math.min(1,Math.abs(axis.y)))*180/Math.PI}}
 function capture(s){frames.push({time:Math.max(0,time),x:s.x,y:s.y,angle:Math.atan2(s.axis.x,s.axis.z),position:[s.p.x*100-guide.translation().x*100,s.p.y*100,s.p.z*100-guide.translation().z*100],rotation:s.r,scale,phase:time-recoveryStart<duration?'recovery':'feed',retries,feedX:feed.z,feedY:feed.x})}
 function step(){if(status)return false;const feeding=steps*dt>=1;time=Math.max(0,steps*dt-1);let s=state();if(feeding){const age=time-recoveryStart,retreat=c.retreatMM/c.recoverySpeed,jog=c.jogMM/c.recoverySpeed;let target=vec(0,0,q.speed);if(age<retreat)target=vec(0,0,-c.recoverySpeed);else if(age<retreat+jog)target=vec(direction*c.recoverySpeed,0,0);else if(age<duration)target=vec(-direction*c.recoverySpeed,0,0);const delta=vec(target.x-feed.x,0,target.z-feed.z),len=Math.hypot(delta.x,delta.z),f=Math.min(1,c.driveAcceleration*dt/(len||1));feed.x+=delta.x*f;feed.z+=delta.z*f;const p=guide.translation();guide.setNextKinematicTranslation(vec(p.x-feed.x*dt/100,0,p.z-feed.z*dt/100))}
 world.step();steps++;s=state();let contacts=0;
 colliders.forEach((col,index)=>world.contactPairsWith(col,other=>world.contactPair(col,other,m=>{const wall=wallHandles.has(other.handle);for(let i=0;i<m.numContacts();i++)maxDepth=Math.max(maxDepth,-100*m.contactDist(i));if(!wall)return;for(let i=0;i<m.numSolverContacts();i++){const p=m.solverContactPoint(i);if(!p)continue;contacts++;wallContacts++;if(index<2)baseContacts++;contactHeightMin=Math.min(contactHeightMin,p.y*100);contactHeightMax=Math.max(contactHeightMax,p.y*100)}})));
 maxSimultaneousContacts=Math.max(maxSimultaneousContacts,contacts);
 if(!Number.isFinite(s.x+s.y+s.height+s.yaw)||maxDepth>c.penetrationLimit)status='numerical';
 if(feeding&&!status){
  if(s.x>=g.taper+g.sleeve){const bottom=Math.min(...points.map(p=>rotate(s.r,p).y+s.p.y))*100;status=Math.abs(s.y)<=g.throat/2+c.clearanceTolerance&&bottom<data.railTop?'delivered':'bypass'}
  else if(Math.abs(s.y)>Math.max(600,g.mouth+150))status='bypass';
  if(time-sampleTime>=.1){if(Math.abs(s.x-oldStation)<.2&&Math.abs(s.yaw-oldYaw)<.15&&time-recoveryStart>duration+.3)stalled+=time-sampleTime;else stalled=0;sampleTime=time;oldStation=s.x;oldYaw=s.yaw;if(stalled>c.stallTime&&!status){if(retries<c.recoveryMax){retries++;recoveryStart=time;direction=(s.y>=0?-1:1)*(retries%2?1:-1);stalled=0}else status='stalled'}}
  if(time>cap&&!status)status='timeout';
 }
 if(trace&&feeding&&(steps%Math.max(1,Math.round(1/(dt*30)))===0||status))capture(s);
 return !status;
 }
 function result(){const s=state(),axis={forward:s.axis.z,side:s.axis.x,up:s.axis.y},finish=classifyFinish(axis,c.angleTarget);if(trace&&!frames.length)capture(s);return{id:q.id,orientation:q.orientation,pose:q.pose,poseName:q.poseName||data.shapes[q.pose].name,group:q.group,status:status||'timeout',yaw:s.yaw,pitch:s.pitch,time,offset:s.y,maxDepth,retries,heading:Math.atan2(s.axis.x,s.axis.z),axis,finishState:finish.state,goodFinish:status==='delivered'&&finish.good,firstPass:status==='delivered'&&!retries,recovered:status==='delivered'&&retries>0,aligned:status==='delivered'&&finish.good&&finish.state!=='upright',baseContacts,wallContacts,maxSimultaneousContacts,contactHeightRange:wallContacts?[contactHeightMin,contactHeightMax]:null,frames:trace?frames:undefined,model:PHYSICS_3D_VERSION}}
 return {step,result,free:()=>world.free(),world,body,guide,colliders,points};
}
export function simulate3D(g,q,data,options={}){const trial=create3DTrial(g,q,data,options);try{while(trial.step());return trial.result()}finally{trial.free()}}

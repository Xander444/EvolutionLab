import {cadSolids} from './cad.js';
import {rng,clamp} from './core.js';
import {classifyFinish} from './finish.js';
import {referenceProfile} from './profile.js';
import {posePlan} from './poses.js';
import {polygonInertia} from './objects.js';
export const MODEL_VERSION='planar-transport-v7';
export const PHYSICS_3D_VERSION='rapier-floor-walls-v2';
export const defaultTransport={physics3D:0,mirrorWalls:0,poseMode:0,trainingBanks:3,cases:150,validationCases:3000,minPass:.65,angleTarget:5,maxOffset:50,maxYaw:90,speedMin:120,speedMax:300,wallMin:.08,wallMax:.35,floorMin:.2,floorMax:.65,dt:1/240,maxLength:360,maxWidth:310,throatMin:92,throatMax:120,recoveryMax:2,retreatMM:30,jogMM:18,recoverySpeed:100,driveAcceleration:1000,stallTime:.5,retryMargin:0,retryYaw:16,solverIterations:12,penetrationLimit:2,clearanceTolerance:.25,wallStock:6,wallHeight:0,comHeight:0,sizeSpread:-1,slopeLimit:1.25};
export const stressConfig={maxOffset:130,maxYaw:90,speedMin:90,speedMax:400,wallMax:.6,floorMin:.15};
function baseGenes(c){return[{key:'mouth',label:'Entry width',min:Math.min(200,c.maxWidth*.7),max:c.maxWidth,unit:'mm'},{key:'throat',label:'Exit width',min:c.throatMin,max:c.throatMax,unit:'mm'},{key:'taper',label:'Convergence',min:Math.min(110,c.maxLength*.3),max:Math.min(400,c.maxLength-Math.min(60,c.maxLength*.2)),unit:'mm'},{key:'sleeve',label:'Straight exit',min:Math.min(60,c.maxLength*.2),max:Math.min(220,c.maxLength-Math.min(110,c.maxLength*.3)),unit:'mm'},{key:'curve',label:'Curve family',min:0,max:2,integer:true,categorical:true,unit:'0 angular / 1 curved / 2 reference curve'},...(c.mirrorWalls?['left']:['left','right']).flatMap(side=>[1,2,3,4].map(n=>({key:side+n,label:`${c.mirrorWalls?'wall':side} bend ${n}`,group:side+'-wall',min:-30,max:30,unit:'mm'}))),...(c.mirrorWalls?[{key:'mirrorWalls',label:'Mirror walls',min:1,max:1,integer:true,hidden:true}]:[])];}
// Intersect per-gene search intervals with the hardware envelope.
// A point interval locks a value for seeds, mutation, repair and immigrants.
export function geneDefinitions(c){
 const defs=baseGenes(c);
 const limits=c.bounds??{};
 if(typeof limits!=='object'||Array.isArray(limits))throw Error('Invalid design ranges.');
 for(const [key,range] of Object.entries(limits)){
  const d=defs.find(d=>d.key===key&&!d.hidden);
  if(!d||!Array.isArray(range)||range.length!==2||!range.every(Number.isFinite)||
     range[0]>range[1]||range[0]<d.min-1e-8||range[1]>d.max+1e-8||
     (d.integer&&!range.every(Number.isInteger)))throw Error('Check the search limits for '+(d?.label||key)+'.');
  [d.min,d.max]=range;
 }
 const byKey=Object.fromEntries(defs.map(d=>[d.key,d]));
 if(byKey.taper.min+byKey.sleeve.min>c.maxLength+.001)throw Error('Minimum taper and straight lengths exceed the length limit.');
 if(byKey.mouth.max<=byKey.throat.min+30)throw Error('Allow more than 30 mm between entry and exit widths.');
 return defs;
}
export function comparisonKey(data,c,seed){
 // Search limits and population parameters do not change a validation case.
 const fields=['strictSearch','physics3D','poseMode','validationCases','angleTarget','maxOffset','maxYaw','speedMin',
  'speedMax','wallMin','wallMax','floorMin','floorMax','dt','recoveryMax','retreatMM','jogMM',
  'recoverySpeed','driveAcceleration','stallTime','retryMargin','retryYaw','solverIterations',
  'penetrationLimit','clearanceTolerance','wallHeight','wallStock','sizeSpread','comHeight'];
 return JSON.stringify([data.geometryKey,seed,...fields.map(key=>c[key])]);
}

export function wallBand(data,c){
 return {bottom:data.railBottom,top:c.wallHeight||data.railTop,stock:c.wallStock??6};
}
export function inspectContour(g,original=null){
 const p=designPoints(g,original);
 let gap=Infinity,station=0,width=0,slope=0;
 for(let i=0;i<p.left.length;i++){
  const clear=p.left[i][1]+p.right[i][1];
  if(clear<gap){gap=clear;station=p.left[i][0]}
  for(const side of ['left','right']){
   const [x,y]=p[side][i];
   width=Math.max(width,y*2);
   if(i){const prev=p[side][i-1];slope=Math.max(slope,Math.abs((y-prev[1])/(x-prev[0])))}
  }
 }
 return {gap,station,width,slope,length:g.taper+g.sleeve};
}
// A mirrored design stores one wall's bends. Geometry is expanded here so
// preview, collision rails, STEP, SVG and STL all use the same contour.
export function constrainWalls(genes,enabled){
 const g={...genes};
 if(enabled){g.mirrorWalls=1;for(let i=1;i<=4;i++)g['right'+i]=g['left'+i]||0;}
 else {delete g.mirrorWalls;for(let i=1;i<=4;i++)g['right'+i]??=g['left'+i]||0;}
 return g;
}
export function transportVersion(c){return (c.physics3D?PHYSICS_3D_VERSION:MODEL_VERSION)+(c.mirrorWalls?'-mirror':'')+(c.retryMargin>0?'-exit-retry':'');}
export function designPoints(g,original=null){
 const points=independentDesignPoints(g.mirrorWalls===1?constrainWalls(g,true):g,original);
 if(g.mirrorWalls===1)points.right=points.left.map(p=>[...p]);
 return points;
}
function independentDesignPoints(g,original=null){if(original)return{left:original.left.map(p=>[...p]),right:original.right.map(p=>[...p])};const out={};if(Math.round(g.curve)===2){for(const side of ['left','right']){out[side]=referenceProfile[side].filter(p=>p[0]<=175).map(([x,y])=>{const u=x/175,slot=Math.min(4,Math.floor(u*5)),v=u*5-slot,offsets=[0,...[1,2,3,4].map(i=>g[side+i]||0),0];return [u*g.taper,g.mouth/2+(g.throat-g.mouth)*u/2+(y-(120-56*u))*(g.mouth-g.throat)/112+offsets[slot]*(1-v)+offsets[slot+1]*v]});out[side].push([g.taper+g.sleeve,g.throat/2])}return out}for(const s of ['left','right']){out[s]=Array.from({length:6},(_,i)=>{const t=i/5;return[t*g.taper,g.mouth/2+(g.throat-g.mouth)*t/2+(i&&i<5?g[s+i]:0)]});if(g.curve>=.5){const knots=out[s],slopes=knots.slice(1).map((p,i)=>(p[1]-knots[i][1])/(p[0]-knots[i][0]));const tangents=knots.map((p,i)=>i===0?slopes[0]:i===5?0:slopes[i-1]*slopes[i]<=0?0:2/(1/slopes[i-1]+1/slopes[i]));const smooth=[];for(let i=0;i<5;i++)for(let j=0;j<3;j++){const t=j/3,h=knots[i+1][0]-knots[i][0];smooth.push([knots[i][0]+h*t,(2*t*t*t-3*t*t+1)*knots[i][1]+(t*t*t-2*t*t+t)*h*tangents[i]+(-2*t*t*t+3*t*t)*knots[i+1][1]+(t*t*t-t*t)*h*tangents[i+1]])}smooth.push(knots[5]);out[s]=smooth}out[s].push([g.taper+g.sleeve,g.throat/2])}return out}
export function railSegments(g,original=null,stock=6){const radius=stock/2;const pts=designPoints(g,original),rails=[];for(const [side,sign] of [['left',-1],['right',1]]){const p=pts[side].map(([x,y])=>[x,sign*y]),ns=[];for(let i=0;i<p.length-1;i++){const dx=p[i+1][0]-p[i][0],dy=p[i+1][1]-p[i][1],len=Math.hypot(dx,dy);ns.push([-dy/len*sign*radius,dx/len*sign*radius])}const q=p.map((v,i)=>{if(i===0)return[v[0]+ns[0][0],v[1]+ns[0][1]];if(i===p.length-1)return[v[0]+ns.at(-1)[0],v[1]+ns.at(-1)[1]];const nx=ns[i-1][0]+ns[i][0],ny=ns[i-1][1]+ns[i][1],den=nx*ns[i][0]+ny*ns[i][1];return[v[0]+nx*(radius*radius)/den,v[1]+ny*(radius*radius)/den]});for(let i=0;i<q.length-1;i++){const [ax,ay]=q[i],[bx,by]=q[i+1],len=Math.hypot(bx-ax,by-ay),tx=(bx-ax)/len,ty=(by-ay)/len;rails.push({ax,ay,bx,by,len,tx,ty,nx:ty*sign,ny:-tx*sign,xmin:Math.min(ax,bx)-radius,xmax:Math.max(ax,bx)+radius,ymin:Math.min(ay,by)-radius,ymax:Math.max(ay,by)+radius})}}rails.radius=radius;rails.spatial=new Map();rails.xLo=Math.min(...rails.map(r=>r.xmin));rails.xHi=Math.max(...rails.map(r=>r.xmax));return rails}
export function constraint(g,c){
 const reasons=[];
 if((g.mirrorWalls||0)!==(c.mirrorWalls||0))reasons.push('Design symmetry differs from the experiment');
 if(g.mouth<=g.throat+30)reasons.push('Entry must exceed exit by more than 30 mm');
 if(g.throat<c.throatMin||g.throat>c.throatMax)reasons.push('Exit outside the allowed range');
 for(const [k,[lo,hi]] of Object.entries(c.bounds||{})){
  if(!Number.isFinite(g[k])||g[k]<lo||g[k]>hi)reasons.push(k+' is outside its search range');
 }
 const m=inspectContour(g);
 if(m.length>c.maxLength+.001)reasons.push('Exceeds length limit');
 if(m.gap<c.throatMin-1e-7)reasons.push('Pinch at '+m.station.toFixed(1)+' mm is below minimum gap');
 if(m.width>c.maxWidth+.001)reasons.push('Bows outside width limit');
 if(m.slope>(c.slopeLimit??1.25)+1e-9)reasons.push('Wall slope too abrupt');
 if(!reasons.length&&c.wallStock!==undefined){
  try{cadSolids(g,null,{stock:c.wallStock})}
  catch(e){reasons.push(e.message)}
 }
 return reasons;
}
export function repairDesign(g,c){
 g=constrainWalls(g,!!c.mirrorWalls);
 if(c.bounds){
  const defs=geneDefinitions(c);
  for(const d of defs)g[d.key]=clamp(g[d.key],d.min,d.max);
  const def=key=>defs.find(d=>d.key===key);
  for(const k of ['sleeve','taper']){
   const excess=g.taper+g.sleeve-c.maxLength;
   if(excess>0)g[k]=Math.max(def(k).min,g[k]-excess);
  }
  g.throat=Math.min(g.throat,Math.max(def('throat').min,def('mouth').max-30.01));
  g.mouth=Math.min(def('mouth').max,Math.max(g.mouth,g.throat+30.01));
  const clip=()=>{for(const d of defs)g[d.key]=clamp(g[d.key],d.min,d.max);g=constrainWalls(g,!!c.mirrorWalls)};
  clip();
  for(let attempt=0;attempt<12&&constraint(g,c).length;attempt++){
   for(const d of defs)if(d.group)g[d.key]*=.7;
   clip();
  }
  return g;
 }
 if(g.taper+g.sleeve>c.maxLength){const k=c.maxLength/(g.taper+g.sleeve);g.taper*=k;g.sleeve*=k}
 g.mouth=Math.min(c.maxWidth,Math.max(g.mouth,g.throat+35));
 // Preserve the exact printed curve as a candidate. Reject invalid deformations in constraint().
 if(Math.round(g.curve)===2){for(let attempt=0;attempt<16&&constraint(g,c).length;attempt++)for(const side of ['left','right'])for(let i=1;i<=4;i++)g[side+i]*=.7;return g;}
 for(let i=1;i<=4;i++){const line=g.mouth/2+(g.throat-g.mouth)*i/10;
  let a=clamp(line+g['left'+i],Math.max(8,g.throat/2-12),c.maxWidth/2),b=clamp(line+g['right'+i],Math.max(8,g.throat/2-12),c.maxWidth/2);
  if(a+b<c.throatMin){const d=(c.throatMin-a-b)/2;a+=d;b+=d}
  g['left'+i]=a-line;g['right'+i]=b-line;
 }return g
}
export function translatedReference(data,gap=96){
 if(!Number.isFinite(gap)||gap<=0)throw Error('Reference gap must be positive.');
 const shift=(data.baseline.throat-gap)/2;
 return {genes:{...data.baseline,mouth:data.baseline.mouth-2*shift,throat:gap},contour:Object.fromEntries(['left','right'].map(s=>[s,data.originalContour[s].map(([x,y])=>[x,y-shift])])),shift};
}
export function initialDesigns(c,baseline){const out=[...new Set([96,100,104,c.throatMin+2])].filter(x=>x>=c.throatMin&&x<=c.throatMax).map(throat=>({...baseline,mouth:throat+112,throat,curve:2,...Object.fromEntries(['left','right'].flatMap(s=>[1,2,3,4].map(i=>[s+i,0])))}));for(const width of [c.throatMin+5,c.throatMin+14,c.throatMin+25,c.throatMax])for(const exponent of [.65,1,1.7]){const g={...baseline,mouth:c.maxWidth,throat:Math.min(c.throatMax,width),taper:c.maxLength*.62,sleeve:c.maxLength*.38,curve:exponent===1?0:1};for(const side of ['left','right'])for(let i=1;i<=4;i++){const t=i/5;g[side+i]=(g.mouth-g.throat)/2*(1-Math.pow(t,exponent))-(g.mouth-g.throat)/2*(1-t)}out.push(repairDesign(g,c))}return out}
// Four side trials and one upright trial per block; both approach directions
// are stratified separately and each resting side receives the same budget.
export function makeCases(n,seed,c={},data=null){
 c={...defaultTransport,...c};
 if(!Number.isInteger(n)||n<3||n>15000)throw Error('Use 3–15000 test cases.');
 const r=rng(seed),out=[],flat=!!data?.stepHulls||c.strictSearch&&data?.objectSpec&&data.objectSpec.kind!=='irregular';
 const schedule=Array.from({length:n},(_,i)=>flat?i%2:[0,1,2,0,1][i%5]);
 const counts=[0,1,2].map(k=>schedule.filter(x=>x===k).length),used=[0,0,0];
 const shuffle=a=>{for(let i=a.length-1;i>0;i--){const j=Math.floor(r()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
 const banks=counts.map(count=>Array.from({length:6},()=>shuffle(Array.from({length:count},(_,i)=>(i+r())/count))));
 const poses=posePlan(data,c.poseMode,counts.slice(0,2),seed,rng);
 for(let i=0;i<n;i++){
  const k=schedule[i],j=used[k]++,orientation=['end-a','end-b','upright'][k],upright=k===2,v=banks[k].map(a=>a[j]);
  const edge=j%6===0,offset=edge?(j%12===0?-1:1)*c.maxOffset:(v[0]*2-1)*c.maxOffset;
  const yaw=upright?v[1]*2*Math.PI:((k===1?180:0)+(edge?(j%12===0?1:-1)*c.maxYaw:(v[1]*2-1)*c.maxYaw))*Math.PI/180;
  const range=upright?null:poses[k][j].comRange,cr=range?range.map(x=>x*(data?.objectSpec?.scale/100||1)):data?.sideCOM||[28,48],pr=data?.patchRange||[18,34];
  out.push({id:i,orientation,pose:upright?12:poses[k][j].index,poseName:upright?'Upright':poses[k][j].name,offset,yaw,speed:c.speedMin+v[2]*(c.speedMax-c.speedMin),wall:c.wallMin+v[3]*(c.wallMax-c.wallMin),floor:c.floorMin+v[4]*(c.floorMax-c.floorMin),com:upright?(data?.uprightCOM||0):c.comHeight&&data?.objectSpec?.kind==='irregular'?c.comHeight:cr[0]+v[5]*(cr[1]-cr[0]),patch:pr[0]+r()*(pr[1]-pr[0]),scale:c.sizeSpread<0?.97+r()*.065:1+(2*r()-1)*c.sizeSpread/100,group:edge?'boundary':'interior'});
 }
 return out;
}
export function simulate(g,q,data,{dt=1/240,trace=false,rails=null,original=null,config={}}={}){
 if(config.physics3D)throw Error('Use simulatePhysical after prepareSimulation for full 3D');
 const c={...defaultTransport,...config};
 dt=Math.min(dt,2/q.speed);rails??=railSegments(g,original,c.wallStock);const radius=rails.radius??3;const shape=data.shapes[q.pose],poly=shape.contact,n=poly.length,projection=shape.comProjection||[1,0],comX=q.com*projection[0],comY=q.com*projection[1];
 const lx=new Float64Array(n),ly=new Float64Array(n),px=new Float64Array(n),py=new Float64Array(n);for(let i=0;i<n;i++){lx[i]=(poly[i][0]-comX)*q.scale;ly[i]=(poly[i][1]-comY)*q.scale}
 const startDistance=Math.max(100,...poly.map(p=>Math.hypot(p[0]-comX,p[1]-comY)*q.scale))+10;let x=-startDistance,y=q.offset,vx=q.speed,vy=0,angle=q.yaw,omega=0,maxDepth=0,status='timeout',time=0,oldX=x,oldY=y,oldA=angle,stationary=0;
 const I=(data.objectSpec&&data.objectSpec.kind!=='irregular'?polygonInertia(poly,q.com):(q.orientation==='upright'?1100:1350)*(data.objectSpec?.scale/100||1)**2)*q.scale*q.scale,cap=(startDistance+g.taper+g.sleeve+350)/q.speed+c.recoveryMax*((c.retreatMM+2*c.jogMM)/c.recoverySpeed+c.retreatMM/q.speed+1),frames=[];
 let retries=0,recoveryStart=-Infinity,recoveryDirection=1,feedX=q.speed,feedY=0,alignmentRetry=false;
 const events=[],recoveryDuration=(c.retreatMM+2*c.jogMM)/c.recoverySpeed,gate=g.taper+g.sleeve;
 const retryYaw=Math.max(c.angleTarget,c.retryYaw)*Math.PI/180;
 function beginRecovery(reason){
  retries++;
  recoveryStart=time;
  recoveryDirection=(y>=0?-1:1)*(retries%2?1:-1);
  if(trace)events.push({type:'recovery',reason,time,x,y,angle,attempt:retries});
  stationary=0;
 }
 const cons=new Float64Array(8192);let count=0;const add=(rx,ry,nx,ny,depth)=>{if(count+7>=cons.length)return;cons[count++]=rx;cons[count++]=ry;cons[count++]=nx;cons[count++]=ny;cons[count++]=depth;cons[count++]=0;cons[count++]=0;maxDepth=Math.max(maxDepth,depth)};
 for(let step=0;time<=cap;step++,time+=dt){
 const age=time-recoveryStart,retreatTime=c.retreatMM/c.recoverySpeed,jogTime=c.jogMM/c.recoverySpeed;
 let targetX=q.speed,targetY=0,phase='feed';
 if(age<retreatTime){targetX=-c.recoverySpeed;phase='retreat'}
 else if(age<retreatTime+jogTime){targetX=0;targetY=recoveryDirection*c.recoverySpeed;phase='jog'}
 else if(age<recoveryDuration){targetX=0;targetY=-recoveryDirection*c.recoverySpeed;phase='return'}
 const dvx=targetX-feedX,dvy=targetY-feedY,blend=Math.min(1,c.driveAcceleration*dt/(Math.hypot(dvx,dvy)||1));
 // Robot-fixed coordinates: changing robot velocity changes object-relative velocity too.
 const fx=dvx*blend,fy=dvy*blend;feedX+=fx;feedY+=fy;vx+=fx;vy+=fy;
 const ca=Math.cos(angle),sa=Math.sin(angle);let xmin=Infinity,xmax=-Infinity,ymin=Infinity,ymax=-Infinity;for(let i=0;i<n;i++){px[i]=x+ca*lx[i]-sa*ly[i];py[i]=y+sa*lx[i]+ca*ly[i];xmin=Math.min(xmin,px[i]);xmax=Math.max(xmax,px[i]);ymin=Math.min(ymin,py[i]);ymax=Math.max(ymax,py[i])}
 if(trace&&step%Math.max(1,Math.round(1/(30*dt)))===0)frames.push({x,y,angle,time,phase,retries,feedX,feedY});
 if(x>=gate){status=ymax<=g.throat/2+c.clearanceTolerance&&ymin>=-g.throat/2-c.clearanceTolerance?'delivered':'bypass';break}
 if(xmin>g.taper+g.sleeve+10||Math.abs(y)>g.mouth/2+110){status='bypass';break}
 if(c.retryMargin>0&&!alignmentRetry&&q.orientation!=='upright'&&retries<c.recoveryMax&&gate-x<c.retryMargin&&age>recoveryDuration+.3&&Math.abs(ca)<Math.cos(retryYaw)){
  alignmentRetry=true;
  beginRecovery('alignment');
 }
 if(step%Math.max(1,Math.round(.1/dt))===0){
  if(Math.hypot(x-oldX,y-oldY)<.14&&Math.abs(angle-oldA)<.0015)stationary+=.1;
  else stationary=0;
  oldX=x;oldY=y;oldA=angle;
  if(phase!=='feed'||time-recoveryStart<recoveryDuration+.3)stationary=0;
  if(stationary>c.stallTime){
   if(retries<c.recoveryMax)beginRecovery('stall');
   else{status='stalled';break}
  }
 }
 const slipX=vx-feedX,slipY=vy-feedY,den=Math.hypot(slipX,slipY,q.patch*q.scale*omega);if(den>1e-10){const f=Math.min(1,q.floor*9810*dt/den);vx-=slipX*f;vy-=slipY*f;omega*=1-Math.min(1,f*q.patch*q.patch*q.scale*q.scale/I)}
 count=0;
 let activeRails=rails;
 if(rails.spatial){if(xmax<rails.xLo||xmin>rails.xHi)activeRails=[];else{const lo=Math.floor(Math.max(xmin,rails.xLo)/25),hi=Math.floor(Math.min(xmax,rails.xHi)/25),key=lo+':'+hi;activeRails=rails.spatial.get(key);if(!activeRails){activeRails=rails.filter(r=>r.xmax>=lo*25&&r.xmin<=(hi+1)*25);rails.spatial.set(key,activeRails)}}}
 for(const a of activeRails){if(xmax<a.xmin||xmin>a.xmax||ymax<a.ymin||ymin>a.ymax)continue;const cs=(x-a.ax)*a.nx+(y-a.ay)*a.ny,sign=cs>=0?1:-1,nx=a.nx*sign,ny=a.ny*sign;
 for(let i=0;i<n;i++){const dx=px[i]-a.ax,dy=py[i]-a.ay,along=dx*a.tx+dy*a.ty;if(along<0||along>a.len)continue;const sep=dx*nx+dy*ny;if(sep>=radius)continue;add(px[i]-x,py[i]-y,nx,ny,radius-sep)}
 for(let end=0;end<2;end++){const tx=end?a.bx:a.ax,ty=end?a.by:a.ay;if(tx<xmin-radius||tx>xmax+radius||ty<ymin-radius||ty>ymax+radius)continue;let least=Infinity,nearX=0,nearY=0,inside=true;for(let i=0;i<n;i++){const j=(i+1)%n,dx=px[j]-px[i],dy=py[j]-py[i],f=clamp(((tx-px[i])*dx+(ty-py[i])*dy)/(dx*dx+dy*dy),0,1),cx=px[i]+f*dx,cy=py[i]+f*dy,d=(cx-tx)**2+(cy-ty)**2;if(d<least){least=d;nearX=cx;nearY=cy}if(dx*(ty-py[i])-dy*(tx-px[i])<0)inside=false}const gap=Math.sqrt(least);if((gap>=radius&&!inside)||gap<1e-8)continue;const s=(inside?-1:1)/gap;add(nearX-x,nearY-y,(nearX-tx)*s,(nearY-ty)*s,inside?radius+gap:radius-gap)}
 }
 if(maxDepth>c.penetrationLimit){status='numerical';break}
 for(let k=0;k<c.solverIterations&&count;k++)for(let i=0;i<count;i+=7){const rx=cons[i],ry=cons[i+1],nx=cons[i+2],ny=cons[i+3];let arm=rx*ny-ry*nx,gain=(Math.min(60,.2*Math.max(0,cons[i+4]-.025)/dt)-((vx-ry*omega)*nx+(vy+rx*omega)*ny))/(1+arm*arm/I),next=Math.max(0,cons[i+5]+gain);gain=next-cons[i+5];cons[i+5]=next;vx+=nx*gain;vy+=ny*gain;omega+=gain*arm/I;const tx=-ny,ty=nx;arm=rx*ty-ry*tx;gain=-((vx-ry*omega)*tx+(vy+rx*omega)*ty)/(1+arm*arm/I);next=clamp(cons[i+6]+gain,-q.wall*cons[i+5],q.wall*cons[i+5]);gain=next-cons[i+6];cons[i+6]=next;vx+=tx*gain;vy+=ty*gain;omega+=gain*arm/I}
 x+=vx*dt;y+=vy*dt;angle+=omega*dt;if(!Number.isFinite(x+y+angle)){status='numerical';break}
 }
 if(maxDepth>c.penetrationLimit)status='numerical';const yaw=Math.acos(clamp(Math.abs(Math.cos(angle)),-1,1))*180/Math.PI;const finish=classifyFinish(q.orientation==='upright'?{forward:0,side:0,up:1}:{forward:Math.cos(angle)*Math.sqrt(Math.max(0,1-(shape.sourceAxes?.[2]?.[2]||0)**2)),side:Math.sin(angle)*Math.sqrt(Math.max(0,1-(shape.sourceAxes?.[2]?.[2]||0)**2)),up:shape.sourceAxes?.[2]?.[2]||0},c.angleTarget);if(trace)frames.push({x,y,angle,time,phase:'finished',retries,feedX,feedY});return{id:q.id,orientation:q.orientation,pose:q.pose,poseName:q.poseName||data.shapes[q.pose].name,group:q.group,status,yaw,time,offset:y,maxDepth,retries,heading:angle,finishState:finish.state,goodFinish:status==='delivered'&&finish.good,firstPass:status==='delivered'&&retries===0,recovered:status==='delivered'&&retries>0,aligned:status==='delivered'&&q.orientation!=='upright'&&finish.good&&finish.state!=='upright',alignmentRetry,events:trace?events:undefined,frames:trace?frames:undefined}
}
export function summarize(rows,c){c={...defaultTransport,...c};const counts={delivered:0,stalled:0,timeout:0,bypass:0,numerical:0};let yaw=0,sideDelivered=0,aligned=0,totalTime=0,maxDepth=0,totalOffset=0,yawSquared=0;for(const r of rows){counts[r.status]++;maxDepth=Math.max(maxDepth,r.maxDepth);if(r.status==='delivered'){totalTime+=r.time;totalOffset+=Math.abs(r.offset);if(r.orientation!=='upright'){yaw+=r.yaw;yawSquared+=r.yaw*r.yaw;sideDelivered++;if(r.aligned??(r.yaw<=c.angleTarget))aligned++}}}const n=rows.length,side=rows.filter(r=>r.orientation!=='upright').length;const finishCounts={'upright':0,'end-a-first':0,'end-b-first':0};for(const r of rows)if(r.status==='delivered'){let state=r.finishState;if(!state)state=r.orientation==='upright'?'upright':r.yaw<=c.angleTarget?(Math.cos(r.heading??0)>=0?'end-a-first':'end-b-first'):'other';if(Object.hasOwn(finishCounts,state))finishCounts[state]++}const goodFinishes=Object.values(finishCounts).reduce((a,b)=>a+b,0),goodFirstTry=rows.filter(r=>r.status==='delivered'&&!r.retries&&(r.goodFinish??(r.orientation==='upright'||r.yaw<=c.angleTarget))).length;const uprightDelivered=rows.filter(r=>r.status==='delivered'&&r.orientation==='upright').length,firstPass=rows.filter(r=>r.status==='delivered'&&!r.retries).length,firstAligned=rows.filter(r=>r.status==='delivered'&&r.orientation!=='upright'&&(r.aligned??r.yaw<=c.angleTarget)&&!r.retries).length;const poseMetrics=summarizePoses(rows,c),sideMetrics=poseMetrics.filter(p=>p.pose!==12);return{poseMetrics,worstSideGood:sideMetrics.length?Math.min(...sideMetrics.map(p=>p.goodFinishRate)):0,worstSidePass:sideMetrics.length?Math.min(...sideMetrics.map(p=>p.pass)):0,...counts,n,goodFinishes,goodFinishRate:goodFinishes/n,finishCounts,goodFirstTry,goodRecovered:goodFinishes-goodFirstTry,firstPass,firstAligned,recovered:rows.filter(r=>r.recovered).length,recoveryAttempts:rows.reduce((a,r)=>a+(r.retries||0),0),retriedCases:rows.filter(r=>r.retries>0).length,useful:goodFinishes,usefulRate:goodFinishes/n,uprightDelivered,pass:counts.delivered/n,aligned,side,sideDelivered,alignedRate:side?aligned/side:0,rmsYaw:sideDelivered?Math.sqrt(yawSquared/sideDelivered):90,meanYaw:sideDelivered?yaw/sideDelivered:90,boundaryPass:rows.filter(r=>r.group==='boundary').length?rows.filter(r=>r.group==='boundary'&&r.status==='delivered').length/rows.filter(r=>r.group==='boundary').length:1,meanOffset:counts.delivered?totalOffset/counts.delivered:999,meanTime:counts.delivered?totalTime/counts.delivered:999,maxDepth}}
export function summarizePoses(rows,c={}){
 const target=c.angleTarget??defaultTransport.angleTarget;
 const accepted=r=>r.status==='delivered'&&(r.goodFinish??(r.finishState?['upright','end-a-first','end-b-first'].includes(r.finishState):r.orientation==='upright'||r.yaw<=target));
 const stats=group=>({n:group.length,delivered:group.filter(r=>r.status==='delivered').length,goodFinishes:group.filter(accepted).length,pass:group.filter(r=>r.status==='delivered').length/group.length,goodFinishRate:group.filter(accepted).length/group.length,numerical:group.filter(r=>r.status==='numerical').length});
 return [...new Set(rows.map(r=>r.pose))].sort((a,b)=>a-b).map(pose=>{
  const group=rows.filter(r=>r.pose===pose);
  return{pose,name:group[0].poseName||(pose===12?'Upright':`Side ${pose}`),...stats(group),directions:[...new Set(group.map(r=>r.orientation))].map(orientation=>({orientation,...stats(group.filter(r=>r.orientation===orientation))}))};
 });
}
export function wilson(k,n){if(!n)return[0,1];const z=1.96,p=k/n,den=1+z*z/n,mid=(p+z*z/(2*n))/den,d=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/den;return[Math.max(0,mid-d),Math.min(1,mid+d)]}
export function createTransportTask(data,config={},seed=20261201,simulateCase=simulate){const c={...defaultTransport,...config};if(c.wallStock<.1||c.wallStock>100||c.wallHeight<0||c.wallHeight>500||(c.wallHeight>0&&c.wallHeight<=data.railBottom)||c.comHeight<0||c.comHeight>120||c.sizeSpread< -1||c.sizeSpread>20||c.slopeLimit<=0||c.slopeLimit>1.25)throw Error('Check wall stock, height, slope and object calibration.');for(const [k,v] of Object.entries(c))if(k!=='bounds'&&!Number.isFinite(v))throw Error(`Invalid ${k}`);if(![0,1].includes(c.physics3D)||![0,1].includes(c.mirrorWalls)||![0,1,2].includes(c.poseMode)||![1,2,3,4].includes(c.trainingBanks)||c.cases<3||c.cases>1200||!Number.isInteger(c.cases)||c.validationCases<3||c.validationCases>15000||!Number.isInteger(c.validationCases)||c.minPass<0||c.minPass>1||c.throatMin<5||c.throatMax<c.throatMin||c.throatMax+31>c.maxWidth||c.maxWidth<60||c.maxWidth>1000||c.maxLength<80||c.maxLength>1200||c.maxOffset<0||c.maxOffset>200||c.maxYaw<0||c.maxYaw>180||c.speedMin<=0||c.speedMax<c.speedMin||c.wallMin<0||c.wallMax<c.wallMin||c.floorMin<=0||c.floorMax<c.floorMin||c.angleTarget<=0||c.angleTarget>90||c.dt<1/960||c.dt>1/120||!Number.isInteger(c.recoveryMax)||c.recoveryMax<0||c.recoveryMax>4||c.retreatMM<0||c.retreatMM>80||c.jogMM<0||c.jogMM>50||c.recoverySpeed<20||c.recoverySpeed>300||c.driveAcceleration<100||c.driveAcceleration>10000||c.stallTime<.2||c.stallTime>3||c.retryMargin<0||c.retryMargin>150||c.retryYaw<5||c.retryYaw>90||!Number.isInteger(c.solverIterations)||c.solverIterations<4||c.solverIterations>32||c.penetrationLimit<=0||c.penetrationLimit>3||c.clearanceTolerance<0||c.clearanceTolerance>1)throw Error('Guide settings are outside supported ranges');const cases=trainingCases(c,seed,data),genes=geneDefinitions(c);
 return{id:'transport',version:transportVersion(c),config:c,cases,genes,seed:constrainWalls(data.baseline,!!c.mirrorWalls),name:'Object transport',data,repair:g=>repairDesign(g,c),initialSeeds:initialDesigns(c,data.baseline).map(g=>constrainWalls(g,!!c.mirrorWalls)),evaluate(g){if(c.physics3D&&simulateCase===simulate)throw Error('Use createSimulationTask after prepareSimulation for 3D evaluation');const errors=constraint(g,c);if(errors.length)return{viable:false,rank:[2,errors.length,1e6,1e6,1e6],metrics:{},reason:errors.join(';')};const rails=c.physics3D?null:railSegments(g,null,c.wallStock);
 const rows=cases.map(q=>simulateCase(g,q,data,{dt:c.dt,rails,config:c}));
 return scoreTraining(g,rows,c);
 }}
}
export function scoreTraining(g,rows,c){
 const m=summarize(rows,c),banks=Array.from({length:c.trainingBanks},(_,bank)=>summarize(rows.slice(bank*c.cases,(bank+1)*c.cases),c));m.bankMetrics=banks.map(b=>({goodFinishRate:b.goodFinishRate,pass:b.pass,n:b.n,poseMetrics:b.poseMetrics,worstSideGood:b.worstSideGood,worstSidePass:b.worstSidePass}));m.worstBankGood=Math.min(...banks.map(b=>b.goodFinishRate));m.worstBankPass=Math.min(...banks.map(b=>b.pass));m.worstSideBankGood=Math.min(...banks.map(b=>b.worstSideGood));m.worstSideBankPass=Math.min(...banks.map(b=>b.worstSidePass));const viable=Math.min(m.worstBankPass,m.worstSideBankPass)>=c.minPass;return{viable,rank:transportRank(m,c,viable,g),metrics:m,reason:viable?'Eligible: both sides meet passage threshold in every training set':'Below passage threshold in at least one side or training set'}
}
export function validateTransport(g,data,config,seed=884161){
 if(config.physics3D)throw Error('Use worker validation for full 3D');
 const task=createTransportTask(data,config,seed),c=task.config,cases=makeCases(c.validationCases,seed,c,data),rails=railSegments(g,null,c.wallStock),baseRails=railSegments(data.baseline,data.originalContour,c.wallStock),rows=cases.map(q=>simulate(g,q,data,{dt:c.dt,rails,config:c})),baseline=cases.map(q=>simulate(data.baseline,q,data,{dt:c.dt,rails:baseRails,config:c}));
 let wins=0,losses=0,accurateWins=0,accurateLosses=0;const useful=r=>r.goodFinish;
 for(let i=0;i<rows.length;i++){const a=rows[i].status==='delivered',b=baseline[i].status==='delivered';wins+=a&&!b?1:0;losses+=b&&!a?1:0;accurateWins+=useful(rows[i])&&!useful(baseline[i])?1:0;accurateLosses+=useful(baseline[i])&&!useful(rows[i])?1:0}
 const metrics=summarize(rows,c);return{seed,cases,rows,baseline,metrics,baselineMetrics:summarize(baseline,c),paired:{wins,losses,accurateWins,accurateLosses},interval:wilson(metrics.goodFinishes,metrics.n),config:c}
}

export function transportRank(m,c,viable,g){
 // One difficult start should matter without letting one small subgroup decide every tie.
 if(c.strictSearch&&viable)return [0,1-(.55*m.goodFinishRate+.3*m.worstSideBankGood+.15*m.worstBankGood),1-m.pass,1-m.goodFinishRate,m.rmsYaw,m.recoveryAttempts/m.n,m.meanTime,g.taper+g.sleeve];
 return [viable?0:1,viable?1-(m.worstSideBankGood??m.worstSideGood??m.worstBankGood??m.goodFinishRate):1-Math.min(m.worstSideBankPass??m.pass,m.worstBankPass??m.pass),1-(m.worstBankGood??m.goodFinishRate),1-m.goodFinishRate,1-m.pass,m.rmsYaw,m.recoveryAttempts/m.n,m.meanTime,g.taper+g.sleeve]}

export function trainingCases(c,seed,data){return Array.from({length:c.trainingBanks??1},(_,bank)=>makeCases(c.cases,(seed^0x65a7^Math.imul(bank,0x9e3779b9))>>>0,c,data).map((q,i)=>({...q,id:bank*c.cases+i,bank}))).flat()}


// Paired confirmation is separate from both training and the user-run validation set.
export function confirmationSize(c){
 return c.physics3D?Math.min(100,Math.max(25,c.cases)):Math.min(500,Math.max(150,c.cases));
}
export function confirmationCases(data,c,seed,generations){
 const n=confirmationSize(c);
 const stress={...c,maxOffset:Math.min(200,c.maxOffset*1.375),
  maxYaw:c.maxYaw?Math.max(c.maxYaw,Math.min(90,c.maxYaw+30)):0};
 const salt=(seed^Math.imul(generations,0x85ebca6b))>>>0;
 return [c,stress].map((cfg,i)=>{
  const key=(salt^(i?0xa493cb71:0xc15a781d))>>>0;
  return {seed:key,maxOffset:cfg.maxOffset,maxYaw:cfg.maxYaw,cases:makeCases(n,key,cfg,data)};
 });
}

export function confirmCandidate(banks,viable,minPass,passageBudget=0){
 if(!Number.isFinite(passageBudget)||passageBudget<0||passageBudget>10)throw Error('Use a passage allowance from 0 to 10 percentage points.');
 let wins=0,losses=0;
 const reasons=new Set();
 if(!viable)reasons.add('failed training constraints');
 const summaries=banks.map(({seed,maxYaw,maxOffset,rows},i)=>{
  const name=i?'Stress':'Normal';
  const count=(k,fn)=>rows.filter(pair=>fn(pair[k])).length;
  const good=r=>r.status==='delivered'&&r.goodFinish;
  const before=count(0,good),after=count(1,good);
  const delivered=[0,1].map(k=>count(k,r=>r.status==='delivered'));
  for(const [a,b] of rows){
   if(good(b)&&!good(a))wins++;
   if(good(a)&&!good(b))losses++;
  }
  if(after<before)reasons.add(name+' accuracy fell');
  const lost=delivered[0]-delivered[1];
  if(lost>0&&(lost*100>rows.length*passageBudget||lost>=after-before))reasons.add(name+' passage loss exceeds allowance');
  if(count(1,r=>r.status==='numerical')>count(0,r=>r.status==='numerical'))reasons.add(name+' numerical failures rose');
  for(const pose of new Set(rows.map(([a])=>a.pose))){
   const group=rows.filter(([a])=>a.pose===pose);
   if(group.filter(([,b])=>good(b)).length<group.filter(([a])=>good(a)).length)reasons.add(name+' accuracy fell for '+(group[0][0].poseName||'pose '+pose));
   // Beyond the specified envelope, protect the starting pose's passage up to the target.
   const floor=minPass*group.length;
   const required=i?Math.min(floor,group.filter(([a])=>a.status==='delivered').length):floor;
   if(group.filter(([,b])=>b.status==='delivered').length+1e-9<required)reasons.add(name+' passage below minimum');
  }
  return {name,seed,maxOffset,maxYaw,n:rows.length,before,after,delivered};
 });
 // Conservative screening margin for discordant pairs, not a confidence guarantee.
 if(wins<=losses||wins-losses<2*Math.sqrt(wins+losses))reasons.add('too little paired improvement');
 return {passageBudget,promote:!reasons.size,reasons:[...reasons],wins,losses,banks:summaries};
}

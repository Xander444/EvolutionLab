// Cylindrical tank, one axis of excitation. Lengths in mm, time in s, volumes in mL.


export const fluidLid={width:9,depth:4,vent:2,gap:4,over:7.5};
export const fluidCup={diameter:90,height:100,freeboard:10,frequency:2.1,acceleration:3,
 damping:.09,angle:48,duration:5,cd:.62,inletCd:.55,target:12,tolerance:2};
export const fluidBounds={
 width:[6,15,.5],depth:[2,6,.5],vent:[1,4,.1],gap:[1.5,6,.5],over:[2,10,.5],
 diameter:[75,120,1],height:[60,200,1],freeboard:[2,55,1],frequency:[.5,5,.05],
 acceleration:[0,7,.1],damping:[.03,.4,.01],angle:[0,65,1],duration:[1,12,.5],
 cd:[.3,.95,.01],inletCd:[.3,.95,.01],target:[4,22,.5],tolerance:[.5,20,.5]
};
export const fluidMotions={walk:'Walking',sine:'Steady shaking',brake:'Sudden stop',sip:'Pour / sip',still:'At rest',recorded:'Recorded motion'};
export const fluidBudgets={pilot:[10,6,4,12],standard:[18,16,10,30],extensive:[32,36,24,80]};

export function fluidCheck(values,defaults){
 const out={};
 for(const k of Object.keys(defaults)){
  const v=values?.[k],[lo,hi,step]=fluidBounds[k];
  if(!Number.isFinite(v)||v<lo||v>hi||Math.abs((v-lo)/step-Math.round((v-lo)/step))>1e-6)
   throw Error(k+' must be '+lo+'–'+hi+' in steps of '+step+'.');
  out[k]=v;
 }
 return out;
}
export function fluidRecord(rows){
 if(!Array.isArray(rows)||rows.length<2||rows.length>20000)throw Error('Use 2–20,000 motion samples.');
 return rows.map((p,i)=>{
  if(!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite)||Math.abs(p[1])>15||
    (i===0?p[0]!==0:p[0]<=rows[i-1][0])||p[0]>30)
   throw Error('Time must start at 0 and increase to at most 30 s. Use lateral acceleration within ±15 m/s².');
  return [p[0],p[1]];
 });
}
export function parseFluidCSV(text){
 const lines=text.trim().split(/\r?\n/);
 if(/^[a-z]/i.test(lines[0]))lines.shift();
 return fluidRecord(lines.map(line=>line.split(',').map(v=>v.trim()?Number(v):NaN)));
}
export function fluidSetup(input){
 if(input?.format!=='fluid-lab-1'||!Object.hasOwn(fluidMotions,input.motion)||
  !Object.hasOwn(fluidBudgets,input.budget)||!Number.isInteger(input.seed)||input.seed<0||input.seed>4294967295||
  typeof input.guard!=='boolean'||!Array.isArray(input.locks)||input.locks.some(k=>!Object.hasOwn(fluidLid,k)))throw Error('Invalid fluid experiment or seed.');
 const cup=fluidCheck(input.cup,fluidCup),lid=fluidCheck(input.lid,fluidLid);
 const record=input.record==null?null:fluidRecord(input.record);
 if(input.motion==='recorded'&&!record)throw Error('Load a motion CSV first.');
 if(!fluidFits(cup,lid,input.guard))throw Error('Guard reaches the cup wall. Reduce its width or increase bore.');
 return {format:'fluid-lab-1',cup,lid,record,motion:input.motion,guard:input.guard,seed:input.seed,budget:input.budget,locks:[...input.locks]};
}
export function fluidFits(c,g,guard){
 const r=c.diameter/2;
 return !guard||Math.hypot(r-11+5.7,g.width/2+g.over)<=r-.5;
}
const waveRoots=[1.8411837813,5.3314427735,8.5363163663];
const gravityMM=9810;
export function sloshHz(c,root=waveRoots[0]){
 const k=2*root/c.diameter;
 return Math.sqrt(gravityMM*k*Math.tanh(k*(c.height-c.freeboard)))/(2*Math.PI);
}
// J1 power series on |x| <= 8.54, used only while building spatial weights.
function besselOne(x){
 let term=x/2,sum=term;
 for(let n=1;n<26;n++){term*=-x*x/(4*n*(n+1));sum+=term}
 return sum;
}
export function fluidShape(x){
 return waveRoots.map(root=>besselOne(x*root)/besselOne(root));
}
export function fluidSurface(frame,x,shape=fluidShape(x)){
 return (frame.level??frame.mean)+frame.slope*x+shape[0]*frame.m0+shape[1]*frame.m1+shape[2]*frame.m2;
}
// Integrate across circular chords using Gauss-Chebyshev quadrature (second kind).
// Each pair of nodes sees equal and opposite displacement. Redistribute liquid
// displaced by the lid or bottom by solving for the surface pressure datum.
const pairs=12;
const slices=Array.from({length:pairs},(_,i)=>{
 const phi=(i+1)*Math.PI/(2*pairs+1),x=Math.cos(phi);
 return {x,shape:fluidShape(x),weight:2*Math.sin(phi)**2/(2*pairs+1)};
});
function pressureLevel(offsets,i,height,mean,previous){
 const start=i*(pairs+1),peak=offsets[start+pairs];
 if(peak<=Math.min(mean,height-mean))return mean;
 let low=-peak,high=height+peak,level=Math.min(high,Math.max(low,previous));
 for(let pass=0;pass<24;pass++){
  let vol=0,area=0;
  for(let j=0;j<pairs;j++){
   const d=offsets[start+j],w=slices[j].weight;
   const a=level+d,b=level-d;
   if(a>=height)vol+=height*w;
   else if(a>0){vol+=a*w;area+=w}
   if(b>=height)vol+=height*w;
   else if(b>0){vol+=b*w;area+=w}
  }
  if(Math.abs(mean-vol)<1e-7)return level;
  if(vol>mean)high=level;else low=level;
  const next=level+(mean-vol)/area;
  level=next>low&&next<high?next:(low+high)/2;
 }
 return level;
}
// Prepare forcing once for all designs in a paired trial. The vertical modes
// use the starting depth. The slow pour uses quasi-static tilt separately.
export function fluidWave(c,motion,record=null,hz=240){
 if(!Object.hasOwn(fluidMotions,motion))throw Error('Choose a motion.');
 if(motion==='recorded')record=fluidRecord(record);
 const duration=motion==='recorded'?record.at(-1)[0]:c.duration;
 const n=Math.ceil(duration*hz),dt=duration/n,r=c.diameter/2;
 const modes=waveRoots.map(root=>({a:0,v:0,w:2*Math.PI*sloshHz(c,root),weight:2/(root*root-1)}));
 const port=fluidShape(1-11/r),back=fluidShape(-.6);
 const data=new Float64Array((n+1)*9);
 const offsets=new Float64Array((n+1)*(pairs+1));
 let j=0;
 for(let i=0;i<=n;i++){
  const t=i*dt,p=t/duration,phase=t*2*Math.PI*c.frequency;
  let acc=0,theta=0;
  if(motion==='walk')acc=c.acceleration*(Math.sin(phase)+.22*Math.sin(2*phase+.3)+.09*Math.sin(phase*.67))*Math.min(1,t*4);
  if(motion==='sine')acc=c.acceleration*Math.sin(phase);
  if(motion==='brake')acc=t<.24?c.acceleration*Math.sin(Math.PI*t/.24):0;
  if(motion==='sip')theta=c.angle*Math.PI/180*(.5-.5*Math.cos(Math.PI*Math.min(1,4*p,4*(1-p))));
  if(motion==='recorded'){
   while(j<record.length-2&&t>record[j+1][0])j++;
   const [a,b]=record[j],[d,e]=record[j+1];
   acc=b+(e-b)*(t-a)/(d-a);
  }
  const slope=r*Math.tan(theta),k=i*9;
  let front=slope* (1-11/r),rear=-.6*slope;
  for(let s=0;s<3;s++){
   const m=modes[s];
   if(i){
    const target=-acc*r/9.81*m.weight;
    m.v+=dt*(m.w*m.w*(target-m.a)-2*c.damping*m.w*m.v);
    m.a+=dt*m.v;
   }
   data[k+s]=m.a;
   front+=port[s]*m.a;rear+=back[s]*m.a;
  }
  const start=i*(pairs+1);
  for(let b=0;b<pairs;b++){
   const {x,shape}=slices[b];
   const d=x*slope+data[k]*shape[0]+data[k+1]*shape[1]+data[k+2]*shape[2];
   offsets[start+b]=d;offsets[start+pairs]=Math.max(offsets[start+pairs],Math.abs(d));
  }
  data[k+3]=front;data[k+4]=rear;data[k+5]=Math.cos(theta);
  data[k+6]=slope;data[k+7]=acc;data[k+8]=theta;
 }
 return {c,motion,n,dt,data,offsets,duration};
}
// Series pressure losses across the liquid and air paths, plus fluid inertia.
// With Q in mL/s and A in mm², Q/A is in m/s. Head in mm gives 0.01962*h.
function fluidPaths(c,g,guard,inletFraction=1,airFraction=1){
 const slot=g.width*g.depth-(1-Math.PI/4)*g.depth*g.depth;
 const vent=Math.PI*g.vent*g.vent*airFraction/4;
 const inlet=18*g.gap*inletFraction;
 const liquid=1/(c.cd*slot)**2+(guard?1/(c.inletCd*inlet)**2:0);
 return {
  loss:liquid+.0012/(c.cd*vent)**2,
  inertia:.001*(1.6/slot+(guard?(g.over+g.width/4)/inlet:0)),
  reverse:1/(c.cd*vent)**2+.0012*liquid,
  ventInertia:.001*1.6/vent
 };
}
export function fluidBench(c,g,guard){
 const rate=(inlet,air)=>Math.sqrt(.4905/fluidPaths(c,g,guard,inlet,air).loss);
 return {flow:rate(1,1),half:rate(1,.5),one:rate(.5,1)};
}
function fluidStep(head,last,resistance,inertiaDt){
 if(head<=0)return 0;
 // Positive solution of the implicit Euler momentum balance.
 const force=.01962*head+2*inertiaDt*last;
 return force/(Math.sqrt(inertiaDt*inertiaDt+resistance*force)+inertiaDt);
}
export function runFluid(wave,g,guard,trace=false){
 const {c,n,dt,data}=wave,area=Math.PI*c.diameter**2/4;
 const paths=fluidPaths(c,g,guard);
 const initial=area*(c.height-c.freeboard)/1000,frames=[];
 let level=c.height-c.freeboard,left=initial,out=0,vent=0,peak=0,q=0,v=0,peakIndex=0,extreme=false;
 const a=paths.inertia/dt,b=paths.ventInertia/dt;
 for(let i=0;i<=n;i++){
  const k=i*9,mean=left*1000/area;
  level=pressureLevel(wave.offsets,i,c.height,mean,level);
  if(i&&left>0){
   q=fluidStep((level+data[k+3]-c.height)*data[k+5],q,paths.loss,a);
   v=fluidStep((level+data[k+4]-c.height)*data[k+5],v,paths.reverse,b);
   if((q+v)*dt>left){const scale=left/((q+v)*dt);q*=scale;v*=scale}
   out+=dt*q;vent+=dt*v;left=Math.max(0,initial-out-vent);
   if(q+v>peak){peak=q+v;peakIndex=i}
  }
  const rim=Math.abs(data[k]+data[k+1]+data[k+2]+data[k+6]);
  if(rim>mean||rim>c.diameter*.5&&wave.motion!=='sip')extreme=true;
  if(left===0){q=v=0;level=-wave.offsets[i*(pairs+1)+pairs]}
  if(trace)frames.push({t:i*dt,level:pressureLevel(wave.offsets,i,c.height,left*1000/area,level),mean:left*1000/area,m0:data[k],m1:data[k+1],m2:data[k+2],
   slope:data[k+6],acc:data[k+7],angle:data[k+8]*180/Math.PI,flow:q,ventFlow:v,out,vent,left});
 }
 return {initial,left,out,vent,total:out+vent,peak,peakIndex,extreme,frames};
}

export function fluidTraceCSV(run){
 const columns=['t','acc','angle','flow','ventFlow','out','vent','left','mean','level'];
 return ['time_s,accel_m_s2,tilt_deg,slot_ml_s,vent_ml_s,slot_ml,vent_ml,remaining_ml,mean_depth_mm,pressure_datum_mm',
  ...run.frames.map(frame=>columns.map(k=>frame[k].toFixed(7)).join(','))].join('\n');
}
export function fluidCAD(input){
 const {cup,lid,guard}=fluidSetup(input);
 // A test coupon that sits on a cylindrical bore, with no snap or seal.
 return `// Evolution Lab | cold-water fixture, mm. Clamp to rim before testing.
// No seal or retention. Check the bore and print clearance.
$fn=96;
r=${cup.diameter}/2;
w=${lid.width}; d=${lid.depth}; vent=${lid.vent}; gap=${lid.gap}; over=${lid.over};
guard=${guard};
span=w+2*over;
union(){
 difference(){
  cylinder(r=r+4,h=1.6);
  translate([0,.6*r,-1]) cylinder(d=vent,h=4);
  hull() for(side=[-1,1])
   translate([side*(w-d)/2,11-r,-1]) cylinder(d=d,h=4);
 }
 if(guard) translate([0,11-r,0]){
  translate([0,0,-gap-.6]) cube([span,11.4,1.2],center=true);
  for(side=[-1,1]) translate([0,side*5.1,-gap/2]) cube([span,1.2,gap],center=true);
 }
}`;
}

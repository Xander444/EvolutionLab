import {convexHull,parseOutline,stepSolid} from './objects.js';
import {designPoints} from './transport.js';

export function stepGeometry(parts,axes='XYZ',flip=false,invert=false){
 if(!parts.length||!/^(XYZ|YXZ|XZY|YZX|ZXY|ZYX)$/.test(axes))throw Error('Select a body and its axes.');
 const order=[...axes].map(k=>'XYZ'.indexOf(k));
 // Preserve handedness when changing the travel and vertical directions.
 const parity=['XYZ','YZX','ZXY'].includes(axes)?1:-1;
 const signs=[flip?-1:1,parity*(flip?-1:1)*(invert?-1:1),invert?-1:1];
 const lo=[Infinity,Infinity,Infinity],hi=lo.map(x=>-x);
 const meshes=parts.map(({vertices,indices})=>{
  const v=new Float64Array(vertices.length);
  for(let i=0;i<v.length;i+=3)for(let j=0;j<3;j++){
   const x=vertices[i+order[j]]*signs[j];
   lo[j]=Math.min(lo[j],x);hi[j]=Math.max(hi[j],x);v[i+j]=x;
  }
  return {v,indices};
 });
 const size=hi.map((x,j)=>x-lo[j]);
 if(!size.every(Number.isFinite)||Math.max(...size)<.001)throw Error('No measurable extent in this selection.');
 return {meshes,lo,hi,size};
}
function stepVertices(mesh){
 const unique=new Map();
 for(let i=0;i<mesh.v.length;i+=3){
  const p=[mesh.v[i],mesh.v[i+1],mesh.v[i+2]];
  unique.set(p.join(','),p);
 }
 return [...unique.values()];
}
// Limit the collider size using directional support points. Preserve all
// vertices on small parts and keep disconnected mesh bodies separate.
function stepSupport(points,n){
 if(points.length<=n)return points;
 const keep=new Set();
 for(let i=0;i<n;i++){
  const h=1-2*(i+.5)/n,r=Math.sqrt(1-h*h),a=i*2.39996323;
  const d=i<6?[+(i>>1===0),+(i>>1===1),+(i>>1===2)].map(x=>x*(i%2?1:-1)):[r*Math.cos(a),r*Math.sin(a),h];
  let best=-Infinity,point;
  for(const p of points){
   const score=p[0]*d[0]+p[1]*d[1]+p[2]*d[2];
   if(score>best){best=score;point=p}
  }
  keep.add(point);
 }
 return [...keep];
}
export function stepMover(geo,name){
 const {size:[length,width,height],lo,meshes}=geo;
 if(length<5||length>400||width<5||width>300||height>500)
  throw Error('Choose axes with length 5–400 mm, width 5–300 mm and height up to 500 mm.');
 if(meshes.length>48)throw Error('Select at most 48 moving bodies.');
 const hulls=[],outline=[];
 for(const mesh of meshes){
  if(mesh.v.length>1800000)throw Error('Simplify the moving part before building a convex collider.');
  const points=stepVertices(mesh).map(p=>p.map((v,k)=>v-lo[k]));
  const sample=stepSupport(points,192);
  for(const [x,y] of sample)outline.push([x,y]);
  const body=sample.map(([x,y,z])=>[(y-width/2)/100,z/100,(x-length/2)/100]);
  if(!stepSolid(body))throw Error('A selected body is flat. Choose solid STEP bodies for 3D.');
  hulls.push(body);
 }
 const h=convexHull(outline);
 const polygon=parseOutline(h.length>256?Array.from({length:256},(_,i)=>h[Math.floor(i*h.length/256)]):h);
 return {name:name.slice(0,60),kind:'step',scale:100,contact:'full',length,width,height,hulls,polygon,endAName:'Front',endBName:'Back'};
}
function stepTriangles(geo,fn){
 for(const {v,indices} of geo.meshes)for(let i=0;i<indices.length;i+=3)
  fn(v,indices[i]*3,indices[i+1]*3,indices[i+2]*3);
}
// Find the connected boundary loops of horizontal faces at a given level.
function stepLoops(geo,z){
 const edges=new Map(),points=new Map();
 stepTriangles(geo,(v,a,b,c)=>{
  if([a,b,c].some(i=>Math.abs(v[i+2]-z)>.002))return;
  const tri=[a,b,c].map(i=>{
   const q=[v[i],v[i+1]],k=q.map(x=>x.toFixed(4)).join(',');
   points.set(k,q);return k;
  });
  for(let i=0;i<3;i++){
   const pair=[tri[i],tri[(i+1)%3]].sort(),key=pair.join('/');
   if(edges.has(key))edges.delete(key);else edges.set(key,pair);
  }
 });
 const links=new Map();
 for(const edge of edges.values())for(const p of edge){
  if(!links.has(p))links.set(p,new Set());
  for(const v of edge)links.get(p).add(v);
 }
 const boxes=[];
 while(links.size){
  const todo=[links.keys().next().value];
  let a=Infinity,b=-Infinity,c=Infinity,d=-Infinity;
  while(todo.length){
   const p=todo.pop();if(!links.has(p))continue;
   const [x,y]=points.get(p);
   a=Math.min(a,x);b=Math.max(b,x);c=Math.min(c,y);d=Math.max(d,y);
   for(const next of links.get(p))todo.push(next);
   links.delete(p);
  }
  if(b-a>.01&&d-c>.01)boxes.push([b-a,d-c]);
 }
 return boxes.sort((a,b)=>b[0]*b[1]-a[0]*a[1]);
}
export function stepFluid(geo,role,lid){
 const {size:[x,y,z]}=geo;
 if(role==='slot')return {width:Math.max(x,y),depth:Math.min(x,y)};
 if(role==='vent')return {vent:(x+y)/2};
 const top=stepLoops(geo,geo.hi[2]);
 if(role==='cup'){
  if(!top[1]||Math.abs(top[1][0]-top[1][1])>1)throw Error('No circular bore on top. Orient the rim upward or assign dimensions individually.');
  return {diameter:(top[1][0]+top[1][1])/2,height:z};
 }
 const values={};
 if(role==='lid'){
  const holes=top.slice(1).map(([a,b])=>[Math.max(a,b),Math.min(a,b)]);
  const slot=holes.find(([w,d])=>w>=5.9&&w<=15.2&&d>=1.9&&d<=6.1);
  const vent=holes.find(([w,d])=>w<=4.1&&Math.abs(w-d)<.15);
  if(!slot||!vent)throw Error('No matching slot and vent on the top face. Check orientation or assign individual dimensions.');
  Object.assign(values,{width:slot[0],depth:slot[1],vent:vent[0]});
 }
 const levels=new Set();
 stepTriangles(geo,(v,a,b,c)=>{
  const h=v[a+2];
  if(Math.abs(h-v[b+2])<.001&&Math.abs(h-v[c+2])<.001)levels.add(+h.toFixed(3));
 });
 const sorted=[...levels].sort((a,b)=>a-b);
 if(sorted.length>256)throw Error('Too many planar faces. Map individual dimensions.');
 // A retaining skirt may extend below the actual guard. Look for its
 // rectangular lower face independently of the lowest annular face.
 const base=role==='guard'?0:sorted.findIndex(h=>stepLoops(geo,h).some(([a,b])=>
  Math.max(a,b)>values.width+3&&Math.max(a,b)<40&&Math.abs(Math.min(a,b)-11.4)<1));
 if(base>=0){
  const span=role==='guard'?Math.max(x,y):Math.max(...stepLoops(geo,sorted[base]).find(([a,b])=>
   Math.max(a,b)>values.width+3&&Math.max(a,b)<40&&Math.abs(Math.min(a,b)-11.4)<1));
  if(sorted.length-base<(role==='guard'?3:4))throw Error('No flat channel found. Map its clear gap and overhang separately.');
  values.over=(span-(values.width??lid.width))/2;
  values.gap=sorted[base+2]-sorted[base+1];
  values.guard=true;
 }else values.guard=false;
 return values;
}
// Sample the innermost projected face along the travel axis, then fit the
// same curve families and control stations used by the live guide editor.
export function stepGuide(geo,role,current){
 const {lo,hi,size}=geo,pair=role==='pair',N=300;
 const sides=pair?['left','right']:[role];
 const mid=pair?(lo[1]+hi[1])/2:0;
 const raw={left:Array(N+1).fill(Infinity),right:Array(N+1).fill(Infinity)};
 if(size[0]<10||size[1]<.1)throw Error('Align travel along the first axis and gap along the second.');
 const cut=(v,a,b)=>{
  if(v[a]>v[b])[a,b]=[b,a];
  if(v[b]-v[a]<1e-8)return;
  const start=Math.max(0,Math.ceil((v[a]-lo[0])*N/size[0]-1e-7)),end=Math.min(N,Math.floor((v[b]-lo[0])*N/size[0]+1e-7));
  for(let j=start;j<=end;j++){
   const t=(lo[0]+size[0]*j/N-v[a])/(v[b]-v[a]);
   const y=v[a+1]+t*(v[b+1]-v[a+1])-mid;
   for(const side of sides){
    const d=side==='left'?-y:y;
    if(!pair||d>0)raw[side][j]=Math.min(raw[side][j],d);
   }
  }
 };
 stepTriangles(geo,(v,a,b,c)=>{cut(v,a,b);cut(v,b,c);cut(v,c,a)});
 for(const side of sides){
  const points=raw[side];
  if(!points.every(Number.isFinite))throw Error('The selection must span the full guide length. Choose both walls or one wall at a time.');
  if(!pair){
   const shift=current.throat/2-points[N];
   raw[side]=points.map(d=>d+shift);
  }
 }
 const first=sides[0],sample=(i)=>pair?raw.left[i]+raw.right[i]:2*raw[first][i];
 // Ignore the short bevel of an offset stock end at the inlet.
 let start=0;
 while(start<N*.07&&sample(start)-sample(start+1)>size[0]*3/N)start++;
 const throat=sample(N),mouth=sample(start);
 if(mouth<=throat+30)throw Error('Entry must exceed exit by 30 mm. Reverse travel or select a different wall.');
 let stop=N;
 while(stop>start&&Math.abs(sample(stop-1)-throat)<.00001)stop--;
 if(stop<=start||stop===N)throw Error('Expected a converging profile with a straight exit.');
 const scale=size[0]/N;
 const fit={...current,mouth,throat,taper:(stop-start)*scale,sleeve:(N-stop)*scale};
 for(const side of sides)for(let i=1;i<=4;i++)fit[side+i]=0;
 delete fit.mirrorWalls;
 function at(path,x){
  let j=1;while(j<path.length-1&&path[j][0]<x)j++;
  const [a,b]=path[j-1],[d,e]=path[j];return b+(x-a)*(e-b)/(d-a);
 }
 const candidates=(pair?[0,1,2]:[current.curve]).map(curve=>{
  const g={...fit,curve},initial=designPoints(g);
  for(const side of sides)for(let j=1;j<=4;j++){
   const i=start+(stop-start)*j/5,k=Math.floor(i);
   g[side+j]=raw[side][k]+(i-k)*(raw[side][k+1]-raw[side][k])-at(initial[side],g.taper*j/5);
  }
  const path=designPoints(g);
  let error=0;
  for(const side of sides)for(let i=start;i<=N;i++)
   error=Math.max(error,Math.abs(at(path[side],(i-start)*scale)-raw[side][i]));
  return {genes:g,error};
 });
 const result=candidates.sort((a,b)=>a.error-b.error)[0];
 let maxExit=-Infinity,minExit=Infinity;
 for(const {v} of geo.meshes)for(let i=0;i<v.length;i+=3)if(Math.abs(v[i]-hi[0])<.01){
  maxExit=Math.max(maxExit,v[i+1]);minExit=Math.min(minExit,v[i+1]);
 }
 const stock=pair?(maxExit-minExit-throat)/2:maxExit-minExit;
 return {...result,height:size[2],stock};
}

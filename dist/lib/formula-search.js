import {dyadicPosition} from './core.js';
// Strict formula refinement. All samples, including finite differences and
// rejected repairs, use ordinary population slots and the engine's cache.
const innerProduct=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
const maxAbs=a=>Math.max(...a.map(Math.abs));

// Solve H step = -gradient by Cholesky when the local quadratic is convex.
// An indefinite, flat or badly scaled model falls back to steepest descent.
function descent(h,g){
 const n=g.length,L=h.map(row=>row.map(()=>0)),d=g.map(x=>-x);
 const scale=maxAbs(h.flat());
 const fallback=()=>{
  // If curvature is positive along the gradient, use the one-dimensional
  // quadratic minimum. A fixed step can jump over a narrow valley.
  const curvature=innerProduct(g,h.map(row=>innerProduct(row,g)));
  const limit=.25/(maxAbs(g)||1);
  const step=curvature>0?Math.min(limit,innerProduct(g,g)/curvature):limit;
  return g.map(x=>-x*step);
 };
 if(scale<1e-4*maxAbs(g))return fallback();
 for(let i=0;i<n;i++){
  for(let j=0;j<=i;j++){
   let t=h[i][j];
   for(let k=0;k<j;k++)t-=L[i][k]*L[j][k];
   if(i===j&&!(t>scale*1e-10))return fallback();
   L[i][j]=i===j?Math.sqrt(t):t/L[j][j];
  }
  for(let k=0;k<i;k++)d[i]-=L[i][k]*d[k];
  d[i]/=L[i][i];
 }
 for(let i=n-1;i>=0;i--){
  for(let k=i+1;k<n;k++)d[i]-=L[k][i]*d[k];
  d[i]/=L[i][i];
 }
 if(!d.every(Number.isFinite))return fallback();
 const divisor=Math.max(1,2*maxAbs(d));
 return d.map(x=>x/divisor);
}

// Sequential projection onto local constraint half-spaces, in units of each
// variable's range. A projection is only a proposal. Real constraints decide.
function project(step,normals,residuals,lo,hi){
 const bound=(x,i)=>Math.max(lo[i],Math.min(hi[i],x));
 const d=step.map(bound);
 for(let pass=0;pass<8;pass++){
  let moved=false;
  for(let i=0;i<normals.length;i++){
   const v=normals[i],error=residuals[i]+innerProduct(v,d)+1e-10;
   if(!(error>1e-12))continue;
   const free=v.map((x,k)=>(x>0&&d[k]<=lo[k]||x<0&&d[k]>=hi[k])?0:x);
   const denom=innerProduct(free,free);
   if(!(denom>0))continue;
   for(let k=0;k<d.length;k++)d[k]=bound(d[k]-free[k]*error/denom,k);
   moved=true;
  }
  if(!moved)break;
 }
 return d;
}

function modelStep(dims,base,sample,room){
 const widths=dims.map(d=>d.max-d.min);
 const lo=dims.map((d,i)=>(d.min-base.genes[d.key])/widths[i]);
 const hi=lo.map(x=>x+1);
 const zero=dims.map(()=>0);
 const point=(offset,origin)=>{
  const genes={...base.genes};
  dims.forEach((d,i)=>genes[d.key]+=widths[i]*offset[i]);
  return sample(genes,origin);
 };
 const start=base.result;
 const usable=r=>r?.rank[0]!==2&&Number.isFinite(r?.rank[2])&&r.residuals?.length===start.residuals.length;
 const H=dims.map(()=>zero.slice()),g=zero.slice(),normals=start.residuals.map(()=>zero.slice());
 const axes=[];
 for(const [i,d] of dims.entries()){
  // One-sided differences at bounds. Integer variables move a whole step.
  const a=(d.integer?1/widths[i]:1e-5)*(hi[i]>=-lo[i]?1:-1);
  const b=-a>=lo[i]-1e-12&&-a<=hi[i]+1e-12?-a:2*a;
  const delta=zero.slice();
  delta[i]=a;
  const first=point(delta,'slope probe');
  if(!usable(first))return;
  delta[i]=b;
  const second=b>=lo[i]-1e-12&&b<=hi[i]+1e-12?point(delta,'slope probe'):null;
  if(second&&!usable(second))return;
  function diff(f){
   const da=(f(first)-f(start))/a;
   const curvature=second?2*(da-(f(second)-f(start))/b)/(a-b):0;
   return [da-a*curvature/2,curvature];
  }
  [g[i],H[i][i]]=diff(r=>r.rank[2]);
  for(let j=0;j<normals.length;j++)normals[j][i]=diff(r=>r.residuals[j])[0];
  axes.push({a,first});
 }
 if(start.viable){
  for(let i=0;i<dims.length;i++)for(let j=0;j<i;j++){
   const delta=zero.slice(),x=axes[i],y=axes[j];
   delta[i]=x.a;delta[j]=y.a;
   const both=point(delta,'coupling probe');
   if(!usable(both))return;
   H[i][j]=H[j][i]=((both.rank[2]-x.first.rank[2])-(y.first.rank[2]-start.rank[2]))/(x.a*y.a);
  }
 }
 if(![...g,...H.flat(),...normals.flat()].every(Number.isFinite))return;
 const direction=start.viable?descent(H,g):zero;
 for(let scale=1;scale>=1/32&&room();scale/=2){
  const d=project(direction.map(x=>x*scale),normals,start.residuals,lo,hi);
  if(!d.every(Number.isFinite)||maxAbs(d)<1e-13)break;
  const trial=point(d,start.viable?'local refinement':'constraint repair');
  if(!usable(trial))break;
  if(trial.viable&&(!start.viable||trial.rank[2]<start.rank[2]))break;
  if(!trial.viable&&room()){
   // Correct curvature missed by the linearized constraints.
   // Aim slightly inside a curved boundary to avoid repeated near misses.
   const errors=trial.residuals.map((v,i)=>v+.05*Math.max(0,v)-innerProduct(normals[i],d));
   const correction=project(d,normals,errors,lo,hi);
   if(!correction.every(Number.isFinite))break;
   const fixed=point(correction,'constraint repair');
   if(fixed?.viable&&(!start.viable||fixed.rank[2]<start.rank[2]))break;
  }
  if(!start.viable)break;
 }
}

export function refineFormula(defs,base,iteration,stagnation,budget,probe){
 const free=defs.filter(d=>!d.categorical&&d.max>d.min);
 if(!free.length||budget<1)return;
 const axis=free[iteration%free.length];
 const full=2*free.length+free.length*(free.length-1)/2+1;
 const sweep=Math.min(5,Math.floor(budget/3),full<=budget?budget-full:budget);
 const round=Math.floor(iteration/free.length);
 let remaining=budget-sweep;
 // Rotate a block for high-dimensional tasks. Fit all axial and mixed
 // differences plus at least one actual step into this generation.
 let n=0;
 while(n<free.length&&2*(n+1)+(n+1)*n/2+1<=remaining)n++;
 // An unchanged centre would repeat exactly the same full model. Probe
 // displacements relative to it instead, leaving the global scan in place.
 if(stagnation>1&&n===free.length&&base.result.viable){
  for(let i=0;i<remaining;i++){
   const k=(stagnation-2)*remaining+i,d=free[k%free.length];
   const offset=dyadicPosition(2+Math.floor(k/free.length))-.5;
   probe({...base.genes,[d.key]:base.genes[d.key]+offset*(d.max-d.min)},'offset scan');
  }
 }else if(n&&base.result.residuals&&base.result.rank[0]!==2){
  const dims=Array.from({length:n},(_,i)=>free[(iteration+i)%free.length]);
  modelStep(dims,base,(genes,origin)=>remaining-- > 0?probe(genes,origin):null,()=>remaining>0);
 }
 for(let i=0;i<sweep;i++){
  const k=round*sweep+i;
  const u=k<2?k:dyadicPosition(k-1);
  probe({...base.genes,[axis.key]:axis.min+u*(axis.max-axis.min)},'coordinate scan');
 }
}

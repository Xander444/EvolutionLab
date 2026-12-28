import {Evolution,clamp,rng} from './core.js';
import {fluidBounds,fluidLid,fluidWave,fluidBench,runFluid,fluidFits,fluidSetup,fluidBudgets} from './fluid.js';

export function fluidCases(setup,count,test=false){
 return Array.from(fluidWaves(setup,count,test));
}
export function fluidTrialWaves(setup,count,selected=false){
 if(count===1)return [fluidWave(setup.cup,setup.motion,setup.record)];
 return fluidWaves(setup,count,true,selected,0x4daf6082);
}
function* fluidWaves(setup,count,test=false,selected=false,salt=test?0x21874a1b:0x87b02d1d){
 const r=rng((setup.seed^salt)>>>0);
 for(let i=0;i<count;i++){
  const c={...setup.cup};
  let motion=setup.motion;
  if(motion==='sip'||motion==='still')motion='walk';
  if(test||i>0){
   c.freeboard=clamp(c.freeboard+(r()-.65)*10,2,c.height-5);
   c.frequency=clamp(c.frequency*(.8+.4*r()),.5,5);
   c.damping=clamp(c.damping*(.7+.6*r()),.03,.4);
   c.acceleration=clamp(c.acceleration*(.8+.65*r()),0,7);
   c.cd=clamp(c.cd*(.9+.2*r()),.3,.95);
   c.inletCd=clamp(c.inletCd*(.8+.4*r()),.3,.95);
   if(i%4===1)motion='brake';
   if(i%4===2)motion='sine';
   if(i%4===3)motion='walk';
  }
  yield fluidWave(c,selected?setup.motion:motion,setup.record);
 }
}
export function fluidScore(setup,g,cases,details=false){
 const {cup,guard}=setup,bench=fluidBench(cup,g,guard);
 const {flow,half,one}=bench,t=cup.target;
 const shortfall=Math.max(0,Math.abs(flow-t)-t*cup.tolerance/100)+
  Math.max(0,.75*t-Math.min(one,half));
 const margin=guard?Math.max(0,Math.sqrt(3)*g.gap+.5-g.over):0;
 const fits=fluidFits(cup,g,guard);
 const violation=shortfall/t+margin/10+(fits?0:1);
 const rows=[];
 const spills=cases.map(w=>{
  const run=runFluid(w,g,guard);
  if(details)rows.push({motion:w.motion,cup:w.c,spill:run.total,vent:run.vent,peak:run.peak,extreme:run.extreme});
  return run.total;
 }).sort((a,b)=>a-b);
 const mean=spills.reduce((s,x)=>s+x,0)/spills.length,worst=spills.at(-1);
 const score=.75*mean+.25*worst+.25*(flow-t)**2;
 return {rows,rank:[violation>1e-8?1:0,violation,score],viable:violation<=1e-8,
  metrics:{mean,worst,score,...bench},reason:!fits?'Guard outside cup':margin>0?'Short guard':shortfall>0?'Outside flow limits':'Within limits'};
}
export function fluidSearch(input,progress=()=>{}){
 const setup=fluidSetup(input);
 const [population,generations,trainN,testN]=fluidBudgets[setup.budget];
 const locked=k=>setup.locks.includes(k)||!setup.guard&&['over','gap'].includes(k);
 const genes=Object.keys(fluidLid).map(key=>{
  const [min,max]=fluidBounds[key],fixed=setup.lid[key];
  return {key,min:locked(key)?fixed:min,max:locked(key)?fixed:max};
 });
 if(genes.every(d=>d.min===d.max))throw Error('Unlock a dimension before evolving.');
 const cases=fluidCases(setup,trainN);
 const task={id:'fluid',version:1,genes,seed:setup.lid,
  repair(g){
   for(const k of Object.keys(fluidLid)){
    const step=fluidBounds[k][2];
    g[k]=Number((Math.round(g[k]/step)*step).toFixed(2));
   }
   if(setup.guard&&g.gap*Math.sqrt(3)+.5>g.over){
    if(!locked('over'))g.over=Math.min(10,Math.ceil((g.gap*Math.sqrt(3)+.5)*2)/2);
    if(!locked('gap'))g.gap=Math.max(1.5,Math.min(g.gap,Math.floor((g.over-.5)*2/Math.sqrt(3))/2));
   }
   return g;
  },
  evaluate:g=>fluidScore(setup,g,cases)};
 const e=new Evolution(task,{population,generations,seed:setup.seed,adaptive:2});
 for(let n=1;n<=generations;n++){
  for(let i=0;i<population;i++)e.evaluateOne(i);
  e.finishGeneration();
  progress({n,generations,evaluations:e.evaluations,score:e.archive.result.metrics.score,viable:e.archive.result.viable});
  if(n<generations)e.breed();
 }
 const g=e.archive.genes,tests=fluidCases(setup,testN,true);
 const base=fluidScore(setup,setup.lid,tests,true),candidate=fluidScore(setup,g,tests,true);
 const improved=candidate.viable&&(!base.viable||candidate.metrics.score<base.metrics.score-1e-6);
 return {g,trainN,testN,base,candidate,improved,evaluations:e.evaluations,
  history:e.history.map(h=>h.best.result.metrics.score)};
}

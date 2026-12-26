// Run from the repository root with Node 24. Only the evaluator sees the task
// spec. Targets and tolerances stay in the test harness.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {Evolution,randomGenes,rng} from '../dist/lib/core.js';
import {createFormulaTask} from '../dist/lib/expressions.js';
import {createObject} from '../dist/lib/objects.js';
import {createTransportTask,defaultTransport,makeCases,railSegments,simulate} from '../dist/lib/transport.js';
import tests from '../tests/design-cases.json' with {type:'json'};
import base from '../dist/data/object.json' with {type:'json'};

const extra=process.argv.includes('--fresh');
const times=[],rows=[],failed=[];
const count=extra?100:20,first=extra?20001:1;
const start=performance.now();

function evolve(task,seed,population,generations){
 const e=new Evolution(task,{seed,population,generations,adaptive:2});
 for(let i=0;i<generations;i++){
  if(i)e.breed();
  assert.equal(e.population.length,population);
  e.population.forEach((_,j)=>e.evaluateOne(j));
  e.finishGeneration();
 }
 assert.ok(e.evaluations<=population*generations);
 return e;
}

function formulas(generations){
 for(const {spec,id,target,tol} of tests){
  const task=createFormulaTask(spec),key=spec.objectives[0].metric;
  const gap=r=>r.viable?Math.abs(r.metrics[key]-target):Infinity;
  const pass=g=>target===null?g===Infinity:g<=tol+1e-9;
  let hits=0,randomHits=0;
  const elapsed=[];
  for(let seed=first;seed<first+count;seed++){
   const t=performance.now();
   const e=evolve(task,seed,24,generations);
   elapsed.push(performance.now()-t);
   const result=task.evaluate(e.archive.genes);
   assert.deepEqual(result,e.archive.result);
   assert.notEqual(result.rank[0],2,'Invalid arithmetic in finalist');
   const best=gap(result);
   const random=rng(seed+10000);
   let control=Infinity;
   for(let n=0;n<e.evaluations;n++)control=Math.min(control,gap(task.evaluate(randomGenes(task,random))));
   if(pass(best))hits++;
   else failed.push({id,seed,generations,best});
   if(pass(control))randomHits++;
   rows.push([id,seed,generations,e.evaluations,gap(e.history[0].best.result),gap(e.history[9].best.result),best,control,result.viable,pass(best)]);
  }
  times.push(...elapsed);
  console.log(id,spec.name,'|',generations,'generations |',hits+'/'+count,'| random',randomHits+'/'+count);
 }
}

function guide(){
 const data=createObject(base,{kind:'box',length:120,width:60});
 const bounds={mouth:[220,220],throat:[65,81],taper:[200,200],sleeve:[100,100],curve:[0,0],
  left1:[0,0],left2:[0,0],left3:[0,0],left4:[0,0]};
 const c={...defaultTransport,mirrorWalls:1,maxWidth:220,maxLength:300,throatMin:65,throatMax:81,
  maxYaw:45,maxOffset:40,recoveryMax:0,sizeSpread:1,speedMin:150,speedMax:250,trainingBanks:2,cases:25,strictSearch:1,bounds};
 const design=throat=>({...data.baseline,mirrorWalls:1,mouth:220,throat,taper:200,sleeve:100,curve:0});
 const widths=Array.from({length:17},(_,i)=>65+i);
 const runs=[];
 for(let seed=1;seed<=5;seed++){
  const task=createTransportTask(data,c,seed);
  task.seed=design(81);
  task.genes.find(d=>d.key==='throat').integer=true;
  const t=performance.now();
  const e=evolve(task,seed,6,2);
  const duration=performance.now()-t;
  const w=e.archive.genes.throat;
  const hits=widths.map(x=>task.evaluate(design(x))).map(r=>r.viable?r.metrics.goodFinishes:-1);
  const exact=Math.max(...hits);
  const training=e.archive.result.viable?e.archive.result.metrics.goodFinishes:-1;
  assert.equal(hits[w-65],training);
  if(training!==exact)failed.push({id:15,seed,w,training,exact});
  runs.push({seed,w,training,exact,evaluated:e.evaluations,ms:Math.round(duration)});
 }
 // Freeze every training winner before looking at the common audit set.
 const cases=makeCases(500,987123,c,data);
 const audit=widths.map(w=>{
  const g=design(w),rails=railSegments(g);
  return cases.filter(q=>simulate(g,q,data,{config:c,dt:c.dt,rails}).goodFinish).length;
 });
 for(const run of runs)run.audit=audit[run.w-65];
 console.log('15 Carton guide |',runs.filter(r=>r.training===r.exact).length+'/5 training optima');
 console.table(runs);
 console.log('Audit scores, starting guide',audit.at(-1),'best in grid',Math.max(...audit),'of 500');
 return {widths,audit,runs};
}

for(const n of extra?[40]:[40,160])formulas(n);
const carton=extra?null:guide();
const dir='results/'+(extra?'designs-fresh':'designs');
fs.mkdirSync(dir,{recursive:true});
fs.writeFileSync(dir+'/runs.csv','case,seed,generations,evaluations,first_gap,gen10_gap,final_gap,random_gap,viable,pass\n'+rows.map(r=>r.join(',')).join('\n')+'\n');
if(carton)fs.writeFileSync(dir+'/guide.json',JSON.stringify(carton,null,2)+'\n');
times.sort((a,b)=>a-b);
console.log(rows.length,'formula runs | median',times[Math.floor(times.length*.5)].toFixed(1),'ms | p95',times[Math.floor(times.length*.95)].toFixed(1),'ms');
console.log('Total with controls and audits',((performance.now()-start)/1000).toFixed(2),'seconds. Results in',dir);
if(failed.length){console.error('Missed targets',failed);process.exitCode=1}

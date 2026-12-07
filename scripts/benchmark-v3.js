throw Error('Historical v3 runner: use scripts/benchmark-v4.js for the observed-resting-pose model.');
import fs from 'node:fs';import os from 'node:os';import {performance} from 'node:perf_hooks';
import {createObject} from '../dist/lib/objects.js';import {Evolution} from '../dist/lib/core.js';
import {createTransportTask,defaultTransport,MODEL_VERSION,makeCases,summarize} from '../dist/lib/transport.js';
import {EvaluationPool} from '../dist/lib/pool.js';import {nodeEvaluatorWorker} from './node-workers.js';
const args=Object.fromEntries(process.argv.slice(2).map(x=>{const [k,v]=x.replace(/^--/,'').split('=');return[k,v]}));
const seeds=(args.seeds||'20261203').split(',').map(Number),workers=Number(args.workers||Math.min(4,os.availableParallelism())),concurrent=Number(args.concurrent||1);
if(!Number.isInteger(workers)||workers<1||workers>8||!Number.isInteger(concurrent)||concurrent<1||concurrent>4||workers*concurrent>16||seeds.some(x=>!Number.isInteger(x)))throw Error('Use 1–8 workers/run, 1–4 concurrent runs, at most 16 workers total, and integer seeds.');
const root=new URL('../',import.meta.url),data=createObject(JSON.parse(fs.readFileSync(new URL('dist/data/object.json',root))));
const config={...defaultTransport,cases:Number(args.cases||72),validationCases:Number(args.validation||600)},settings={population:Number(args.population||24),generations:Number(args.generations||20)};
const save=(file,value)=>{fs.mkdirSync(new URL('.',file),{recursive:true});fs.writeFileSync(new URL(file.href+'.tmp'),JSON.stringify(value));fs.renameSync(new URL(file.href+'.tmp'),file)};
const makeSnapshot=e=>({...e.snapshot(),transportConfig:config,taskSpec:null,objectHash:data.geometryKey,objectSpec:data.objectSpec});
async function run(seed){
 const task=createTransportTask(data,config,seed),e=new Evolution(task,{...settings,seed}),pool=new EvaluationPool(nodeEvaluatorWorker,workers),file=new URL(`results/v3-${seed}.json`,root);let elapsed=0;
 if(fs.existsSync(file)&&args.resume!=='false'){const old=JSON.parse(fs.readFileSync(file));if(JSON.stringify(old.transportConfig)!==JSON.stringify(config)||JSON.stringify(old.settings)!==JSON.stringify(e.settings))throw Error('Checkpoint settings differ; choose a new seed or --resume=false');e.restore(old);elapsed=old.elapsedSeconds||0}
 const start=performance.now();
 try{await pool.init({data,config,seed});while(e.history.length<e.settings.generations){if(e.history.at(-1)?.generation===e.generation)e.breed();const jobs=e.evaluationJobs();await pool.map(jobs.map(j=>({type:'evaluate',genes:j.genes})),(r,i)=>jobs[i].indices.forEach(n=>e.acceptEvaluation(n,r)));e.finishGeneration();save(file,{...makeSnapshot(e),elapsedSeconds:elapsed+(performance.now()-start)/1000});if(e.history.length===1||e.history.length%5===0)console.log(JSON.stringify({seed,generation:e.history.length,aligned:e.archive.result.metrics.alignedRate,pass:e.archive.result.metrics.pass,retries:e.archive.result.metrics.recoveryAttempts}));}
 e.archive.result=task.evaluate(e.archive.genes);const genes=e.archive.genes,tests={};
 for(const [name,testConfig,testSeed] of [['unseen',config,386591],['noRecovery',{...config,recoveryMax:0},386591],['fine',{...config,validationCases:120,dt:1/480},478331],['coarse',{...config,validationCases:120},478331]]){
  const vp=new EvaluationPool(nodeEvaluatorWorker,workers);try{await vp.init({data,config:testConfig,seed});const cases=makeCases(testConfig.validationCases,testSeed,testConfig,data),jobs=[];for(let i=0;i<cases.length;i+=12)for(const original of [false,true])jobs.push({type:'cases',genes:original?data.baseline:genes,original,cases:cases.slice(i,i+12),start:i});const output=await vp.map(jobs),rows=[],baseline=[];output.forEach((chunk,i)=>chunk.forEach((row,j)=>(jobs[i].original?baseline:rows)[jobs[i].start+j]=row));const a=summarize(rows,testConfig),b=summarize(baseline,testConfig),useful=r=>r.goodFinish;tests[name]={designID:e.archive.id,genes,seed:testSeed,config:testConfig,cases,rows,baseline,metrics:a,baselineMetrics:b,paired:{wins:rows.filter((r,i)=>r.status==='delivered'&&baseline[i].status!=='delivered').length,losses:rows.filter((r,i)=>r.status!=='delivered'&&baseline[i].status==='delivered').length,accurateWins:rows.filter((r,i)=>useful(r)&&!useful(baseline[i])).length,accurateLosses:rows.filter((r,i)=>!useful(r)&&useful(baseline[i])).length}};}finally{vp.close()}
 }
 const result={model:MODEL_VERSION,seed,settings:e.settings,config,workers,elapsedSeconds:elapsed+(performance.now()-start)/1000,training:e.archive.result.metrics,genes,tests};save(new URL(`dist/data/v3-benchmark-${seed}.json`,root),result);
 if(seed===seeds[0]){save(new URL('dist/data/example-run.json',root),makeSnapshot(e));save(new URL('dist/data/example-validation.json',root),tests.unseen)}
 console.log(JSON.stringify({seed,completed:true,seconds:result.elapsedSeconds,unseen:tests.unseen.metrics,reference:tests.unseen.baselineMetrics}));return result;
 }finally{pool.close()}
}
let next=0;const results=[];await Promise.all(Array.from({length:Math.min(concurrent,seeds.length)},async()=>{while(next<seeds.length){const i=next++;results[i]=await run(seeds[i])}}));
save(new URL('dist/data/v3-benchmark.json',root),{model:MODEL_VERSION,runs:results.map(r=>({...r,tests:Object.fromEntries(Object.entries(r.tests).map(([k,v])=>[k,{metrics:v.metrics,baselineMetrics:v.baselineMetrics,seed:v.seed,config:v.config,paired:v.paired}]))})),note:'Simulation counts. Shared unseen banks across seeds. Not physical reliability or a proven optimum.'});

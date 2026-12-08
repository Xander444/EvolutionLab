// Freeze selection before opening three independent side-balanced holdout banks.
import fs from 'node:fs';
import {createObject} from '../dist/lib/objects.js';
import {Evolution} from '../dist/lib/core.js';
import {defaultTransport,makeCases,summarize,wilson,transportVersion} from '../dist/lib/transport.js';
import {createSimulationTask,prepareSimulation} from '../dist/lib/simulation.js';
import {EvaluationPool} from '../dist/lib/pool.js';
import {nodeEvaluatorWorker} from './node-workers.js';
const data=createObject(JSON.parse(fs.readFileSync('dist/data/object.json'))),config={...defaultTransport,physics3D:1,mirrorWalls:1,cases:100,trainingBanks:2},seed=20261277;
const write=(f,x)=>fs.writeFileSync(f,JSON.stringify(x));
await prepareSimulation(config);
const task=createSimulationTask(data,config,seed),prior=JSON.parse(fs.readFileSync('dist/data/mirror-example-design.json'));
task.seed=task.repair(prior.genes);
const evo=new Evolution(task,{seed,population:12,generations:6,adaptive:1,mutationStrength:.06,mutationRate:.35,immigrants:.15}),pool=new EvaluationPool(nodeEvaluatorWorker,8);
await pool.init({data,config,seed});
try{
 while(evo.history.length<evo.settings.generations){const jobs=evo.evaluationJobs();await pool.map(jobs.map(j=>({type:'evaluate',genes:j.genes})),(r,i)=>jobs[i].indices.forEach(n=>evo.acceptEvaluation(n,r)));evo.finishGeneration();write('dist/data/full3d-example-run.json',{...evo.snapshot(),transportConfig:config,objectHash:data.geometryKey,objectSpec:data.objectSpec,taskSpec:null,trainingCaseCount:task.cases.length});console.log(JSON.stringify({generation:evo.history.length,pass:evo.archive.result.metrics.pass,sides:evo.archive.result.metrics.poseMetrics?.map(p=>[p.name,p.goodFinishes,p.n])}));if(evo.history.length<evo.settings.generations)evo.breed()}
 const genes=evo.archive.genes;write('dist/data/full3d-example-design.json',{format:'evolution-design',version:6,objectSpec:data.objectSpec,task:'transport',genes,transportConfig:config,railBand:[data.railBottom,data.railTop],stock:6,limitations:'Full 3D simulated candidate, not physically calibrated.'});
 const banks=[];
 for(const validationSeed of [904801,904802,904803]){const cases=makeCases(1000,validationSeed,config,data),jobs=[];for(let i=0;i<cases.length;i+=10)for(const original of [false,true])jobs.push({type:'cases',genes:original?data.baseline:genes,original,cases:cases.slice(i,i+10),start:i});const rows=[],baseline=[];let count=0;await pool.map(jobs,(rs,i)=>{rs.forEach((r,j)=>(jobs[i].original?baseline:rows)[jobs[i].start+j]=r);count+=rs.length;if(count%500===0)console.log(JSON.stringify({bank:validationSeed,trials:count,total:2000}))});const metrics=summarize(rows,config),baselineMetrics=summarize(baseline,config);const result={designID:evo.archive.id,genes,seed:validationSeed,config,cases,rows,baseline,metrics,baselineMetrics,interval:wilson(metrics.goodFinishes,metrics.n),paired:{wins:rows.filter((r,i)=>r.status==='delivered'&&baseline[i].status!=='delivered').length,losses:rows.filter((r,i)=>r.status!=='delivered'&&baseline[i].status==='delivered').length,accurateWins:rows.filter((r,i)=>r.goodFinish&&!baseline[i].goodFinish).length,accurateLosses:rows.filter((r,i)=>!r.goodFinish&&baseline[i].goodFinish).length}};write(`dist/data/full3d-validation-${validationSeed}.json`,result);banks.push(result);console.log(JSON.stringify({bank:validationSeed,complete:true,candidate:metrics.poseMetrics,baseline:baselineMetrics.poseMetrics}))}
 const rows=banks.flatMap(b=>b.rows),baseline=banks.flatMap(b=>b.baseline);write('dist/data/full3d-benchmark.json',{model:transportVersion(config),seed,config,training:evo.archive.result.metrics,genes,bankSeeds:banks.map(b=>b.seed),metrics:summarize(rows,config),baselineMetrics:summarize(baseline,config),baseContactTrials:rows.filter(r=>r.baseContacts>0).length,maxSimultaneousContacts:Math.max(...rows.map(r=>r.maxSimultaneousContacts)),note:'Three holdout banks after frozen selection. 1200 trials on each resting side per design. Convex geometry, envelope inertia, assumed COM/friction; simulation only.'});console.log('Full 3D benchmark complete');
}finally{pool.close()}

throw Error('Historical v2 script: use scripts/benchmark-v3.js with the current physics model.');
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createObject} from '../dist/lib/objects.js';
import {Evolution} from '../dist/lib/core.js';
import {createTransportTask,validateTransport,stressConfig} from '../dist/lib/transport.js';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const out=path.join(root,'dist/data'),checkpoints=path.join(root,'results');
fs.mkdirSync(checkpoints,{recursive:true});
const data=createObject(JSON.parse(fs.readFileSync(path.join(out,'object.json'))));
const seeds=process.argv[2]?[Number(process.argv[2])]:[20261201,20261202,20261203];
const save=(file,value)=>{fs.writeFileSync(file+'.tmp',JSON.stringify(value));fs.renameSync(file+'.tmp',file)};
for(const seed of seeds){
 const task=createTransportTask(data,{cases:144,validationCases:600},seed);
 const evo=new Evolution(task,{population:48,generations:60,seed});
 const checkpoint=path.join(checkpoints,`benchmark-${seed}.checkpoint.json`);
 let previousSeconds=0;
 if(fs.existsSync(checkpoint)){
  const saved=JSON.parse(fs.readFileSync(checkpoint));
  if(JSON.stringify(saved.transportConfig)!==JSON.stringify(task.config)||saved.objectHash!==data.geometryKey)throw Error('Benchmark checkpoint settings changed; move the previous checkpoint before rerunning.');
  evo.restore(saved);previousSeconds=saved.elapsedSeconds||0;
 }
 const started=performance.now();
 while(evo.history.length<evo.settings.generations){
  if(evo.history.at(-1)?.generation===evo.generation)evo.breed();
  for(let i=0;i<evo.population.length;i++)evo.evaluateOne(i);
  evo.finishGeneration();
  save(checkpoint,{...evo.snapshot(),transportConfig:task.config,taskSpec:null,objectHash:data.geometryKey,objectSpec:data.objectSpec,elapsedSeconds:previousSeconds+(performance.now()-started)/1000});
  if(evo.history.length%10===0||evo.history.length===1)console.log(`Seed ${seed}: ${evo.history.length}/60, pass ${(evo.archive.result.metrics.pass*100).toFixed(1)}%, RMS ${evo.archive.result.metrics.rmsYaw.toFixed(1)}°, aligned ${(evo.archive.result.metrics.alignedRate*100).toFixed(1)}%`);
 }
 const winner=evo.archive;
 const v=validateTransport(winner.genes,data,task.config,886579);
 const snap={...evo.snapshot(),transportConfig:task.config,taskSpec:null,objectHash:data.geometryKey,objectSpec:data.objectSpec};
 if(seed===20261201){save(path.join(out,'example-run.json'),snap);save(path.join(out,'example-validation.json'),v)}
 const fine=validateTransport(winner.genes,data,{...task.config,validationCases:120,dt:1/480},886579);
 const coarse=validateTransport(winner.genes,data,{...task.config,validationCases:120},886579);
 const stress=validateTransport(winner.genes,data,{...task.config,...stressConfig},919844);
 const run={seed,evaluated:evo.evaluations,seconds:previousSeconds+(performance.now()-started)/1000,initialBest:evo.history[0].best.result.metrics,training:winner.result.metrics,genes:winner.genes,validation:v.metrics,baseline:v.baselineMetrics,paired:v.paired,interval:v.interval,timestep:{cases:120,coarse:coarse.metrics,fine:fine.metrics,outcomesChanged:fine.rows.filter((r,i)=>r.status!==coarse.rows[i].status).length},stress:{config:stress.config,seed:919844,metrics:stress.metrics,baseline:stress.baselineMetrics,paired:stress.paired}};
 save(path.join(out,`benchmark-${seed}.json`),{model:'planar-transport-v2',date:new Date().toISOString().slice(0,10),settings:evo.settings,config:task.config,runs:[run],notes:'Shared validation banks across searches. Simulation case fractions, not physical reliability.'});
 console.log('Completed',seed,JSON.stringify({validation:v.metrics,stress:stress.metrics}));
}
const files=[20261201,20261202,20261203].map(seed=>path.join(out,`benchmark-${seed}.json`));
if(files.every(f=>fs.existsSync(f))){const items=files.map(f=>JSON.parse(fs.readFileSync(f)));save(path.join(out,'benchmark.json'),{...items[0],runs:items.flatMap(x=>x.runs)})}

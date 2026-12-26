import {Evolution,normalizedGenes,compare} from './lib/core.js';
import {prepareSimulation,simulatePhysical,createSimulationTask,runBatch} from './lib/simulation.js';
import {createTransportTask,simulate,makeCases,railSegments,summarize,wilson,defaultTransport,constraint,scoreTraining,comparisonKey,confirmationCases,confirmCandidate,constrainWalls} from './lib/transport.js';
import {createFormulaTask} from './lib/expressions.js';
import {EvaluationPool} from './lib/pool.js';
let startingDesign,confirmation;
let data,evo,config,taskSpec,active=false,revision=0,finished=false,pool=null,evaluatorSource=null,physicsSource=null,workers=1;
const yieldUI=()=>new Promise(r=>setTimeout(r,0));
const send=(type,payload={})=>postMessage({type,...payload});
function snapshot(){return{...evo.snapshot(),startingDesign,confirmation,transportConfig:config,trainingCaseCount:evo.task.cases?.length||0,taskSpec,objectHash:data.geometryKey||data.sha256,objectSpec:data.objectSpec}}
function factory(){if(globalThis.createEvaluatorWorker)return globalThis.createEvaluatorWorker();if(evaluatorSource){const url=URL.createObjectURL(new Blob([evaluatorSource],{type:'text/javascript'}));const w=new Worker(url,{type:'module'});URL.revokeObjectURL(url);return w}return new Worker(new URL('./evaluator.js',import.meta.url),{type:'module'})}
async function preparePool(c=config,batchOnly=false){pool?.close();pool=null;const next=new EvaluationPool(factory,workers);try{await next.init({data,batchOnly,config:c,taskSpec,physicsSource,seed:evo?.settings.seed??20261201});pool=next}catch(e){next.close();send('warning',{message:'Parallel workers unavailable; continuing with one worker. '+e.message});workers=1}}
async function loop(stepOnly=false){
 if(active)return;active=true;const rev=revision;send('status',{status:'running'});
 try{
  // The coordinator already runs off the UI thread. Arithmetic is cheaper
  // than sending one worker message per formula and copying all run history
  // on every generation. Publish checkpointable generations at frame pace.
  if(taskSpec){
   let published=-Infinity;
   while(rev===revision){
    for(let i=0;i<evo.population.length;i++)evo.evaluateOne(i);
    evo.finishGeneration();
    finished=evo.history.length>=evo.settings.generations;
    const now=performance.now();
    if(stepOnly||finished||now-published>=32){
     send('generation',{snapshot:snapshot(),finished});
     if(stepOnly||finished)break;
     published=now;
     await yieldUI();
     if(rev!==revision)break;
    }
    evo.breed();
   }
   return;
  }
  const batched=config.physics3D;
  await preparePool(config,batched);
  while(rev===revision){
  const jobs=evo.evaluationJobs();let completed=evo.population.filter(x=>x.result).length;
  const accept=(result,i)=>{if(rev!==revision)return;for(const index of jobs[i].indices)evo.acceptEvaluation(index,result);completed+=jobs[i].indices.length;send('progress',{generation:evo.generation,individual:completed,population:evo.population.length,evaluations:evo.evaluations,workers})};
  if(batched)await batchGeneration(jobs,accept,rev);
  else if(pool)await pool.map(jobs.map(j=>({type:'evaluate',genes:j.genes})),accept);
  else for(let i=0;i<jobs.length&&rev===revision;i++){accept(evo.task.evaluate(jobs[i].genes),i);await yieldUI()}
  if(rev!==revision)break;
  if(config.strictSearch&&evo.history.length+1===evo.settings.generations){
   // Confirm just one finalist. A pause here leaves the generation ready to resume.
   const finalists=evo.archive?[...evo.population,evo.archive]:[...evo.population];
   const result=await verifyLeader(finalists.sort(compare)[0],rev);
   if(rev!==revision)break;
   confirmation=result;
  }
  evo.finishGeneration();finished=evo.history.length>=evo.settings.generations;send('generation',{snapshot:snapshot(),finished});if(finished||stepOnly)break;evo.breed();await yieldUI();
 }}catch(e){if(rev===revision)send('error',{message:e.message})}finally{pool?.close();pool=null;active=false;send('status',{status:finished?'complete':'paused'})}
}
async function executeBatches(jobs,accept,rev,c){
 if(rev!==revision)return;
 if(pool)return pool.map(jobs,accept);
 for(let i=0;i<jobs.length&&rev===revision;i++){
  accept(runBatch(jobs[i],data,c),i);
  await yieldUI();
 }
}

async function verifyLeader(leader,rev){
 const banks=confirmationCases(data,config,evo.settings.seed,evo.settings.generations);
 const designs=[{genes:startingDesign.genes,original:startingDesign.id===0},{genes:leader.genes}];
 if(constraint(leader.genes,config).length)return {promote:false,reasons:['no valid geometry'],banks:[],wins:0,losses:0};
 const jobs=[],stride=config.physics3D?2:12;
 for(const bank of banks){
  bank.rows=[];
  for(let i=0;i<bank.cases.length;i+=stride)
   jobs.push({type:'batch',training:true,designs,cases:bank.cases.slice(i,i+stride),start:i,bank:banks.indexOf(bank)});
 }
 let done=0;
 await executeBatches(jobs,(block,i)=>{
  if(rev!==revision)return;
  const job=jobs[i];
  block.forEach((pair,j)=>banks[job.bank].rows[job.start+j]=pair);
  done+=block.length;
  send('confirmProgress',{done,total:banks.length*banks[0].cases.length});
 },rev,config);
 if(rev===revision)return confirmCandidate(banks,leader.result.viable,config.minPass,evo.settings.passageBudget);
}

async function batchGeneration(jobs,accept,rev){
 const valid=[];
 jobs.forEach(({genes},index)=>{
  if(constraint(genes,config).length)accept(evo.task.evaluate(genes),index);
  else valid.push({genes,index});
 });
 const cases=evo.task.cases;
 // Bounded batches avoid retaining every row of a large population.
 for(let first=0;first<valid.length&&rev===revision;first+=12){
  const designs=valid.slice(first,first+12),batches=[];
  const rows=designs.map(()=>new Array(cases.length));
  const stride=Math.max(1,Math.min(4,Math.floor(cases.length/(workers*3))));
  for(let i=0;i<cases.length;i+=stride){
   batches.push({type:'batch',training:true,cases:cases.slice(i,i+stride),start:i,designs});
  }
  let done=0;
  await executeBatches(batches,(block,i)=>{
   if(rev!==revision)return;
   block.forEach((trial,j)=>trial.forEach((r,k)=>{rows[k][batches[i].start+j]=r}));
   done+=block.length;
   send('trialProgress',{done,total:cases.length,designs:designs.length,generation:evo.generation});
  },rev,config);
  if(rev!==revision)return;
  designs.forEach(({genes,index},k)=>accept(scoreTraining(genes,rows[k],config),index));
 }
}

// Only a complete, matched reference bank can be reused. Reinitializing the
// object, changing any test input, or changing the seed forces a fresh bank.
let referenceBank=null;
async function validate(genes,designID,testConfig=config,validationSeed=884161){
 if(active)throw Error('Pause evolution before validation');active=true;const rev=revision;testConfig={...defaultTransport,...testConfig};send('status',{status:'validating'});
 try{
  // Validate bounds before generating cases, including when no search exists yet.
  createSimulationTask(data,testConfig,validationSeed);
  const key=comparisonKey(data,testConfig,validationSeed);
  const cases=makeCases(testConfig.validationCases,validationSeed,testConfig,data);
  const cached=referenceBank?.key===key;
  const baseline=cached?referenceBank.rows:new Array(cases.length);
  const self=designID===0;
  const rows=self?baseline:new Array(cases.length);
  if(!self||!cached){
   await preparePool(testConfig,true);
   if(!pool)await prepareSimulation(testConfig,physicsSource);
   const designs=[];
   if(!self)designs.push({genes});
   if(!cached)designs.push({genes:data.baseline,original:true});
   const stride=testConfig.physics3D?Math.max(1,Math.min(6,Math.floor(cases.length/(workers*4)))):12;
   const jobs=[];
   for(let i=0;i<cases.length;i+=stride)jobs.push({type:'batch',designs,cases:cases.slice(i,i+stride),start:i});
   let done=0;
   await executeBatches(jobs,(block,i)=>{
    if(rev!==revision)return;
    block.forEach((trial,j)=>{
     const index=jobs[i].start+j;
     if(!self)rows[index]=trial[0];
     if(!cached)baseline[index]=trial.at(-1);
    });
    done+=block.length;
    send('validationProgress',{done,total:cases.length,workers});
   },rev,testConfig);
  }
  if(rev!==revision)return;
  referenceBank={key,rows:baseline};
  let wins=0,losses=0,accurateWins=0,accurateLosses=0;
  const useful=r=>r.goodFinish;
  for(let i=0;i<rows.length;i++){const a=rows[i].status==='delivered',b=baseline[i].status==='delivered';wins+=a&&!b?1:0;losses+=b&&!a?1:0;accurateWins+=useful(rows[i])&&!useful(baseline[i])?1:0;accurateLosses+=useful(baseline[i])&&!useful(rows[i])?1:0}
  const metrics=summarize(rows,testConfig);
  send('validation',{result:{designID,referenceReused:cached,genes,cases,rows,baseline,metrics,baselineMetrics:summarize(baseline,testConfig),interval:wilson(metrics.goodFinishes,metrics.n),paired:{wins,losses,accurateWins,accurateLosses},seed:validationSeed,config:testConfig}});
 }catch(e){if(rev===revision)send('error',{message:e.message})}finally{pool?.close();pool=null;active=false;send('status',{status:finished?'complete':evo?'paused':'ready'})}
}
function refineTask(task,genes,limit){
 const seed=normalizedGenes(task,task.repair(genes));
 const groups=new Map();
 for(const gene of task.genes){
  if(gene.hidden||gene.max===gene.min)continue;
  const group=gene.categorical?'categorical':gene.group||'dimensions';
  if(!groups.has(group))groups.set(group,[]);
  groups.get(group).push(gene);
 }
 // Interleave geometry dimensions and wall bends so small populations try both.
 const lists=[...groups.entries()].filter(([group])=>group!=='categorical').map(([,list])=>list);
 const ordered=[];
 for(let i=0;i<Math.max(0,...lists.map(list=>list.length));i++)for(const list of lists)if(list[i])ordered.push(list[i]);
 ordered.push(...(groups.get('categorical')||[]));
 const initialSeeds=[],seen=new Set([JSON.stringify(seed)]);
 for(const fraction of [.025,.06])for(const sign of [-1,1])for(const [index,gene] of ordered.entries()){
  const step=gene.integer?1:(gene.max-gene.min)*fraction;
  const variant=normalizedGenes(task,task.repair({...seed,[gene.key]:seed[gene.key]+sign*(index%2?-1:1)*step}));
  const key=JSON.stringify(variant);
  if(seen.has(key)||constraint(variant,task.config).length)continue;
  seen.add(key);
  initialSeeds.push(variant);
  if(initialSeeds.length>=limit)return {...task,seed,initialSeeds};
 }
 return {...task,seed,initialSeeds};
}
onmessage=async({data:m})=>{try{
 if(m.type==='init'){if(active)throw Error('Pause before changing objects');referenceBank=null;data=m.data;evaluatorSource=m.evaluatorSource||null;physicsSource=m.physicsSource||null;evo=null;finished=false;send('ready');return}
 if(m.type==='pause'){revision++;pool?.close();return}
 if(m.type==='replay'){await prepareSimulation(m.config||config,physicsSource);const task=createSimulationTask(data,m.config||config,m.seed??20261201),q=m.case||task.cases[m.index%task.cases.length];send('replay',{case:q,result:simulatePhysical(m.genes,q,data,{dt:task.config.dt,config:task.config,trace:true,original:m.original?data.originalContour:null}),token:m.token});return}
 if(m.type==='validate'){if(!m.config&&!config)throw Error('Missing test settings');workers=Math.max(1,Math.min(8,Math.floor(m.workers||workers)));await validate(m.genes,m.designID,m.config||config,m.validationSeed);return}
 if(m.type==='extend'){if(active||!evo)throw Error('Pause a run before extending it');evo.extend(m.generations||20);confirmation=null;finished=false;send('generation',{snapshot:snapshot(),finished:false});send('status',{status:'paused'});return}
 if(m.type==='start'){
  if(active)throw Error('Pause the current run first');revision++;config={...defaultTransport,...m.config};taskSpec=m.taskSpec||null;
  config.strictSearch=Number(!taskSpec&&m.settings.adaptive===2);
  confirmation=null;
  startingDesign=null;
  if(config.strictSearch){
   const input=m.settings.refineSeed||m.seedGenes;
   startingDesign=m.checkpoint?.startingDesign??{
    id:(input&&!m.originalSeed)||config.mirrorWalls?-1:0,origin:'starting design',parents:[],
    genes:constrainWalls(input||data.baseline,!!config.mirrorWalls)
   };
  }
  workers=Math.max(1,Math.min(8,Math.floor(m.workers||m.settings.workers||1)));
  if(!taskSpec)await prepareSimulation(config,physicsSource);
  let task=taskSpec?createFormulaTask(taskSpec):createSimulationTask(data,config,m.settings.seed);if(m.settings.refineSeed&&task.id==='transport'){
   task=refineTask(task,m.settings.refineSeed,Math.max(1,(m.settings.population??24)-3));
  }else if(m.seedGenes){
   task.seed=task.repair?task.repair(m.seedGenes):m.seedGenes;
  }
  evo=new Evolution(task,{...m.settings,workers});finished=false;
  if(m.checkpoint){if(m.checkpoint.objectHash!==(data.geometryKey||data.sha256)&&!taskSpec)throw Error('Object geometry differs from this checkpoint');evo.restore(m.checkpoint);finished=evo.history.length>=evo.settings.generations;if(finished){confirmation=config.strictSearch?m.checkpoint.confirmation:null;send('generation',{snapshot:snapshot(),finished:true});send('status',{status:'complete'});return}if(evo.population.every(x=>x.result)&&evo.history.at(-1)?.generation===evo.generation)evo.breed()}
  send('started',{snapshot:snapshot()});await loop(m.step);return
 }
 if(m.type==='resume'){if(!evo)throw Error('Start a run first');if(finished)throw Error('Add generations to continue this completed run.');if(evo.population.every(x=>x.result)&&evo.history.at(-1)?.generation===evo.generation)evo.breed();await loop(m.step)}
 }catch(e){send('error',{message:e.message})}};

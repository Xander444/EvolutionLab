import {Evolution,normalizedGenes} from './lib/core.js';
import {prepareSimulation,simulatePhysical,createSimulationTask} from './lib/simulation.js';
import {createTransportTask,simulate,makeCases,railSegments,summarize,wilson,defaultTransport,constraint} from './lib/transport.js';
import {createFormulaTask} from './lib/expressions.js';
import {EvaluationPool} from './lib/pool.js';
let data,evo,config,taskSpec,active=false,revision=0,finished=false,pool=null,evaluatorSource=null,physicsSource=null,workers=1;
const yieldUI=()=>new Promise(r=>setTimeout(r,0));
const send=(type,payload={})=>postMessage({type,...payload});
function snapshot(){return{...evo.snapshot(),transportConfig:config,trainingCaseCount:evo.task.cases?.length||0,taskSpec,objectHash:data.geometryKey||data.sha256,objectSpec:data.objectSpec}}
function factory(){if(globalThis.createEvaluatorWorker)return globalThis.createEvaluatorWorker();if(evaluatorSource){const url=URL.createObjectURL(new Blob([evaluatorSource],{type:'text/javascript'}));const w=new Worker(url,{type:'module'});URL.revokeObjectURL(url);return w}return new Worker(new URL('./evaluator.js',import.meta.url),{type:'module'})}
async function preparePool(c=config){pool?.close();pool=null;const next=new EvaluationPool(factory,workers);try{await next.init({data,config:c,taskSpec,physicsSource,seed:evo?.settings.seed||20261201});pool=next}catch(e){next.close();send('warning',{message:'Parallel workers unavailable; continuing with one worker. '+e.message});workers=1}}
async function loop(stepOnly=false){
 if(active)return;active=true;const rev=revision;send('status',{status:'running'});
 try{await preparePool();while(rev===revision){
  const jobs=evo.evaluationJobs();let completed=evo.population.filter(x=>x.result).length;
  const accept=(result,i)=>{if(rev!==revision)return;for(const index of jobs[i].indices)evo.acceptEvaluation(index,result);completed+=jobs[i].indices.length;send('progress',{generation:evo.generation,individual:completed,population:evo.population.length,evaluations:evo.evaluations,workers})};
  if(pool)await pool.map(jobs.map(j=>({type:'evaluate',genes:j.genes})),accept);
  else for(let i=0;i<jobs.length&&rev===revision;i++){accept(evo.task.evaluate(jobs[i].genes),i);await yieldUI()}
  if(rev!==revision)break;evo.finishGeneration();finished=evo.history.length>=evo.settings.generations;send('generation',{snapshot:snapshot(),finished});if(finished||stepOnly)break;evo.breed();await yieldUI();
 }}catch(e){if(rev===revision)send('error',{message:e.message})}finally{pool?.close();pool=null;active=false;send('status',{status:finished?'complete':'paused'})}
}
async function validate(genes,designID,testConfig=config,validationSeed=884161){
 if(active)throw Error('Pause evolution before validation');active=true;const rev=revision;testConfig={...defaultTransport,...testConfig};send('status',{status:'validating'});
 try{
  // Validate bounds before generating cases, including when no search exists yet.
  await prepareSimulation(testConfig,physicsSource);createSimulationTask(data,testConfig,validationSeed);await preparePool(testConfig);
  const cases=makeCases(testConfig.validationCases,validationSeed,testConfig,data),rows=new Array(cases.length),baseline=new Array(cases.length),jobs=[];
  for(let i=0;i<cases.length;i+=12)for(const reference of [false,true])jobs.push({type:'cases',genes:reference?data.baseline:genes,original:reference||designID===0,cases:cases.slice(i,i+12),reference,start:i});
  let done=0;const accept=(result,i)=>{if(rev!==revision)return;const job=jobs[i],target=job.reference?baseline:rows;result.forEach((r,j)=>target[job.start+j]=r);done+=result.length;send('validationProgress',{done:Math.floor(done/2),total:cases.length,workers})};
  if(pool)await pool.map(jobs,accept);
  else for(let i=0;i<jobs.length&&rev===revision;i++){const j=jobs[i],rails=railSegments(j.genes,j.original?data.originalContour:null);accept(j.cases.map(q=>simulatePhysical(j.genes,q,data,{dt:testConfig.dt,rails,original:j.original?data.originalContour:null,config:testConfig})),i);await yieldUI()}
  if(rev!==revision)return;
  let wins=0,losses=0,accurateWins=0,accurateLosses=0;
  const useful=r=>r.goodFinish;
  for(let i=0;i<rows.length;i++){const a=rows[i].status==='delivered',b=baseline[i].status==='delivered';wins+=a&&!b?1:0;losses+=b&&!a?1:0;accurateWins+=useful(rows[i])&&!useful(baseline[i])?1:0;accurateLosses+=useful(baseline[i])&&!useful(rows[i])?1:0}
  const metrics=summarize(rows,testConfig);
  send('validation',{result:{designID,genes,cases,rows,baseline,metrics,baselineMetrics:summarize(baseline,testConfig),interval:wilson(metrics.goodFinishes,metrics.n),paired:{wins,losses,accurateWins,accurateLosses},seed:validationSeed,config:testConfig}});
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
 if(m.type==='init'){if(active)throw Error('Pause before changing objects');data=m.data;evaluatorSource=m.evaluatorSource||null;physicsSource=m.physicsSource||null;evo=null;finished=false;send('ready');return}
 if(m.type==='pause'){revision++;pool?.close();return}
 if(m.type==='replay'){await prepareSimulation(m.config||config,physicsSource);const task=createSimulationTask(data,m.config||config,m.seed||20261201),q=m.case||task.cases[m.index%task.cases.length];send('replay',{case:q,result:simulatePhysical(m.genes,q,data,{dt:task.config.dt,config:task.config,trace:true,original:m.original?data.originalContour:null}),token:m.token});return}
 if(m.type==='validate'){if(!m.config&&!config)throw Error('Missing test settings');workers=Math.max(1,Math.min(8,Math.floor(m.workers||workers)));await validate(m.genes,m.designID,m.config||config,m.validationSeed);return}
 if(m.type==='extend'){if(active||!evo)throw Error('Pause a run before extending it');evo.extend(m.generations||20);finished=false;send('generation',{snapshot:snapshot(),finished:false});send('status',{status:'paused'});return}
 if(m.type==='start'){
  if(active)throw Error('Pause the current run first');revision++;config={...defaultTransport,...m.config};taskSpec=m.taskSpec||null;workers=Math.max(1,Math.min(8,Math.floor(m.workers||m.settings.workers||1)));
  await prepareSimulation(config,physicsSource);let task=taskSpec?createFormulaTask(taskSpec):createSimulationTask(data,config,m.settings.seed);if(m.settings.refineSeed&&task.id==='transport'){
   task=refineTask(task,m.settings.refineSeed,Math.max(1,(m.settings.population??24)-3));
  }else if(m.seedGenes){
   task.seed=task.repair?task.repair(m.seedGenes):m.seedGenes;
  }
  evo=new Evolution(task,{...m.settings,workers});finished=false;
  if(m.checkpoint){if(m.checkpoint.objectHash!==(data.geometryKey||data.sha256)&&!taskSpec)throw Error('Object geometry differs from this checkpoint');evo.restore(m.checkpoint);finished=evo.history.length>=evo.settings.generations;if(finished){send('generation',{snapshot:snapshot(),finished:true});send('status',{status:'complete'});return}if(evo.population.every(x=>x.result)&&evo.history.at(-1)?.generation===evo.generation)evo.breed()}
  send('started',{snapshot:snapshot()});await loop(m.step);return
 }
 if(m.type==='resume'){if(!evo)throw Error('Start a run first');if(finished)throw Error('Add generations to continue this completed run.');if(evo.population.every(x=>x.result)&&evo.history.at(-1)?.generation===evo.generation)evo.breed();await loop(m.step)}
 }catch(e){send('error',{message:e.message})}};

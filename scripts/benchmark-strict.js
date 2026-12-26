import {Evolution} from '../dist/lib/core.js';
import {createFormulaTask} from '../dist/lib/expressions.js';
import {createObject} from '../dist/lib/objects.js';
import {prepareSimulation,createSimulationTask,runBatch} from '../dist/lib/simulation.js';
import {defaultTransport,makeCases,confirmationCases,confirmCandidate} from '../dist/lib/transport.js';
import base from '../dist/data/object.json' with {type:'json'};
import bars from './bars.json' with {type:'json'};

function search(task,settings){
 const e=new Evolution(task,settings);
 for(let j=0;j<settings.generations;j++){
  if(j)e.breed();
  e.population.forEach((_,i)=>e.evaluateOne(i));
  e.finishGeneration();
 }
 return e.archive;
}
for(const adaptive of [0,1,2]){
 let hits=0;
 for(let seed=1;seed<=20;seed++){
  const best=search(createFormulaTask(bars),{population:20,generations:10,seed,adaptive});
  if(best.result.viable&&best.result.metrics.peak===2585)hits++;
 }
 console.log({adaptive,hits});
}
for(const kind of process.argv.slice(2).length?process.argv.slice(2):['box','wide','irregular']){
 const box=kind!=='irregular',wide=kind==='wide',data=createObject(base,box?{kind:'box',length:120,width:60}:{kind});
 const c={...defaultTransport,cases:25,trainingBanks:2,...(box?{
  mirrorWalls:1,maxWidth:220,maxLength:300,throatMin:65,throatMax:wide?96:75,maxYaw:45,maxOffset:40,
  recoveryMax:0,sizeSpread:1,speedMin:150,speedMax:250,
  bounds:{mouth:[220,220],throat:wide?[65,96]:[68,68],taper:[200,200],sleeve:[100,100]}
 }:{})};
 const original={genes:box?{...data.baseline,mirrorWalls:1,mouth:220,throat:wide?96:68,taper:200,sleeve:100,curve:0}:data.baseline,original:!box};
 for(const seed of [1234,5678,9012]){
  const generations=5,config={...c,strictSearch:1};
  const candidates=[0,1,2].map(adaptive=>{
   const task=createSimulationTask(data,adaptive===2?config:c,seed);
   if(box)task.seed=original.genes;
   return search(task,{population:10,generations,seed,adaptive});
  });
  const best=candidates[2];
  const banks=confirmationCases(data,config,seed,generations).map(bank=>({...bank,rows:runBatch({cases:bank.cases,designs:[original,best],training:true},data,config)}));
  const decision=confirmCandidate(banks,best.result.viable,c.minPass);
  const cases=makeCases(500,820000+seed,config,data);
  const rows=runBatch({cases,designs:[original,...candidates],training:true},data,config);
  const hits=[0,1,2,3].map(i=>rows.filter(row=>row[i].goodFinish).length);
  if(decision.promote){
   console.log('Promoted genes',JSON.stringify(best.genes));
   if(!box&&process.env.CHECK_3D==='1'){
    const physical={...config,physics3D:1};
    await prepareSimulation(physical);
    const trial=runBatch({cases:makeCases(50,910000+seed,physical,data),designs:[original,best],training:true},data,physical);
    console.log('3D transfer check',seed,[0,1].map(i=>trial.filter(r=>r[i].goodFinish).length));
   }
  }
  const relaxed=confirmCandidate(banks,best.result.viable,c.minPass,5);
  console.log(kind,seed,hits,decision.promote?hits[3]:hits[0],relaxed.promote?hits[3]:hits[0],decision.reasons,decision.banks);
 }
}

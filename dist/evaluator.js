import {createTransportTask,simulate,railSegments} from './lib/transport.js';
import {createFormulaTask} from './lib/expressions.js';
import {prepareSimulation,simulatePhysical,createSimulationTask,runBatch} from './lib/simulation.js';
let evaluatorTask,evaluatorData,evaluatorConfig;
onmessage=async({data:m})=>{try{
 let result;
 if(m.type==='init'){await prepareSimulation(m.config,m.physicsSource);evaluatorData=m.data;evaluatorConfig=m.config;evaluatorTask=m.batchOnly?null:m.taskSpec?createFormulaTask(m.taskSpec):createSimulationTask(m.data,m.config,m.seed);result=true}
 else if(m.type==='evaluate')result=evaluatorTask.evaluate(m.genes);
 else if(m.type==='batch')result=runBatch(m,evaluatorData,evaluatorConfig);
 else if(m.type==='cases'){
  const rails=railSegments(m.genes,m.original?evaluatorData.originalContour:null,evaluatorConfig.wallStock);
  result=m.cases.map(q=>simulatePhysical(m.genes,q,evaluatorData,{rails,original:m.original?evaluatorData.originalContour:null,dt:evaluatorConfig.dt,config:evaluatorConfig}));
 }else throw Error('Unknown evaluation job');
 postMessage({id:m.id,result});
 }catch(e){postMessage({id:m.id,error:e.message})}};

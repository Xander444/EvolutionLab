import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {Worker} from 'node:worker_threads';
import {createObject} from '../dist/lib/objects.js';
import {defaultTransport,validateTransport,makeCases,transportVersion} from '../dist/lib/transport.js';
const html=fs.readFileSync(new URL('../Evolution_Lab.html',import.meta.url),'utf8');
const embedded=name=>JSON.parse(html.match(new RegExp('window\\.'+name+'=(.*);\\n'))[1]);
const data=createObject(embedded('EVOLUTION_EMBEDDED_DATA'));
function message(w,type){return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{cleanup();reject(Error('Offline worker timed out'))},15000);const cleanup=()=>{clearTimeout(timer);w.off('message',accept);w.off('error',fail)},fail=e=>{cleanup();reject(e)},accept=m=>{if(m.type==='error')fail(Error(m.message));else if(m.type===type){cleanup();resolve(m)}};w.on('message',accept);w.on('error',fail)})}
test('offline module workers retain parallel results and good-finish categories',async()=>{
 const evaluator=embedded('EVOLUTION_EVALUATOR_SOURCE');
 const coordinator=embedded('EVOLUTION_WORKER_SOURCE').replace(
  "URL.createObjectURL(new Blob([source],{type:'text/javascript'}))",
  "('data:text/javascript;base64,'+Buffer.from(source).toString('base64'))"
 );
 // Use data URLs for embedded modules because Node cannot import browser blob URLs.
 const prefix=`import {parentPort as hostPort,Worker as HostWorker} from 'node:worker_threads';globalThis.postMessage=m=>hostPort.postMessage(m);globalThis.onmessage=null;`;
 const suffix=`;hostPort.on('message',data=>globalThis.onmessage({data}));`;
 const evaluatorURL='data:text/javascript;base64,'+Buffer.from(prefix+evaluator+suffix).toString('base64');
 const adapter=`globalThis.createEvaluatorWorker=()=>{const w=new HostWorker(new URL(${JSON.stringify(evaluatorURL)}));const a={postMessage:m=>w.postMessage(m),terminate:()=>w.terminate(),onmessage:null,onerror:null};w.on('message',data=>a.onmessage?.({data}));w.on('error',e=>a.onerror?.(e));return a};`;
 const w=new Worker(new URL('data:text/javascript;base64,'+Buffer.from(prefix+adapter+coordinator+suffix).toString('base64')));
 try{let p=message(w,'ready');w.postMessage({type:'init',data,physicsSource:embedded('EVOLUTION_PHYSICS_SOURCE')});await p;
  const config={...defaultTransport,validationCases:24},seed=671;
  p=message(w,'validation');w.postMessage({type:'validate',genes:data.baseline,designID:0,workers:4,config,validationSeed:seed});
  const result=(await p).result,expected=validateTransport(data.baseline,data,config,seed);
  assert.deepEqual(result.rows,expected.baseline);assert.deepEqual(result.metrics,expected.baselineMetrics);
  assert.equal(result.metrics.goodFinishes,Object.values(result.metrics.finishCounts).reduce((a,b)=>a+b,0));
  const config3D={...defaultTransport,physics3D:1};
  const q={...makeCases(3,123,config3D,data)[0],pose:13,offset:0,yaw:-Math.PI/2,com:38,speed:200,scale:1};
  p=message(w,'replay');
  w.postMessage({type:'replay',genes:data.baseline,original:true,config:config3D,case:q});
  const replay=(await p).result;
  assert.equal(replay.model,transportVersion(config3D));
  assert.ok(replay.headContacts>0);
  const {default:cases}=await import('./design-cases.json',{with:{type:'json'}});
  p=message(w,'generation');
  w.postMessage({type:'start',taskSpec:cases.find(c=>c.id==='11').spec,config:config3D,
   settings:{population:24,generations:40,adaptive:2,seed:123}});
  let report=await p;
  while(!report.finished)report=await message(w,'generation');
  assert.ok(report.snapshot.archive.result.viable);
  assert.ok(report.snapshot.archive.result.metrics.score<=.01);
  assert.match(html,/new Worker\(URL\.createObjectURL\(new Blob\(\[window\.EVOLUTION_WORKER_SOURCE\]/);
  assert.match(html,/EVOLUTION_WORKER_SOURCE\],\{type:'text\/javascript'\}\)\),\{type:'module'\}\)/);
 }finally{await w.terminate()}
});

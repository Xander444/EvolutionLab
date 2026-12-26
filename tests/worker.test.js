import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {Worker} from 'node:worker_threads';import {sampleTask} from '../dist/lib/expressions.js';import {defaultTransport} from '../dist/lib/transport.js';
const data=JSON.parse(fs.readFileSync(new URL('../dist/data/object.json',import.meta.url)));
function message(w,predicate){return new Promise((res,rej)=>{const timer=setTimeout(()=>{w.off('message',fn);rej(Error('Worker timeout'))},15000),fn=m=>{if(m.type==='error'){clearTimeout(timer);w.off('message',fn);rej(Error(m.message))}else if(predicate(m)){clearTimeout(timer);w.off('message',fn);res(m)}};w.on('message',fn)})}
test('worker validates before search and completes formula generations',async()=>{const w=new Worker(new URL('./worker-harness.js',import.meta.url));try{let p=message(w,m=>m.type==='ready');w.postMessage({type:'init',data});await p;p=message(w,m=>m.type==='validation');w.postMessage({type:'validate',genes:data.baseline,designID:0,config:{...defaultTransport,validationCases:6}});const v=await p;assert.equal(v.result.rows.length,6);assert.equal(v.result.designID,0);assert.deepEqual(v.result.metrics,v.result.baselineMetrics);p=message(w,m=>m.type==='generation'&&m.finished);w.postMessage({type:'start',settings:{population:8,generations:3},taskSpec:sampleTask,config:defaultTransport});const r=await p;assert.equal(r.snapshot.history.length,3);assert.ok(r.snapshot.archive.result.viable)}finally{await w.terminate()}});
test('worker pause and one-generation resume retain the run',async()=>{const w=new Worker(new URL('./worker-harness.js',import.meta.url));try{let p=message(w,m=>m.type==='ready');w.postMessage({type:'init',data});await p;let requested=false;w.on('message',m=>{if(m.type==='progress'&&!requested){requested=true;w.postMessage({type:'pause'})}});p=message(w,m=>m.type==='status'&&m.status==='paused');w.postMessage({type:'start',settings:{population:24,generations:20},config:{...defaultTransport,cases:12}});await p;const done=message(w,m=>m.type==='status'&&m.status==='paused');p=message(w,m=>m.type==='generation');w.postMessage({type:'resume',step:true});const r=await p;assert.ok(r.snapshot.history.length>=1);assert.equal(r.finished,false);await done}finally{await w.terminate()}});

test('worker preserves custom geometry through checkpoint restore and continuation',async()=>{const {createObject}=await import('../dist/lib/objects.js');const object=createObject(data,{kind:'box',name:'Parcel',designName:'Track',length:120,width:70});const w=new Worker(new URL('./worker-harness.js',import.meta.url));try{let p=message(w,m=>m.type==='ready');w.postMessage({type:'init',data:object});await p;p=message(w,m=>m.type==='generation'&&m.finished);w.postMessage({type:'start',settings:{population:8,generations:1,seed:19},config:{...defaultTransport,cases:6,maxOffset:60}});const first=(await p).snapshot;assert.equal(first.objectSpec.name,'Parcel');assert.equal(first.objectHash,object.geometryKey);await message(w,m=>m.type==='status'&&m.status==='complete');p=message(w,m=>m.type==='generation');w.postMessage({type:'extend',generations:2});const ext=(await p).snapshot;assert.equal(ext.settings.generations,3);assert.deepEqual(ext.archive,first.archive);await message(w,m=>m.type==='status'&&m.status==='paused');p=message(w,m=>m.type==='generation');w.postMessage({type:'start',checkpoint:ext,settings:ext.settings,config:ext.transportConfig,step:true});const resumed=(await p).snapshot;assert.equal(resumed.generation,1);assert.equal(resumed.objectHash,object.geometryKey)}finally{await w.terminate()}});

test('parallel coordinator can pause, resume and validate with zero recovery',async()=>{const w=new Worker(new URL('./worker-harness.js',import.meta.url));try{let p=message(w,m=>m.type==='ready');w.postMessage({type:'init',data});await p;let once=false;w.on('message',m=>{if(m.type==='progress'&&!once){once=true;w.postMessage({type:'pause'})}});p=message(w,m=>m.type==='status'&&m.status==='paused');w.postMessage({type:'start',settings:{population:24,generations:10,seed:29},workers:4,config:{...defaultTransport,cases:24}});await p;p=message(w,m=>m.type==='generation');const paused=message(w,m=>m.type==='status'&&m.status==='paused');w.postMessage({type:'resume',step:true});await p;await paused;p=message(w,m=>m.type==='validation');w.postMessage({type:'validate',genes:data.baseline,designID:0,workers:4,config:{...defaultTransport,validationCases:18,recoveryMax:0}});const result=(await p).result;assert.deepEqual(result.metrics,result.baselineMetrics);assert.equal(result.metrics.recoveryAttempts,0);assert.equal(result.rows.length,18)}finally{await w.terminate()}});

test('small refinement runs try dimensions and both wall bends around the selected seed',async()=>{
 const worker=new Worker(new URL('./worker-harness.js',import.meta.url));
 try{
  let ready=message(worker,m=>m.type==='ready');
  worker.postMessage({type:'init',data});
  await ready;

  const seed={...data.baseline,mouth:235,throat:105,curve:1,
   left1:0,left2:0,left3:0,left4:0,right1:0,right2:0,right3:0,right4:0};
  const started=message(worker,m=>m.type==='started');
  worker.postMessage({type:'start',settings:{population:6,generations:1,refineSeed:seed},config:{...defaultTransport,cases:5,trainingBanks:1}});
  const {snapshot}=await started;
  const templates=snapshot.population.filter(p=>p.origin==='template');
  assert.equal(templates.length,3);
  const original=snapshot.population[0].genes;
  assert.ok(templates.some(p=>p.genes.mouth!==original.mouth));
  assert.ok(templates.some(p=>p.genes.left1!==original.left1));
  assert.ok(templates.some(p=>p.genes.right1!==original.right1));
 }finally{await worker.terminate()}
});

test('strict coordinator verifies against a custom starting design and refreshes on extension',async()=>{
 const {createObject}=await import('../dist/lib/objects.js');
 const object=createObject(data,{kind:'box',length:120,width:60});
 const w=new Worker(new URL('./worker-harness.js',import.meta.url));
 const send=(msg,predicate)=>{
  const reply=message(w,predicate);
  w.postMessage(msg);
  return reply;
 };
 try{
  await send({type:'init',data:object},m=>m.type==='ready');
  const seedGenes={...data.baseline,throat:100,curve:0};
  const start={type:'start',seedGenes,settings:{population:4,generations:1,adaptive:2,workers:2,seed:42},
   config:{cases:5,trainingBanks:1,recoveryMax:0}};
  const done=m=>m.type==='generation'&&m.finished;
  const {snapshot}=await send(start,done);
  assert.deepEqual(snapshot.startingDesign.genes,seedGenes);
  assert.equal(snapshot.confirmation.banks.length,2);
  const loaded=await send({...start,checkpoint:snapshot,seedGenes:null},done);
  assert.deepEqual(loaded.snapshot.confirmation,snapshot.confirmation);
  assert.deepEqual(loaded.snapshot.startingDesign,snapshot.startingDesign);
  const extended=await send({type:'extend',generations:1},m=>m.type==='generation');
  assert.equal(extended.snapshot.confirmation,null);
  const next=await send({type:'resume'},done);
  assert.notEqual(next.snapshot.confirmation.banks[0].seed,snapshot.confirmation.banks[0].seed);
 }finally{await w.terminate()}
});

test('formula worker preserves step and resume with complete history and no per-evaluation messages',async()=>{
 const {default:cases}=await import('./design-cases.json',{with:{type:'json'}});
 const taskSpec=cases.find(c=>c.id==='11').spec;
 const w=new Worker(new URL('./worker-harness.js',import.meta.url));
 let progress=0;
 w.on('message',m=>{if(m.type==='progress')progress++});
 try{
  let p=message(w,m=>m.type==='ready');
  w.postMessage({type:'init',data});
  await p;
  p=message(w,m=>m.type==='generation');
  w.postMessage({type:'start',taskSpec,step:true,config:{physics3D:1},
   settings:{population:24,generations:40,adaptive:2,seed:1,workers:4}});
  assert.equal((await p).snapshot.history.length,1);
  p=message(w,m=>m.type==='generation'&&m.finished);
  w.postMessage({type:'resume'});
  const {snapshot}=await p;
  assert.equal(snapshot.history.length,40);
  assert.equal(snapshot.archive.result.viable,true);
  assert.ok(snapshot.archive.result.metrics.score<=.01);
  assert.equal(progress,0);
 }finally{await w.terminate()}
});

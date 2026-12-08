import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {Evolution} from '../dist/lib/core.js';
import {createObject} from '../dist/lib/objects.js';
import {createTransportTask,simulate,makeCases,designPoints,defaultTransport,summarize,transportRank,translatedReference} from '../dist/lib/transport.js';
import {EvaluationPool} from '../dist/lib/pool.js';import {nodeEvaluatorWorker} from '../scripts/node-workers.js';
const base=JSON.parse(fs.readFileSync(new URL('../dist/data/object.json',import.meta.url))),data=createObject(base);
const q={id:0,orientation:'end-a',pose:0,offset:0,yaw:0,speed:200,wall:.2,floor:.4,com:36,patch:25,scale:1,group:'interior'};
test('five-degree useful delivery outranks an easier passage-only candidate',()=>{
 const row=(yaw,retries=0,status='delivered')=>({...q,yaw,retries,status,offset:0,time:2,maxDepth:0,recovered:retries>0&&status==='delivered'});
 const a=summarize([row(4,1),row(30,0,'stalled')],defaultTransport),b=summarize([row(6),row(6)],defaultTransport);
 const ra=transportRank(a,defaultTransport,true,base.baseline),rb=transportRank(b,defaultTransport,true,base.baseline);
 assert.ok(ra[1]<rb[1]);assert.equal(a.aligned,1);assert.equal(a.recovered,1);assert.equal(a.alignedRate,.5);assert.equal(b.aligned,0);
});
test('translation preserves wall slope and sampled printed profile exactly',()=>{
 const r=translatedReference(base,100);assert.equal(r.shift,-2);assert.equal(r.genes.mouth,212);
 const generated=designPoints(base.baseline);
 for(const side of ['left','right'])for(let i=0;i<generated[side].length-1;i++)assert.ok(Math.abs(generated[side][i][1]-base.originalContour[side][i][1])<1e-8);
});
test('trial scale applies to longitudinal geometry as well as transverse geometry',()=>{
 const d=createObject(base,{kind:'box',length:300,width:20}),g={...base.baseline,mouth:310,throat:90,curve:0};
 const a=simulate(g,{...q,com:150},d,{trace:true}),b=simulate(g,{...q,com:150,scale:2},d,{trace:true});
 assert.ok(b.frames[0].x<a.frames[0].x-140);assert.equal(b.status,'delivered');
});
test('impossible aperture stays impossible through bounded continuous retries',()=>{
 const d=createObject(base,{kind:'box',length:80,width:50}),g={...base.baseline,mouth:150,throat:20,curve:0};
 const r=simulate(g,{...q,com:40},d,{trace:true,config:{recoveryMax:2}});
 assert.equal(r.status,'stalled');assert.equal(r.retries,2);assert.equal(r.events.length,2);assert.ok(r.frames.some(f=>f.phase==='retreat'));
 for(let i=1;i<r.frames.length;i++)assert.ok(Math.hypot(r.frames[i].x-r.frames[i-1].x,r.frames[i].y-r.frames[i-1].y)<20);
 const no=simulate(g,{...q,com:40},d,{config:{recoveryMax:0}});assert.equal(no.retries,0);assert.ok(r.time>no.time);
});
test('recovery controls reject non-finite and unbounded commands',()=>{
 for(const config of [{recoveryMax:1.2},{recoveryMax:5},{recoverySpeed:0},{retreatMM:100},{driveAcceleration:Infinity},{solverIterations:0}])assert.throws(()=>createTransportTask(data,config));
});
test('serial and four-worker evolution have identical genomes, ranks and counts',async()=>{
 const config={...defaultTransport,cases:12},task=createTransportTask(data,config,25),a=new Evolution(task,{population:12,generations:3,seed:25}),b=new Evolution(task,{population:12,generations:3,seed:25});
 const pool=new EvaluationPool(nodeEvaluatorWorker,4);
 try{await pool.init({data,config,seed:25});for(let gen=0;gen<3;gen++){
  a.population.forEach((_,i)=>a.evaluateOne(i));const jobs=b.evaluationJobs();await pool.map(jobs.map(j=>({type:'evaluate',genes:j.genes})),(r,i)=>jobs[i].indices.forEach(j=>b.acceptEvaluation(j,r)));
  a.finishGeneration();b.finishGeneration();assert.deepEqual(a.snapshot(),b.snapshot());if(gen<2){a.breed();b.breed()}
 }}finally{pool.close()}
});
test('pool cancellation rejects pending work without leaving workers alive',async()=>{
 const pool=new EvaluationPool(nodeEvaluatorWorker,2);await pool.init({data,config:{...defaultTransport,cases:72},seed:1});const pending=pool.map(Array.from({length:8},()=>({type:'evaluate',genes:base.baseline})));pool.close();await assert.rejects(pending,/cancelled/);assert.equal(pool.workers.length,0);assert.equal(pool.pending.size,0);
});

test('spatial contact cache preserves every outcome and trajectory',async()=>{const {railSegments}=await import('../dist/lib/transport.js');for(const g of [base.baseline,{...base.baseline,mouth:300,throat:105,curve:1}]){const indexed=railSegments(g),plain=railSegments(g);delete plain.spatial;for(const q of makeCases(30,271,defaultTransport,data))assert.deepEqual(simulate(g,q,data,{rails:indexed,trace:true}),simulate(g,q,data,{rails:plain,trace:true}))}});

test('good finishes include either end and upright at any heading, but exclude inversion',async()=>{
 const {classifyFinish}=await import('../dist/lib/finish.js');
 for(const deg of [0,5,-5,180,175,185,360,540]){const a=deg*Math.PI/180;assert.equal(classifyFinish({forward:Math.cos(a),side:Math.sin(a),up:0}).good,true)}
 for(const deg of [6,90,174,186]){const a=deg*Math.PI/180;assert.equal(classifyFinish({forward:Math.cos(a),side:Math.sin(a),up:0}).good,false)}
 for(let deg=0;deg<360;deg+=15){const a=deg*Math.PI/180;assert.equal(classifyFinish({forward:.1*Math.cos(a),side:.1*Math.sin(a),up:1}).state,'upright')}
 assert.equal(classifyFinish({forward:0,side:0,up:-1}).good,false);
 assert.equal(classifyFinish({forward:1,side:0,up:0}).state,'end-a-first');assert.equal(classifyFinish({forward:-1,side:0,up:0}).state,'end-b-first');
});
test('combined good-finish denominator includes all attempted starting poses',()=>{
 const rows=[{orientation:'end-a',status:'delivered',finishState:'upright',goodFinish:true,yaw:80,time:2,offset:0,maxDepth:0,retries:1},{orientation:'end-b',status:'delivered',finishState:'end-a-first',goodFinish:true,yaw:3,time:2,offset:0,maxDepth:0,retries:0},{orientation:'upright',status:'delivered',finishState:'end-b-first',goodFinish:true,yaw:2,time:2,offset:0,maxDepth:0,retries:0},{orientation:'upright',status:'stalled',finishState:'upright',goodFinish:false,yaw:0,time:3,offset:0,maxDepth:0,retries:2}];
 const m=summarize(rows,defaultTransport);assert.equal(m.goodFinishes,3);assert.equal(m.goodFinishRate,.75);assert.deepEqual(m.finishCounts,{'upright':1,'end-a-first':1,'end-b-first':1});assert.equal(m.goodRecovered,1);
});

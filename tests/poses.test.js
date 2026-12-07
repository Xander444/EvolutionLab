import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {createObject,fitDiagnostics} from '../dist/lib/objects.js';import {sidePoses} from '../dist/lib/poses.js';
import {makeCases,defaultTransport as defaults,simulate,MODEL_VERSION,createTransportTask} from '../dist/lib/transport.js';import {Evolution} from '../dist/lib/core.js';
const defaultTransport={...defaults,poseMode:0};
const source=JSON.parse(fs.readFileSync(new URL('../dist/data/object.json',import.meta.url))),data=createObject(source);
test('normal starts use only two observed sides, balanced independently of end direction',()=>{
 for(const n of [3,6,9,72,300,600]){const cases=makeCases(n,83,defaultTransport,data),sides=cases.filter(q=>q.orientation!=='upright'),counts=[13,14].map(p=>sides.filter(q=>q.pose===p).length);assert.ok(Math.abs(counts[0]-counts[1])<=1);assert.equal(counts[0]+counts[1],sides.length);assert.ok(cases.filter(q=>q.orientation==='upright').every(q=>q.pose===12));
  for(const dir of ['end-a','end-b']){const rows=sides.filter(q=>q.orientation===dir);assert.ok(Math.abs(rows.filter(q=>q.pose===13).length-rows.filter(q=>q.pose===14).length)<=1)}
 }
});
test('pose-only comparison preserves speed, heading, offset, friction and COM case by case',()=>{
 const a=makeCases(72,817,defaultTransport,data),b=makeCases(72,817,{...defaultTransport,poseMode:1},data);
 const conditions=({pose,poseName,...q})=>q;assert.deepEqual(a.map(conditions),b.map(conditions));assert.equal(new Set(b.filter(q=>q.pose!==12).map(q=>q.pose)).size,12);assert.deepEqual(a,makeCases(72,817,defaultTransport,data));
});
test('all yaw angles and both ends remain tested for each resting side',()=>{
 const rows=makeCases(300,1837,defaultTransport,data);
 for(const pose of [13,14]){const q=rows.filter(x=>x.pose===pose);assert.ok(q.some(x=>x.orientation==='end-a'));assert.ok(q.some(x=>x.orientation==='end-b'));assert.ok(q.some(x=>Math.abs(Math.cos(x.yaw))<.01));assert.ok(q.some(x=>Math.abs(Math.cos(x.yaw))>.99))}
});
test('settled mesh rotations, contact slices and projected COM are consistent',()=>{
 for(const {index} of sidePoses(data)){const s=data.shapes[index],dot=(a,b)=>a.reduce((n,v,i)=>n+v*b[i],0),[forward,lateral,up]=s.sourceAxes;
  for(const a of s.sourceAxes)assert.ok(Math.abs(dot(a,a)-1)<1e-9);assert.ok(Math.abs(dot(forward,lateral))<1e-9);assert.ok(Math.abs(dot(forward,up))<1e-9);assert.ok(Math.abs(dot(lateral,up))<1e-9);
  assert.ok(s.comProjection[0]>.9&&s.comProjection[0]<1);assert.ok(Math.abs(s.comProjection[1])<1e-9);assert.equal(s.nativeBasis[1][0],lateral[2]);assert.equal(s.nativeBasis[1][1],up[2]);assert.equal(s.nativeBasis[1][2],forward[2]);assert.ok(s.simplificationErrorMM<.12);
  const q={...makeCases(3,82,defaultTransport,data)[0],pose:index,offset:0,yaw:0,scale:1};const r=simulate(data.baseline,q,data,{trace:true});assert.ok(Number.isFinite(r.yaw));assert.equal(r.pose,index);
 }
});
test('primitive outlines do not invent twelve distinct resting poses',()=>{const p=createObject(source,{kind:'box'});assert.equal(sidePoses(p).length,1);assert.equal(sidePoses(p,1).length,1);assert.ok(makeCases(72,5,defaultTransport,p).filter(q=>q.pose!==12).every(q=>q.pose===0));assert.equal(fitDiagnostics(data,96,5).poseCount,2);assert.equal(fitDiagnostics(data,96,5,1).poseCount,12)});
test('old roll-distribution scores cannot resume as current-model fitness',()=>{assert.equal(MODEL_VERSION,'planar-transport-v6');const old=JSON.parse(fs.readFileSync(new URL('../dist/data/example-run-v3.json',import.meta.url))),e=new Evolution(createTransportTask(data,old.transportConfig,old.settings.seed),old.settings);assert.throws(()=>e.restore(old),/version|model|different|checkpoint/i);assert.throws(()=>createTransportTask(data,{poseMode:3}),/range/)});
test('native audit starts from the same source normals and uses the same good-finish classifier',async()=>{
 const {classifyFinish}=await import('../dist/lib/finish.js');
 for(const hz of [240,480]){const r=JSON.parse(fs.readFileSync(new URL(`../dist/data/resting-reference-3d-${hz}.json`,import.meta.url)));assert.equal(r.rows.length,120);
  for(const row of r.rows){const f=classifyFinish(row.axis,r.input.config.angleTarget);assert.equal(row.finishState,f.state);assert.equal(row.goodFinish,row.status==='delivered'&&f.good);if(row.pose===12)continue;const up=source.shapes[row.pose].sourceAxes[2],want=[up[0],up[2],-up[1]];want.forEach((v,i)=>assert.ok(Math.abs(v-row.initialUpLocal[i])<1e-5))}
 }
});
test('bundled example uses current resting geometry and freshly calculated fitness',()=>{
 const saved=JSON.parse(fs.readFileSync(new URL('../dist/data/example-run.json',import.meta.url))),d=createObject(source,saved.objectSpec);assert.equal(saved.objectHash,d.geometryKey);assert.equal(saved.taskVersion,MODEL_VERSION);
 const task=createTransportTask(d,saved.transportConfig,saved.settings.seed),e=new Evolution(task,saved.settings);e.restore(saved);
 const actual=task.evaluate(e.archive.genes),expected=e.archive.result;
 // Math functions can differ slightly between JavaScript runtimes.
 for(const key of ['meanOffset','meanYaw','rmsYaw']){
  assert.ok(Math.abs(actual.metrics[key]-expected.metrics[key])<1e-8,key);
  actual.metrics[key]=expected.metrics[key];
 }
 assert.ok(Math.abs(actual.rank[5]-expected.rank[5])<1e-8,'rank RMS yaw');
 actual.rank[5]=expected.rank[5];
 assert.deepEqual(actual,expected);
});

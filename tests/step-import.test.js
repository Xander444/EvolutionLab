import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {Worker} from 'node:worker_threads';
import {stepGeometry,stepMover,stepGuide,stepFluid} from '../dist/lib/step-parts.js';
import {createObject} from '../dist/lib/objects.js';
import {step} from '../dist/lib/cad.js';
import {makeCases,defaultTransport} from '../dist/lib/transport.js';
import {createFormulaTask,sampleTask} from '../dist/lib/expressions.js';
import {Evolution} from '../dist/lib/core.js';
import base from '../dist/data/object.json' with {type:'json'};

function box(x,y,z,offset=0){
 const vertices=[0,z].flatMap(h=>[offset,0,h,x+offset,0,h,x+offset,y,h,offset,y,h]);
 return {vertices,indices:[0,1,2,0,2,3,4,5,6,4,6,7]};
}

test('offline CAD reader reimports both independent STEP wall solids and fits a single side',async()=>{
 const html=fs.readFileSync(new URL('../Evolution_Lab.html',import.meta.url),'utf8');
 const source=JSON.parse(html.match(/window\.EVOLUTION_STEP_SOURCE=(.*);\n/)[1]);
 const w=new Worker("const {parentPort}=require('node:worker_threads');globalThis.postMessage=m=>parentPort.postMessage(m);\n"+source+
 "\nparentPort.on('message',data=>globalThis.onmessage({data}));",{eval:true});
 try{
  const parts=await new Promise((resolve,reject)=>{
   w.once('message',m=>m.error?reject(Error(m.error)):resolve(m.parts));
   w.once('error',reject);
   w.postMessage(new TextEncoder().encode(step(base.baseline)));
  });
  assert.equal(parts.length,2);
  const geo=stepGeometry(parts);
  const fit=stepGuide(geo,'pair',base.baseline);
  assert.ok(Math.abs(fit.genes.mouth-208)<.1);
  assert.ok(Math.abs(fit.genes.throat-96)<.01);
  assert.ok(fit.error<.5);
  assert.ok(Math.abs(fit.stock-6)<.01);
  assert.equal(fit.height,77);
  for(const side of ['left','right']){
   const body=parts.find(m=>m.name.startsWith(side));
   const single=stepGuide(stepGeometry([body]),side,base.baseline);
   assert.ok(single.error<.5);
   assert.equal(single.genes.throat,96);
  }
 }finally{await w.terminate()}
});

test('assembly axes, dimensions, convex outlines and saved component data stay consistent',()=>{
 const parts=[box(45,30,10),box(20,10,15,45)];
 const geo=stepGeometry(parts);
 assert.deepEqual(geo.size,[65,30,15]);
 assert.deepEqual(stepGeometry(parts,'ZYX',true).size,[15,30,65]);
 assert.throws(()=>stepGeometry(parts,'XXX'));
 const mover=stepMover(geo,'Block pair'),d=createObject(base,mover);
 assert.equal(d.stepHulls.length,2);
 assert.equal(d.shapes[0].contact.length,5);
 assert.equal(d.geometryKey,createObject(base,JSON.parse(JSON.stringify(mover))).geometryKey);
 assert.throws(()=>stepMover(stepGeometry([box(25,40,0)]),'Plate'));
 assert.throws(()=>createObject(base,{...mover,hulls:[[[0,0,0]]]}));
 assert.throws(()=>stepGuide(geo,'pair',base.baseline));
});
test('STEP solids actually run in 3D using their travel axis and floor orientation',async()=>{
 const {simulate3D}=await import('../dist/lib/physics3d.js');
 const data=createObject(base,stepMover(stepGeometry([box(80,40,25)]),'Rectangular body'));
 const config={...defaultTransport,physics3D:1};
 const cases=makeCases(5,12,config,data);
 assert.ok(cases.every(q=>q.orientation!=='upright'));
 const q={...cases[0],offset:0,yaw:0,scale:1};
 const r=simulate3D(data.baseline,q,data,{config,trace:true});
 assert.equal(r.status,'delivered');
 assert.equal(r.finishState,'end-a-first');
 assert.equal(r.headContacts,0);
 assert.ok(r.frames.length>5);
});
test('fluid parts map independent measurements and require real top openings',()=>{
 const geo=stepGeometry([box(4,9,2)]);
 assert.deepEqual(stepFluid(geo,'slot',{}),{width:9,depth:4});
 assert.throws(()=>stepFluid(geo,'lid',{}),/slot/);
 assert.throws(()=>stepFluid(geo,'cup',{}),/bore/);
 assert.deepEqual(stepFluid(stepGeometry([box(2,2,10)]),'vent',{}),{vent:2});
});
test('manual formula starting values reach the search and reject invalid STEP assignments',()=>{
 const seed={width:.04,height:.03};
 const task=createFormulaTask({...sampleTask,seed});
 assert.deepEqual(new Evolution(task).population[0].genes,seed);
 assert.throws(()=>createFormulaTask({...sampleTask,seed:{width:50}}),/outside bounds/);
});

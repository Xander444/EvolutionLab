import test from 'node:test';
import assert from 'node:assert/strict';
import {Evolution} from '../dist/lib/core.js';
import {createObject} from '../dist/lib/objects.js';
import {createFormulaTask} from '../dist/lib/expressions.js';
import {defaultTransport,confirmationCases,confirmCandidate,trainingCases} from '../dist/lib/transport.js';
import bars from '../scripts/bars.json' with {type:'json'};
import base from '../dist/data/object.json' with {type:'json'};

test('integer grid covers all 100 cut plans including rejected plans within the budget',()=>{
 const task=createFormulaTask(bars);
 const e=new Evolution(task,{adaptive:2,population:17,generations:6});
 for(let j=0;j<6;j++){
  if(j)e.breed();
  e.population.forEach((_,i)=>e.evaluateOne(i));
  e.finishGeneration();
 }
 assert.equal(e.evaluations,100);
 assert.equal(e.archive.result.metrics.peak,2585);
 assert.equal(new Evolution(task,{adaptive:2,population:17,generations:5}).gridSize,0);
});

test('strict carton cases exclude automatic upright credit and use independent reproducible banks',()=>{
 const data=createObject(base,{kind:'box',length:120,width:60});
 const c={...defaultTransport,strictSearch:1,maxOffset:40,maxYaw:45};
 const banks=confirmationCases(data,c,42,10);
 assert.deepEqual(banks,confirmationCases(data,c,42,10));
 assert.notEqual(banks[0].seed,confirmationCases(data,c,42,11)[0].seed);
 assert.notEqual(banks[0].cases[0].speed,trainingCases(c,42,data)[0].speed);
 assert.equal(banks[1].maxOffset,55);
 assert.equal(banks[1].maxYaw,75);
 assert.ok(banks.every(b=>b.cases.every(q=>q.pose!==12)));
 assert.ok(trainingCases(c,42,createObject(base)).some(q=>q.pose===12));
});

test('confirmation protects the starting guide against noise, stress loss and passage tradeoffs',()=>{
 const row=(goodFinish,status='delivered',pose=0)=>({goodFinish,status,pose});
 const bank=n=>({rows:Array.from({length:25},(_,i)=>[row(false),row(i<n)])});
 assert.equal(confirmCandidate([bank(1),bank(1)],true,.65).promote,false);
 assert.equal(confirmCandidate([bank(10),bank(10)],false,.65).promote,false);
 assert.equal(confirmCandidate([bank(10),bank(10)],true,.65).promote,true);
 const b=bank(10);
 b.rows[24]=[row(true,'delivered',1),row(false,'delivered',1)];
 assert.equal(confirmCandidate([bank(10),b],true,.65).promote,false);
 b.rows[24]=[row(false),row(false,'stalled')];
 assert.equal(confirmCandidate([bank(10),b],true,.65).promote,false);
 assert.equal(confirmCandidate([bank(10),b],true,.65,5).promote,true);
 assert.equal(confirmCandidate([bank(10),b],true,1,5).promote,false);
 b.rows[24]=[row(false),row(false,'numerical')];
 assert.equal(confirmCandidate([bank(10),b],true,.65,5).promote,false);
});

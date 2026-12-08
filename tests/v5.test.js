import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {Evolution,blend,rng} from '../dist/lib/core.js';
import {createObject} from '../dist/lib/objects.js';import {sidePoses} from '../dist/lib/poses.js';
import {createTransportTask,makeCases,defaultTransport,trainingCases,transportRank,repairDesign,geneDefinitions} from '../dist/lib/transport.js';
import {cadSolids,step} from '../dist/lib/cad.js';
const data=createObject(JSON.parse(fs.readFileSync(new URL('../dist/data/object.json',import.meta.url))));
test('additional pose is independently confirmed and samples its supported COM range',()=>{
 assert.equal(sidePoses(data,2).length,3);assert.equal(sidePoses(data,0).length,2);
 const rows=makeCases(900,271,{...defaultTransport,poseMode:2},data),extra=rows.filter(q=>q.pose===15);
 assert.ok(extra.length>100);assert.ok(extra.every(q=>q.com>=28&&q.com<=38));
 const proof=data.balanceEvidence.clusters.find(x=>x.decision.startsWith('included'));assert.equal(proof.cluster,0);assert.deepEqual(proof.returns,[30,26]);
 assert.ok(data.balanceEvidence.clusters.find(x=>x.cluster===2).decision.startsWith('not repeatable'));
});
test('training banks are independent, balanced and worst-bank ranked',()=>{
 const config={...defaultTransport,cases:9,trainingBanks:3},cases=trainingCases(config,91,data),task=createTransportTask(data,config,91);
 assert.deepEqual(task.cases,cases);assert.equal(cases.length,27);assert.equal(new Set(cases.map(q=>q.id)).size,27);
 for(let bank=0;bank<3;bank++)assert.equal(cases.filter(q=>q.bank===bank&&q.orientation==='upright').length,2);
 assert.notEqual(cases[0].speed,cases[9].speed);
 const r=task.evaluate(data.baseline);assert.equal(r.metrics.bankMetrics.length,3);assert.equal(r.metrics.worstBankGood,Math.min(...r.metrics.bankMetrics.map(x=>x.goodFinishRate)));
 const base={goodFinishRate:.8,pass:1,rmsYaw:4,recoveryAttempts:0,n:10,meanTime:2};
 assert.ok(transportRank({...base,worstBankGood:.7},config,true,data.baseline)[1]<transportRank({...base,goodFinishRate:.9,worstBankGood:.5},config,true,data.baseline)[1]);
});
test('categorical crossover never invents an intermediate family without mutation',()=>{
 const task={genes:[{key:'curve',min:0,max:2,integer:true,categorical:true}]},r=rng(4);
 for(let i=0;i<300;i++)assert.ok([0,2].includes(blend(task,{curve:0},{curve:2},r,0,.5,true).curve));
});
test('adaptive duplicate avoidance terminates on finite gene spaces and resumes after stagnation',()=>{
 const task={id:'finite',version:'1',genes:[{key:'x',min:0,max:1,integer:true,categorical:true}],evaluate:g=>({viable:true,rank:[0],metrics:{x:g.x}})},e=new Evolution(task,{population:8,generations:15,adaptive:1});
 for(let i=0;i<10;i++){e.population.forEach((_,i)=>e.evaluateOne(i));e.finishGeneration();if(i<9)e.breed()}
 assert.equal(e.history.at(-1).stagnation,9);assert.ok(e.duplicateRetries>0);
 const s=JSON.parse(JSON.stringify(e.snapshot())),b=new Evolution(task,s.settings);b.restore(s);e.breed();b.breed();assert.deepEqual(e.population,b.population);
 assert.throws(()=>b.restore({...s,lastImprovement:NaN}),/adaptive checkpoint/);
});
test('STEP walls have closed oriented topology, positive volume and explicit millimetres',()=>{
 const solids=cadSolids(data.baseline,data.originalContour);assert.equal(solids.length,2);
 for(const s of solids){const edges=new Map();for(const f of s.faces)for(let i=0;i<f.length;i++){const a=f[i],b=f[(i+1)%f.length],key=[Math.min(a,b),Math.max(a,b)].join(',');const e=edges.get(key)||[];e.push(a<b?1:-1);edges.set(key,e)}assert.ok([...edges.values()].every(e=>e.length===2&&e[0]+e[1]===0));assert.ok(s.volume>47000);assert.equal(Math.min(...s.vertices.map(v=>v[2])),data.railBottom);assert.equal(Math.max(...s.vertices.map(v=>v[2])),data.railTop)}
 const text=step(data.baseline,data.originalContour);assert.equal((text.match(/ = FACETED_BREP\(/g)||[]).length,2);assert.match(text,/SI_UNIT\(\.MILLI\.,\.METRE\.\)/);assert.ok(text.endsWith('END-ISO-10303-21;\n'));assert.doesNotMatch(text,/NaN|Infinity/);
});
test('CAD export rejects invalid heights and thicknesses and handles all curve families',()=>{
 for(const options of [{top:0},{stock:0},{stock:NaN},{bottom:-1}])assert.throws(()=>step(data.baseline,null,options));
 for(const curve of [0,1,2]){const g=repairDesign({...data.baseline,curve,left1:12,right3:-10},defaultTransport);assert.equal(cadSolids(g).length,2);assert.doesNotMatch(step(g),/NaN/)}
});

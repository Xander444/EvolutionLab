import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createObject} from '../dist/lib/objects.js';
import {makeCases,trainingCases,defaultTransport,createTransportTask,summarize,transportRank} from '../dist/lib/transport.js';

const data=createObject(JSON.parse(fs.readFileSync(new URL('../dist/data/object.json',import.meta.url))));
const sides=data.restingSidePoses.map(p=>p.index);

test('default training and holdout budgets repeatedly cover both observed sides and both ends',()=>{
 for(const [count,perSide] of [[150,60],[600,240],[3000,1200],[9000,3600]]){
  const cases=makeCases(count,91831,defaultTransport,data);
  for(const pose of sides){
   const rows=cases.filter(q=>q.pose===pose);
   assert.equal(rows.length,perSide);
   for(const end of ['end-a','end-b'])assert.equal(rows.filter(q=>q.orientation===end).length,perSide/2);
   assert.ok(rows.some(q=>q.offset===-50));assert.ok(rows.some(q=>q.offset===50));
   assert.ok(rows.some(q=>Math.abs(Math.cos(q.yaw))<1e-8));
   assert.ok(rows.some(q=>q.wall<.12));assert.ok(rows.some(q=>q.wall>.3));
   assert.equal(new Set(rows.map(q=>JSON.stringify([q.offset,q.yaw,q.speed,q.wall,q.floor,q.com]))).size,perSide);
  }
  assert.equal(cases.filter(q=>q.pose===12).length,count/5);
 }
 const cases=trainingCases(defaultTransport,91831,data);
 for(const pose of sides)assert.equal(cases.filter(q=>q.pose===pose).length,180);
});

test('small and odd budgets never omit a side or couple it to approach direction',()=>{
 for(let seed=0;seed<30;seed++)for(const n of [3,4,5,6,7,9,11,149,151,299]){
  const rows=makeCases(n,seed,defaultTransport,data),counts=sides.map(p=>rows.filter(q=>q.pose===p).length);
  assert.ok(counts.every(n=>n>0));assert.ok(Math.abs(counts[0]-counts[1])<=1);
  for(const end of ['end-a','end-b']){
   const a=sides.map(p=>rows.filter(q=>q.pose===p&&q.orientation===end).length);
   assert.ok(Math.abs(a[0]-a[1])<=1);
  }
 }
});

test('new holdout seeds use independent conditions with identical side quotas',()=>{
 const banks=[902781,902782,902783].map(seed=>makeCases(3000,seed,defaultTransport,data));
 for(const pose of sides)assert.equal(banks.flat().filter(q=>q.pose===pose).length,3600);
 const signatures=banks.map(b=>new Set(b.map(q=>JSON.stringify([q.pose,q.yaw,q.speed,q.wall,q.floor,q.com]))));
 for(let i=1;i<signatures.length;i++)assert.ok([...signatures[i]].every(x=>!signatures[0].has(x)));
});

test('side summaries keep failures in the denominator and exclude upright from side score',()=>{
 const row=(pose,goodFinish,status='delivered')=>({pose,poseName:pose===12?'Upright':'Side',orientation:pose===12?'upright':'end-a',goodFinish,status,finishState:goodFinish?(pose===12?'upright':'end-a-first'):'other',yaw:goodFinish?0:30,time:1,offset:0,maxDepth:0,retries:0});
 const m=summarize([row(sides[0],true),row(sides[0],false,'stalled'),row(sides[1],false),...Array.from({length:10},()=>row(12,true))],defaultTransport);
 assert.equal(m.worstSideGood,0);assert.equal(m.worstSidePass,.5);
 assert.equal(m.poseMetrics.find(p=>p.pose===sides[0]).goodFinishRate,.5);
 assert.equal(m.goodFinishes,11);
 const base={goodFinishRate:.8,pass:1,worstBankGood:.8,rmsYaw:4,recoveryAttempts:0,n:100,meanTime:2};
 const good=transportRank({...base,worstSideBankGood:.4},defaultTransport,true,data.baseline);
 const bad=transportRank({...base,goodFinishRate:.95,worstBankGood:.95,worstSideBankGood:.2},defaultTransport,true,data.baseline);
 assert.ok(good[1]<bad[1]);
});

test('candidate fitness ranks the weakest side within the weakest training bank',()=>{
 const config={...defaultTransport,cases:30,trainingBanks:3};
 const m=createTransportTask(data,config,91).evaluate(data.baseline).metrics;
 assert.equal(m.worstSideBankGood,Math.min(...m.bankMetrics.flatMap(b=>b.poseMetrics.filter(p=>p.pose!==12).map(p=>p.goodFinishRate))));
 for(const bank of m.bankMetrics)for(const side of sides)assert.equal(bank.poseMetrics.find(p=>p.pose===side).n,12);
});

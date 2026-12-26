import test from 'node:test';
import assert from 'node:assert/strict';
import {Evolution} from '../dist/lib/core.js';
import {createFormulaTask} from '../dist/lib/expressions.js';
import cases from './design-cases.json' with {type:'json'};

function run(spec,seed,population=24,generations=40){
 const task=createFormulaTask(spec);
 let calls=0;
 const evaluate=task.evaluate;
 task.evaluate=g=>{calls++;return evaluate(g)};
 const e=new Evolution(task,{adaptive:2,seed,population,generations});
 for(let i=0;i<generations;i++){
  if(i)e.breed();
  assert.equal(e.population.length,population);
  e.population.forEach((_,j)=>e.evaluateOne(j));
  e.finishGeneration();
  assert.equal(e.evaluations,calls);
  assert.ok(calls<=(i+1)*population);
 }
 assert.deepEqual(e.archive.result,evaluate(e.archive.genes));
 return e;
}

for(const {id,spec,target,tol} of cases){
 test('Strict formula '+id+' • '+spec.name,()=>{
  for(let seed=1;seed<=20;seed++){
   const {archive:{result}}=run(spec,seed);
   if(target===null){
    assert.equal(result.viable,false);
    assert.equal(result.rank[0],1,'must reject on constraints, not arithmetic');
   }else{
    assert.equal(result.viable,true,'seed '+seed);
    const value=result.metrics[spec.objectives[0].metric];
    assert.ok(Math.abs(value-target)<=tol+1e-9,'seed '+seed+' got '+value);
   }
  }
 });
}

test('repair finds a narrow shifted constraint through a derived metric',()=>{
 const e=run({
  genes:[{key:'p',min:-9,max:5},{key:'q',min:0,max:400}],
  metrics:[{key:'total',expression:'2*p+q'},{key:'utility',expression:'-((p+2)^2+(q-136)^2)'}],
  constraints:[{expression:'abs(total-132)',op:'<=',limit:.0001}],
  objectives:[{metric:'utility',direction:'max'}]
 },86);
 assert.equal(e.history[0].survivors,0);
 assert.ok(e.archive.result.viable);
 assert.ok(Math.abs(e.archive.result.metrics.total-132)<=.0001);
 assert.ok(e.archive.result.metrics.utility>-.001);
});

test('invalid neighbour arithmetic stays rejected and a small mixed population stays in bounds',()=>{
 const spec={
  genes:[{key:'height',min:-1,max:3},{key:'count',min:0,max:1,integer:true}],
  metrics:[{key:'weight',expression:'sqrt(height)+count'}],
  objectives:[{metric:'weight',direction:'target',target:1}]
 };
 for(const pop of [4,6,12,24]){
  const e=run(spec,381,pop);
  assert.ok(e.archive.result.viable);
  assert.equal(e.archive.result.metrics.weight,1);
  for(const x of e.population){
   assert.ok(Number.isInteger(x.genes.count));
   if(x.genes.height<0)assert.equal(x.result.viable,false);
  }
 }
});

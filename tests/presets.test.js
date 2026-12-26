import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {searchSizes,matchSearchSize} from '../dist/lib/presets.js';
import {createObject} from '../dist/lib/objects.js';
import {trainingCases,defaultTransport,createTransportTask} from '../dist/lib/transport.js';

test('planar presets generate the specified case banks and search budgets',()=>{
 const data=createObject(JSON.parse(fs.readFileSync(new URL('../dist/data/object.json',import.meta.url))));
 for(const [key,perDesign,total,unseen] of [['explore',150,576000,1500],['precision',4800,691200,15000],['extensive',4800,13824000,15000]]){
  const size=searchSizes.planar[key],config={...defaultTransport,...size,physics3D:0};
  createTransportTask(data,config,42);
  const rows=trainingCases(config,42,data);
  assert.equal(rows.length,perDesign);
  assert.equal(new Set(rows.map(q=>q.bank)).size,size.trainingBanks);
  assert.equal(size.population*size.generations*rows.length,total);
  assert.equal(size.validationCases,unseen);
  assert.equal(searchSizes.physical[key],undefined);
  assert.equal(searchSizes.formula[key],undefined);
 }
});
test('each mode recognizes its own sizes and clears selection for manual edits',()=>{
 for(const [mode,sizes] of Object.entries(searchSizes)){
  for(const [name,size] of Object.entries(sizes)){
   assert.equal(matchSearchSize(mode,size),name);
   assert.equal(matchSearchSize(mode,{...size,generations:size.generations+1}),undefined);
  }
 }
 assert.equal(matchSearchSize('planar',{...searchSizes.planar.extensive,trainingBanks:3}),undefined);
});

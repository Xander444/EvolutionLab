import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {lidSetup,lidGenes,lidRecord} from '../dist/lib/lid-schema.js';
const input=JSON.parse(fs.readFileSync(new URL('../examples/advanced-lid.json',import.meta.url)));
const s=lidSetup(input);
test('supplied v2 example round trips, preserves extensions and diagnoses invalid options',()=>{
 assert.deepEqual(lidSetup(s),s);assert.deepEqual(s.warnings,[]);
 const custom=lidSetup({...input,lid:{...input.lid,extra:5},note:'x'});
 assert.equal(custom.lid.extra,5);assert.equal(custom.warnings.length,2);
 for(const bad of [{guard:false},{seed:-1},{cup:{height:3}},{motion:'unknown'},{searchSpace:{depth:[0,6,.5]}},{lid:{guardEnabled:1}},{validation:{motions:[]}},{fluid:{density:0}},{locks:['fake']}])assert.throws(()=>lidSetup({...input,...bad}));
 assert.throws(()=>lidRecord([[0,1],[0,2]]));assert.equal(lidRecord('t,x,y,z\n0,1,2,3\n1,2,3,4').length,2);
});
test('mixed variables respect locks, conditional guards, categorical values and continuous dimensions',()=>{
 const config=lidSetup({...s,locks:['width'],searchSpace:{...s.searchSpace,shape:['rounded','circle'],baffles:[0,3,1],depth:[2,6,0]}});
 const {decode,seed}=lidGenes(config);
 const g=decode({...seed,width:7,depth:3.123,guardEnabled:0,gap:0,shape:1,baffles:2});
 assert.equal(g.depth,3.123);assert.equal(g.gap,4);assert.equal(g.width,9);assert.equal(g.shape,'circle');assert.equal(g.baffles,0);
});
import init from '../dist/vendor/manifold.js';
import {lidGeometry} from '../dist/lib/lid-shape.js';
import {lidSolid,lidExport} from '../dist/lib/lid-solid.js';
test('connected manifold with through holes, recess, guard, baffles and lip',async()=>{
 const kernel=await init();kernel.setup();
 for(const patch of [{},{slotElevation:-3,baffles:1,drainWidth:3},{guardEnabled:false,lipHeight:0,deckDome:3,shape:'ellipse',slotElevation:5}]){
  const setup={...s,lid:{...s.lid,...patch}},geo=lidGeometry(setup);
  const mesh=lidSolid(kernel,setup,false);
  assert.ok(Math.abs(geo.material-mesh.volume)<.3);
  assert.equal(lidExport(mesh,'stl').byteLength,84+mesh.indices.length/3*50);
 }
});

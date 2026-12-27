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
import {lidFilm} from '../dist/lib/lid-film.js';
import {lidMotion,lidFrequency,lidRise,lidWeightsAt} from '../dist/lib/lid-motion.js';
import {simulateLid,lidPressure,lidOrifice} from '../dist/lib/lid-flow.js';
function trial(patch,motion,level=1,opts={}){
 const cfg={...s,lid:{...s.lid,...patch}};
 return simulateLid(cfg,lidGeometry(cfg),lidMotion(cfg,{motion,...opts},level),true);
}
test('hydrostatics, signed outflow, first cylindrical mode, tilt and transverse acceleration',()=>{
 assert.equal(lidPressure(1000,9.81,100),981);
 assert.equal(lidPressure(1000,9.81,50),490.5);
 assert.ok(Math.abs(lidOrifice(.62,20,-981,1000)+12.4*Math.sqrt(1.962))<1e-10);
 assert.ok(Math.abs(lidFrequency(45,90)-3.186)<.01);
 const frame=lidMotion(s,{motion:'sip',angle:45}).frames[240];
 assert.ok(Math.abs(lidRise(frame,lidWeightsAt(30,0,45))-30)<1e-6);
 const a=lidMotion(s,{motion:'brake',azimuth:90}).frames[9];
 assert.ok(a.by>0&&Math.abs(a.bx)<1e-9);
});
test('circular basin and communicating film cells conserve volume up to overflow',()=>{
 const g={...s.lid,drainSlope:0},geo=lidGeometry(s,g),film=lidFilm(geo,g,s.fluid,2);
 const still={gz:9.81,fx:0,fy:0};
 assert.ok(Math.abs(film.capacity-Math.PI*geo.lipR**2*g.lipHeight/1000)<1e-10);
 film.ml.set(film.area.map(a=>a*2));
 for(let j=0;j<100;j++)assert.equal(film.step(still,.002),0);
 assert.ok(film.ml.every((x,i)=>Math.abs(x-2*film.area[i])<1e-9));
 film.ml.set(film.area.map(a=>a*4));
 const vol=film.total();let loss=0;
 for(let j=0;j<8000;j++)loss+=film.step(still,.001);
 assert.ok(loss>0&&Math.abs(film.total()+loss-vol)<1e-8&&Math.abs(film.total()-film.capacity)<.15);
});
test('drinking onset follows elevation, vent restriction reduces flow, guard adds resistance',()=>{
 const raised=trial({slotElevation:6},'sip'),lower=trial({slotElevation:-4},'sip'),base=trial({},'sip');
 assert.ok(lower.first<base.first&&base.first<raised.first);
 assert.ok(lower.flow>base.flow&&base.flow>raised.flow);
 assert.ok(trial({vent:1},'sip').flow<base.flow&&trial({guardEnabled:false},'sip').flow>base.flow);
 assert.ok(trial({vent:1},'blocked').flow<trial({vent:1},'sip').flow);
});
test('stationary cup, drainage, lip interception, no volume lost or double counted',()=>{
 assert.equal(trial({},'still').escaped,0);
 const flat=trial({lipHeight:0},'walk',2),lip=trial({},'walk',2);
 assert.ok(flat.escaped>lip.escaped&&lip.returned>0);
 for(const r of [flat,lip,trial({drainWidth:4},'return',2),trial({},'tip'),trial({},'turn')]){
  assert.ok(r.error<1e-8);assert.ok(r.frames.every(f=>f.cup>=0&&f.surface>=0&&f.channel>=-1e-9));
 }
});
test('paired finer grids and shorter time steps agree for smooth drinking and symmetric acceleration',()=>{
 const a=trial({},'sip',2),b=trial({},'sip',3),c=trial({},'sip',2,{hz:288});
 assert.ok(Math.abs(a.flow-b.flow)<.2&&Math.abs(a.flow-c.flow)<.2);
 assert.ok(Math.abs(trial({},'walk',2,{azimuth:45}).escaped-trial({},'walk',2,{azimuth:-45}).escaped)<.03);
});
import {lidSearch,lidCases,lidEvaluate} from '../dist/lib/lid-search.js';
test('sealed candidates fail, locked mixed search resumes exactly and holdout is separate',async()=>{
 const cfg=lidSetup({...s,cup:{...s.cup,duration:1},locks:['vent'],budget:'custom',custom:[6,2,2,4]});
 assert.equal(lidEvaluate({...cfg,blockage:1},cfg.lid,lidCases(cfg,2)).viable,false);
 let snap;
 const a=await lidSearch(cfg,{progress:(h,get)=>{if(h.generation===1)snap=structuredClone(get())}});
 const b=await lidSearch(cfg,{resume:snap});
 assert.deepEqual(b,a);assert.equal(a.g.vent,2);assert.equal(a.evaluations,12);
 assert.equal(a.candidate.rows.length,4);
 assert.notEqual(a.candidate.rows[0].conditions.phase,lidCases(cfg,2).cases[0].c.phase);
});
import {lidParticles,lidSection} from '../dist/lib/lid-section.js';
test('section intersects a triangle and an impermeable stationary vessel retains all particles',()=>{
 const mesh={vertices:[-2,-1,0,2,-1,0,0,1,0],indices:[0,1,2]};
 assert.deepEqual(lidSection(mesh,0),[[1,0,-1,0]]);
 const cfg={...s,cup:{...s.cup,height:60,duration:1,freeboard:42}};
 const result=lidParticles(cfg,lidMotion(cfg,{motion:'still'}),mesh,0,3);
 for(const f of result.frames){
  assert.equal(f.coords.length,2*result.initial);
  for(let i=0;i<f.coords.length;i+=2)assert.ok(Math.abs(f.coords[i])<45&&f.coords[i+1]>-60);
 }
});

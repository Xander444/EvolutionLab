import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {Evolution} from '../dist/lib/core.js';
import {createObject} from '../dist/lib/objects.js';
import {createTransportTask,defaultTransport,constrainWalls,designPoints,repairDesign,railSegments,makeCases,simulate} from '../dist/lib/transport.js';
import {cadSolids,step} from '../dist/lib/cad.js';
import {svg,stl} from '../dist/lib/export.js';
import {EvaluationPool} from '../dist/lib/pool.js';
import {nodeEvaluatorWorker} from '../scripts/node-workers.js';

const data=createObject(JSON.parse(fs.readFileSync(new URL('../dist/data/object.json',import.meta.url))));
const config={...defaultTransport,mirrorWalls:1,cases:15,trainingBanks:2};
const reflected=vertices=>vertices.map(([x,y,z])=>[x,-y,z].map(v=>v.toFixed(5)).join(',')).sort();
const vertexKeys=vertices=>vertices.map(v=>v.map(x=>x.toFixed(5)).join(',')).sort();

test('mirror geometry copies the full left contour for all curve families and exact reference input',()=>{
 for(const curve of [0,1,2]){
  const original={...data.baseline,curve,left1:3,left2:-2,right1:-9,right2:7};
  const g=constrainWalls(original,true),paths=designPoints(g);
  assert.deepEqual(paths.left,paths.right);
  assert.notStrictEqual(paths.left,paths.right);
  assert.deepEqual(designPoints(original),designPoints(constrainWalls(original,false)));
  assert.notDeepEqual(designPoints(original).left,designPoints(original).right);
 }
 const exact=designPoints(constrainWalls(data.baseline,true),data.originalContour);
 assert.deepEqual(exact.left,data.originalContour.left);assert.deepEqual(exact.left,exact.right);
});

test('both search modes keep every child, immigrant and repaired template symmetric',()=>{
 for(const adaptive of [0,1]){
  const task=createTransportTask(data,config,19),e=new Evolution(task,{adaptive,population:12,generations:4,seed:19});
  assert.ok(!task.genes.some(d=>d.key.startsWith('right')));
  for(let generation=0;generation<4;generation++){
   for(const p of e.population){assert.equal(p.genes.mirrorWalls,1);const paths=designPoints(p.genes);assert.deepEqual(paths.left,paths.right);}
   e.population.forEach((_,i)=>e.evaluateOne(i));e.finishGeneration();if(generation<3)e.breed();
  }
  const restored=new Evolution(task,e.settings);restored.restore(JSON.parse(JSON.stringify(e.snapshot())));
  assert.deepEqual(restored.population,e.population);
  const independent=new Evolution(createTransportTask(data,{...config,mirrorWalls:0},19),e.settings);
  assert.throws(()=>independent.restore(e.snapshot()),/version/);
 }
});

test('symmetry is fixed by settings, cannot mutate, and invalid settings are rejected',()=>{
 const task=createTransportTask(data,config,42);
 assert.equal(task.evaluate(data.baseline).viable,false);
 assert.match(task.evaluate(data.baseline).reason,/symmetry/);
 assert.equal(repairDesign({...data.baseline,mirrorWalls:1},{...config,mirrorWalls:0}).mirrorWalls,undefined);
 for(const mirrorWalls of [-1,2,.5,NaN])assert.throws(()=>createTransportTask(data,{mirrorWalls}));
});

test('STEP, STL, SVG and collision rails share the mirrored contour',()=>{
 for(const curve of [0,1,2]){
  const g=repairDesign({...data.baseline,curve,left2:-1,left3:2},config);
  const [a,b]=cadSolids(g);
  assert.deepEqual(reflected(a.vertices),vertexKeys(b.vertices));
  assert.ok(Math.abs(a.volume-b.volume)<1e-6);
  const rails=railSegments(g),half=rails.length/2;
  for(let i=0;i<half;i++){assert.equal(rails[i].ax,rails[i+half].ax);assert.equal(rails[i].ay,-rails[i+half].ay);}
  assert.equal((step(g).match(/ = FACETED_BREP\(/g)||[]).length,2);
  assert.doesNotMatch(stl(g),/NaN|Infinity/);assert.match(svg(g),/polyline/);
 }
});

test('mirrored worker simulation agrees with serial evaluation and JSON round trips',async()=>{
 const task=createTransportTask(data,config,99),g=task.repair({...data.baseline,left2:-3});
 const restored=JSON.parse(JSON.stringify({genes:g,transportConfig:config}));
 assert.deepEqual(designPoints(restored.genes),designPoints(g));
 const pool=new EvaluationPool(nodeEvaluatorWorker,2);
 try{
  await pool.init({data,config,seed:99});
  const [actual]=await pool.map([{type:'evaluate',genes:g}]);
  assert.deepEqual(actual,task.evaluate(g));
  const cases=makeCases(10,98,config,data),[rows]=await pool.map([{type:'cases',genes:g,cases}]);
  assert.deepEqual(rows,cases.map(q=>simulate(g,q,data,{config})));
 }finally{pool.close();}
});

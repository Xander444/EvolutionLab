import test from 'node:test';
import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import base from '../dist/data/object.json' with {type:'json'};
import refined from '../dist/data/refined-funnel-design.json' with {type:'json'};
import {createObject} from '../dist/lib/objects.js';
import {Evolution} from '../dist/lib/core.js';
import {controlPoints,editCheck} from '../dist/lib/editor.js';
import {cadSolids} from '../dist/lib/cad.js';
import {defaultTransport,createTransportTask,comparisonKey,constrainWalls,designPoints,
 geneDefinitions,makeCases,railSegments,wallBand,scoreTraining} from '../dist/lib/transport.js';
import {create3DTrial,wallPrisms} from '../dist/lib/physics3d.js';
import {prepareSimulation,createSimulationTask,runBatch} from '../dist/lib/simulation.js';

const data=createObject(base);
const c={...defaultTransport,cases:5,trainingBanks:1,validationCases:5};
const g=data.baseline;
test('editor control points track each curve and the complete mirrored wall',()=>{
 for(const curve of [0,1,2])for(const mirror of [false,true]){
  const genes=constrainWalls({...g,curve},mirror);
  const handles=controlPoints(genes);
  assert.equal(handles.length,mirror?6:12);
  for(const h of handles.filter(h=>h.key.endsWith('2'))){
   const moved=controlPoints({...genes,[h.key]:4}).find(v=>v.key===h.key);
   assert.ok(Math.abs((moved.y-h.y)*h.factor-4)<1e-7);
  }
 }
 assert.equal(editCheck(g,c,data).gap,96);
 assert.throws(()=>editCheck({...g,throat:130},c,data),/Exit/);
 assert.throws(()=>editCheck({...g,taper:280},c,data),/length/);
 assert.throws(()=>editCheck({...g,left2:-28},c,data),/Pinch/);
 assert.throws(()=>editCheck(g,{...c,slopeLimit:.8},data),/slope/);
});
test('locked dimensions and bend ranges survive seeds, crossover, immigrants and reload',()=>{
 const cfg={...c,mirrorWalls:1,bounds:{throat:[96,96],taper:[170,190],left1:[-3,2],curve:[1,1]}};
 const task=createTransportTask(data,cfg,559);
 const settings={seed:559,adaptive:1,population:10,generations:3};
 const e=new Evolution(task,settings);
 for(let i=0;i<3;i++){
  for(const [index,p] of e.population.entries()){
   const x=p.genes;
   assert.equal(x.throat,96);assert.equal(x.curve,1);
   assert.ok(x.taper>=170&&x.taper<=190&&x.left1>=-3&&x.left1<=2);
   assert.deepEqual(designPoints(x).left,designPoints(x).right);
   e.acceptEvaluation(index,{viable:true,rank:[index],metrics:{}});
  }
  e.finishGeneration();if(i!==2)e.breed();
 }
 const restored=new Evolution(task,settings);
 restored.restore(JSON.parse(JSON.stringify(e.snapshot())));
 assert.deepEqual(restored.population,e.population);
 for(const bounds of [{throat:[100,92]},{left1:[-80,2]},{taper:[290,300],sleeve:[80,80]},{curve:[.4,1]}])
  assert.throws(()=>geneDefinitions({...c,bounds}));
});
test('calibration uses a fixed duck COM, a fixed size and matching CAD stock/height',()=>{
 const cfg={...c,physics3D:1,wallStock:4.5,wallHeight:62,comHeight:33,sizeSpread:0};
 const cases=makeCases(10,123,cfg,data);
 assert.ok(cases.every(q=>q.scale===1&&(q.pose===12||q.com===33)));
 for(const q of [cases[0],cases[2]]){
  const trial=create3DTrial(g,q,data,{config:cfg});
  try{
   assert.ok(Math.abs(trial.body.localCom().y-.33)<1e-6);
   assert.equal(trial.guide.numColliders(),wallPrisms(designPoints(g),0,62,4.5).length);
   const pts=trial.guide.collider(0).vertices();
   const vertices=cadSolids(g,null,wallBand(data,cfg))[0].vertices;
   for(let i=0;i<pts.length;i+=3)assert.ok(vertices.some(([z,x,y])=>
    Math.abs(pts[i]*100-x)+Math.abs(pts[i+1]*100-y)+Math.abs(pts[i+2]*100-z)<.0001));
  }finally{trial.free()}
 }
 const rails=railSegments(g,null,cfg.wallStock);
 assert.equal(rails.radius,2.25);assert.equal(rails.at(-1).by,50.25);
 assert.throws(()=>createTransportTask(data,{...cfg,wallStock:0}),/stock/);
});
test('3D batch scores match direct simulations, including rejections and independent restarts',async()=>{
 const cfg={...c,physics3D:1,trainingBanks:2,cases:3};
 await prepareSimulation(cfg);
 const task=createSimulationTask(data,cfg,127);
 const designs=[{genes:g},{genes:refined.genes}];
 const block=runBatch({designs,training:true,cases:task.cases},data,cfg);
 for(const [i,{genes}] of designs.entries()){
  const rows=block.map(r=>r[i]);
  assert.deepEqual(scoreTraining(genes,rows,cfg),task.evaluate(genes));
 }
});
test('comparison keys separate solver settings, seed and geometry from search-only controls',()=>{
 const k=comparisonKey(data,c,81);
 assert.equal(k,comparisonKey(data,{...c,mirrorWalls:1,bounds:{throat:[96,96]}},81));
 for(const field of ['wallStock','wallHeight','dt','validationCases','comHeight','angleTarget','sizeSpread','speedMax'])
  assert.notEqual(k,comparisonKey(data,{...c,[field]:c[field]+1},81));
 assert.notEqual(k,comparisonKey(data,c,83));
 assert.notEqual(k,comparisonKey(createObject(base,{scale:99}),c,81));
});
test('reference bank reuse requires a matching seed, conditions and object',async()=>{
 const w=new Worker(new URL('./worker-harness.js',import.meta.url));
 function request(payload,type){
  return new Promise((res,rej)=>{
   const listen=m=>{
    if(m.type!==type&&m.type!=='error')return;
    w.off('message',listen);
    if(m.type==='error')rej(Error(m.message));else res(m.result);
   };
   w.on('message',listen);w.postMessage(payload);
  });
 }
 const init=()=>request({type:'init',data},'ready');
 const run=(seed=18,config=c,id=0)=>request({type:'validate',designID:id,
  genes:id?refined.genes:g,workers:2,validationSeed:seed,config},'validation');
 try{
  await init();
  const first=await run();assert.equal(first.referenceReused,false);assert.deepEqual(first.baseline,first.rows);
  const next=await run(18,c,1);assert.equal(next.referenceReused,true);assert.deepEqual(next.baseline,first.rows);
  assert.equal((await run(22)).referenceReused,false);
  assert.equal((await run(22,{...c,wallStock:4})).referenceReused,false);
  await init();assert.equal((await run(22,{...c,wallStock:4})).referenceReused,false);
 }finally{await w.terminate()}
});

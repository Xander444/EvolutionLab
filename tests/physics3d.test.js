import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createObject} from '../dist/lib/objects.js';
import {makeCases,defaultTransport,designPoints,transportVersion,summarize,simulate} from '../dist/lib/transport.js';
import {duckHulls} from '../dist/lib/duck-hulls.js';
import {simulate3D,wallPrisms,initialRotation,rotate,PHYSICS_3D_VERSION} from '../dist/lib/physics3d.js';
import {prepareSimulation,createSimulationTask} from '../dist/lib/simulation.js';
import {failureMaps} from '../dist/lib/analysis.js';
const base=JSON.parse(fs.readFileSync(new URL('../dist/data/object.json',import.meta.url))),data=createObject(base),config={...defaultTransport,physics3D:1};
test('assembled collider includes the 86 mm base and its entire 19 mm height',()=>{const points=duckHulls.slice(0,2).flat();assert.ok(Math.abs(Math.max(...points.map(p=>p[0]))-Math.min(...points.map(p=>p[0]))-.86)<.00001);assert.equal(Math.min(...points.map(p=>p[1])),0);assert.equal(Math.max(...points.map(p=>p[1])),.19);assert.equal(duckHulls.length,8)});
test('solid walls cover all CAD segments, full band, and mirrored thickness',()=>{const g={...data.baseline,mirrorWalls:1},p=designPoints(g),walls=wallPrisms(p,data.railBottom,data.railTop);assert.equal(walls.length,(p.left.length-1)*2);for(const w of walls){assert.equal(w.vertices.length,8);assert.deepEqual([...new Set(w.vertices.map(v=>v[1]))],[0,.77]);}const l=walls.filter(w=>w.side==='left'),r=walls.filter(w=>w.side==='right');assert.deepEqual(l.map(w=>w.vertices.map(([x,y,z])=>[-x,y,z])),r.map(w=>w.vertices));});
test('full mesh has simultaneous wall/base contacts and free changing pitch',()=>{const q=makeCases(3,123,config,data)[0],a=simulate3D(data.baseline,q,data,{config,original:data.originalContour,trace:true}),b=simulate3D(data.baseline,q,data,{config,original:data.originalContour});assert.deepEqual({...a,frames:undefined},b);assert.ok(a.baseContacts>0);assert.ok(a.maxSimultaneousContacts>1);assert.ok(a.frames.length>5);assert.ok(a.frames.every(f=>f.position.length===3&&Number.isFinite(f.rotation.w)));const initial=rotate(initialRotation(q,data.shapes[q.pose]),{x:0,y:1,z:0});assert.ok(Math.abs(initial.y-a.axis.up)>.005);assert.ok(a.maxDepth<config.penetrationLimit)});
test('moving walls far above the duck removes all wall contacts, not floor support',()=>{const q=makeCases(3,123,config,data)[0],r=simulate3D(data.baseline,q,{...data,railBottom:300,railTop:325},{config,original:data.originalContour});assert.equal(r.wallContacts,0);assert.equal(r.baseContacts,0);assert.ok(r.maxDepth<config.penetrationLimit)});
test('3D task uses independent version and deterministic engine with mirror constraints',async()=>{await prepareSimulation(config);const c={...config,mirrorWalls:1,cases:5,trainingBanks:1},task=createSimulationTask(data,c,3);assert.notEqual(task.version,transportVersion({...c,physics3D:0}));const result=task.evaluate(task.initialSeeds[1]);assert.equal(result.metrics.n,5);assert.equal(result.metrics.poseMetrics.find(p=>p.pose===13).n,2);assert.equal(result.metrics.poseMetrics.find(p=>p.pose===14).n,2);assert.throws(()=>createSimulationTask(createObject(base,{kind:'box'}),c,3),/mesh/)});
test('inverted 3D arrivals do not count as aligned just because yaw is small',()=>{const r={status:'delivered',orientation:'end-a',pose:13,poseName:'Left side',yaw:0,aligned:false,goodFinish:false,finishState:'other',time:1,offset:0,maxDepth:0,retries:0};const s=summarize([r],config);assert.equal(s.goodFinishes,0);assert.equal(s.aligned,0);assert.equal(s.firstAligned,0)});
test('failure maps retain every attempted side case and choose failed cases',()=>{const cases=makeCases(20,123,config,data),rows=cases.map((q,i)=>({status:i%2?'delivered':'stalled',goodFinish:i%2===1,yaw:i})),maps=failureMaps({cases,rows,config});assert.equal(maps.length,2);assert.equal(maps.flatMap(m=>m.cells).reduce((s,c)=>s+c.n,0),16);for(const m of maps)for(const c of m.cells)if(c.n)assert.equal(cases[c.worst].pose,m.pose)});
test('3D pooled case results agree across one and two workers',async()=>{const {EvaluationPool}=await import('../dist/lib/pool.js'),{nodeEvaluatorWorker}=await import('../scripts/node-workers.js'),cases=makeCases(6,72,config,data),jobs=cases.map(q=>({type:'cases',genes:data.baseline,original:true,cases:[q]}));const run=async size=>{const pool=new EvaluationPool(nodeEvaluatorWorker,size);try{await pool.init({data,config,seed:72});return(await pool.map(jobs)).flat()}finally{pool.close()}};const a=await run(1),b=await run(2);assert.deepEqual(a,b);assert.ok(a.every(r=>r.model===PHYSICS_3D_VERSION));assert.equal(a.length,6)});
test('planar APIs cannot silently label planar results as 3D',async()=>{const {createTransportTask,simulate,validateTransport}=await import('../dist/lib/transport.js');assert.throws(()=>validateTransport(data.baseline,data,config),/worker validation/);assert.throws(()=>simulate(data.baseline,makeCases(3,1,config,data)[0],data,{config}),/simulatePhysical/);const task=createTransportTask(data,config,3);assert.throws(()=>task.evaluate(task.seed),/createSimulationTask/)});
test('3D wall solids use the same vertices as the exported CAD walls',async()=>{const {cadSolids}=await import('../dist/lib/cad.js');for(const mirrorWalls of [0,1]){const g={...data.baseline,mouth:240,throat:104,curve:1,mirrorWalls,left1:0,left2:0,left3:0,left4:0,right1:0,right2:0,right3:0,right4:0};const cad=cadSolids(g),prisms=wallPrisms(designPoints(g),data.railBottom,data.railTop);for(const [i,side]of ['left','right'].entries()){const vertices=cad[i].vertices.map(([forward,lateral,height])=>[lateral/100,height/100,forward/100]);for(const p of prisms.filter(p=>p.side===side))for(const point of p.vertices)assert.ok(vertices.some(v=>v.every((x,k)=>Math.abs(x-point[k])<1e-9)))}}});

test('floor-level head catches the funnel walls in both observed poses and both modes',()=>{
 const cases=makeCases(3,123,config,data);
 const trialConfig={...config,recoveryMax:0};
 const original=data.originalContour;
 for(const {index:pose,name} of data.restingSidePoses){
  const q={...cases[0],pose,poseName:name,offset:0,yaw:-Math.PI/2,com:38,speed:200,scale:1};
  const planar=simulate(data.baseline,q,data,{original,config:{...trialConfig,physics3D:0}});
  assert.equal(planar.status,'stalled',name);
  assert.ok(planar.maxDepth>0 && planar.maxDepth<trialConfig.penetrationLimit,name);
  const spatial=simulate3D(data.baseline,q,data,{original,config:trialConfig});
  assert.equal(spatial.status,'stalled',name);
  assert.ok(spatial.headContacts>0,name);
  const raised=simulate3D(data.baseline,q,{...data,railBottom:52},{original,config:trialConfig});
  assert.equal(raised.headContacts,0,name);
  assert.equal(raised.status,'delivered',name);
 }
});
test('a centered COM does not count as a 3D passage when the duck overlaps the outlet edge',()=>{
 const q={...makeCases(3,123,config,data)[0],pose:13,offset:50,yaw:-Math.PI/2,com:38,speed:200,scale:1};
 const r=simulate3D(data.baseline,q,data,{original:data.originalContour,config:{...config,recoveryMax:0}});
 assert.ok(Math.abs(r.offset)<data.baseline.throat/2);
 assert.equal(r.status,'bypass');
});
test('reusing settled 3D starts preserves both side results and depth with or without the contact audit',()=>{
 const settledCases=new WeakMap(),original=data.originalContour;
 for(const {index:pose} of data.restingSidePoses){
  const q={...makeCases(3,123,config,data)[0],pose};
  const expected=simulate3D(data.baseline,q,data,{config,original,settledCases});
  const warm=simulate3D(data.baseline,q,data,{config,original,settledCases});
  assert.deepEqual(warm,expected);
  const scored=simulate3D(data.baseline,q,data,{config,original,settledCases,auditWallContacts:false});
  const score=({baseContacts,headContacts,wallContacts,maxSimultaneousContacts,contactHeightRange,...row})=>row;
  assert.deepEqual(score(scored),score(expected));
 }
});

test('pre-exit alignment recovery consumes the same bounded retry budget in planar and 3D',()=>{
 const {genes}=JSON.parse(fs.readFileSync(new URL('../dist/data/tuned-funnel-design.json',import.meta.url)));
 const settings={...defaultTransport,retryMargin:100,retryYaw:16,retreatMM:44,jogMM:27,recoveryMax:1};
 const cases=makeCases(75,492017,settings,data);
 const planar=simulate(genes,cases[26],data,{config:settings,trace:true});
 assert.equal(planar.alignmentRetry,true);
 assert.equal(planar.retries,1);
 const event=planar.events.find(e=>e.reason==='alignment');
 assert.ok(event.x>genes.taper+genes.sleeve-settings.retryMargin);
 assert.ok(event.x<genes.taper+genes.sleeve);
 const config3D={...settings,physics3D:1};
 const spatial=simulate3D(genes,cases[5],data,{config:config3D});
 assert.equal(spatial.alignmentRetry,true);
 assert.equal(spatial.retries,1);
 assert.equal(simulate3D(genes,cases[5],data,{config:{...config3D,recoveryMax:0}}).alignmentRetry,false);
 assert.equal(simulate(genes,cases[26],data,{config:{...settings,retryMargin:0}}).alignmentRetry,false);
});

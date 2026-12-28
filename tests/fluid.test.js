import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {Worker} from 'node:worker_threads';
import {fluidLid,fluidCup,fluidShape,fluidSurface,fluidWave,fluidSetup,fluidBench,runFluid,sloshHz,parseFluidCSV,fluidCAD,fluidTraceCSV} from '../dist/lib/fluid.js';
import {fluidSearch,fluidCases,fluidTrialWaves} from '../dist/lib/fluid-search.js';
const s={format:'fluid-lab-1',cup:fluidCup,lid:fluidLid,guard:true,motion:'walk',budget:'pilot',seed:42,locks:[]};
const near=(a,b,t=1e-6)=>assert.ok(Math.abs(a-b)<t,a+' vs '+b);
test('cylinder dispersion has the expected deep limit and shallow depth trend',()=>{
 near(sloshHz(fluidCup),3.18655894);
 const shallow={...fluidCup,height:60,freeboard:55};
 assert.ok(sloshHz(shallow)<sloshHz(fluidCup));
 const r=fluidShape(1),l=fluidShape(-1);
 for(let i=0;i<3;i++){near(r[i],1);near(l[i],-1);near(fluidShape(0)[i],0)}
});
test('resting and zero acceleration inputs conserve volume and never spill',()=>{
 for(const m of ['still','sine','walk','brake']){
  const run=runFluid(fluidWave({...fluidCup,acceleration:0},m),fluidLid,true,true);
  assert.equal(run.total,0);assert.equal(run.left,run.initial);
  near(run.initial,Math.PI*45**2*90/1000);
  assert.equal(run.peak,0);
 }
});
test('volume includes both ports and surface redistributes displaced water',()=>{
 for(const m of ['walk','sip','brake','sine']){
  const c={...fluidCup,angle:62};
  const w=fluidWave(c,m),r=runFluid(w,fluidLid,true,true);
  assert.ok(r.out>0);if(m==='walk')assert.ok(r.vent>0);
  let last=r.initial;
  for(const f of r.frames){
   near(f.left+f.out+f.vent,r.initial);assert.ok(f.left>=0&&f.left<=last);last=f.left;
  }
  for(const f of [r.frames[r.peakIndex],r.frames.at(-1)]){
   let mean=0;
   for(let j=1;j<=256;j++){
    const phi=Math.PI*j/257,x=Math.cos(phi);
    mean+=Math.min(c.height,Math.max(0,fluidSurface(f,x)))*2*Math.sin(phi)**2/257;
   }
   near(mean,f.mean,.1);
  }
  const fine=runFluid(fluidWave(c,m,null,480),fluidLid,true);
  near(fine.total,r.total,Math.max(.003,.02*r.total));
 }
});
test('bench reproduces the original coffee lid formula including one blocked inlet',()=>{
 const b=fluidBench(fluidCup,fluidLid,true);
 near(b.flow,11.99889347);near(b.one,9.60209055);near(b.half,10.61174341);
 const plain=fluidBench(fluidCup,fluidLid,false);
 near(plain.flow,13.30893385);near(plain.flow,plain.one);
 const saturated=fluidWave({...fluidCup,angle:0},'sip');
 assert.equal(runFluid(saturated,fluidLid,true).total,0);
});
test('motion files interpolate nonuniform samples and reject bad time or acceleration',()=>{
 const samples=parseFluidCSV('time_s,accel_m_s2\n0,0\n0.5,4\n1.5,0\n');
 const r=runFluid(fluidWave(fluidCup,'recorded',samples),fluidLid,true,true);
 near(r.frames[60].acc,2);near(r.frames[240].acc,2);
 assert.equal(r.frames.length,361);
 assert.equal(fluidTraceCSV(r).split('\n').length,r.frames.length+1);
 for(const csv of ['0,0\n0,1','1,0\n2,2','0,0\n1,NaN','0,0\n1,16','0,0\n1,','0,0\n31,1'])assert.throws(()=>parseFluidCSV(csv));
});
test('setup imports enforce bounded geometry and safe workloads',()=>{
 assert.deepEqual(fluidSetup(JSON.parse(JSON.stringify(s))),{...s,record:null});
 for(const patch of [{motion:'recorded'},{cup:{...s.cup,diameter:-2}},{lid:{...s.lid,gap:1.8}},{seed:-1},{budget:'constructor'},{guard:0}]){
  assert.throws(()=>fluidSetup({...s,...patch}));
 }
 assert.match(fluidCAD(s),/guard=true/);
 assert.match(fluidCAD({...s,guard:false}),/guard=false/);
});
test('stress tests and evolution are reproducible with locks and fresh cases',()=>{
 const input={...s,locks:['vent','width','over']};
 const a=fluidSearch(input),b=fluidSearch(input);
 assert.deepEqual(a,b);
 for(const k of input.locks)assert.equal(a.g[k],fluidLid[k]);
 assert.equal(a.base.rows.length,12);
 assert.deepEqual(a.base.rows.map(x=>x.cup),a.candidate.rows.map(x=>x.cup));
 assert.notDeepEqual(fluidCases(input,1)[0].c,fluidCases(input,1,true)[0].c);
 assert.throws(()=>fluidSearch({...s,locks:Object.keys(fluidLid)}),/Unlock/);
 const fail=fluidSearch({...s,cup:{...fluidCup,target:4},locks:['width','depth','gap','vent']});
 assert.ok(!fail.candidate.viable&&!fail.improved);
});
test('standard search improves held-out spill without closing the sip slot',()=>{
 const result=fluidSearch({...s,budget:'standard'});
 assert.ok(result.improved&&result.candidate.viable);
 assert.ok(result.candidate.metrics.mean<result.base.metrics.mean);
 assert.ok(Math.abs(result.candidate.metrics.flow-s.cup.target)<=.02*s.cup.target);
 assert.ok(result.candidate.metrics.one>=.75*s.cup.target);
 assert.ok(result.candidate.metrics.half>=.75*s.cup.target);
});
test('packaged fluid worker and module run agree',async()=>{
 const html=fs.readFileSync(new URL('../Evolution_Lab.html',import.meta.url),'utf8');
 const source=JSON.parse(html.match(/window\.EVOLUTION_FLUID_SOURCE=(.*);\n/)[1]);
 const code="import {parentPort} from 'node:worker_threads';globalThis.postMessage=m=>parentPort.postMessage(m);\n"+source+
 "\nparentPort.on('message',data=>globalThis.onmessage({data}));";
 const w=new Worker(new URL('data:text/javascript;base64,'+Buffer.from(code).toString('base64')));
 try{
  const data=await new Promise((resolve,reject)=>{
   w.on('message',m=>{if(m.result)resolve(m.result);if(m.error)reject(Error(m.error))});
   w.on('error',reject);w.postMessage(s);
  });
  assert.deepEqual(data,fluidSearch(s));
  const batch=await new Promise((resolve,reject)=>{
   w.on('message',m=>{if(m.result)resolve(m.result);if(m.error)reject(Error(m.error))});
   w.postMessage({action:'simulate',count:31,setup:s});
  });
  const actual=Array.from(fluidTrialWaves(s,31),wave=>runFluid(wave,s.lid,s.guard).total);
  assert.equal(batch.worstCase.trial,actual.indexOf(batch.worst)+1);
  assert.ok(Array.from(fluidTrialWaves({...s,motion:'sip'},8,true)).every(w=>w.motion==='sip'));
  assert.notEqual(batch.worstCase.conditions.freeboard,fluidCases(s,31,true)[batch.worstCase.trial-1].c.freeboard);
  assert.equal(batch.trials,31);
  assert.equal(batch.mean,actual.reduce((a,b)=>a+b,0)/31);
  assert.equal(batch.worst,Math.max(...actual));
 }finally{await w.terminate()}
});

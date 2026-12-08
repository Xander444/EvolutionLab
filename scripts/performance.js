import fs from 'node:fs';import os from 'node:os';import {performance} from 'node:perf_hooks';
import {createObject} from '../dist/lib/objects.js';import {createTransportTask,defaultTransport,railSegments,makeCases,simulate} from '../dist/lib/transport.js';
import {EvaluationPool} from '../dist/lib/pool.js';import {nodeEvaluatorWorker} from './node-workers.js';
const data=createObject(JSON.parse(fs.readFileSync(new URL('../dist/data/object.json',import.meta.url)))),config={...defaultTransport,cases:180};
const task=createTransportTask(data,config,61631),genes=Array.from({length:16},(_,i)=>({...data.baseline,throat:94+i/2,mouth:206+i/2}));
// Warm up the JIT before measuring the serial path.
task.evaluate(genes[0]);let start=performance.now();const serial=genes.map(g=>task.evaluate(g));const serialMS=performance.now()-start;
const pool=new EvaluationPool(nodeEvaluatorWorker,4);let parallelMS,initMS,parallel;try{start=performance.now();await pool.init({data,config,seed:61631});initMS=performance.now()-start;start=performance.now();parallel=await pool.map(genes.map(g=>({type:'evaluate',genes:g})));parallelMS=performance.now()-start}finally{pool.close()}
if(JSON.stringify(serial)!==JSON.stringify(parallel))throw Error('Parallel results diverged');
const cases=makeCases(180,61631,config,data),indexed=railSegments(data.baseline),plain=railSegments(data.baseline);delete plain.spatial;
start=performance.now();const before=cases.map(q=>simulate(data.baseline,q,data,{rails:plain,config}));const fullScanMS=performance.now()-start;
start=performance.now();const after=cases.map(q=>simulate(data.baseline,q,data,{rails:indexed,config}));const spatialMS=performance.now()-start;
if(JSON.stringify(before)!==JSON.stringify(after))throw Error('Spatial results diverged');
const result={date:new Date().toISOString(),runtime:process.version,availableParallelism:os.availableParallelism(),designs:genes.length,casesPerDesign:config.cases,workers:4,serialMS,parallelMS,workerStartupMS:initMS,speedup:serialMS/parallelMS,identicalResults:true,spatial:{cases:cases.length,fullScanMS,spatialMS,speedup:fullScanMS/spatialMS,identicalResults:true},notes:'Wall-clock timings on this host under current load; CPU quotas and competing runs affect speedup. Not a guaranteed device speed.'};
fs.writeFileSync(new URL('../dist/data/performance-v3.json',import.meta.url),JSON.stringify(result,null,2));console.log(JSON.stringify(result));

import {nodeEvaluatorWorker} from '../scripts/node-workers.js';
globalThis.createEvaluatorWorker=nodeEvaluatorWorker;
import {parentPort} from 'node:worker_threads';
globalThis.postMessage=m=>parentPort.postMessage(m);globalThis.onmessage=null;
await import('../dist/worker.js');parentPort.on('message',data=>globalThis.onmessage({data}));

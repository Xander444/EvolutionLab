import {parentPort} from 'node:worker_threads';
globalThis.postMessage=m=>parentPort.postMessage(m);globalThis.onmessage=null;
await import('../dist/evaluator.js');parentPort.on('message',data=>globalThis.onmessage({data}));

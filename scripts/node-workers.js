import {Worker} from 'node:worker_threads';
export function nodeEvaluatorWorker(){
 const w=new Worker(new URL('../tests/evaluator-harness.js',import.meta.url));
 const adapter={postMessage:m=>w.postMessage(m),terminate:()=>w.terminate(),onmessage:null,onerror:null};
 w.on('message',data=>adapter.onmessage?.({data}));w.on('error',e=>adapter.onerror?.(e));return adapter;
}

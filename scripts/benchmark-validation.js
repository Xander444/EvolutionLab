import {Worker} from 'node:worker_threads';
import {readFileSync} from 'node:fs';
import {createObject} from '../dist/lib/objects.js';
import {defaultTransport} from '../dist/lib/transport.js';

const read = name => JSON.parse(readFileSync(new URL('../dist/data/'+name+'.json',import.meta.url)));
const data = createObject(read('object'));
const config = {...defaultTransport, physics3D:1, validationCases:20};
const worker = new Worker(new URL('../tests/worker-harness.js',import.meta.url));
function request(payload, type) {
  return new Promise((resolve,reject)=>{
    function receive(m) {
      if(m.type==='error'||m.type===type) {
        worker.off('message',receive);
        if(m.type==='error')reject(Error(m.message));
        else resolve(m.result);
      }
    }
    worker.on('message',receive);
    worker.postMessage(payload);
  });
}
try {
  await request({type:'init',data},'ready');
  const start = performance.now();
  for(const [id,name] of ['refined-funnel-design','tuned-funnel-design','reference'].entries()){
    const t = performance.now();
    const result = await request({type:'validate',designID:name==='reference'?0:id+1,
      genes:name==='reference'?data.baseline:read(name).genes,workers:2,config,validationSeed:886579},'validation');
    console.log(name, Math.round(performance.now()-t)+' ms',result.metrics.goodFinishes,'good',result.metrics.delivered,'delivered',result.baselineMetrics.goodFinishes,'reference good');
    if(process.env.ROWS) console.log(JSON.stringify([result.rows,result.baseline]));
  }
  console.log('Total',Math.round(performance.now()-start),'ms');
}finally{await worker.terminate()}

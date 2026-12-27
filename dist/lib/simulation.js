import {createTransportTask,simulate,railSegments} from './transport.js';
let physicsModule=null;
export async function prepareSimulation(config,source=null){if(!config?.physics3D)return;if(!physicsModule){if(source){const url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));try{physicsModule=await import(url)}finally{URL.revokeObjectURL(url)}}else physicsModule=await import('./physics3d.js')}}
export function simulatePhysical(g,q,data,options={}){if(!options.config?.physics3D)return simulate(g,q,data,options);if(!physicsModule)throw Error('3D physics is not initialized');return physicsModule.simulate3D(g,q,data,options)}
export function createSimulationTask(data,config,seed){if(config?.physics3D&&data.objectSpec?.kind!=='irregular'&&!data.stepHulls)throw Error('Full 3D requires a STEP solid or the bundled mesh; select planar for outlines.');if(!config?.physics3D)return createTransportTask(data,config,seed,simulatePhysical);
 // Rapier snapshots include the entire solver state. Bound their memory
 // per optimizer worker as the training bank grows.
 const snapshots=new WeakMap();
 const budget=12*1024*1024;
 let cachedBytes=0;
 const settledCases={
  get:q=>snapshots.get(q),
  set(q,entry){
   if(cachedBytes+entry.snapshot.byteLength>budget)return;
   cachedBytes+=entry.snapshot.byteLength;
   snapshots.set(q,entry);
  },
  get full(){return cachedBytes>=budget-256*1024}
 };
 return createTransportTask(data,config,seed,(g,q,data,options)=>simulatePhysical(g,q,data,{...options,settledCases,auditWallContacts:false}));
}

// A job owns a small set of poses. Restore the exact settled Rapier world
// for each new guide, then release it before moving on to the next pose.
export function runBatch(job,data,config){
 const designs=job.designs.map(d=>{
  const original=d.original?data.originalContour:null;
  return {...d,original,rails:config.physics3D?null:railSegments(d.genes,original,config.wallStock)};
 });
 return job.cases.map(q=>{
  const settledCases=config.physics3D&&designs.length>1?new WeakMap():null;
  return designs.map(({genes,original,rails})=>simulatePhysical(genes,q,data,
   {dt:config.dt,config,original,rails,settledCases,auditWallContacts:!job.training}));
 });
}

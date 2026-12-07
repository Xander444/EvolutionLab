import {createTransportTask,simulate} from './transport.js';
let physicsModule=null;
export async function prepareSimulation(config,source=null){if(!config?.physics3D)return;if(!physicsModule){if(source){const url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));try{physicsModule=await import(url)}finally{URL.revokeObjectURL(url)}}else physicsModule=await import('./physics3d.js')}}
export function simulatePhysical(g,q,data,options={}){if(!options.config?.physics3D)return simulate(g,q,data,options);if(!physicsModule)throw Error('3D physics is not initialized');return physicsModule.simulate3D(g,q,data,options)}
export function createSimulationTask(data,config,seed){if(config?.physics3D&&data.objectSpec?.kind!=='irregular')throw Error('Full 3D requires the bundled duck mesh; select planar for outlines.');if(!config?.physics3D)return createTransportTask(data,config,seed,simulatePhysical);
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

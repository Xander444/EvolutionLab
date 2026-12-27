import {fluidWave,runFluid} from './lib/fluid.js';
import {fluidSearch} from './lib/fluid-search.js';

globalThis.onmessage=({data})=>{
 try{
  if(data.action==='simulate'){
    const {cup,motion,record,lid,guard}=data.setup;
    const r=runFluid(fluidWave(cup,motion,record),lid,guard);
    postMessage({result:{mean:r.total,worst:r.total,peak:r.peak,vent:r.vent,extreme:r.extreme,trials:1}});
    return;
  }
  const result=fluidSearch(data,progress=>postMessage({progress}));
  postMessage({result});
 }catch(error){postMessage({error:error.message})}
};

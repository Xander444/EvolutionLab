import {fluidSearch} from './lib/fluid-search.js';

globalThis.onmessage=({data})=>{
 try{
  const result=fluidSearch(data,progress=>postMessage({progress}));
  postMessage({result});
 }catch(error){postMessage({error:error.message})}
};

// A bounded worker pool. Results are returned in input order, independent of scheduling.
export class EvaluationPool {
 constructor(factory,size=1){this.factory=factory;this.size=size;this.workers=[];this.closed=false;this.serial=0;this.pending=new Map()}
 async init(payload){
  try{for(let i=0;i<this.size;i++){
   const w=this.factory();this.workers.push(w);
   w.onmessage=({data:m})=>{const p=this.pending.get(m.id);if(!p)return;this.pending.delete(m.id);m.error?p.reject(Error(m.error)):p.resolve(m.result)};
   w.onerror=e=>this.close(Error(e.message||'Evaluation worker failed'));
  }await Promise.all(this.workers.map(w=>this.call(w,{type:'init',...payload})));}
  catch(e){this.close(e);throw e}
 }
 call(w,job){if(this.closed)return Promise.reject(Error('Evaluation cancelled'));const id=++this.serial;return new Promise((resolve,reject)=>{this.pending.set(id,{resolve,reject});try{w.postMessage({...job,id})}catch(e){this.pending.delete(id);reject(e)}})}
 async map(jobs,onResult=()=>{}){
  const output=new Array(jobs.length);let next=0;
  await Promise.all(this.workers.map(async w=>{while(next<jobs.length){const i=next++;output[i]=await this.call(w,jobs[i]);onResult(output[i],i)}}));
  return output;
 }
 close(reason=Error('Evaluation cancelled')){if(this.closed)return;this.closed=true;for(const w of this.workers)w.terminate();for(const p of this.pending.values())p.reject(reason);this.pending.clear();this.workers=[]}
}

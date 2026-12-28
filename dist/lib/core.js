export const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
export function rng(seed=1){let a=seed>>>0;const f=()=>{a=(a+0x6D2B79F5)>>>0;let t=a;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296};f.state=()=>a;f.restore=s=>{a=s>>>0};return f}
export function gaussian(r){return Math.sqrt(-2*Math.log(Math.max(1e-12,r())))*Math.cos(2*Math.PI*r())}
export function compare(a,b){const x=a.result.rank,y=b.result.rank;for(let i=0;i<Math.max(x.length,y.length);i++){const d=(x[i]??0)-(y[i]??0);if(Math.abs(d)>1e-9)return d}return a.id-b.id}
export function normalizedGenes(task,genes){const out={};for(const d of task.genes){const v=genes[d.key];if(!Number.isFinite(v))throw Error(`Invalid gene: ${d.key}`);out[d.key]=d.integer?Math.round(clamp(v,d.min,d.max)):clamp(v,d.min,d.max)}return out}
export function randomGenes(task,r){return Object.fromEntries(task.genes.map(d=>[d.key,d.integer?Math.floor(d.min+r()*(d.max-d.min+1)):d.min+r()*(d.max-d.min)]))}
export function blend(task,a,b,r,rate,strength,coherent=false){const out={},groups={};for(const d of task.genes){const w=coherent&&d.group?(groups[d.group]??=r()):r();let x=d.categorical?(w<.5?a[d.key]:b[d.key]):w<.2?a[d.key]:w>.8?b[d.key]:w*a[d.key]+(1-w)*b[d.key];if(r()<rate){if(d.categorical){const count=d.max-d.min+1;x=d.min+((Math.round(x)-d.min+1+Math.floor(r()*(count-1)))%count)}else x+=gaussian(r)*strength*(d.max-d.min)}out[d.key]=d.integer?Math.round(clamp(x,d.min,d.max)):clamp(x,d.min,d.max)}return out}
export function geneDistance(task,a,b){return Math.sqrt(task.genes.reduce((sum,d)=>sum+((a[d.key]-b[d.key])/(d.max-d.min||1))**2,0)/task.genes.length)}
// Successively bisect a coordinate's range to search beyond the current basin.
export function dyadicPosition(i){
 let x=0;
 for(let weight=.5;i>0;weight/=2,i=Math.floor(i/2))if(i%2)x+=weight;
 return x;
}

export const defaultSettings={adaptive:0,population:24,generations:20,mutationRate:.28,mutationStrength:.16,elite:2,immigrants:.15,seed:20261201};
export class Evolution {
 constructor(task,settings={}){this.task=task;this.settings={...defaultSettings,...settings};const s=this.settings;if(![0,1,2].includes(s.adaptive))throw Error('Adaptive search must be 0, 1 or 2.');if(!Number.isSafeInteger(s.population)||s.population<4||!Number.isSafeInteger(s.generations)||s.generations<1)throw Error('Use a whole population of at least 4 and at least 1 generation.');if(task.id!=='lid-v2'&&(s.population>120||s.generations>300))throw Error('Population must be 4–120; generations 1–300.');for(const k of ['mutationRate','mutationStrength','immigrants'])if(!Number.isFinite(s[k])||s[k]<0||s[k]>1)throw Error(`Invalid ${k}`);if(!Number.isInteger(s.seed)||s.seed<0||s.seed>4294967295||!Number.isFinite(s.elite))throw Error('Seed must be an integer from 0 to 4294967295; elite count must be finite.');s.elite=clamp(Math.round(s.elite),1,Math.floor(s.population/3));this.random=rng(s.seed);this.generation=0;this.nextID=1;this.history=[];this.population=[];this.archive=null;this.cache=new Map();this.evaluations=0;this.lastImprovement=0;this.duplicateRetries=0;this.gridSize=0;
  if(s.adaptive===2&&task.id==='formula'&&task.genes.every(d=>d.integer&&Number.isSafeInteger(d.min)&&Number.isSafeInteger(d.max))){
   const count=task.genes.reduce((n,d)=>n*(d.max-d.min+1),1);
   if(count<=s.population*s.generations)this.gridSize=count;
  }
  this.makeInitial()
 }
 // Mixed-radix indexing covers each feasible or infeasible tuple once before wrapping.
 gridPopulation(){
  return Array.from({length:this.settings.population},(_,i)=>{
   let index=(this.generation*this.settings.population+i)%this.gridSize;
   const genes={};
   for(const d of this.task.genes){
    const width=d.max-d.min+1;
    genes[d.key]=d.min+index%width;
    index=Math.floor(index/width);
   }
   return this.create(genes,'integer grid');
  });
 }
 create(genes,origin,parents=[]){return{id:this.nextID++,genes:normalizedGenes(this.task,this.task.repair?this.task.repair(normalizedGenes(this.task,genes)):genes),origin,parents,born:this.generation,result:null}}
 makeInitial(){
  if(this.gridSize){this.population=this.gridPopulation();return}
  const {seed,genes}=this.task;
  const {population,adaptive,refineSeed}=this.settings;
  this.population=seed?[this.create(seed,'baseline')]:[];
  const free=genes.filter(d=>d.min<d.max);
  // A half-integral midpoint rounds upwards. Give the other central
  // integer a slot too, keeping the continuous coordinates unchanged.
  if(adaptive===2&&this.task.id==='formula'&&seed&&free.some(d=>!d.integer)){
   const lower={...seed};
   for(const d of free)if(d.integer)lower[d.key]=Math.floor(seed[d.key]);
   if(free.some(d=>lower[d.key]!==this.population[0].genes[d.key])){
    this.population.push(this.create(lower,'alternate midpoint'));
   }
  }
  // With just one adjustable dimension the standard geometry templates
  // often collapse to the same design. Cover the full interval first.
  if(adaptive===2&&this.task.id==='transport'&&!refineSeed&&free.length===1&&!free[0].categorical){
   const d=free[0],seen=new Set(this.population.map(x=>x.genes[d.key]));
   for(let i=0;i<2*population&&this.population.length<population;i++){
    const u=i<2?i:dyadicPosition(i-1);
    const x=this.create({...seed,[d.key]:d.min+u*(d.max-d.min)},'range scan');
    if(!seen.has(x.genes[d.key])){
     this.population.push(x);
     seen.add(x.genes[d.key]);
    }
   }
  }
  for(const g of this.task.initialSeeds||[]){
   if(this.population.length>=population-2)break;
   const x=this.create(g,'template');
   if(adaptive!==2||!this.population.some(p=>JSON.stringify(p.genes)===JSON.stringify(x.genes)))this.population.push(x);
  }
  while(this.population.length<population){
   const near=seed&&this.population.length<Math.ceil(population/2);
   this.population.push(this.create(near?blend(this.task,seed,seed,this.random,.8,.15):randomGenes(this.task,this.random),near?'seed mutation':'random'));
  }
 }
 evaluateOne(i){return this.evaluateItem(this.population[i])}
 evaluateItem(item){if(item.result)return item;const key=JSON.stringify(item.genes);if(this.cache.has(key))item.result=structuredClone(this.cache.get(key));else{item.result=this.task.evaluate(item.genes);if(!item.result||!item.result.rank?.length||item.result.rank.some(x=>!Number.isFinite(x)))throw Error('Task evaluator returned an invalid rank');this.cache.set(key,structuredClone(item.result));this.evaluations++}return item}
 acceptEvaluation(i,result){const item=this.population[i];if(item.result)return item;const key=JSON.stringify(item.genes);if(!result||!result.rank?.length||result.rank.some(x=>!Number.isFinite(x)))throw Error('Task evaluator returned an invalid rank');if(!this.cache.has(key)){this.cache.set(key,structuredClone(result));this.evaluations++}item.result=structuredClone(this.cache.get(key));return item}
 evaluationJobs(){const unique=new Map();for(let i=0;i<this.population.length;i++){const item=this.population[i];if(item.result)continue;const key=JSON.stringify(item.genes);if(this.cache.has(key)){item.result=structuredClone(this.cache.get(key));continue}if(!unique.has(key))unique.set(key,{genes:item.genes,indices:[]});unique.get(key).indices.push(i)}return [...unique.values()]}
 finishGeneration(){this.population.sort(compare);const best=this.population[0];if(!this.archive||compare(best,this.archive)<0){this.archive=structuredClone(best);this.lastImprovement=this.generation}const survivors=this.population.filter(x=>x.result.viable).length;const diversity=this.task.genes.reduce((sum,d)=>{const v=this.population.map(x=>x.genes[d.key]);const m=v.reduce((a,b)=>a+b,0)/v.length;return sum+Math.sqrt(v.reduce((a,b)=>a+(b-m)**2,0)/v.length)/(d.max-d.min||1)},0)/this.task.genes.length;this.history.push({generation:this.generation,best:structuredClone(this.archive),generationBest:best.id,survivors,rejected:this.population.length-survivors,diversity,evaluations:this.evaluations,stagnation:this.generation-this.lastImprovement,duplicateRetries:this.duplicateRetries});return this.history.at(-1)}
 breed(){
  const s=this.settings;this.generation++;
  if(this.gridSize){this.population=this.gridPopulation();return}
  const free=this.task.genes.filter(d=>d.min<d.max);
  const viable=this.population.filter(x=>x.result.viable),next=[],pool=viable.slice(0,Math.max(2,Math.ceil(viable.length*.65))),stagnation=this.generation-this.lastImprovement,diversity=this.history.at(-1)?.diversity??1;
  const strength=s.adaptive?Math.min(.5,s.mutationStrength*(1+Math.max(0,stagnation-3)/8)):s.mutationStrength;
  const immigrantRate=s.adaptive?Math.min(.45,s.immigrants+(diversity<.06?.15:0)+(stagnation>6?.1:0)):s.immigrants;
  const randomCount=Math.max(1,Math.round(s.population*immigrantRate)),used=new Set();
  const tournament=()=>{let best=pool[Math.floor(this.random()*pool.length)];for(let i=0;i<2;i++){const b=pool[Math.floor(this.random()*pool.length)];if(compare(b,best)<0)best=b}return best};
  for(const p of viable.slice(0,s.elite)){const x=structuredClone(p);x.origin='elite';next.push(x);used.add(JSON.stringify(x.genes))}
  if(s.adaptive===2&&this.task.refine&&this.archive){
   const base=this.archive;
   const budget=Math.min(Math.floor(.7*s.population),s.population-next.length-2);
   const parents=base.result.viable?[base.id]:[];
   const probes=new Map(next.map(x=>[JSON.stringify(x.genes),x.result]));
   this.task.refine(free,base,this.generation-1,stagnation,budget,(genes,origin)=>{
    const x=this.create(genes,origin,parents),key=JSON.stringify(x.genes);
    if(probes.has(key))return probes.get(key);
    this.evaluateItem(x);
    next.push(x);
    used.add(key);
    probes.set(key,x.result);
    return x.result;
   });
  }
  while(next.length<s.population){let child;
   for(let attempt=0;attempt<(s.adaptive?8:1);attempt++){
    if(pool.length&&next.length<s.population-randomCount){
     const a=tournament();let b=tournament();
     if(s.adaptive&&pool.length>1&&this.random()<.25){const options=pool.filter(p=>p.id!==a.id);b=options.reduce((best,p)=>geneDistance(this.task,a.genes,p.genes)>geneDistance(this.task,a.genes,best.genes)?p:best)}
     if(b.id===a.id&&pool.length>1){const others=pool.filter(p=>p.id!==a.id);b=others[Math.floor(this.random()*others.length)]}
     if(s.adaptive&&next.length<s.elite+Math.max(1,Math.floor(s.population*.2))){
      const genes={...viable[0].genes},dims=s.adaptive===2&&free.length?free:this.task.genes;
      const d=dims[Math.floor(this.random()*dims.length)];
      if(d.categorical)genes[d.key]=d.min+((genes[d.key]-d.min+1+Math.floor(this.random()*(d.max-d.min)))%(d.max-d.min+1));else if(s.adaptive===2){
       const step=Math.max(d.integer?1:0,(d.max-d.min)*Math.max(.002,s.mutationStrength*.5)*2**(-Math.min(5,Math.floor(stagnation/2))));
       genes[d.key]+=(this.random()<.5?-1:1)*step;
      }else genes[d.key]+=gaussian(this.random)*Math.max(.005,s.mutationStrength*.25)*(d.max-d.min);
      child=this.create(genes,'local mutation',[viable[0].id]);
     }else child=this.create(blend(this.task,a.genes,b.genes,this.random,s.mutationRate,strength,!!s.adaptive),'crossover',[a.id,b.id]);
    }else child=this.create(randomGenes(this.task,this.random),pool.length?'immigrant':'reseed');
    if(!used.has(JSON.stringify(child.genes))&&(s.adaptive!==2||!this.cache.has(JSON.stringify(child.genes))))break;this.duplicateRetries++;
   }
   next.push(child);used.add(JSON.stringify(child.genes));
  }
  this.population=next;
 }
 extend(generations=20){if(!Number.isInteger(generations)||generations<1||this.settings.generations+generations>300)throw Error('Total generations must stay at or below 300.');this.settings.generations+=generations}
 snapshot(){return{format:'evolution-run',gridSize:this.gridSize,version:2,taskID:this.task.id,taskVersion:this.task.version,settings:this.settings,generation:this.generation,nextID:this.nextID,rngState:this.random.state(),population:this.population,history:this.history,archive:this.archive,evaluations:this.evaluations,lastImprovement:this.lastImprovement,duplicateRetries:this.duplicateRetries}}
 restore(s){if(s.format!=='evolution-run'||s.version!==2||s.taskID!==this.task.id||s.taskVersion!==this.task.version)throw Error('This checkpoint uses a different task or model version.');if(!Array.isArray(s.population)||s.population.length!==this.settings.population||!Array.isArray(s.history)||s.history.length>(this.task.id==='lid-v2'?this.settings.generations:301))throw Error('Invalid checkpoint');if(!Number.isInteger(s.generation)||s.generation<0||s.generation>=this.settings.generations||!Number.isInteger(s.nextID)||s.nextID<1||!Number.isInteger(s.rngState)||!Number.isFinite(s.evaluations))throw Error('Invalid checkpoint state');const check=item=>{if(!item||!Number.isInteger(item.id)||item.id<1||typeof item.origin!=='string'||!Array.isArray(item.parents)||item.parents.some(x=>!Number.isInteger(x)))throw Error('Invalid checkpoint individual');const normalized=normalizedGenes(this.task,item.genes);if(this.task.genes.some(d=>normalized[d.key]!==item.genes[d.key]))throw Error('Checkpoint genes exceed task bounds');if(item.result&&(!Array.isArray(item.result.rank)||!item.result.rank.length||item.result.rank.some(x=>!Number.isFinite(x))||!item.result.metrics||typeof item.result.metrics!=='object'))throw Error('Invalid checkpoint result')};for(const item of s.population)check(item);if(s.archive)check(s.archive);for(const h of s.history){if(!Number.isInteger(h.generation)||!Number.isFinite(h.diversity))throw Error('Invalid checkpoint history');check(h.best)}if(!Number.isInteger(s.lastImprovement)||s.lastImprovement<0||s.lastImprovement>s.generation||!Number.isInteger(s.duplicateRetries)||s.duplicateRetries<0)throw Error('Invalid adaptive checkpoint state');// Extending an evolutionary run can increase the budget past the grid size.
  // Preserve its original strategy when the extended checkpoint is reloaded.
  if(!s.gridSize)this.gridSize=0;
  else if(this.gridSize!==s.gridSize)throw Error('Invalid integer grid size');
  this.generation=s.generation;this.nextID=s.nextID;this.random.restore(s.rngState);this.population=structuredClone(s.population);this.history=structuredClone(s.history);this.archive=structuredClone(s.archive);this.evaluations=s.evaluations;this.lastImprovement=s.lastImprovement??0;this.duplicateRetries=s.duplicateRetries??0;this.cache.clear()}
}

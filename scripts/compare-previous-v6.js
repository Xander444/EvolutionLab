import fs from 'node:fs';
import {createObject} from '../dist/lib/objects.js';
import {makeCases,defaultTransport,summarize,MODEL_VERSION} from '../dist/lib/transport.js';
import {EvaluationPool} from '../dist/lib/pool.js';
import {nodeEvaluatorWorker} from './node-workers.js';

// Freeze the previous published-in-files example before reading new holdouts.
// These are the same independent banks used for every v6 finalist.
const root=new URL('../',import.meta.url);
const data=createObject(JSON.parse(fs.readFileSync(new URL('dist/data/object.json',root))));
const previous=JSON.parse(fs.readFileSync(new URL('dist/data/example-design-v5.json',root)));
const config={...defaultTransport,cases:300,validationCases:3000};
const pool=new EvaluationPool(nodeEvaluatorWorker,3),tests={};
try{
 await pool.init({data,config,seed:20261251});
 for(const seed of [902781,902782,902783]){
  const cases=makeCases(config.validationCases,seed,config,data),jobs=[];
  for(let i=0;i<cases.length;i+=12)jobs.push({type:'cases',genes:previous.genes,cases:cases.slice(i,i+12)});
  const rows=(await pool.map(jobs)).flat();
  tests[seed]={seed,cases,rows,metrics:summarize(rows,config)};
 }
 fs.writeFileSync(new URL('dist/data/v6-previous-comparison.json',root),JSON.stringify({model:MODEL_VERSION,genes:previous.genes,config,tests}));
 console.log(JSON.stringify(Object.fromEntries(Object.entries(tests).map(([seed,t])=>[seed,t.metrics.poseMetrics]))));
}finally{pool.close()}

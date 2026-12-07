throw Error('Historical v2 script: use scripts/benchmark-v3.js with the current physics model.');
import fs from 'node:fs';import {createObject} from '../dist/lib/objects.js';import {validateTransport,stressConfig} from '../dist/lib/transport.js';
const data=createObject(JSON.parse(fs.readFileSync(new URL('../dist/data/object.json',import.meta.url)))),g=JSON.parse(fs.readFileSync(new URL('../source-data/previous-candidate.json',import.meta.url))).genes;
const a=validateTransport(g,data,{validationCases:600},886579),b=validateTransport(g,data,{validationCases:600,...stressConfig},919844);
fs.writeFileSync(new URL('../dist/data/previous-comparison.json',import.meta.url),JSON.stringify({description:'Previous candidate evaluated using v2 physics and the same v2 held-out banks, not old reported percentages',genes:g,operating:a.metrics,stress:b.metrics,baseline:a.baselineMetrics,stressBaseline:b.baselineMetrics},null,2));console.log(JSON.stringify({operating:a.metrics,stress:b.metrics}));

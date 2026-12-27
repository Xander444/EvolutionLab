import {stepGuide,stepMover} from './lib/step-parts.js';
import {createStepDialog,stepFields} from './lib/step-dialog.js';
import {formulaDesigner} from './lib/formula-design.js';
import {installFluids} from './lib/fluid-ui.js';
import {searchSizes,matchSearchSize} from './lib/presets.js';
import {failureMaps} from './lib/analysis.js';
import {duckHulls} from './lib/duck-hulls.js';
import {defaultObject,createObject,parseOutline,fitDiagnostics,convexHull} from './lib/objects.js';
import {defaultSettings} from './lib/core.js';
import {confirmationSize,defaultTransport,stressConfig,designPoints,createTransportTask,constraint,MODEL_VERSION,trainingCases,constrainWalls,transportVersion,inspectContour,wallBand,geneDefinitions,comparisonKey} from './lib/transport.js';
import {sampleTask,createFormulaTask} from './lib/expressions.js';
import {download,csv,svg,stl} from './lib/export.js';
import {createEditor} from './lib/editor.js';
import {step} from './lib/cad.js';
const $=id=>document.getElementById(id),pct=x=>Number.isFinite(x)?`${(x*100).toFixed(1)}%`:'—',num=x=>Number.isFinite(x)?x.toFixed(1):'—',esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fields=(where,defs)=>{$(where).innerHTML=defs.map(([key,label,value,min,max,step=1])=>`<label class="field">${label}<input id="${key}" type="number" value="${value}" min="${min}" max="${max}" step="${step}" required></label>`).join('')};
fields('searchFields',[['population','Population',6,4,120],['generations','Generations',2,1,300],['workers','Parallel workers',Math.min(8,Math.max(1,(navigator.hardwareConcurrency||2)-1)),1,8]]);fields('caseFields',[['cases','Cases per training set',10,3,1200,1],['trainingBanks','Training sets',1,1,4],['validationCases','Unseen cases',40,3,15000,1]]);fields('limitsFields',[['maxWidth','Inside width ≤',310,60,1000,.1],['maxLength','Total length ≤',360,80,1200,.1],['throatMin','Minimum gap',92,5,900,.1],['throatMax','Max exit',120,5,900,.1],['wallStock','Wall stock',6,.1,100,.1],['wallHeight','Wall height¹',0,0,500,.1],['slopeLimit','Max slope',1.25,.01,1.25,.01]]);
fields('geometryFields',[['comHeight','Duck COM (mm)',0,0,120,.1],['sizeSpread','Size ±%',-1,-1,20,.1],['maxOffset','Offset ±mm',50,0,200],['maxYaw','Side yaw ±°',90,0,180],['angleTarget','Aligned within ±°',5,1,90],['speedMin','Min speed mm/s',120,10,1000],['speedMax','Max speed mm/s',300,10,1000],['wallMin','Wall friction min',.08,0,1,.01],['wallMax','Wall friction max',.35,0,1,.01],['floorMin','Floor friction min',.2,.01,1,.01],['floorMax','Floor friction max',.65,.01,1,.01]]);fields('breedingFields',[['mutationRate','Mutation chance %',28,0,100],['mutationStrength','Mutation size %',16,0,100],['elite','Preserved elites',2,1,20],['immigrants','Fresh designs %',15,0,100]]);
fields('recoveryFields',[['recoveryMax','Maximum retries',2,0,4],['retreatMM','Retreat (mm)',30,0,80],['jogMM','Lateral jog (mm)',18,0,50],['recoverySpeed','Jog speed (mm/s)',100,20,300],['driveAcceleration','Acceleration (mm/s²)',1000,100,10000],['stallTime','Stall detection (s)',.5,.2,3,.05],['retryMargin','Pre-exit retry distance (mm, 0 is off)',0,0,150],['retryYaw','Pre-exit retry yaw (°)',16,5,90],['solverIterations','Contact iterations',12,4,32],['penetrationLimit','Invalid overlap (mm)',2,.1,3,.1]]);
$('settingsForm').reset();
const sourceData=window.EVOLUTION_EMBEDDED_DATA||await fetch('data/object.json').then(r=>{if(!r.ok)throw Error('Could not load object geometry');return r.json()});
let objectSpec={...defaultObject,name:'Duck',designName:'Funnel',endAName:'Head',endBName:'Base'},data=createObject(sourceData,objectSpec),seedGenes=null;
const worker=window.EVOLUTION_WORKER_SOURCE?new Worker(URL.createObjectURL(new Blob([window.EVOLUTION_WORKER_SOURCE],{type:'text/javascript'})),{type:'module'}):new Worker(new URL('./worker.js',import.meta.url),{type:'module'});
let ready=false,snapshot=null,selected=null,validation=null,status='ready',taskSpec=null,currentConfig={...defaultTransport,physics3D:1,cases:10,trainingBanks:1,validationCases:40},replay=null,playing=false,playTime=0,lastFrame=0,token=0,autoStarted=false,followBest=true,pendingComparison=null;
const baseline={id:0,genes:data.baseline,origin:'original CAD',parents:[],result:null};selected=baseline;$('taskEditor').value=JSON.stringify(sampleTask,null,2);
let pinned=[],overlayIndex=-1,editing=false,measured=null;
const openStep=createStepDialog();
const formulaEditor=formulaDesigner($,spec=>{
 $('taskEditor').value=JSON.stringify(spec,null,2);
 $('task').onchange();
 notice('Formula design applied. Start evolution to use these bounds and starting values.');
});
let transportSelection=null;
const editor=createEditor({
 config:readConfig,active:()=>({item:selected,data}),
 preview(){
  editing=!!editor.draft;
  if(editing){playing=false;$('playButton').textContent='Play replay'}
  setStatus(status);draw();
 },
 commit(item,c){
  editing=false;selected=item;seedGenes=structuredClone(item.genes);
  currentConfig=c;writeSettings({},c);followBest=false;
  validation=null;pendingComparison=null;measured=null;
  replay=null;playing=false;token++;snapshot=null;autoStarted=false;
  clearPopulation();renderValidation();renderStats();renderGenes();populateCases();
  setStatus('ready');draw();requestReplay();notice('');
 }
});
function notice(message,error=false){$('notice').hidden=!message;$('notice').textContent=message||'';$('notice').className=error?'error':''}
const busy=()=>status==='running'||status==='validating';
function setStatus(s){
 if(status==='validating'&&s!=='validating'&&!validation)renderValidation();
 status=s;
 $('task').disabled=$('designSTEP').disabled=$('filesSTEP').disabled=busy()||editing;
 $('formulaDesign').disabled=busy();
 $('draftNote').hidden=!editing||$('experiment').hidden;
 for(const field of $('objectPanel').querySelectorAll('input,select,button'))field.disabled=busy()||editing;
 $('tryDesign').title='Compare the selected geometry with the reference on 20 cases using the current test seed.';



 document.querySelector('.history').hidden=!snapshot&&!busy();
 $('runProgress').hidden=!busy();
 $('stopRun').textContent=s==='validating'?'Cancel test':'Pause';
 if(!busy()){$('runLabel').textContent='';$('runMeter').value=0}
 if(busy()&&!$('runLabel').textContent)$('runLabel').textContent=s==='running'?'Starting search…':'Preparing paired cases…';
 $('actionbar').hidden=!!taskSpec;
 $('viewStart').disabled=busy()||editing;
 for(const input of $('limitsFields').querySelectorAll('input'))input.disabled=busy();
 for(const id of ['tryDesign','referencePreset','pinDesign','physics3D','mirrorWalls','exportDesign'])$(id).disabled=busy()||!!taskSpec||editing||!ready;
 for(const id of ['replayBar','timelineBar'])$(id).hidden=!!taskSpec||editing;
 $('fitPanel').hidden=!!taskSpec;
 $('measurements').hidden=!!taskSpec;
 $('measurements').classList.toggle('pending',editing);
 const names={ready:'Ready to evolve',running:'Evolution running',paused:'Paused',complete:'Search complete',validating:'Testing unseen cases'};$('statusBadge').textContent=names[s]||s;$('statusBadge').className='status'+(busy()?' busy':'');$('pauseButton').disabled=!busy()&&!(s==='paused'&&snapshot);$('pauseButton').textContent=s==='paused'?'Resume':'Pause';$('stepButton').disabled=busy()||s==='complete'||!snapshot;$('startButton').disabled=$('load3DExample').disabled=$('loadRefinedFunnel').disabled=$('loadExampleRun').disabled=!ready||busy();$('firstAttemptButton').disabled=$('fineStepButton').disabled=$('validateButton').disabled=$('stressButton').disabled=!ready||busy()||!!taskSpec;for(const id of ['exportSTEP','exportSTL','exportSVG','loadDesign','applyTask','applyObject','applyDesign','seedDesign','refineDesign','resetSettings','restoreAutosave','loadRun','loadObject','freshSeed','validationSeed','viewReference'])$(id).disabled=busy()||(!!taskSpec&&['exportSTEP','exportSTL','exportSVG','loadDesign','refineDesign'].includes(id));for(const e of $('settingsForm').querySelectorAll('input:not(#autoValidate),select,button[data-preset]'))e.disabled=busy()||(!!taskSpec&&!!e.closest('#transportFields'));$('viewBest').disabled=!snapshot?.archive||status==='validating';$('extendRun').disabled=busy()||!snapshot||snapshot.settings.generations>=300;
 if(editing)for(const id of ['seedDesign','refineDesign','load3DExample','loadRefinedFunnel','loadExampleRun','startButton','stepButton','pauseButton','viewReference','viewBest','loadDesign','validateButton','stressButton','firstAttemptButton','fineStepButton','exportSVG','exportSTL','exportSTEP','resetSettings','restoreAutosave','loadRun','loadObject','applyObject','applyTask','task'])$(id).disabled=true;
 editor.enable(!busy()&&!taskSpec);
 if(s==='validating')$('pauseButton').textContent='Cancel test';
 $('loadTask').disabled=editing||busy();
 if($('replayWorst'))$('replayWorst').disabled=editing||busy();

 if(taskSpec)$('filesPanel').hidden=true;
}
function readSettings(){return{passageBudget:+$('passageBudget').value,adaptive:+$('adaptive').value,workers:+$('workers').value,population:+$('population').value,generations:+$('generations').value,seed:+$('seed').value,mutationRate:+$('mutationRate').value/100,mutationStrength:+$('mutationStrength').value/100,elite:+$('elite').value,immigrants:+$('immigrants').value/100}}
function readConfig(){const c={...defaultTransport,strictSearch:Number(+$('adaptive').value===2)};for(const k of Object.keys(c))if($(k))c[k]=$(k).type==='checkbox'?Number($(k).checked):+$(k).value;c.minPass=+$('minPass').value/100;if(Object.keys(editor.limits).length)c.bounds=editor.limits;return c}
function writeSettings(s,c){if(s.adaptive!==undefined)$('passageBudget').value=s.passageBudget??0;editor.setLimits(c?.bounds,false);for(const[k,v]of Object.entries(s))if($(k))$(k).value=['mutationRate','mutationStrength','immigrants'].includes(k)?v*100:v;for(const[k,v]of Object.entries(c||{}))if($(k))$(k).value=k==='minPass'?v*100:v;$('physics3D').value=c?.physics3D||0;$('mirrorWalls').checked=!!c?.mirrorWalls;$('thresholdLabel').textContent=$('minPass').value+'%';$('angleLabel').textContent=$('angleTarget').value}
function start(step=false,checkpoint=null,refine=false){try{
 if(editing||busy())return;
 if(!checkpoint&&taskSpec&&formulaEditor.changed()){
  switchPanel(true);notice('Apply or revert the formula edits before starting a run.',true);return;
 }
 if(!$('settingsForm').checkValidity())$('settingsMode').click();
 measured=null;
 if(!$('settingsForm').reportValidity())return;notice('');data.name=$('objectName').value.trim()||'Object';data.designName=$('designName').value.trim()||'Design object';objectSpec={...objectSpec,name:data.name,designName:data.designName,endAName:$('endAName').value||'End A',endBName:$('endBName').value||'End B'};$('objectLegend').textContent=data.name;currentConfig=checkpoint?.transportConfig||readConfig();const settings=checkpoint?.settings||readSettings();const originalSeed=!taskSpec&&((refine&&selected.id===0)||!refine&&seedGenes===baseline.genes);if(refine){settings.refineSeed={...selected.genes};settings.adaptive=settings.adaptive===2?2:1;settings.mutationStrength=.05;settings.mutationRate=.35;settings.immigrants=.1;seedGenes={...selected.genes};writeSettings(settings,currentConfig);}taskSpec=$('task').value==='formula'?(checkpoint?.taskSpec||JSON.parse($('taskEditor').value)):null;const task=taskSpec?createFormulaTask(taskSpec):createTransportTask(data,currentConfig,settings.seed);
 if(!taskSpec&&!checkpoint&&task.genes.every(d=>d.min===d.max))throw Error('All values are locked. Test this design or unlock a dimension to evolve.');
 validation=null;snapshot=null;selected=taskSpec?{id:0,genes:task.seed,origin:'seed',parents:[]}:seedGenes?{id:-Date.now(),genes:structuredClone(seedGenes),origin:'seed',parents:[]}:currentConfig.mirrorWalls?{id:-Date.now(),genes:constrainWalls(seedGenes||task.seed,true),origin:'mirrored seed',parents:[]}:baseline;replay=null;playing=false;followBest=true;autoStarted=false;renderValidation();clearPopulation();worker.postMessage({type:'start',settings,config:currentConfig,taskSpec,step,checkpoint,seedGenes:taskSpec?null:seedGenes,originalSeed});setStatus('running');updateTaskUI();populateCases();draw();drawHistory()}catch(e){notice(e.message,true)}}
function saveLocal(){if(!snapshot)return;snapshot.objectSpec={...objectSpec,name:$('objectName').value,designName:$('designName').value,endAName:$('endAName').value||'End A',endBName:$('endBName').value||'End B'};try{localStorage.setItem('evolution-last',JSON.stringify(snapshot));$('restoreAutosave').hidden=false}catch{notice('Browser autosave is unavailable or full. Use Save run to keep this experiment.')}}
function clearPopulation(){$('decision').hidden=true;$('populationBody').innerHTML='<tr><td colspan="5" class="empty">Start evolution to create a population.</td></tr>';$('populationSummary').textContent='Every candidate gets the same training cases.'}
worker.onmessage=({data:m})=>{if(m.type==='warning'){notice(m.message);return}if(m.type==='ready'){ready=true;if(!busy())setStatus('ready');requestReplay();return}if(m.type==='error'){notice(m.message,true);setStatus(snapshot?'paused':'ready');return}if(m.type==='status'){setStatus(m.status);if(m.status==='complete'&&!autoStarted&&$('autoValidate').checked&&!taskSpec&&snapshot?.archive){autoStarted=true;selected=recommended();renderStats();renderGenes();requestReplay();draw();validateSelected(false,{},true);showTab('validation')}return}if(m.type==='started'){snapshot=m.snapshot;showTab('population');populateCases();return}if(m.type==='confirmProgress'){runProgress('Checking finalist against start · '+m.done+' / '+m.total+' matched trials',m.done,m.total);return}if(m.type==='trialProgress'){
 runProgress('Generation '+(m.generation+1)+' · '+m.designs+' designs · '+m.done+' / '+m.total+' cases each',m.done,m.total);return
}if(m.type==='progress'){runProgress('Generation '+(m.generation+1)+' · '+m.individual+' / '+m.population+' designs',m.individual,m.population);$('generationProgress').textContent=`Generation ${m.generation+1} · design ${m.individual}/${m.population} · ${m.workers||1} workers`;$('generationStat').innerHTML=`${m.generation+1} <em>/ ${snapshot?.settings.generations||$('generations').value}</em>`;$('evaluationStat').textContent=`${m.evaluations} design evaluations`;return}if(m.type==='generation'){snapshot=m.snapshot;
 if(taskSpec)runProgress('Generation '+snapshot.history.length+' / '+snapshot.settings.generations,snapshot.history.length,snapshot.settings.generations);
 document.querySelector('.history').hidden=false;$('generations').value=snapshot.settings.generations;if(!taskSpec&&$('caseSelect').options.length!==(snapshot.trainingCaseCount||snapshot.transportConfig.cases*(snapshot.transportConfig.trainingBanks||1)))populateCases();if(snapshot.confirmation||(followBest&&!playing)||!selected?.result){if(snapshot.confirmation){playing=false;$('playButton').textContent='Play replay'}selected=recommended();replay=null;token++};saveLocal();renderPopulation();renderStats();renderGenes();drawHistory();draw();$('generationProgress').textContent=m.finished?'Search complete':'Generation complete';$('diversityLabel').textContent=`Gene diversity ${pct(snapshot.history.at(-1)?.diversity)} · ${snapshot.history.at(-1)?.stagnation||0} generations since improvement`;if(!playing)requestReplay();return}if(m.type==='replay'){if(m.token!==token)return;replay=m;playTime=0;draw();$('replaySeek').max=m.result.time;$('replaySeek').value=0;$('replayClock').textContent='0.00 s';$('replayOutcome').textContent=`${m.result.status} · start: ${m.result.poseName||m.case.poseName||'fixed pose'} · ${m.result.finishState==='upright'?'upright · any heading':m.result.finishState==='end-a-first'?(objectSpec.endAName||'End A')+' first':m.result.finishState==='end-b-first'?(objectSpec.endBName||'End B')+' first':'outside target'}${m.result.finishState==='upright'?'':' · error '+num(m.result.yaw)+'°'} · ${num(m.result.time)} s · ${m.result.retries||0} retries`;return}if(m.type==='validationProgress'){runProgress('Testing '+m.done+' / '+m.total+' paired cases',m.done,m.total);$('validationResults').className='empty';$('validationResults').innerHTML=`<h3>Testing paired cases ${m.done} / ${m.total}</h3><p>Both designs receive the same pose and friction.</p>`;return}if(m.type==='validation'){validation=m.result;recordMeasurement();if(pendingComparison&&pendingComparison.seed===validation.seed&&JSON.stringify(pendingComparison.genes)===JSON.stringify(validation.genes)&&pendingComparison.rows.length===validation.rows.length){const old=pendingComparison;validation.timestepComparison={fromHz:1/old.config.dt,toHz:1/validation.config.dt,cases:validation.rows.length,statusChanges:validation.rows.filter((r,i)=>r.status!==old.rows[i].status).length,goodFinishChanges:validation.rows.filter((r,i)=>!!r.goodFinish!==!!old.rows[i].goodFinish).length}}pendingComparison=null;renderValidation();return}};
worker.onerror=e=>{notice('The simulation worker stopped: '+e.message,true);setStatus('paused')};worker.postMessage({type:'init',data,physicsSource:window.EVOLUTION_PHYSICS_SOURCE,evaluatorSource:window.EVOLUTION_EVALUATOR_SOURCE});
function populateCases(){
 if(taskSpec){updateCoverage();return}
 const config=snapshot?.transportConfig||currentConfig,old=+$('caseSelect').value||0;
 const cases=trainingCases(config,snapshot?.settings.seed??+$('seed').value,data);
 $('caseSelect').innerHTML=cases.map((q,i)=>`<option value="${i}">${i+1} · Set ${q.bank+1} · ${esc(q.poseName)} · ${q.orientation==='upright'?'any heading':esc(q.orientation==='end-a'?objectSpec.endAName||'End A':objectSpec.endBName||'End B')+' start'}</option>`).join('');
 $('caseSelect').value=Math.min(old,cases.length-1);updateCoverage();
}
function updateCoverage(){
 syncPresets();
 $('budgetField').hidden=+$('adaptive').value!==2;
 if($('task').value==='formula'){
  const limit=+$('population').value*+$('generations').value;
  $('workEstimate').textContent='Up to '+limit.toLocaleString('en-CA')+' formula evaluations including refinement';
  return;
 }
 const n=+$('cases').value*+$('trainingBanks').value*+$('generations').value*+$('population').value;
 $('workEstimate').textContent='Up to '+n.toLocaleString('en-CA')+' training trials · '+$('workers').value+' workers';
 const c=readConfig();
 if(!Number.isInteger(c.cases)||c.cases<3||c.cases>1200||![1,2,3,4].includes(c.trainingBanks))return;
 if(c.strictSearch&&$('task').value==='transport')$('workEstimate').textContent+=' · '+4*confirmationSize(c)+' extra confirmation trials';
 const cases=trainingCases(c,+$('seed').value,data),poses=[...new Set(cases.map(q=>q.pose))].sort((a,b)=>(a===12)-(b===12)||a-b);
 $('caseCoverage').textContent='Per candidate: '+poses.map(p=>`${cases.filter(q=>q.pose===p).length} ${cases.find(q=>q.pose===p).poseName.toLowerCase()}`).join(' · ')+` across ${c.trainingBanks} sets. Both approach directions vary independently.`;
}
function requestReplay(q=null,replayConfig=currentConfig){if(!ready||taskSpec||editing)return;playing=false;replay=null;$('replayOutcome').textContent='Simulating…';$('playButton').textContent='Play replay';worker.postMessage({type:'replay',genes:selected.genes,config:replayConfig,seed:snapshot?.settings.seed??+$('seed').value,index:+$('caseSelect').value||0,case:q,token:++token,original:selected.id===0})}
function renderStats(){
 $('poseMode').closest('label').hidden=objectSpec.kind!=='irregular';
 $('guideTitle').textContent=(data.designName||'Guide')+' geometry';
 $('objectSummary').textContent=data.name+' · '+(data.stepHulls?data.stepHulls.length+' STEP bodies':objectSpec.kind==='irregular'?'assembled mesh':objectSpec.kind)+' · '+data.designName;
 const tested=!taskSpec&&measured?.id===selected?.id&&measured.shape===identity(selected.genes,selected.id===0?data.originalContour:null,currentConfig)?measured:null,m=tested?.metrics||selected?.result?.metrics;if(taskSpec){const k=taskSpec.objectives[0].metric;$('metric1Label').textContent=k;$('passStat').textContent=Number.isFinite(m?.[k])?m[k].toPrecision(4):'—';$('passDetail').textContent=taskSpec.metrics.find(x=>x.key===k)?.unit||'Objective';$('metric2Label').textContent='Constraints';$('alignStat').textContent=selected?.result?(selected.result.viable?'Pass':'Fail'):'—';$('alignDetail').textContent=selected?.result?.reason||'Not evaluated'}else{$('metric1Label').textContent=tested?'Test · good finishes':'Good finishes';$('passStat').textContent=pct(m?.goodFinishRate??m?.usefulRate);$('passDetail').textContent=m?.n?`${m.goodFinishes??m.useful} / ${m.n} attempts${Number.isFinite(m.worstBankGood)?' · weaker side/set '+pct(m.worstSideBankGood):' · any accepted final pose'}`:'Upright or either end within target';$('metric2Label').textContent='Passages';$('alignStat').textContent=pct(m?.pass);$('alignDetail').textContent=m?.n?`${m.firstPass} first try + ${m.recovered} recovered`:'Aligned and misaligned arrivals'}$('generationStat').innerHTML=`${snapshot?Math.min(snapshot.generation+1,snapshot.settings.generations):0} <em>/ ${snapshot?.settings.generations||$('generations').value}</em>`;$('evaluationStat').textContent=snapshot?`${snapshot.evaluations} design evaluations`:'Ready to begin';$('designTitle').textContent=taskSpec?(taskSpec.name||'Custom task'):selected.id===0?`${data.designName} · reference`:`${data.designName}${selected.id===-1?' · starting design':selected.id<0?' · manual':' #'+selected.id}`;$('designSubtitle').textContent=taskSpec?'A task-independent evolutionary search':`${num(selected.genes.mouth)} mm mouth · ${num(selected.genes.throat)} mm exit · ${num(selected.genes.taper+selected.genes.sleeve)} mm long${selected.genes.mirrorWalls?' · mirrored walls':''}`}
function renderGenes(){const defs=(taskSpec?taskSpec.genes:geneDefinitions({...currentConfig,bounds:undefined,mirrorWalls:+!!selected.genes.mirrorWalls})).filter(d=>!d.hidden);$('geneDetails').innerHTML=defs.map(d=>`<div><span>${esc(d.label||d.key)}</span>${num(selected.genes[d.key])} ${esc(d.unit||'')}</div>`).join('');if(!taskSpec){editor.rows();editor.enable(!busy())}$('parentDetails').textContent=`Origin: ${selected.origin}. ${selected.parents?.length?`Parents: ${selected.parents.map(x=>'#'+x).join(' + ')}.`:'No parents.'} ${selected.result?.reason||(taskSpec?'Formula design.':'Original curved pieces translated to 96 mm; exact reference curve is available to evolution.')}`}
function recommended(){
 return snapshot.confirmation?.promote===false?snapshot.startingDesign:snapshot.archive;
}
function reportDecision(){
 const v=snapshot.confirmation,grid=snapshot.gridSize;
 const rejected=taskSpec&&snapshot.archive&&!snapshot.archive.result.viable;
 $('decision').hidden=!v&&!grid&&!rejected;
 $('decision').dataset.promoted=String(!!v?.promote);
 $('viewStart').hidden=!v;

 if(rejected){
  const exhaustive=grid&&snapshot.history.length*snapshot.settings.population>=grid;
  $('verdict').textContent=exhaustive?'No feasible combination on the grid':'No feasible design found yet';
  $('evidence').textContent='The closest rejected candidate is shown for inspection. Check the bounds and constraints.';
 }else if(grid){
  $('verdict').textContent=snapshot.history.length*snapshot.settings.population>=grid?'All combinations tested':'Checking integer combinations';
  $('evidence').textContent=Math.min(grid,snapshot.history.length*snapshot.settings.population)+' / '+grid+' distinct combinations covered.';
 }else if(v){
  $('verdict').textContent=v.promote?'Improvement confirmed in simulation':'No confirmed improvement · starting design retained';
  $('evidence').textContent=v.banks.map(b=>b.name+' ('+b.maxOffset+' mm, '+b.maxYaw+'°) '+b.before+' → '+b.after+' of '+b.n+' accurate, '+b.delivered[0]+' → '+b.delivered[1]+' passed').concat([v.wins+' gains, '+v.losses+' losses'],v.reasons).join(' · ');
 }
}
$('viewStart').onclick=()=>{
 if(!snapshot?.startingDesign||editing||busy())return;
 selected=snapshot.startingDesign;followBest=false;renderPopulation();renderStats();renderGenes();requestReplay();draw();
};
function renderPopulation(){if(!snapshot)return;reportDecision();const rows=snapshot.population.filter(x=>x.result);$('populationSummary').textContent=`${rows.filter(x=>x.result.viable).length} eligible to breed · ${rows.filter(x=>!x.result.viable).length} rejected. Click a row to inspect it.`;$('rankMetric1').textContent=taskSpec?taskSpec.objectives[0].metric:'Weaker side / set';$('rankMetric2').textContent=taskSpec?'Rank':'Passage / axial';$('populationBody').innerHTML=rows.map((x,i)=>`<tr data-id="${x.id}" tabindex="0" aria-label="Inspect design ${x.id}" class="${x.id===selected?.id?'selected':''}" title="${esc(x.result.reason)}"><td><b>#${x.id}</b>${i===0&&x.result.viable?' · best':''}</td><td>${taskSpec?(Number.isFinite(x.result.metrics[taskSpec.objectives[0].metric])?x.result.metrics[taskSpec.objectives[0].metric].toPrecision(4):'—'):pct(x.result.metrics.worstSideBankGood??x.result.metrics.goodFinishRate)}</td><td>${taskSpec?i+1:pct(x.result.metrics.pass)+'<small class="table-note">Axial '+pct(x.result.metrics.alignedRate)+'</small>'}</td><td>${esc(x.origin)}</td><td><span class="badge ${x.result.viable?'':'rejected'}">${x.result.viable?'Survives':'Rejected'}</span></td></tr>`).join('');$('viewBest').disabled=!snapshot.archive||status==='validating'}
function selectDesign(id){if(editing||status==="validating")return;selected=snapshot.population.find(x=>x.id===id)||snapshot.archive;followBest=false;renderPopulation();renderStats();renderGenes();requestReplay();draw()}
function validateSelected(stress=false,overrides={},fromRun=false){
 if(taskSpec||busy()||editing)return;
 if(!fromRun&&!$('settingsForm').checkValidity())$('settingsMode').click();
 if(!fromRun&&!$('settingsForm').reportValidity())return;
 const testSeed=+$('validationSeed').value;
 if(!Number.isInteger(testSeed)||testSeed<0||testSeed>4294967295){
  notice('Test seed must be an integer from 0 to 4294967295.',true);
  return;
 }
 const testConfig={
  ...(fromRun?currentConfig:readConfig()),
  poseMode:+$('poseMode').value,validationCases:+$('validationCases').value,
  ...(stress?stressConfig:{}),...overrides
 };
 try{createTransportTask(data,testConfig,testSeed)}catch(e){notice(e.message,true);return}
 pendingComparison=overrides.dt&&validation&&validation.config.dt!==overrides.dt&&JSON.stringify({...validation.config,dt:overrides.dt})===JSON.stringify(testConfig)?validation:null;
 validation=null;measured=null;autoStarted=true;renderValidation();renderStats();setStatus('validating');
 worker.postMessage({type:'validate',genes:selected.genes,designID:selected.id,config:testConfig,validationSeed:testSeed,workers:+$('workers').value});
}
function poseResults(a,b){
 if(!a.poseMetrics)return '';
 const rows=a.poseMetrics.slice().sort((x,y)=>(x.pose===12)-(y.pose===12));
 return `<h3>Results for each starting side</h3><p class="small">${validation.config.poseMode===0&&objectSpec.kind==='irregular'?'Left and right sides receive equal priority.':'Selected side profiles receive equal priority.'} Good finishes include every attempted case; passages may finish at the wrong angle.</p><div class="table-scroll"><table><thead><tr><th>Starting pose</th><th>Trials</th><th>Candidate good</th><th>Reference good</th><th>Candidate passages</th></tr></thead><tbody>${rows.map(p=>{const r=b.poseMetrics.find(x=>x.pose===p.pose);return `<tr><td><b>${esc(p.name)}</b><small class="table-note">${p.directions.map(d=>`${d.n} ${esc(d.orientation==='upright'?'upright':d.orientation==='end-a'?objectSpec.endAName||'End A':objectSpec.endBName||'End B')} starts`).join(' · ')}</small></td><td>${p.n}</td><td>${p.goodFinishes} / ${p.n} (${pct(p.goodFinishRate)})</td><td>${r.goodFinishes} / ${r.n} (${pct(r.goodFinishRate)})</td><td>${p.delivered} / ${p.n}</td></tr>`}).join('')}</tbody></table></div>`;
}
function renderValidation(){if(!validation){$('validationResults').className='empty';$('validationResults').innerHTML=taskSpec?'<h3>Formula design</h3><p>Review objective values and constraints in Design. Motion tests apply to object transport.</p>':'<h3>No test results yet</h3><p>Compare this design with the 96 mm reference on identical cases.</p>';$('exportCSV').disabled=$('exportValidation').disabled=true;return}const a=validation.metrics,b=validation.baselineMetrics;$('validationResults').className='';const card=(title,m,on)=>`<div class="validation-card ${on?'highlight':''}"><h4>${esc(title)}</h4><strong>${pct(m.goodFinishRate??m.usefulRate)} good finishes</strong><p>${m.goodFinishes??m.useful} / ${m.n} attempts finish correctly<br>${m.finishCounts?`${m.finishCounts.upright} upright · ${m.finishCounts["end-a-first"]} ${esc(objectSpec.endAName||"End A")} first · ${m.finishCounts["end-b-first"]} ${esc(objectSpec.endBName||"End B")} first<br>`:""}${m.delivered} / ${m.n} passages, including misaligned<br>${m.aligned} / ${m.side} aligned side cases, counting failures<br>${m.firstPass} first-try passages + ${m.recovered} recovered<br>${m.recoveryAttempts} retry attempts across ${m.retriedCases} cases<br>${num(m.rmsYaw)}° RMS yaw · ${num(m.meanYaw)}° mean yaw among delivered side-lying objects<br>${pct(m.boundaryPass)} passage at offset/yaw boundaries<br>${num(m.meanTime)} s average transit</p></div>`;$('validationResults').innerHTML=`<h3>${validation.config.wallMax===stressConfig.wallMax?'Wider stress conditions':'Unseen operating conditions'}</h3><p class="small">Offsets ±${validation.config.maxOffset} mm · side yaw ±${validation.config.maxYaw}° · ${validation.config.speedMin}–${validation.config.speedMax} mm/s</p><p class="small">${objectSpec.kind!=='irregular'?'Fixed planar footprint':validation.config.poseMode===1?'All 12 roll angles (stress; includes unstable starts)':validation.config.poseMode===2?'Observed sides + model-confirmed tilted contacts (equal weights)':'Left/right observed sides only (equal weights)'} · upright starts included</p><p class="test-note"><b>${validation.config.physics3D?'Full 3D · whole mesh and solid walls':'Planar screening · fixed roll and pitch'}</b></p><p class="small">Either end within ±${validation.config.angleTarget}°; upright at any heading · ${validation.config.recoveryMax} allowed retries · ${Math.round(1/validation.config.dt)} Hz${validation.config.retryMargin&&validation.config.recoveryMax?` · ${validation.rows.filter(r=>r.alignmentRetry).length} used pre-exit recovery within ${validation.config.retryMargin} mm above ${Math.max(validation.config.angleTarget,validation.config.retryYaw)}° yaw`:""}</p>${validation.timestepComparison?`<p class="test-note">Timestep check ${Math.round(validation.timestepComparison.fromHz)} → ${Math.round(validation.timestepComparison.toHz)} Hz: ${validation.timestepComparison.statusChanges}/${validation.timestepComparison.cases} outcome classifications and ${validation.timestepComparison.goodFinishChanges} good-finish classifications changed. Numerical agreement does not establish physical accuracy.</p>`:""}<div class="validation-grid">${card(validation.designID===0?'96 mm reference':validation.designID<0?'Custom design':'Candidate #'+validation.designID,a,true)}${validation.designID===0?'':card('96 mm reference',b,false)}</div>${poseResults(a,b)}${validation.config.physics3D?`<p class="test-note">3D contact audit: ${validation.rows.filter(r=>r.baseContacts>0).length}/${a.n} trials had base contact and ${validation.rows.filter(r=>r.headContacts>0).length}/${a.n} had head contact. Up to ${Math.max(...validation.rows.map(r=>r.maxSimultaneousContacts||0))} simultaneous wall contacts. Maximum floor/wall penetration ${num(a.maxDepth)} mm; excessive overlap counts as numerical failure.</p>`:''}<div id="failureMaps"></div><p class="small">${num(validation.genes.mouth)} mm mouth · ${num(validation.genes.throat)} mm exit · ${num(validation.genes.taper+validation.genes.sleeve)} mm long</p><div class="test-note">Paired results: <b>${validation.paired.wins} candidate-only passages</b>, ${validation.paired.losses} baseline-only passages. Good-finish wins/losses: ${validation.paired.accurateWins}/${validation.paired.accurateLosses}. These counts describe stratified simulation cases. ${validation.referenceReused?'Reused the matching reference bank.':''}</div><div class="table-scroll"><table><thead><tr><th>Outcome</th><th>Candidate</th><th>Current</th></tr></thead><tbody>${['delivered','stalled','timeout','bypass','numerical'].map(k=>`<tr><td>${k}</td><td>${a[k]}</td><td>${b[k]}</td></tr>`).join('')}</tbody></table></div><p class="small" style="margin-top:14px">${validation.designID===0?'The reference was tested once. Select a different design for a paired comparison.':a.poseMetrics.filter(p=>p.pose!==12).every(p=>p.goodFinishRate>(b.poseMetrics.find(q=>q.pose===p.pose)?.goodFinishRate??1))?'Every tested side improves in this simulation bank. Check independent banks and physical trials.':'At least one side did not improve in this bank. This is not a confirmed improvement on both sides, even if the total score increased.'} ${validation.bankSeeds?'Combined bank seeds '+validation.bankSeeds.join(', '):'Fixed bank seed '+validation.seed}. Repeated tuning using this bank makes it development data.</p><button id="replayWorst" style="margin-top:14px">Replay a difficult unseen case</button>`;$('exportCSV').disabled=$('exportValidation').disabled=false;renderFailureMaps();$('replayWorst').onclick=()=>{const i=validation.rows.findIndex(r=>!r.goodFinish),idx=i>=0?i:validation.rows.reduce((a,r,j)=>r.yaw>validation.rows[a].yaw?j:a,0);selected={id:validation.designID,genes:validation.genes,origin:'frozen candidate',parents:[],result:{metrics:validation.metrics,viable:validation.metrics.pass>=currentConfig.minPass,reason:'Unseen test replay'}};followBest=false;renderStats();$('metric1Label').textContent='Unseen good finishes';$('passDetail').textContent='Frozen candidate results';renderGenes();requestReplay(validation.cases[idx],validation.config);$('designCanvas').scrollIntoView({behavior:'smooth',block:'center'})}}
function showTab(name){for(const t of document.querySelectorAll('[data-tab]'))t.classList.toggle('active',t.dataset.tab===name);for(const n of ['population','validation','studio','guide'])$(n+'Tab').hidden=n!==name}
function updateTaskUI(){const formula=$('task').value==='formula';
 $('workers').closest('label').hidden=$('viewReference').hidden=formula;
 $('viewBest').textContent=formula?'View best result':'View training best';
 $('transportFields').hidden=$('recoveryPanel').hidden=formula;for(const e of $('transportFields').querySelectorAll('input'))e.disabled=formula||busy();$('autoValidateLabel').hidden=formula;$('replayBar').hidden=$('timelineBar').hidden=$('geometryHint').hidden=formula;switchPanel($('experiment').hidden);
 $('objectPanel').hidden=formula;
 $('plotKind').textContent=formula?'VARIABLES':'TOP VIEW';
 if(formula)formulaEditor.load(taskSpec);
 $('comparePanel').hidden=formula||!pinned.length;for(const id of ['exportSTEP','loadDesign','exportSTL','exportSVG','validateButton','stressButton','firstAttemptButton','fineStepButton'])$(id).disabled=formula||busy();$('showBaseline').parentElement.hidden=formula;document.querySelector('.legend').hidden=document.querySelector('.view-label').hidden=formula;$('chartLegend1').innerHTML='<i class="key green"></i>'+(formula?'Primary objective (scaled)':'Weaker side / training set');$('chartLegend2').hidden=formula;renderStats();renderGenes()}
function setupCanvas(canvas){const rect=canvas.getBoundingClientRect(),dpr=Math.min(2,devicePixelRatio||1);if(canvas.width!==Math.round(rect.width*dpr)||canvas.height!==Math.round(rect.height*dpr)){canvas.width=Math.round(rect.width*dpr);canvas.height=Math.round(rect.height*dpr)}const ctx=canvas.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,rect.width,rect.height);return{ctx,w:rect.width,h:rect.height}}
function draw(){if($('designLab').hidden)return;const{ctx,w,h}=setupCanvas($('designCanvas'));if(taskSpec){const defs=taskSpec.genes,barW=Math.max(30,w-245);ctx.fillStyle='#60758a';ctx.font='12px system-ui';ctx.fillText('GENOME · VARIABLES WITHIN BOUNDS',24,35);const gap=Math.min(38,(h-80)/defs.length);for(let i=0;i<defs.length;i++){const d=defs[i],y=70+i*gap,v=selected.genes[d.key]??(d.min+d.max)/2;ctx.fillStyle='#53677a';ctx.fillText(d.key,24,y);ctx.fillStyle='#e3eaf0';ctx.fillRect(120,y-12,barW,14);ctx.fillStyle='#087e64';ctx.fillRect(120,y-12,barW*(v-d.min)/(d.max-d.min),14);ctx.fillStyle='#233e50';ctx.fillText(v.toPrecision(4),130+barW,y)}return}
 const dg=editor.draft?.g;
 const g=dg&&Object.values(dg).every(Number.isFinite)&&dg.taper>0&&dg.sleeve>0&&dg.mouth>0&&dg.throat>0&&dg.mouth<=1100&&dg.taper+dg.sleeve<1400?dg:selected.genes;
 const original=selected.id===0&&!editing?data.originalContour:null;
 const band=wallBand(data,editor.draft?.c||currentConfig);
 const fit=fitDiagnostics(data,g.throat,currentConfig.angleTarget,currentConfig.poseMode);$('geometryHint').innerHTML=`<b>${esc(data.name)}:</b> ${currentConfig.physics3D?(data.stepHulls?'3D · '+data.stepHulls.length+' convex STEP bodies · walls ':'Full 3D solid contact · head and base · walls ')+band.bottom+'–'+band.top+' mm · '+band.stock+' mm stock':esc(data.contactDescription)}. ${fit.poseCount} ${objectSpec.kind!=='irregular'?'fixed starting orientation':currentConfig.poseMode===1?'roll poses (stress)':currentConfig.poseMode===2?'observed and model-predicted resting poses':'observed resting poses'}. Planar diagnostic: ${fit.alignedWidth.toFixed(1)} mm maximum fixed-pose contact width. ${fit.ambiguous?'Some angled poses fit this exit; test their paths and recovery.':'All sampled side poses outside the angle target exceed this exit width in the sampled yaw sweep; motion must still be tested.'}`;const extent=Math.max(320,g.taper+g.sleeve,pinned[overlayIndex]?.genes.taper+pinned[overlayIndex]?.genes.sleeve||0),
 half=Math.max(g.mouth/2+24,130,(pinned[overlayIndex]?.genes.mouth||0)/2+24),
 scale=Math.min((w-48)/(extent+215),(h-90)/(2*half)),ox=(w-(extent+215)*scale)/2+175*scale,oy=h/2,X=x=>ox+x*scale,Y=y=>oy+y*scale;ctx.strokeStyle='#e6edf2';ctx.lineWidth=1;for(let x=-160;x<=extent+35;x+=25){ctx.beginPath();ctx.moveTo(X(x),45);ctx.lineTo(X(x),h-42);ctx.stroke()}for(let y=-Math.floor(half/25)*25;y<=half;y+=25){ctx.beginPath();ctx.moveTo(22,Y(y));ctx.lineTo(w-22,Y(y));ctx.stroke()}ctx.strokeStyle='#bdcbd5';ctx.setLineDash([5,6]);ctx.beginPath();ctx.moveTo(25,Y(0));ctx.lineTo(w-25,Y(0));ctx.stroke();ctx.setLineDash([]);const guide=(p,color,dash,width)=>{ctx.strokeStyle=color;ctx.lineWidth=width;ctx.lineJoin='round';ctx.lineCap='round';ctx.setLineDash(dash);for(const[side,s]of[['left',-1],['right',1]]){ctx.beginPath();p[side].forEach(([x,y],i)=>i?ctx.lineTo(X(x),Y(s*y)):ctx.moveTo(X(x),Y(s*y)));ctx.stroke()}ctx.setLineDash([])};if($('showBaseline').checked&&(selected.id!==0||editing))guide(designPoints(data.baseline,data.originalContour),'#98a8b8',[5,5],1.6);const pin=pinned[overlayIndex];if(pin)guide(designPoints(pin.genes,pin.original),'#7055ce',[6,4],2);
 const p=designPoints(g,original),bad=editing&&!editor.draft.valid;
 guide(p,bad?'#f4c3ba':'#a6d9c7',[],Math.max(4,Math.min(40,band.stock*scale)));guide(p,bad?'#bd4931':'#087e64',[],1.8);
 editor.handles(ctx,g,X,Y,scale);
 const dims=inspectContour(g,original);
 const summary=[['Length',num(dims.length)+' mm'],['Narrowest gap',num(dims.gap)+' mm'],['Peak slope',dims.slope.toFixed(2)],['Nominal clearance',num(dims.gap-(objectSpec.kind==='irregular'?86*objectSpec.scale/100:fit.alignedWidth))+' mm']];
 const metricsHTML=summary.map(([label,value])=>'<div>'+label+'<b>'+value+'</b></div>').join('');
 if($('measurements').dataset.key!==metricsHTML){$('measurements').innerHTML=metricsHTML;$('measurements').dataset.key=metricsHTML}
 ctx.fillStyle='#547185';ctx.font='12px system-ui';ctx.textAlign='center';ctx.fillText(`${g.mouth.toFixed(0)} mm`,X(0),Y(-g.mouth/2)-12);ctx.fillText(`${g.throat.toFixed(0)} mm`,X(g.taper+g.sleeve/2),Y(-g.throat/2)-12);ctx.font='10px system-ui';ctx.fillStyle='#8195a4';ctx.fillText('ENTRY',X(-65),Y(70));ctx.fillText('HANDOFF',X(g.taper+g.sleeve/2),Y(g.throat/2)+22);ctx.textAlign='left';if(!editing&&replay?.result.frames?.length){const frames=replay.result.frames,q=replay.case,f=frames[Math.min(frames.length-1,Math.max(0,frames.findLastIndex(f=>f.time<=playTime)))]||frames[0],shape=data.shapes[q.pose];const poly=(poly,fill,stroke)=>{ctx.beginPath();const ca=Math.cos(f.angle),sa=Math.sin(f.angle);poly.forEach(([px,py],i)=>{const projection=shape.comProjection||[1,0],x=(px-q.com*projection[0])*q.scale,y=(py-q.com*projection[1])*q.scale,wx=f.x+ca*x-sa*y,wy=f.y+sa*x+ca*y;i?ctx.lineTo(X(wx),Y(wy)):ctx.moveTo(X(wx),Y(wy))});ctx.closePath();ctx.fillStyle=fill;ctx.fill();ctx.strokeStyle=stroke;ctx.lineWidth=1.5;ctx.stroke()};if(f.position){const r=f.rotation;const project=p=>{const [a,b,c]=p.map(v=>v*f.scale*100),tx=2*(r.y*c-r.z*b),ty=2*(r.z*a-r.x*c),tz=2*(r.x*b-r.y*a);return[f.position[2]+c+r.w*tz+r.x*ty-r.y*tx,f.position[0]+a+r.w*tx+r.y*tz-r.z*ty]};const bodies=data.stepHulls||duckHulls;for(let i=0;i<bodies.length;i++){const polygon=convexHull(bodies[i].map(project));ctx.beginPath();polygon.forEach(([x,y],j)=>j?ctx.lineTo(X(x),Y(y)):ctx.moveTo(X(x),Y(y)));ctx.closePath();ctx.fillStyle=i<2?'#e7a53e80':'#efb24830';ctx.strokeStyle=i<2?'#915609':'#b48336';ctx.fill();ctx.stroke()}return}poly(shape.full,'#f8c76b40','#dba13c80');poly(shape.contact,'#efb248bb','#a56b12');ctx.fillStyle='#925d13';ctx.beginPath();ctx.arc(X(f.x),Y(f.y),2.3,0,Math.PI*2);ctx.fill();if(q.orientation!=='upright'){ctx.strokeStyle='#925d13';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(X(f.x),Y(f.y));ctx.lineTo(X(f.x+22*Math.cos(f.angle)),Y(f.y+22*Math.sin(f.angle)));ctx.stroke()}}}
function drawHistory(){if($('designLab').hidden)return;const{ctx,w,h}=setupCanvas($('historyCanvas')),rows=snapshot?.history||[],left=33,right=w-12,top=9,bottom=h-20;ctx.font='10px system-ui';ctx.textAlign='right';for(const v of [0,.5,1]){const y=bottom-v*(bottom-top);ctx.fillStyle='#8194a4';ctx.fillText(taskSpec?'':`${v*100}%`,left-6,y+3);ctx.strokeStyle='#edf1f5';ctx.beginPath();ctx.moveTo(left,y);ctx.lineTo(right,y);ctx.stroke()}ctx.textAlign='left';if(!rows.length){ctx.fillStyle='#93a2af';ctx.font='12px system-ui';ctx.fillText('Start a search to watch the best design improve.',left+12,h/2);return}const values=taskSpec?rows.map(r=>r.best.result.metrics[taskSpec.objectives[0].metric]||0):[],lo=Math.min(...values),hi=Math.max(...values);for(const[key,color]of taskSpec?[['objective','#087e64']]:[['worstSideBankGood','#087e64'],['pass','#337ed1']]){ctx.strokeStyle=color;ctx.lineWidth=2;ctx.beginPath();rows.forEach((r,i)=>{const v=taskSpec?(values[i]-lo)/(hi-lo||1):r.best.result.metrics[key]||0,x=left+i/Math.max(1,snapshot.settings.generations-1)*(right-left),y=bottom-v*(bottom-top);i?ctx.lineTo(x,y):ctx.moveTo(x,y)});ctx.stroke();const i=rows.length-1,v=taskSpec?(values[i]-lo)/(hi-lo||1):rows[i].best.result.metrics[key]||0;ctx.fillStyle=color;ctx.beginPath();ctx.arc(left+i/Math.max(1,snapshot.settings.generations-1)*(right-left),bottom-v*(bottom-top),3,0,Math.PI*2);ctx.fill()}ctx.fillStyle='#8194a4';ctx.font='10px system-ui';ctx.fillText('1',left,bottom+16);ctx.textAlign='right';ctx.fillText('Generation '+snapshot.settings.generations,right,bottom+16);ctx.textAlign='left'}
function animate(ts){if(playing&&replay){playTime+=(ts-lastFrame)/1000*(+$('replaySpeed').value);if(playTime>=replay.result.time){playTime=replay.result.time;playing=false;$('playButton').textContent='Play replay'}draw();$('replaySeek').value=playTime;$('replayClock').textContent=playTime.toFixed(2)+' s';lastFrame=ts;if(playing)requestAnimationFrame(animate)}}
function changePhysicsMode(keepDesign){
 if(busy())return;
 measured=null;snapshot=null;validation=null;pendingComparison=null;autoStarted=false;
 currentConfig=readConfig();
 if(keepDesign&&selected.id!==0){
  selected={...selected,result:null};
  seedGenes=structuredClone(selected.genes);
 }else{
  selected=baseline;
  selected.result=null;
  seedGenes=null;
 }
 replay=null;playing=false;token++;ready=false;
 worker.postMessage({type:'init',data,physicsSource:window.EVOLUTION_PHYSICS_SOURCE,evaluatorSource:window.EVOLUTION_EVALUATOR_SOURCE});
 clearPopulation();renderValidation();renderStats();renderGenes();populateCases();draw();drawHistory();setStatus('ready');
 notice(currentConfig.physics3D?'Full 3D selected. Run fresh tests for this design.':'Planar screening selected. Run fresh tests for this design.');
}
$('physics3D').onchange=()=>{
 if(+$('physics3D').value&&objectSpec.kind!=='irregular'&&!data.stepHulls){
  $('physics3D').value=0;notice('The selected outline only has planar geometry. Choose a STEP solid or the bundled mesh for full 3D.');return
 }
 const physical=+$('physics3D').value===1;
 const previous=matchSearchSize(physical?'planar':'physical',sizeValues());
 const next=searchSizes[physical?'physical':'planar'];
 if(previous)applySize(next[previous]||next.pilot);
 changePhysicsMode(true);renderPins();
 if(previous&&!next[previous])notice('That preset is planar only. Switched to Pilot for 3D.');
};
$('refineDesign').onclick=()=>start(false,null,true);
$('settingsForm').noValidate=true;$('settingsForm').onsubmit=e=>{e.preventDefault();start()};$('pauseButton').onclick=()=>{if(status==='paused'&&snapshot){setStatus('running');worker.postMessage({type:'resume'})}else worker.postMessage({type:'pause'})};$('stepButton').onclick=()=>{setStatus('running');worker.postMessage({type:'resume',step:true})};$('playButton').onclick=()=>{if(!replay)return;if(playing){playing=false;$('playButton').textContent='Play replay'}else{if(playTime>=replay.result.time)playTime=0;playing=true;lastFrame=performance.now();requestAnimationFrame(animate);$('playButton').textContent='Pause replay'}};$('caseSelect').onchange=()=>requestReplay();$('nextCase').onclick=()=>{$('caseSelect').selectedIndex=($('caseSelect').selectedIndex+1)%$('caseSelect').options.length;requestReplay()};$('showBaseline').onchange=draw;$('minPass').oninput=()=>{$('thresholdLabel').textContent=$('minPass').value+'%'};$('angleTarget').oninput=()=>{$('angleLabel').textContent=$('angleTarget').value};$('poseMode').onchange=()=>{updateCoverage();if(!snapshot){currentConfig=readConfig();requestReplay();draw()}else notice('The selected starting poses apply to validation and the next search. Existing training scores keep their original cases.')};$('generations').oninput=()=>{if(!snapshot)renderStats()};$('populationBody').onclick=e=>{const r=e.target.closest('tr[data-id]');if(r)selectDesign(+r.dataset.id)};$('populationBody').onkeydown=e=>{if(e.key==='Enter'||e.key===' '){const r=e.target.closest('tr[data-id]');if(r){e.preventDefault();selectDesign(+r.dataset.id)}}};$('viewBest').onclick=()=>{selected=snapshot.archive;followBest=true;renderPopulation();renderStats();renderGenes();requestReplay();draw()};for(const t of document.querySelectorAll('[data-tab]'))t.onclick=()=>showTab(t.dataset.tab);$('helpButton').onclick=()=>{showTab('guide');$('guideTab').scrollIntoView({behavior:'smooth',block:'start'})};$('validateButton').onclick=()=>validateSelected(false);$('stressButton').onclick=()=>validateSelected(true);$('firstAttemptButton').onclick=()=>validateSelected(false,{recoveryMax:0});$('fineStepButton').onclick=()=>{
 const same=validation&&validation.designID===selected.id&&validation.seed===+$('validationSeed').value;
 const prior=same?validation.config:{};
 validateSelected(false,{...prior,dt:1/480});
};$('viewReference').onclick=()=>{selected=baseline;followBest=false;validation=null;renderValidation();renderStats();renderGenes();requestReplay();draw()};
let transportSize=null;
function sizeMode(){
 return $('task').value==='formula'?'formula':+$('physics3D').value?'physical':'planar';
}
function sizeValues(){
 return Object.fromEntries(Object.keys(searchSizes.planar.pilot).map(k=>[k,+$(k).value]));
}
function applySize(size){
 for(const [k,v] of Object.entries(size))$(k).value=v;
}
function setTaskSize(formula){
 if(formula&&!taskSpec){
  const {population,generations}=sizeValues();
  transportSize={population,generations};
  if(population===6&&generations===2)applySize(searchSizes.formula.quick);
 }else if(!formula&&transportSize){
  applySize(transportSize);
  transportSize=null;
 }
}
const presetTips={
 pilot:'Check the setup before a longer run.',
 quick:'Balance design variety and case coverage.',
 thorough:'Search for 60 planar or 20 full 3D generations.',
 explore:'Try 96 shapes per generation with fewer trials each.',
 precision:'Refine a promising design with a small population.',
 extensive:'Long run with up to 13,824,000 training trials.'
};
function syncPresets(){
 const mode=sizeMode(),values=sizeValues(),active=matchSearchSize(mode,values);
 for(const b of document.querySelectorAll('[data-preset]')){
  const key=b.dataset.preset,size=searchSizes[mode][key];
  b.hidden=!size;
  b.classList.toggle('active',active===key);
  b.setAttribute('aria-pressed',String(active===key));
  if(size)b.title=size.population+' designs × '+size.generations+' generations'+(size.cases?' · '+size.cases*size.trainingBanks+' trials per design':'');
 }
 const count=n=>n.toLocaleString('en-CA');
 $('presetHint').textContent=mode==='formula'?'Standard uses 40 generations. Thorough uses 160.':
  (presetTips[active]||'Custom search.')+' '+count(values.cases*values.trainingBanks)+' trials per design · '+count(values.validationCases)+' unseen cases.'+
  (mode==='physical'?' Select Planar under Physics model for Explore, Precision and Extensive.':'');
}
for(const b of document.querySelectorAll('[data-preset]'))b.onclick=()=>{
 const size=searchSizes[sizeMode()][b.dataset.preset];
 if(!size)return;
 applySize(size);updateCoverage();if(!snapshot)renderStats();
};
$('resetSettings').onclick=()=>{
 if(taskSpec){
  writeSettings({...defaultSettings,adaptive:2},currentConfig);
  document.querySelector('[data-preset=quick]').click();
  return;
 }
 editor.setLimits();const wasMirrored=!!currentConfig.mirrorWalls;writeSettings({...defaultSettings,passageBudget:0,adaptive:2,...(objectSpec.kind==='irregular'?{population:12,generations:6}:{})},{...defaultTransport,physics3D:objectSpec.kind==='irregular'?1:0});document.querySelector('[data-preset=pilot]').click();if(wasMirrored)changeMirrorWalls();changePhysicsMode(false);updateCoverage();notice('Defaults restored. Start a new experiment to apply them.')};
$('task').onchange=()=>{try{if($('task').value==='formula'){const spec=JSON.parse($('taskEditor').value),t=createFormulaTask(spec);
 if(!taskSpec)transportSelection=selected;
 setTaskSize(true);taskSpec=spec;selected={id:0,genes:t.seed,result:t.evaluate(t.seed),origin:'seed',parents:[]};showTab('studio')
 }else{setTaskSize(false);taskSpec=null;selected=transportSelection||baseline;transportSelection=null}snapshot=null;validation=null;replay=null;playing=false;clearPopulation();setStatus('ready');updateTaskUI();populateCases();renderValidation();draw();drawHistory();if(!taskSpec)requestReplay()}catch(e){$('task').value=taskSpec?'formula':'transport';notice(e.message,true)}};$('applyTask').onclick=()=>{try{const spec=JSON.parse($('taskEditor').value);createFormulaTask(spec);$('task').value='formula';$('task').onchange();$('taskFeedback').textContent='Valid task. Choose a search size and start evolution.';notice('Task loaded. Start evolution to search its design space.')}catch(e){notice(e.message,true);$('taskFeedback').textContent=e.message}};$('loadExample').onclick=()=>{$('taskEditor').value=JSON.stringify(sampleTask,null,2);$('taskFeedback').textContent='Example loaded into editor.'};$('saveTask').onclick=()=>{try{const spec=JSON.parse($('taskEditor').value);createFormulaTask(spec);download('evolution-task.json',JSON.stringify(spec,null,2))}catch(e){notice(e.message,true)}};
async function readJSON(file){if(!file)return null;if(file.size>20e6)throw Error('File is too large (20 MB limit).');return JSON.parse(await file.text())}
$('loadTask').onchange=async e=>{try{const spec=await readJSON(e.target.files[0]);if(!spec)return;createFormulaTask(spec);$('taskEditor').value=JSON.stringify(spec,null,2);$('taskFeedback').textContent='Imported. Click Use this task to activate.'}catch(err){notice(err.message,true)}finally{e.target.value=''}};
function restore(s){if(busy())throw Error('Pause before loading a run.');if(s.format!=='evolution-run'||s.version!==2||!s.settings||!s.transportConfig)throw Error('Unsupported run checkpoint.');if(s.taskID==='transport'&&s.taskVersion!==transportVersion(s.transportConfig))throw Error('This run uses an older physics model. Start a new experiment to recalculate its results.');applyObjectSpec(s.objectSpec||defaultObject);if(s.taskSpec)setTaskSize(true);writeSettings(s.settings,s.transportConfig);$('task').value=s.taskID==='formula'?'formula':'transport';if(s.taskSpec){$('taskEditor').value=JSON.stringify(s.taskSpec,null,2);switchPanel(false)}start(true,s)}
$('saveRun').onclick=()=>snapshot?(saveLocal(),download('evolution-run.json',JSON.stringify(snapshot,null,2))):notice('Start an experiment before saving.');$('loadRun').onchange=async e=>{try{const s=await readJSON(e.target.files[0]);if(s)restore(s)}catch(err){notice(err.message,true)}finally{e.target.value=''}};try{$('restoreAutosave').hidden=!localStorage.getItem('evolution-last')}catch{}$('restoreAutosave').onclick=()=>{try{restore(JSON.parse(localStorage.getItem('evolution-last')))}catch(e){notice(e.message,true)}};
$('exportDesign').onclick=()=>download(fileName(data.designName)+'-'+selected.id+'.json',JSON.stringify({format:'evolution-design',version:6,objectSpec,task:taskSpec||'transport',genes:selected.genes,metrics:selected.result?.metrics,transportConfig:{...readConfig(),bounds:selected.id===0?undefined:editor.limits,mirrorWalls:selected.genes.mirrorWalls===1?1:0},railBand:[data.railBottom,wallBand(data,currentConfig).top],stock:currentConfig.wallStock??6,originalContour:selected.id===0?data.originalContour:undefined,model:data.sha256,limitations:currentConfig.physics3D?'Full 3D rigid simulation with approximate mass properties. Verify physical handling.':'Planar screening. Verify three-dimensional clearance, mounts and physical handling.'},null,2));$('exportSVG').onclick=()=>download(fileName(data.designName)+'.svg',svg(selected.genes,selected.id===0?data.originalContour:null),'image/svg+xml');$('exportSTL').onclick=()=>{try{download(fileName(data.designName)+'.stl',stl(selected.genes,selected.id===0?data.originalContour:null,wallBand(data,currentConfig)),'model/stl');notice('Concept rails exported in millimetres. Verify mounts and clearance; no holes or fillets are included.')}catch(e){notice(e.message,true)}};$('exportCSV').onclick=()=>validation&&download('evolution-paired-validation.csv',csv(validation),'text/csv');$('exportValidation').onclick=()=>validation&&download('evolution-validation.json',JSON.stringify(validation,null,2));for(const label of document.querySelectorAll('.file-button'))label.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();label.querySelector('input').click()}};
function fileName(name){return String(name||'object').replace(/[^a-z0-9_-]+/gi,'-').replace(/^-|-$/g,'').slice(0,60)||'object'}
function refreshObjectControls(){$('objectKind').querySelector('[value=step]').disabled=!objectSpec.hulls;const irregular=$('objectKind').value==='irregular';$('irregularControls').hidden=!irregular;$('primitiveControls').hidden=irregular||['custom','step'].includes($('objectKind').value)}
function applyObjectSpec(spec,keepGuide=false){
 if(busy()||editing)throw Error('Pause and finish any guide edits before changing the moving object.');
 const next=createObject(sourceData,spec);
 const retained=keepGuide&&selected.id!==0?{...selected,result:null}:null;
 editor.setLimits(keepGuide?editor.limits:undefined);measured=null;overlayIndex=-1;transportSelection=null;
 if(spec.kind!=='irregular'&&!next.stepHulls)$('physics3D').value=0;
 setTaskSize(false);objectSpec=next.objectSpec;data=next;seedGenes=null;baseline.genes=data.baseline;selected=baseline;snapshot=null;validation=null;replay=null;playing=false;token++;taskSpec=null;$('task').value='transport';$('objectName').value=data.name;$('designName').value=data.designName;$('endAName').value=objectSpec.endAName||'End A';$('endBName').value=objectSpec.endBName||'End B';$('objectKind').value=objectSpec.kind;$('contactMode').value=objectSpec.contact;$('objectScale').value=objectSpec.scale;$('objectLength').value=objectSpec.length;$('objectWidth').value=objectSpec.width;$('objectLegend').textContent=data.name;ready=false;worker.postMessage({type:'init',data,physicsSource:window.EVOLUTION_PHYSICS_SOURCE,evaluatorSource:window.EVOLUTION_EVALUATOR_SOURCE});currentConfig=readConfig();if(retained){selected=retained;seedGenes=selected.genes}else if(currentConfig.mirrorWalls){selected={id:-Date.now(),genes:constrainWalls(data.baseline,true),origin:'mirrored seed',parents:[]};seedGenes=selected.genes;}refreshObjectControls();clearPopulation();renderValidation();updateTaskUI();populateCases();draw();drawHistory()}
$('objectKind').onchange=refreshObjectControls;
$('applyObject').onclick=()=>{try{applyObjectSpec({...objectSpec,name:$('objectName').value,designName:$('designName').value,kind:$('objectKind').value,contact:$('contactMode').value,scale:+$('objectScale').value,length:+$('objectLength').value,width:+$('objectWidth').value},true);notice('Object applied. Start a new search or test a design with this geometry.')}catch(e){notice(e.message,true)}};
$('loadObject').onchange=async e=>{try{const value=await readJSON(e.target.files[0]);if(!value)return;const polygon=parseOutline(value);applyObjectSpec({...objectSpec,kind:'custom',polygon,name:$('objectName').value,designName:$('designName').value,endAName:$('endAName').value||'End A',endBName:$('endBName').value||'End B'},true);notice('Imported outline. The convex hull is used for rigid planar contact.')}catch(err){notice(err.message,true)}finally{e.target.value=''}};
for(const id of ['objectName','designName','endAName','endBName'])$(id).oninput=()=>{data.name=$('objectName').value.trim()||'Object';data.designName=$('designName').value.trim()||'Design object';objectSpec={...objectSpec,name:data.name,designName:data.designName,endAName:$('endAName').value||'End A',endBName:$('endBName').value||'End B'};$('objectLegend').textContent=data.name;populateCases();renderStats();renderValidation();draw();saveLocal()};
$('replaySeek').oninput=()=>{playing=false;playTime=+$('replaySeek').value;$('replayClock').textContent=playTime.toFixed(2)+' s';$('playButton').textContent='Play replay';draw()};
$('freshSeed').onclick=()=>{$('validationSeed').value=crypto.getRandomValues(new Uint32Array(1))[0];notice('New unseen bank selected. Run the test to compare both designs on it.')};
$('extendRun').onclick=()=>{autoStarted=false;worker.postMessage({type:'extend',generations:Math.min(20,300-snapshot.settings.generations)})};
$('seedDesign').onclick=()=>{seedGenes=selected.id===0?null:structuredClone(selected.genes);notice('Selected dimensions will seed the next search with the current geometry limits. Press Start evolution when ready.')};
refreshObjectControls();
new ResizeObserver(()=>{draw();drawHistory()}).observe($('designCanvas').parentElement);populateCases();renderStats();renderGenes();renderValidation();draw();drawHistory();setStatus('ready');

$('exportSTEP').onclick=()=>{try{download(fileName(data.designName)+'.step',step(selected.genes,selected.id===0?data.originalContour:null,wallBand(data,currentConfig)),'application/step');notice('STEP saved: two separate solid walls in millimetres, using the simulated segmented contour. Save Design JSON too to edit the parameters here later.')}catch(e){notice(e.message,true)}};
function applySavedDesign(s){
 if(s.format!=='evolution-design'||s.task!=='transport'||!s.genes)throw Error('Choose a transport Design JSON exported by Evolution Lab.');
 const next=createObject(sourceData,s.objectSpec||defaultObject),cfg={...defaultTransport,...s.transportConfig};
 cfg.wallStock=s.stock??cfg.wallStock;
 const task=createTransportTask(next,cfg);
 if(cfg.physics3D&&next.objectSpec.kind!=='irregular'&&!next.stepHulls)throw Error('Choose planar mode for a custom outline.');
 if(!s.originalContour)for(const d of task.genes)if(!Number.isFinite(s.genes[d.key])||s.genes[d.key]<d.min||s.genes[d.key]>d.max||(d.integer&&!Number.isInteger(s.genes[d.key])))throw Error('Saved design has an invalid '+d.label+'.');
 const issues=s.originalContour?[]:constraint(s.genes,cfg);if(issues.length)throw Error(issues.join('; '));
 if(s.originalContour&&(JSON.stringify(s.originalContour)!==JSON.stringify(next.originalContour)||cfg.mirrorWalls||Object.keys(next.baseline).some(k=>s.genes[k]!==next.baseline[k])))throw Error('This saved custom reference contour does not match the installed reference.');

 applyObjectSpec(s.objectSpec||defaultObject);currentConfig=cfg;writeSettings({},cfg);
 selected=s.originalContour?baseline:{id:-Date.now(),genes:s.genes,origin:'imported design',parents:[]};
 seedGenes=selected.genes;followBest=false;populateCases();renderStats();renderGenes();draw();requestReplay();
}
$('loadDesign').onchange=async e=>{try{
 const s=await readJSON(e.target.files[0]);if(!s)return;
 applySavedDesign(s);
 notice('Design restored with the current wall height. Run unseen tests to calculate new scores.');
}catch(err){notice(err.message,true)}finally{e.target.value=''}};

async function loadExample(file,embedded){
 try{
  const example=embedded||await fetch('data/'+file+'.json').then(response=>{
   if(!response.ok)throw Error('The example design is unavailable.');
   return response.json();
  });
  const ex=structuredClone(example);
  for(const key of ['cases','trainingBanks','validationCases'])ex.transportConfig[key]=+$(key).value;
  applySavedDesign(ex);
  seedGenes=selected.genes;
  notice('Example loaded as a seed. Run unseen tests for results with the floor-level walls.');
 }catch(err){notice(err.message,true)}
}
$('loadExampleRun').onclick=()=>loadExample('example-design',window.EVOLUTION_EXAMPLE_DESIGN);
$('load3DExample').onclick=()=>loadExample('tuned-funnel-design',window.EVOLUTION_TUNED_FUNNEL_DESIGN);
$('loadRefinedFunnel').onclick=()=>loadExample('refined-funnel-design',window.EVOLUTION_REFINED_FUNNEL_DESIGN);

for(const id of ['cases','trainingBanks','validationCases'])$(id).addEventListener('input',updateCoverage);

function changeMirrorWalls(){
 if(busy()||taskSpec)return;
 const enabled=$('mirrorWalls').checked;
 const kept={...editor.limits};
 if(enabled)for(const k of Object.keys(kept))if(k.startsWith('right'))delete kept[k];
 editor.setLimits(kept);measured=null;
 const genes=constrainWalls(selected.genes,enabled);
 currentConfig={...readConfig(),mirrorWalls:Number(enabled)};
 seedGenes=genes;selected={id:-Date.now(),genes,origin:enabled?'mirrored left wall':'independent walls',parents:[]};
 snapshot=null;validation=null;pendingComparison=null;replay=null;playing=false;followBest=false;autoStarted=false;token++;
 ready=false;worker.postMessage({type:'init',data,physicsSource:window.EVOLUTION_PHYSICS_SOURCE,evaluatorSource:window.EVOLUTION_EVALUATOR_SOURCE});
 clearPopulation();renderValidation();renderStats();renderGenes();populateCases();draw();drawHistory();setStatus('ready');
 $('generationProgress').textContent='Start a new search';$('diversityLabel').textContent='Gene diversity —';
 notice(enabled?'Mirror walls enabled. The left contour defines both walls for the new search, simulations and exports. Previous scores cleared.':'Independent walls enabled. Both walls can evolve separately. Previous scores cleared.');
}
$('mirrorWalls').onchange=changeMirrorWalls;

function replayValidationCase(index){if(editing||busy())return;selected={id:validation.designID,genes:validation.genes,origin:'frozen candidate',parents:[],result:{metrics:validation.metrics,viable:validation.metrics.pass>=validation.config.minPass,reason:'Unseen test replay'}};followBest=false;renderStats();renderGenes();requestReplay(validation.cases[index],validation.config);$('designCanvas').scrollIntoView({behavior:'smooth',block:'center'})}
function renderFailureMaps(){const host=$('failureMaps');if(!host||!validation)return;host.innerHTML='<h3>Where alignment fails</h3><p class="small">Columns: starting offset, −'+validation.config.maxOffset+' to +'+validation.config.maxOffset+' mm. Rows: axis yaw, −90° to +90°. Each cell shows good finishes / attempts. Select a cell to replay its hardest case. Both ends are combined; each resting side is separate.</p><div class="failure-maps">'+failureMaps(validation).map(m=>'<section><h4>'+esc(m.name)+'</h4><div class="failure-grid">'+m.cells.map(c=>'<button '+(!c.n?'disabled':'data-case="'+c.worst+'"')+' style="background:'+(c.n?(c.good/c.n<.4?'#fae0d8':c.good/c.n<.8?'#f5edc9':'#d4eee3'):'#edf1f5')+'" aria-label="'+c.good+' good finishes of '+c.n+' attempts">'+(c.n?c.good+'/'+c.n:'—')+'</button>').join('')+'</div></section>').join('')+'</div>';host.querySelectorAll('[data-case]').forEach(b=>b.onclick=()=>replayValidationCase(+b.dataset.case))}

function switchPanel(design){
 $('manualPanel').hidden=!design||!!taskSpec;
 $('formulaPanel').hidden=!design||!taskSpec;
 $('draftNote').hidden=design||!editing;
 $('experiment').hidden=design;
 $('designMode').setAttribute('aria-pressed',String(design));
 $('settingsMode').setAttribute('aria-pressed',String(!design));
}
$('designMode').onclick=()=>switchPanel(true);
$('settingsMode').onclick=()=>switchPanel(false);
$('formulaEdit').onclick=()=>{showTab('studio');$('taskEditor').focus()};
$('formulaSelected').onclick=()=>formulaEditor.selected(selected.genes);
$('openExports').onclick=()=>{
 $('filesPanel').hidden=!$('filesPanel').hidden;
 $('openExports').setAttribute('aria-expanded',String(!$('filesPanel').hidden));
};
$('tryDesign').onclick=()=>{showTab('validation');validateSelected(false,{validationCases:20})};
$('stopRun').onclick=()=>$('pauseButton').click();
$('referencePreset').onclick=()=>{
 if(busy()||editing)return;
 if($('mirrorWalls').checked){$('mirrorWalls').checked=false;changeMirrorWalls()}
 editor.setLimits();
 $('viewReference').click();
 seedGenes=null;measured=null;renderStats();renderGenes();draw();notice('');
};
for(const id of ['adaptive','workers','population','generations'])$(id).addEventListener('input',updateCoverage);
function runProgress(label,done,total){
 $('runProgress').hidden=false;
 $('runLabel').textContent=label;
 $('runMeter').value=done/total;
}
function identity(genes,original,c){
 return JSON.stringify([data.geometryKey,!!original,designPoints(genes,original),wallBand(data,c)]);
}
function recordMeasurement(){
 const v=validation;
 measured={id:v.designID,metrics:v.metrics,bank:comparisonKey(data,v.config,v.seed),
  shape:identity(v.genes,v.designID===0?data.originalContour:null,v.config),seed:v.seed};
 for(const pin of pinned)if(pin.shape===measured.shape)pin.result=measured;
 renderStats();renderPins();
}
$('pinDesign').onclick=()=>{
 if(editing||busy()||taskSpec)return;
 const original=selected.id===0?data.originalContour:null;
 const shape=identity(selected.genes,original,currentConfig);
 const existing=pinned.findIndex(p=>p.shape===shape);
 if(existing>=0){overlayIndex=existing;renderPins();draw();return}
 if(pinned.length===4){notice('Remove a pin to compare another design.');return}
 const result=measured?.shape===shape?measured:null;
 pinned.push({shape,original,genes:structuredClone(selected.genes),result,
  objectSpec:structuredClone(objectSpec),config:structuredClone(readConfig()),
  title:selected.id===0?'96 mm reference':data.designName+(selected.id>0?' #'+selected.id:' · '+num(selected.genes.throat)+' mm')});
 overlayIndex=pinned.length-1;renderPins();draw();
};
function renderPins(){
 const panel=$('comparePanel');
 panel.hidden=!pinned.length||!!taskSpec;
 const bank=measured?.bank||pinned.find(p=>p.result)?.result?.bank;
 panel.innerHTML='<h2>Compare designs</h2><p class="small">The purple dashed line shows the selected pin. Scores use matching test settings and cases. Pins last until you reload.</p>'+
 '<div class="table-scroll"><table><thead><tr><th>Design</th><th>Exit</th><th>Length</th><th>Good finishes</th><th>Weaker side</th><th>Actions</th></tr></thead><tbody>'+
 pinned.map((pin,i)=>{
  const m=pin.result?.bank===bank?pin.result?.metrics:null;
  return '<tr><td><button data-pin="overlay" aria-pressed="'+(overlayIndex===i)+'">'+esc(pin.title)+'</button></td><td>'+num(pin.genes.throat)+'</td><td>'+num(pin.genes.taper+pin.genes.sleeve)+'</td><td>'+
    (m?m.goodFinishes+' / '+m.n:pin.result?'Different cases':'Untested')+'</td><td>'+pct(m?.worstSideGood)+'</td><td><button data-pin="load">Load</button> <button data-pin="remove">Remove</button></td></tr>';
 }).join('')+'</tbody></table></div>';
}
$('comparePanel').onclick=e=>{
 const action=e.target.dataset.pin;
 if(!action||editing||busy())return;
 const i=e.target.closest('tr').sectionRowIndex,p=pinned[i];
 if(action==='remove'){pinned.splice(i,1);overlayIndex=-1}
 if(action==='overlay')overlayIndex=overlayIndex===i?-1:i;
 if(action==='load'){
  try{
   applySavedDesign({format:'evolution-design',task:'transport',objectSpec:p.objectSpec,
    genes:p.genes,originalContour:p.original,transportConfig:{...p.config,mirrorWalls:+!!p.genes.mirrorWalls,bounds:p.original?undefined:p.config.bounds}});
   overlayIndex=-1;measured=p.result?{...p.result,id:selected.id}:null;renderStats();
  }catch(err){notice(err.message,true)}
 }
 renderPins();draw();
};
$('objectLegend').textContent=data.name;

$('designSTEP').onclick=$('filesSTEP').onclick=()=>{
 if(busy()||editing)return;
 if(taskSpec){
  openStep({roles:taskSpec.genes.map(d=>[d.key,d.label||d.key]),preview(...args){
   const job=formulaEditor.map(...args);
   return {...job,apply(){job.apply();switchPanel(true)}};
  }});
  return;
 }
 const roles=[['moving','Moving object'],['pair','Both guide walls'],['left','Left wall'],['right','Right wall']];
 openStep({roles,preview(role,geometry,name,options){
  if(role==='moving'){
   const spec=stepMover(geometry,name);
   return {description:spec.hulls.length+' convex bodies for 3D · one convex silhouette for planar. Check the travel and up axes. The guide is retained.',
    apply(){
     applyObjectSpec({...spec,designName:data.designName},true);
     switchPanel(true);notice('STEP object applied. Select a physics model and test the new geometry.');
    }};
  }
  if($('mirrorWalls').checked&&role!=='left')throw Error('Turn off Mirror walls to import independent profiles, or import the left wall to mirror it.');
  const fit=stepGuide(geometry,role,selected.genes);
  const dims=stepFields(options,[['stock','Wall stock (mm)',fit.stock,.1],['height','Wall height (mm)',fit.height,.1]]);
  return {description:'Editable fit · '+num(fit.genes.mouth)+' mm entry, '+num(fit.genes.throat)+' mm exit. Max sampled error '+num(fit.error)+' mm. '+(role==='pair'?'':'Uses the current exit gap. Entry and lengths are shared. ')+'Review the preview before committing.',
   apply(){
    const v=dims();
    if(v.stock<.1||v.stock>100||v.height<=0||v.height+data.railBottom>500)throw Error('Check wall height and stock.');
    switchPanel(true);editor.loadGuide({...fit,...v});notice('STEP wall fit loaded as a draft. Review the shape and constraints, then Apply changes.');
   }};
 }});
};
installFluids(openStep);

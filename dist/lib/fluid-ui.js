import {installLid} from './lid-ui.js';
import {stepFluid} from './step-parts.js';
import {stepFields} from './step-dialog.js';
import {fluidLid,fluidCup,fluidMotions,fluidBounds,fluidBudgets,fluidSetup,fluidWave,fluidBench,runFluid,sloshHz,parseFluidCSV,fluidTraceCSV,fluidCAD,fluidFits} from './fluid.js';
import {fluidDiagram,fluidDraw,fluidPlot} from './fluid-view.js';
import {download} from './export.js';

const fluidNames={
 width:'Slot width',depth:'Slot depth',vent:'Vent Ø',gap:'Inlet gap',over:'Overhang',
 diameter:'Cup bore (mm)',height:'Height (mm)',freeboard:'Air gap (mm)',frequency:'Frequency (Hz)',
 acceleration:'Drive (m/s²)',damping:'Damping ratio',angle:'Tilt (°)',duration:'Time (s)',
 cd:'Slot / vent Cd',inletCd:'Inlet Cd',target:'Target (mL/s)',tolerance:'Flow ± (%)'
};
function fluidField(k,lock=false){
 const [lo,hi,step]=fluidBounds[k];
 return `<div class="fl-field" id="flRow-${k}">
 <label for="fl-${k}">${fluidNames[k]}</label>
 <input type="number" id="fl-${k}" required min="${lo}" max="${hi}" step="${step}" title="${lo} – ${hi}, step ${step}">
 ${lock?`<input id="flLock-${k}" type="checkbox" aria-label="Lock ${fluidNames[k]}" title="Keep fixed during evolution">`:''}
 </div>`;
}
function fluidMarkup(){
 const fields=keys=>keys.map(k=>fluidField(k)).join('');
 return `<div class="fl-title"><div><div class="eyebrow">FLUID SIMULATION</div>
 <h1>Cup &amp; lid lab</h1></div>
 <div class="fl-tools">
 <button class="primary" id="flAdvanced">Advanced lab</button><button id="flSave">Save setup</button><label class="file-button">Load setup<input type="file" accept=".json" id="flLoad"></label>
 <button id="flCSV">Trace CSV</button><button id="flCAD">Lid CAD · SCAD</button></div></div>
 <p id="flError" role="alert" hidden></p>
 <div class="fl-layout">
 <form id="flForm" class="panel" novalidate>
 <nav class="switches" aria-label="Fluid workspace"><button type="button" id="flDesignMode" aria-pressed="true">Design</button><button type="button" id="flExperimentMode" aria-pressed="false">Experiment</button></nav>
 <fieldset id="flInputs">
 <button id="flSTEP" type="button" class="stepOpen">Import STEP components</button>
 <div id="flExperimentPanel" hidden>
 <div class="fl-head"><h2>Test conditions</h2><button type="button" class="text-button" id="flReset">Reset</button></div>
 <label class="fl-select">Motion<select id="flMotion">${Object.entries(fluidMotions).map(([v,s])=>`<option value="${v}">${s}</option>`).join('')}</select></label>
 <div class="fl-pair">${fields(['frequency','acceleration','angle','freeboard','duration'])}</div>
 <div id="flRecorded" hidden><label class="file-button">Load motion CSV<input type="file" id="flMotionCSV" accept=".csv,text/csv"></label>
 <p id="flSamples"></p><p>Two columns, seconds from zero and lateral m/s². Up to 30 seconds. Optional header.</p></div>
 <details><summary>Calibration</summary><div class="fl-pair">${fields(['damping','cd','inletCd'])}</div>
 <p>Cd is a discharge coefficient. Adjust these estimates using measured flow. Air gap is the distance from the resting liquid to the lid.</p></details>
 </div>
 <div id="flDesignPanel">
 <div class="fl-head"><h2>Cup dimensions</h2><span>Inner dimensions</span></div>
 <div class="fl-pair">${fields(['diameter','height'])}</div>
 <div class="fl-head"><h2>Lid dimensions</h2><span>mm</span></div>
 <div class="fl-tools" id="flPresets"><button type="button" data-lid="classic">Coffee</button><button type="button" data-lid="plain">Unguarded</button><button type="button" data-lid="sport">High flow</button></div>
 <div class="fl-head"><label><input type="checkbox" id="flGuard"> Side-fed guard</label><span>Lock</span></div>
 <div class="fl-dims">${Object.keys(fluidLid).map(k=>fluidField(k,true)).join('')}</div>
 <p id="flDimsNote"></p>
 </div>
 <div id="flSearchPanel" hidden>
 <div class="fl-head"><h2>Evolution</h2></div>
 <div class="fl-pair">${fields(['target','tolerance'])}<div class="fl-field"><label for="flSeed">Seed</label><input id="flSeed" type="number" min="0" max="4294967295" step="1" required></div></div>
 <label class="fl-select">Search size<select id="flBudget"><option value="pilot">Pilot</option><option value="standard">Standard</option><option value="extensive">Extensive</option></select></label>
 </div>
 <p id="flWork"></p>
 <button id="flRun" class="primary" type="submit">Evolve lid</button>
 </fieldset>
 <button type="button" id="flStop" hidden>Stop search</button>
 <p id="flProgress" role="status"></p></form>
 <div class="fl-display">
 <section class="panel fl-sim">
 <div class="fl-head"><h2 id="flHeading">Walking</h2><span id="flNatural"></span></div>
 <div id="flDiagram"></div>
 <div class="fl-metrics" id="flMetrics"></div>
 <div class="fl-player">
 <div class="fl-head"><b>Flow · mL/s</b><span><span class="fl-blue" id="flSlotRate"></span> &nbsp; <span class="fl-orange" id="flVentRate"></span></span></div>
 <div id="flGraph"></div>
 <div class="fl-row"><button id="flPlay">Play</button><button id="flPeak">Peak</button>
 <input id="flTime" aria-label="Replay time" type="range" min="0" value="0" step="1"><span id="flClock"></span></div>
 <p id="flCaution"></p></div>
 </section>
 <section class="panel fl-results" id="flSearch" hidden>
 <div class="fl-head"><h2>Unseen motion tests</h2><button id="flReport">Results JSON</button></div>
 <div id="flDecision" role="status"></div><div id="flTable"></div>
 <button id="flApply">Apply candidate</button></section>
 <section class="panel fl-results">
 <div class="fl-head"><h2>Flow &amp; spill comparison</h2><div class="fl-tools"><button id="flPin">Pin current</button><button id="flClear" hidden>Clear pin</button></div></div>
 <div id="flCompare"></div><p id="flBench"></p>
 <div class="fl-tools"><button id="flFine">Check at 480 Hz</button><span id="flDelta" role="status"></span></div>
 </section>
 <details class="panel fl-guide"><summary>How it works &amp; model limits</summary>
 <p>The diagram follows the cup. The curve shows a three-mode estimate of liquid height along one diameter. The dashed line marks the starting level. Blue and orange indicators show outflow, not droplet trajectories. Pour tilts slowly. Other motions drive lateral slosh.</p>
 <p>Evolution minimizes 75% mean plus 25% worst spill in mL, with a penalty of 0.25 times squared flow error. Trials vary fill, drive, damping and discharge coefficients. Pour and rest use walking for the search. The flow test always uses a fixed 25 mm head.</p>
 <p>Acceptable flow is within your chosen percentage of target, with at least 75% of target when half the vent or one of two inlets is blocked separately. Guard overhang must exceed 1.732 times the gap by 0.5 mm. Tick Lock to keep a dimension fixed. The candidate is compared with your starting lid on a separate set before you choose whether to apply it.</p>
 <p>This reduced model omits breaking waves, spray, wetting, trapped air, thermal effects and rim leaks. The CAD export is a flat test plate with a 4 mm flange. It has no snap fit or seal. Clamp for cold-water tests only.</p></details>
 </div></div>`;
}

export function installFluids(openStep){
 const el=id=>document.getElementById(id),root=el('fluidLab');
 root.innerHTML='<div id="lidV2" hidden></div><div id="lidV1">'+fluidMarkup()+'</div>';
 const toggle=v2=>{
  el('lidV1').hidden=v2;el('lidV2').hidden=!v2;
  if(v2)stopPlayback();
 };
 const advanced=installLid(openStep,toggle,write);
 el('flAdvanced').onclick=()=>advanced.open();
 function switchFluid(design){
  el('flDesignPanel').hidden=!design;
  el('flExperimentPanel').hidden=el('flSearchPanel').hidden=design;
  el('flDesignMode').setAttribute('aria-pressed',String(design));
  el('flExperimentMode').setAttribute('aria-pressed',String(!design));
 }
 el('flDesignMode').onclick=()=>switchFluid(true);
 el('flExperimentMode').onclick=()=>switchFluid(false);
 const original={format:'fluid-lab-1',cup:fluidCup,lid:fluidLid,motion:'walk',guard:true,budget:'standard',seed:42,locks:[],record:null};
 const form=el('flForm'),dims=Object.keys(fluidLid),keys=Object.keys(fluidCup);
 let record=null,pin=null,active=null,run=null,report=null,worker=null,animation=0;
 const fmt=x=>x.toFixed(2);
 const hint=message=>{
  el('flError').hidden=!message;el('flError').textContent=message||'';
 };
 function read(){
  const numeric=k=>{
   const input=el('fl-'+k);
   if(el('flRow-'+k).hidden&&!input.validity.valid)return active?.cup[k]??active?.lid[k]??fluidCup[k]??fluidLid[k];
   return input.valueAsNumber;
  };
  const values=list=>Object.fromEntries(list.map(k=>[k,numeric(k)]));
  return fluidSetup({format:original.format,cup:values(keys),lid:values(dims),guard:el('flGuard').checked,
   motion:el('flMotion').value,budget:el('flBudget').value,seed:el('flSeed').valueAsNumber,
   record,locks:dims.filter(k=>el('flLock-'+k).checked)});
 }
 function write(s){
  const setup=fluidSetup(s);
  record=setup.record;
  for(const [k,v] of Object.entries({...setup.cup,...setup.lid}))el('fl-'+k).value=v;
  for(const k of dims)el('flLock-'+k).checked=setup.locks.includes(k);
  el('flSeed').value=setup.seed;el('flGuard').checked=setup.guard;
  el('flMotion').value=setup.motion;el('flBudget').value=setup.budget;
  refresh();
 }
 function stopPlayback(){
  cancelAnimationFrame(animation);animation=0;el('flPlay').textContent='Play';
 }
 function seek(i){
  const f=run.frames[i];
  el('flTime').value=i;
  el('flClock').textContent=f.t.toFixed(2)+' s';
  el('flSlotRate').textContent='Slot '+fmt(f.flow);
  el('flVentRate').textContent='Vent '+fmt(f.ventFlow);
  el('flCursor').setAttribute('transform','translate('+(800*i/(run.frames.length-1))+' 0)');
  fluidDraw(el,active.cup,f);
 }
 el('flPlay').onclick=()=>{
  if(animation)return stopPlayback();
  let i=+el('flTime').value;
  if(i===run.frames.length-1)i=0;
  const start=performance.now()-1000*run.frames[i].t;
  function tick(now){
   const pt=Math.min(run.frames.length-1,Math.max(0,Math.round((now-start)/1000/run.frames[1].t)));
   seek(pt);
   if(pt===run.frames.length-1)stopPlayback();else animation=requestAnimationFrame(tick);
  }
  el('flPlay').textContent='Pause';animation=requestAnimationFrame(tick);
 };
 el('flTime').oninput=e=>{stopPlayback();seek(+e.target.value)};
 el('flPeak').onclick=()=>{stopPlayback();seek(run.peakIndex)};
 el('flGraph').onclick=e=>{
  const rect=el('flGraph').getBoundingClientRect();
  stopPlayback();seek(Math.max(0,Math.min(run.frames.length-1,Math.round((e.clientX-rect.left)/rect.width*(run.frames.length-1)))));
 };
 function table(headers,rows){
  return '<div class="fl-scroll"><table><thead><tr>'+headers.map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+
   rows.map(row=>'<tr>'+row.map(v=>'<td>'+(typeof v==='number'?fmt(v):v)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
 }
 function compareLids(wave){
  const {cup,lid,guard,motion}=active;
  function row(label,g,shield,output){
   const b=fluidBench(cup,g,shield);
   return [label,output.total,b.flow,b.half,shield?b.one:'—'];
  }
  const rows=[row('Current',lid,guard,run)];
  if(guard)rows.push(row('No guard',lid,false,runFluid(wave,lid,false)));
  if(pin&&fluidFits(cup,pin.lid,pin.guard))rows.push(row('Pinned',pin.lid,pin.guard,runFluid(wave,pin.lid,pin.guard)));
  el('flCompare').innerHTML=table(['Lid',motion==='sip'?'Poured (mL)':'Spill (mL)','Flow','½ vent','1 inlet'],rows);
  el('flBench').textContent='Same motion for each lid. Flow columns use mL/s at 25 mm head, with restrictions tested separately.'+(pin&&rows.at(-1)[0]!=='Pinned'?' Pinned guard does not fit this bore.':'');
  el('flClear').hidden=!pin;
 }
 function refresh(){
  stopPlayback();report=null;el('flSearch').hidden=true;
  el('flProgress').textContent=el('flDelta').textContent='';
  const m=el('flMotion').value;
  el('flRecorded').hidden=m!=='recorded';
  el('flSamples').textContent=record?record.length+' samples · '+record.at(-1)[0]+' s':'';
  for(const [field,visible] of Object.entries({angle:m==='sip',duration:m!=='recorded',frequency:['walk','sine'].includes(m),acceleration:['walk','brake','sine'].includes(m),gap:el('flGuard').checked,over:el('flGuard').checked}))
   el('flRow-'+field).hidden=!visible;
  const [p,n,train,test]=fluidBudgets[el('flBudget').value];
  el('flWork').textContent=p+' lids × '+n+' generations · '+train+' training motions · '+test+' unseen tests.'+(['sip','still'].includes(m)?' Search uses walking and jolts.':'');
  let setup;
  try{setup=read()}catch(e){
   hint(e.message);el('flRun').disabled=true;
   root.classList.add('fl-invalid');el('lidV1').querySelector('.fl-display').inert=true;
   for(const id of ['flSave','flCAD','flCSV'])el(id).disabled=true;
   el('flDimsNote').textContent='Correct the inputs to update the last preview.';
   return;
  }
  active=setup;
  root.classList.remove('fl-invalid');el('lidV1').querySelector('.fl-display').inert=false;hint('');
  for(const id of ['flSave','flCAD','flCSV','flRun'])el(id).disabled=false;
  const {cup:c,lid:g,guard,motion}=active;
  const wave=fluidWave(c,motion,record);
  run=runFluid(wave,g,guard,true);
  const bench=fluidBench(c,g,guard);
  el('flDimsNote').textContent=guard?'Guard span '+(g.width+2*g.over)+' mm · '+(g.over>=Math.sqrt(3)*g.gap+.5?'60° clearance met.':'Below 60° clearance target.'):'Direct opening with a rear vent.';
  el('flHeading').textContent=fluidMotions[motion]+' · '+wave.duration.toFixed(2)+' s';
  el('flNatural').textContent='Natural frequency '+fmt(sloshHz(c))+' Hz';
  el('flDiagram').innerHTML=fluidDiagram(c,g,guard);
  el('flGraph').innerHTML=fluidPlot(run);
  const stats=[[motion==='sip'?'Total poured':'Total spill',run.total,'mL'],['Via vent',run.vent,'mL'],['Peak outflow',run.peak,'mL/s'],['Bench flow',bench.flow,'mL/s']];
  el('flMetrics').innerHTML=stats.map(([k,v,u])=>'<div>'+k+'<strong>'+fmt(v)+' <small>'+u+'</small></strong></div>').join('');
  el('flCaution').textContent=run.extreme?'Large wave or exposed bottom. Flow estimates are especially uncertain.':'Model estimate · cup frame · 240 Hz. Validate on a cold-water fixture.';
  el('flCaution').classList.toggle('fl-warning',run.extreme);
  el('flTime').max=run.frames.length-1;
  seek(run.peakIndex||Math.floor(run.frames.length/2));
  compareLids(wave);
 }
 function busyState(busy){
  el('flInputs').disabled=busy;el('flStop').hidden=!busy;
  el('flLoad').disabled=busy;
 }
 function stopSearch(){
  worker?.terminate();worker=null;busyState(false);
 }
 el('flStop').onclick=()=>{stopSearch();el('flProgress').textContent='Search stopped.'};
 function showResult(r){
  report=r;el('flSearch').hidden=false;
  const {base,candidate,g}=r;
  const extreme=base.rows.filter((a,i)=>a.extreme||candidate.rows[i].extreme).length;
  const wins=base.rows.filter((a,i)=>a.spill>candidate.rows[i].spill+1e-6).length;
  const row=(name,x)=>[name,x.metrics.mean,x.metrics.worst,x.metrics.flow,x.metrics.score];
  const verdict=!candidate.viable?'No qualifying lid. '+candidate.reason+'.':r.improved?
   (base.viable?'Lower score on unseen tests.':'Candidate meets the constraints. Starting lid failed them.'):'Keep the starting lid. No gain on unseen tests.';
  el('flDecision').textContent=verdict+' '+r.testN+' paired tests · '+r.evaluations+' designs evaluated. Less spill in '+wins+' of '+r.testN+' trials.'+
   (extreme?' '+extreme+' trials reached large waves or exposed the bottom. Treat those estimates cautiously.':'');
  el('flTable').innerHTML=table(['Lid','Mean mL','Worst mL','Flow mL/s','Score ↓'],[row('Start',base),row('Candidate',candidate)])+
   '<p>Slot '+g.width+' × '+g.depth+' mm · vent Ø'+g.vent+' mm'+(active.guard?' · gap '+g.gap+' mm · overhang '+g.over+' mm':'')+'</p>';
  el('flApply').disabled=!candidate.viable;
  el('flProgress').textContent=verdict;
  el('flSearch').scrollIntoView({block:'nearest'});
 }
 form.onsubmit=e=>{
  e.preventDefault();
  if(worker)return;
  try{
   active=read();stopPlayback();hint('');busyState(true);
   el('flSearch').hidden=true;el('flProgress').textContent='Preparing paired tests…';
   const src=window.EVOLUTION_FLUID_SOURCE;
   const url=src?URL.createObjectURL(new Blob([src],{type:'text/javascript'})):new URL('../fluid-worker.js',import.meta.url);
   worker=new Worker(url,{type:'module'});
   if(src)URL.revokeObjectURL(url);
   worker.onmessage=({data})=>{
    if(data.progress){const {n,generations,evaluations}=data.progress;
     el('flProgress').textContent='Generation '+n+' / '+generations+' · '+evaluations+' designs';return}
    stopSearch();
    if(data.error){el('flProgress').textContent=data.error;return}
    showResult(data.result);
   };
   worker.onerror=e=>{stopSearch();el('flProgress').textContent=e.message||'Unable to start the fluid worker.'};
   worker.postMessage(active);
  }catch(err){stopSearch();hint(err.message)}
 };
 el('flApply').onclick=()=>{
  pin={lid:active.lid,guard:active.guard};
  write({...active,lid:report.g});
  el('flProgress').textContent='Candidate applied. Previous lid pinned for comparison.';
 };
 el('flReport').onclick=()=>download('fluid-results.json',JSON.stringify({setup:active,report},null,2));
 el('flPin').onclick=()=>{pin={lid:active.lid,guard:active.guard};compareLids(fluidWave(active.cup,active.motion,record))};
 el('flClear').onclick=()=>{pin=null;compareLids(fluidWave(active.cup,active.motion,record))};
 el('flFine').onclick=()=>{
  const fine=runFluid(fluidWave(active.cup,active.motion,record,480),active.lid,active.guard);
  el('flDelta').textContent=fmt(fine.total)+' mL · change '+(fine.total-run.total).toFixed(3)+' mL at half the time step';
 };
 el('flCSV').onclick=()=>download('fluid-trace.csv',fluidTraceCSV(run),'text/csv');
 el('flCAD').onclick=()=>download('lid.scad',fluidCAD(active),'text/plain');
 el('flSave').onclick=()=>download('fluid-setup.json',JSON.stringify(active,null,2));
 async function loadFile(input,motion){
  const file=input.files[0];input.value='';if(!file)return;
  try{
   if(file.size>2000000)throw Error('Choose a file under 2 MB.');
   const text=await file.text();
   if(worker)return;
   if(motion){record=parseFluidCSV(text);el('flMotion').value='recorded';refresh()}
   else{
    const data=JSON.parse(text);
    if(['fluid-lab-2','lid-checkpoint'].includes(data.format))advanced.open(data);
    else write(data);
   }
  }catch(err){hint(err.message)}
 }
 el('flLoad').onchange=e=>loadFile(e.target,false);
 el('flMotionCSV').onchange=e=>loadFile(e.target,true);
 el('flSTEP').onclick=()=>openStep({
  roles:[['lid','Lid · detect openings'],['cup','Cup · detect bore'],['guard','Guard channel'],['slot','Slot tool'],['vent','Vent tool'],
   ...['diameter','height',...dims].map(k=>['map-'+k,'Measure · '+fluidNames[k]])],
  preview(role,geo,name,options){
   const key=role.startsWith('map-')?role.slice(4):null;
   const fit=key?{[key]:geo.size[0]}:stepFluid(geo,role,read().lid);
   let axis;
   if(key){
    axis=document.createElement('select');
    for(const [i,label] of ['Length','Width','Height'].entries())axis.add(new Option(label,i));
    options.append(axis);
   }
   const rows=Object.keys(fit).filter(k=>k!=='guard').map(k=>[k,fluidNames[k],fit[k],fluidBounds[k][2]]);
   const values=stepFields(options,rows);
   if(axis)axis.onchange=()=>{const step=fluidBounds[key][2];options.querySelector('input').value=+(Math.round(geo.size[axis.value]/step)*step).toFixed(6)};
   const info=role==='lid'?(fit.guard?'Guard detected. ':'No matching guard detected. '):'';
   return {description:info+'Reduced fluid model. Check rounded dimensions in mm. Cup height uses the outer extent, so subtract the base thickness if needed.',
    apply(){
     const setup=read();
     for(const [k,v] of Object.entries(values()))(dims.includes(k)?setup.lid:setup.cup)[k]=v;
     if('guard' in fit)setup.guard=fit.guard;
     if(['over','gap'].includes(key))setup.guard=true;
     write(setup);switchFluid(true);
     el('flProgress').textContent='Applied STEP measurements from '+name;
    }};
  }
 });
 el('flReset').onclick=()=>{pin=null;write(original)};
 for(const b of root.querySelectorAll('[data-lid]'))b.onclick=()=>{
  const type=b.dataset.lid,sport=type==='sport';
  const g=sport?{width:10,depth:5,gap:5,over:9.5,vent:3}:fluidLid;
  for(const k of dims)el('fl-'+k).value=g[k];
  el('fl-target').value=sport?16.5:type==='plain'?13.5:12;el('flGuard').checked=type!=='plain';refresh();
 };
 form.addEventListener('input',e=>{if(e.target.type!=='file')refresh()});
 function route(){
  const open=location.hash==='#fluids';
  el('designLab').hidden=open;root.hidden=!open;document.body.classList.toggle('fluid-active',open);
  el('labLink').setAttribute('aria-current',open?'false':'page');
  el('fluidLink').setAttribute('aria-current',open?'page':'false');
  if(open&&!active){write(original);advanced.open()}
  if(!open){stopPlayback();advanced.stop()}
 }
 window.addEventListener('hashchange',route);route();
}

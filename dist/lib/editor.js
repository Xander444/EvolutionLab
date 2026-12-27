import {constraint,designPoints,constrainWalls,geneDefinitions,inspectContour,wallBand} from './transport.js';
import {cadSolids} from './cad.js';

export function editCheck(genes,config,data){
 const defs=geneDefinitions(config);
 for(const d of defs){
  const value=genes[d.key];
  if(!Number.isFinite(value)||value<d.min||value>d.max||(d.integer&&!Number.isInteger(value)))
   throw Error(d.label+' must be within '+d.min+' and '+d.max+'.');
 }
 const errors=constraint(genes,config);
 if(errors.length)throw Error(errors.join('. '));
 cadSolids(genes,null,wallBand(data,config));
 return inspectContour(genes);
}

// Handles sit on the actual interpolated contour, including the scanned profile.
export function controlPoints(genes){
 const p=designPoints(genes),out=[];
 for(const [side,sign] of [['left',-1],['right',1]]){
  if(genes.mirrorWalls&&side==='right')continue;
  out.push({key:'mouth',x:0,y:sign*genes.mouth/2,factor:sign*2});
  for(let i=1;i<=4;i++){
   const x=genes.taper*i/5;
   const knot=p[side].find(v=>Math.abs(v[0]-x)<1e-6);
   if(knot)out.push({key:side+i,x,y:sign*knot[1],factor:sign});
  }
  out.push({key:'throat',x:genes.taper+genes.sleeve*.65,y:sign*genes.throat/2,factor:sign*2});
 }
 return out;
}

export function createEditor({config,active,preview,commit}){
 const el=id=>document.getElementById(id);
 const canvas=el('designCanvas'),host=el('manualFields'),feedback=el('constraintFeedback');
 let draft=null,signature='',points=[],drag=null,enabled=true;
 let limits={},history=[],saved=null,focusKey=null;
 const labels={mouth:'Entry',throat:'Exit',taper:'Taper',sleeve:'Straight',curve:'Profile'};
 const short=k=>labels[k]||k.replace('left','L').replace('right','R');
 const exact=v=>Number.isFinite(v)?String(v):'';
 function reset(){
  draft=null;signature='';drag=null;focusKey=null;
  el('undoDesign').disabled=!history.length;feedback.className='';
  feedback.textContent='Drag a point or type a value. Lock dimensions to keep them fixed during evolution.';
 }
 function rows(){
  const {item}=active(),g=item.genes,c=config();
  const key=JSON.stringify([item.id,g,limits,c.maxWidth,c.maxLength,c.throatMin,c.throatMax,c.wallStock,c.wallHeight,c.slopeLimit]);
  if(key===signature||draft)return;
  signature=key;
  const defs=geneDefinitions({...c,bounds:undefined,mirrorWalls:+!!g.mirrorWalls}).filter(d=>!d.hidden);
  function input(d){
   const k=d.key,range=limits[k],locked=range&&range[0]===range[1];
   const value=g[k]??0;
   const row=document.createElement('div');
   row.className='parameter'+(d.group?' bend':'');
   const name=short(k);
   row.innerHTML='<label for="edit_'+k+'">'+name+'</label>'+
    (d.categorical?'<select id="edit_curve"><option value="0">Angular</option><option value="1">Smooth</option><option value="2">Scanned</option></select>':
     '<input type="number" step="any" required id="edit_'+k+'" aria-label="'+d.label+' in mm">')+
    '<button class="lock" aria-label="Lock '+d.label+'" title="Keep this value fixed in searches" aria-pressed="'+!!locked+'" data-lock="'+k+'"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/><path d="M12 14v3"/></svg></button>';
   const field=row.querySelector('input,select');
   field.value=d.categorical?value:Number(value.toFixed(4));
   field.dataset.exact=exact(value);
   field.title=d.label+' · '+d.min+' to '+d.max;
   if(!d.categorical){
    row.insertAdjacentHTML("beforeend",'<button class="rangeButton" data-range="'+k+'" aria-label="Search range for '+d.label+'" aria-expanded="false" title="Set search range">•••</button>'+
     '<div class="rangeInputs" hidden><label>Min<input type="number" aria-label="Minimum '+d.label+'" step="any" id="lo_'+k+'" placeholder="'+d.min+'" value="'+(range&&!locked?range[0]:'')+'"></label>'+
     '<label>Max<input type="number" aria-label="Maximum '+d.label+'" step="any" id="hi_'+k+'" placeholder="'+d.max+'" value="'+(range&&!locked?range[1]:'')+'"></label></div>');
    row.querySelector('input').value=Number(value.toFixed(4));
    row.querySelector('[data-range]').classList.toggle('limited',!!range&&!locked);
   }
   return row;
  }
  host.replaceChildren();
  const dimensions=document.createElement('div');dimensions.className='dimensions';
  defs.filter(d=>!d.group).forEach(d=>dimensions.append(input(d)));
  host.append(dimensions);
  const bends=document.createElement('details');bends.id='bends';
  bends.innerHTML='<summary>Wall bends <span>20 · 40 · 60 · 80%</span></summary><div class="bendGrid"></div>';
  const bendDefs=defs.filter(d=>d.group).sort((a,b)=>a.key.at(-1)-b.key.at(-1));
  for(const d of bendDefs)bends.lastChild.append(input(d));
  host.append(bends);
  saved=Object.fromEntries([...el('limitsFields').querySelectorAll('input')].map(i=>[i.id,i.value]));
 }
 function read(){
  const genes={},bounds={},c=config();
  for(const field of host.querySelectorAll('[id^=edit_]')){
   const k=field.id.slice(5);
   genes[k]=field.dataset.exact!==undefined?Number(field.dataset.exact):field.value===''?NaN:Number(field.value);
   if(el('edit_'+k).parentElement.querySelector('.lock').getAttribute('aria-pressed')==='true')bounds[k]=[genes[k],genes[k]];
   else if(el('lo_'+k)&&(el('lo_'+k).value!==''||el('hi_'+k).value!=='')){
    const lo=el('lo_'+k),hi=el('hi_'+k);
    bounds[k]=[Number(lo.value||lo.placeholder),Number(hi.value||hi.placeholder)];
   }
  }
  delete c.bounds;
  if(Object.keys(bounds).length)c.bounds=bounds;
  return {g:constrainWalls(genes,!!c.mirrorWalls),c};
 }
 function change(){
  if(!enabled)return;
  const {g,c}=read();
  draft={g,c,valid:false};
  try{
   const invalid=el('limitsFields').querySelector(':invalid');
   if(invalid)throw Error('Check '+invalid.parentElement.textContent.trim()+'.');
   editCheck(g,c,active().data);
   draft.valid=true;
   feedback.textContent='Ready to apply. Search limits will follow this design.';
   feedback.className='ok';
  }catch(e){feedback.className='bad';feedback.textContent=e.message}
  preview();
  refresh();
 }
 function refresh(){
  el('applyDesign').disabled=!enabled||!draft?.valid;
  el('discardDesign').disabled=!enabled||!draft;
  el('undoDesign').disabled=!enabled||!history.length||!!draft;
  el('designCanvas').classList.toggle('editing',!!draft);
 }
 function revert(){
  if(!draft)return;
  for(const [k,v] of Object.entries(saved||{}))el(k).value=v;
  reset();rows();refresh();preview();
 }
 function apply(){
  if(!draft)return true;
  change();
  if(!draft.valid){feedback.scrollIntoView({block:'nearest'});return false}
  const {item}=active(),{g,c}=draft;
  history.push({item:structuredClone(item),c:{...config(),...Object.fromEntries(Object.entries(saved).map(([k,v])=>[k,+v]))}});
  if(history.length>30)history.shift();
  const keepOpen=el('bends').open;
  limits=c.bounds||{};
  reset();
  commit({id:-Date.now(),genes:g,parents:[],origin:'custom design'},c);
  if(keepOpen)el('bends').open=true;
  refresh();return true;
 }
 el('applyDesign').onclick=apply;el('discardDesign').onclick=revert;
 el('undoDesign').onclick=()=>{
  if(!enabled||!history.length)return;
  const {item,c}=history.pop();limits=c.bounds||{};reset();commit(item,c);refresh();
 };
 host.oninput=e=>{delete e.target.dataset.exact;change()};
 el('limitsFields').oninput=change;
 host.onclick=e=>{
  const b=e.target.closest('button');if(!b)return;
  const open=b.getAttribute('aria-pressed')==='true';
  if(b.dataset.lock){
   b.setAttribute('aria-pressed',String(!open));
   change();
  }else if(b.dataset.range){
   const row=b.nextElementSibling;row.hidden=!row.hidden;
   b.setAttribute('aria-expanded',String(!row.hidden));
  }
 };
 function handles(ctx,g,X,Y,scale){
  points=controlPoints(g).map(p=>({...p,x:X(p.x),y:Y(p.y),scale}));
  if(!enabled)return;
  for(const p of points){
   ctx.beginPath();ctx.arc(p.x,p.y,p.key===focusKey?7:5,0,Math.PI*2);
   ctx.lineWidth=2;ctx.strokeStyle=draft&&!draft.valid?'#be4434':'#00745d';
   ctx.fillStyle=p.key===focusKey?'#89efd3':'#fff';ctx.fill();ctx.stroke();
  }
 }
 const closest=e=>points.map(p=>({...p,dist:Math.hypot(e.offsetX-p.x,e.offsetY-p.y)})).sort((a,b)=>a.dist-b.dist)[0];
 canvas.onpointerdown=e=>{
  const p=closest(e);
  if(!enabled||!p||p.dist>16||e.button!==0||!el('edit_'+p.key))return;
  e.preventDefault();
  el('designMode').click();
  const field=el('edit_'+p.key);
  drag={...p,origin:e.clientY,start:Number(field.value)};
  focusKey=p.key;canvas.setPointerCapture(e.pointerId);
  if(field.closest('details'))el('bends').open=true;
  field.focus({preventScroll:true});
 };
 canvas.onpointermove=e=>{
  if(!enabled)return;
  if(!drag){canvas.style.cursor=closest(e)?.dist<=16?'ns-resize':'';return}
  const field=el('edit_'+drag.key);
  const v=drag.start+(e.clientY-drag.origin)*drag.factor/drag.scale;
  const def=geneDefinitions({...config(),bounds:undefined}).find(d=>d.key===drag.key);
  if(!def)return;
  field.value=Number(Math.min(def.max,Math.max(def.min,v)).toFixed(1));
  delete field.dataset.exact;change();
 };
 canvas.onlostpointercapture=()=>{drag=null;focusKey=null;preview()};
 reset();refresh();
 function loadGuide(fit){
  if(!enabled||draft)throw Error('Apply or revert the current draft before replacing a guide.');
  rows();
  for(const [k,v] of Object.entries(fit.genes)){
   const field=el('edit_'+k);
   if(!field)continue;
   field.value=Number(v.toFixed(5));field.dataset.exact=String(v);
  }
  if(fit.stock>=.1&&fit.stock<=100)el('wallStock').value=Number(fit.stock.toFixed(1));
  if(fit.height>0&&fit.height<=500)el('wallHeight').value=Number((fit.height+active().data.railBottom).toFixed(1));
  change();
 }
 return {rows,handles,apply,revert,loadGuide,get draft(){return draft},get limits(){return limits},
  setLimits(b,clear=true){limits=b||{};if(clear)history=[];reset();refresh()},
  enable(on){enabled=on;for(const f of host.querySelectorAll('input,button,select'))f.disabled=!on;refresh()}
 };
}

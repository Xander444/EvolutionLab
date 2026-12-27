import {createFormulaTask} from './expressions.js';
import {stepFields} from './step-dialog.js';

export function formulaDesigner(el,commit){
 const host=el('formulaInputs'),feedback=el('formulaReadout');
 let original='',definition=null,clean='';
 function value(d,key){return el('variable-'+d.key+'-'+key).valueAsNumber}
 function draft(){
  const spec=structuredClone(definition);
  spec.seed={};
  for(const d of spec.genes){
   d.min=value(d,'min');d.max=value(d,'max');spec.seed[d.key]=value(d,'value');
  }
  return spec;
 }
 function evaluate(){
  try{
   const spec=draft(),task=createFormulaTask(spec);
   const r=task.evaluate(task.seed);
   feedback.textContent=[r.reason,...spec.metrics.map(m=>m.key+' '+Number(r.metrics[m.key].toPrecision(6))+' '+(m.unit||''))].join(' · ');
   feedback.classList.toggle('bad',!r.viable);
   return spec;
  }catch(err){feedback.textContent=err.message;feedback.classList.add('bad');return null}
 }
 function load(spec){
  const key=JSON.stringify(spec);
  if(key===original)return;
  const task=createFormulaTask(spec);
  definition=spec;original=key;host.replaceChildren();el('formulaTitle').textContent=task.name;
  for(const d of spec.genes){
   const group=document.createElement('div'),title=document.createElement('b');
   title.textContent=(d.label||d.key)+(d.unit?' · '+d.unit:'');
   group.append(title);group.className='variable-group';
   for(const [name,label,v] of [['min','Min',d.min],['value','Start',d.integer?Math.round(task.seed[d.key]):task.seed[d.key]],['max','Max',d.max]]){
    const row=document.createElement('label'),input=document.createElement('input');
    input.id='variable-'+d.key+'-'+name;input.value=v;input.type='number';
    input.step=d.integer?1:'any';input.setAttribute('aria-label',d.key+' '+label);
    row.append(label,input);group.append(row);
   }
   host.append(group);
  }
  clean=JSON.stringify(draft());evaluate();
 }
 function use(){
  const spec=evaluate();
  if(!spec)return;
  if(JSON.stringify(JSON.parse(el('taskEditor').value))!==original)
   throw Error('The task definition has changed. Apply the JSON in Task studio before editing dimensions.');
  commit(spec);
 }
 function map(key,geo,name,options){
  const d=definition.genes.find(g=>g.key===key);
  const unit=d.unit||'task units';
  const select=document.createElement('select'),row=document.createElement('label');
  row.className='field';row.append('Source extent',select);
  const factor=({m:.001,cm:.1,in:1/25.4,inch:1/25.4})[unit]||1;
  geo.size.forEach((v,i)=>select.add(new Option(['Length','Width','Height'][i]+' · '+Number(v.toFixed(4))+' mm',i)));
  options.append(row);
  const values=stepFields(options,[[key,d.key+' ('+unit+')',geo.size[0]*factor]]);
  select.onchange=()=>options.querySelector('input').value=Number((geo.size[select.value]*factor).toFixed(8));
  return {description:'Maps one extent to a starting value. Check units and bounds before applying the design.',apply(){
   el('variable-'+key+'-value').value=values()[key];evaluate();
  }};
 }
 host.oninput=evaluate;
 el('formulaUse').onclick=()=>{try{use()}catch(err){feedback.textContent=err.message}};
 el('formulaRevert').onclick=()=>{original='';load(definition)};
 return {load,map,changed:()=>clean!==JSON.stringify(draft()),selected(genes){
  for(const d of definition.genes)el('variable-'+d.key+'-value').value=d.integer?Math.round(genes[d.key]):genes[d.key];
  evaluate();
 }};
}

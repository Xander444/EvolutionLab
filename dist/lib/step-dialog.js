import {stepGeometry} from './step-parts.js';

// Shared session catalogue. Only the chosen simulation data enters a saved setup.
export function createStepDialog(){
 const dialog=document.createElement('dialog');
 dialog.id='stepDialog';dialog.setAttribute('aria-labelledby','stepHeading');
 dialog.innerHTML=`<div class="section-heading"><h2 id="stepHeading">Import STEP components</h2><button id="stepClose">Close</button></div>
 <p class="small">Local import · STEP / STP / STL · 40 MB per file. Select one or several bodies in their assembly coordinates.</p>
 <div class="step-tools"><label class="file-button">Add files<input id="stepFiles" type="file" accept=".step,.stp,.stl" multiple></label>
 <button id="stepAll">Select all</button><button id="stepClear">Clear files</button></div>
 <div id="stepList"></div>
 <div class="step-controls"><label class="field">Use as<select id="stepRole"></select></label>
 <label class="field">Length / width / up<select id="stepAxes"></select></label></div>
 <label class="check"><input type="checkbox" id="stepFlip"> Reverse travel</label><label class="check"><input type="checkbox" id="stepInvert"> Flip up axis</label>
 <details><summary>Transform selection · origin in mm</summary><div class="step-controls">
 ${['Scale','Rotate X','Rotate Y','Rotate Z','Move X','Move Y','Move Z'].map((k,i)=>'<label class="field">'+k+'<input id="stepTransform'+i+'" type="number" step="any" value="'+(i?0:1)+'"></label>').join('')}</div></details>
 <canvas id="stepPreview" width="900" height="330" aria-label="Isometric preview of selected bodies"></canvas>
 <div id="stepSize"></div><div id="stepOptions"></div>
 <p role="status" class="small" id="stepStatus"></p>
 <button id="stepUse" class="primary">Apply selection</button>`;
 document.body.append(dialog);
 const el=k=>dialog.querySelector('#step'+k),list=el('List');
 for(const axes of ['XYZ','YXZ','XZY','ZXY','YZX','ZYX'])el('Axes').add(new Option([...axes].join(' / '),axes));
 let parts=[],context=null,pending=null,action=null,serial=0;
 function read(buffer){
  const embedded=window.EVOLUTION_STEP_SOURCE;
  const url=embedded?URL.createObjectURL(new Blob([embedded],{type:'text/javascript'})):new URL('../step-worker.js',import.meta.url);
  const w=new Worker(url);
  if(embedded)URL.revokeObjectURL(url);
  return new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>finish('STEP conversion timed out. Try a smaller selection.'),90000);
   function finish(error,output){
    clearTimeout(timer);w.terminate();pending=null;
    if(error)reject(Error(error));else resolve(output);
   }
   pending=()=>finish('Import cancelled.');
   w.onerror=e=>finish(e.message||'Could not start the CAD reader.');
   w.onmessage=({data})=>finish(data.error,data.parts);
   w.postMessage(buffer,[buffer]);
  });
 }
 function message(s,bad=false){
  el('Status').textContent=s;el('Status').classList.toggle('bad',bad);
 }
 function draw(geo){
  const canvas=el('Preview'),ctx=canvas.getContext('2d');
  ctx.clearRect(0,0,900,330);
  if(!geo)return;
  const [x,y,z]=geo.size,scale=Math.min(810/((x+y)*.866),300/((x+y)*.5+z));
  const center=geo.lo.map((a,j)=>a+geo.size[j]/2),faces=[];
  for(const [index,m] of geo.meshes.entries()){
   const v=m.v;
   const projected=[];
   for(let j=0;j<v.length;j+=3){
    const a=(v[j]-center[0])*scale,b=(v[j+1]-center[1])*scale,c=(v[j+2]-center[2])*scale;
    projected.push([450+(a+b)*.866,165+(a-b)*.5-c,a-b+c]);
   }
   const stride=3*Math.max(1,Math.ceil(m.indices.length/180000));
   for(let j=0;j<m.indices.length;j+=stride){
    const a=projected[m.indices[j]],b=projected[m.indices[j+1]],c=projected[m.indices[j+2]];
    faces.push([a,b,c,a[2]+b[2]+c[2],index]);
   }
  }
  faces.sort((a,b)=>a[3]-b[3]);
  for(const [a,b,c,,index] of faces){
   const dx=b[0]-a[0],dy=b[1]-a[1],nx=c[0]-a[0],ny=c[1]-a[1];
   const cross=dx*ny-dy*nx;
   if(!cross)continue;
   const light=(dx*(c[2]-a[2])-nx*(b[2]-a[2]))/cross;
   ctx.fillStyle=ctx.strokeStyle='hsl('+(165+(index%4)*17)+' 40% '+(51+Math.atan(light)*13)+'%)';
   ctx.lineWidth=.65;ctx.beginPath();ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1]);ctx.lineTo(c[0],c[1]);ctx.closePath();ctx.fill();ctx.stroke();
  }
 }
 function preview(){
  action=null;el('Use').disabled=true;el('Options').replaceChildren();el('Size').textContent='';
  const picked=parts.filter((_,i)=>list.children[i].firstChild.checked);
  draw(null);
  if(!picked.length){message('Choose components to preview.');return}
  try{
   const args=Array.from({length:7},(_,i)=>el('Transform'+i).valueAsNumber);
   if(!args.every(Number.isFinite)||args[0]<=0||args[0]>10000)throw Error('Use finite transforms with positive scale up to 10,000.');
   const geo=stepGeometry(transformParts(picked,args),el('Axes').value,el('Flip').checked,el('Invert').checked);
   draw(geo);el('Size').textContent=geo.size.map(v=>+v.toFixed(3)).join(' × ')+' mm';
   const name=picked.length===1?picked[0].name:picked.length+' bodies';
   const next=context.preview(el('Role').value,geo,name,el('Options'));
   action=next.apply;el('Use').disabled=false;
   message(next.description);
  }catch(err){message(err.message,true)}
 }
 function enable(enabled){
  for(const control of dialog.querySelectorAll('input,select,button'))if(control!==el('Close'))control.disabled=!enabled;
  el('Use').disabled=!enabled||!action;
 }
 el('Files').onchange=async e=>{
  const files=[...e.target.files],id=++serial;
  e.target.value='';if(!files.length)return;
  enable(false);
  try{
   const added=[];
   for(const file of files){
    if(file.size>40e6||!file.size)throw Error('Choose non-empty CAD files under 40 MB each.');
    message('Reading '+file.name+'…');
    const buffer=await file.arrayBuffer();
    if(id!==serial)return;
    const meshes=/\.stl$/i.test(file.name)?[readSTL(buffer)]:await read(buffer);
    if(id!==serial)return;
    for(const mesh of meshes)added.push({...mesh,name:file.name+' · '+mesh.name});
   }
   for(const item of list.children)item.firstChild.checked=false;
   for(const mesh of added){
    parts.push(mesh);
    const label=document.createElement('label'),check=document.createElement('input');
    check.type='checkbox';check.checked=true;
    label.append(check,document.createTextNode(mesh.name));list.append(label);
   }
   preview();
  }catch(err){if(id===serial)message(err.message,true)}
  finally{if(id===serial)enable(true)}
 };
 for(let i=0;i<7;i++)el('Transform'+i).onchange=preview;
 el('All').onclick=()=>{for(const item of list.children)item.firstChild.checked=true;preview()};
 el('Clear').onclick=()=>{parts=[];list.replaceChildren();preview()};
 for(const field of ['Role','Axes','Flip','Invert','List'])el(field).onchange=preview;
 el('Use').onclick=()=>{try{action();dialog.close()}catch(err){message(err.message,true)}};
 el('Close').onclick=()=>dialog.close();
 dialog.onclose=()=>{serial++;pending?.();enable(true)};
 return options=>{
  context=options;
  el('Role').replaceChildren(...options.roles.map(([key,label])=>new Option(label,key)));
  preview();dialog.showModal();
 };
}

// Allow inspection and correction of measurements before touching live fields.
export function stepFields(host,rows){
 const fields=[];
 for(const [key,label,value,step='any'] of rows){
  const row=document.createElement('label'),input=document.createElement('input');
  row.className='field';input.type='number';input.step=step;
  input.value=Number((step==='any'?value:Math.round(value/step)*step).toFixed(6));
  row.append(label,input);host.append(row);fields.push([key,input]);
 }
 return ()=>Object.fromEntries(fields.map(([k,input])=>{
  if(!Number.isFinite(input.valueAsNumber))throw Error('Enter a number for '+k+'.');
  return [k,input.valueAsNumber];
 }));
}

export function transformParts(parts,[scale,...args]){
 const rotations=args.slice(0,3).map(angle=>[Math.cos(angle*Math.PI/180),Math.sin(angle*Math.PI/180)]);
 return parts.map(part=>{
  const vertices=Float64Array.from(part.vertices,x=>x*scale);
  for(let i=0;i<vertices.length;i+=3){
   for(let k=0;k<3;k++){
    const j=i+(k+1)%3,l=i+(k+2)%3,[c,s]=rotations[k],a=vertices[j],b=vertices[l];
    vertices[j]=a*c-b*s;vertices[l]=a*s+b*c;
   }
   for(let k=0;k<3;k++)vertices[i+k]+=args[3+k];
  }
  return {...part,vertices};
 });
}
export function readSTL(buffer){
 const d=new DataView(buffer),count=d.byteLength>=84?d.getUint32(80,true):0;
 let vertices;
 if(count&&84+50*count===d.byteLength){
  vertices=Float64Array.from({length:9*count},(_,i)=>d.getFloat32(96+Math.floor(i/9)*50+(i%9)*4,true));
 }else{
  const a=[];
  for(const m of new TextDecoder().decode(buffer).matchAll(/\bvertex\s+(\S+)\s+(\S+)\s+(\S+)/gi))a.push(+m[1],+m[2],+m[3]);
  vertices=new Float64Array(a);
 }
 if(!vertices.length||vertices.length%9||!vertices.every(Number.isFinite))throw Error('Invalid STL triangles');
 return {name:'STL · mm',vertices,indices:Uint32Array.from({length:vertices.length/3},(_,i)=>i)};
}

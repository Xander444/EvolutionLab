import {clamp} from './core.js';
import {sidePoses} from './poses.js';
export const defaultObject={kind:'irregular',name:'Object',designName:'Design object',endAName:'End A',endBName:'End B',contact:'slice',scale:100,length:140,width:70,polygon:null};
export function convexHull(points){const p=points.map(a=>[+a[0],+a[1]]).sort((a,b)=>a[0]-b[0]||a[1]-b[1]);const cross=(o,a,b)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]);const half=a=>{const h=[];for(const q of a){while(h.length>1&&cross(h.at(-2),h.at(-1),q)<=0)h.pop();h.push(q)}return h};return half(p).slice(0,-1).concat(half([...p].reverse()).slice(0,-1))}
export function parseOutline(value){const p=Array.isArray(value)?value:value?.points;if(!Array.isArray(p)||p.length<3||p.length>256||p.some(a=>!Array.isArray(a)||a.length!==2||a.some(v=>!Number.isFinite(v)||Math.abs(v)>1000)))throw Error('Provide 3–256 finite [x,y] points in millimetres (coordinates within ±1000).');const h=convexHull(p);if(h.length<3)throw Error('The outline must enclose an area.');const xs=h.map(p=>p[0]),ys=h.map(p=>p[1]),length=Math.max(...xs)-Math.min(...xs),width=Math.max(...ys)-Math.min(...ys);if(length<5||width<5||length>400||width>300)throw Error('Outline bounds must be 5–400 mm long and 5–300 mm wide.');return h.map(([x,y])=>[x-Math.min(...xs),y-(Math.max(...ys)+Math.min(...ys))/2])}
export function createObject(base,options={}){const spec={...defaultObject,...options};if(!['irregular','box','ellipse','capsule','custom','step'].includes(spec.kind))throw Error('Unknown object shape.');if(!['slice','full'].includes(spec.contact))throw Error('Unknown contact geometry.');if(!Number.isFinite(spec.scale)||spec.scale<25||spec.scale>250)throw Error('Object scale must be 25–250%.');let data;
 if(spec.kind==='irregular'){data=structuredClone(base);const k=spec.scale/100;for(const shape of data.shapes){for(const type of ['full','contact'])shape[type]=shape[type].map(([x,y])=>[x*k,y*k]);if(spec.contact==='full')shape.contact=shape.full.map(p=>[...p])}data.sideCOM=[28*k,48*k];data.uprightCOM=0;data.patchRange=[18*k,34*k];data.railBottom=base.railBottom*k;data.railTop=base.railTop*k;data.contactDescription=spec.contact==='slice'?`Guide contact band: ${data.railBottom.toFixed(1)}–${data.railTop.toFixed(1)} mm`:'Full projected outline: planar envelope assumption';}
 else{let p;const L=spec.length,W=spec.width;if(!Number.isFinite(L+W)||L<5||L>400||W<5||W>300)throw Error('Object size must be 5–400 mm long and 5–300 mm wide.');if(['custom','step'].includes(spec.kind))p=parseOutline(spec.polygon);else if(spec.kind==='box')p=[[0,-W/2],[L,-W/2],[L,W/2],[0,W/2]];else if(spec.kind==='ellipse')p=Array.from({length:32},(_,i)=>[L/2+L/2*Math.cos(i*Math.PI/16),W/2*Math.sin(i*Math.PI/16)]);else{const radius=Math.min(L,W)/2,half=Math.max(0,(L-W)/2),halfY=Math.max(0,(W-L)/2);p=Array.from({length:32},(_,i)=>{const t=i*Math.PI/16;return[L/2+(Math.cos(t)>=0?half:-half)+radius*Math.cos(t),(Math.sin(t)>=0?halfY:-halfY)+radius*Math.sin(t)]})}
 const xmax=Math.max(...p.map(a=>a[0])),xmin=Math.min(...p.map(a=>a[0])),width=Math.max(...p.map(a=>a[1]))-Math.min(...p.map(a=>a[1]));const com=(xmin+xmax)/2;
 data={...structuredClone(base),shapes:Array.from({length:13},(_,i)=>({name:i===12?'upright':'fixed pose '+i,contact:p.map(a=>[...a]),full:p.map(a=>[...a])})),sideCOM:[com,com],uprightCOM:com,patchRange:[width*.2,width*.35],railBottom:0,railTop:25,contactDescription:'Extruded planar outline; upright uses the same footprint'};}
 if(spec.kind==='step'){
  if(!Array.isArray(spec.hulls)||!spec.hulls.length||spec.hulls.length>48||!spec.hulls.every(stepSolid)||
    !Number.isFinite(spec.height)||spec.height<=0||spec.height>500||spec.scale!==100)throw Error('Invalid STEP collider data.');
  data.stepHulls=spec.hulls;
  data.contactDescription='STEP · convex plan projection';
  data.railTop=77;
 }
 data.objectSpec=spec;data.name=String(spec.name||'Object').slice(0,60);data.designName=String(spec.designName||'Design object').slice(0,60);data.geometryKey=JSON.stringify({source:base.sha256,restingSidePoses:spec.kind==='irregular'?sidePoses(base):[],confirmedRestingPoses:spec.kind==='irregular'?sidePoses(base,2):[],kind:spec.kind,scale:spec.scale,contact:spec.contact,length:spec.length,width:spec.width,polygon:spec.polygon,...(spec.kind==='step'?{height:spec.height,hulls:spec.hulls}:{})});return data;}
export function polygonInertia(poly,com=0){let area=0,moment=0;for(let i=0;i<poly.length;i++){const a=[poly[i][0]-com,poly[i][1]],b=[poly[(i+1)%poly.length][0]-com,poly[(i+1)%poly.length][1]],c=a[0]*b[1]-b[0]*a[1];area+=c;moment+=c*(a[0]**2+a[0]*b[0]+b[0]**2+a[1]**2+a[1]*b[1]+b[1]**2)}return Math.max(1,Math.abs(moment/(6*area)))}
const fitCache=new WeakMap();
export function fitDiagnostics(data,exit,target=5,poseMode=0){
 const key=exit+':'+target+':'+poseMode;let cache=fitCache.get(data);if(!cache){cache=new Map();fitCache.set(data,cache)}if(cache.has(key))return cache.get(key);
 let alignedWidth=0,sidewaysFit=0;for(const {index} of sidePoses(data,poseMode)){const s=data.shapes[index];const p=s.contact;alignedWidth=Math.max(alignedWidth,Math.max(...p.map(a=>a[1]))-Math.min(...p.map(a=>a[1])));for(let deg=-90;deg<=90;deg+=.5){if(Math.abs(deg)<=target)continue;const t=deg*Math.PI/180,ys=p.map(([x,y])=>x*Math.sin(t)+y*Math.cos(t));if(Math.max(...ys)-Math.min(...ys)<=exit)sidewaysFit++}}
 const result={poseCount:sidePoses(data,poseMode).length,alignedWidth,ambiguous:sidewaysFit>0,sidewaysFit};if(cache.size>100)cache.clear();cache.set(key,result);return result;
}

export function stepSolid(hull){
 if(!Array.isArray(hull)||hull.length<4||hull.length>192||
 hull.some(p=>!Array.isArray(p)||p.length!==3||!p.every(v=>Number.isFinite(v)&&Math.abs(v)<=5)))return false;
 const diff=p=>p.map((x,i)=>x-hull[0][i]);
 const u=hull.map(diff).find(p=>Math.hypot(...p)>1e-6);
 if(!u)return false;
 for(const p of hull){
  const v=diff(p),n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
  if(Math.hypot(...n)>1e-9)return hull.some(q=>Math.abs(diff(q).reduce((s,x,i)=>s+n[i]*x,0))>1e-10);
 }
 return false;
}

import {fluidSurface,fluidShape} from './fluid.js';

const fluidPoints=Array.from({length:101},(_,i)=>({x:i/50-1,shape:fluidShape(i/50-1)}));

export function fluidDiagram(c,g,guard){
 const scale=Math.min(225/c.height,300/c.diameter);
 const r=c.diameter*scale/2,left=180-r,right=180+r,bottom=288,top=bottom-c.height*scale;
 const slot=right-11*scale,vent=180-.6*r;
 const channel=9*(g.width+2*g.over),opening=9*g.width,gap=9*g.gap;
 return `<svg viewBox="0 0 360 340" aria-label="Liquid cross section in the cup frame" role="img">
 <defs><linearGradient id="liquidBlue" x2="0" y2="1"><stop stop-color="#54d7e5"/><stop offset="1" stop-color="#187ba8"/></linearGradient></defs>
 <text x="18" y="22" class="fl-cap">CUP SECTION</text>
 <text x="342" y="22" text-anchor="end" id="flForce"></text>
 <path d="M${left} ${top}V288H${right}V${top}" fill="#fff" stroke="#304d62" stroke-width="6" stroke-linejoin="round"/>
 <path id="flLiquid" fill="url(#liquidBlue)"/>
 <path id="flSurface" stroke="#117ba2" fill="none" stroke-width="2"/>
 <path d="M${left} ${top+c.freeboard*scale}H${right}" stroke="#3a6379" stroke-dasharray="4 4"/>
 <path d="M${left-5} ${top-2}H${vent-g.vent*scale/2}M${vent+g.vent*scale/2} ${top-2}H${slot-g.depth*scale/2}M${slot+g.depth*scale/2} ${top-2}H${right+5}" stroke="#17354a" stroke-width="5"/>
 ${guard?`<rect x="${slot-5.7*scale}" y="${top}" width="${11.4*scale}" height="${(g.gap+1.2)*scale}" fill="#26455a"/>`:''}
 <path id="flSlotJet" d="M${slot} ${top-3}v-18" stroke="#0994bd" stroke-linecap="round"/>
 <path id="flVentJet" d="M${vent} ${top-3}v-18" stroke="#d56628" stroke-linecap="round"/>
 <text x="${slot}" y="${top-27}" text-anchor="middle">Slot</text>
 <text x="${vent}" y="${top-27}" text-anchor="middle">Vent</text>
 <text x="180" y="319" text-anchor="middle" id="flRemaining"></text></svg>
 <svg viewBox="0 0 360 340" role="img" aria-label="Plan view and enlarged section along the drinking opening">
 <text x="18" y="22" class="fl-cap">LID GEOMETRY</text>
 <circle cx="103" cy="113" r="70" stroke="#3a596b" stroke-width="3" fill="white"/>
 <circle cx="103" cy="71" r="${g.vent*70/c.diameter}" fill="#19374a"/>
 <path d="M112 71H192" stroke="#95aab6"/><text x="201" y="75">Ø${g.vent} vent</text>
 ${guard?`<rect x="${103-channel/9*70/c.diameter}" y="${183-16.7*140/c.diameter}" width="${channel/9*140/c.diameter}" height="${11.4*140/c.diameter}" fill="#d2f1e5" stroke="#00765d" stroke-dasharray="3 2"/>`:''}
 <rect x="${103-g.width*70/c.diameter}" y="${183-(11+g.depth/2)*140/c.diameter}" width="${g.width*140/c.diameter}" height="${g.depth*140/c.diameter}" rx="${g.depth*70/c.diameter}" fill="#17354a"/>
 <path d="M137 ${183-11*140/c.diameter}H192" stroke="#95aab6"/>
 <text x="201" y="${187-11*140/c.diameter}">${g.width} × ${g.depth} slot</text>
 <text x="18" y="212" class="fl-cap">SLOT SECTION · MM</text>
 <path d="M12 239H${180-opening/2}M${180+opening/2} 239H348" stroke="#23455b" stroke-width="14"/>
 ${guard?`<path d="M${180-channel/2} ${251+gap}h${channel}" stroke="#00765d" stroke-width="10"/>
 <text x="180" y="320" text-anchor="middle">${g.width+2*g.over} guard · ${g.gap} clear gap</text>
 <path d="M10 ${246+gap/2}H160Q180 ${246+gap/2} 180 245M350 ${246+gap/2}H200Q180 ${246+gap/2} 180 245" stroke="#168eb5" stroke-width="3" fill="none"/>`:
 '<text x="180" y="320" text-anchor="middle">Direct opening · no guard</text>'}
 <path d="M180 ${guard?246:288}V222m-6 7 6-7 6 7" stroke="#168eb5" stroke-width="3" fill="none"/>
 </svg>`;
}

export function fluidDraw(el,c,frame){
 const scale=Math.min(225/c.height,300/c.diameter),r=c.diameter*scale/2;
 const path=fluidPoints.map(({x,shape},i)=>{
  const h=Math.min(c.height,Math.max(0,fluidSurface(frame,x,shape)));
  return (i?'L':'M')+(180+r*x).toFixed(2)+' '+(288-h*scale).toFixed(2);
 }).join('');
 el('flSurface').setAttribute('d',path);
 el('flLiquid').setAttribute('d',path+'L'+(180+r)+' 288H'+(180-r)+'Z');
 el('flRemaining').textContent=frame.left.toFixed(1)+' mL remaining';
 el('flForce').textContent=frame.angle>0?frame.angle.toFixed(1)+'° tilt':frame.acc.toFixed(2)+' m/s²';
 el('flSlotJet').setAttribute('stroke-width',Math.min(8,2*Math.sqrt(frame.flow)));
 el('flVentJet').setAttribute('stroke-width',Math.min(6,3*Math.sqrt(frame.ventFlow)));
}

export function fluidPlot(result){
 const {frames,peak}=result,scale=90/Math.max(peak,.01);
 const line=key=>frames.map((frame,i)=>(i?'L':'M')+(800*i/(frames.length-1)).toFixed(2)+' '+(98-scale*frame[key]).toFixed(2)).join('');
 return `<svg viewBox="0 0 800 104" preserveAspectRatio="none" aria-hidden="true">
 <path d="M0 8H800M0 53H800M0 98H800" stroke="#dae5ea" stroke-dasharray="5 4"/>
 <path d="${line('flow')}V98H0Z" fill="#dff4fa"/>
 <path d="${line('flow')}" fill="none" stroke="#087ca6" stroke-width="2"/>
 <path d="${line('ventFlow')}" fill="none" stroke="#cc5f20" stroke-width="2"/>
 <path id="flCursor" d="M0 0V104" stroke="#253f54" stroke-width="2"/></svg>`;
}

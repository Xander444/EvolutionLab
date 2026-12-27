import {lidGeometry} from './lid-shape.js';

// Manifold is initialized in a disposable worker. Assembly units are mm.
export function solidKit({Manifold:M,Mesh,CrossSection}){
 const cylinder=(r,h,z=0,n=96)=>M.cylinder(h,r,r,n).translate([0,0,z]);
 const box=(x,y,z,a,b,c)=>M.cube([a,b,c],true).translate([x,y,z]);
 function heightShell(radius,thickness,height,n,m){
  const v=[],f=[],stride=n*m+1;
  for(let side=0;side<2;side++){
   const offset=side*stride;
   const triangle=(a,b,c)=>side?f.push(a+offset,b+offset,c+offset):f.push(a,c,b);
   v.push(0,0,height(0,0)+side*thickness);
   for(let j=1;j<=m;j++)for(let i=0;i<n;i++){
    const a=i*2*Math.PI/n,x=radius*j/m*Math.cos(a),y=radius*j/m*Math.sin(a);
    v.push(x,y,height(x,y)+side*thickness);
    const p=(j-1)*n+1+i,q=(j-1)*n+1+(i+1)%n;
    if(j===1)triangle(0,p,q);
    else{triangle(p-n,p,q);triangle(p-n,q,q-n)}
    if(!side&&j===m)f.push(p,q,q+stride,p,q+stride,p+stride);
   }
  }
  return M.ofMesh(new Mesh({numProp:3,vertProperties:new Float32Array(v),triVerts:new Uint32Array(f)}));
 }
 return {box,cylinder,heightShell,sphere:(r,n)=>M.sphere(r,n),cone:(a,b,h)=>M.cylinder(h,a,b,96),
  extrude:(polygon,h)=>new CrossSection([polygon]).extrude(h),revolve:polygon=>new CrossSection([polygon]).revolve(128),
  ring:(r,w,h,z,n)=>cylinder(r+w,h,z,n).subtract(cylinder(r,h+2,z-1,n)),
  union:xs=>M.union(xs),difference:(a,b)=>a.subtract(b),intersection:(a,b)=>a.intersect(b),hull:xs=>M.hull(xs)};
}
export function lidSolid(kernel,s,fine=true){
 const g=s.lid,{t,r,h,ports,lipR,bottom,errors}=lidGeometry(s);
 if(errors.length)throw Error(errors.join(', '));
 const kit=solidKit(kernel),{box,cylinder,ring}=kit;
 const n=fine?384:144,m=Math.ceil((r+4)/(fine?.55:1.2));
 let solid=kit.heightShell(r+4,t,bottom,n,m);
 const pieces=[solid];
 if(g.lipHeight)pieces.push(ring(lipR,g.lipWidth,g.lipHeight+.15,t-.15,n));
 if(g.skirt)pieces.push(ring(r+4-t,t,5+.1,-5,n));
 if(h){
  const rect=(x,y,z,w,l,d)=>box(x,y,z,w,l,d).refineToLength(fine?.5:1).warp(v=>{v[2]+=bottom(v[0],v[1])});
  pieces.push(rect(h.x,0,-g.gap-t/2,h.width,h.length,t));
  for(const sign of [-1,1]){
   pieces.push(rect(h.x+sign*(h.width-t)/2,0,-g.gap/2,t,h.length,g.gap+.5));
   for(let j=1;j<=g.baffles;j++){
    const z=j%2?-.275*g.gap:-.725*g.gap;
    pieces.push(rect(h.x,sign*(h.length/2-j*g.over/(g.baffles+1)),z,g.guardInletWidth+.3,t,.55*g.gap+.15));
   }
  }
 }
 // Through tools cut the plate only. They must never cut through a splash guard.
 for(const p of ports){
  const rad=p.d/2;
  let tool=cylinder(rad,70,-35,64);
  if(p.kind==='slot'){
   if(g.shape==='rounded')tool=kit.hull([-1,1].map(sign=>tool.translate([0,sign*(p.w-p.d)/2,0])));
   if(g.shape==='ellipse')tool=tool.scale([1,p.w/p.d,1]);
   if(g.shape==='rectangle')tool=box(0,0,0,p.d,p.w,70);
   if(p.angle)tool=tool.warp(v=>{v[0]+=(v[2]-p.z)*p.angle});
  }
  pieces[0]=pieces[0].subtract(tool.translate([p.x,p.y,0]));
 }
 solid=kit.union(pieces);
 // Discard sub-mm³ enclosed voids at intersections between sampled surfaces.
 const shells=solid.decompose().filter(p=>p.volume()>0||p.volume()<=-0.5);
 if(shells.length===1)solid=shells[0];
 if(solid.status().value!==0||solid.decompose().length!==1||solid.volume()<=0)throw Error('Invalid or disconnected lid '+[solid.status(),solid.decompose().map(p=>p.volume()),solid.volume()]);
 const mesh=solid.getMesh();
 return {vertices:mesh.vertProperties,indices:mesh.triVerts,volume:solid.volume()/1000};
}
export function lidExport({vertices:v,indices:f},format){
 const point=i=>[v[3*i],v[3*i+1],v[3*i+2]];
 const lines=[];
 if(format==='stl'){
  const data=new DataView(new ArrayBuffer(84+50*f.length/3));
  data.setUint32(80,f.length/3,true);
  for(let j=0;j<f.length;j+=3){
   const a=point(f[j]),b=point(f[j+1]),c=point(f[j+2]),u=b.map((x,i)=>x-a[i]),w=c.map((x,i)=>x-a[i]);
   const normal=[u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0]],length=Math.hypot(...normal)||1;
   [...normal.map(x=>x/length),...a,...b,...c].forEach((x,i)=>data.setFloat32(84+j/3*50+i*4,x,true));
  }
  return data.buffer;
 }
 if(format==='obj'){
  for(let i=0;i<v.length;i+=3)lines.push('v '+point(i/3).join(' '));
  for(let i=0;i<f.length;i+=3)lines.push('f '+[f[i]+1,f[i+1]+1,f[i+2]+1].join(' '));
  return lines.join('\n');
 }
 for(let i=0;i<v.length;i+=3)lines.push('['+point(i/3)+']');
 const faces=[];
 for(let i=0;i<f.length;i+=3)faces.push('['+[f[i],f[i+2],f[i+1]]+']');
 return 'polyhedron(points=['+lines+'],faces=['+faces+'],convexity=12);';
}

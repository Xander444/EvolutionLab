import {designPoints} from './transport.js';

// These solids use the exact piecewise-linear inner faces tested by the solver.
export function cadSolids(genes, original=null, {bottom=0,top=77,stock=6}={}) {
 if (![bottom,top,stock].every(Number.isFinite)||bottom<0||top<=bottom||stock<=0||stock>100) throw Error('Use a positive wall height and stock between 0 and 100 mm.');
 const paths=designPoints(genes,original);
 return ['left','right'].map(side=>{
  const sign=side==='left'?-1:1,inner=paths[side].map(([x,y])=>[x,sign*y]);
  if(inner.length<2||inner.some(p=>!p.every(Number.isFinite)))throw Error('Invalid wall contour.');
  const normals=inner.slice(1).map((b,i)=>{const a=inner[i],dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);if(len<1e-7)throw Error('Duplicate contour points.');return[-dy/len*sign,dx/len*sign]});
  const outer=inner.map(([x,y],i)=>{const a=normals[Math.max(0,i-1)],b=normals[Math.min(i,normals.length-1)],nx=a[0]+b[0],ny=a[1]+b[1],den=nx*b[0]+ny*b[1];if(den<.05)throw Error('Wall bend is too sharp for this stock.');return[x+stock*nx/den,y+stock*ny/den]});
  let outline=[...inner,...outer.slice().reverse()];
  const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
  for(let i=0;i<outline.length;i++)for(let j=i+2;j<outline.length;j++){
   if(i===0&&j===outline.length-1)continue;
   const a=outline[i],b=outline[(i+1)%outline.length],c=outline[j],d=outline[(j+1)%outline.length];
   if(cross(a,b,c)*cross(a,b,d)<-1e-10&&cross(c,d,a)*cross(c,d,b)<-1e-10)throw Error('Wall stock intersects itself. Reduce the stock or soften the bend.');
  }
  const signedArea=outline.reduce((sum,a,i)=>{const b=outline[(i+1)%outline.length];return sum+a[0]*b[1]-a[1]*b[0]},0)/2;
  if(Math.abs(signedArea)<1e-6)throw Error('Wall has no area.');
  if(signedArea<0)outline.reverse();
  const n=outline.length,vertices=[...outline.map(p=>[...p,bottom]),...outline.map(p=>[...p,top])];
  const faces=[Array.from({length:n},(_,i)=>n-1-i),Array.from({length:n},(_,i)=>n+i)];
  for(let i=0;i<n;i++){const j=(i+1)%n;faces.push([i,j,n+j,n+i])}
  return {name:side+' wall',vertices,faces,volume:Math.abs(signedArea)*(top-bottom)};
 });
}

export function step(genes,original=null,options={}) {
 return facetedSTEP(cadSolids(genes,original,options));
}
export function facetedSTEP(solids) {
 const lines=[],entity=s=>{lines.push(`#${lines.length+1} = ${s};`);return '#'+lines.length};
 const str=s=>"'"+String(s).replace(/[^\x20-\x7e]/g,'_').replace(/'/g,"''")+"'",real=x=>{if(!Number.isFinite(x))throw Error('Non-finite CAD coordinate');const s=(Math.abs(x)<5e-10?0:x).toFixed(8).replace(/0+$/,'');return s.endsWith('.')?s:s.includes('.')?s:s+'.'};
 const point=p=>entity(`CARTESIAN_POINT('',(${p.map(real).join(',')}))`),dir=p=>entity(`DIRECTION('',(${p.map(real).join(',')}))`);
 const app=entity("APPLICATION_CONTEXT('core data for automotive mechanical design processes')");
 entity(`APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,${app})`);
 const pc=entity(`PRODUCT_CONTEXT('',${app},'mechanical')`),dc=entity(`PRODUCT_DEFINITION_CONTEXT('part definition',${app},'design')`);
 const mm=entity('(LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.))'),rad=entity('(NAMED_UNIT(*) PLANE_ANGLE_UNIT() SI_UNIT($,.RADIAN.))'),sr=entity('(NAMED_UNIT(*) SI_UNIT($,.STERADIAN.) SOLID_ANGLE_UNIT())');
 const tol=entity(`UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-6),${mm},'distance_accuracy_value','')`);
 const context=entity(`(GEOMETRIC_REPRESENTATION_CONTEXT(3) GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((${tol})) GLOBAL_UNIT_ASSIGNED_CONTEXT((${mm},${rad},${sr})) REPRESENTATION_CONTEXT('','3D'))`);
 const zero=point([0,0,0]),z=dir([0,0,1]),x=dir([1,0,0]),placement=entity(`AXIS2_PLACEMENT_3D('',${zero},${z},${x})`);
 for(const solid of solids){
  const vertices=solid.vertices.map(point),faces=solid.faces.map(indices=>{
   const a=solid.vertices[indices[0]],b=solid.vertices[indices[1]];
   let normal;
   const u=b.map((v,i)=>v-a[i]);
   for(let i=2;i<indices.length;i++){const v=solid.vertices[indices[i]].map((v,j)=>v-a[j]),n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],length=Math.hypot(...n);if(length>1e-8){normal=n.map(v=>v/length);break}}
   if(!normal)throw Error('Degenerate CAD face.');
   const normalID=dir(normal),uID=dir(u.map(v=>v/Math.hypot(...u))),axis=entity(`AXIS2_PLACEMENT_3D('',${vertices[indices[0]]},${normalID},${uID})`),plane=entity(`PLANE('',${axis})`),loop=entity(`POLY_LOOP('',(${indices.map(i=>vertices[i]).join(',')}))`),bound=entity(`FACE_OUTER_BOUND('',${loop},.T.)`);
   return entity(`FACE_SURFACE('',(${bound}),${plane},.T.)`);
  });
  const shell=entity(`CLOSED_SHELL('',(${faces.join(',')}))`),brep=entity(`FACETED_BREP(${str(solid.name)},${shell})`),representation=entity(`FACETED_BREP_SHAPE_REPRESENTATION(${str(solid.name)},(${placement},${brep}),${context})`);
  const product=entity(`PRODUCT(${str(solid.name)},${str(solid.name)},'',(${pc}))`),formation=entity(`PRODUCT_DEFINITION_FORMATION('','',${product})`),definition=entity(`PRODUCT_DEFINITION('design','',${formation},${dc})`),shape=entity(`PRODUCT_DEFINITION_SHAPE('','',${definition})`);
  entity(`SHAPE_DEFINITION_REPRESENTATION(${shape},${representation})`);
 }
 return `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('Evolution Lab: faceted solids; millimetres'),'2;1');\nFILE_NAME('design.step',${str(new Date().toISOString())},(''),(''),'Evolution Lab','Evolution Lab','');\nFILE_SCHEMA(('AUTOMOTIVE_DESIGN'));\nENDSEC;\nDATA;\n${lines.join('\n')}\nENDSEC;\nEND-ISO-10303-21;\n`;
}

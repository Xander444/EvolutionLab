// Separate, short-lived worker so neither the CAD kernel nor the source file
// remains resident after import. The standalone page supplies the same bytes.
if(typeof occtimportjs==='undefined')importScripts('vendor/occt-import-js.js');
async function stepKernel(){
 const bytes=globalThis.stepBinary
  ? Uint8Array.from(atob(globalThis.stepBinary),x=>x.charCodeAt(0))
  : new Uint8Array(await (await fetch('vendor/occt.wasm.gz')).arrayBuffer());
 const wasmBinary=bytes[0]===31
  ? await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
  : bytes;
 return occtimportjs({wasmBinary});
}
globalThis.onmessage=async({data})=>{
 try{
  const occt=await stepKernel();
  const result=occt.ReadStepFile(new Uint8Array(data),{linearUnit:'millimeter',linearDeflectionType:'absolute_value',linearDeflection:.05,angularDeflection:.2});
  if(!result.success||!result.meshes?.length)throw Error('No solid or surface found. Export the solid bodies as STEP AP203, AP214 or AP242.');
  let triangles=0;
  const parts=result.meshes.map((m,i)=>{
   const vertices=new Float64Array(m.attributes.position.array),indices=new Uint32Array(m.index.array);
   triangles+=indices.length/3;
   if(triangles>1000000||result.meshes.length>500)throw Error('Large assembly. Export a smaller selection of components.');
   if(vertices.length%3||indices.length%3||!vertices.every(Number.isFinite)||indices.some(k=>k>=vertices.length/3))
    throw Error('Invalid STEP mesh.');
   return {name:m.name||'Body '+(i+1),vertices,indices};
  }).filter(m=>m.indices.length);
  if(!parts.length)throw Error('No faces found.');
  postMessage({parts},parts.flatMap(m=>[m.vertices.buffer,m.indices.buffer]));
 }catch(err){postMessage({error:err.message||'Unable to read STEP geometry.'})}
};

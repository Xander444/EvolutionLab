"""Independent STEP round-trip checks. Optional dependency: CadQuery / Open CASCADE."""
from pathlib import Path
import json, subprocess, tempfile
import cadquery as cq
ROOT=Path(__file__).resolve().parents[1]
code="""import fs from 'node:fs';import {step,cadSolids} from './dist/lib/cad.js';import {repairDesign,defaultTransport} from './dist/lib/transport.js';const d=JSON.parse(fs.readFileSync('dist/data/object.json')),rows=[];for(const stock of [3,6,12])for(const curve of [0,1,2])for(const bent of [false,true]){const g=repairDesign({...d.baseline,curve,...(bent?{left1:20,left3:-15,right2:14,right4:-12}:{})},defaultTransport),options={bottom:d.railBottom,top:d.railTop,stock};rows.push({name:`curve-${curve}-stock-${stock}-bent-${bent}`,text:step(g,null,options),solids:cadSolids(g,null,options)});}rows.push({name:'exact-reference-96mm',text:step(d.baseline,d.originalContour),solids:cadSolids(d.baseline,d.originalContour)});console.log(JSON.stringify(rows));"""
rows=json.loads(subprocess.check_output(['node','--input-type=module','-e',code],cwd=ROOT,text=True));report=[]
with tempfile.TemporaryDirectory(prefix='cad-check-') as temp:
 for row in rows:
  p=Path(temp)/'design.step';p.write_text(row['text']);solids=cq.importers.importStep(str(p)).solids().vals()
  assert len(solids)==2,(row['name'],'expected two solids')
  tests=[]
  for shape,expected in zip(solids,row['solids']):
   assert shape.isValid(),(row['name'],'invalid BREP')
   error=abs(shape.Volume()-expected['volume']);assert error<.02,(row['name'],error)
   box=shape.BoundingBox();pts=expected['vertices'];errors=[]
   for i,axis in enumerate(['x','y','z']):
    errors += [abs(getattr(box,axis+'min')-min(v[i] for v in pts)),abs(getattr(box,axis+'max')-max(v[i] for v in pts))]
   assert max(errors)<.0001,(row['name'],errors)
   tests.append({'solid':expected['name'],'valid':True,'volumeMM3':shape.Volume(),'volumeErrorMM3':error,'maxBoundErrorMM':max(errors)})
  report.append({'case':row['name'],'solids':tests})
output={'cases':len(rows),'solids':sum(len(x['solids']) for x in report),'allValid':True,'reader':'CadQuery '+cq.__version__+' / Open CASCADE STEP reader','checks':'Two solids, BREP validity, volume within 0.02 mm³, each bounding extent within 0.0001 mm. 3 curve families × 3 thicknesses × straight/independent bends, plus the exact translated reference.','results':report}
(ROOT/'dist/data/cad-validation.json').write_text(json.dumps(output,indent=2));print(json.dumps({k:v for k,v in output.items() if k!='results'}))

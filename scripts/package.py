from pathlib import Path
import json,re,zipfile,base64
ROOT=Path(__file__).resolve().parents[1]
def bundle(paths):
 chunks=[]
 for name in paths:
  s=(ROOT/'dist'/name).read_text();s=re.sub(r'^import [^;]+;\n','',s,flags=re.M);s=re.sub(r'^export ', '',s,flags=re.M);chunks.append('// '+name+'\n'+s)
 return '\n'.join(chunks)
worker=bundle(['lib/core.js','lib/poses.js','lib/objects.js','lib/profile.js','lib/finish.js','lib/transport.js','lib/cad.js','lib/simulation.js','lib/formula-search.js','lib/expressions.js','lib/pool.js','worker.js'])
evaluator=bundle(['lib/core.js','lib/poses.js','lib/objects.js','lib/profile.js','lib/finish.js','lib/transport.js','lib/cad.js','lib/simulation.js','lib/formula-search.js','lib/expressions.js','evaluator.js'])
fluid=bundle(['lib/core.js','lib/fluid.js','lib/fluid-search.js','fluid-worker.js'])
lidlibs=['lib/lid-'+x+'.js' for x in ['schema','shape','motion','film','flow','section','solid','search']]
lidworker=bundle(['lib/core.js','lib/fluid.js','lib/cad.js','lib/formula-search.js','lib/expressions.js']+lidlibs+['lid-worker.js'])
manifold=(ROOT/'dist/vendor/manifold.js').read_text().replace('export default Module;', 'globalThis.embeddedManifold=Module;')
wasm=base64.b64encode((ROOT/'dist/vendor/manifold.wasm').read_bytes()).decode()
lidworker=manifold+'\nglobalThis.manifoldBytes="'+wasm+'";\n'+lidworker
app=bundle(['lib/fluid.js']+lidlibs+['lib/fluid-queue.js','lib/fluid-board.js','lib/lid-view.js','lib/lid-ui.js','lib/fluid-view.js','lib/fluid-ui.js','lib/step-parts.js','lib/step-dialog.js','lib/formula-design.js','lib/analysis.js','lib/duck-hulls.js','lib/core.js','lib/poses.js','lib/objects.js','lib/profile.js','lib/finish.js','lib/transport.js','lib/formula-search.js','lib/expressions.js','lib/export.js','lib/cad.js','lib/editor.js','lib/presets.js','app.js'])
vendor=(ROOT/'dist/vendor/rapier.mjs').read_text()
exports=re.search(r'export\{([^}]+)\}',vendor).group(1)
default=re.search(r'(\w+) as default',exports).group(1)
physics=re.sub(r'export\{[^}]+\}', 'const RAPIER='+default+';',vendor)+'\n'+bundle(['lib/duck-hulls.js','lib/core.js','lib/poses.js','lib/objects.js','lib/profile.js','lib/finish.js','lib/transport.js','lib/cad.js'])+'\n'+re.sub(r'^import [^;]+;\n','',(ROOT/'dist/lib/physics3d.js').read_text(),flags=re.M)
html=(ROOT/'dist/index.html').read_text().replace('<link rel="stylesheet" href="styles.css">','<style>'+(ROOT/'dist/styles.css').read_text()+'</style>')
embedded='window.EVOLUTION_PHYSICS_SOURCE='+json.dumps(physics)+';\nwindow.EVOLUTION_EMBEDDED_DATA='+(ROOT/'dist/data/object.json').read_text()+';\nwindow.EVOLUTION_EXAMPLE_DESIGN='+(ROOT/'dist/data/example-design.json').read_text()+';\nwindow.EVOLUTION_WORKER_SOURCE='+json.dumps(worker)+';\nwindow.EVOLUTION_EVALUATOR_SOURCE='+json.dumps(evaluator)+';\n'
stepBinary=base64.b64encode((ROOT/'dist/vendor/occt.wasm.gz').read_bytes()).decode()
stepSource=(ROOT/'dist/vendor/occt-import-js.js').read_text()+'\nglobalThis.stepBinary="'+stepBinary+'";\n'+(ROOT/'dist/step-worker.js').read_text()
embedded+='window.EVOLUTION_STEP_SOURCE='+json.dumps(stepSource)+';\n'
embedded+='window.EVOLUTION_LID_SOURCE='+json.dumps(lidworker)+';\n'
embedded+='window.EVOLUTION_FLUID_SOURCE='+json.dumps(fluid)+';\n'
embedded+='window.EVOLUTION_TUNED_FUNNEL_DESIGN='+(ROOT/'dist/data/tuned-funnel-design.json').read_text()+';\n'
embedded+='window.EVOLUTION_REFINED_FUNNEL_DESIGN='+(ROOT/'dist/data/refined-funnel-design.json').read_text()+';\n'
html=html.replace('<script type="module" src="app.js"></script>','<script type="module">\n'+(embedded+app).replace('</script','<\\/script')+'\n</script>')
html=html.replace('href="downloads/Evolution_Lab.zip" download','href="README.md"').replace('>Download program<','>Setup guide<').replace('Download source, offline app and test runner','Read the included setup guide').replace('Download source, offline app and tests','Read the included setup guide')
(ROOT/'Evolution_Lab.html').write_text(html)
(ROOT/'dist/offline.html').write_text(html)
(ROOT/'dist/README.md').write_text((ROOT/'README.md').read_text())
(ROOT/'dist/docs').mkdir(exist_ok=True)
for guide in (ROOT/'docs').glob('*.md'):
 text=guide.read_text()
 for folder in ('examples','benchmarks'):
  text=text.replace('](../'+folder+'/','](https://github.com/Xander444/EvolutionLab/blob/dev/fluid-lab-2/'+folder+'/')
 (ROOT/'dist/docs'/guide.name).write_text(text)
(ROOT/'dist/examples').mkdir(exist_ok=True)
for example in (ROOT/'examples').glob('*-lid.json'):
 (ROOT/'dist/examples'/example.name).write_bytes(example.read_bytes())
(ROOT/'.bundle-worker.js').write_text(worker);(ROOT/'.bundle-evaluator.js').write_text(evaluator);(ROOT/'.bundle-app.mjs').write_text(embedded+app)
out=ROOT/'dist/downloads/Lid-Prototypes.zip'
out.parent.mkdir(exist_ok=True)
fixtures=ROOT/'benchmarks/lids'
if (fixtures/'simple.step').exists():
 with zipfile.ZipFile(out,'w',zipfile.ZIP_DEFLATED) as z:
  for p in sorted(fixtures.glob('*')):
   if p.is_file():z.write(p,str(p.relative_to(ROOT)))
  for p in sorted((ROOT/'examples').glob('*-lid.json')):z.write(p,str(p.relative_to(ROOT)))
  for name in ['lid-study.md','fluid-lab-2.md']:z.write(ROOT/'docs'/name,'docs/'+name)
out=ROOT/'dist/downloads/Evolution_Lab.zip';out.parent.mkdir(exist_ok=True)
with zipfile.ZipFile(out,'w',zipfile.ZIP_DEFLATED) as z:
 for p in sorted(ROOT.rglob('*')):
  if not p.is_file():continue
  rel=p.relative_to(ROOT)
  if any(x.startswith('.') or x in ['__pycache__','node_modules'] for x in rel.parts):continue
  if rel.parts[0]=='results' or rel.name.endswith('.uid') or rel.suffix=='.zip' or rel.as_posix()=='dist/offline.html':continue
  # Raw benchmark histories remain in the repository. Include the source,
  # the offline runtime and the datasets required by the regression tests.
  if rel.parts[:2]==('dist','data') and p.stat().st_size>500000 and rel.name!='object.json':continue
  if rel.parts[:2]==('benchmarks','lids') and rel.suffix in ('.step','.stl'):continue
  if rel.as_posix()=='docs/lid-study.md':
   z.writestr('Evolution_Lab/docs/lid-study.md',p.read_text().replace('](../benchmarks/lids/','](https://github.com/Xander444/EvolutionLab/blob/dev/fluid-lab-2/benchmarks/lids/'))
  else:z.write(p,'Evolution_Lab/'+str(rel))
print(out,out.stat().st_size,'bytes')

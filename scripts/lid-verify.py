"""Independent CAD check using CadQuery and VTK."""
import sys
from pathlib import Path
import cadquery as cq
import vtk
stem=Path('results/lids')/sys.argv[1]
part=cq.importers.importStep(str(stem.with_suffix('.step')))
assert part.val().isValid() and len(part.solids().vals())==1
reader=vtk.vtkSTLReader()
reader.SetFileName(str(stem.with_suffix('.stl')))
reader.Update()
edges=vtk.vtkFeatureEdges()
edges.SetInputConnection(reader.GetOutputPort())
edges.ManifoldEdgesOff()
edges.FeatureEdgesOff()
edges.Update()
assert edges.GetOutput().GetNumberOfCells()==0
mass=vtk.vtkMassProperties()
mass.SetInputConnection(reader.GetOutputPort())
mass.Update()
volume=part.val().Volume()
assert abs(volume-mass.GetVolume())<.01
print(stem, 'one valid solid, zero open or non-manifold edges',volume,mass.GetVolume(), 'mm^3')

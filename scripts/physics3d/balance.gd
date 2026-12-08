extends Node3D
var trials=[]
var elapsed=0.0
var output:FileAccess
var duration=8.0
func _ready():
 var args=OS.get_cmdline_user_args()
 var input=JSON.parse_string(FileAccess.get_file_as_string(args[0]))
 Engine.physics_ticks_per_second=int(input.hz)
 duration=input.get('seconds',8.0)
 var hulls=JSON.parse_string(FileAccess.get_file_as_string('res://hulls.json'))
 output=FileAccess.open(args[1],FileAccess.WRITE)
 for i in range(input.cases.size()):
  var c=input.cases[i]
  var origin=Vector3((i%12)*8.0,0,-int(i/12)*8.0)
  var ground=StaticBody3D.new()
  var fm=PhysicsMaterial.new()
  fm.friction=c.friction
  ground.physics_material_override=fm
  add_child(ground)
  var floor_shape=BoxShape3D.new()
  floor_shape.size=Vector3(7.5,.5,7.5)
  var floor_collision=CollisionShape3D.new()
  floor_collision.shape=floor_shape
  floor_collision.position=origin-Vector3.UP*.25
  ground.add_child(floor_collision)
  var body=RigidBody3D.new()
  body.mass=.1
  body.can_sleep=false
  body.continuous_cd=true
  var bm=PhysicsMaterial.new()
  bm.friction=1.0
  body.physics_material_override=bm
  body.center_of_mass_mode=RigidBody3D.CENTER_OF_MASS_MODE_CUSTOM
  body.center_of_mass=Vector3(0,c.com/100.0,0)
  var vertices=[]
  for row in hulls:
   var points=PackedVector3Array()
   for v in row:
    points.append(Vector3(v[0],v[1],v[2]))
    vertices.append(points[-1])
   var shape=ConvexPolygonShape3D.new()
   shape.points=points
   shape.margin=.001
   var cs=CollisionShape3D.new()
   cs.shape=shape
   body.add_child(cs)
  var cols=c.basis
  var basis=Basis(Vector3(cols[0][0],cols[0][1],cols[0][2]),Vector3(cols[1][0],cols[1][1],cols[1][2]),Vector3(cols[2][0],cols[2][1],cols[2][2]))
  var bottom=INF
  for v in vertices:bottom=minf(bottom,(basis*v).y)
  body.transform=Transform3D(basis,origin+Vector3.UP*(-bottom+c.dropMM/100.0))
  add_child(body)
  trials.append({'c':c,'body':body,'vertices':vertices,'max_depth':0.0,'quiet':0.0,'window_angle':0.0,'window_normal':Vector3.ZERO})
func _physics_process(dt):
 elapsed+=dt
 for t in trials:
  var b=t.body
  var up=b.basis.inverse()*Vector3.UP
  var low=INF
  for v in t.vertices:low=minf(low,b.to_global(v).y)
  # Initial fall contact can be penetrative; stable-pose acceptance uses the final window.
  if elapsed>=duration-.75:
   t.max_depth=maxf(t.max_depth,-low*100.0)
   if t.window_normal==Vector3.ZERO:t.window_normal=up
   t.window_angle=maxf(t.window_angle,rad_to_deg(t.window_normal.angle_to(up)))
   if b.linear_velocity.length()*100.0<1.0 and rad_to_deg(b.angular_velocity.length())<1.0:t.quiet+=dt
 if elapsed<duration:return
 for t in trials:
  var b=t.body
  var up=b.basis.inverse()*Vector3.UP
  var stable=t.quiet>=.65 and t.window_angle<.5 and t.max_depth<=1.0
  output.store_line(JSON.stringify({'id':t.c.id,'sourceUp':[up.x,-up.z,up.y],'stable':stable,'quietSeconds':t.quiet,'windowAngle':t.window_angle,'floorDepthMM':t.max_depth,'speedMM':b.linear_velocity.length()*100.0,'angularSpeed':rad_to_deg(b.angular_velocity.length())}))
 output.close()
 get_tree().quit()

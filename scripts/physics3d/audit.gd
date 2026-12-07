extends Node3D
# Coordinates use 100 mm per unit. Y is vertical, Z follows the guide.
var trials=[]
var output:FileAccess
var elapsed=0.0
var hull_data=[]
var settle_only=false
func material(mu):
	var m=PhysicsMaterial.new()
	m.friction=mu
	m.bounce=0.0
	return m
func collision(parent,shape,pos=Vector3.ZERO):
	var c=CollisionShape3D.new()
	c.shape=shape
	c.position=pos
	parent.add_child(c)
func solid_rail(parent,nodes,side,low,high):
	var inner=[]
	var outer=[]
	var normals=[]
	for p in nodes:inner.append(Vector3(side*p[1]/100.0,0,p[0]/100.0))
	for i in range(inner.size()-1):
		var d=inner[i+1]-inner[i]
		normals.append(Vector3(side*d.z,0,-side*d.x).normalized())
	for i in range(inner.size()):
		var n=normals[0] if i==0 else normals[-1] if i==inner.size()-1 else normals[i-1]+normals[i]
		var denominator=1.0 if i==0 or i==inner.size()-1 else n.dot(normals[i])
		outer.append(inner[i]+n*0.06/denominator)
	var faces=PackedVector3Array()
	for i in range(inner.size()-1):
		var a=inner[i]+Vector3.UP*low/100.0
		var b=inner[i+1]+Vector3.UP*low/100.0
		var c=outer[i+1]+Vector3.UP*low/100.0
		var d=outer[i]+Vector3.UP*low/100.0
		var h=Vector3.UP*(high-low)/100.0
		var quads=[[a,b,c,d],[a+h,d+h,c+h,b+h],[a,a+h,b+h,b],[d,c,c+h,d+h]]
		if i==0:quads.append([a,d,d+h,a+h])
		if i==inner.size()-2:quads.append([b,b+h,c+h,c])
		for q in quads:
			for v in [q[0],q[1],q[2],q[0],q[2],q[3]]:faces.append(v)
	var mesh=ConcavePolygonShape3D.new()
	mesh.set_faces(faces)
	mesh.backface_collision=true
	collision(parent,mesh)
func _ready():
	var args=OS.get_cmdline_user_args()
	var input=JSON.parse_string(FileAccess.get_file_as_string(args[0]))
	Engine.physics_ticks_per_second=int(input.hz)
	settle_only=input.get('settleOnly',false)
	hull_data=JSON.parse_string(FileAccess.get_file_as_string('res://hulls.json'))
	output=FileAccess.open(args[1],FileAccess.WRITE)
	for index in range(input.cases.size()):
		var c=input.cases[index]
		var origin=Vector3((index%8)*15.0,0,-int(index/8)*25.0)
		var ground=StaticBody3D.new()
		ground.physics_material_override=material(c.floor)
		add_child(ground)
		var floor_shape=BoxShape3D.new()
		floor_shape.size=Vector3(14,.5,24)
		collision(ground,floor_shape,origin-Vector3.UP*.25)
		var guide=AnimatableBody3D.new()
		guide.sync_to_physics=false
		guide.physics_material_override=material(c.wall)
		guide.position=origin
		add_child(guide)
		solid_rail(guide,input.contour.left,-1,input.low,input.high)
		solid_rail(guide,input.contour.right,1,input.low,input.high)
		var body=RigidBody3D.new()
		body.mass=.1
		body.can_sleep=false
		body.continuous_cd=true
		body.physics_material_override=material(1.0)
		body.center_of_mass_mode=RigidBody3D.CENTER_OF_MASS_MODE_CUSTOM
		body.center_of_mass=Vector3(0,c.com3d*c.scale/100.0,0)
		var vertices=[]
		for row in hull_data:
			var points=PackedVector3Array()
			for v in row:
				points.append(Vector3(v[0],v[1],v[2])*c.scale)
				vertices.append(points[-1])
			var shape=ConvexPolygonShape3D.new()
			shape.points=points
			shape.margin=.001
			collision(body,shape)
		var tilt=0.0 if c.orientation=='upright' else PI/2
		# Mesh maps source (x,y,z) to native (x,z,-y). Match the planar slice's up vector.
		var roll=0.0 if c.orientation=='upright' else -c.pose*PI/6-PI/2
		var basis=Basis(Vector3.UP,c.yaw)*Basis(Vector3.RIGHT,tilt)*Basis(Vector3.UP,roll)
		if c.get('nativeBasis')!=null:
			var cols=c.nativeBasis
			basis=Basis(Vector3.UP,c.yaw)*Basis(Vector3(cols[0][0],cols[0][1],cols[0][2]),Vector3(cols[1][0],cols[1][1],cols[1][2]),Vector3(cols[2][0],cols[2][1],cols[2][2]))
		var bottom=INF
		for v in vertices:bottom=minf(bottom,(basis*v).y)
		var ref=body.center_of_mass
		var pos=origin+Vector3(c.offset/100.0,-bottom+.008,-c.startDistance/100.0)-Vector3((basis*ref).x,0,(basis*ref).z)
		body.transform=Transform3D(basis,pos)
		add_child(body)
		trials.append({'c':c,'body':body,'guide':guide,'origin':origin,'ref':ref,'vertices':vertices,'done':false,'retry':0,'recovery_start':-1000.0,'direction':1.0,'velocity':Vector2.ZERO,'old_station':-c.startDistance,'old_yaw':0.0,'sample_time':0.0,'stalled':0.0,'floor_depth':0.0,'start_axis':null,'initial_up_local':basis.inverse()*Vector3.UP,'config':input.config,'outlet':input.outlet,'gap':input.gap,'duration':(input.config.retreatMM+2*input.config.jogMM)/input.config.recoverySpeed})
func finish(t,status,yaw,pitch,station):
	t.done=true
	var axis=t.body.basis.y
	var upright=axis.y>=cos(deg_to_rad(15.0))
	var axial=not upright and pitch<=45.0 and yaw<=t.config.angleTarget
	var finish_state='upright' if upright else ('end-a-first' if axis.z>=0 else 'end-b-first') if axial else 'other'
	var acceptable=upright or axial
	var row={'id':t.c.id,'orientation':t.c.orientation,'pose':t.c.pose,'poseName':t.c.get('poseName','Fixed pose'),'status':status,'yaw':yaw,'pitch':pitch,'aligned':status=='delivered' and axial,'finishState':finish_state,'axis':{'forward':axis.z,'side':axis.x,'up':axis.y},'goodFinish':status=='delivered' and acceptable,'useful':status=='delivered' and acceptable,'retries':t.retry,'recovered':status=='delivered' and t.retry>0,'time':elapsed-1.0,'station':station,'floorDepthMM':t.floor_depth,'startAxis':t.start_axis,'initialUpLocal':[t.initial_up_local.x,t.initial_up_local.y,t.initial_up_local.z],'restingUpLocal':[(t.body.basis.inverse()*Vector3.UP).x,(t.body.basis.inverse()*Vector3.UP).y,(t.body.basis.inverse()*Vector3.UP).z],'linearSpeedMM':t.body.linear_velocity.length()*100.0,'angularSpeedDegrees':rad_to_deg(t.body.angular_velocity.length())}
	output.store_line(JSON.stringify(row))
	t.body.freeze=true
func _physics_process(dt):
	elapsed+=dt
	var remaining=0
	for t in trials:
		if t.done:continue
		remaining+=1
		if elapsed<(4.0 if settle_only else 1.0):continue
		var c=t.c
		var conf=t.config
		var axis=t.body.basis.y
		var yaw=rad_to_deg(atan2(absf(axis.x),absf(axis.z)))
		var pitch=rad_to_deg(asin(clampf(absf(axis.y),0,1)))
		var relative=t.body.to_global(t.ref)-t.guide.position
		var station=relative.z*100.0
		if t.start_axis==null:t.start_axis={'forward':axis.z,'side':axis.x,'up':axis.y}
		if settle_only:
			finish(t,'settled' if t.body.linear_velocity.length()*100.0<1.0 and rad_to_deg(t.body.angular_velocity.length())<1.0 else 'unsettled',yaw,pitch,station)
			continue
		if t.sample_time==0.0:
			t.sample_time=elapsed
			t.old_station=station
			t.old_yaw=yaw
		var lowest=INF
		for v in t.vertices:lowest=minf(lowest,t.body.to_global(v).y)
		t.floor_depth=maxf(t.floor_depth,-lowest*100.0)
		if t.floor_depth>1.0:
			finish(t,'numerical',yaw,pitch,station)
			continue
		if station>=t.outlet:
			finish(t,'delivered' if absf(relative.x*100.0)<=t.gap/2 else 'bypass',yaw,pitch,station)
			continue
		if absf(relative.x)>6.0:
			finish(t,'bypass',yaw,pitch,station)
			continue
		var age=elapsed-t.recovery_start
		if elapsed-t.sample_time>=.1:
			if absf(station-t.old_station)<.2 and absf(yaw-t.old_yaw)<.15 and age>t.duration+.3:t.stalled+=elapsed-t.sample_time
			else:t.stalled=0.0
			t.old_station=station
			t.old_yaw=yaw
			t.sample_time=elapsed
			if t.stalled>conf.stallTime:
				if t.retry<conf.recoveryMax:
					t.retry+=1
					t.recovery_start=elapsed
					t.direction=(-1.0 if relative.x>=0 else 1.0)*(1.0 if t.retry%2 else -1.0)
					t.stalled=0.0
				else:
					finish(t,'stalled',yaw,pitch,station)
					continue
		age=elapsed-t.recovery_start
		var target=Vector2(0,c.speed)
		var retreat_time=conf.retreatMM/conf.recoverySpeed
		var jog_time=conf.jogMM/conf.recoverySpeed
		if age<retreat_time:target=Vector2(0,-conf.recoverySpeed)
		elif age<retreat_time+jog_time:target=Vector2(t.direction*conf.recoverySpeed,0)
		elif age<t.duration:target=Vector2(-t.direction*conf.recoverySpeed,0)
		t.velocity=t.velocity.move_toward(target,conf.driveAcceleration*dt)
		t.guide.position-=Vector3(t.velocity.x,0,t.velocity.y)*dt/100.0
		var cap=(c.startDistance+t.outlet+350.0)/c.speed+conf.recoveryMax*(t.duration+conf.retreatMM/c.speed+1.0)
		if elapsed-1.0>cap:finish(t,'timeout',yaw,pitch,station)
	if remaining==0:
		output.close()
		get_tree().quit()

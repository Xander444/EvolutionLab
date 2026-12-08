extends SceneTree
func _init():
	for p in ProjectSettings.get_property_list():
		if 'jolt' in p.name and ('penetration' in p.name or 'step' in p.name or 'margin' in p.name or 'contact' in p.name):print(p.name,' = ',ProjectSettings.get_setting(p.name))
	quit()

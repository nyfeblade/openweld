extends SceneTree

# Import as ordinary project resources, using Godot's own glTF and audio readers.
func _initialize():
    call_deferred("inspect_pack")

func inspect_pack():
    var info: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://manifest.json"))
    var scene = load("res://model.glb").instantiate()
    root.add_child(scene)
    var meshes = scene.find_children("*", "MeshInstance3D", true, false)
    var skinned := 0
    var textured := 0
    for mesh in meshes:
        if mesh.skin != null:
            skinned += 1
        var material = mesh.get_active_material(0)
        if material is BaseMaterial3D and material.albedo_texture != null:
            textured += 1
    var skeletons = scene.find_children("*", "Skeleton3D", true, false)
    var bones := 0
    for skeleton in skeletons:
        bones += skeleton.get_bone_count()
    var players = scene.find_children("*", "AnimationPlayer", true, false)
    var clips := {}
    for player in players:
        for clip in player.get_animation_list():
            player.play(clip)
            player.advance(0)
            var before := []
            for skeleton in skeletons:
                for i in skeleton.get_bone_count():
                    before.append(skeleton.get_bone_pose(i))
            var seconds = player.current_animation_length
            var moved := {}
            for t in [0.17, 0.41, 0.76]:
                player.seek(seconds*t, true)
                var n := 0
                for skeleton in skeletons:
                    for i in skeleton.get_bone_count():
                        if not before[n].is_equal_approx(skeleton.get_bone_pose(i)):
                            moved[n] = true
                        n += 1
            clips[clip] = {"seconds":seconds,"moving_bones":moved.size()}
            player.stop()
    var result := {"meshes":meshes.size(),"skinned":skinned,"textured":textured,"bones":bones,"clips":clips}
    var ok: bool = meshes.size() == int(info.meshes) and skinned == int(info.skinned) and bones >= int(info.joints)
    for clip in info.clips:
        if not clips.has(clip.name) or abs(clips[clip.name].seconds-clip.seconds)>0.05:
            ok = false
    if info.has("audio"):
        var sound = load("res://mix.wav")
        result.audio_seconds = sound.get_length()
        ok = ok and abs(result.audio_seconds-info.audio.seconds)<0.001
    if info.has("sprites"):
        var grid: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://sprites.json"))
        var atlas = load("res://sprites.png")
        result.atlas = atlas.get_size()
        ok = ok and result.atlas == Vector2(grid.sheetWidth,grid.sheetHeight)
    print(JSON.stringify(result))
    if ok:
        print("OpenWeld import passed")
    quit(0 if ok else 1)

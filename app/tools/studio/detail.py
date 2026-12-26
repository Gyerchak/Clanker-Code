"""Append editable edge and smoothing modifiers to selected meshes in a new file."""
import json
import sys
from pathlib import Path
import bpy

job = json.loads(Path(sys.argv[-1]).read_text())
out = Path(job["out"])
report = []
for name in job["objects"]:
    obj = bpy.context.scene.objects.get(name)
    if not obj or obj.type != "MESH" or obj.library:
        raise ValueError(f"Choose a local mesh in the active scene · {name}")
    before = len(obj.data.polygons)
    if job["bevel"]:
        bevel = obj.modifiers.new("Studio • highlight edges", "BEVEL")
        bevel.limit_method = "ANGLE"
        bevel.width = job["bevel"]
        bevel.segments = 4
        bevel.use_clamp_overlap = True
        bevel.harden_normals = True
    if job["subdivide"]:
        sub = obj.modifiers.new("Studio • silhouette", "SUBSURF")
        sub.levels = sub.render_levels = job["subdivide"]
    evaluated = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
    report.append(dict(object=name, base_faces=before, evaluated_faces=len(evaluated.data.polygons),
                       modifiers=[m.name for m in obj.modifiers]))
bpy.ops.wm.save_as_mainfile(filepath=str(out / "detail.blend"), relative_remap=True)
(out / "geometry.json").write_text(json.dumps(report, indent=2))

if job.get("turntable"):
    import math
    from mathutils import Vector

    # Inspect the evaluated surface in isolation, independent of production lights,
    # textures, motion, and camera cuts. Keep the saved production copy intact.
    mesh = bpy.data.meshes.new_from_object(evaluated)
    mesh.materials.clear()
    stage = bpy.data.scenes.new("Studio turntable")
    stage.world = bpy.data.worlds.new("Slate")
    stage.world.color = (.035,.045,.068)
    def place(label,data,location):
        item = bpy.data.objects.new(label,data)
        stage.collection.objects.link(item)
        item.location = location
        item.rotation_euler = (-item.location).to_track_quat("-Z","Y").to_euler()
        return item
    subject = bpy.data.objects.new(name,mesh)
    stage.collection.objects.link(subject)
    corners = [Vector(v) for v in evaluated.bound_box]
    center = sum(corners, Vector()) / 8
    radius = max((v-center).length for v in corners)
    if radius <= 0:
        raise ValueError("Need a mesh with nonzero bounds")
    subject.scale = (1/radius,)*3
    subject.location = -center/radius
    for label,pos,power,size,color in [
        ("Window",(2,-3,3),260,2,(1,.86,.72)),("Softbox",(2,3,1),90,3,(.62,.8,1)),
        ("Edge",(-2,1,2),300,2,(.65,.83,1))]:
        lamp = bpy.data.lights.new(label,"AREA")
        lamp.energy,lamp.shape,lamp.size,lamp.color = power,"DISK",size,color
        place(label,lamp,pos)
    stage.camera = place("Lens",bpy.data.cameras.new("Lens"),(4,0,.25))
    stage.camera.data.type,stage.camera.data.ortho_scale = "ORTHO",2.08
    stage.render.engine = "CYCLES"
    stage.cycles.samples,stage.cycles.use_denoising = 4,True
    stage.frame_start,stage.frame_end,stage.render.fps = 1,48,job["fps"]
    stage.render.resolution_x,stage.render.resolution_y,stage.render.resolution_percentage = 384,384,100
    stage.render.image_settings.file_format = "PNG"
    stage.render.filepath = str(out/"frames")+"/"
    for i in range(stage.frame_end):
        angle = math.tau*i/stage.frame_end
        eye = stage.camera
        eye.location = (4*math.cos(angle),4*math.sin(angle),.25)
        eye.rotation_euler = (-eye.location).to_track_quat("-Z","Y").to_euler()
        eye.keyframe_insert(data_path="location",frame=i+1)
        eye.keyframe_insert(data_path="rotation_euler",frame=i+1)
    bpy.ops.render.render(animation=True,scene=stage.name)

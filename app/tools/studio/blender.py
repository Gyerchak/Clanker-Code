"""Run inside Blender with a validated Studio job."""
import json
import math
import runpy
from pathlib import Path
import sys

import bpy
from mathutils import Vector

job = json.loads(Path(sys.argv[-1]).read_text(encoding="utf-8"))
out = Path(job["out"])
mode = job["mode"]


def orbit(item, start, end, phase=0, turns=1):
    for frame, angle in [(start, phase), (end+1, phase+turns*math.tau)]:
        item.rotation_euler.z = angle
        item.keyframe_insert(data_path="rotation_euler", index=2, frame=frame)
    # Blender's Python keyframe insertion can ignore the UI interpolation preference.
    action = item.animation_data.action
    if hasattr(action, "layers"):
        curves = [curve for layer in action.layers for strip in layer.strips
                  for bag in strip.channelbags for curve in bag.fcurves]
    else:
        curves = action.fcurves
    for curve in curves:
        for point in curve.keyframe_points:
            point.interpolation = "LINEAR"


def load():
    if job["source"] is None:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        return runpy.run_path(str(Path(__file__).with_name("blender-demo.py")))["build"](job, orbit)
    source = Path(job["source"])
    suffix = source.suffix.lower()
    if suffix == ".blend":
        bpy.ops.wm.open_mainfile(filepath=str(source), load_ui=False, use_scripts=False)
    else:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        importer = {
            ".glb": bpy.ops.import_scene.gltf, ".gltf": bpy.ops.import_scene.gltf,
            ".obj": bpy.ops.wm.obj_import, ".stl": bpy.ops.wm.stl_import,
            ".ply": bpy.ops.wm.ply_import,
        }[suffix]
        if "FINISHED" not in importer(filepath=str(source)):
            raise ValueError(f"Could not import {source}")
    scene = bpy.context.scene
    if not scene.objects:
        raise ValueError("The active scene is empty")
    return scene


def presentation(start, end, size):
    # Bake the evaluated pose in a separate scene. The source rig remains editable.
    stage = bpy.data.scenes.new("Studio presentation")
    stage.world = bpy.data.worlds.new("Slate")
    stage.world.color = (.055, .074, .11)
    if stage.world.node_tree:
        stage.world.node_tree.nodes["Background"].inputs["Color"].default_value = (*stage.world.color, 1)

    def add(name, data, location):
        item = bpy.data.objects.new(name, data)
        stage.collection.objects.link(item)
        item.location = location
        return item

    corners = []
    meshes = {}
    deps = bpy.context.evaluated_depsgraph_get()
    for instance in deps.object_instances:
        obj = instance.object
        if obj.get("meridian_backdrop"):
            continue
        if obj.type not in {"MESH", "CURVE", "SURFACE", "FONT", "META"} or obj.hide_render or not instance.show_self:
            continue
        if obj not in meshes:
            meshes[obj] = bpy.data.meshes.new_from_object(obj)
        mesh = meshes[obj]
        if not mesh.polygons:
            continue
        item = add(obj.name, mesh, (0, 0, 0))
        item.matrix_world = instance.matrix_world
        for slot, original in zip(item.material_slots, obj.material_slots):
            if original.link == "OBJECT":
                slot.link, slot.material = "OBJECT", original.material
        corners.extend(instance.matrix_world @ Vector(v) for v in obj.bound_box)
    if not corners:
        raise ValueError("Presentation needs visible mesh surfaces")
    center = Vector((min(axis) + max(axis)) / 2 for axis in zip(*corners))
    radius = max((v-center).length for v in corners)
    if not math.isfinite(radius) or radius <= 0:
        raise ValueError("Model has invalid bounds")

    for name, pos, energy, width, color in [
        ("Window", (-3, -4, 4), 540, 3, (1, .87, .74)),
        ("Fill", (3, -1, 2), 170, 3, (.68, .84, 1)),
        ("Edge", (1, 3, 3), 600, 2, (.78, .9, 1)),
    ]:
        light = bpy.data.lights.new(name, "AREA")
        light.energy, light.shape, light.size, light.color = energy*radius**2, "DISK", width*radius, color
        lamp = add(name, light, center + radius*Vector(pos))
        lamp.rotation_euler = (-Vector(pos)).to_track_quat("-Z", "Y").to_euler()

    pivot = add("Orbit", None, center)
    camera = add("Studio lens", bpy.data.cameras.new("Studio lens"), radius*Vector((3, -5, 2)))
    camera.parent = pivot
    camera.rotation_euler = (-camera.location).to_track_quat("-Z", "Y").to_euler()
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = 2.2 * radius * max(size) / min(size)
    camera.data.clip_start, camera.data.clip_end = .01*radius, 10*radius
    stage.camera = camera
    if mode == "turntable":
        orbit(pivot, start, end)
    return stage


def render(scene):
    demo_still = mode == "still" and job["source"] is None
    if demo_still:
        start = end = job.get("start", scene.frame_current)
        size = job.get("size", [960, 960])
    elif mode == "animation":
        start, end = job.get("start", scene.frame_start), job.get("end", scene.frame_end)
        r = scene.render
        if job.get("preview"):
            end = min(end, start+max(1, round(r.fps/r.fps_base))-1)
        size = job.get("size", [n*r.resolution_percentage//100 for n in (r.resolution_x, r.resolution_y)])
    else:
        size = job.get("size", [960, 960])
        start = job.get("start", scene.frame_current if mode == "still" else 1)
        end = job.get("end", start+3*job.get("fps", 24)-1) if mode == "turntable" else start
        original_frame = scene.frame_current
        scene.frame_set(start)
        stage = presentation(start, end, size)
        scene.frame_set(original_frame)
        scene = stage
        bpy.context.window.scene = scene
    if not 0 <= start <= end <= 1048574:
        raise ValueError("Check --start and --end against the scene range")
    if mode != "still" and any(n % 2 for n in size):
        raise ValueError("Choose even video dimensions with --size")
    if not demo_still and not job.get("preview"):
        scene.frame_start, scene.frame_end = start, end
    scene.frame_set(start)
    if not scene.camera:
        raise ValueError("Animation requires a scene camera. Use turntable for a model.")
    r = scene.render
    if "fps" in job:
        r.fps, r.fps_base = job["fps"], 1
    r.resolution_x, r.resolution_y, r.resolution_percentage = *size, 100
    r.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = job["samples"]
    scene.cycles.use_denoising = True
    r.threads_mode, r.threads = "FIXED", 6
    r.use_stamp = False
    r.use_compositing = r.use_sequencer = r.use_border = r.use_multiview = False
    r.image_settings.file_format, r.image_settings.color_mode, r.image_settings.color_depth = "PNG", "RGB", "8"
    r.filepath = "//frames/" if mode != "still" else "//still.png"
    bpy.ops.wm.save_as_mainfile(filepath=str(out/"scene.blend"), relative_remap=True)
    if mode != "still":
        (out/"frames").mkdir()
    for frame in range(start, end+1):
        scene.frame_set(frame)
        path = out/"still.png" if mode == "still" else out/"frames"/f"{frame:06}.png"
        if "FINISHED" not in bpy.ops.render.render(scene=scene.name):
            raise RuntimeError(f"Render failed at frame {frame}")
        bpy.data.images["Render Result"].save_render(str(path), scene=scene)
    report = dict(start=start, end=end, fps=r.fps/r.fps_base, size=size, scene=scene.name)
    (out/"render.json").write_text(json.dumps(report, indent=2)+"\n", encoding="utf-8")


scene = load()
if job["glb"]:
    options = {}
    if job["source"] is None:
        for obj in scene.objects:
            obj.select_set(not obj.get("meridian_backdrop"))
        options = dict(use_selection=True, export_cameras=True)
        if "export_anim_scene_split_object" in bpy.ops.export_scene.gltf.get_rna_type().properties:
            options.update(export_animation_mode="SCENE", export_anim_scene_split_object=False)
    result = bpy.ops.export_scene.gltf(filepath=str(out/"model.glb"), export_format="GLB", use_active_scene=True, **options)
    if job["source"] is None:
        bpy.ops.object.select_all(action="DESELECT")
    if "FINISHED" not in result:
        raise RuntimeError("GLB export failed")
if mode == "model":
    bpy.ops.wm.save_as_mainfile(filepath=str(out/"scene.blend"), relative_remap=True)
else:
    render(scene)

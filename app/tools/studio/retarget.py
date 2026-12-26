"""Bake measured directions to fixed-length mechanical links or mapped FK bones."""
import json
from pathlib import Path
import sys
import bpy
from mathutils import Vector as V, Matrix

job = json.loads(Path(sys.argv[-1]).read_text())
out = Path(job["out"])
frames = json.loads((out / "capture.json").read_text())["frames"]
scene = bpy.context.scene
scene.frame_start, scene.frame_end = 1, len(frames)
scene.render.fps, scene.render.fps_base = job["fps"], 1.0

# Interpolate short dropouts. Keep leading/trailing frames at the nearest pose.
good = [i for i, f in enumerate(frames) if "world" in f]
if max([good[0], len(frames)-1-good[-1]] + [b-a-1 for a,b in zip(good, good[1:])]) > job["fps"] / 2:
    raise ValueError("More than half a second untracked. Cut around the gap and retry.")
poses = {}
for i in good:
    f = frames[i]
    poses[i] = [V((x,z,-y)) for x,y,z,_ in f["world"]] + [V(f["center"])]
for a,b in zip(good,good[1:]):
    for i in range(a+1,b):
        poses[i] = [u.lerp(v,(i-a)/(b-a)) for u,v in zip(poses[a],poses[b])]
def pose(i):
    return poses[max(good[0],min(good[-1],i))]
def smooth(i):
    return [(a+2*b+c)/4 for a,b,c in zip(pose(i-1),pose(i),pose(i+1))]

def directions(p):
    data = {"spine": (p[11]+p[12]-p[23]-p[24])/2,
            "head": (p[7]+p[8]-p[11]-p[12])/2}
    for side,j in (("L",0),("R",1)):
        for name,a,b in (("upper_arm",11,13),("forearm",13,15),("thigh",23,25),("shin",25,27),("foot",29,31)):
            data[name+"."+side] = p[b+j]-p[a+j]
    return {name:d.normalized() for name,d in data.items()}

def key(obj,q,i):
    obj.rotation_mode = "QUATERNION"
    if q.dot(obj.rotation_quaternion)<0:
        q.negate()
    obj.rotation_quaternion = q
    obj.keyframe_insert(data_path="rotation_quaternion", frame=i+1)

def bake_rig():
    mapping = json.loads(Path(job["map"]).read_text())
    rig = scene.objects[mapping["armature"]]
    if rig.type != "ARMATURE" or not mapping["bones"]:
        raise ValueError("Supply an armature and a nonempty bones mapping")
    bones = [(rig.pose.bones[name],role) for role,name in mapping["bones"].items()]
    if len(set(b.name for b,_ in bones)) != len(bones):
        raise ValueError("Use each bone once")
    bones.sort(key=lambda pair: len(pair[0].parent_recursive))
    # Keep the original action in the copy, with a separate action for this pass.
    if rig.animation_data and rig.animation_data.action:
        rig.animation_data.action.use_fake_user = True
    rig.animation_data_clear()
    for i in range(len(frames)):
        scene.frame_set(i+1)
        axes = directions(smooth(i))
        for bone,role in bones:
            bone.matrix_basis = Matrix.Identity(4)
            bpy.context.view_layer.update()
            rest = bone.matrix.to_quaternion()
            axis = rig.matrix_world.inverted().to_3x3() @ axes[role]
            key(bone, V((0,1,0)).rotation_difference(rest.inverted() @ axis), i)
    scene.frame_set(1)

def material(name,color,metal=0):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*color,1)
    if m.node_tree is None:
        m.use_nodes = True
    shader = m.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color,1)
    shader.inputs["Metallic"].default_value = metal
    shader.inputs["Roughness"].default_value = .33
    return m

def empty(name):
    obj = bpy.data.objects.new(name,None)
    scene.collection.objects.link(obj)
    obj.empty_display_size = .035
    return obj

def part(parent,loc,radii,mat,box=False):
    if box:
        bpy.ops.mesh.primitive_cube_add(size=2)
    else:
        bpy.ops.mesh.primitive_uv_sphere_add(segments=32,ring_count=16)
    o = bpy.context.object
    o.parent, o.location, o.scale = parent,loc,radii
    o.data.materials.append(mat)
    if box:
        bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
        b = o.modifiers.new("Rolled edge","BEVEL")
        b.width,b.segments = min(radii)*.7,5
    else:
        for poly in o.data.polygons:
            poly.use_smooth = True
    return o

def aim(obj,target):
    obj.rotation_euler = (V(target)-obj.location).to_track_quat("-Z","Y").to_euler()

def stage():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete()
    ink = material("Midnight enamel",(.018,.04,.064),.48)
    shell = material("Porcelain",(.72,.76,.7),.12)
    red = material("Vermilion",(.81,.106,.022),.27)
    gold = material("Brushed brass",(.83,.46,.115),.78)
    cyan = material("Glass",(.05,.81,.94),.25)
    nodes = {name:empty(name) for name in directions(pose(0))}
    chest,head = nodes["spine"],nodes["head"]
    part(chest,(0,0,.06),(.17,.115,.115),ink)
    part(chest,(0,0,.22),(.125,.1,.18),gold)
    part(chest,(0,0,.34),(.195,.13,.162),red,True)
    part(chest,(0,-.12,.34),(.104,.018,.07),ink,True)
    for x in (-.05,0,.05):
        part(chest,(x,-.14,.34),(.012,.008,.035),gold,True)
    part(chest,(0,0,.52),(.078,.08,.105),ink)
    part(head,(0,0,.11),(.155,.14,.137),shell,True)
    part(head,(0,-.105,.105),(.154,.065,.09),ink,True)
    for sign in (-1,1):
        part(head,(.061*sign,-.17,.113),(.018,.008,.038),cyan)
        part(head,(.15*sign,0,.102),(.035,.077,.077),gold)
    part(head,(0,0,.255),(.063,.063,.018),red)
    for side in ("L","R"):
        for name,length,radius in (("upper_arm",.305,.061),("forearm",.27,.064),("thigh",.41,.084),("shin",.39,.075)):
            link = nodes[name+"."+side]
            part(link,(0,0,0),(radius*1.13,)*3,ink)
            part(link,(0,0,.51*length),(radius,radius,.39*length),shell if name!="forearm" else red,True)
            part(link,(0,0,.74*length),(radius*1.05,radius*1.05,.014),gold,True)
            if name=="forearm":
                part(link,(0,0,length+.035),(.064,.061,.084),ink,True)
        foot = nodes["foot."+side]
        part(foot,(0,0,.06),(.088,.076,.144),red,True)
    part(None,(0,0,-.105),(40,40,.1),material("Slate",(.065,.105,.148)),True)
    for name,pos,energy,size,color in [
        ("Window",(-3,-4,5),550,4,(1,.85,.67)),("Edge",(2,2,3),720,3,(.56,.84,1)),
        ("Bounce",(3,-2,2),160,2,(1,.85,.69))]:
        bpy.ops.object.light_add(type="AREA",location=pos)
        obj = bpy.context.object
        obj.name,obj.data.energy,obj.data.size,obj.data.color = name,energy,size,color
        aim(obj,(0,0,.9))
    bpy.ops.object.camera_add(location=(1.15,-5,2.1))
    scene.camera = bpy.context.object
    scene.camera.data.type,scene.camera.data.ortho_scale = "ORTHO",2.38
    aim(scene.camera,(0,0,.92))
    scene.render.engine = "CYCLES"
    scene.cycles.samples,scene.cycles.use_denoising = 5,True
    scene.render.resolution_x,scene.render.resolution_y,scene.render.resolution_percentage = 480,560,100
    scene.render.image_settings.file_format = "PNG"
    return nodes

def bake_preview():
    nodes = stage()
    for i in range(len(frames)):
        p = smooth(i)
        axes = directions(p)
        across = (p[11]-p[12]).normalized()
        pelvis = (p[23]-p[24]).normalized()
        offsets = {"spine": V((0,0,0)), "head": axes["spine"]*.54}
        for side,sign in (("L",1),("R",-1)):
            a,b,c,d,e = [name+"."+side for name in ["upper_arm","forearm","thigh","shin","foot"]]
            offsets[a] = across*(sign*.218)+axes["spine"]*.42
            offsets[b] = offsets[a]+axes[a]*.305
            offsets[c] = pelvis*(sign*.103)
            offsets[d] = offsets[c]+axes[c]*.41
            offsets[e] = offsets[d]+axes[d]*.39
        # A roll may transfer support from the feet to hands, shoulder or back.
        # Estimate contact from all extremities, then bring the lowest one to the stage.
        contacts = [-.07, (offsets["head"]+axes["head"]*.11).z-.145]
        for side in ("L","R"):
            arm,hand,leg,knee,foot = [name+"."+side for name in ["upper_arm","forearm","thigh","shin","foot"]]
            contacts += [offsets[arm].z-.07, offsets[hand].z-.07, offsets[leg].z-.09, offsets[knee].z-.09,
                         (offsets[hand]+axes[hand]*.305).z-.08]
            # Make the sole level within the normal resting range.
            if abs(axes[foot].z)<.25:
                axes[foot].z = 0
                axes[foot].normalize()
            contacts += [(offsets[foot]+axes[foot]*d).z-.076 for d in (-.03,.15)]
        root = V(((p[-1].x-pose(0)[-1].x)*2.1,0,-min(contacts)))
        for name,obj in nodes.items():
            obj.location = root+offsets[name]
            obj.keyframe_insert(data_path="location",frame=i+1)
            z = axes[name]
            if name in ("spine","head"):
                right = across if name=="spine" else (p[7]-p[8]).normalized()
                y = z.cross(right).normalized()
                q = Matrix((y.cross(z),y,z)).transposed().to_quaternion()
            elif name.startswith("foot.") and abs(z.z)<.98:
                right = z.cross(V((0,0,1))).normalized()
                q = Matrix((right,z.cross(right),z)).transposed().to_quaternion()
            else:
                q = z.to_track_quat("Z","Y")
            key(obj,q,i)
    scene.frame_set(1)

if job.get("rig"):
    bake_rig()
else:
    bake_preview()
if not job.get("rig"):
    scene.render.filepath = "//frames/"
bpy.ops.wm.save_as_mainfile(filepath=str(out/"performance.blend"),relative_remap=True)
if job["render"]:
    bpy.ops.render.render(animation=True)

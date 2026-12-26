"""Build the Alpine courier, an original articulated costume study. Metres, facing -Y."""
import json
from math import cos, sin, pi, radians, sqrt
from pathlib import Path
import sys
import bpy
from mathutils import Matrix, Vector as V, Euler, Quaternion

job = json.loads(Path(sys.argv[-1]).read_text())
out = Path(job["out"])
scene = bpy.context.scene
bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete()
actor = bpy.data.collections.new("Alpine courier • v1")
scene.collection.children.link(actor)
sides = [("L", 1), ("R", -1)]
Z = V((0,0,1))
hip = V((0,0,.945))
shoulder = hip + .49*Z
jaw = shoulder + .092*Z
lengths = (.445,.41)


def place(name, data, collection=actor):
    obj = bpy.data.objects.new(name, data)
    collection.objects.link(obj)
    return obj


def paint(name, rgb, metal=0, rough=.62):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*[(n/255)**2.2 for n in bytes.fromhex(rgb)],1)
    if m.node_tree is None:
        m.use_nodes = True
    p = m.node_tree.nodes.get("Principled BSDF")
    p.inputs["Base Color"].default_value = m.diffuse_color
    p.inputs["Metallic"].default_value = metal
    p.inputs["Roughness"].default_value = rough
    return m


shell = paint("Petrol wool","147275")
shade = paint("Deep ocean","12444d")
pants = paint("Midnight twill","24314a")
leather = paint("Oxblood","5b302c",0,.45)
dark = paint("Sole • dyed leather","241c27")
trim = paint("Gilt piping","edb54d",.52,.32)
scarf = paint("Marigold linen","f68a22")
felt = paint("Vermilion felt","b93224")
skin = paint("Honey","c77c59")
flush = paint("Rouge","b85d45")
lips = paint("Lip","713d3e")
hair = paint("Espresso","361f2b")
lock = paint("Auburn","603139")
ivory = paint("Ivory","fce4c5")
iris = paint("Iris","244749")
ink = paint("Eyelash","24162a")
stage = paint("Slate","273d54")
stone = paint("Blue stone","405776")

rig = place("Courier", bpy.data.armatures.new("Courier anatomy"))
rig.show_in_front = True
rig.data.display_type = "STICK"
bpy.context.view_layer.objects.active = rig
rig.select_set(True)
bpy.ops.object.mode_set(mode="EDIT")


def bone(name, a, b, parent=None):
    item = rig.data.edit_bones.new(name)
    item.head, item.tail = a, b
    if parent:
        item.parent = rig.data.edit_bones[parent]
        item.use_connect = (item.head-item.parent.tail).length < .00001


bone("pelvis",hip-.105*Z,hip)
bone("spine",hip,shoulder,"pelvis")
bone("neck",shoulder,jaw,"spine")
bone("head",jaw,jaw+.22*Z,"neck")
knot = shoulder+V((-.122,-.082,-.034))
bone("scarf",knot,knot-.14*Z,"spine")
for side, sign in sides:
    top = shoulder+V((.195*sign,0,-.038))
    elbow = top-.307*Z
    wrist = elbow-.263*Z
    bone("upper_arm."+side,top,elbow,"spine")
    bone("forearm."+side,elbow,wrist,"upper_arm."+side)
    bone("hand."+side,wrist,wrist-.17*Z,"forearm."+side)
    socket = hip+V((.099*sign,0,0))
    knee = socket-lengths[0]*Z
    heel = knee-lengths[1]*Z
    bone("thigh."+side,socket,knee,"pelvis")
    bone("shin."+side,knee,heel,"thigh."+side)
    bone("foot."+side,heel,heel+V((0,-.18,0)),"shin."+side)
bpy.ops.object.mode_set(mode="OBJECT")
roles = ("spine","head","upper_arm","forearm","thigh","shin","foot")
mapping = {b.name:b.name for b in rig.data.bones if b.name.split(".")[0] in roles}
(out/"bones.json").write_text(json.dumps({"armature":rig.name,"bones":mapping},indent=2))


def surface(name, joint, vertices, faces, mat, smooth=True):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices,[],faces)
    mesh.update()
    mesh.materials.append(mat)
    if smooth:
        for face in mesh.polygons:
            face.use_smooth = True
    obj = place(name,mesh,actor if joint else scene.collection)
    if joint:
        b = rig.data.bones[joint]
        obj.parent, obj.parent_type, obj.parent_bone = rig, "BONE", joint
        obj.matrix_parent_inverse = (b.matrix_local @ Matrix.Translation((0,b.length,0))).inverted()
    return obj


def loft(name, joint, origin, sections, mat, rotation=None, n=32):
    # Each ring specifies elevation, lateral and sagittal radii, and optional offsets.
    points, faces = [], []
    for row in sorted(sections):
        z,rx,ry,*offset = row
        x,y = offset or (0,0)
        base = len(points)
        for i in range(n):
            angle = 2*pi*i/n
            p = V((x+rx*cos(angle), y+ry*sin(angle), z))
            points.append(V(origin)+(rotation@p if rotation else p))
            a,b = base+i, base+(i+1)%n
            if base:
                faces.append((a-n,b-n,b,a))
    faces.extend([tuple(reversed(range(n))),tuple(range(base,base+n))])
    return surface(name,joint,points,faces,mat)


def rot(x=0,y=0,z=0):
    return Euler(tuple(map(radians,(x,y,z))),"XYZ").to_quaternion()


def oval(name, joint, center, size, mat, rotation=None):
    x,y,z = size
    angles = [pi*(i/16-.5) for i in range(17)]
    loft(name,joint,center,[(z*sin(t),x*max(.001,cos(t)),y*max(.001,cos(t))) for t in angles],mat,rotation,24)


def piping(name, joint, path, radius, mat):
    points,faces = [],[]
    path = list(map(V,path))
    for j,p in enumerate(path):
        axis = (path[min(len(path)-1,j+1)]-path[max(0,j-1)]).normalized()
        u = axis.cross(V((0,1,0))).normalized()
        if u.length < .01:
            u = axis.cross(Z).normalized()
        v = axis.cross(u)
        for i in range(10):
            t = 2*pi*i/10
            points.append(p+radius*(u*cos(t)+v*sin(t)))
            a,b = j*10+i, j*10+(i+1)%10
            if j:
                faces.append((a-10,b-10,b,a))
    surface(name,joint,points,faces,mat)


def costume():
    loft("Breeches • seat","pelvis",hip,[
        (-.11,.07,.07),(-.084,.141,.098),(-.03,.168,.117),(.045,.157,.109),(.107,.137,.092)],pants)
    pattern = [
        (-.052,.181,.137),(-.04,.181,.139),(.049,.161,.119),(.122,.142,.104),
        (.166,.135,.099),(.221,.145,.105),(.30,.17,.126,0,-.008),(.353,.186,.133,0,-.01),
        (.395,.202,.121),(.438,.219,.101),(.46,.19,.085),(.49,.094,.069)]
    loft("Tailored riding coat","spine",hip,pattern,shell)
    loft("Storm hem","spine",hip,[(-.057,.184,.141),(-.043,.184,.142),(-.022,.18,.138)],shade)
    loft("Hem braid","spine",hip,[(-.043,.185,.143),(-.036,.184,.143)],trim)
    loft("Belt","spine",hip,[(.087,.16,.12),(.095,.16,.12),(.15,.145,.111),(.156,.141,.106)],leather)
    oval("Belt clasp","spine",hip+V((0,-.117,.12)),(.038,.013,.031),trim)
    oval("Cabochon","spine",hip+V((0,-.131,.12)),(.018,.006,.02),shade)
    # Project the braid onto the front of the actual pattern, including chest fullness.
    seam = []
    for i in range(49):
        z = .425-.27*i/48
        x = .071-.20*ease(z,.28,.425)
        for low,high in zip(pattern,pattern[1:]):
            if low[0] <= z <= high[0]:
                t = (z-low[0])/(high[0]-low[0])
                a,b = [(list(row)+[0,0])[:5] for row in (low,high)]
                _,rx,ry,_,dy = [u+(v-u)*t for u,v in zip(a,b)]
                seam.append(hip+V((x,dy-ry*sqrt(1-(x/rx)**2)-.003,z)))
                break
    piping("Asymmetric placket","spine",seam,.005,trim)
    for i in [9,20,29,39]:
        oval("Brass frog","spine",seam[i],(.014,.009,.012),trim)
    loft("Neck","neck",shoulder,[(-.054,.08,.063),(.022,.055,.052),(.092,.05,.058),(.132,.065,.065)],skin)
    for i,(z,r,c) in enumerate([(-.038,.133,felt),(-.015,.129,scarf),(.012,.112,scarf),(.029,.096,felt)]):
        oval("Wrapped scarf","spine",shoulder+V((0,-.009,z)),(r,r*.87,.043),c,rot(-8,(-1)**i*9))
    oval("Knot","spine",shoulder+V((-.103,-.063,-.017)),(.044,.046,.048),scarf)
    for i in range(2):
        loft("Scarf end","scarf",knot,[
            (-.157+i*.057,.031,.009,0,-.055),(-.128+i*.057,.036,.014,0,-.055),
            (-.062,.026,.018,0,-.034),(0,.022,.016)],felt if i else scarf,rot(0,9-i*30))


def limbs(side, sign):
    upper, fore, hand, leg, shin, foot = [name+"."+side for name in
        ("upper_arm","forearm","hand","thigh","shin","foot")]
    a,b,c,d,e,f = [rig.data.bones[name].head_local.copy() for name in (upper,fore,hand,leg,shin,foot)]
    loft("Gathered sleeve",upper,a,[
        (-.345,.035,.038),(-.327,.057,.063),(-.297,.062,.062),(-.276,.065,.067),
        (-.262,.055,.057),(-.244,.071,.07),(-.224,.063,.066),(-.163,.066,.072),
        (-.103,.079,.084),(-.063,.084,.085),(-.016,.087,.089),(.029,.074,.073),
        (.057,.046,.054),(.068,.01,.01)],shell)
    loft("Shoulder yoke",upper,a,[(-.081,.087,.09),(-.025,.091,.094),
        (.015,.087,.09),(.052,.066,.068),(.07,.04,.045),(.073,.021,.022)],shade)
    loft("Yoke trim",upper,a,[(-.083,.089,.092),(-.071,.09,.093)],trim)
    oval("Elbow",fore,b,(.057,.06,.062),shade)
    loft("Lower sleeve",fore,b,[(-.254,.037,.039),(-.15,.053,.052),(-.086,.059,.059),
                               (-.042,.06,.062),(.018,.049,.048)],shade)
    loft("Bracer",fore,b,[(-.261,.044,.042),(-.245,.046,.044),(-.197,.045,.045),
                           (-.113,.057,.056),(-.085,.06,.061)],leather)
    for z,r in [(-.253,.048),(-.104,.061),(-.092,.062)]:
        loft("Bracer band",fore,b,[(z,r,r),(z+.007,r,r)],trim)
    oval("Glove",hand,c+V((0,0,-.038)),(.044,.026,.062),leather)
    for i, size in enumerate([.033,.043,.046,.04]):
        # Longer middle finger and a gentle fan make an open palm read in silhouette.
        x = sign*(1.5-i)*.02
        oval("Finger "+str(i+1),hand,c+V((x*1.25,-.006,-.074-size*.84)),(.011,.013,size),
             leather,rot(-8,(i-1.5)*7*sign))
    oval("Thumb",hand,c+V((-.049*sign,-.009,-.055)),(.017,.018,.042),leather,rot(-18,37*sign))
    loft("Breeches",leg,d,[(-.483,.052,.054),(-.451,.07,.07),(-.403,.073,.079),
        (-.374,.067,.071),(-.353,.082,.084),(-.326,.076,.081),(-.245,.089,.099),
        (-.14,.097,.117),(-.084,.097,.119),(-.013,.09,.109),(.059,.068,.074)],pants)
    oval("Knee",shin,e,(.067,.073,.073),pants)
    loft("Riding boot",shin,e,[(-.435,.056,.059),(-.369,.05,.058),(-.307,.047,.051),
        (-.249,.055,.066,0,.009),(-.157,.068,.08,0,.012),(-.092,.071,.075),(-.065,.071,.074)],leather)
    loft("Boot turnover",shin,e,[(-.137,.076,.091,0,.008),(-.073,.08,.085),(-.049,.081,.086)],dark)
    loft("Cuff stitch",shin,e,[(-.132,.077,.092,0,.008),(-.125,.077,.092,0,.008)],trim)
    loft("Boot vamp",foot,f,[(-.07,.064,.142,0,-.074),(-.056,.065,.143,0,-.074),
        (-.028,.064,.134,0,-.07),(-.009,.057,.109,0,-.046),(.012,.054,.078,0,-.02),
        (.049,.05,.057)],leather)
    loft("Sole."+side,foot,f,[(-.09,.062,.142,0,-.075),(-.084,.069,.149,0,-.075),
        (-.064,.07,.15,0,-.075),(-.059,.064,.145,0,-.075)],dark)


def face():
    def at(x,y,z):
        return jaw+V((x,y,z))
    loft("Cheekbones and jaw","head",jaw,[(-.009,.025,.039,0,-.051),
        (.004,.047,.062,0,-.039),(.029,.068,.079,0,-.025),(.061,.083,.093,0,-.014),
        (.093,.091,.103,0,-.006),(.126,.089,.107),(.163,.088,.101),(.205,.073,.082),
        (.225,.051,.056),(.236,.02,.031)],skin)
    oval("Back hair","head",at(0,.044,.12),(.101,.082,.12),hair)
    for side,s in sides:
        oval("Ear","head",at(.088*s,-.002,.08),(.022,.02,.036),skin)
        oval("Helix","head",at(.094*s,-.018,.08),(.009,.005,.021),flush)
        oval("Drop","head",at(.096*s,-.007,.036),(.009,.008,.017),trim)
        oval("Temple","head",at(.083*s,.014,.132),(.018,.038,.071),hair)
        eye = rot(0,-s*4,s*22)
        oval("Sclera","head",at(.036*s,-.099,.098),(.024,.009,.011),ivory,eye)
        oval("Iris","head",at(.035*s,-.108,.098),(.009,.004,.01),iris,eye)
        oval("Pupil","head",at(.034*s,-.111,.098),(.005,.003,.007),ink,eye)
        oval("Glint","head",at(.034*s-.003,-.114,.102),(.002,.001,.002),ivory)
        piping("Upper lid","head",[at(.014*s,-.11,.099),at(.027*s,-.112,.108),
            at(.044*s,-.105,.109),at(.06*s,-.092,.101)],.0024,ink)
        piping("Brow","head",[at(.014*s,-.108,.119),at(.044*s,-.098,.131),at(.063*s,-.08,.126)],.0045,hair)
        oval("Nostril","head",at(.009*s,-.121,.064),(.004,.003,.002),lips)
    loft("Nose","head",jaw,[(.06,.009,.009,0,-.107),(.066,.016,.017,0,-.112),
        (.074,.013,.017,0,-.112),(.097,.009,.009,0,-.106),(.125,.01,.004,0,-.104)],skin)
    oval("Lower lip","head",at(0,-.107,.032),(.018,.005,.005),flush)
    piping("Mouth","head",[at(-.022,-.102,.039),at(-.009,-.109,.04),at(0,-.111,.039),
        at(.01,-.109,.04),at(.022,-.102,.042)],.0028,lips)
    for i in range(5):
        oval("Swept fringe","head",at(-.06+i*.029,-.094+abs(i-2)*.012,.171+i*.004),
             (.025,.021,.052),lock if i%2 else hair,rot(-18,42,0))
    oval("Chignon","head",at(.008,.127,.097),(.072,.066,.073),lock)
    loft("Cap","head",jaw,[(.166,.104,.121),(.179,.113,.126),(.197,.129,.135,.009,.002),
        (.22,.132,.135,.018,.01),(.248,.119,.122,.023,.02),(.266,.077,.088,.032,.024),
        (.274,.028,.028,.041,.025)],felt,rot(0,-6))
    loft("Cap band","head",jaw,[(.155,.108,.122),(.161,.112,.127),(.183,.114,.129)],dark,rot(0,-6))
    loft("Cap braid","head",jaw,[(.177,.115,.13),(.182,.115,.13)],trim,rot(0,-6))
    oval("Sun pin","head",at(.048,-.109,.185),(.022,.008,.023),trim,rot(0,0,31))
    oval("Sun pin • enamel","head",at(.051,-.116,.185),(.012,.005,.013),shell,rot(0,0,31))


def ease(frame, a, b):
    t = min(1,max(0,(frame-a)/(b-a)))
    return t*t*(3-2*t)


def knee_angles(origin, ankle, sign):
    # Solve the two rigid links in a plane aiming forward and slightly out.
    delta = ankle-origin
    axis = delta.normalized()
    pole = V((.28*sign,-1,0))
    bend = (pole-axis*axis.dot(pole)).normalized()
    a,b = lengths
    along = (delta.length_squared+a*a-b*b)/(2*delta.length)
    if abs(along) >= a:
        raise ValueError("Ankle outside the leg's reach")
    knee = origin+axis*along+bend*sqrt(a*a-along*along)
    return (-Z).rotation_difference(knee-origin), (-Z).rotation_difference(ankle-knee)


def pose(frame, swing):
    # Weight settles before the arm sweeps up. Eyes lead the shoulders.
    look = ease(frame,3,11)-ease(frame,32,46)
    sink = ease(frame,7,17)-ease(frame,17,26)
    reach = ease(frame,16,28)-ease(frame,33,48)
    wrist = ease(frame,19,30)-ease(frame,35,48)
    rebound = ease(frame,22,26)-ease(frame,26,32)
    settle = ease(frame,36,47)
    pitch = 5+25*sink-5*reach
    center = V((-.025-.029*sink+.061*reach, .011+.102*sink, .908-.161*sink+.012*rebound))
    spine = rot(pitch, -3-8*sink+4*reach, 6+17*look-19*sink+10*settle)
    # Damped pendulum driven by the knot's acceleration, stopped by the coat.
    anchor = (center+spine@(knot-hip)).y
    angle, speed, previous, velocity = swing
    fps = job["fps"]
    current = (anchor-previous)*fps if previous is not None else 0
    speed -= (current-velocity)*cos(angle)/.135
    dt = 1/(4*fps)
    for _ in range(4):
        speed -= (9.81/.135*sin(angle)+6*speed)*dt
        angle += speed*dt
        if angle > radians(pitch):
            angle,speed = radians(pitch),min(0,speed)
    swing[:] = angle,speed,anchor,current
    angles = {
        "pelvis":Quaternion(), "spine":spine,
        "scarf":spine@rot(angle*180/pi-pitch),
        "neck":rot(3+17*sink,0,9+21*look),
        "head":rot(-3+4*sink-10*reach,-4*look,6+31*look+35*settle),
        "upper_arm.L":rot(-9-38*sink-12*reach,-12-11*sink-117*reach-23*settle),
        "forearm.L":rot(-28-39*sink-39*settle,-9+44*sink-153*reach+25*settle),
        "hand.L":rot(-23-46*sink-42*settle,-12+44*sink-159*wrist+22*settle),
        "upper_arm.R":rot(10+27*sink+7*reach,17+27*sink+22*reach),
        "forearm.R":rot(-16-6*sink-30*reach,10+19*sink-3*reach),
        "hand.R":rot(-18-7*sink-25*reach,8+20*sink+7*reach)
    }
    for side,sign in sides:
        ankle = V((.182*sign,-.066*sign,.09))
        thigh,shin = knee_angles(center+V((.099*sign,0,0)),ankle,sign)
        angles["thigh."+side] = thigh
        angles["shin."+side] = shin
        angles["foot."+side] = rot(0,0,11*sign)
    for p in rig.pose.bones:
        basis = p.bone.matrix_local.to_quaternion()
        parent = angles[p.parent.name] if p.parent else Quaternion()
        local = basis.inverted() @ parent.inverted() @ angles[p.name] @ basis
        if p.rotation_quaternion.dot(local) < 0:
            local.negate()
        p.rotation_quaternion = local
        p.keyframe_insert(data_path="rotation_quaternion",frame=frame)
        if p.name == "pelvis":
            p.location = basis.inverted() @ (center-hip)
            p.keyframe_insert(data_path="location",frame=frame)


def inspect(frame):
    scene.frame_set(frame)
    measured = {}
    for side, sign in sides:
        sole = scene.objects["Sole."+side]
        height = min((sole.matrix_world@v.co).z for v in sole.data.vertices)
        ankle = rig.pose.bones["foot."+side].head
        drift = (ankle-V((.182*sign,-.066*sign,.09))).length
        if abs(height) > .0001 or drift > .0001:
            raise ValueError(f"Boot slip on frame {frame}")
        measured[side] = {"sole_z":height,"drift":drift}
    return {"frame":frame,"contacts":measured,
            "hips":list(rig.pose.bones["pelvis"].tail),
            "signal_hand":list(rig.pose.bones["hand.L"].tail)}


costume()
for side, sign in sides:
    limbs(side,sign)
face()
scene.frame_start,scene.frame_end = 1,job["frames"]
scene.render.fps = job["fps"]
for label,frame in job["poses"].items():
    scene.timeline_markers.new(label,frame=frame)
swing = [0,0,None,0]
for frame in range(1,scene.frame_end+1):
    pose(frame,swing)
rig.animation_data.action.name = "Courier • signal the pass"
checks = [inspect(i) for i in range(1,scene.frame_end+1)]
report = {"version":1,"units":"metres","bones":len(rig.data.bones),"poses":job["poses"],
          "meshes":sum(o.type=="MESH" for o in actor.objects),"frames":checks}
(out/"review.json").write_text(json.dumps(report,indent=2))


def aim(obj,location,target):
    obj.location = location
    obj.rotation_euler = (V(target)-V(location)).to_track_quat("-Z","Y").to_euler()


def softbox(name,location,power,size,color):
    lamp = bpy.data.lights.new(name,"AREA")
    lamp.energy, lamp.shape, lamp.size, lamp.color = power, "DISK",size,color
    aim(place(name,lamp,scene.collection),location,(0,0,1.1))


surface("Floor",None,[(-80,-80,-.04),(80,-80,-.04),(80,80,-.04),(-80,80,-.04)],[(0,1,2,3)],stage,False)
loft("Mark",None,(0,0,0),[(-.045,.59,.59),(-.012,.59,.59),(-.001,.579,.579),(0,.57,.57)],stone,n=96)
softbox("Window",(-2.2,-3.3,4),410,2.4,(1,.82,.67))
softbox("Sky",(3,-1.7,2.7),280,2.6,(.65,.85,1))
softbox("Sun edge",(.8,2.3,3.8),610,1.65,(1,.72,.48))
if scene.world.node_tree is None:
    scene.world.use_nodes = True
scene.world.node_tree.nodes["Background"].inputs["Color"].default_value = (.085,.14,.23,1)
camera = scene.camera = place("Inspection",bpy.data.cameras.new("Inspection"),scene.collection)
camera.data.type = "ORTHO"
camera.data.ortho_scale = 2.48
aim(camera,(1.7,-6,2.22),(.044,0,1.00))
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = job["samples"]
scene.cycles.max_bounces = 3
scene.cycles.use_denoising = True
scene.render.resolution_y = job["height"]
scene.render.resolution_x = job["height"]*3//4
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGB"
scene.render.filepath = "//frames/"
scene.frame_set(1)
bpy.ops.wm.save_as_mainfile(filepath=str(out/"figure.blend"))
if job["render"]:
    bpy.ops.render.render(animation=True)
else:
    for frame in job["poses"].values():
        scene.frame_set(frame)
        scene.render.filepath = str(out/"frames"/f"{frame:04d}.png")
        bpy.ops.render.render(write_still=True)

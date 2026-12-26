"""Meridian, an editable brass and enamel orrery. All coordinates in bench units."""
from math import cos, sin, tau, pi
import bpy
from mathutils import Vector
from mathutils.geometry import interpolate_bezier


def finish(name, rgb, metal, rough):
    m = bpy.data.materials.new(name)
    if not m.node_tree:
        m.use_nodes = True
    m.diffuse_color = (*rgb, 1)
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = m.diffuse_color
    bsdf.inputs["Metallic"].default_value = metal
    bsdf.inputs["Roughness"].default_value = rough
    return m


def add(name, pos, parent=None, data=None):
    item = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(item)
    item.parent = parent
    item.location = pos
    return item


def shape(name, pos, parent, material, vertices, faces, smooth=True):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.materials.append(material)
    if smooth:
        mesh.polygons.foreach_set("use_smooth", [True]*len(faces))
    mesh.update()
    return add(name, pos, parent, mesh)


def lathe(name, parent, pos, material, profile, n=64):
    verts = [(r*cos(tau*i/n), r*sin(tau*i/n), z) for r, z in profile for i in range(n)]
    faces = [(j+i, j+(i+1)%n, j+n+(i+1)%n, j+n+i)
             for j in range(0, len(verts)-n, n) for i in range(n)]
    return shape(name, pos, parent, material, verts, faces)


def drum(name, parent, pos, material, r, h):
    a = h/2
    b = min(.03, r*.15, a*.42)
    return lathe(name, parent, pos, material, [(0, -a), (r-b, -a), (r, -a+b),
                                               (r, a-b), (r-b, a), (0, a)])


def orb(name, parent, pos, material, radius):
    return lathe(name, parent, pos, material, [(radius*sin(i*pi/32), -radius*cos(i*pi/32)) for i in range(33)])


def ring(name, parent, pos, material, radius, gauge):
    return lathe(name, parent, pos, material,
                 [(radius+gauge*cos(i*tau/12), gauge*sin(i*tau/12)) for i in range(13)], 96)


def arm(name, parent, material, points, radius):
    path = interpolate_bezier(*(Vector(p) for p in points), 28)
    verts, faces = [], []
    for i, point in enumerate(path):
        tangent = (path[min(i+1, len(path)-1)]-path[max(0, i-1)]).normalized()
        cross = tangent.cross(Vector((0, 1, 0)))
        for j in range(12):
            verts.append(point+radius*(cross*cos(j*tau/12)+Vector((0, 1, 0))*sin(j*tau/12)))
            if i:
                a, b = 12*i+j, 12*i+(j+1)%12
                faces.append((a-12, a, b, b-12))
    return shape(name, (0, 0, 0), parent, material, verts, faces)


def gear(parent, material, teeth):
    # Identical pitch and complementary half-tooth offsets on the two wheels.
    pitch = .03*teeth
    rim = []
    for i in range(teeth):
        for shift, depth in [(-.35, -.05), (-.16, .046), (.16, .046), (.35, -.05)]:
            angle = tau*(i+shift)/teeth
            rim.append(((pitch+depth)*cos(angle), (pitch+depth)*sin(angle)))
    n = len(rim)
    verts = [(x, y, z) for z in (-.055, .055) for x, y in rim]
    faces = [(i, (i+1)%n, n+(i+1)%n, n+i) for i in range(n)]
    faces.extend([tuple(reversed(range(n))), tuple(range(n, 2*n))])
    shape(f"{teeth} teeth", (0, 0, 0), parent, material, verts, faces, False)


def build(job, orbit):
    scene = bpy.context.scene
    scene.name = "Meridian"
    scene.frame_start, scene.frame_end = 1, 96
    scene.render.fps = 24
    scene.render.resolution_x, scene.render.resolution_y = 960, 540
    scene.render.resolution_percentage = 100
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 16
    brass = finish("Brushed brass", (.86,.47,.13), .84,.26)
    satin = finish("Pale gold", (.98,.72,.34), .72,.22)
    copper = finish("Copper", (.63,.18,.065), .82,.3)
    navy = finish("Midnight enamel", (.009,.036,.066), .28,.21)
    blue = finish("Lagoon", (.015,.36,.41), .22,.19)
    red = finish("Vermilion", (.8,.063,.022), .14,.23)
    pearl = finish("Porcelain", (.99,.82,.59), .04,.26)
    ochre = finish("Marigold", (1,.39,.025), .18,.26)
    base = add("Instrument", (0,0,0))
    drum("Plinth", base, (0,0,.24), navy, 1.67,.43)
    for z, r, t in [(.065,1.66,.036),(.15,1.67,.012),(.38,1.67,.016),(.45,1.63,.045)]:
        ring("Beading", base, (0,0,z), brass, r,t)
    ring("Chapter circle", base, (0,0,.46), satin, 1.39,.012)
    for i in range(48):
        angle = tau*i/48
        p = (1.51*cos(angle),1.51*sin(angle),.461)
        mark = drum("Division", base, p, satin, .018,.011)
        mark.scale.x = 5 if i%4==0 else 2
        mark.rotation_euler.z = angle

    carrier = add("Year", (0,0,.57), base)
    pinion = add("Pinion", (0,-1.26,.57), base)
    orbit(carrier, 1, 96, -.19, 1)
    orbit(pinion, 1, 96, .38, -2)
    for wheel, teeth, material in [(carrier,28,brass),(pinion,14,copper)]:
        gear(wheel, material, teeth)
        drum("Recess", wheel, (0,0,.058), navy,.021*teeth,.016)
        ring("Gear lip", wheel, (0,0,.071), satin,.021*teeth,.012)
        for i in range(6):
            a = tau*i/6
            drum("Stud", wheel, (.017*teeth*cos(a),.017*teeth*sin(a),.071), satin,.029,.024)
        drum("Hub", wheel, (0,0,.094), brass,.15,.062)
    drum("Drive cap", pinion, (0,0,.14), navy,.086,.04)
    drum("Arbor", carrier, (0,0,.34), brass,.25,.5)
    drum("Collar", carrier, (0,0,.34), navy,.26,.33)
    for z in [.21,.47,.57]:
        ring("Trim", carrier, (0,0,z), satin,.252,.023)
    drum("Axle", base, (0,0,1.56), brass,.089,.96)
    drum("Capital", base, (0,0,1.93), brass,.19,.15)
    orb("Sun", base, (0,0,2.52), ochre,.61)
    for z in (-.1, 0, .1):
        ring("Equator", base, (0,0,2.52+z), satin, (.61**2-z**2)**.5,.024 if not z else .009)
    for z in (3.13,3.21):
        drum("Finial", base, (0,0,z), brass,.14 if z<3.2 else .072,.09)
    orb("Crown", base, (0,0,3.28), pearl,.069)
    for i, tilt in enumerate([.19,-.68]):
        halo = ring("Solstice", base, (0,0,2.52), brass if i else satin, .86+.12*i,.023)
        halo.rotation_euler = (pi/2,0,tilt)

    for x, z, radius, color in [(2.01,1.55,.39,blue),(-1.78,1.08,.32,red)]:
        arm("Bow", carrier, brass, [(0,0,.36),(x*.72,0,.36),(x,0,.3),(x,0,z-.19)],.056)
        drum("Seat", carrier, (x,0,z-radius), satin,.11,.08)
        globe=add("Inclination",(x,0,z),carrier)
        globe.rotation_euler.y = -.36 if x>0 else .28
        orb("Planet",globe,(0,0,0),color,radius)
        ring("Tropic",globe,(0,0,0),satin,radius,.014)
        if x>0:
            for r,t in [(.511,.019),(.566,.035),(.63,.009)]:
                ring("Ice",globe,(0,0,0),satin,r,t)
        else:
            spindle=add("Month",(x,0,z),carrier)
            orbit(spindle, 1, 96, 0, 3)
            arm("Satellite arm",spindle,brass,[(0,0,0),(0,0,.39),(.49,0,.4),(.49,0,.64)],.018)
            orb("Moon",spindle,(.49,0,.64),pearl,.118)

    floor = finish("Indigo felt",(.013,.029,.052),0,.68)
    ground=shape("Bench",(0,0,.024),None,floor,[(-80,-80,0),(80,-80,0),(80,80,0),(-80,80,0)],[(0,1,2,3)])
    ground["meridian_backdrop"] = True
    scene.world = bpy.data.worlds.new("Blue hour")
    scene.world.color = (.08,.11,.19)
    target=Vector((0,0,1.52))
    for name,pos,power,width,tint in [
        ("Window",(-4,-4,6),790,4,(1,.85,.67)),("Bounce",(4,-2,4),410,3,(.65,.85,1)),
        ("Kicker",(1,3,5),1050,2,(1,.76,.48))]:
        lamp=add(name,pos,data=bpy.data.lights.new(name,"AREA"))
        lamp.data.energy,lamp.data.size,lamp.data.color=power,width,tint
        lamp.rotation_euler=(target-lamp.location).to_track_quat("-Z","Y").to_euler()
    camera=add("Meridian camera",(0,-11,5.6),data=bpy.data.cameras.new("Portrait"))
    camera.rotation_euler=(target-camera.location).to_track_quat("-Z","Y").to_euler()
    camera.data.type="ORTHO"
    w,h=job.get("size",(960,960) if job["mode"]=="still" else (960,540))
    camera.data.ortho_scale=max(5.9/w,4.5/h)*max(w,h)
    scene.camera=camera
    scene.frame_set(1)
    return scene

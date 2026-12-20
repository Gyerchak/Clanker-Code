"""blender -b -t 8 -P winter.py -- output-directory"""
import sys
from pathlib import Path
sys.dont_write_bytecode=True
sys.path.insert(0,str(Path(__file__).parent))
from pass_scene import *
from mathutils.noise import fractal
r.seed(112)
sc.cycles.samples=10
sc.view_settings.look='AgX - Medium High Contrast'
sc.world.node_tree.nodes.get('Background').inputs[0].default_value=(.51,.64,.98,1)
world=sc.world.node_tree
direction=world.nodes.new('ShaderNodeTexCoord')
clouds=world.nodes.new('ShaderNodeTexNoise')
clouds.inputs['Scale'].default_value=6
clouds.inputs['Detail'].default_value=6
world.links.new(direction.outputs['Normal'],clouds.inputs['Vector'])
ramp=world.nodes.new('ShaderNodeValToRGB')
ramp.color_ramp.elements[0].position=.3
ramp.color_ramp.elements[0].color=(.17,.23,.44,1)
ramp.color_ramp.elements[1].position=.68
ramp.color_ramp.elements[1].color=(1.34,1.42,1.74,1)
world.links.new(clouds.outputs['Fac'],ramp.inputs[0])
world.links.new(ramp.outputs[0],world.nodes.get('Background').inputs[0])
gold='c79f60'
red='86192c'
rock='526073'
snow='bbc9da'
road='8f9db3'
wood='352f35'
# Valley and three snowy escarpments, rough ridges and distant crags
def rough(x,y,z):return fractal(V((x,y,z)),1.0,2.1,5,noise_basis='PERLIN_NEW')
def terrain(i):
    pts=[]; polys=[]
    for j in range(71):
        for k in range(151):
            x=(k-75)*(.36 if not i else .63)
            y=j*(.8 if not i else .24)
            if not i:
                y-=9
                z=.08*rough(x*.8,y*.7,0)+max(0,abs(x)-3.4)*(.41+.32*rough(x*.28,y*.25,.23))
                z*=min(1,max(0,(abs(x)-2.4)*1.4))
            else:
                y+=i*12+3
                h=3+i*1.83+3*sin(.31*x+i*2)+1.2*sin(x*.93+1.6*i)
                h+=abs(x)*.25+3.1*rough(x*.12,y*.13,i)
                z=(h+1)*sin(pi*j/70)**1.28-1
                z+=.95*rough(x*.43,y*.46,i)-max(0,5-abs(x))*(.9 if i==1 else .27)
            pts.append((x,y,z))
            if k*j:
                a=len(pts)-1
                polys.extend([[a-152,a-151,a],[a,a-1,a-152]])
    add(pts,polys,snow if i else road)
for i in range(4):terrain(i)
for i in range(125):
    x=r.choice([-1,1])*R(4.5,12);y=R(-4,19);s=R(.28,1.5)
    z=(abs(x)-4.5)*.3
    ball(x,y,z,s,s*.66,s*R(.7,1.4),rock,7)
    ball(x+.025,y,z+s*.51,s*.86,s*.6,s*.38,snow,9)
# Fir boughs and uneven snow caps
def fir(x,y,h):
    beam((x,y,0),(x,y,h),h*.021,wood,7,.01)
    for k in range(13):
        t=k/13
        for j in range(7):
            a=2*pi*j/7 + k*2+R(-.2,.2)
            v=V((cos(a),sin(a),0))
            w=V((-sin(a),cos(a),0))
            length=h*(1-t)*R(.13,.25)
            root=V((x,y,h*(.21+.76*t)))
            tip=root+length*v+V((0,0,-length*.55))
            for n in range(4):
                base=root.lerp(tip,n*.24)
                side=w*length*(.23-.04*n)
                peak=base+V((0,0,.14*length))
                end=base+v*length*.4-V((0,0,length*.26))
                add([base-side,base+side,peak,end],[[0,3,2],[2,3,1],[0,2,1],[1,3,0]],'20313c')
                if R(0,1)<.47:
                    add([base-side*.77+V((0,0,.065*length)),base+side*.77+V((0,0,.065*length)),peak+V((0,0,.04*length)),end.lerp(peak,.22)+V((0,0,.04*length))],[[0,3,2],[2,3,1]],snow)
for i in range(21):
    fir(r.choice([-1,1])*R(5.2,11),R(1,23),R(5,12))
# Ruined wooden watch gate
for side in [-1,1]:
    u=side*3.86
    for v in [8,9.3]:
        box((u,v,0),(u,v,4.3),.25,wood)
        box((u,v,0),(u,v,.82),.43,rock)
        for z in [1.01,3.52,3.8]:box((u,v,z),(u,v,z+.12),.29,'303948')
    box((u,8,2.8),(u-1.22*side,8,4.05),.13,wood)
    for j in range(23):
        x=u+side*(.4+j*.34)
        h=R(1.7,2.8)
        beam((x,8,0),(x,8,h),.185,wood,7)
        beam((x,8,h),(x,8,h+.47),.185,'70605a',7,0)
    box((u,7.8,1.42),(u+side*7.7,7.8,1.42),.1,'504244')
    box((u,7.8,1.52),(u+side*7.7,7.8,1.52),.085,snow)
    for j in range(8):
        x=u+side*(.4+j*.34)
        beam((x,7.8,1.4),(x,7.6,1.4),.06,'253347')
    x=u-.69*side
    beam((x,8,3.8),(x,8,2.92),.027,wood)
    ball(x,8,2.68,.22,.21,.33,'ff7319')
    for z in [2.35,2.96]:beam((x,8,z),(x,8,z+.07),.13,wood)
    b.ops.object.light_add(type='POINT',location=(x,7.72,2.69))
    b.context.object.data.energy=55
    b.context.object.data.color=(1,.28,.05)
box((-5,8,4.12),(5,8,4.12),.21,wood)
for j in range(-38,39):
    x=j*.146
    z=4.2+.65*(abs(x)/5.55)**5
    for s in [-1,1]:
        beam((x,8.65,5.02),(x,8.65+s*1.52,z),.096,'222633')
        beam((x,8.65,5.12),(x,8.65+s*1.52,z+.1),R(.098,.134),snow)
box((-5.7,8.65,5.11),(5.7,8.65,5.11),.116,wood)
mount(-.87,-1.85,1.05,red=red,gold=gold,winter=True)
mount(1.65,11.3,.88,True,red,gold,True)
alternate=sys.argv[-2]=='pass'
if alternate:
    from encounter import encounter
    encounter()
def surface(m,s,col):
    nodes=m.node_tree.nodes
    def node(t):return nodes.new('ShaderNode'+t)
    def link(a,c):m.node_tree.links.new(a,c)
    geo=node('NewGeometry')
    tex=node('TexNoise')
    link(geo.outputs['Position'],tex.inputs['Vector'])
    tex.inputs['Scale'].default_value=1.8 if col in (snow,road,rock) else 6
    tex.inputs['Detail'].default_value=8
    tex.inputs['Roughness'].default_value=.68
    ramp=node('ValToRGB')
    link(tex.outputs['Fac'],ramp.inputs[0])
    for elem,fac,pos in zip(ramp.color_ramp.elements,[.27,1.28],[.28,.75]):
        elem.position=pos
        elem.color=tuple(fac*v for v in m.diffuse_color[:3])+(1,)
    link(ramp.outputs[0],s.inputs['Base Color'])
    bump=node('Bump')
    link(tex.outputs['Fac'],bump.inputs['Height'])
    bump.inputs['Strength'].default_value=.74
    bump.inputs['Distance'].default_value=.085 if col in (road,rock,snow) else .018
    link(bump.outputs[0],s.inputs['Normal'])
    if col=='35cade':
        s.inputs['Emission Color'].default_value=(.02,.68,1,1)
        s.inputs['Emission Strength'].default_value=1.6
    if col=='ff7319':
        s.inputs['Emission Color'].default_value=(1,.26,.02,1)
        s.inputs['Emission Strength'].default_value=4
    fog=node('MixShader')
    depth=node('CameraData')
    factor=node('MapRange')
    link(depth.outputs['View Distance'],factor.inputs[0])
    factor.inputs[1].default_value=12
    factor.inputs[2].default_value=73
    factor.inputs[4].default_value=.81
    sky=node('Emission')
    sky.inputs[0].default_value=(.41,.5,.75,1)
    link(factor.outputs[0],fog.inputs[0])
    link(s.outputs[0],fog.inputs[1])
    link(sky.outputs[0],fog.inputs[2])
    link(fog.outputs[0],m.node_tree.nodes.get('Material Output').inputs[0])
build(gold,surface)
b.ops.object.light_add(type='SUN',rotation=(1.03,-.57,.14))
sun=b.context.object
sun.data.energy=2.3
sun.data.angle=.13
sun.data.color=(1,.77,.6)
b.ops.object.camera_add(location=(-2,-14,6.85) if alternate else (1.2,-12.25,2.95))
cam=sc.camera=b.context.object
cam.rotation_euler=(V((0,2,1.47) if alternate else (0,2,2.35))-cam.location).to_track_quat('-Z','Y').to_euler()
cam.data.lens=30 if alternate else 34
sc.render.filepath=str(Path(sys.argv[-1]).resolve()/('metin2-pass.png' if alternate else 'metin2-winter.png'))
b.ops.render.render(write_still=True)

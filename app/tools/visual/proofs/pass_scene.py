import bpy as b, sys, random as r
from math import *
from mathutils import Vector as V
from pathlib import Path
r.seed(844)
R=r.uniform
b.ops.wm.read_factory_settings(use_empty=True)
sc=b.context.scene
sc.render.engine='CYCLES'
sc.cycles.samples=10
sc.cycles.max_bounces=2
sc.cycles.use_denoising=True
sc.render.resolution_x=960
sc.render.resolution_y=540
sc.render.resolution_percentage=100
sc.view_settings.view_transform='AgX'
sc.view_settings.look='AgX - Medium High Contrast'
sc.world=b.data.worlds.new("Haze")
sc.world.color=(.65,.78,.9)
sc.world.use_nodes=True
sc.world.node_tree.nodes.get('Background').inputs[0].default_value=(.51,.64,.84,1)
verts=[]; faces=[]; colors=[]
def add(points,polys,c):
    i=len(verts)
    verts.extend(points)
    for poly in polys:
        faces.append([i+j for j in poly])
        colors.append(c)
def beam(a,z,w,c,n=8,end=None):
    a=V(a); z=V(z)
    axis=(z-a).normalized()
    u=axis.orthogonal().normalized() if n!=4 else V((1,0,0))
    if n==4 and abs(axis.x)>.7:u=V((0,1,0))
    v=axis.cross(u).normalized()
    u=v.cross(axis)
    if n==4:u,v=u+v,v-u
    ring=[u*cos(2*pi*j/n)+v*sin(2*pi*j/n) for j in range(n)]
    add([p+q*d for p,d in [(a,w),(z,end if end!=None else w)] for q in ring],
        [[j,(j+1)%n,n+(j+1)%n,n+j] for j in range(n)]+[list(range(n))[::-1],list(range(n,2*n))],c)
def ball(x,y,z,a,h,t,c,n=8):
    pts=[]; polys=[]
    for i in range(6):
        s=pi*(i/5-.5)
        for j in range(n):
            angle=2*pi*j/n
            pts.append((x+a*cos(s)*cos(angle),y+h*cos(s)*sin(angle),z+t*sin(s)))
            if i:
                k=(i-1)*n+j; m=(i-1)*n+(j+1)%n
                polys.append([k,m,m+n,k+n])
    add(pts,polys,c)
def box(a,z,w,c):beam(a,z,w,c,4)
def pick(s):return r.choice(s.split())
# Horse, tack and rider
def mount(x,y,size,mule=False,red="a52e16",gold="ffc455",winter=False):
    def p(i,j,k):return V((x+size*(i*.87-j*.49),y+size*(i*.49+j*.87),size*k))
    def limb(a,z,w,c,e=None):beam(p(*a),p(*z),size*w,c,8,None if e is None else e*size)
    def oval(a,w,h,t,c):ball(*p(*a),size*w,size*h,size*t,c)
    hide='805037' if mule else '401e16'
    dark='1b1115'
    for i in (-1,1):
        for j in (-1,1):
            knee=(i*.78+j*.26,.21*j,.61+(i*j+1)*.12)
            foot=(i*.7+j*.57,.21*j,.11+(i*j+1)*.06)
            if winter:
                oval((i*.72,.19*j,1.18),.27,.218,.36,hide)
                oval(knee,.091,.102,.108,hide)
                limb((i*.65,.18*j,1.31),knee,.19,hide,.078)
                limb(foot,(foot[0],foot[1],foot[2]+.16),.087,'776759',.067)
            else:
                limb((i*.65,.18*j,1.31),knee,.17,hide,.1)
            limb(knee,foot,.097,dark,.065)
            oval(foot,.135,.102,.107,'16161a')
    for i in [-1,0,1]:oval((i*.57,0,1.27),.55,.43,.48,hide)
    if winter:
        for i in range(68):
            a=R(-.12,.12)
            b=R(-.1,.1)
            c=R(-.24,.15)
            col=pick('1b141b 281c20 433034')
            mid=(-1.28+a,b,1.27+c*.6)
            tip=(-1.65+a*2,b*1.68,.64+c)
            limb((-.84,b,1.52),mid,.029,col,.023)
            limb(mid,tip,.023,col,.013)
            limb(tip,(tip[0]-.21,b*1.72,.52+c),.013,col,.001)
        for i in range(60):
            t=R(0,1)
            p0=(.39+.6*t,R(-.2,.06),1.74+.69*t)
            p1=(p0[0]-.19,p0[1]*1.3,p0[2]+R(.01,.08))
            p2=(p1[0]-R(.08,.26),p1[1]*1.4,p1[2]-R(.06,.32))
            col=pick('21131c 36242a 1c1820')
            limb(p0,p1,.026,col,.034)
            limb(p1,p2,.035,col,.001)
    else:
        limb((-.82,0,1.49),(-1.5,-.05,.75),.18,dark,.075)
    limb((.65,0,1.34),(1.05,0,2.15),.42,hide,.21)
    limb((.43,0,1.58),(.97,0,2.27),.17,dark,.09)
    limb((1.05,0,2.14),(1.51,0,1.86),.25,hide,.14)
    for j in [-1,1]:
        limb((1,.11*j,2.26),(.94,.16*j,2.55 if not mule else 2.8),.07,hide,.01)
        oval((1.19,.196*j,2.15),.043,.038,.045,'090b0f')
        limb((1.36,.166*j,1.96),(.18,.16*j,1.9),.018,gold)
        limb((1.42,.155*j,2.04),(1.28,.157*j,1.82),.024,gold)
    oval((-.08,0,1.57),.57,.51,.21,red)
    if mule:
        for j in [-1,1]:oval((0,.38*j,1.45),.45,.29,.41,'be9750')
        return
    steel='2a364c' if winter else '214467'
    if winter:
        silver='95aac7'
        for side in (-1,1):
            # Layered faulds, spaulders and gilt crests
            for i in range(5):
                pos=(-.21,.34*side,2.31+i*.041)
                oval(pos,.24-i*.013,.237-i*.011,.091,silver if i%2 else steel)
                pos=(-.12,.309*side,1.66+i*.05)
                oval(pos,.32-i*.017,.17,.1,silver if i%2 else steel)
            for i in range(7):
                t=i/6
                limb((-.35+t*.25,.407*side,2.4),(-.54+.39*t,.65*side,2.63-.15*t),.072,silver,.004)
                oval((-.33+t*.39,.555*side,2.37),.026,.028,.028,gold)
            limb((-.35,.16*side,2.7),(-.57,.26*side,2.96),.065,gold,.004)
            limb((-.32,.18*side,2.75),(-.11,.16*side,2.62),.041,silver,.022)
            for k in range(4):
                z=1.15+.078*k
                limb((.06+.04*k,.52*side,z),(.11+.04*k,.52*side,z+.05),.13,silver,.121)
            for k in range(6):
                oval((-.52+.17*k,side*.468,1.52),.037,.023,.04,gold)
            limb((1.12,.206*side,2.19),(1.4,.15*side,1.94),.03,gold)
            limb((1.08,.22*side,2.31),(1.36,.18*side,2.06),.033,silver)
            limb((.39,.404*side,1.39),(.35,.34*side,.86),.045,'231821')
        for k in range(4):
            limb((-.19,0,2.05+k*.067),(-.21,0,2.081+k*.067),.299+k*.021,silver,.301+k*.021)
        for i in range(22):
            y1=R(-.15,.15)
            z=R(2.45,2.62)
            limb((-.36,0,2.55),(-.98,y1,z),.037,red)
            limb((-.98,y1,z),(-1.54+R(-.21,.21),y1*.86,z-.24),.036,red,.001)
        oval((-.24,0,2.77),.242,.234,.216,steel)
        oval((-.24,0,2.76),.251,.239,.054,gold)
        limb((-.24,0,2.93),(-.29,0,3.18),.079,silver,.001)
        for k in range(6):
            limb((.23+k*.052,-.61-k*.012,2.153+k*.036),(.25+k*.052,-.616-k*.012,2.173+k*.036),.119,steel,.119)
        limb((.84,-.72,2.47),(2.84,-1.45,2.95),.052,silver,.003)
    for j in [-1,1]:
        limb((-.1,.22*j,1.81),(.25,.49*j,1.47),.151,steel)
        limb((.25,.49*j,1.47),(.03,.52*j,1.04),.118,dark)
        limb((.03,.52*j,1.04),(.24,.52*j,1.05),.109,dark)
        oval((.22,.5*j,1.5),.14,.11,.14,gold)
    limb((-.12,0,1.7),(-.25,0,2.39),.235,steel,.356)
    limb((-.16,0,1.87),(-.18,0,1.96),.29,gold)
    for j in [-1,1]:
        oval((-.21,.31*j,2.36),.24,.23,.17,gold)
        oval((-.21,.31*j,2.42),.23,.23,.15,steel)
    oval((-.22,0,2.69),.19,.2,.24,'e0a57b')
    oval((-.25,0,2.77),.225,.222,.21,dark)
    if not winter:oval((-.32,0,3.01),.115,.11,.12,dark)
    if not winter:limb((-.2,0,2.53),(-1.27,.1,2.37),.11,red,.045)
    limb((-.21,.27,2.32),(.32,.23,1.96),.1,steel)
    limb((-.21,-.31,2.32),(.19,-.6,2.12),.137,steel)
    limb((.19,-.6,2.12),(.63,-.69,2.39),.102,gold)
    limb((.5,-.65,2.33),(1,-.77,2.51),.052,dark)
    limb((.86,-.72,2.31),(.74,-.72,2.64),.047,gold)
    limb((.82,-.72,2.48),(2.9,-1.48,2.96 if winter else 2.52),.093,'e5faff',.009)

def build(gold, surface=None):
    mesh=b.data.meshes.new("Waystation")
    mesh.from_pydata(verts,[],faces)
    obj=b.data.objects.new("Waystation",mesh)
    sc.collection.objects.link(obj)
    palette=list(dict.fromkeys(colors))
    for col in palette:
        m=b.data.materials.new(col)
        m.diffuse_color=tuple((int(col[k:k+2],16)/255)**2.2 for k in (0,2,4))+(1,)
        m.metallic=.55 if col in [gold,'e5faff','214467'] else 0
        m.roughness=.24 if m.metallic else .86
        m.use_nodes=True
        shader=m.node_tree.nodes.get('Principled BSDF')
        shader.inputs['Base Color'].default_value=m.diffuse_color
        shader.inputs['Metallic'].default_value=m.metallic
        shader.inputs['Roughness'].default_value=m.roughness
        if surface:surface(m,shader,col)
        mesh.materials.append(m)
    for poly,c in zip(mesh.polygons,colors):poly.material_index=palette.index(c)

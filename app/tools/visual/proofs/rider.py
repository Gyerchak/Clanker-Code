"""blender -b -t 8 -P rider.py -- output-directory"""
import sys
from pathlib import Path
sys.dont_write_bytecode=True
sys.path.insert(0,str(Path(__file__).parent))
from pass_scene import *
# Meadow, track and mountain ridges
for i in range(5):
    for j in range(-10,11):
        ball(j*(6+i),20+i*9,R(-2,1),R(4,10),6,R(5,12)+2*i,['668881','809e96','9ebbb8','b6cbcc','c6d6d4'][i],7)
for y in range(-10,23):
    for x in range(-17,17):
        s=3.9+.45*sin(y*.6)
        c='c99b60' if abs(x+.5)<s else '788338'
        add([(x,y,0),(x+1,y,0),(x+1,y+1,0),(x,y+1,0)],[[0,1,2,3]],c)
for i in range(14500):
    x=R(-11,11); y=R(-6,13)
    d=abs(x+R(-.7,.7))-3.9-.45*sin(y*.6)
    w=R(.02,.23)
    if d>0:
        c=pick('7d913b a5a844 5e742b 667834 8d9433')
        add([(x-w,y,0),(x+w,y,0),(x+w*.5,y+.12,R(.04,.31))],[[0,1,2]],c)
    else:
        c=pick('b38554 d6b378 e4c389 ba935d c3955d')
        add([(x-w,y,R(.001,.01)),(x+w,y,R(.001,.01)),(x+w*.6,y+w*.65,R(.001,.01))],[[0,1,2]],c)
for i in range(230):
    x=R(-10,10); y=R(-5,17)
    if abs(x)>4:
        size=R(.1,.8)
        ball(x,y,0,size,size*.8,size*.7,pick('706c58 808466 58614e 8b8269'))
def pine(x,y,s):
    beam((x,y,0),(x,y,s),s*.034,'523728',7,.04)
    for i in range(5):
        h=s*(.38+i*.12)
        for j in range(8):
            a=2*pi*j/8
            w=(1-i*.14)*s*R(.12,.22)
            beam((x+w*cos(a),y+w*sin(a),h),(x,y,h+s*.26),w*.63,pick('274937 426337 36583a 526b35'),6,.04)
for i in range(42):
    pine(r.choice([-1,1])*R(5.7,13),R(-2,18),R(3,9))
wood='54231a'; red='a52e16'; gold='ffc455'; tile='293943'
for side in [-1,1]:
    x=side*3.1
    for y in [4.5,6.3]:
        box((x,y,0),(x,y,4.7),.24,red)
        for z,w,h,c in [(0,.45,.6,'77726a'),(.6,.32,.18,wood),(3.5,.29,.12,gold),(3.7,.4,.6,wood)]:
            box((x,y,z),(x,y,z+h),w,c)
    for j in range(18):
        xx=side*(3.45+.49*j)
        box((xx,5.4,0),(xx,5.4,2.7),.25,'beb18a')
        box((xx,5.4,2.6),(xx,5.4,2.9),.33,tile)
        if j%5==0:box((xx,5.1,0),(xx,5.1,2.9),.16,wood)
    for y in [4.35,6.35]:
        xx=x*.73
        beam((xx,y,3.8),(xx,y,3),.028,wood)
        ball(xx,y,3,.25,.25,.38,'ff4916')
        for z in [2.65,3.33]:beam((xx,y,z),(xx,y,z+.08),.17,gold)
        beam((xx,y,2.69),(xx,y,2.32),.036,red)
for z,w,c in [(3.94,.18,red),(4.29,.21,wood),(4.55,.09,gold)]:
    box((-4.1,4.5,z),(4.1,4.5,z),w,c)
for side in [-1,1]:
    for j in range(-33,34):
        x=j*.145
        def roof(t):
            return (x,5.4+side*t*2.35,5.67-1.6*t+.51*t*t+.92*(abs(x)/4.78)**5*t)
        for step in range(5):
            beam(roof(step/5),roof((step+1)/5),.09,pick('354955 283843 31414c'),7)
        beam(roof(1),V(roof(1))+V((0,0,-.18)),.084,wood)
box((-5,5.4,5.67),(5,5.4,5.67),.13,tile)
for s in [-1,1]:
    beam((s*4.8,5.4,5.66),(s*5.25,5.4,6.1),.18,tile,6,.05)
mount(-.86,-1.55,1.13)
mount(1.05,6.8,.79,True)
for x,y in [(2.5,-.93),(3.55,2.15),(-3.52,1.1)]:
    c='49505a'
    ball(x,y,.62,.56,.28,.31,c)
    ball(x-.49,y,.91,.29,.255,.31,'64646a')
    ball(x-.72,y,.8,.21,.17,.13,c)
    for j in [-1,1]:
        beam((x-.39,y+j*.16,1.03),(x-.28,y+j*.19,1.4),.117,c,5,0)
        ball(x-.67,y+j*.17,.97,.05,.05,.046,'ff671a')
        for i in [-1,1]:
            beam((x+i*.32,y+j*.16,.61),(x+i*.45,y+j*.23,.02),.137,c,6,.06)
build(gold)
b.ops.object.light_add(type='SUN',rotation=(.45,-.58,-.34))
sun=b.context.object
sun.data.energy=4
sun.data.angle=.09
sun.data.color=(1,.9,.77)
b.ops.object.camera_add(location=(2.3,-12,6.6))
cam=sc.camera=b.context.object
cam.rotation_euler=(V((0,1.6,1.72))-cam.location).to_track_quat('-Z','Y').to_euler()
cam.data.lens=30
sc.render.filepath=str(Path(sys.argv[-1]).resolve()/'metin2.png')
b.ops.render.render(write_still=True)

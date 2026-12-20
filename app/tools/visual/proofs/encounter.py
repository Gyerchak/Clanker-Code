"""Extra geometry for winter.py -- pass OUTPUT."""
from pass_scene import *

def encounter():
    r.seed(444)
    # Snow leopards with slate scale coats and luminous quartz spines.
    for x,y,s in [(2.6,-1.35,1.08),(3.8,1.85,.99),(-3.78,2.52,.83),(.22,4.32,.81)]:
        stone='313c52'
        quartz='35cade'
        def p(a,h,z):return V((x+a*s,y+h*s,z*s))
        def orb(a,h,z,u,v,t,c):ball(*p(a,h,z),s*u,s*v,s*t,c,10)
        def limb(a,z,w,c,e):beam(p(*a),p(*z),w*s,c,7,e*s)
        orb(.08,0,.76,.76,.32,.32,stone)
        orb(-.39,0,.84,.42,.38,.48,'233044')
        orb(-.75,0,1.1,.35,.29,.315,stone)
        orb(-1.025,0,1,.22,.21,.157,'161d2e')
        limb((.63,0,.8),(1.12,-.1,.52),.12,stone,.075)
        limb((1.12,-.1,.52),(1.47,-.28,.72),.075,stone,.03)
        for j in [-1,1]:
            limb((-.67,.18*j,1.27),(-.49,.245*j,1.59),.13,stone,0)
            orb(-.98,.21*j,1.17,.071,.061,.037,quartz)
            limb((-1.06,.16*j,.98),(-1,.16*j,.78),.037,'cab984',0)
            for i in [-1,1]:
                a=(.47*i,.21*j,.78)
                knee=(.51*i+.16*j,.235*j,.37)
                foot=(.56*i+.18*j-.12,.235*j,.08)
                limb(a,knee,.18,stone,.09)
                limb(knee,foot,.096,'1d2231',.066)
                orb(*foot,.15,.1,.09,stone)
            for k in range(10):
                a=-.56+.097*k
                limb((a,.1*j,1.03),(a+.32,.37*j,1.58-.042*k),.105,quartz if k%3==0 else '375875',0)
    # Two-tier gate, geometric finials and cloth war standards
    for side in (-1,1):
        for j in range(-32,33):
            x=j*.138
            h=5.56+.7*(abs(x)/4.43)**5
            beam((x,8.65,6.42),(x,8.65+side*1.14,h),.086,'203042')
            beam((x,8.65,6.5),(x,8.65+side*1.14,h+.09),.08,'c2cada')
        box((-4,8.65,5.25),(4,8.65,5.25),.42,'893029')
        for x,y in [(side*4.2,3.8),(side*5,8)]:
            beam((x,y,0),(x,y,5.6),.072,'402728')
            beam((x,y,5.53),(x,y,5.95),.11,'d4b366',7,0)
            beam((x-.59,y,5.35),(x+.59,y,5.35),.059,'bfa078')
            def cloth(u,v):return (x+u*.049-.48+.15*sin(v*.43),y+.08*sin(.63*u+.29*v),5.31-.092*v)
            for u in range(20):
                for v in range(27):
                    radius=abs(u-9.5)+abs(v-11.5)
                    if v>24 and abs(u-10)<6:continue
                    color='e4b976' if u in (1,18) or v in (1,23) or radius in (6,7,2) else '9c1a28'
                    add([cloth(u,v),cloth(u+1,v),cloth(u+1,v+1),cloth(u,v+1)],[[0,1,2,3]],color)
    # Curved wake of the blade
    for i in range(26):
        t=i/25
        def arc(t):return (2.5+.55*sin(pi*t),-1.74+3.1*t,3.12-.3*t)
        beam(arc(t),arc(t+.04),.019*(1-t),'35cade',6,.018*(1-t))

"""python3 town.py OUTPUT"""
import random as r,sys
from pathlib import Path
from math import *
from PIL import Image,ImageDraw
import numpy as np
r.seed(845)
R=r.randint
im=Image.new('RGB',(960,540),'#575635')
d=ImageDraw.Draw(im)
def c(s):return '#'+r.choice(s.split())
def box(x,y,w,h,s):d.rectangle((x,y,x+w-1,y+h-1),c(s))
def oval(x,y,w,h,s):d.ellipse((x-w,y-h,x+w,y+h),c(s))
def ln(x,y,u,v,s,w=1):d.line((x,y,u,v),c(s),w)
def poly(a,s):d.polygon(a,c(s))
ink='302237'; edge='472f36'; oak='694139 765042 7e4f36';sun='ba8c52'
for i in range(43000):
    x=R(0,960); y=R(0,540)
    box(x,y,3,2,'707338 7f7b3b 465832 948449')
for y in range(0,541,6):
    for x in range(-10,960,12):
        u=x+(y//6)%2*6
        if abs(x-302-35*sin(y/63))<79 or abs(y-231+29*sin(x/87))<85 or y<165:
            oval(u,y,6,3,'80654c')
            oval(u+R(-1,1),y-1,R(4,6),2,'af8651 91714e b9935d 92704a a88453')
            ln(u-3,y-3,u+1,y-3,'b59665 ad8c5a')
for y in range(540):
    x=683+int(60*sin(y*.009))
    box(x,y,380,1,'27445a 294659 25435b')
    for i in range(14):box(R(x,960),y,R(2,12),1,'396072 2b5869 203850')
def quay(x,y,w,h):
    box(x-4,y,w+9,h+14,ink)
    for i in range(0,w,6):
        box(x+i,y,5,h,oak)
        ln(x+i,y,x+i,y+h,'94694e')
        for k in range(h//6):
            v=R(y,y+h);box(x+i+2,v,R(1,2),R(1,8),'62403b 8f694a 936147')
    for u in (x,x+w):
        box(u-2,y,4,h,'513638')
        for v in range(y,y+h+1,36):
            oval(u,v,6,5,ink);oval(u,v-3,5,4,sun);oval(u,v-3,3,2,oak)
    box(x,y+h,w,3,sun)
quay(586,-6,183,438)
quay(731,231,190,68)
quay(636,375,93,181)
def ferry(x,y,w,h):
    for i in range(-h,h):
        a=int(w*(1-(abs(i)/h)**1.92)**.71)+2
        box(x-a-3,y+i,2*a+6,1,ink)
        for j in range(2*a):
            box(x-a+j,y+i,1,1,'c19458' if j<3 or j>2*a-4 else '513638' if j%7==0 else oak)
    for i in [-1,1]:
        box(x-22,y+i*39,44,12,edge)
        box(x-21,y+i*39,42,7,sun)
        ln(x,y-106,x+i*(w-1),y+9,'dbc389')
        ln(x,y-76,x+i*(w-1),y+40,'b4a07d')
    box(x-3,y-110,7,125,ink);box(x-2,y-110,3,122,sun)
    box(x-47,y-62,94,5,edge)
    for i in range(10):
        box(x-43,y-61+i,86,1,'dcc699 b69e7c')
    poly([(x+2,y-108),(x+34,y-100),(x+1,y-90)],'983335')
ferry(845,130,28,63)
ferry(835,438,42,101)
def barrel(x,y):
    oval(x+3,y,11,5,'413337')
    for i in range(-8,9):
        u=round(8*(1-(i/18)**2))
        box(x-u,y+i-10,2*u+1,1,oak)
    for i in (-6,1,6):box(x-8,y+i-10,17,2,ink)
    oval(x,y-18,8,4,ink);oval(x,y-18,6,3,sun);oval(x,y-18,4,2,oak)
def house(x,y,w,depth,style):
    poly([(x,y),(x+w,y),(x+w+32,y-24),(x+w+34,y-depth-55),(x,y-depth)],'443638')
    box(x-2,y-depth,w+4,depth,ink)
    for j in range(depth//6):
        for i in range(w//12):
            u=x+i*12+4*(j%2);v=y-7-j*6
            box(u,v,11,5,'a67d56 b28c61 9e7958' if style else '807066 80655a 91735d')
            box(u,v,10,1,'c9a474')
    for u in range(x,x+w,32):
        box(u,y-depth,5,depth,edge);box(u+1,y-depth,1,depth,sun)
        ln(u,y-depth+18,u+27,y-depth,edge,4)
        ln(u,y-depth+18,u+27,y-depth,'9b6645')
    for j in range(0,depth,35):box(x,y-j-5,w,5,edge)
    for u in range(x+16,x+w-5,32):
        if abs(u-x-w//2)<21:continue
        for v in range(y-24,y-depth+6,-35):
            box(u-9,v-10,18,22,ink)
            for i in [-6,0]:
                box(u+i+1,v-8,4,15,'efb449 554456 7f5443')
                box(u+i+1,v-1,4,2,ink)
            box(u-11,v+10,22,3,'784036')
    u=x+w//2
    oval(u,y-32,15,14,ink);box(u-15,y-32,31,34,ink)
    for i in range(-11,12,4):box(u+i,y-32-int(sqrt(121-i*i)),3,31+int(sqrt(121-i*i)),oak)
    for j in (11,24):box(u-10,y-j,24,3,ink)
    for i in range(3):box(u-17-2*i,y+3*i,35+4*i,3,'977c68 64504d')
    # Gambrel roofs, alternating tile courses and lead flashing
    color=['514559 605769 746570','83463a 8f4a32 9f5739','a57644 af8857 c19455'][style]
    count=[18,14,10][style]
    for j in range(count):
        v=y-depth-(count-j)*5
        a=(count-j)*(2 if style==2 else 1)-9
        box(x+a-3,v,w-2*a+6,9,ink)
        for i in range(x+a,x+w-a-4,7):
            box(i,v,6,6,color);box(i+1,v+1,4,1,'bf9464' if style else '978385')
            box(i,v+4,6,1,edge)
    box(x-10,y-depth+1,w+20,4,ink)
    for u in range(x,x+w,14):box(u,y-depth+1,5,7,oak)
    for u in (x+24,x+w-28):
        v=y-depth-32
        box(u-11,v,23,26,edge)
        box(u-7,v+5,14,16,ink)
        for i in (-5,1):box(u+i,v+6,4,13,'cd9761')
        poly([(u-16,v+4),(u,v-14),(u+16,v+4)],ink)
        poly([(u-13,v+2),(u,v-11),(u+12,v+2)],'876348')
def tree(x,y,s):
    oval(x+7,y,s,10,'414329')
    for i in range(8):
        u=x+R(-11,10)
        ln(u,y,x,y-47,edge,4)
        ln(x,y-13,x+R(-31,30),y-R(40,57),oak,4)
    for i in range(120):
        u=x+R(-s,s);v=y-49+R(-s//2,s//2)
        oval(u,v,10,7,'322f2c 36392d 4b4630')
        for k in range(9):
            oval(u+R(-9,6),v-R(2,9),R(2,5),R(1,4),'5d612b 737332 8d7a39 534829')
            box(u+R(-8,4),v-R(4,11),3,1,'c8a254 978237')
def human(x,y,k):
    shade=['534768','913b35','4e6257','c39347','4c546b'][k]
    oval(x+3,y,11,4,'45353b')
    for j in [-1,1]:
        ln(x+j*2,y-15,x+j*4,y-2,ink,5)
        ln(x+j*2,y-15,x+j*4,y-3,oak,2)
        box(x+j*4-2,y-3,6,3,ink)
        ln(x+j*4,y-24,x+j*8,y-14,ink,5)
        ln(x+j*4,y-24,x+j*8,y-14,shade,3)
        oval(x+j*8,y-14,1,2,'d79764')
    for i in range(15):
        w=5+int(abs(i-7)/3)+(i//4 if k%2 else 0)
        box(x-w,y-25+i,w*2,1,ink)
        box(x-w+1,y-25+i,w*2-2,1,shade)
        box(x-w+2,y-25+i,2,1,'ad8964')
    box(x-6,y-18,12,2,edge);box(x,y-18,2,2,'fcc659')
    oval(x,y-29,5,6,ink);oval(x+1,y-29,4,4,'da9e74')
    box(x+2,y-30,1,2,ink)
    oval(x-1,y-33,5,3,['6a4230','bb8040','382831','703b29','878790'][k])
    if k==1:poly([(x-7,y-31),(x-4,y-40),(x+6,y-32)],shade)
    if k==4:
        ln(x+10,y-2,x+10,y-41,edge,2)
        poly([(x+7,y-38),(x+10,y-47),(x+13,y-38)],'b3ad9c')
house(-43,129,160,63,2)
house(103,155,128,86,0)
house(362,98,160,49,1)
house(478,151,144,74,2)
for i in range(14):barrel(R(622,709),R(75,151))
tree(49,169,36)
tree(351,125,27)
for x,y,k in [(252,141,1),(342,168,4),(564,196,3),(596,209,0),(718,274,4),(193,228,2),(248,314,0),(300,368,3),(523,246,1),(680,398,2),(258,453,4)]:human(x,y,k)
for i in range(12):barrel(R(508,581),R(297,349))
for i in range(10):tree(R(32,153),R(366,464),R(20,40))
house(373,481,176,98,1)
house(510,535,104,61,0)
house(25,563,176,65,2)
for x,y in [(367,502),(245,561),(30,459)]:tree(x,y,32)
for x,y in [(155,195),(414,224),(631,173)]:
    box(x,y,57,38,ink)
    for j in range(9):
        box(x+j*6,y,5,28,'883631' if j%2 else 'dec994')
        box(x+j*6,y+23,5,5,'5d3033' if j%2 else 'b49670')
    for i in range(42):oval(x+R(3,50),y+R(31,35),2,1,'cd7134 8d903e e3bc59')
# Guild fountain
for i in range(7):
    oval(307,249-i,52,25,'594446' if i%2 else '836451')
oval(307,242,47,21,'35505e')
for i in range(38):
    a=2*pi*i/38
    u=307+int(50*cos(a));v=242+int(23*sin(a))
    oval(u,v,5,3,'735456');oval(u,v-1,4,2,'a38873 b29878')
for i in range(60):
    box(R(277,337),R(232,253),4,1,'649995 4c7a86')
oval(307,240,15,7,'62504a')
box(301,198,13,43,'665054')
box(302,198,4,43,'b69a73')
oval(307,206,25,11,'765654')
oval(307,203,24,9,'b7a481')
oval(307,202,20,7,'47717b')
for i in range(3):
    u=288+i*19
    ln(u,209,u,244,'8fb4b2',2)
    oval(u,244,4,1,'a2c6b7')
oval(307,192,6,9,'bf9051')
raw=np.array(im,dtype=float)
raw+=np.random.default_rng(845).normal(0,6,(540,960,1))
Image.fromarray(np.uint8(raw.clip(0,255))).save(Path(sys.argv[1])/'margonem-town.png')

"""python3 pixels.py output-directory"""
from PIL import Image,ImageDraw
from pathlib import Path
import numpy as np,sys,random as r
from math import *
out=Path(sys.argv[1])
W,H=480,270
R=r.randint
def C(s):return '#'+r.choice(s.split())
def start(seed,color):
    global im,d,lights
    r.seed(seed)
    lights=[]
    im=Image.new('RGB',(W,H),'#'+color)
    d=ImageDraw.Draw(im)
def rect(x,y,w,h,c):d.rectangle((x,y,x+w-1,y+h-1),C(c))
def line(x,y,u,v,c,w=1):d.line((x,y,u,v),C(c),w)
def oval(x,y,w,h,c):d.ellipse((x-w,y-h,x+w,y+h),C(c))
def poly(points,c):d.polygon(points,C(c))
def glow(x,y,r,c):lights.append((x,y,r,c))
def save(name):
    data=np.array(im,dtype=float)
    y,x=np.mgrid[:H,:W]
    for u,v,r,c in lights:
        data+=np.exp(-((x-u)**2+(y-v)**2)/r**2)[:,:,None]*np.array(c)
    result=Image.fromarray(np.uint8(data.clip(0,255)))
    result.resize((960,540),Image.Resampling.NEAREST).save(out/(name+'.png'))
def figure(x,y,hat,coat):
    for j in [-3,1]:
        rect(x+j,y-4,3,5,'180f22')
        rect(x+j,y-4,2,3,'543750')
    rect(x-4,y-10,9,7,'190f20')
    rect(x-3,y-10,7,6,coat)
    rect(x-3,y-6,7,1,'773826')
    rect(x+1,y-6,2,1,'ffbe52')
    rect(x-4,y-16,9,7,'211420')
    rect(x-1,y-15,6,5,'dc844d')
    rect(x,y-14,5,3,'ffc18b')
    rect(x+2,y-14,1,2,'1b1624')
    rect(x-4,y-18,8,4,hat)
    rect(x-5,y-16,11,2,hat)
    rect(x-3,y-18,4,1,'ffbe72')
    rect(x-4,y-10,3,4,'804045')
    rect(x-3,y-8,2,2,'eea369')
def cavern():
    start(808,'0a0817')
    for j in range(46):
        for i in range(-1,37):
            x=i*14+7*(j%2); y=j*6
            rect(x,y,13,5,'1e1731 221a34 211730 19172a')
            rect(x+1,y,11,1,'302039 291e37')
            rect(x+R(1,9),y+R(1,4),3,1,'151329')
    for i in range(24):
        x=R(5,475); y=R(0,80)
        poly([(x-20,0),(x+18,0),(x,y+40)],'161129')
    # Broken gallery and bell tower
    for y in range(93,245,8):
        for i in range(8):
            x=272+i*10
            rect(x,y,10,8,'201928')
            rect(x,y,9,7,'533e4e 433648 644959')
            line(x,y,x+8,y,'805565')
    for x in [282,306,330]:
        rect(x,149,10,26,'201721')
        rect(x+2,151,6,21,'fe8335')
        rect(x+4,151,2,22,'994330')
        rect(x+1,158,8,2,'63343c')
        glow(x+4,156,15,[82,39,4])
    rect(282,94,60,44,'101022')
    for x in (272,341):
        rect(x,86,11,55,'4e2833')
        rect(x+2,87,2,52,'a45333')
        for y in [90,127,136]:rect(x-2,y,15,3,'c4723f')
    for y in range(48,89,4):
        w=int((y-48)*1.15)+3
        rect(312-w,y,2*w,5,'110e23')
        for x in range(312-w,312+w,6):
            rect(x,y,5,3,'38606c 254758 32556b')
    rect(311,38,2,12,'efa53a')
    rect(266,89,93,4,'7a4233')
    rect(274,136,77,3,'cf7646')
    rect(311,93,2,11,'c97842')
    oval(312,126,3,3,'d56d23')
    oval(312,114,10,10,'da752a')
    poly([(303,111),(321,111),(327,124),(297,124)],'d87927')
    rect(298,122,29,3,'ffbb48')
    rect(305,110,4,11,'ffbd48')
    rect(306,108,5,4,'ffe692')
    rect(316,111,4,10,'a84c22')
    glow(312,115,31,[62,30,7])
    for x in range(182,272,9):
        y=124+int(9*sin(pi*(x-182)/90))
        rect(x,y,8,4,'633438')
        rect(x,y,8,1,'d07b48')
        line(x,y-12,x+9,y-12+int(3*cos(pi*(x-182)/90)),'ac6c48')
        if x%3==2:rect(x,y-13,2,16,'8f4938')
    # Ground mass with a stepped outline and recessed rock seams
    def bank(x,y,w,h,top=True):
        rect(x,y,w,h,'080810')
        for i in range(int(w*h/27)):
            u=R(x,x+w-4); v=R(y,y+h-3)
            rect(u,v,R(1,4),2,'110e1a 171120 100c15')
        for u in range(x,x+w,4):
            v=(y if top else y+h-4)+R(-2,1)
            rect(u,v,4,4,'69435a 53324b 493044')
            rect(u,v+(0 if top else 3),4,1,'bd734f 976351 814555')
            rect(u,v+(4 if top else -3),3,3,'372439')
            if not top and R(0,4)==1:
                line(u,v+4,u,v+R(7,28),'423455')
    bed=[]
    for i in range(30):
        x=i*16
        bank(x,0,16,24+round(10*sin(i*.7))+R(0,2)*6,False)
        y=205+round(15*sin(i*.7))+R(0,2)*6
        bed.extend([y]*16)
        bank(x,y,16,270-y)
    for x,y,w,h in [(0,72,76,45),(0,106,38,113),(0,148,114,90),(82,132,62,45),(122,124,62,30),(376,143,104,96),(405,112,75,60),(435,74,45,68)]:
        bank(x,y,w,h)
    for x,y in [(51,70),(101,131),(129,123),(182,123),(389,142),(444,74),(269,92)]:
        rect(x,y-10,2,11,'8a4930')
        oval(x,y-12,2,3,'ff5114')
        rect(x,y-15,2,5,'ffe565')
        glow(x,y-12,24,[121,46,5])
        glow(x,y-12,8,[138,83,18])
    for x,y in [(64,147),(424,111)]:
        for i in range(7):
            a=x+R(-9,9); h=R(4,17)
            poly([(a-3,y),(a,y-h),(a+3,y)],'41d4db 22879f 5073be')
            line(a,y-h,a-1,y-3,'80f8fc')
        glow(x,y-6,18,[6,55,95])
    figure(161,123,'dc7329','2e91ac')
    rect(164,105,3,3,'fff9ae')
    line(162,115,176,99,'d88540',2)
    line(169,97,177,99,'bde4ed',2)
    line(177,99,180,105,'77abbf',2)
    glow(168,108,21,[28,13,4])
    # Flooded chamber and falling sluice
    floor=im.copy()
    for y in range(167,234):
        x=114
        line(x,y,375,y,'125695 103b70 135586')
        for i in range(9):
            u=R(153,359)
            rect(u,y,R(2,12),1,'2978a5 12528a 3683ab')
    for x in range(114,376):
        im.paste(floor.crop((x,bed[x]-2,x+1,H)),(x,bed[x]-2))
        y=166+int(1.7*sin(x*.21))
        rect(x,y,1,3,'5adcee 32a9dc')
    for i in range(145):
        x=R(187,203)
        y=R(136,165)
        line(x,y,x,y+R(1,8),'347db8 69daed adf9ff')
    glow(194,164,22,[14,50,80])
    for i in range(70):
        x=R(189,364); y=R(55,160)
        rect(x,y,1,1,'e8a96b 8895b6')
    save('terraria')
cavern()
def tree(x,y,s):
    oval(x,y-2,s+2,6,'344429')
    rect(x-3,y-20,7,21,'362733')
    rect(x-1,y-20,2,20,'72513a')
    for j in range(5):
        h=y-6-j*7
        w=s-j*2
        poly([(x-w,h-3),(x,h-17),(x+w,h-3),(x+1,h+1)],'182d29')
        for k in range(16):
            u=x+R(-w+2,w-2)
            v=h-3-int((1-abs(u-x)/w)*R(3,14))
            shade='244633 315235 3a5b32' if u>x else '507238 4a7035 3c653b'
            line(u,v,u+(-3 if u<x else 3),v+5,shade,3)
            line(u,v,u+(-2 if u<x else 2),v+2,'75913d 60853d' if u<x else '3f6736')
def house(x,y,w,blue=False):
    oval(x+w//2,y+2,w//2+6,7,'586038')
    rect(x,y-67,w,68,'402536')
    rect(x+2,y-35,w-4,32,'cca66e')
    for j in range(3):
        for i in range(w//7):
            rect(x+i*7,y-8+j*3,6,2,'86756a 625056 9c876b')
    for i in [2,w//2-10,w//2+9,w-5]:
        rect(x+i,y-35,4,30,'482935')
        rect(x+i,y-35,1,29,'936146')
    for i in [10,w-22]:
        rect(x+i,y-25,12,14,'4e3034')
        rect(x+i+2,y-24,8,11,'f28437')
        rect(x+i+3,y-23,6,6,'ffdb74')
        rect(x+i+5,y-24,2,12,'562e34')
        rect(x+i,y-19,12,2,'9a5533')
        rect(x+i-1,y-12,14,2,'704133')
        glow(x+i+6,y-19,9,[39,17,0])
    mid=x+w//2
    rect(mid-8,y-26,17,26,'3c222d')
    for i in range(4):rect(mid-6+i*3,y-23,2,22,'82462e a66537')
    rect(mid+4,y-13,2,2,'fff097')
    for j in range(3):rect(mid-10-j,y+j*2,21+2*j,2,'b39a79 837068')
    for j in range(11):
        u=x+6-j
        v=y-74+j*4
        rect(u-2,v,w-8+j*2,6,'312637')
        for i in range(0,w-12+j*2,6):
            rect(u+i,v,5,4,('48637a 547687 475969' if blue else 'ad4d2a b46134 993d2b'))
            rect(u+i,v,4,1,'83a0a2' if blue else 'de8847')
            rect(u+i,v+2,1,1,'997464')
    rect(x+4,y-76,w-7,3,'573539')
    rect(x+5,y-76,w-10,1,'ecad69')
    rect(x+12,y-84,11,26,'5a3d40')
    for j in range(7):
        rect(x+13,y-83+j*3,9,2,'987464 b98a68')
    rect(x+10,y-86,15,4,'442f35')
def village():
    start(845,'7a873e')
    for i in range(18000):
        x=R(0,W);y=R(0,H)
        line(x,y,x+1,y-R(0,2),'637b3b 8b993f 91a342 68843a a6ac47')
    def road(points,width):
        d.line(points,C('ad905a'),width,joint='curve')
        for (x,y),(a,b) in zip(points,points[1:]):
            for i in range(int(hypot(a-x,b-y)*width/10)):
                t=r.random()
                u=int(x+t*(a-x))+R(-width//2,width//2)
                v=int(y+t*(b-y))+R(-width//2,width//2)
                w=R(2,5)
                rect(u,v,w,2,'997957 c29964 b59363 a07b56 c49a62')
                rect(u,v,w-1,1,'d3b574 c5aa6d e3bd79')
    road([(0,110),(198,110),(243,150),(306,150),(350,182),(406,182)],34)
    road([(130,-5),(130,300)],39)
    road([(254,121),(248,155),(264,285)],23)
    for y in range(H):
        edge=380+round(10*sin(y*.055)+8*sin(y*.09))+R(0,3)
        line(edge,y,W,y,'284758 2c4b5c 294758')
        rect(edge-5,y,6,1,'5a573b 514a39')
        rect(edge-2,y,6,1,'578180 44696c')
        for i in range(4):rect(R(edge,480),y,R(2,10),1,'406975 325b68')
    for i in range(40):
        x=R(391,472);y=R(6,270)
        oval(x,y,3,1,'577b43')
        if i%5==1: rect(x-1,y-2,2,2,'ffa59a')
    for i in range(18):
        x=361+4*i
        rect(x,166,4,35,'473136')
        rect(x,166+R(-1,1),3,32,'93603e a07148 c18852')
        line(x,167,x,196,'cf9861')
    for y in (166,199):
        for x in (369,398,429):
            rect(x-2,y-8,5,10,'4f3231')
            oval(x,y-8,3,2,'c19259')
    # Moored ferry with a raised shutter and a guide rope.
    line(428,164,470,158,'ae8453')
    oval(467,181,13,35,'372833')
    oval(467,180,11,32,'b37a48')
    for y in range(154,209,4):
        rect(460,y,15,3,'684132 804932 975736')
    rect(457,169,21,24,'4a2c2d')
    for x in range(458,477,3):rect(x,171,2,20,'97623c b57947')
    line(458,171,476,190,'6e392d',2)
    for x in (429,472):
        rect(x,155,2,12,'391e22')
        rect(x-1,149,5,6,'ffab27')
        rect(x,149,2,4,'fff9ae')
        glow(x,152,14,[102,55,12])
    for y in (25,51,78):
        for x in range(285,367,21):tree(x+R(-5,5),y,R(12,17))
    house(16,87,78)
    house(169,89,87,True)
    for y in (103,130,146):
        for x in range(302,370,23):tree(x+R(-5,5),y,R(13,17))
    for x in (3,103,159,282):tree(x,78+R(-5,14),15)
    for x in [39,187]:
        rect(x,144,38,27,'563536')
        for i in range(7):
            u=x+i*6
            c='f6d69d' if i%2 else 'b5392f'
            rect(u,135,6,16,c)
            oval(u+2,151,3,3,c)
            rect(u,168,5,6,'986342')
        for i in range(30):oval(x+R(3,34),R(159,165),1,1,'ec7036 ffd746 9db03f')
    for x,y in [(107,135),(150,89),(249,125),(176,175),(84,102)]:
        oval(x,y,6,2,'74573d')
        figure(x,y,r.choice(['713939','4d292c','be783e']),r.choice(['4b6986','884031','436436']))
    for i in range(16):
        x=232+6*i;y=143+int(max(0,x-290)*.53)
        oval(x,y+(i%2)*4,2,1,'625449')
    figure(325,174,'603354','376079')
    rect(330,165,7,1,'613833')
    rect(334,166,4,5,'ffd341')
    glow(336,168,17,[116,65,6])
    for y in [219,243,268,292]:
        for x in [3,20,90,160,197,225,292,315,340,364]:
            tree(x+R(-5,5),y+R(-6,6),R(12,17))
    house(13,266,72,True)
    house(163,285,73)
    save('margonem')
village()

#pragma once

#include "renderer.hpp"
#include "world_logic.hpp"
#include <algorithm>
#include <cmath>
#include <string>
#include <vector>

namespace studio::office {

constexpr Color wall = 0x233440;
constexpr Color dark = 0x122432;
constexpr Color ink = 0x111d2a;
constexpr Color mint = 0x81e6bf;
constexpr Color peach = 0xffc994;
constexpr Color ivory = 0xf2eee3;

inline unsigned grain(int x, int y) {
  unsigned n = (static_cast<unsigned>(x) * 15731u) ^ (static_cast<unsigned>(y) * 789221u);
  n = (n << 13) ^ n;
  return (n * (n * n * 15731u + 789221u) + 1376312589u) >> 17;
}

// Snap rectangle edges rather than the width, so pixels stay joined at
// noninteger scales while the camera remains smooth.
struct Scene {
  Canvas& canvas;
  View viewport;
  Point top, origin;
  float zoom;
  float right() const { return top.x + viewport.w / zoom; }
  float bottom() const { return top.y + viewport.h / zoom; }
  float atX(float x) const { return std::round(origin.x + (x - top.x) * zoom); }
  float atY(float y) const { return std::round(origin.y + (y - top.y) * zoom); }
  void rect(float x, float y, float w, float h, Color color, float a = 1) {
    const auto left = atX(x), top = atY(y);
    const auto right = atX(x + w), bottom = atY(y + h);
    if (left < viewport.x + viewport.w && right > viewport.x && top < viewport.y + viewport.h &&
        bottom > viewport.y && right > left && bottom > top)
      canvas.rect(left, top, right - left, bottom - top, color, a);
  }
  void center(Point p, float height, float width, std::string_view value, Color color) {
    const float limit=width*zoom;
    float px=height*zoom;
    auto line=canvas.measure(px,value);
    if (line>limit && height>7) {
      px=std::max(7*zoom,px*limit/line);
      line=canvas.measure(px,value);
    }
    const float top=atY(p.y)+(height*zoom-px)/2;
    if (line<=limit) {
      canvas.text(atX(p.x)-line/2,top,px,value,color,limit);
      return;
    }
    const auto tail=canvas.measure(px,"…");
    canvas.text(atX(p.x)-limit/2,top,px,value,color,limit-tail);
    canvas.text(atX(p.x)+limit/2-tail,top,px,"…",color,tail);
  }
};

inline void plant(Scene& s, float x, float y, unsigned variation, bool small = false) {
  const float u = small ? .65F : 1.F;
  const auto box = [&](float dx,float dy,float w,float h,Color c) { s.rect(x+dx*u,y+dy*u,w*u,h*u,c); };
  box(-7,1,16,3,ink);
  const Color pot = variation%2 ? 0xb1857d : 0x7d9d9d;
  box(-4,-5,9,7,pot);
  box(-3,1,7,2,0x566367);
  box(-5,-6,11,2,variation%2 ? 0xd8a38e : 0xa2c2b9);
  box(0,-20,2,14,0x4f896c);
  box(-2,-22,3,6,0xb6d890);
  box(variation%2 ? 2 : 1,-19,4,3,0x90ba85);
  box(-7,-16,7,3,0x79a57e);
  box(-9,-18,5,3,0xa1c18d);
  box(2,-14,8,2,0x609978);
  box(7,-16,4,3,0x9aca92);
  box(-5,-11,5,2,0x73ad7f);
  box(2,-11,4,2,0x75b288);
  if (variation%3) {
    const Color bloom = variation%2 ? 0xf1a898 : 0xf0cd88;
    box(-1,-23,3,2,bloom);
    box(9,-17,2,2,bloom);
  }
}

inline void windows(Scene& s, const Floor& floor) {
  s.rect(9,8,floor.width()-18,39,0x2d3e51);
  s.rect(9,10,floor.width()-18,2,0x738b99);
  s.rect(9,43,floor.width()-18,4,0x171f30);
  const int first = std::max(0, static_cast<int>((s.top.x - 12) / 100) - 1);
  for (int i = first; i * 100 + 16 < floor.width() - 13 && i * 100 < s.right() + 16; ++i) {
    const float x = 26.F + i * 100;
    const auto w = std::min(69.F,floor.width()-12-x);
    if (w < 7) continue;
    s.rect(x-2,14,w+4,25,0x172636);
    s.rect(x,16,w,21,0x365877);
    s.rect(x,25,w,12,0x466481);
    s.rect(x,33,w,4,0x646e8a);
    for (int block=0; block<7 && block*9+4 < w; ++block) {
      const auto high = 3 + grain(i,block)%9;
      const float b=x+block*9+2;
      s.rect(b,37-high,7,high,0x283a56);
      if (high > 6) s.rect(b+2,37-high+2,2,1,0xc5aaa0);
    }
    s.rect(x+w/2,16,2,21,0x26374a);
    s.rect(x+w-16,17,7,1,0x78969f);
    s.rect(x+w-22,19,6,1,0x6a8c94);
    s.rect(x-3,38,w+6,3,0x6d8592);
    if (x + 90 < floor.width()-12) {
      s.rect(x+77,19,12,16,0x172b3b);
      s.rect(x+78,20,10,14,0x72808c);
      s.rect(x+80,22,6,10,i%2 ? 0xc98e85 : 0x9dc196);
      s.rect(x+81,24,4,1,0x374858);
      s.rect(x+81,27,3,1,0xe5d5ba);
      s.rect(x+81,29,4,1,0x536773);
    }
  }
}

inline void lift(Scene& s, float pulse) {
  s.rect(14,48,42,19,0x223844);
  s.rect(18,49,32,14,0x4d656d);
  s.rect(21,51,12,10,0x92a6a7);
  s.rect(35,51,12,10,0x7d969c);
  s.rect(34,50,1,12,0x354752);
  s.rect(21,51,26,2,0xb0c3bd);
  s.rect(18,63,32,2,0xa1aead);
  s.rect(16,54,1,4,mint);
  s.rect(22,70,25,6,0x354b53);
  s.rect(22,71,25,1,0x58777a);
  if (pulse > 0) s.rect(21,64,26,1,mint,pulse);
}

inline void lobby(Scene& s) {
  const auto x=lobbyComputer.x,y=lobbyComputer.y;
  s.rect(x-28,y+4,56,11,0x293d48);
  s.rect(x-17,y-5,34,11,0x40576b);
  s.rect(x-16,y-6,32,2,0xb5bda9);
  s.rect(x-11,y-15,22,10,0x243945);
  s.rect(x-10,y-14,20,7,0x526d7d);
  s.rect(x-9,y-13,18,5,0xa2d4b8);
  s.rect(x-6,y-12,7,1,0x38594d);
  s.rect(x-3,y-10,9,1,0x668779);
  s.rect(x-2,y-5,5,2,0x263346);
  s.rect(x-7,y-3,14,2,0x9caea9);
  s.rect(x-20,y-25,40,9,0x182b39);
  s.center({x,y-24},6.6F,36,"Main PC",ivory);
}

// Keep floor joints continuous under the aisles. Stencilled chevrons and
// flush service covers indicate the circulation lanes without partitions.
inline void hallFloor(Scene& s,const Floor& floor,unsigned style) {
  const float width=floor.width(),height=floor.height();
  const float axis=floor.center(floor.columns/2).x;
  constexpr Color accents[]={0x6eccbc,0x88b6df,0xe1aa81,0xa69bde,0x95c998};
  const auto accent=accents[style%5];
  s.rect(6,7,width-12,height-12,dark);
  s.rect(12,46,width-24,height-58,0x2d414e);
  for(int j=std::max(1,int(s.top.y/48)); j*48<height-12 && j*48<s.bottom(); ++j){
    const int offset=j%2 ? 40 : 0;
    for(int i=std::max(0,int((s.top.x-12+offset)/80)); i*80+12-offset<std::min(width-12,s.right()); ++i){
      const float x=12+i*80-offset,y=j*48,l=std::max(12.f,x);
      const float w=std::min(x+79,width-12)-l,h=std::min(47.f,height-y-12);
      constexpr Color slabs[]={0x334955,0x344a56,0x324855,0x344955};
      const unsigned variant=grain(i,j);
      s.rect(l,y,w,h,slabs[variant%4]);
      s.rect(l,y,w,1,0x3c535f);
      if(w<30 || h<15)continue;
      for(float bolt:{l+3,l+w-5})s.rect(bolt,y+3,2,1,0x233d48);
      if(variant%3==0){
        s.rect(l+8,y+9,6+variant%13,1,0x425963,.65f);
        s.rect(l+6,y+11,5,1,0x425963,.65f);
      }
    }
  }
  for(int side:{-1,1}){
    const float x=axis+side*pitchX/2;
    const float wallX=side<0?6:width-12;
    s.rect(wallX,46,6,height-52,0x506775);
    s.rect(wallX+2,46,2,height-52,0x233440);
    for(int row=std::max(0,floor.row(s.top.y)-1);row<floor.rows;++row){
      const auto y=firstY+pitchY*row;
      if(y>s.bottom()+70)break;
      s.rect(wallX-2,y-46,10,52,ink);
      s.rect(wallX,y-43,6,45,0x627889);
      s.rect(wallX+2,y-38,2,35,accent);
      for(int dy:{0,6})for(int sign:{-1,1})for(int n=0;n<4;++n)
        s.rect(x+sign*(n*2)-1,y+51+dy+n,3,2,accent,.75f);
      // Recessed grilles alternate sides along the marked routes.
      if((row%2==0)==(side<0)){
        s.rect(x-12,y-18,24,12,0x435b68);
        s.rect(x-12,y-19,24,12,0x273b49);
        for(int i=-9;i<=9;i+=3)s.rect(x+i,y-17,1,8,0x506573);
      }
    }
    s.rect(axis+side*53-3,height-19,6,12,peach);
    s.rect(side<0?12:axis+57,height-12,width/2-70,4,0x617786);
  }
  windows(s,floor);
  s.rect(axis-50,height-12,100,4,peach);
  for(int i=-5;i<=5;++i)for(int j=0;j<4;++j)
    s.rect(axis+8*i+j-3,height-17-j,4,1,peach,.64f);
}

// A continuous worktop joins the three seats. Only the entrance carries
// the project sign and terminal. Empty slots have no furniture or walls.
inline void bench(Scene& s,Point p,bool lead,bool lounge) {
  const auto x=p.x,y=p.y;
  s.rect(x-66,y-10,134,21,ink,.42f);
  if(lead) {
    s.rect(x-65,y-10,130,16,0x274551);
    s.rect(x-65,y+5,130,2,peach);
    s.rect(x-27,y-11,54,18,0x395967);
    for(int side:{-1,1}){
      s.rect(x+side*62-3,y-17,6,20,ink);
      s.rect(x+side*62-2,y-16,4,18,0xb38a62);
      s.rect(x+side*62-2,y-16,4,4,peach);
    }
  } else if(lounge) {
    // Oak tables in the break area have no power strip or monitors.
    s.rect(x-65,y-10,130,17,ink);
    s.rect(x-64,y-9,128,14,0x815b4b);
    for(int row=0;row<3;++row){
      s.rect(x-64,y-9+row*4,128,3,0xba8961);
      s.rect(x-63,y-9+row*4,126,1,0xd4a379);
    }
    for(int side:{-1,1})s.rect(x+side*58-2,y+5,5,4,0x583f3b);
  } else {
    // Shared plinth, brushed top and a single power strip along the edge.
    s.rect(x-66,y-10,132,17,ink);
    s.rect(x-65,y-9,130,10,0x657d84);
    s.rect(x-65,y-9,130,2,0xb0b9a8);
    s.rect(x-65,y+1,130,4,0x3e5967);
    s.rect(x-65,y+1,130,1,0x73999c);
    for(int side:{-1,1}){
      s.rect(x+side*62-3,y+1,6,6,0x263b4b);
      s.rect(x+side*62-2,y+2,4,1,mint);
      for(int n=-2;n<=2;++n)s.rect(x+side*23+n*2,y+3,1,2,ink);
    }
  }
}

inline void flooring(Scene& scene, const Floor& floor) {
  auto& s = scene;
  s.rect(7,7,floor.width()-14,floor.height()-14,wall);
  s.rect(10,46,floor.width()-20,floor.height()-55,0x243546);
  s.rect(13,48,floor.width()-26,floor.height()-60,0x293d4b);
  const int beginY = std::max(48, static_cast<int>(s.top.y / 12) * 12);
  for (int y = beginY; y < floor.height()-13 && y < s.bottom(); y += 12) {
    const int first = std::max(0,static_cast<int>(s.top.x / 34) - 1);
    for (int index = first; index * 34 < floor.width() && index*34 < s.right()+34; ++index) {
      const float x = index * 34 + (y / 12 % 2 ? 15 : -2);
      const auto l = std::max(x,14.F);
      const auto r = std::min(x+33,floor.width()-14);
      if (r <= l) continue;
      const Color boards[] = {0x344653,0x374957,0x304350,0x384c57,0x374755};
      const unsigned variant = grain(index,y);
      const auto h = std::min(11.F,floor.height()-13-y);
      s.rect(l,y,r-l,h,boards[variant % 5]);
      if ((variant & 7) < 3 && r-l>18)
        s.rect(l+4,y+3,5+(variant%11),1,0x465964,.55F);
    }
  }
  // Light rugs and two-tone edges mark actual, unobstructed aisles.
  const int firstRow = std::max(0, floor.row(s.top.y)-2);
  for (int row = firstRow; row < floor.rows; ++row) {
    const float y = firstY + row * pitchY + 48;
    if (y > s.bottom()) break;
    s.rect(15,y,floor.width()-30,21,0x29414a);
    s.rect(15,y+1,floor.width()-30,1,0x547573);
    s.rect(15,y+19,floor.width()-30,1,0x3e6060);
    for (int col = 0; col <= floor.columns; ++col) {
      const float x = firstX + (col-.5F)*pitchX;
      s.rect(x-3,y+9,6,2,0x6b8f89,.85F);
      s.rect(x-2,y+7,4,1,mint,.32F);
    }
  }
  windows(s, floor);
  lift(s, 0);
  if (!floor.expanded) lobby(s);
  plant(s, 104, 60, 1);
  plant(s, 11, firstY+22, 5);
  plant(s, floor.width()-12, firstY+18, 7);
  plant(s, floor.width()-20, 54, 2);
}

inline void roomShell(Scene& s, Point p, unsigned style, Color mark, bool focus) {
  constexpr Color tiles[] = {0x344653,0x414459,0x3e4d44,0x4d464d,0x3b4e60};
  constexpr Color wallCaps[] = {0x708d96,0x90869e,0x829c84,0x9e8581,0x778da7};
  const auto tile=tiles[style%5], cap=wallCaps[style%5];
  const float x=p.x,y=p.y, left=x-roomHalf,right=x+roomHalf, top=y-roomBack,bottom=y+roomFront;
  s.rect(left-2,top+1,roomHalf*2+5,roomBack+roomFront+4,ink,.65F);
  s.rect(left,top,roomHalf*2,roomBack+roomFront,tile);
  for (int row=0; row<6; ++row) {
    const auto at=top+9+row*16;
    s.rect(left+5,at,roomHalf*2-10,1,cap,.18F);
    for (int col=0; col<4; ++col)
      s.rect(left+10+col*28+(row%2)*6,at+1,1,15,cap,.12F);
  }
  s.rect(left+11,y-34,roomHalf*2-22,53,cap,.09F);
  s.rect(left+11,y-34,roomHalf*2-22,1,cap,.42F);
  s.rect(left,top,roomHalf*2,wallDepth+3,cap);
  s.rect(left,top+6,roomHalf*2,2,ink,.5F);
  s.rect(left,top,wallDepth,bottom-top,cap);
  s.rect(right-wallDepth,top,wallDepth,bottom-top,cap);
  s.rect(left+wallDepth,top+8,2,bottom-top-8,ink,.32F);
  s.rect(right-wallDepth-2,top+8,2,bottom-top-8,ink,.32F);
  s.rect(left,bottom-4,roomHalf-doorHalf,4,cap);
  s.rect(x+doorHalf,bottom-4,roomHalf-doorHalf,4,cap);
  s.rect(x-doorHalf,bottom-2,doorHalf*2,4,0x455b67);
  s.rect(x-doorHalf,bottom-3,doorHalf*2,1,focus?mark:cap);
  s.rect(x-doorHalf-2,bottom-7,2,7,focus?mark:cap);
  s.rect(x+doorHalf,bottom-7,2,7,focus?mark:cap);
  s.rect(left+2,top+1,roomHalf*2-4,1,ivory,.23F);
  plant(s,left+10,top+20,style%7,true);
}

inline void lounge(Scene& s, Point p, int style) {
  const auto X=p.x, Y=p.y;
  s.rect(X-32,Y-27,64,33,0x233746);
  s.rect(X-30,Y-24,60,30,style==1?0x4e5056:0x42545b);
  s.rect(X-28,Y-22,56,26,style==1?0x665d62:0x4e6a70);
  s.rect(X-27,Y-21,54,24,0x1d2c3c,.24F);
  if (style%4 == 0) {
    // Upholstered window seats with a low table.
    s.rect(X-26,Y-19,25,16,0x3c364f);
    s.rect(X-24,Y-22,22,10,0x907699);
    s.rect(X-22,Y-19,17,6,0xbe92ab);
    s.rect(X-24,Y-12,22,5,0xa9819d);
    s.rect(X+7,Y-14,18,11,0x9e8771);
    s.rect(X+7,Y-4,18,3,0x5e594f);
    s.rect(X+11,Y-12,6,4,0xb9c9b7);
    s.rect(X+20,Y-12,3,3,0xeeb797);
  } else if (style%4 == 1) {
    // A compact library and warm reading lamp.
    s.rect(X-25,Y-25,33,24,0x473b3f);
    s.rect(X-24,Y-25,32,2,0x9a7f69);
    for (int row=0;row<2;++row) for (int i=0;i<7;++i) {
      const Color books[]={0xce9b85,0x9dbaa3,0x879baa,0xb694a0,0x7e9f94,0xbaa999,0xb78b7e};
      s.rect(X-22+i*4,Y-21+row*9,3,(i+row)%3==0?4:6,books[(i+style)%7]);
    }
    s.rect(X-24,Y-15,32,2,0x997d64);
    s.rect(X-24,Y-6,32,2,0x997d64);
    s.rect(X+13,Y-5,13,5,0x705457);
    s.rect(X+18,Y-19,2,14,0xb9a296);
    s.rect(X+14,Y-22,10,6,peach);
    s.rect(X+10,Y-17,17,9,peach,.14F);
  } else if (style%4 == 2) {
    // Quiet server stack. Its LEDs are props, never a fake live worker.
    for (int i=0;i<3;i++) {
      const auto x=X-25+i*12;
      s.rect(x,Y-24,11,23,0x1d2b3c);
      s.rect(x+1,Y-23,9,3,0x5e7583);
      for (int j=0;j<4;j++) {
        s.rect(x+2,Y-18+j*4,7,2,0x526576);
        s.rect(x+7,Y-18+j*4,1,1,j%2==0?mint:0xd9b5b4);
      }
    }
    plant(s,X+21,Y-1,style);
  } else {
    s.rect(X-25,Y-8,48,7,0x777363);
    s.rect(X-23,Y-11,43,4,0x9a9179);
    plant(s,X-14,Y-10,style);
    plant(s,X+3,Y-11,style+1);
    plant(s,X+16,Y-11,style,true);
  }
}

inline void worker(Scene& s, Point p, bool working, float clock, Color shell, Color eye) {
  const auto x=p.x,y=p.y+13;
  const auto tap = working ? (static_cast<int>(clock*6.F)&1 ? 2 : -1) : 0;
  s.rect(x-7,y,15,3,ink,.65F);
  s.rect(x-5,y-4,11,6,0x304355);
  s.rect(x-3,y-9,7,9,shell);
  s.rect(x-2,y-7,5,2,0x546a76);
  s.rect(x-7,y-7+tap,3,5,shell);
  s.rect(x+5,y-6-tap,3,5,shell);
  s.rect(x-5,y-18,11,11,0x182a3d);
  s.rect(x-4,y-19,9,2,shell);
  s.rect(x-6,y-17,13,8,shell);
  s.rect(x-4,y-16,9,4,0x20364d);
  s.rect(x-3,y-15,2,2,eye);
  s.rect(x+2,y-15,2,2,eye);
  s.rect(x-1,y-11,4,1,0x596c78);
  s.rect(x+2,y-22,1,3,shell);
  s.rect(x+1,y-23,3,1,eye);
}

inline void player(Scene& s, Point p, Point heading, int face, bool moving, float clock) {
  const auto x=p.x,y=p.y;
  const int gait = moving ? (static_cast<int>(clock*10.F) & 1 ? 2 : -2) : 0;
  s.rect(x-10,y+3,21,3,0x172234,.86F);
  s.rect(x-8,y+6,17,1,0xb8dbcb,.67F);
  s.rect(x-11,y+4,3,1,0xb8dbcb,.67F);
  s.rect(x+9,y+4,3,1,0xb8dbcb,.67F);
  if (heading.x!=0) {
    const auto a=x+heading.x*12;
    s.rect(a+(heading.x<0?-2:0),y+3,3,2,ivory);
    s.rect(a+heading.x*2,y+2,1,4,ivory);
  } else {
    const auto a=y+(heading.y>0?9:-9);
    s.rect(x+8,a,5,1,ivory);
    s.rect(x+9,a+heading.y,3,1,ivory);
    s.rect(x+10,a+heading.y*2,1,1,ivory);
  }

  s.rect(x-4,y-5,8,6,0x273753);
  s.rect(x-4,y-2-gait*.5F,3,5,0x526993);
  s.rect(x+1,y-2+gait*.5F,3,5,0x647e9c);
  s.rect(x-5,y+2-gait*.5F,4,2,0x202c42);
  s.rect(x+1,y+2+gait*.5F,4,2,0x202c42);
  s.rect(x-5,y+3-gait*.5F,3,1,0xb2c9c1);
  s.rect(x+2,y+3+gait*.5F,3,1,0xb2c9c1);
  s.rect(x-6,y-11,13,9,0x243b53);
  s.rect(x-5,y-10,11,7,0x496a8b);
  s.rect(x-2,y-8,4,4,0x687d96);
  s.rect(x-8,y-9+gait,3,5,0x465d83);
  s.rect(x+6,y-9-gait,3,5,0x465d83);
  s.rect(x-8,y-5+gait,2,2,0xd4bbb0);
  s.rect(x+7,y-5-gait,2,2,0xd4bbb0);
  s.rect(x-5,y-20,11,9,0x1d2b42);
  s.rect(x-4,y-21,9,2,0xb9c9b3);
  s.rect(x-6,y-19,13,3,0x8eb4b6);
  s.rect(x-4,y-15,10,4,0x315572);
  s.rect(x+(face<0?-3:2),y-15,3,2,0xe0f3cb);
  s.rect(x-5,y-11,11,3,0xf2a275);
  s.rect(x-4,y-11,9,1,peach);
  const auto tail=x+(face<0?5:-9);
  s.rect(tail,y-9+gait*.5F,5,2,0xea8373);
  s.rect(tail+(face<0?3:-1),y-8+gait*.5F,3,1,0xcc6e66);
}

inline void projectTerminal(Scene& s, Point p) {
  const auto screen=projectComputer(p);
  s.rect(screen.x-10,screen.y-10,20,20,ink);
  s.rect(screen.x-8,screen.y-9,16,10,0x758f9a);
  s.rect(screen.x-7,screen.y-8,14,7,0xa1caba);
  s.rect(screen.x-5,screen.y-6,6,1,0x436d69);
  s.rect(screen.x-5,screen.y-4,9,1,0x607d78);
  s.rect(screen.x-2,screen.y+1,4,1,0x758f9a);
  s.center({screen.x,screen.y+2},7.5F,18,"PC",ivory);
}

inline void sideTable(Scene& s, Point p, unsigned style) {
  const float x=p.x,y=p.y+13;
  s.rect(x-15,y,30,6,ink,.55F);
  s.rect(x-13,y-8,26,10,0x645756);
  s.rect(x-14,y-10,28,8,0x93786b);
  s.rect(x-14,y-10,28,1,0xbfa48c);
  if (style%2) plant(s,x,y-6,style,true);
  else {
    s.rect(x-8,y-10,12,6,0xc5827b);
    s.rect(x-7,y-9,11,2,ivory);
    s.rect(x-4,y-13,11,6,0x5c8791);
    s.rect(x-3,y-12,9,2,ivory);
  }
}

// Keep the identifying suffix when a worker name is too long for a
// badge. Do not split UTF-8 code points. The rail carries the full name.
inline std::string badgeName(std::string_view name) {
  const auto next=[](std::string_view s,std::size_t n) {
    while(n-- && !s.empty()) {
      s.remove_prefix(1);
      while(!s.empty() && (static_cast<unsigned char>(s.front())&0xc0)==0x80)s.remove_prefix(1);
    }
    return s;
  };
  if(next(name,7).empty())return std::string(name);
  const auto last=name.find_last_not_of("0123456789");
  if(last!=name.npos && last>0 && last+1<name.size() && name[last]==' ' && next(name,8).empty())
    return std::string(name.substr(0,last))+std::string(name.substr(last+1));
  auto tail=name.size();
  for(int n=0;n<3 && tail;++n) {
    --tail;
    while(tail && (static_cast<unsigned char>(name[tail])&0xc0)==0x80)--tail;
  }
  return std::string(name.substr(0,name.size()-next(name,3).size()))+"…"+std::string(name.substr(tail));
}

inline void station(Scene& s, Point p, std::string_view name, std::string_view status,
                    bool lead, Color mark, bool running, float clock, unsigned style, bool hall, bool lounge) {
  const float x=p.x,y=p.y;
  const float phase=clock+static_cast<float>(style%11)*.37F;
  const bool tap=running && (static_cast<int>(phase*6.F)&1);
  constexpr Color shells[] = {0x87b0bf,0xc995a4,0xa0b984,0xbe9ebc,0xa0accb};
  if(hall && !lead){
    s.rect(x-20,y-32,40,21,ink);
    s.rect(x-18,y-32,36,1,mark);
    s.center({x,y-31},8.5f,39,badgeName(name),ivory);
    s.center({x,y-21},8,36,status,mark);
  } else {
    s.rect(x-22,y-32,44,21,ink);
    s.rect(x-22,y-32,44,1,lead?peach:mark);
    s.center({x,y-31},8.3F,45,name,lead?peach:ivory);
    s.center({x,y-21},8,42,lead?"LEAD":status,lead?peach:mark);
  }

  if (lead) {
    // A brass badge, long coat and two visible boots distinguish the standing lead.
    s.rect(x-15,y+17,30,4,ink,.65F);
    s.rect(x-14,y+16,28,2,peach,.45F);
    for (int leg : {-5,2}) {
      s.rect(x+leg,y+9,4,8,0x243448);
      s.rect(x+leg-1,y+16,6,3,ink);
      s.rect(x+leg-1,y+16,5,1,ivory);
    }
    worker(s,p,running,phase,peach,ivory);
    s.rect(x-6,y+5,13,9,0x28586a);
    s.rect(x-5,y+5,11,2,0x44978e);
    s.rect(x,y+5,1,9,peach);
    s.rect(x+2,y+7,2,2,peach);
    if(running){
      s.rect(x+5,y+5,8,10,ink);
      s.rect(x+6,y+6,6,7,mint);
      s.rect(x+7,y+7,4,1,0x315572);
      s.rect(x+7,y+9,3,1,0x315572);
      s.rect(x+3,y+(tap?10:7),5,3,peach);
    }else{
      s.rect(x+8,y+1,2,6,peach);
      s.rect(x+9,y,3,2,ivory);
    }
    return;
  }

  // Chair wings remain visible behind the operator and the desk.
  s.rect(x-11,y-3,23,17,ink);
  s.rect(x-10,y-2,21,13,0x536279);
  s.rect(x-9,y,19,10,0x344256);
  worker(s,{x,y-(tap?1.F:0.F)},running,phase,shells[style%5],mark);
  if(lounge){
    // A mug and a folded paper leave the seated worker unobstructed.
    s.rect(x-13,y+13,7,5,ivory);
    s.rect(x-12,y+14,4,1,0x8e8281);
    s.rect(x-12,y+16,5,1,0x8e8281);
    s.rect(x+8,y+13,7,4,peach);
    s.rect(x+8,y+11,5,7,ivory);
    s.rect(x+9,y+11,3,2,0x714937);
    return;
  }
  if(!hall){
    s.rect(x-19,y+18,39,5,ink,.6F);
    s.rect(x-17,y+14,4,7,0x25384a);
    s.rect(x+14,y+14,4,7,0x25384a);
    s.rect(x-18,y+9,37,8,0x657d84);
    s.rect(x-18,y+9,37,1,0xb0b9a8);
    s.rect(x-18,y+17,37,2,0x41586b);
  }
  s.rect(x-8,y+4,17,10,ink);
  s.rect(x-7,y+5,15,7,0x31495e);
  s.rect(x-6,y+6,3,1,mark);
  const unsigned tick=running?static_cast<unsigned>(clock*7.F):0;
  s.rect(x-2,y+6,3+(style+tick)%5,1,mark);
  s.rect(x-5,y+8,7,1,mark,.72F);
  s.rect(x-1,y+13,3,2,0x2b4052);
  s.rect(x-6,y+15,13,2,0xb1bcb9);
  for (int n=0;n<5;++n) s.rect(x-5+n*2,y+15,1,1,0x465b68);
  s.rect(x+10,y+13,3,3,peach);
  if(running){
    for(int side:{-1,1}){
      const float reach=(side>0)==tap?3:0;
      s.rect(x+side*10-2,y+9,4,4+reach,shells[style%5]);
      s.rect(x+side*8-2,y+11+reach,5,3,ivory);
    }
    s.rect(x-7,y+18,15,2,ink);
    s.rect(x-7,y+18,3+tick%13,2,mint);
  }
}

inline void chip(Scene& s, Point p, float clock, unsigned n, bool motion) {
  const auto lift = motion ? static_cast<float>((static_cast<unsigned>(clock*8.F)+n)%4)/2.F : 0;
  const auto y=p.y-lift;
  s.rect(p.x-6,p.y+4,13,2,ink,.66F);
  s.rect(p.x-6,y-4,13,9,0xedbe6f,.13F);
  s.rect(p.x-3,y-4,7,9,0xb87742);
  s.rect(p.x-5,y-2,11,5,0xecb66b);
  s.rect(p.x-4,y-3,9,6,peach);
  s.rect(p.x-2,y-3,2,2,0xffedb5);
  s.rect(p.x+1,y,2,3,0xbe8248);
}

inline void pickup(Scene& s, Point p, float time) {
  const float a = time/.36F;
  const float d = 13 - a*9;
  s.rect(p.x-d,p.y-2,2,2,peach,a);
  s.rect(p.x+d,p.y+1,2,2,peach,a);
  s.rect(p.x+1,p.y-d,2,2,ivory,a);
  s.rect(p.x-2,p.y+d,2,2,peach,a);
}

} // namespace studio::office

#pragma once

#include "renderer.hpp"
#include "world_logic.hpp"
#include <algorithm>
#include <cmath>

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
    const float px = height * zoom;
    const auto line = std::min(canvas.measure(px, value), width * zoom);
    canvas.text(atX(p.x) - line / 2, atY(p.y), px, value, color, width * zoom);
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
    const float y = firstY + row * pitchY + 28;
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
  plant(s, 67, 55, 1);
  plant(s, 11, firstY+22, 5);
  plant(s, floor.width()-12, firstY+18, 7);
  plant(s, floor.width()-20, 54, 2);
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

inline void worker(Scene& s, Point p, bool moving, float clock, Color suit) {
  const auto x=p.x, y=p.y;
  const int gait = moving ? (static_cast<int>(clock*9.F) & 1) : 0;
  s.rect(x-7,y+1,15,3,ink,.8F);
  s.rect(x-4,y-5,8,7,0x273c51);
  s.rect(x-4,y-1-gait,3,4,0x46516a);
  s.rect(x+1,y-2+gait,3,4,0x384660);
  s.rect(x-5,y+2-gait,4,2,0x172737);
  s.rect(x+1,y+1+gait,4,2,0x172737);
  s.rect(x-5,y-9,11,8,suit);
  s.rect(x-7,y-7+gait,2,4,0x80969b);
  s.rect(x+6,y-8-gait,2,4,0x80969b);
  s.rect(x-3,y-7,1,4,ivory,.52F);
  s.rect(x-4,y-17,9,8,0x182b41);
  s.rect(x-3,y-18,7,2,0x728198);
  s.rect(x-4,y-16,9,3,0xb8a5ae);
  s.rect(x-4,y-13,9,3,0x1a3244);
  s.rect(x+1,y-13,3,2,0xc6f3dd);
  s.rect(x-3,y-9,7,2,0x918eb2);
  s.rect(x-5,y-14,2,3,mint);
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

inline void companion(Scene& s, Point p, Color tint, float clock, bool speaking, bool animated) {
  const float x=p.x,y=p.y, high=animated?static_cast<float>(static_cast<int>(clock*7.F)%3-1):0.F;
  const float top=y-13+high;
  s.rect(x-5,y+1,12,2,ink,.6F);
  s.rect(x-8,top+3,16,6,tint,.6F);
  s.rect(x-5,top,11,9,tint);
  s.rect(x-6,top+5,13,3,tint);
  s.rect(x+3,top-4,2,5,tint);
  s.rect(x-3,top+3,2,2,dark);
  s.rect(x+2,top+3,2,2,dark);
  if (speaking) s.rect(x-1,top+6,animated && static_cast<int>(clock*8.F)%2 ? 4 : 2,1,dark);
  s.rect(x+4,top+1,2,1,ivory,.85F);
}

inline void desk(Scene& s, Point p, Color signal, bool live, int workers, float clock, unsigned style) {
  const auto x=p.x, y=p.y;
  const Color cloth[] = {0x788db1,0xc18a86,0x89ae99,0xb58ca5};
  constexpr Color panels[] = {0x486573,0x635c6b,0x506961,0x575e78};
  constexpr Color panelsLit[] = {0x75939d,0x9c8193,0x7d9d89,0x7c90ae};
  const auto panel = panels[style%4];
  const auto rail = panelsLit[style%4];
  s.rect(x-35,y-30,70,37,ink,.38F);
  s.rect(x-31,y-27,62,34,0x334a57);
  s.rect(x-29,y-25,58,32,panel);
  s.rect(x-26,y-25,1,25,rail);
  s.rect(x+25,y-23,1,25,rail);
  s.rect(x-28,y-27,55,2,rail);
  if (live) {
    s.rect(x-16,y-38,32,9,0x1e333d);
    s.rect(x-16,y-38,1,9,signal);
    s.center({x,y-36},5.7F,29,"ACTIVE",signal);
  }
  const auto lamp = x+(style%2 ? 24 : -24);
  s.rect(lamp-11,y-16,22,13,peach,.09F);
  s.rect(lamp-8,y-14,16,10,peach,.10F);
  const int seats = std::clamp(workers,1,3);
  for (int i=0; i<seats; ++i) {
    const float seat=x+(i-(seats-1)*.5F)*16;
    s.rect(seat-5,y-22,11,12,0x455462);
    if (live || workers > 0)
      worker(s,{seat,y-11},live,clock+static_cast<float>(i)*.37F,cloth[(i+style)%4]);
  }
  s.rect(x-31,y-13,62,15,0x303b4d);
  s.rect(x-32,y-15,64,13,0x627582);
  s.rect(x-31,y-14,62,2,0xa3a59b);
  s.rect(x-30,y-3,60,2,0x768788);
  s.rect(x-30,y+1,7,6,ink);
  s.rect(x+23,y+1,7,6,ink);
  for (int i=0;i<seats;++i) {
    const float seat=x+(i-(seats-1)*.5F)*16;
    s.rect(seat-5,y-18,11,9,0x24374a);
    s.rect(seat-4,y-17,9,7,0x385263);
    s.rect(seat-3,y-16,7,3,signal,.8F);
    s.rect(seat-2,y-15,3+(style+static_cast<unsigned>(clock*7.F)+i)%4,1,dark,.72F);
    s.rect(seat-1,y-9,3,2,0x2b4052);
    s.rect(seat-3,y-7,7,2,0xa0b0af);
    for (int n=0;n<3;++n) s.rect(seat-2+n*2,y-7,1,1,0x344856);
  }
  s.rect(lamp-2,y-7,5,2,0x203747);
  s.rect(lamp,y-18,1,10,0x829895);
  s.rect(lamp-3,y-21,7,4,0xe2af82);
  s.rect(lamp-4,y-17,9,1,peach);
  if (style%3==0) plant(s,x+(style%2?-23:23),y-12,style,true);
  else {
    s.rect(x+23,y-10,4,4,0xc9a48d);
    s.rect(x+27,y-9,1,2,0xe7baa0);
  }
  s.rect(x-28,y-7,7,5,0x9da0b8);
  s.rect(x-26,y-6,3,1,0xc9cad4);
  s.rect(x-26,y+1,3,1,signal);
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

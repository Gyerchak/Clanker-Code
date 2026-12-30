#pragma once

#include <algorithm>
#include <array>
#include <cmath>
#include <cstddef>
#include <vector>
#include <queue>
#include <limits>
#include <functional>

namespace studio::office {

struct Point {
  float x = 0, y = 0;
  bool operator==(const Point&) const = default;
};

inline float length(Point a, Point b) {
  return std::hypot(b.x - a.x, b.y - a.y);
}

inline constexpr float firstX = 119, firstY = 147, pitchX = 194, pitchY = 144;
inline constexpr float roomHalf = 79, roomBack = 73, roomFront = 43, wallDepth = 4, doorHalf = 14;
inline constexpr float deskHalf = 64, deskBack = 25, deskFront = 5, radius = 4;
inline constexpr float apron = 25, hallway = 57, sideWalk = 70;
inline constexpr Point start = {216, 204};
inline constexpr Point lobbyComputer = {75, 59};

inline constexpr int seatsPerBay = 3;
// Seat numbers run left to right. The lead is always roster index 0,
// directly opposite the door, with the first two workers on either side.
// This swap is its own inverse, for drawing, hit tests and walking.
inline constexpr int studioSeat(int index) {
  return index == 0 ? 1 : index == 1 ? 0 : index;
}
inline Point agentPosition(Point desk, int seat) {
  return {desk.x + (seat-1)*46, desk.y-16};
}

inline int seatAt(Point p, Point desk) {
  if (p.y < desk.y-48 || p.y > desk.y+7) return -1;
  for (int i=0;i<seatsPerBay;++i)
    if (std::abs(agentPosition(desk,i).x-p.x)<=22) return i;
  return -1;
}

inline Point projectComputer(Point desk) {
  return {desk.x+60, desk.y-60};
}

inline Point projectApproach(Point desk) {
  const auto screen=projectComputer(desk);
  return {screen.x,screen.y+23};
}

inline bool projectComputerHit(Point point, Point desk) {
  const auto screen=projectComputer(desk);
  return std::abs(point.x-screen.x)<=9 && point.y>=screen.y-10 && point.y<=screen.y+11;
}

inline bool lobbyHit(Point point) {
  return std::abs(point.x-lobbyComputer.x) <= 23 &&
    point.y >= lobbyComputer.y-14 && point.y <= lobbyComputer.y+11;
}

struct Floor {
  bool expanded = false;
  int columns = 3;
  int rows = 2;
  std::vector<int> slots;

  float width() const { return firstX + (columns - 1) * pitchX + 113; }
  float height() const { return firstY + (rows - 1) * pitchY + 87; }
  Point center(int slot) const {
    return {firstX + (slot % columns) * pitchX, firstY + (slot / columns) * pitchY};
  }
  Point door(int slot) const {
    const auto p = center(slot);
    return {p.x, p.y + apron};
  }
  int row(float y) const { return static_cast<int>(std::floor((y - firstY + roomBack + radius + 1) / pitchY)); }
  int column(float x) const { return static_cast<int>(std::floor((x - firstX) / pitchX + .5F)); }

  int room(int slot) const {
    return slot >= 0 && static_cast<std::size_t>(slot) < slots.size() ? slots[slot] : -1;
  }
  bool scenery(int slot) const { return !expanded && slot >= 0 && slot < columns * 2 && room(slot) < 0; }

  Point constrain(Point p) const {
    return {std::clamp(p.x, 15.F, width() - 15), std::clamp(p.y, 48.F, height() - 12)};
  }

  int slotAt(Point p) const {
    const auto col = column(p.x), level = row(p.y);
    return col < 0 || col >= columns || level < 0 || level >= rows ? -1 : level * columns + col;
  }

  // Keep the walkable boundary of each inflated wall and worktop open.
  // Manual walking and routing share these exact collision rectangles.
  struct Obstacle {
    float left, top, right, bottom;
    bool blocks(Point a, Point b) const {
      float enter=0, leave=1;
      const auto clip=[&](float lo,float hi,float from,float to) {
        if (from==to) return from>lo && from<hi;
        const float u=(lo-from)/(to-from), v=(hi-from)/(to-from);
        enter=std::max(enter,std::min(u,v));
        leave=std::min(leave,std::max(u,v));
        return enter<leave;
      };
      return clip(left,right,a.x,b.x) && clip(top,bottom,a.y,b.y);
    }
  };

  bool obstacles(Point a, Point b, auto visit) const {
    if (!expanded && visit(Obstacle{lobbyComputer.x-17-radius,lobbyComputer.y-11-radius,
                                    lobbyComputer.x+17+radius,lobbyComputer.y+3+radius})) return true;
    const int first=std::max(0,column(std::min(a.x,b.x))), last=std::min(columns-1,column(std::max(a.x,b.x)));
    const int begin=std::max(0,row(std::min(a.y,b.y))), end=std::min(rows-1,row(std::max(a.y,b.y)));
    for(int y=begin;y<=end;++y) for(int x=first;x<=last;++x) {
      const int slot=y*columns+x;
      if(room(slot)<0 && !scenery(slot))continue;
      const auto c=center(slot);
      if(visit(Obstacle{c.x-deskHalf-radius,c.y-deskBack-radius,c.x+deskHalf+radius,c.y+deskFront+radius}))return true;
      if(expanded || room(slot)<0)continue;
      const float l=c.x-roomHalf-radius, r=c.x+roomHalf+radius, t=c.y-roomBack-radius, btm=c.y+roomFront+radius;
      constexpr float w=wallDepth+2*radius;
      if(visit(Obstacle{l,t,r,t+w}) || visit(Obstacle{l,t,l+w,btm}) || visit(Obstacle{r-w,t,r,btm}) ||
         visit(Obstacle{l,btm-w,c.x-doorHalf+radius,btm}) || visit(Obstacle{c.x+doorHalf-radius,btm-w,r,btm}))return true;
    }
    return false;
  }

  bool clear(Point a, Point b) const {
    return a==constrain(a) && b==constrain(b) && !obstacles(a,b,[&](Obstacle box){return box.blocks(a,b);});
  }

  bool solid(Point p) const { return !clear(p,p); }

  int stationAt(Point p) const {
    const auto slot = slotAt(p);
    if (room(slot)<0) return -1;
    const auto c=center(slot);
    return std::abs(p.x-c.x)<=roomHalf && p.y>=c.y-roomBack-2 && p.y<=c.y+roomFront ? room(slot) : -1;
  }

  Point walk(Point p, Point delta) const {
    const int steps = std::max(1, static_cast<int>(std::ceil(std::max(std::abs(delta.x), std::abs(delta.y)) / 3)));
    for (int i = 0; i < steps; ++i) {
      auto x = p;
      x.x += delta.x / steps;
      x = constrain(x);
      if (!solid(x)) p = x;
      auto y = p;
      y.y += delta.y / steps;
      y = constrain(y);
      if (!solid(y)) p = y;
    }
    return p;
  }

  float rail(float x) const {
    const int lane = std::clamp(static_cast<int>(std::floor((x - firstX) / pitchX)) + 1, 0, columns);
    return firstX + (lane - .5F) * pitchX;
  }

  Point nearestOpen(Point p) const {
    p = constrain(p);
    if (!solid(p)) return p;
    if (lobbyHit(p)) return {lobbyComputer.x, lobbyComputer.y+10};
    const Point c = center(std::clamp(row(p.y), 0, rows - 1) * columns + std::clamp(column(p.x), 0, columns - 1));
    std::array<Point, 12> edges = {{{c.x-deskHalf-radius,p.y}, {c.x+deskHalf+radius,p.y},
      {p.x,c.y-deskBack-radius}, {p.x,c.y+deskFront+radius},
      {c.x-roomHalf-radius,p.y}, {c.x+roomHalf+radius,p.y},
      {c.x-sideWalk,p.y}, {c.x+sideWalk,p.y}, {p.x,c.y-roomBack-radius},
      {p.x,c.y-roomBack+wallDepth+radius}, {p.x,c.y+roomFront+radius}, {c.x,c.y+apron}}};
    float closest = width() + height();
    Point open = start;
    for (auto edge : edges) {
      edge = constrain(edge);
      const auto d = length(p, edge);
      if (!solid(edge) && d < closest) {
        open = edge;
        closest = d;
      }
    }
    return open;
  }

  int nearestRoom(Point p, bool apron) const {
    const auto columnIndex = column(p.x), rowIndex = row(p.y);
    if (columnIndex < 0 || columnIndex >= columns || rowIndex < 0 || rowIndex >= rows) return -1;
    const int slot = rowIndex * columns + columnIndex;
    const Point desk = center(slot);
    if (std::abs(p.x - desk.x) > (apron ? 68.F : roomHalf) ||
        p.y < desk.y + (apron ? 5.F : -roomBack) || p.y > desk.y + (apron ? 34.F : roomFront)) return -1;
    return room(slot);
  }

  std::vector<Point> route(Point from, Point to) const {
    if(clear(from,to))return {to};
    // Search only the crossed bays and their bordering aisles. Using the
    // obstacle edges as grid lines preserves even the narrow desk passages.
    std::vector<float> xs{from.x,to.x}, ys{from.y,to.y};
    obstacles({std::min(from.x,to.x)-pitchX,std::min(from.y,to.y)-pitchY},
              {std::max(from.x,to.x)+pitchX,std::max(from.y,to.y)+pitchY},[&](Obstacle box){
      xs.insert(xs.end(),{box.left,box.right});
      ys.insert(ys.end(),{box.top,box.bottom});
      return false;
    });
    for(auto axis:{&xs,&ys}){
      std::sort(axis->begin(),axis->end());
      axis->erase(std::unique(axis->begin(),axis->end()),axis->end());
    }
    const int width=int(xs.size()),height=int(ys.size());
    const auto index=[&](Point p){
      const int x=int(std::lower_bound(xs.begin(),xs.end(),p.x)-xs.begin());
      const int y=int(std::lower_bound(ys.begin(),ys.end(),p.y)-ys.begin());
      return y*width+x;
    };
    const auto point=[&](int i){return Point{xs[i%width],ys[i/width]};};
    const int start=index(from), goal=index(to);
    // Any-angle A*: skip the previous turn whenever a straight segment
    // from its parent is clear. Node index breaks ties deterministically.
    using Entry=std::pair<float,int>;
    std::priority_queue<Entry,std::vector<Entry>,std::greater<>> open;
    std::vector<float> cost(width*height,std::numeric_limits<float>::infinity());
    std::vector<int> parent(width*height,-1);
    std::vector<bool> visited(width*height);
    parent[start]=start;
    cost[start]=0;
    open.emplace(0,start);
    while(!open.empty()){
      const int i=open.top().second;
      open.pop();
      if(visited[i])continue;
      if(i==goal){
        std::vector<Point> result;
        for(int at=goal;at!=start;at=parent[at])result.push_back(point(at));
        std::reverse(result.begin(),result.end());
        return result;
      }
      visited[i]=true;
      for(int y=std::max(0,i/width-1);y<=std::min(height-1,i/width+1);++y)
        for(int x=std::max(0,i%width-1);x<=std::min(width-1,i%width+1);++x){
          const int j=y*width+x;
          const Point next=point(j);
          if(visited[j] || !clear(point(i),next))continue;
          const int via=clear(point(parent[i]),next)?parent[i]:i;
          const float d=cost[via]+length(point(via),next);
          if(d>=cost[j])continue;
          parent[j]=via;
          cost[j]=d;
          open.emplace(d+length(next,to),j);
        }
    }
    return {};
  }
};

} // namespace studio::office

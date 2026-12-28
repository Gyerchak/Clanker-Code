#pragma once

#include <algorithm>
#include <array>
#include <cmath>
#include <cstddef>
#include <vector>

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

  bool solid(Point p) const {
    if (p != constrain(p)) return true;
    if (!expanded && std::abs(p.x-lobbyComputer.x) < 17+radius &&
        p.y > lobbyComputer.y-11-radius && p.y < lobbyComputer.y+3+radius) return true;
    const int slot = slotAt(p);
    if (room(slot) < 0 && !scenery(slot)) return false;
    const auto desk = center(slot);
    const float x = std::abs(p.x-desk.x), y = p.y-desk.y;
    if (x < deskHalf+radius && y > -deskBack-radius && y < deskFront+radius) return true;
    if (expanded || room(slot) < 0 || x >= roomHalf+radius || y <= -roomBack-radius || y >= roomFront+radius) return false;
    return y < -roomBack+wallDepth+radius || x > roomHalf-wallDepth-radius ||
      (y > roomFront-wallDepth-radius && x > doorHalf-radius);
  }

  int enclosure(Point p) const {
    const auto slot = slotAt(p);
    if (room(slot)<0) return -1;
    const auto c=center(slot);
    return std::abs(p.x-c.x) < roomHalf && p.y >= c.y-roomBack && p.y < c.y+roomFront+radius ? slot : -1;
  }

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
    const auto direct = length(from, to);
    if (direct < 170) {
      const auto samples = std::max(1, static_cast<int>(std::ceil(direct / 3.F)));
      bool clear = true;
      for (int i = 1; i <= samples && clear; ++i) {
        const auto t = static_cast<float>(i) / samples;
        clear = !solid({std::lerp(from.x, to.x, t), std::lerp(from.y, to.y, t)});
      }
      if (clear) return {to};
    }
    std::vector<Point> result;
    const auto add = [&](Point p) {
      if (length(result.empty() ? from : result.back(), p) > .05F) result.push_back(p);
    };
    if(expanded) {
      // Only worktops block the hall. Cross the row at the destination
      // when clear, or approach from the nearest parallel aisle.
      const float originLane=rail(from.x),endLane=rail(to.x);
      const float deskY=firstY+std::clamp(row(to.y),0,rows-1)*pitchY;
      const bool betweenBenches=to.y>deskY-deskBack-radius && to.y<deskY+deskFront+radius;
      const float crossY=betweenBenches?deskY+apron:to.y;
      add({originLane,from.y});
      add({originLane,crossY});
      if(betweenBenches){add({endLane,crossY});add({endLane,to.y});}
      add(to);
      return result;
    }
    const auto startRoom = enclosure(from), endRoom = enclosure(to);
    const auto egress = [](Point p, Point c) {
      const auto side = c.x + (p.x < c.x ? -sideWalk : sideWalk);
      return p.y < c.y+deskFront+radius ?
        std::vector<Point>{{side,p.y},{side,c.y+apron},{c.x,c.y+apron}} :
        std::vector<Point>{{p.x,c.y+apron},{c.x,c.y+apron}};
    };
    if (startRoom>=0) {
      const auto c=center(startRoom);
      for (auto p : egress(from,c)) add(p);
      if (startRoom!=endRoom) add({c.x,c.y+hallway});
    }
    Point entry=to;
    if (endRoom>=0) {
      const auto c=center(endRoom);
      entry={c.x,c.y+hallway};
    }
    if (startRoom<0 || startRoom!=endRoom) {
      const auto origin=result.empty()?from:result.back();
      const float left=rail(origin.x), right=rail(entry.x);
      const float aisle=firstY+std::clamp(row(entry.y),0,rows-1)*pitchY+hallway;
      add({left,origin.y});
      add({left,aisle});
      add({right,aisle});
      add({right,entry.y});
      add(entry);
    }
    if (endRoom>=0) {
      const auto backwards=egress(to,center(endRoom));
      for (auto i=backwards.rbegin();i!=backwards.rend();++i) add(*i);
      add(to);
    }
    return result;
  }
};

} // namespace studio::office

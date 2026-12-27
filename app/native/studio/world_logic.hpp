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

inline constexpr float firstX = 91, firstY = 108, pitchX = 124, pitchY = 95;
inline constexpr float deskHalf = 29, deskBack = 31, deskFront = 6, radius = 4;
inline constexpr Point start = {153, 150};

struct Floor {
  int columns = 3;
  int rows = 2;
  std::vector<int> slots;

  float width() const { return firstX + (columns - 1) * pitchX + 80; }
  float height() const { return firstY + (rows - 1) * pitchY + 62; }
  Point center(int slot) const {
    return {firstX + (slot % columns) * pitchX, firstY + (slot / columns) * pitchY};
  }
  Point door(int slot) const {
    const auto p = center(slot);
    return {p.x, p.y + 17};
  }
  int row(float y) const { return static_cast<int>(std::floor((y - firstY) / pitchY + .5F)); }
  int column(float x) const { return static_cast<int>(std::floor((x - firstX) / pitchX + .5F)); }

  int room(int slot) const {
    return slot >= 0 && static_cast<std::size_t>(slot) < slots.size() ? slots[slot] : -1;
  }
  bool scenery(int slot) const { return slot >= 0 && slot < columns * 2 && room(slot) < 0; }

  Point constrain(Point p) const {
    return {std::clamp(p.x, 15.F, width() - 15), std::clamp(p.y, 48.F, height() - 12)};
  }

  bool solid(Point p) const {
    if (p != constrain(p)) return true;
    const auto col = column(p.x), level = row(p.y);
    if (col < 0 || col >= columns || level < 0 || level >= rows) return false;
    const int slot = level * columns + col;
    if (room(slot) < 0 && !scenery(slot)) return false;
    const auto desk = center(slot);
    return std::abs(p.x - desk.x) < deskHalf + radius &&
      p.y > desk.y - deskBack - radius && p.y < desk.y + deskFront + radius;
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
    const Point c = center(std::clamp(row(p.y), 0, rows - 1) * columns + std::clamp(column(p.x), 0, columns - 1));
    std::array<Point, 4> edges = {{{c.x - deskHalf - radius, p.y}, {c.x + deskHalf + radius, p.y},
      {p.x, c.y - deskBack - radius}, {p.x, c.y + deskFront + radius}}};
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
    if (std::abs(p.x - desk.x) > (apron ? 32.F : 36.F) ||
        p.y < desk.y + (apron ? 4.F : -deskBack - 7) || p.y > desk.y + (apron ? 33.F : 30.F)) return -1;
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
    const float left = rail(from.x), right = rail(to.x);
    const float aisle = firstY + std::clamp(row(to.y), 0, rows - 1) * pitchY + 38;
    std::vector<Point> result;
    for (auto p : std::array<Point, 5>{{{left,from.y}, {left,aisle}, {right,aisle}, {right,to.y}, to}}) {
      if (length(result.empty() ? from : result.back(), p) > .05F) result.push_back(p);
    }
    return result;
  }
};

} // namespace studio::office

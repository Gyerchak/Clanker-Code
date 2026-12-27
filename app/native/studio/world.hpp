#pragma once
#include "renderer.hpp"
#include <cstddef>
#include <vector>

namespace studio {
struct Room {
  std::string id, title, status;
  int workers=0;
};
struct Buddy {
  std::string name="Mote", look="sky";
  bool speaking=false, animated=true;
};
class World {
  struct Impl;
  std::unique_ptr<Impl> impl;
public:
  World();
  ~World();
  // Coordinates in logical pixels relative to the window. Keep state across resize, refresh.
  void resize(View area);
  void updateRooms(const std::vector<Room>& rooms);
  void setBuddy(const Buddy& buddy);
  void setReducedMotion(bool reduced);
  void step(float dt, float dx, float dy); // dt seconds, each axis -1..1
  void walkTo(int room); // zero-based
  void click(float x,float y); // walk to a floor point or desk
  int nearby() const; // nearest accessible room, -1 if none
  int target() const; // current travel destination room, -1 if none
  int collected() const;
  int goal() const;
  void newRound();
  void draw(Canvas& c);
  static void selfTest(); // no graphics, throw on failure
};
}

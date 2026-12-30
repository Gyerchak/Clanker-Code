#pragma once
#include "renderer.hpp"
#include <cstddef>
#include <initializer_list>
#include <span>
#include <utility>
#include <vector>

namespace studio {
struct Room {
  std::string id, title, status;
  int workers=0;
  std::string project{};
  std::vector<std::string> agents{};
  std::vector<std::string> states{};
  std::vector<std::string> agentKeys{};
  std::string factoryId{};
};
struct Buddy {
  std::string name="Mote", look="sky";
  bool speaking=false, animated=true;
  bool visible=false;
  float amplitude=0;
};
class World {
  struct Impl;
  std::unique_ptr<Impl> impl;
public:
  World();
  ~World();
  // Coordinates in logical pixels relative to the window. Keep state across resize, refresh.
  void resize(View area);
  void setExpanded(bool expanded); // switch before supplying the hall roster or returning to the catalog
  void updateRooms(std::span<const Room> rooms);
  void updateRooms(std::initializer_list<Room> rooms) { updateRooms(std::span<const Room>{rooms}); }
  void setBuddy(const Buddy& buddy);
  void setReducedMotion(bool reduced);
  void step(float dt, float dx, float dy); // dt seconds, each axis -1..1
  void walkTo(int room); // zero-based
  void walkToAgent(int room,int agent);
  int nearbyAgent() const;
  void click(float x,float y); // walk to a floor point or desk
  void cancelTravel();
  std::pair<int,int> takeArrival(); // consume a clicked interaction once, on arrival
  // (-2,-1) is the lobby computer; (-1,-1) is empty floor.
  std::pair<int,int> targetAt(float x,float y) const;
  int nearby() const; // nearest accessible room, -1 if none
  int target() const; // current travel destination room, -1 if none
  int collected() const;
  int goal() const;
  void newRound();
  void draw(Canvas& c);
  static void selfTest(); // no graphics, throw on failure
};
}

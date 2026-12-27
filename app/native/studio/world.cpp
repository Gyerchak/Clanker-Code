#include "world.hpp"
#include "world_logic.hpp"
#include "world_scene.hpp"

#include <algorithm>
#include <cctype>
#include <cmath>
#include <limits>
#include <stdexcept>
#include <unordered_map>
#include <utility>

namespace studio {
namespace {
using office::Point;

struct Chip {
  Point position;
  bool taken = false;
};

bool contains(std::string_view value, std::string_view word) {
  return std::search(value.begin(), value.end(), word.begin(), word.end(), [](char a, char b) {
    return std::tolower(static_cast<unsigned char>(a)) == static_cast<unsigned char>(b);
  }) != value.end();
}

bool live(const Room& room) {
  return contains(room.status,"running") || contains(room.status,"working") || contains(room.status,"active") ||
    contains(room.status,"busy") || contains(room.status,"live");
}

Color signal(const Room& room, bool running) {
  if (contains(room.status,"failed") || contains(room.status,"error")) return 0xe9a497;
  if (contains(room.status,"paused") || contains(room.status,"waiting")) return office::peach;
  return running ? office::mint : 0x9cadcb;
}

Color tint(const Buddy& buddy) {
  if (buddy.look == "amber") return 0xedc17d;
  if (buddy.look == "violet") return 0xd5a8e7;
  return 0x83d5de;
}

bool sameRooms(const std::vector<Room>& a, const std::vector<Room>& b) {
  return a.size() == b.size() && std::equal(a.begin(), a.end(), b.begin(), [](const Room& x, const Room& y) {
    return x.id == y.id && x.title == y.title && x.status == y.status && x.workers == y.workers;
  });
}

float finiteAxis(float n) {
  return std::isfinite(n) ? std::clamp(n,-1.F,1.F) : 0.F;
}

int logicalColumns(std::size_t count) {
  if (count<=9) return 3;
  return std::clamp(static_cast<int>(std::ceil(std::sqrt(static_cast<double>(count) * 1.38))),4,16);
}

void check(bool yes, const char* message) {
  if (!yes) throw std::runtime_error(message);
}
} // namespace

struct World::Impl {
  View area{};
  office::Floor floor;
  std::vector<Room> rooms;
  std::vector<int> roomSlots;
  std::vector<Point> route;
  std::vector<Chip> chips;
  Buddy buddy;
  Point avatar = office::start;
  Point follower = {office::start.x-15,office::start.y-7};
  Point heading = {1,0};
  Point spark;
  Point camera{};
  std::size_t next = 0;
  unsigned round = 0;
  int going = -1;
  int selected = -1;
  int score = 0;
  int face = 1;
  bool moving = false;
  bool reduced = false;
  float clock = 0;
  float pulse = 0;
  float glint = 0;
  float zoom = 1;

  Point desiredCamera() const {
    const auto w = area.w / zoom, h = area.h / zoom;
    return {std::clamp(avatar.x-w*.46F,0.F,std::max(0.F,floor.width()-w)),
      std::clamp(avatar.y-h*.51F,0.F,std::max(0.F,floor.height()-h))};
  }
  Point origin() const {
    return {area.x + std::max(0.F,(area.w-floor.width()*zoom)/2),
      area.y + std::max(0.F,(area.h-floor.height()*zoom)/2)};
  }
  void setZoom() {
    zoom = std::clamp(std::min(area.w/430.F, area.h/266.F),.75F,2.2F);
  }
  int findRoom(const std::string& id) const {
    if (id.empty()) return -1;
    const auto found = std::find_if(rooms.begin(),rooms.end(),[&](const Room& room){ return room.id == id; });
    return found == rooms.end() ? -1 : static_cast<int>(found-rooms.begin());
  }
  int nearby() const { return floor.nearestRoom(avatar,true); }

  void follow(float dt) {
    const Point goal{avatar.x - face * 15, avatar.y - 5};
    float mix = reduced ? 1 : 1 - std::exp(-dt*5.5F);
    follower = {std::lerp(follower.x,goal.x,mix), std::lerp(follower.y,goal.y,mix)};
    const auto want = desiredCamera();
    const float w = area.w/zoom, h = area.h/zoom;
    const bool lost = std::abs(want.x-camera.x)>w*.55F || std::abs(want.y-camera.y)>h*.55F;
    mix = lost || reduced ? 1 : 1 - std::exp(-dt*7.5F);
    camera = {std::lerp(camera.x,want.x,mix), std::lerp(camera.y,want.y,mix)};
  }

  void cancel() {
    route.clear();
    next = 0;
    going = -1;
  }

  void plan(Point destination) {
    route = floor.route(avatar,floor.nearestOpen(destination));
    next = 0;
    if (route.empty()) cancel();
  }

  void chooseRoom(int room) {
    if (room < 0 || static_cast<std::size_t>(room) >= roomSlots.size()) return;
    selected = going = room;
    const auto door = floor.door(roomSlots[room]);
    if (length(avatar,door) > 1600.F) {
      // The lift brings a distant office into reach. The last aisle
      // and the approach to the selected desk are still walked.
      avatar = {floor.rail(door.x),door.y+22};
      follower = {avatar.x-14,avatar.y-5};
      camera = desiredCamera();
      pulse = reduced ? 0 : .65F;
    }
    plan(door);
  }

  void roundStart() {
    if (++round == 0) round = 1;
    score = 0;
    chips.clear();
    const unsigned goal = 4 + (round-1)%4;
    unsigned random = round * 2654435761u + 384522u;
    const auto range = [&](unsigned count) {
      random = random * 1664525u + 1013904223u;
      return static_cast<int>((random >> 8u)%count);
    };
    const int centerCol = std::clamp(floor.column(avatar.x),0,floor.columns-1);
    const int centerRow = std::clamp(floor.row(avatar.y),0,floor.rows-1);
    const int left = std::max(0,centerCol-1), right = std::min(floor.columns-1,centerCol+1);
    const int top = std::max(0,centerRow-1), bottom = std::min(floor.rows-1,centerRow+1);
    for (unsigned attempt=0; chips.size()<goal && attempt<180; ++attempt) {
      const int col=left+range(static_cast<unsigned>(right-left+1));
      const int row=top+range(static_cast<unsigned>(bottom-top+1));
      const auto desk=floor.center(row*floor.columns+col);
      const Point p{desk.x-43+range(5)*21, desk.y+37+range(2)*10};
      if (!floor.solid(p) && length(avatar,p)>22 &&
          std::none_of(chips.begin(),chips.end(),[&](const Chip& item){ return length(p,item.position)<19; }))
        chips.push_back({p});
    }
  }

  void collect() {
    for (auto& chip : chips) {
      if (!chip.taken && length(avatar,chip.position)<=12) {
        chip.taken = true;
        spark = chip.position;
        glint = reduced ? 0 : .36F;
        ++score;
      }
    }
  }

  void autopilot(float dt) {
    float available = 215 * dt;
    while (next<route.size() && available>.03F) {
      const auto goal = route[next];
      const float dist = length(avatar,goal);
      if (dist < .25F) {
        ++next;
        continue;
      }
      const float ratio = std::min(available/dist,1.F);
      const Point delta{(goal.x-avatar.x)*ratio,(goal.y-avatar.y)*ratio};
      if (std::abs(delta.x)>.15F) face=delta.x<0 ? -1 : 1;
      if (std::abs(delta.x) >= std::abs(delta.y)) heading={static_cast<float>(face),0};
      else heading={0,delta.y<0 ? -1.F : 1.F};
      const auto moved = floor.walk(avatar,delta);
      const float progress = length(avatar,moved);
      avatar = moved;
      moving |= progress>.01F;
      if (length(avatar,goal)<.25F) ++next;
      else if (progress < available*.04F) {
        // A catalog refresh can move a desk between frames.
        cancel();
        return;
      }
      available -= progress;
    }
    if (next>=route.size()) cancel();
  }

  void labels(office::Scene& scene, Point p, const Room& room, bool focus, bool running) const {
    const auto mark = signal(room,running);
    // Lift the nameplate above the workstation while the player stands at it.
    const bool occupied=std::abs(avatar.x-p.x)<50 && avatar.y>p.y+5 && avatar.y<p.y+43;
    const float x=p.x, y=p.y-(occupied?65.F:0.F);
    scene.rect(x-44,y+8,88,13,focus?0x152d37:0x1b2b3d);
    scene.rect(x-44,y+8,2,13,mark);
    scene.center({x+1,y+10},8.5F,79,room.title.empty()?"Session":room.title,office::ivory);
    if (focus || running || room.workers > 0) {
      const auto text=room.workers>0 ? std::to_string(room.workers)+(room.workers==1?" worker":" workers") :
        room.status.empty() ? std::string("Idle") : room.status;
      scene.center({x,y+22},7.5F,79,text,mark);
    }
  }
};

World::World() : impl(std::make_unique<Impl>()) {
  impl->roundStart();
}
World::~World() = default;

void World::resize(View area) {
  auto& state = *impl;
  if (!(area.w > 0 && area.h > 0)) area = {};
  state.area = area;
  state.setZoom();
  state.camera = state.desiredCamera();
}

void World::updateRooms(const std::vector<Room>& rooms) {
  auto& state = *impl;
  if (sameRooms(state.rooms,rooms)) return;
  if (rooms.size() > static_cast<std::size_t>(static_cast<double>(std::numeric_limits<int>::max())/office::pitchY))
    throw std::length_error("The studio room catalog is too large");

  const auto identifier = [&](int index) {
    return index>=0 && static_cast<std::size_t>(index)<state.rooms.size()?state.rooms[index].id:std::string{};
  };
  const auto destination = identifier(state.going);
  const auto marked = identifier(state.selected);
  const auto previousNearby = state.nearby();
  const auto nearID = identifier(previousNearby);
  const Point previousDesk = previousNearby>=0 ? state.floor.center(state.roomSlots[previousNearby]) : Point{};
  const bool compact = state.floor.slots.size() > rooms.size()*4+24;
  if (state.rooms.empty() || compact) state.floor.columns = logicalColumns(rooms.size());
  std::unordered_map<std::string,int> oldSlots;
  if (!compact) {
    oldSlots.reserve(state.rooms.size());
    for (std::size_t i=0;i<state.rooms.size();++i)
      if (!state.rooms[i].id.empty()) oldSlots.try_emplace(state.rooms[i].id,state.roomSlots[i]);
  }
  state.rooms = rooms;
  state.roomSlots.assign(rooms.size(),-1);
  auto& slots=state.floor.slots;
  slots.assign(std::max(rooms.size(),compact?std::size_t{}:slots.size()),-1);
  for (std::size_t i=0;i<rooms.size();++i) {
    const auto old=oldSlots.find(rooms[i].id);
    if (old==oldSlots.end() || slots[old->second]>=0) continue;
    state.roomSlots[i] = old->second;
    slots[old->second] = static_cast<int>(i);
  }
  std::size_t cursor=0;
  int last=-1;
  for (std::size_t i=0;i<state.roomSlots.size();++i) {
    if (state.roomSlots[i]<0) {
      while (slots[cursor]>=0) ++cursor;
      state.roomSlots[i]=static_cast<int>(cursor);
      slots[cursor]=static_cast<int>(i);
    }
    last=std::max(last,state.roomSlots[i]);
  }
  slots.resize(static_cast<std::size_t>(last+1));
  state.floor.rows=std::max(2,1+last/state.floor.columns);
  const int near=state.findRoom(nearID);
  if (near>=0) {
    const auto desk=state.floor.center(state.roomSlots[near]);
    const Point delta{desk.x-previousDesk.x,desk.y-previousDesk.y};
    state.avatar={state.avatar.x+delta.x,state.avatar.y+delta.y};
    state.follower={state.follower.x+delta.x,state.follower.y+delta.y};
  }
  state.avatar=state.floor.nearestOpen(state.avatar);
  for (auto& chip : state.chips) chip.position=state.floor.nearestOpen(chip.position);
  state.selected=state.findRoom(marked);
  if (state.going>=0) {
    state.going=state.findRoom(destination);
    if (state.going>=0) state.chooseRoom(state.going);
    else state.cancel();
  }
  if (state.reduced) state.camera=state.desiredCamera();
  else {
    state.camera.x=std::clamp(state.camera.x,0.F,std::max(0.F,state.floor.width()-state.area.w/state.zoom));
    state.camera.y=std::clamp(state.camera.y,0.F,std::max(0.F,state.floor.height()-state.area.h/state.zoom));
  }
}

void World::setBuddy(const Buddy& buddy) { impl->buddy = buddy; }
void World::setReducedMotion(bool reduced) {
  impl->reduced = reduced;
  if (reduced) impl->follow(0);
}

void World::step(float dt, float dx, float dy) {
  auto& state=*impl;
  if (!std::isfinite(dt) || dt<=0) return;
  dt=std::min(dt,.065F);
  state.clock=std::fmod(state.clock+dt,480.F);
  state.pulse=std::max(0.F,state.pulse-dt);
  state.glint=std::max(0.F,state.glint-dt);
  state.moving=false;
  dx=finiteAxis(dx);
  dy=finiteAxis(dy);
  const float magnitude=std::hypot(dx,dy);
  if (magnitude>.01F) {
    state.cancel();
    const float factor=132*dt/std::max(1.F,magnitude);
    const auto previous=state.avatar;
    state.avatar=state.floor.walk(state.avatar,{dx*factor,dy*factor});
    state.moving=length(previous,state.avatar)>.01F;
    if (std::abs(dx)>.01F) state.face=dx<0?-1:1;
    if (std::abs(dx) >= std::abs(dy)) state.heading={static_cast<float>(state.face),0};
    else state.heading={0,dy<0 ? -1.F : 1.F};
    if (state.selected>=0 && state.nearby()!=state.selected) state.selected=-1;
  } else if (state.next<state.route.size()) {
    state.autopilot(dt);
  }
  state.follow(dt);
  state.collect();
}

void World::walkTo(int room) { impl->chooseRoom(room); }

void World::click(float x, float y) {
  auto& state=*impl;
  const auto area=state.area;
  if (!std::isfinite(x) || !std::isfinite(y) || x<area.x || y<area.y || x>=area.x+area.w || y>=area.y+area.h) return;
  const auto offset=state.origin();
  const Point inside{(x-offset.x)/state.zoom+state.camera.x, (y-offset.y)/state.zoom+state.camera.y};
  if (const auto room=state.floor.nearestRoom(inside,false); room>=0) state.chooseRoom(room);
  else {
    state.cancel();
    state.selected=-1;
    state.plan(inside);
  }
}

int World::nearby() const { return impl->nearby(); }
int World::target() const { return impl->going; }
int World::collected() const { return impl->score; }
int World::goal() const { return static_cast<int>(impl->chips.size()); }
void World::newRound() { impl->roundStart(); }

void World::draw(Canvas& canvas) {
  const auto& state=*impl;
  const auto area=state.area;
  if (!(area.w>0 && area.h>0)) return;
  canvas.clip(area);
  canvas.rect(area.x,area.y,area.w,area.h,0x151f2c);
  office::Scene scene{canvas,area,state.camera,state.origin(),state.zoom};
  office::flooring(scene,state.floor);
  const float time=state.reduced?0:state.clock;
  const int near=state.nearby();
  const auto& floor=state.floor;
  for (std::size_t i=0;i<state.chips.size();++i) {
    const auto& chip=state.chips[i];
    if (!chip.taken) office::chip(scene,chip.position,time,static_cast<unsigned>(i),!state.reduced);
  }
  if (state.glint>0 && !state.reduced) office::pickup(scene,state.spark,state.glint);

  bool avatarDrawn=false,buddyDrawn=false;
  const auto drawAvatar=[&] {
    office::player(scene,state.avatar,state.heading,state.face,state.moving && !state.reduced,time);
    if (state.pulse>0)
      scene.rect(state.avatar.x-10,state.avatar.y+5,20,1,office::mint,state.pulse);
    avatarDrawn=true;
  };
  const auto drawBuddy=[&] {
    office::companion(scene,state.follower,tint(state.buddy),time,state.buddy.speaking,state.buddy.animated && !state.reduced);
    buddyDrawn=true;
  };
  const auto paintPeople=[&](float y) {
    if (!buddyDrawn && state.follower.y<=y && (avatarDrawn || state.follower.y<=state.avatar.y)) drawBuddy();
    if (!avatarDrawn && state.avatar.y<=y) drawAvatar();
    if (!buddyDrawn && state.follower.y<=y) drawBuddy();
  };

  const int firstRow=std::max(0,floor.row(scene.top.y)-2);
  const int firstCol=std::max(0,floor.column(scene.top.x)-1);
  const int lastRow=std::min(floor.rows-1,floor.row(scene.bottom())+2);
  const int lastCol=std::min(floor.columns-1,floor.column(scene.right())+1);
  for (int row=firstRow;row<=lastRow;++row) {
    paintPeople(floor.center(row*floor.columns).y+7);
    for (int col=firstCol;col<=lastCol;++col) {
      const int slot=row*floor.columns+col;
      const auto p=floor.center(slot);
      const int index=floor.room(slot);
      if (index<0) {
        if (floor.scenery(slot)) office::lounge(scene,p,slot);
        continue;
      }
      const auto& room=state.rooms[index];
      const bool running=live(room);
      const auto accent=signal(room,running);
      const bool focus=index==state.selected || index==near;
      if (focus) {
        scene.rect(p.x-38,p.y-34,76,61,accent,.11F);
        scene.rect(p.x-35,p.y+27,70,2,accent,.45F);
      } else if (running) scene.rect(p.x-33,p.y-30,66,34,accent,.13F);
      office::desk(scene,p,accent,running,room.workers,time,static_cast<unsigned>(slot));
      state.labels(scene,p,room,focus,running);
    }
  }
  paintPeople(std::numeric_limits<float>::max());
  canvas.unclip();
}

void World::selfTest() {
  World world;
  world.resize({17,62,925,654});
  world.updateRooms({{"review","Review desk","Running",2},{"timing","Timing desk","Paused",0}});
  auto& state=*world.impl;
  check(!state.floor.solid(state.avatar), "Spawn must be walkable");
  check(state.floor.columns==3 && state.floor.width()*state.zoom<=state.area.w,
    "Initial office must frame all three bays in the standard viewport");
  check(world.goal()>=4, "A fresh board must have reachable chips");
  const auto desk=state.floor.center(state.roomSlots[0]);
  state.avatar={desk.x,desk.y+29};
  for (int i=0;i<60;++i) world.step(1.F/60,0,-1);
  check(state.avatar.y>=desk.y+office::deskFront+office::radius-.01F, "Desk collision must block walking through");
  world.walkTo(1);
  check(world.target()==1, "A station must advertise its current target");
  for (int i=0;i<360 && world.target()>=0;++i) world.step(1.F/60,0,0);
  check(world.target()==-1 && world.nearby()==1, "Aisle route must reach the station apron");
  world.walkTo(0);
  world.step(1.F/60,1,0);
  check(world.target()==-1, "Manual movement must cancel room travel");

  World other;
  world.resize({33,80,145,86});
  other.resize({33,80,145,86});
  world.updateRooms({});
  state.avatar=office::start;
  other.impl->round=state.round;
  world.newRound();
  other.newRound();
  check(world.goal()==other.goal(), "Round goals must be deterministic");
  for (std::size_t i=0;i<state.chips.size();++i) {
    check(state.chips[i].position==other.impl->chips[i].position, "Chips must use a deterministic pattern");
    state.plan(state.chips[i].position);
    for (int j=0;j<320 && !state.chips[i].taken;++j) world.step(1.F/60,0,0);
    check(state.chips[i].taken, "Every chip must be reachable on foot");
  }
  check(world.collected()==world.goal(), "Collecting each chip must complete the round");
  world.newRound();
  check(world.collected()==0 && world.goal()>=4, "A new round must reset progress");

  std::vector<Room> big;
  for (int i=0;i<5000;++i) big.push_back({std::to_string(i),"Studio "+std::to_string(i),"Idle",1});
  world.updateRooms(big);
  world.walkTo(4999);
  std::reverse(big.begin(),big.end());
  world.updateRooms(big);
  check(world.target()==0, "Room refresh must keep the destination by identity");
  for (int i=0;i<420 && world.target()>=0;++i) world.step(1.F/60,0,0);
  check(world.nearby()==0 && world.target()==-1, "Distant station travel must finish quickly in large catalogs");
  check(state.camera.x>=0 && state.camera.y>=0, "Narrow viewport camera must stay in the office");
  const auto selected=state.floor.center(state.roomSlots[0]);
  const auto offset=state.origin();
  world.click(offset.x+(selected.x-state.camera.x)*state.zoom, offset.y+(selected.y-state.camera.y)*state.zoom);
  check(state.selected==0, "Narrow viewport click must hit the same desk");
}

} // namespace studio

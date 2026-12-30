#include "world.hpp"
#include "avatar.hpp"
#include "world_logic.hpp"
#include "world_scene.hpp"

#include <algorithm>
#include <cctype>
#include <cmath>
#include <limits>
#include <optional>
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

bool live(std::string_view status) {
  return status=="Running" || status=="Working" || status=="Busy";
}

bool onDuty(const Room& room,int worker) {
  if(worker==0)return true;
  if(worker>=int(room.states.size()))return false;
  const auto& status=room.states[worker];
  return live(status) || status=="Paused" || status=="Waiting";
}

Color signal(std::string_view status, bool running) {
  if (contains(status,"failed") || contains(status,"error")) return 0xe9a497;
  if (contains(status,"paused") || contains(status,"waiting")) return office::peach;
  return running ? office::mint : 0x9cadcb;
}

std::size_t bayCount(const Room& room) {
  return room.agents.empty()?1:1+(room.agents.size()-1)/office::seatsPerBay;
}

unsigned projectStyle(const Room& room) {
  unsigned hash = 2166136261u;
  for (const unsigned char c : room.project.empty() ? room.title : room.project) hash=(hash^c)*16777619u;
  return hash;
}

bool sameRooms(std::span<const Room> a, std::span<const Room> b) {
  return a.size() == b.size() && std::equal(a.begin(), a.end(), b.begin(), [](const Room& x, const Room& y) {
    return x.id == y.id && x.title == y.title && x.status == y.status && x.workers == y.workers &&
      x.project == y.project && x.agents == y.agents && x.states == y.states && x.agentKeys == y.agentKeys;
  });
}

float finiteAxis(float n) {
  return std::isfinite(n) ? std::clamp(n,-1.F,1.F) : 0.F;
}

int logicalColumns(std::size_t count) {
  if (count<=9) return 3;
  return std::clamp(static_cast<int>(std::ceil(std::sqrt(static_cast<double>(count) * 1.38))),4,16);
}

struct BayRange { int firstRow, firstCol, lastRow, lastCol; };
BayRange visibleBays(const office::Floor& floor, Point top, Point bottom) {
  // Slot boundaries enclose walls, their shadows and all desks. Allow
  // another line above each bay for the top of the project sign.
  return {std::max(0,floor.row(top.y)),std::max(0,floor.column(top.x)),
          std::min(floor.rows-1,floor.row(bottom.y+12)),std::min(floor.columns-1,floor.column(bottom.x))};
}

void check(bool yes, const char* message) {
  if (!yes) throw std::runtime_error(message);
}
} // namespace

struct World::Impl {
  std::unique_ptr<Impl> officeView;
  View area{};
  office::Floor floor;
  std::vector<Room> rooms;
  std::vector<int> roomSlots;
  // Each position maps back to the original roster, including off-duty workers.
  std::vector<int> occupants, desks;
  // Distances depend only on hall dimensions. Keep one ordering, never a
  // roster or a per-project cache, across changes of duty and project.
  int orderedColumns=0;
  std::vector<int> places;
  void orderPlaces(int front) {
    const auto count=occupants.size()-office::seatsPerBay;
    if(orderedColumns==floor.columns && places.size()==count)return;
    const auto door=floor.center(front);
    std::vector<std::pair<float,int>> ranked;
    ranked.reserve(count);
    for(int i=0;i<int(occupants.size());++i){
      if(i/office::seatsPerBay==front)continue;
      auto p=office::agentPosition(floor.center(i/office::seatsPerBay),i%office::seatsPerBay);
      const float dx=p.x-door.x,dy=p.y-(door.y+office::hallway);
      ranked.emplace_back(dx*dx+dy*dy,i);
    }
    std::sort(ranked.begin(),ranked.end());
    places.resize(count);
    for(std::size_t i=0;i<count;++i)places[i]=ranked[i].second;
    orderedColumns=floor.columns;
  }
  void factoryLayout() {
    const int columns=floor.columns, middle=columns/2;
    const int front=(floor.rows-1)*columns+middle;
    auto& slots=floor.slots;
    const auto count=rooms[0].agents.size();
    slots.assign(floor.rows*columns,-1);
    roomSlots[0]=front;
    occupants.assign(slots.size()*office::seatsPerBay,-1);
    desks.resize(count);
    if (!count) return;
    auto seat=[&](int position,int agent) {
      desks[agent]=position;
      occupants[position]=agent;
      slots[position/office::seatsPerBay]=0;
    };
    seat(front*office::seatsPerBay+1,0);
    orderPlaces(front);
    // Fill the closest whole benches with on-duty workers first. Keep
    // recency order within each group, even when the feed mixes them.
    std::vector<int> active,rest;
    for(int i=1;i<int(count);++i)(onDuty(rooms[0],i)?active:rest).push_back(i);
    std::vector<bool> staffed(slots.size());
    std::size_t capacity=0;
    for(int position:places){
      if(capacity>=active.size())break;
      const int slot=position/office::seatsPerBay;
      if(staffed[slot])continue;
      staffed[slot]=true;
      capacity+=office::seatsPerBay;
    }
    std::size_t a=0,r=0;
    for(int position:places){
      if(staffed[position/office::seatsPerBay]){
        if(a<active.size())seat(position,active[a++]);
      }else if(r<rest.size())seat(position,rest[r++]);
    }
  }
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
  int goingAgent = -1;
  bool inspect=false;
  std::pair<int,int> arrival{-1,-1};
  int selected = -1;
  int score = 0;
  int face = 1;
  bool moving = false;
  bool reduced = false;
  float clock = 0;
  float pulse = 0;
  float glint = 0;
  float buddyYaw = 0;
  float buddyStride = 0;
  float zoom = 1;

  Point desiredCamera() const {
    const auto w = area.w / zoom, h = area.h / zoom;
    return {std::clamp(avatar.x-w*(floor.expanded?.5F:.46F),0.F,std::max(0.F,floor.width()-w)),
      std::clamp(avatar.y-h*.51F,0.F,std::max(0.F,floor.height()-h))};
  }
  Point origin() const {
    return {area.x + std::max(0.F,(area.w-floor.width()*zoom)/2),
      area.y + std::max(0.F,(area.h-floor.height()*zoom)/2)};
  }
  void setZoom() {
    zoom = floor.expanded ? std::clamp(std::min(area.w/710.F,area.h/396.F),1.12F,2.1F)
                          : std::clamp(std::min(area.w/620.F, area.h/378.F),1.25F,2.1F);
  }
  int findRoom(const std::string& id) const {
    if (id.empty()) return -1;
    const auto found = std::find_if(rooms.begin(),rooms.end(),[&](const Room& room){ return room.id == id; });
    return found == rooms.end() ? -1 : static_cast<int>(found-rooms.begin());
  }
  int nearby() const {
    const auto slot=floor.slotAt(avatar);
    const int room=floor.room(slot);
    if(room>=0 && slot==roomSlots[room] && length(avatar,office::projectApproach(floor.center(slot)))<=8)return room;
    return floor.nearestRoom(avatar,true);
  }
  int agentAt(int slot, int seat) const {
    const int room=floor.room(slot);
    if (room<0 || seat<0) return -1;
    if(floor.expanded) return occupants.at(slot*office::seatsPerBay+seat);
    const auto index=office::studioSeat((slot-roomSlots[room])*office::seatsPerBay+seat);
    const auto& names=rooms[room].agents;
    return index>=0 && static_cast<std::size_t>(index)<names.size() && !names[index].empty()?index:-1;
  }
  std::optional<Point> pointAt(float x,float y) const {
    if (!std::isfinite(x) || !std::isfinite(y) || x<area.x || y<area.y || x>=area.x+area.w || y>=area.y+area.h) return {};
    const auto offset=origin();
    return Point{(x-offset.x)/zoom+camera.x, (y-offset.y)/zoom+camera.y};
  }

  void follow(float dt) {
    Point goal{avatar.x-face*18,avatar.y-4};
    if (floor.solid(goal)) goal=floor.nearestOpen({avatar.x-heading.x*12,avatar.y-heading.y*12});
    float mix = reduced ? 1 : 1 - std::exp(-dt*5.5F);
    const auto previous=follower;
    if (length(follower,goal)>56 || floor.solid(follower) || !buddy.visible || reduced) follower=goal;
    else follower=floor.walk(follower,{(goal.x-follower.x)*mix,(goal.y-follower.y)*mix});
    const auto walked=length(previous,follower);
    if (walked>.2F && walked<30) buddyYaw=std::atan2(follower.x-previous.x,follower.y-previous.y);
    buddyStride=dt>0 ? std::min(1.F,walked/(dt*115)) : 0;
    const auto want = desiredCamera();
    const float w = area.w/zoom, h = area.h/zoom;
    const bool lost = std::abs(want.x-camera.x)>w*.55F || std::abs(want.y-camera.y)>h*.55F;
    mix = lost || reduced ? 1 : 1 - std::exp(-dt*7.5F);
    camera = {std::lerp(camera.x,want.x,mix), std::lerp(camera.y,want.y,mix)};
  }

  void cancel() {
    inspect=false;
    arrival={-1,-1};
    route.clear();
    next = 0;
    going = goingAgent = -1;
  }

  void plan(Point destination) {
    route = floor.route(avatar,floor.nearestOpen(destination));
    next = 0;
    if (route.empty()) cancel();
  }

  void chooseRoom(int room,int agent=-1,bool interact=false) {
    cancel();
    if (room < 0 || static_cast<std::size_t>(room) >= roomSlots.size()) return;
    if (agent>=0 && static_cast<std::size_t>(agent)>=rooms[room].agents.size()) agent=-1;
    inspect=interact;
    selected = going = room;
    goingAgent = agent;
    const auto spot=agent<0?roomSlots[room]*office::seatsPerBay+1:
      floor.expanded?desks.at(agent):roomSlots[room]*office::seatsPerBay+office::studioSeat(agent);
    auto door = floor.door(spot/office::seatsPerBay);
    door.x=office::agentPosition(door,spot%office::seatsPerBay).x;
    if(interact && agent<0)door=office::projectApproach(floor.center(roomSlots[room]));
    if (!interact && length(avatar,door) > 1600.F) {
      // The lift brings a distant office into reach. The last aisle
      // and the approach to the selected desk are still walked.
      avatar = {floor.rail(door.x),door.y+office::hallway-office::apron};
      follower = {avatar.x-14,avatar.y-5};
      camera = desiredCamera();
      pulse = reduced ? 0 : .65F;
    }
    plan(door);
  }

  void roundStart() {
    if (floor.expanded) return;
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
      const Point p{desk.x-43+range(5)*21, desk.y+49+range(2)*10};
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
      if (dist==0) {++next;continue;}
      // Each segment was swept against the same obstacles as manual
      // movement. Follow it exactly instead of sliding on one axis.
      const float ratio = std::min(available/dist,1.F);
      const Point delta{goal.x-avatar.x,goal.y-avatar.y};
      if (std::abs(delta.x)>.15F) face=delta.x<0 ? -1 : 1;
      if (std::abs(delta.x) >= std::abs(delta.y)) heading={static_cast<float>(face),0};
      else heading={0,delta.y<0 ? -1.F : 1.F};
      avatar=ratio==1 ? goal : Point{std::lerp(avatar.x,goal.x,ratio),std::lerp(avatar.y,goal.y,ratio)};
      moving=true;
      if(avatar==goal)++next;
      available-=dist;
    }
    if (next>=route.size()){
      const auto hit=inspect?std::pair{going,goingAgent}:std::pair{-1,-1};
      cancel();
      arrival=hit;
    }
  }

  void stations(office::Scene& scene, int slot, Point p, float time) const {
    const int index=floor.room(slot);
    const auto& room=rooms[index];
    const auto first=(slot-roomSlots[index])*office::seatsPerBay;
    const auto style=projectStyle(room);
    const auto title=room.title.empty()?std::string_view("Session"):std::string_view(room.title);
    bool lounge=false;
    if (floor.expanded) {
      for(int seat=0;seat<office::seatsPerBay;++seat){
        const int i=agentAt(slot,seat);
        if(i>=0){lounge=!onDuty(room,i);break;}
      }
      office::bench(scene,p,first==0,lounge);
      if(first==0) {
        scene.rect(p.x-70,p.y-73,116,22,office::ink);
        scene.rect(p.x-70,p.y-73,116,2,office::peach);
        scene.center({p.x-12,p.y-69},12,110,title,office::ivory);
        office::projectTerminal(scene,p);
      }
    } else if (first==0) {
      office::projectTerminal(scene,p);
      scene.rect(p.x-55,p.y-71,100,20,office::ink);
      scene.rect(p.x-55,p.y-71,2,20,signal(room.status,live(room.status)));
      scene.center({p.x-4,p.y-70},9,94,room.project.empty()?title:std::string_view(room.project),office::ivory);
      scene.center({p.x-4,p.y-60},8,94,room.project.empty()?std::string_view(room.status):title,0xb7c9df);
    } else {
      const auto range=std::to_string(first)+" – "+std::to_string(std::min(first+2,static_cast<int>(room.agents.size())-1));
      scene.rect(p.x-55,p.y-69,116,15,office::ink);
      scene.center({p.x-23,p.y-66},9,59,title,office::ivory);
      scene.center({p.x+34,p.y-66},8,52,range,office::mint);
    }
    for (int seat=0;seat<office::seatsPerBay;++seat) {
      const auto i=agentAt(slot,seat);
      if (i<0) {
        if(floor.expanded)office::plant(scene,office::agentPosition(p,seat).x,p.y-4,style+seat,true);
        else office::sideTable(scene,office::agentPosition(p,seat),style+seat);
        continue;
      }
      const std::string_view status=static_cast<std::size_t>(i)<room.states.size() && !room.states[i].empty() ?
        std::string_view(room.states[i]) : (i==0 && !room.status.empty()?std::string_view(room.status):"Idle");
      const auto running=live(status);
      const auto at=office::agentPosition(p,seat);
      if ((going==index && goingAgent==i) ||
          (floor.slotAt(avatar)==slot && floor.nearestRoom(avatar,true)==index && std::abs(avatar.x-at.x)<=22)) {
        scene.rect(at.x-16,p.y+29,32,1,office::mint);
        scene.rect(at.x-18,p.y+27,2,3,office::mint);
        scene.rect(at.x+16,p.y+27,2,3,office::mint);
      }
      auto shell=style;
      for(unsigned char c:i<int(room.agentKeys.size())?room.agentKeys[i]:room.agents[i])shell=(shell^c)*16777619u;
      office::station(scene,at,room.agents[i],status,i==0,
        signal(status,running),running && !reduced,time,shell,floor.expanded,lounge);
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

void World::setExpanded(bool expanded) {
  if (impl->floor.expanded==expanded) return;
  impl->cancel();
  if (expanded) {
    auto hall=std::make_unique<Impl>();
    hall->floor.expanded=true;
    hall->buddy=impl->buddy;
    hall->reduced=impl->reduced;
    hall->area=impl->area;
    hall->officeView=std::move(impl);
    impl=std::move(hall);
  } else {
    auto normal=std::move(impl->officeView);
    normal->area=impl->area;
    normal->buddy=impl->buddy;
    normal->reduced=impl->reduced;
    impl=std::move(normal);
  }
  resize(impl->area);
}

void World::updateRooms(std::span<const Room> rooms) {
  auto& state = *impl;
  if (sameRooms(state.rooms,rooms)) return;
  // A refresh can change who occupies a seat even when counts are unchanged.
  const bool interact=state.inspect;
  const int oldRoom=state.going;
  const int oldAgent=state.goingAgent;
  const auto key=oldRoom>=0 && oldAgent>=0 && oldAgent<int(state.rooms[oldRoom].agentKeys.size())
    ? state.rooms[oldRoom].agentKeys[oldAgent] : std::string{};
  const auto restoreRoute=[&](int room, bool layoutChanged) {
    if (room<0) {state.cancel();return;}
    int agent=oldAgent;
    if (!key.empty()) {
      const auto& keys=state.rooms[room].agentKeys;
      const auto found=std::find(keys.begin(),keys.end(),key);
      if (found==keys.end()) {state.cancel();return;}
      agent=int(found-keys.begin());
    }
    if(agent>=int(state.rooms[room].agents.size())){state.cancel();return;}
    if (layoutChanged || agent!=oldAgent) state.chooseRoom(room,agent,interact);
  };
  if (rooms.size()==state.rooms.size() &&
      std::equal(rooms.begin(),rooms.end(),state.rooms.begin(),[&](const Room& a,const Room& b) {
        if(a.id!=b.id || a.agents.size()!=b.agents.size())return false;
        if(state.floor.expanded)for(int i=1;i<int(a.agents.size());++i)
          if(onDuty(a,i)!=onDuty(b,i))return false;
        return true;
      })) {
    state.rooms.assign(rooms.begin(),rooms.end());
    if(oldRoom>=0) restoreRoute(oldRoom,false);
    return;
  }
  std::size_t bays=0;
  for (const auto& room:rooms) {
    if(state.floor.expanded){
      int active=0,rest=0;
      for(int i=1;i<int(room.agents.size());++i)(onDuty(room,i)?active:rest)++;
      const auto tables=[](int n){return (n+office::seatsPerBay-1)/office::seatsPerBay;};
      bays+=1+tables(active)+tables(rest);
    }else bays+=bayCount(room);
    if (bays>std::numeric_limits<int>::max()/int(office::pitchY))
      throw std::length_error("The studio room catalog is too large");
  }
  const auto identifier = [&](int index) {
    return index>=0 && static_cast<std::size_t>(index)<state.rooms.size()?state.rooms[index].id:std::string{};
  };
  const auto destination = identifier(state.going);
  const auto marked = identifier(state.selected);
  const auto previousNearby = state.nearby();
  const auto nearID = identifier(previousNearby);
  const Point previousDesk = previousNearby>=0 ? state.floor.center(state.roomSlots[previousNearby]) : Point{};
  // Keep the relative order of existing projects when the feed reorders.
  // Consecutive bays belong to the same project, including across row breaks.
  std::vector<int> order;
  order.reserve(rooms.size());
  std::vector<bool> placed(rooms.size());
  if (!state.rooms.empty() && rooms.size()>1) {
    std::unordered_map<std::string,int> incoming;
    for (std::size_t i=0;i<rooms.size();++i)
      if (!rooms[i].id.empty()) incoming.emplace(rooms[i].id,static_cast<int>(i));
    for (int previous:state.floor.slots) {
      if(previous<0)continue;
      auto entry=incoming.find(state.rooms[previous].id);
      if (entry!=incoming.end() && !placed[entry->second]) {
        placed[entry->second]=true;
        order.push_back(entry->second);
      }
    }
  }
  for (std::size_t i=0;i<rooms.size();++i)
    if (!placed[i]) order.push_back(static_cast<int>(i));
  const bool entering=state.floor.expanded && !rooms.empty() &&
    (state.rooms.empty() || state.rooms.front().id!=rooms.front().id);
  const Point oldEntrance=state.floor.expanded && !state.rooms.empty() ?
    state.floor.center(state.roomSlots[0]) : Point{};
  state.floor.columns=state.floor.expanded ? std::max(5,logicalColumns(bays)|1) : logicalColumns(bays);
  state.rooms.assign(rooms.begin(),rooms.end());
  state.roomSlots.resize(rooms.size());
  auto& slots=state.floor.slots;
  slots.clear();
  slots.reserve(bays);
  for (int index:order) {
    state.roomSlots[index]=static_cast<int>(slots.size());
    slots.insert(slots.end(),bayCount(rooms[index]),index);
  }
  state.floor.rows=std::max(state.floor.expanded?3:2,(static_cast<int>(bays)+state.floor.columns-1)/state.floor.columns);
  if (state.floor.expanded && !rooms.empty()) {
    state.factoryLayout();
    const auto door=state.floor.center(state.roomSlots[0]);
    if(entering || door!=oldEntrance) {
      // The detail packet can arrive after the initial one-person hall.
      // Keep the entire view anchored to the entry as the floor grows.
      state.cancel();
      state.avatar=entering ? Point{door.x,door.y+office::hallway} :
        Point{state.avatar.x+door.x-oldEntrance.x,state.avatar.y+door.y-oldEntrance.y};
      state.avatar=state.floor.nearestOpen(state.avatar);
      state.follower={state.avatar.x-16,state.avatar.y};
      state.camera=state.desiredCamera();
    }
  }
  const int near=state.findRoom(nearID);
  if (!state.floor.expanded && near>=0) {
    const auto desk=state.floor.center(state.roomSlots[near]);
    const Point delta{desk.x-previousDesk.x,desk.y-previousDesk.y};
    state.avatar={state.avatar.x+delta.x,state.avatar.y+delta.y};
    state.follower={state.follower.x+delta.x,state.follower.y+delta.y};
  }
  state.avatar=state.floor.nearestOpen(state.avatar);
  for (auto& chip : state.chips) chip.position=state.floor.nearestOpen(chip.position);
  state.selected=state.findRoom(marked);
  if(oldRoom>=0)restoreRoute(state.findRoom(destination),true);
  else if(oldRoom==-2)state.plan({office::lobbyComputer.x,office::lobbyComputer.y+10});
  else state.cancel();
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

void World::walkToAgent(int room,int agent) { impl->chooseRoom(room,agent); }

int World::nearbyAgent() const {
  const auto& state=*impl;
  if (state.floor.nearestRoom(state.avatar,true)<0) return -1;
  const auto slot=state.floor.slotAt(state.avatar);
  const auto desk=state.floor.center(slot);
  return state.agentAt(slot,office::seatAt({state.avatar.x,desk.y},desk));
}

void World::click(float x, float y) {
  auto& state=*impl;
  const auto inside=state.pointAt(x,y);
  if (!inside) return;
  state.cancel();
  state.selected=-1;
  const auto [room,agent]=targetAt(x,y);
  if(room==-2){
    state.going=-2;
    state.inspect=true;
    state.plan({office::lobbyComputer.x,office::lobbyComputer.y+10});
  }else if(room>=0)state.chooseRoom(room,agent,true);
  else state.plan(*inside);
}

void World::cancelTravel() { impl->cancel(); }
std::pair<int,int> World::takeArrival() {return std::exchange(impl->arrival,std::pair{-1,-1});}

std::pair<int,int> World::targetAt(float x,float y) const {
  const auto& state=*impl;
  const auto point=state.pointAt(x,y);
  if (!point) return {-1,-1};
  if (!state.floor.expanded && office::lobbyHit(*point)) return {-2,-1};
  const auto index=state.floor.stationAt(*point);
  if (index<0) return {-1,-1};
  const auto slot=state.floor.slotAt(*point);
  const auto desk=state.floor.center(slot);
  if(slot==state.roomSlots[index] && office::projectComputerHit(*point,desk))return {index,-1};
  const auto agent=state.agentAt(slot,office::seatAt(*point,desk));
  if(agent<0)return {-1,-1};
  return {index,agent};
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
  if(state.floor.expanded) {
    if(state.rooms.empty()){canvas.unclip();return;}
    office::hallFloor(scene,state.floor,projectStyle(state.rooms.front()));
    // A short dotted path follows the actual aisle turns, including
    // floor clicks. It never spans the full length of a large archive.
    Point from=state.avatar;
    float distance=10;
    int dots=0;
    for(auto i=state.next;i<state.route.size() && dots<8;++i){
      const Point to=state.route[i];
      const float span=length(from,to);
      while(distance<=span && dots<8){
        const float t=distance/span;
        scene.rect(std::lerp(from.x,to.x,t)-1,std::lerp(from.y,to.y,t)-1,3,3,office::mint,.9f-dots*.08f);
        distance+=10;
        ++dots;
      }
      distance-=span;
      from=to;
    }
  } else office::flooring(scene,state.floor);
  const float time=state.reduced?0:state.clock;
  const int near=state.nearby();
  const auto& floor=state.floor;
  // Skip whole bays before building geometry or measuring UTF-8 labels.
  const auto [firstRow,firstCol,lastRow,lastCol]=visibleBays(floor,scene.top,{scene.right(),scene.bottom()});
  if(!floor.expanded)for (int row=firstRow;row<=lastRow;++row) for (int col=firstCol;col<=lastCol;++col) {
    const int slot=row*floor.columns+col;
    const auto p=floor.center(slot);
    const int index=floor.room(slot);
    if (index<0) {
      if (floor.scenery(slot)) office::lounge(scene,p,slot);
      continue;
    }
    const auto& room=state.rooms[index];
    office::roomShell(scene,p,projectStyle(room),signal(room.status,live(room.status)),
      index==near || index==state.selected);
  }
  for (std::size_t i=0;i<state.chips.size();++i) {
    const auto& chip=state.chips[i];
    if (!chip.taken) office::chip(scene,chip.position,time,static_cast<unsigned>(i),!state.reduced);
  }
  if (state.glint>0 && !state.reduced) office::pickup(scene,state.spark,state.glint);

  bool avatarDrawn=false,buddyDrawn=!state.buddy.visible;
  const auto drawPlayer=[&] {
    office::player(scene,state.avatar,state.heading,state.face,state.moving && !state.reduced,time);
    if (state.pulse>0)
      scene.rect(state.avatar.x-10,state.avatar.y+5,20,1,office::mint,state.pulse);
    avatarDrawn=true;
  };
  const auto drawBuddy=[&] {
    if (state.follower.x>=scene.top.x-18 && state.follower.x<=scene.right()+18 &&
        state.follower.y>=scene.top.y && state.follower.y<=scene.bottom()+30) {
      scene.rect(state.follower.x-8,state.follower.y,17,3,office::ink,.65F);
      studio::drawAvatar(canvas,{
        .x=scene.atX(state.follower.x), .y=scene.atY(state.follower.y), .height=26*scene.zoom,
        .yaw=state.buddyYaw, .time=time, .stride=state.buddyStride,
        .amplitude=state.buddy.speaking ? std::max(0.F,finiteAxis(state.buddy.amplitude)) : 0.F,
        .look=state.buddy.look, .reduced=state.reduced || !state.buddy.animated, .name=state.buddy.name,
      });
    }
    buddyDrawn=true;
  };
  const auto paintPeople=[&](float y) {
    if (!buddyDrawn && state.follower.y<=y && (avatarDrawn || state.follower.y<=state.avatar.y)) drawBuddy();
    if (!avatarDrawn && state.avatar.y<=y) drawPlayer();
    if (!buddyDrawn && state.follower.y<=y) drawBuddy();
  };

  for (int row=firstRow;row<=lastRow;++row) {
    // The rear aisle runs behind the worktops but in front of their
    // overhead labels. Keep the player visible approaching the wall PC.
    paintPeople(floor.center(row*floor.columns).y-office::roomBack);
    for (int col=firstCol;col<=lastCol;++col) {
      const int slot=row*floor.columns+col;
      const auto p=floor.center(slot);
      const int index=floor.room(slot);
      if (index<0) continue;
      state.stations(scene,slot,p,time);
    }
  }
  paintPeople(std::numeric_limits<float>::max());
  canvas.unclip();
}

void World::selfTest() {
  check(office::badgeName("Atlas 02")=="Atlas02" && office::badgeName("Finch")=="Finch" &&
        office::badgeName("Żółty 101")=="Żół…101","Factory badges must preserve short names and identifying suffixes");
  check(live("Running") && !live("Paused") && !live("Inactive") && !live("Recorded") && !live("Done"),
    "Only genuinely working operators should animate");
  for(bool expanded:{false,true}){
    office::Floor floor;
    floor.expanded=expanded;
    floor.slots={0,1,2,3,4,5};
    const Point start{100,204}, end{469,204};
    check(floor.route(start,end)==std::vector<Point>{end},"Open aisles must not backtrack to a rail");
    for(int from=0;from<6;++from)for(int to=0;to<6;++to){
      auto point=floor.door(from);
      const auto goal=office::projectApproach(floor.center(to));
      const auto path=floor.route(point,goal);
      check(!path.empty() && path.back()==goal && path==floor.route(point,goal),"PC routes must be deterministic and complete");
      for(auto next:path){
        check(floor.clear(point,next),"A route crossed a wall or a worktop");
        point=next;
      }
    }
  }
  World world;
  world.resize({17,62,925,654});
  world.updateRooms({{"review","Review desk","Running",2,"Orchard",{"Finch","Lumen"}},
    {"timing","Timing desk","Paused",0,"Cut room"}});
  auto& state=*world.impl;
  check(!state.floor.solid(state.avatar), "Spawn must be walkable");
  check(state.floor.columns==3 && state.floor.width()*state.zoom<=state.area.w,
    "Initial office must frame all three bays in the standard viewport");
  check(world.goal()>=4, "A fresh board must have reachable chips");
  const auto desk=state.floor.center(state.roomSlots[0]);
  const auto screen=[&](Point point) {
    const auto offset=state.origin();
    return Point{offset.x+(point.x-state.camera.x)*state.zoom,offset.y+(point.y-state.camera.y)*state.zoom};
  };
  const auto main=screen(office::lobbyComputer);
  const auto lead=screen(office::agentPosition(desk,1));
  const auto robot=screen(office::agentPosition(desk,0));
  const auto computer=screen(office::projectComputer(desk));
  check(world.targetAt(main.x,main.y)==std::pair{-2,-1}, "The lobby computer must have its own hit target");
  check(world.targetAt(lead.x,lead.y)==std::pair{0,0}, "The standing orchestrator belongs at center");
  check(world.targetAt(robot.x,robot.y)==std::pair{0,1}, "The named robot hit must preserve its visible index");
  check(world.targetAt(computer.x,computer.y)==std::pair{0,-1}, "The project computer must open its session");
  const auto arrive=[&](int index,int agent){
    check(world.takeArrival().first==-1 && !world.impl->route.empty(),"Do not inspect before walking");
    for(int i=0;i<600 && !world.impl->route.empty();++i){
      check(world.takeArrival().first==-1,"Do not inspect while still moving");
      const auto before=world.impl->avatar;
      world.step(1.F/60,0,0);
      check(length(before,world.impl->avatar)<3.6F && !world.impl->floor.solid(world.impl->avatar),
        "Walking must maintain speed and avoid obstacles");
    }
    check(world.takeArrival()==std::pair{index,agent} && world.takeArrival().first==-1,"Arrival must inspect the clicked target once");
  };
  world.click(computer.x,computer.y);
  world.step(1.F/60,1,0);
  check(world.target()==-1 && world.takeArrival().first==-1,"Manual movement cancels a pending interaction");
  world.click(robot.x,robot.y);
  world.click(computer.x,computer.y);
  arrive(0,-1);
  check(state.avatar==office::projectApproach(desk) && world.nearby()==0 && world.nearbyAgent()==-1,
    "The project PC has a separate approach from the lead and worker seats");
  world.click(main.x,main.y);
  arrive(-2,-1);
  check(length(state.avatar,office::lobbyComputer)==10,"The lobby computer must be reached before opening");
  world.click(lead.x,lead.y);
  world.cancelTravel();
  check(state.route.empty() && world.takeArrival().first==-1,"Cancelling travel must clear the pending interaction");
  world.walkTo(0);
  for(int n=0;n<420 && world.target()>=0;++n)world.step(1.F/60,0,0);
  check(world.nearby()==0 && world.nearbyAgent()==0,"Session arrival must select the orchestrator");
  world.walkToAgent(0,1);
  for(int n=0;n<420 && world.target()>=0;++n)world.step(1.F/60,0,0);
  check(world.nearbyAgent()==1,"The worker must still be individually reachable");
  state.avatar={desk.x+40,desk.y+office::hallway};
  for (int i=0;i<38;++i) world.step(1.F/60,0,-1);
  check(state.avatar.y>=desk.y+office::roomFront+office::radius-.01F, "The front wall must block walking outside a doorway");
  const Point inside{desk.x-70,desk.y-34};
  const auto click=screen(inside);
  check(world.targetAt(click.x,click.y)==std::pair{-1,-1},"Empty floor must not open the project computer");
  world.click(click.x,click.y);
  for (int i=0;i<300 && !state.route.empty();++i) world.step(1.F/60,0,0);
  check(length(state.avatar,inside)<1 && world.target()==-1, "Right-clicking room floor must walk to the chosen floor point");
  state.avatar={desk.x,desk.y+29};
  for (int i=0;i<60;++i) world.step(1.F/60,0,-1);
  check(state.avatar.y>=desk.y+office::deskFront+office::radius-.01F, "Desk collision must block walking through");
  state.avatar={desk.x,desk.y-31};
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

  Room crew{"5","Working session","Running",40,"Test",{"Lead"},{"Running"}};
  for (int i=1;i<=7;++i) {
    crew.agents.push_back("Worker "+std::to_string(i));
    crew.states.emplace_back("Paused");
  }
  world.resize({0,0,925,654});
  world.setReducedMotion(true);
  world.updateRooms({crew});
  world.walkToAgent(0,7);
  for (int i=0;i<480 && world.target()>=0;++i) world.step(1.F/60,0,0);
  check(world.nearbyAgent()==7, "Extra desks must be reachable beyond five workers");
  const auto lastBay=state.floor.center(2);
  const auto pc=screen({lastBay.x,lastBay.y-7});
  check(world.targetAt(pc.x,pc.y)==std::pair{0,7}, "A worker's monitor must select its owner");
  const auto empty=screen(office::agentPosition(lastBay,2));
  check(world.targetAt(empty.x,empty.y)==std::pair{-1,-1}, "Counts cannot create unnamed agents");
  crew.states[7]="Done";
  world.updateRooms({crew});
  check(state.rooms[0].states[7]=="Done" && world.nearbyAgent()==7, "A status update must preserve focus");
  crew.agentKeys={"0","one","two","three","four","five","six","seven"};
  world.updateRooms({crew});
  const auto employee=screen(office::agentPosition(desk,0));
  world.click(employee.x,employee.y);
  std::swap(crew.agents[1],crew.agents[2]);
  std::swap(crew.agentKeys[1],crew.agentKeys[2]);
  world.updateRooms({crew});
  arrive(0,2);
  check(world.nearbyAgent()==2,"Moving to a worker must follow their identity after a reorder");
  world.walkToAgent(0,7);
  for(int i=0;i<480 && world.target()>=0;++i)world.step(1.F/60,0,0);
  const auto saved=state.avatar;
  const auto score=world.collected();
  world.setExpanded(true);
  world.resize({0,0,1240,616});
  world.updateRooms({crew});
  const auto& hall=*world.impl;
  const auto deskHit=[&](Point p) {
    return world.targetAt(hall.origin().x+(p.x-hall.camera.x)*hall.zoom,
                          hall.origin().y+(p.y-hall.camera.y)*hall.zoom);
  };
  const auto front=hall.floor.center(hall.roomSlots.at(0));
  check(deskHit(office::projectComputer(front))==std::pair{0,-1},"Factory PC must open the active project");
  check(deskHit(office::agentPosition(front,1))==std::pair{0,0},"Factory lead must own the center hit target");
  check(!hall.floor.solid({front.x+office::roomHalf,front.y-30}),"Factory desks must have no enclosing walls");
  const auto hallClick=[&](Point p){
    world.click(hall.origin().x+(p.x-hall.camera.x)*hall.zoom,
                hall.origin().y+(p.y-hall.camera.y)*hall.zoom);
  };
  hallClick(office::projectComputer(front));
  arrive(0,-1);
  check(hall.avatar==office::projectApproach(front),"A Factory PC click must walk to the wall terminal");
  const auto position=[&](int i){
    const int seat=hall.desks.at(i);
    return office::agentPosition(hall.floor.center(seat/office::seatsPerBay),seat%office::seatsPerBay);
  };
  hallClick(position(7));
  arrive(0,7);
  check(world.nearbyAgent()==7,"Workers at the break table must remain selectable");
  hallClick(position(7));
  crew.states[7]="Running";
  world.updateRooms({crew});
  arrive(0,7);
  check(world.nearbyAgent()==7 && onDuty(crew,7),"Returning workers must move to PCs without losing their identity");
  crew.states[7]="Done";
  world.updateRooms({crew});
  for(int worker=1;worker<=7;++worker){
    world.walkToAgent(0,worker);
    for(int i=0;i<480 && world.target()>=0;++i)world.step(1.F/60,0,0);
    check(world.nearbyAgent()==worker,"Open aisles must reach each worker");
  }
  world.walkToAgent(0,1);
  std::swap(crew.agents[1],crew.agents[2]);
  std::swap(crew.agentKeys[1],crew.agentKeys[2]);
  world.updateRooms({crew});
  for(int i=0;i<480 && world.target()>=0;++i)world.step(1.F/60,0,0);
  check(world.nearbyAgent()==2,"Factory routes follow the worker after a refresh");
  crew.id="6";
  world.updateRooms({crew});
  check(hall.avatar==Point{front.x,front.y+office::hallway},"Project changes must start at the entrance");
  crew.agents.resize(25001,"Archive");
  crew.states.resize(25001,"Recorded");
  world.updateRooms({crew});
  check(world.goal()==0 && world.impl->floor.expanded, "The hall must have an independent open floor");
  const auto newFront=hall.floor.center(hall.roomSlots.at(0));
  check(hall.avatar==Point{newFront.x,newFront.y+office::hallway},"Async roster growth must preserve the entrance");
  const auto middle=hall.floor.center(hall.floor.columns*10+5);
  const auto visible=visibleBays(hall.floor,{middle.x-81,middle.y-73},{middle.x+81,middle.y+48});
  check(visible.firstRow==10 && visible.lastRow==10 && visible.firstCol==5 && visible.lastCol==5,
    "Fully hidden adjacent workstations should not be built");
  const auto edge=visibleBays(hall.floor,middle,{middle.x+office::pitchX-81,middle.y+office::pitchY-72});
  check(edge.lastRow==11 && edge.lastCol==6,"Partly visible signs and walls must remain drawn");
  const auto originalSeats=hall.desks;
  crew.states[25000]="Running";
  world.updateRooms(std::span{&crew,1});
  check(hall.desks[25000]!=originalSeats[25000] && hall.occupants[hall.desks[25000]]==25000,
    "Reusing the seat order must still move a returning worker to a staffed bench");
  crew.states[25000]="Recorded";
  world.updateRooms(std::span{&crew,1});
  check(hall.desks==originalSeats,"Restoring duty groups must restore every desk");
  world.walkToAgent(0,25000);
  for (int i=0;i<480 && world.target()>=0;++i) world.step(1.F/60,0,0);
  check(world.nearbyAgent()==25000, "The last historical desk must scroll into view");
  const auto far=position(25000);
  const auto center=hall.floor.center(hall.roomSlots.at(0));
  const Point entrance{center.x,center.y+office::hallway};
  check(position(0).x==center.x && hall.roomSlots[0]%hall.floor.columns==hall.floor.columns/2,"Factory lead must be centered at the entrance");
  int previous[2]={};
  for(int i=1;i<=25000;++i){
    const bool active=onDuty(crew,i);
    int& last=previous[active];
    if(last)check(length(entrance,position(i))>=length(entrance,position(last)),"Seat proximity must follow recency within each group");
    last=i;
    const auto slot=hall.desks[i]/office::seatsPerBay;
    for(int seat=0;seat<office::seatsPerBay;++seat){
      const int worker=hall.agentAt(slot,seat);
      check(worker<0 || onDuty(crew,worker)==active,"Former workers must sit at separate tables");
    }
  }
  check(deskHit(far)==std::pair{0,25000}, "The hall must retain the original roster index after scrolling");
  world.step(1.F/60,1,0);
  world.setExpanded(false);
  check(world.impl->avatar==saved && world.collected()==score && world.nearbyAgent()==7,
    "Returning from the hall must preserve the office and round");
}

} // namespace studio

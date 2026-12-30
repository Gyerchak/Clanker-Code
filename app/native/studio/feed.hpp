#pragma once
#include "world.hpp"
#include <algorithm>
#include <array>
#include <cerrno>
#include <charconv>
#include <cstdio>
#include <fcntl.h>
#include <iostream>
#include <stdexcept>
#include <string_view>
#include <unistd.h>

namespace studio {
struct Card { std::string kind, title, detail, key{}, screenKey{}; };
struct Screen { std::string name, key, kind, messageKey; };
struct Worker {
  std::string key, name, status, info, task, progress;
  bool operator==(const Worker&) const = default;
};
using Cards=std::array<std::vector<Card>,3>;

// A local parent owns all path resolution. The client can request a numbered
// desk or one of three built-in lines. No commands, credentials or filenames
// are accepted from the game as actions.
class Feed {
  std::string pending, nextLabel, loadingId;
  std::vector<Room> next;
  Cards nextCards;
  std::vector<Screen> nextScreens;
  std::vector<Worker> nextCrew;
  std::string nextProject, photoId;
  unsigned serial=0, photoSerial=0;
  std::size_t readingPhoto=0;
  int mode=-1, page=0, angle=0;
  static unsigned number(std::string_view s) {
    unsigned value=0;
    auto [end,error]=std::from_chars(s.data(),s.data()+s.size(),value);
    if(error!=std::errc{} || end!=s.data()+s.size())throw std::runtime_error("Invalid media response");
    return value;
  }
  static constexpr int practiceArchive=18;
  static constexpr std::size_t pixelBytes=544u*306u*4u;
  bool catalog=false, factoryCatalog=false;
  static bool handle(std::string_view s) {
    return !s.empty() && s.size()<12 && s.find_first_not_of("0123456789")==s.npos;
  }
public:
  enum class Request { none, studio, factory };
  Request request=Request::none;
  bool linked=false, quit=false, focus=false;
  std::uint64_t projectRevision=0;
  std::vector<Room> projects;
  std::uint64_t revision=0, cardRevision=0, crewRevision=0;
  std::vector<Worker> crew;
  std::string workspace="Practice floor", detailId, bubble;
  std::vector<Room> rooms;
  Cards cards;
  std::vector<Screen> screens;
  std::vector<unsigned char> photo;
  std::string project, photoOwner;
  std::uint64_t imageRevision=0;
  int picture=-1, requestedImage=-1, pages=1;
  bool finished=false;
  int photoWidth() const { return photo.size()==pixelBytes*9?1632:544; }
  int photoHeight() const { return photoWidth()*9/16; }
  float level=0;
  Buddy buddy;
  bool enabled=false, polish=false;

  void command(std::string_view op,std::string_view key={}) {
    if (!linked) return;
    std::cout << op;
    if (!key.empty()) std::cout << '\t' << key;
    std::cout << '\n' << std::flush;
    if (!std::cout) quit=true;
  }
  void stopMedia() {
    if(requestedImage>=0 && !finished)command("STOP");
    requestedImage=picture=-1;
    photo.clear();photoOwner.clear();
    finished=false;pages=1;
  }
  // 0 is a silent rail still, 1 active playback, 2 a higher-resolution still.
  void requestImage(int index,int view=0,int sheet=0,int rotation=0,bool replay=false) {
    if(index<0 || index>=int(screens.size()))return;
    if(!replay && index==requestedImage && view==mode && sheet==page && rotation==angle)return;
    if(index!=requestedImage){photo.clear();picture=-1;pages=1;}
    requestedImage=index;mode=view;page=sheet;angle=rotation;finished=false;
    if(++serial==0)++serial;
    command("MEDIA",detailId+"\t"+screens[index].key+"\t"+std::to_string(serial)+"\t"+
      std::to_string(view)+"\t"+std::to_string(page)+"\t"+std::to_string(angle));
  }
  void connect() {
    int flags=fcntl(STDIN_FILENO,F_GETFL);
    if (flags<0 || fcntl(STDIN_FILENO,F_SETFL,flags|O_NONBLOCK)<0)
      throw std::runtime_error("Can't connect to the session window");
    linked=true;
    workspace="Opening local sessions…";
  }
  void consume(std::string_view line) {
    std::array<std::string_view,8> v{};
    for(auto& col:v) {
      auto pos=line.find('\t');
      col=line.substr(0,pos);
      if(pos==line.npos)break;
      line.remove_prefix(pos+1);
    }
    const auto op=v[0];
    if(op=="C" || op=="FC") {
      next.clear(); nextLabel=v[1]; catalog=true; factoryCatalog=op=="FC";
    }
    else if(op==(factoryCatalog?"FR":"R")&&catalog&&handle(v[1])) {
      int n=0;
      for(char ch:v[4]) if(ch>='0'&&ch<='9')n=std::min(n*10+(ch-'0'),99999999);
      next.push_back({std::string(v[1]),std::string(v[2]),std::string(v[3]),n,std::string(v[5]),{}});
      if(!factoryCatalog && handle(v[6])) next.back().factoryId=v[6];
    } else if(op==(factoryCatalog?"FN":"N")&&catalog&&!next.empty()&&next.back().id==v[1]&&!v[2].empty()) {
      next.back().agents.emplace_back(v[2]);
      next.back().states.emplace_back(v[3]);
      next.back().agentKeys.emplace_back(v[4]);
    } else if(op==(factoryCatalog?"FEND":"END")&&catalog) {
      if(factoryCatalog){projects.swap(next);++projectRevision;}
      else {rooms.swap(next);workspace.swap(nextLabel);++revision;}
      next.clear();catalog=false;
    } else if(op=="FACTORY" || op=="STUDIO") {
      request=op=="FACTORY"?Request::factory:Request::studio;
      focus=true;
    } else if(op=="P") {
      buddy={std::string(v[1]),std::string(v[2]),v[3]=="1",v[4]!="0"};
      bubble=v[5]; enabled=v[6]=="1"; polish=v[7]=="pl";
      buddy.visible=enabled;
    } else if(op=="L"){
      int n=0;
      for(char ch:v[1])if(ch>='0'&&ch<='9')n=std::min(n*10+(ch-'0'),100);
      level=float(n)*.01f;
    } else if(op=="PIX" && handle(v[1])) {
      photoId=v[1];photoSerial=number(v[2]);readingPhoto=number(v[3]);
      if(readingPhoto!=pixelBytes && readingPhoto!=pixelBytes*9)throw std::runtime_error("Invalid media frame");
    } else if(op=="MEDIAEND" && v[1]==detailId && number(v[2])==serial && requestedImage>=0) {
      finished=true;
      auto count=number(v[3]);
      if(!count){photo.clear();picture=requestedImage;photoOwner=detailId;}
      pages=int(std::clamp(count,1u,999999999u));
    } else if(op=="D"&&handle(v[1])) {
      loadingId=v[1];nextProject=v[2];nextScreens.clear();nextCrew.clear();
      for(auto& a:nextCards)a.clear();
    } else if(op=="S"&&!loadingId.empty()) {
      nextScreens.push_back({std::string(v[1]),std::string(v[2]),std::string(v[3]),std::string(v[4])});
    } else if(op=="G"&&!loadingId.empty()&&!v[1].empty()) {
      nextCrew.push_back({std::string(v[1]),std::string(v[2]),std::string(v[3]),std::string(v[4]),std::string(v[5]),std::string(v[6])});
    } else if(op=="DONE"&&!loadingId.empty()) {
      if(requestedImage>=0) {
        const auto& key=screens[requestedImage].key;
        auto found=std::find_if(nextScreens.begin(),nextScreens.end(),[&](const Screen& item){return item.key==key;});
        if(detailId!=loadingId || found==nextScreens.end())stopMedia();
        else {
          requestedImage=int(found-nextScreens.begin());
          if(picture>=0)picture=requestedImage;
        }
      }
      if(detailId!=loadingId||crew!=nextCrew)++crewRevision;
      crew.swap(nextCrew);
      detailId=loadingId;loadingId.clear();cards.swap(nextCards);screens.swap(nextScreens);
      project.swap(nextProject);++cardRevision;
    } else if(op=="FOCUS") focus=true;
    else if(op=="QUIT") quit=true;
    else if((op=="T"||op=="M"||op=="W")&&!loadingId.empty()) {
      auto& list=nextCards[op=="T"?0:op=="M"?1:2];
      list.push_back({std::string(v[1]),std::string(v[2]),std::string(v[3]),std::string(v[4]),std::string(v[5])});
    }
  }
  void poll() {
    if(!linked)return;
    std::array<char,32768> buf;
    for(int pass=0;pass<128;pass++) {
      auto size=read(STDIN_FILENO,buf.data(),buf.size());
      if(size<0&&(errno==EAGAIN||errno==EWOULDBLOCK||errno==EINTR))break;
      if(size<=0){quit=true;break;}
      pending.append(buf.data(),size);
      std::size_t start=0,end;
      for(;;) {
        if(readingPhoto) {
          if(pending.size()-start<readingPhoto)break;
          if(photoId==detailId && photoSerial==serial && requestedImage>=0){
            photo.assign(pending.data()+start,pending.data()+start+readingPhoto);
            picture=requestedImage; photoOwner=photoId; ++imageRevision;
          }
          start+=readingPhoto;readingPhoto=0;
          continue;
        }
        end=pending.find('\n',start);
        if(end==std::string::npos)break;
        consume(std::string_view(pending).substr(start,end-start));start=end+1;
      }
      pending.erase(0,start);
      if(!readingPhoto&&pending.size()>65536)throw std::runtime_error("Invalid session frame");
    }
  }
  void practice() {
    rooms={{"1","Orbit planner","Running",2},{"2","Coral garden","Idle",1},{"3","Pocket radio","Running",3},
      {"4","Clock tower","Paused",0},{"5","Sky atlas","Running",1},{"6","Lighthouse","Saved",0}};
    const std::string names[]={"Nova","Bram","Io","Delta","Fern","Ada"};
    for(std::size_t i=0;i<rooms.size();++i){
      auto& room=rooms[i];room.project=room.title;
      room.agents={"Director"};room.states={room.status};room.agentKeys={"0"};
      for(int j=0;j<room.workers;++j){
        room.agents.push_back(names[(i*3+j)%6]);
        room.states.push_back(room.status=="Running"?"Running":"Done");
        room.agentKeys.push_back(std::to_string(j+1));
      }
    }
    projects=rooms;
    for(std::size_t i=0;i<projects.size();++i) {
      rooms[i].factoryId=projects[i].id=std::to_string(i+101);
      projects[i].workers+=practiceArchive;
    }
    ++projectRevision;
    ++revision; buddy={"Lumen","sky",false,true};
  }
  void inspect(const Room& room) {
    if(linked) {command("INSPECT",room.id);return;}
    detailId=room.id;project=room.project;
    cards={};
    cards[0].push_back({room.status,room.title,"Practice desk. Walk the aisles and collect every energy cell. Press R to start a new round."});
    crew.clear();
    static const char* jobs[]={"Review the interface","Check the build","Organize the project screens","Inspect the logs"};
    for(int n=0;n<int(room.agents.size())-1+practiceArchive;++n) {
      const auto i=std::size_t(n+1);
      const auto name=i<room.agents.size()?room.agents[i]:"Unit "+std::to_string(i);
      const auto status=i<room.states.size()?room.states[i]:std::string("Done");
      crew.push_back({std::to_string(i),name,status,"Practice worker",jobs[n%4],status+" · "+room.title});
      if(i<room.agents.size())cards[0].push_back({"Worker · "+status,name,jobs[n%4]});
    }
    ++crewRevision;
    cards[1].push_back({"Guide","Welcome to "+room.title,"Launch /game in Clanker-Code to explore your live session desks, messages and recorded work."});
    ++cardRevision;
  }
};
}

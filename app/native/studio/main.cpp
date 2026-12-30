// Clanker-Code's local session studio. All game state is ephemeral.
// Session previews travel only over a pair of inherited anonymous pipes.
#include "feed.hpp"
#include "avatar.hpp"
#include <SDL.h>
#include <SDL_vulkan.h>
#include <chrono>
#include <cmath>
#include <csignal>
#include <filesystem>
#include <optional>

namespace studio {
namespace {
constexpr Color ink=0x0d1523, paper=0xeaf0f6, muted=0x9fb3ca, mint=0x81e6bf,
  peach=0xffc994, violet=0xc6b5fb, line=0x2a394f, well=0x172437, raised=0x22334b;
constexpr float top=64, foot=56, rowHeight=62;
constexpr const char* sections[]={"Tasks","Messages","Work"};
using Clock=std::chrono::steady_clock;
using std::string;
Color lamp(const string& s) {
  if(s.find("Running")!=s.npos||s=="Working")return mint;
  if(s=="Paused"||s=="Failed")return peach;
  if(s=="Saved")return violet;
  return muted;
}
string fold(string text){
  for(char& c:text)if(c>='A'&&c<='Z')c+='a'-'A';
  return text;
}
void popUtf8(string& s) {
  if(s.empty())return;
  auto i=s.size()-1;
  while(i>0&&(static_cast<unsigned char>(s[i])&192)==128)--i;
  s.resize(i);
}
bool hit(View b,float x,float y){return x>=b.x&&x<b.x+b.w&&y>=b.y&&y<b.y+b.h;}
void chip(Canvas& c,float x,float y,Color color){
  c.rect(x+3,y,9,15,color);
  c.rect(x,y+3,15,9,color);
  c.rect(x+4,y+3,7,9,0x765034);
  c.rect(x+6,y+5,3,5,0xffedb5);
  c.rect(x+3,y,6,2,paper);
}
void droid(Canvas& c,float x,float y,const Buddy& b,bool speaking,double t) {
  const Color shell=b.look=="violet"?violet:b.look=="amber"?peach:mint;
  const int bob=b.animated?int(std::sin(t*3)*1.5):0;
  y+=bob;
  c.rect(x+3,y+1,25,24,shell);
  c.rect(x,y+5,31,16,shell);
  if(b.look=="sky"){c.rect(x+14,y-6,3,9,shell);c.rect(x+12,y-8,7,4,shell);}
  else {c.rect(x+2,y-4,5,10,shell);c.rect(x+24,y-4,5,10,shell);}
  c.rect(x+5,y+5,21,15,ink);
  const float eye=b.animated && std::fmod(t,4.0)<0.12 ? 2:5;
  c.rect(x+9,y+8,3,eye,shell);
  c.rect(x+19,y+8,3,eye,shell);
  c.rect(x+13,y+15,5,speaking && b.animated && int(t*8)%2?4:2,shell);
}
void box(Canvas& c,View v,Color inside,Color edge) {
  c.rect(v.x+2,v.y,v.w-4,v.h,edge);
  c.rect(v.x,v.y+2,v.w,v.h-4,edge);
  c.rect(v.x+2,v.y+1,v.w-4,v.h-2,inside);
  c.rect(v.x+1,v.y+2,v.w-2,v.h-4,inside);
}
std::vector<string> linesOf(Canvas& c,std::string_view text,float width) {
  std::vector<string> result;
  string line;
  float used=0;
  while(!text.empty()&&result.size()<180){
    const auto end=text.find_first_of(" \n");
    const auto word=text.substr(0,end);
    const auto piece=string(line.empty()?"":" ")+string(word);
    const float advance=c.measure(16,piece);
    if(used+advance<=width){line+=piece;used+=advance;}
    else {
      if(!line.empty())result.push_back(line);
      line.clear();used=0;
      for(std::size_t i=0;i<word.size();){
        std::size_t j=i+1;
        while(j<word.size()&&(static_cast<unsigned char>(word[j])&192)==128)++j;
        const auto glyph=word.substr(i,j-i);
        const auto glyphWidth=c.measure(16,glyph);
        if(used+glyphWidth>width){result.push_back(line);line.clear();used=0;}
        line+=glyph;used+=glyphWidth;i=j;
      }
    }
    if(end==text.npos)break;
    if(text[end]=='\n'){result.push_back(line);line.clear();used=0;}
    text.remove_prefix(end+1);
  }
  if(!line.empty())result.push_back(line);
  return result;
}

#include "computer.hpp"

class Game {
  Computer computer;
  bool factory=false, picking=false;
  string studioId;
  std::uint64_t projectRevision=0;
  View projectsButton() const { return {w-482,14,124,35}; }
  View cycleButton(int step) const { return {w-(step<0?524.f:352.f),14,35,35}; }
  const auto& catalog() const {return factory?feed.projects:feed.rooms;}
  Room hall;
  std::uint64_t crewRevision=0;
  Clock::time_point pollAt{};
  View factoryButton() const { return {w-307,14,126,35}; }
  Canvas& c;
  Feed& feed;
  World world;
  float w=0,h=0,side=0,left=0,mx=-1,my=-1;
  int row=0,first=0,page=0,round=1,score=0,tip=0;
  bool paused=false,reduced=false,searching=false,hideRail=false,won=false;
  string filter,selected,notice;
  std::vector<int> matches;
  std::optional<Card> reading;
  std::vector<string> wrapped;
  int readingTop=0;
  double now=0,noticeUntil=0,roundStart=0,roundEnd=0;
  std::uint64_t revision=0,cardRevision=0;
  const Room* room(int index) const {
    return index>=0&&index<int(feed.rooms.size())?&feed.rooms[index]:nullptr;
  }
  const Room* chosen() const {
    if(selected.empty())return nullptr;
    auto it=std::find_if(catalog().begin(),catalog().end(),[&](const Room& r){return r.id==selected;});
    return it==catalog().end()?nullptr:&*it;
  }
  View searchBox() const { return {left+16,top+49,side-32,36}; }
  bool hasGallery() const {
    return factory&&!picking&&!selected.empty()&&feed.detailId==selected&&!feed.screens.empty();
  }
  View preview() const {
    const float width=std::min(side-32,(h-top-foot-236)*16/9);
    return {left+(side-width)/2,top+47,width,width*9/16};
  }
  float listY() const {
    if(picking)return top+99;
    if(factory)return top+74+(hasGallery()&&!hideRail?preview().h+44:0);
    return top+(selected.empty()?99:113);
  }
  int visibleRows() const {return std::max(1,int((h-foot-listY()-8)/rowHeight));}
  int count() const {
    if(picking)return int(matches.size());
    if(factory)return int(hall.agents.size());
    if(selected.empty())return int(matches.size());
    return feed.detailId==selected?int(feed.cards[page].size()):0;
  }
  void clampRows() {
    row=std::clamp(row,0,std::max(0,count()-1));
    first=std::clamp(first,std::max(0,row-visibleRows()+1),row);
    first=std::min(first,std::max(0,count()-visibleRows()));
  }
  void resize() {
    side=hideRail?0:std::clamp(std::floor(w*.275f),286.f,364.f);
    left=w-side;
    world.resize({0,top,left,h-top-foot});
    clampRows();
    if(reading) wrap();
  }
  void refilter() {
    matches.clear();
    auto key=fold(filter);
    for(int i=0;i<int(catalog().size());++i) {
      const auto& room=catalog()[i];
      if(key.empty()||fold(room.title+" "+room.project+" "+room.status).find(key)!=string::npos)matches.push_back(i);
    }
    clampRows();
  }
  void search(bool on) {
    searching=on;
    if(on) SDL_StartTextInput();else SDL_StopTextInput();
  }
  void flash(string message,double seconds=3) {notice=std::move(message);noticeUntil=now+seconds;}
  void arrangeFactory() {
    const auto* entry=chosen();
    if(!entry)return;
    const auto focus=!picking && row<int(hall.agentKeys.size())?hall.agentKeys[row]:string{};
    hall={entry->id,entry->title,entry->status,entry->workers,entry->project};
    if(!hall.project.empty())hall.title=hall.project;
    const auto count=feed.detailId==selected ? feed.crew.size()+1 : 1;
    hall.agents.reserve(count);
    hall.states.reserve(count);
    hall.agentKeys.reserve(count);
    hall.agents.push_back(entry->agents.empty()?"Orchestrator":entry->agents[0]);
    hall.states.push_back(entry->status);
    hall.agentKeys.push_back("0");
    if(feed.detailId==selected) {
      if(hall.project.empty()&&!feed.project.empty())hall.title=hall.project=feed.project;
      for(const auto& worker:feed.crew) {
        hall.agentKeys.push_back(worker.key);
        hall.agents.push_back(worker.name);
        hall.states.push_back(worker.status);
        if(worker.key==focus)row=int(hall.agents.size())-1;
      }
    }
    world.updateRooms(std::span{&hall,1});
    clampRows();
  }
  void pickProject(bool on) {
    picking=on;filter.clear();search(on);
    row=first=0;
    if(on) {
      world.cancelTravel();hideRail=false;resize();refilter();
      for(int i=0;i<int(matches.size());++i)if(feed.projects[matches[i]].id==selected)row=i;
    }
    clampRows();
  }
  void enterProject(int index) {
    world.cancelTravel();computer.close(feed);reading.reset();pickProject(false);
    noticeUntil=0;hall={};
    if(feed.projects.empty()){
      selected.clear();world.updateRooms({});return;
    }
    const auto& project=feed.projects.at(index);
    selected=project.id;
    pollAt=Clock::now()+std::chrono::seconds(5);
    feed.inspect(project);
    arrangeFactory();
  }
  void cycleProject(int step) {
    const auto* current=chosen();
    const int n=int(feed.projects.size());
    if(n && current)enterProject((int(current-feed.projects.data())+step+n)%n);
  }
  void leaveFactory() {
    if(!factory)return;
    world.cancelTravel();pickProject(false);factory=false;computer.close(feed);reading.reset();
    world.setExpanded(false);world.updateRooms(feed.rooms);
    hall={};row=first=page=0;noticeUntil=0;
    selected=studioId;resize();refilter();
    if(const auto* entry=chosen())feed.inspect(*entry);
    else selected.clear();
  }
  void switchFactory() {
    if(factory){leaveFactory();return;}
    studioId=selected;
    const auto* entry=chosen();
    if(!entry)entry=room(world.nearby());
    if(!entry && row<int(matches.size()))entry=room(matches[row]);
    int index=0;
    if(entry)for(int i=0;i<int(feed.projects.size());++i) {
      const auto& candidate=feed.projects[i];
      if(!entry->factoryId.empty()?candidate.id==entry->factoryId:
         !entry->project.empty() && candidate.project==entry->project) {index=i;break;}
    }
    factory=true;hideRail=false;
    world.setExpanded(true);resize();enterProject(index);
  }
  void showList(bool find=false) {
    leaveFactory();
    world.cancelTravel();
    auto from=selected;
    selected.clear();page=0;first=0;row=0;
    reading.reset();
    if(hideRail){hideRail=false;resize();}
    refilter();
    for(int i=0;i<int(matches.size());++i)if(feed.rooms[matches[i]].id==from)row=i;
    clampRows();search(find);
  }
  void open(int index,bool travel) {
    const auto* entry=room(index);
    if(!entry) {flash("Approach a desk, or press F to find a session.");return;}
    search(false);
    if(hideRail){hideRail=false;resize();}
    if(travel)world.walkTo(index);
    selected=entry->id;
    page=first=row=0;
    pollAt=Clock::now()+std::chrono::seconds(5);
    feed.inspect(*entry);
  }
  void wrap(){
    wrapped=linesOf(c,reading->detail.empty()?reading->title:reading->detail,std::min(w-132,650.f));
    readingTop=0;
  }
  void activate(int i){
    if(i<0||i>=count())return;
    if(picking){enterProject(matches[i]);return;}
    if(factory) {
      row=i;clampRows();
      world.walkToAgent(0,i);
      flash("Walking to "+hall.agents[i]+"   ·   E to inspect");
    } else if(selected.empty())open(matches[i],true);
    else {world.cancelTravel();reading=feed.cards[page][i];wrap();}
  }
  void changePage(int n) {page=(n+3)%3;first=row=0;}
  void newRound(){
    world.newRound();++round;score=0;won=paused=false;roundStart=now;
    flash("New route. Find every energy cell.");
  }
  void say(){
    static const char* tips[]={
      "Use WASD or the arrow keys to walk. Press E at a desk.",
      "Gather the gold cells to finish the round. R starts another.",
      "Press F to find a session. Select it to walk there."};
    static const char* pl[]={
      "Poruszaj się klawiszami WASD lub strzałkami. Przy biurku naciśnij E.",
      "Zbierz wszystkie złote ogniwa. Klawisz R rozpoczyna nową rundę.",
      "Naciśnij F i wybierz sesję, by dojść do biurka."};
    const int i=tip++%3;
    flash(feed.polish?pl[i]:tips[i],6);
    if(feed.enabled)feed.command("TIP",std::to_string(i));
  }
  void pause() {world.cancelTravel();paused=!paused;search(false);}
  void toggleRail() {if(picking)pickProject(false);hideRail=!hideRail;search(false);resize();}
  void textInput(const char* raw) {
    if(!searching || paused || reading)return;
    for(const unsigned char* p=(const unsigned char*)raw;*p;++p)
      if(*p>=32 && *p!=127 && filter.size()<256)filter+=char(*p);
    first=row=0;refilter();
  }
  void key(SDL_Keycode k,bool held) {
    if(k==SDLK_ESCAPE)world.cancelTravel();
    if(!paused && !reading && !searching && k==SDLK_h && !held){switchFactory();return;}
    if(computer.visible){if(!held||k==SDLK_UP||k==SDLK_DOWN)computer.key(feed,k);return;}
    if(reading) {
      if(k==SDLK_ESCAPE||k==SDLK_RETURN){reading.reset();return;}
      if(k==SDLK_UP||k==SDLK_DOWN||k==SDLK_PAGEUP||k==SDLK_PAGEDOWN)
        readingTop+=k==SDLK_UP?-1:k==SDLK_DOWN?1:k==SDLK_PAGEUP?-10:10;
      return;
    }
    if(paused){
      if(held)return;
      if(k==SDLK_ESCAPE||k==SDLK_RETURN||k==SDLK_p)pause();
      if(k==SDLK_q)feed.quit=true;
      if(k==SDLK_m){reduced=!reduced;world.setReducedMotion(reduced);}
      if(k==SDLK_r&&!factory)newRound();
      return;
    }
    if(picking && k==SDLK_ESCAPE){pickProject(false);return;}
    if(searching){
      if(k==SDLK_ESCAPE){filter.clear();search(false);refilter();}
      else if(k==SDLK_BACKSPACE){popUtf8(filter);refilter();}
      else if(k==SDLK_RETURN||k==SDLK_KP_ENTER){if(!held)activate(row);}
      else if(k==SDLK_DOWN||k==SDLK_UP){row+=k==SDLK_DOWN?1:-1;clampRows();}
      return;
    }
    if(held&&k!=SDLK_PAGEUP&&k!=SDLK_PAGEDOWN)return;
    switch(k) {
    case SDLK_ESCAPE: if(factory)leaveFactory();else if(!selected.empty())showList();else pause();break;
    case SDLK_p: pause();break;
    case SDLK_c: say();break;
    case SDLK_f: case SDLK_SLASH: if(factory)pickProject(true);else showList(true);break;
    case SDLK_LEFTBRACKET: case SDLK_RIGHTBRACKET:
      if(factory)cycleProject(k==SDLK_LEFTBRACKET?-1:1);
      break;
    case SDLK_g: if(hasGallery())gallery();break;
    case SDLK_r: if(!factory)newRound();break;
    case SDLK_F5: feed.command("REFRESH");flash(feed.linked?"Refreshing session list…":"Practice floor");break;
    case SDLK_TAB: if(!selected.empty()&&!factory)changePage(page+1);else toggleRail();break;
    case SDLK_e: case SDLK_SPACE: station(world.nearby(),world.nearbyAgent());break;
    case SDLK_RETURN: case SDLK_KP_ENTER:
      if(!selected.empty())activate(row);
      else if(world.nearby()>=0)open(world.nearby(),false);
      else activate(row);
      break;
    case SDLK_PAGEUP: case SDLK_PAGEDOWN:
      row+=k==SDLK_PAGEUP?-1:1;clampRows();break;
    default:break;
    }
  }
  void gallery() {
    world.cancelTravel();computer.show(hall,-1);
  }
  void station(int index,int agent) {
    world.cancelTravel();
    if(factory){
      if(index>=0)computer.show(hall,agent);
      else flash("Approach a workstation or select a worker in the list.");
      return;
    }
    if(index==-2){
      index=0;
      for(int i=0;i<int(feed.rooms.size());++i) if(selected==feed.rooms[i].id) {index=i;break;}
    }
    const auto* entry=room(index);
    if(!entry){flash("Choose a session first.");return;}
    open(index,false);
    computer.show(*entry,agent);
  }
  void click(float x,float y) {
    if(computer.visible){
      if(hit(computer.switchView,x,y))switchFactory();else computer.click(feed,x,y);
      return;
    }
    if(reading){reading.reset();return;}
    if(paused){
      if(hit({w/2-145,h/2+5,290,38},x,y)){reduced=!reduced;world.setReducedMotion(reduced);}
      else if(hit({w/2-145,h/2+51,290,42},x,y))pause();
      else if(hit({w/2-145,h/2+100,290,30},x,y))feed.quit=true;
      return;
    }
    if(y<top){
      if(hit(factoryButton(),x,y))switchFactory();
      else if(factory && hit(projectsButton(),x,y))pickProject(!picking);
      else if(factory && hit(cycleButton(-1),x,y))cycleProject(-1);
      else if(factory && hit(cycleButton(1),x,y))cycleProject(1);
      else if(x>w-72)pause();
      else if(x>w-174)toggleRail();
      return;
    }
    if(y>=h-foot){say();return;}
    if(x>=left&&!hideRail){
      if(hasGallery() && y>=top+40 && y<listY()-36){gallery();return;}
      if((picking||(!factory&&selected.empty()))&&hit(searchBox(),x,y)){search(true);return;}
      if(picking && y<top+40){pickProject(false);return;}
      if(!selected.empty()&&y<top+40){if(factory)pickProject(true);else showList();return;}
      if(!factory&&!selected.empty()&&y>=top+65&&y<top+105){
        changePage(std::clamp(int(3*(x-left-14)/(side-28)),0,2));return;
      }
      if(y>=listY()){
        int i=first+int((y-listY())/rowHeight);
        if(i<first+visibleRows()&&i<count()){row=i;activate(row);}
      }
      return;
    }
    if(picking)pickProject(false);
    search(false);
    if(!factory && won && hit({left/2-147,top+20,294,62},x,y)){newRound();return;}
    if(world.targetAt(x,y).first!=-1)world.click(x,y);
    else flash("Right-click to walk. Left-click a computer or robot.");
  }
  void drawPreview() {
    const auto b=preview();
    feed.requestImage(0);
    box(c,{b.x-2,b.y-2,b.w+4,b.h+4},ink,hit(b,mx,my)?mint:line);
    const bool ready=feed.photoOwner==selected && feed.picture==feed.requestedImage;
    if(ready&&!feed.photo.empty())
      c.image(b.x,b.y,b.w,b.h,544,306,feed.photo,feed.imageRevision);
    else c.text(b.x+12,b.y+12,14,ready?"Preview unavailable":"Loading preview…",muted,b.w-24);
    c.text(left+16,b.y+b.h+10,14,"G   Project gallery   ·   "+std::to_string(feed.screens.size())+"   ›",mint,side-32);
  }
  void rail() {
    if(hideRail)return;
    c.rect(left,top,side,h-top-foot,0x111d2c);
    c.rect(left,top,1,h-top-foot,line);
    const float x=left+16;
    const auto* current=chosen();
    if(factory&&!picking){
      c.text(x,top+13,14,"‹   All projects",mint);
      if(hasGallery()&&!computer.visible)drawPreview();
      const int workers=std::max(0,count()-1);
      if(current)c.text(x,listY()-33,16,feed.detailId==selected?
        std::to_string(workers)+(workers==1?" worker":" workers")+" · Newest first":"Loading crew…",paper,side-30);
    } else if(picking||!current) {
      c.text(x,top+18,18,picking?"‹   Projects":"Sessions",picking?mint:paper);
      string total=std::to_string(matches.size());
      c.text(w-17-c.measure(15,total),top+20,15,total,muted);
      const auto q=searchBox();
      box(c,q,ink,searching?mint:line);
      c.text(x+12,top+59,15,filter.empty()?(searching?"Type to filter…":picking?"Find a project":"Find a session"):filter,filter.empty()?muted:paper,side-82);
      c.text(w-46,top+59,14,searching?"Esc":"F",mint);
    } else {
      c.text(x,top+13,14,"‹   All sessions",mint);
      c.text(x,top+40,18,current->title,paper,side-32);
      for(int i=0;i<3;i++){
        float width=(side-28)/3, start=left+14+i*width;
        if(page==i)c.rect(start,top+99,width-4,2,mint);
        c.text(start+(width-c.measure(14,sections[i]))/2,top+74,14,sections[i],page==i?mint:muted);
      }
    }
    if(!count()) {
      const char* empty="No matching sessions";
      if(picking)empty="No matching projects";
      else if(factory)empty=projectRevision?"No projects recorded":"Loading projects…";
      else if(current)empty=feed.detailId==selected?"No items recorded":"Reading session…";
      c.text(x,listY()+20,15,empty,muted,side-32);
      return;
    }
    for(int i=first;i<count()&&i<first+visibleRows();++i){
      const float y=listY()+(i-first)*rowHeight;
      const View bounds{left+9,y,side-18,rowHeight-4};
      bool hover=hit(bounds,mx,my),marked=i==row;
      if(marked||hover)box(c,bounds,marked?raised:well,marked?0x3c566d:line);
      string title,label;
      Color mark;
      if(factory&&!picking) {
        title=i==0?"Orchestrator":std::to_string(i)+"   "+hall.agents[i];
        label=i==0?hall.agents[0]:hall.states[i];
        if(i>0 && feed.detailId==selected && i<=int(feed.crew.size()))label+=" · "+feed.crew[i-1].info;
        mark=lamp(hall.states[i]);
      } else if(picking||!current){
        const Room& entry=catalog()[matches[i]];
        title=entry.title;label=entry.status;
        if(entry.workers)label+="   ·   "+std::to_string(entry.workers)+(entry.workers==1?" worker":" workers");
        mark=lamp(entry.status);
      } else {
        const auto& card=feed.cards[page][i];
        title=card.title;label=card.kind;mark=page==0?lamp(card.kind):page==1?mint:peach;
      }
      c.rect(x+4,y+18,7,7,mark);
      c.text(x+22,y+10,16,title,paper,side-75);
      c.text(x+22,y+33,13,label,muted,side-70);
      if(hover||marked)c.text(w-31,y+16,19,"›",mint);
    }
    if(count()>visibleRows()){
      const float range=visibleRows()*rowHeight;
      c.rect(w-6,listY()+range*first/count(),3,std::max(6.f,range*visibleRows()/count()),0x58728a);
    }
  }
  void overlay(){
    if(!reading && !paused)return;
    c.rect(0,0,w,h,0x050a12,.8f);
    if(paused){
      const float x=w/2-145,y=h/2;
      box(c,{x-34,y-150,358,308},well,line);
      c.text(x,y-121,24,"Shift paused",paper);
      c.text(x,y-75,15,"WASD   Move     E   Inspect     C   Guide",muted);
      c.text(x,y-48,15,"F   Search       H   Studio / Factory",muted);
      box(c,{x,y+5,290,38},ink,line);
      c.text(x+13,y+15,15,reduced?"M   Reduced motion · On":"M   Reduced motion · Off",paper);
      box(c,{x,y+51,290,42},mint,mint);
      c.text(x+13,y+64,16,"Enter   Resume",ink);
      c.text(x+13,y+107,15,"Q   Close game",muted);
      return;
    }
    const float width=std::min(w-76,706.f),x=(w-width)/2;
    const int shown=std::max(1,std::min(int(wrapped.size()),int((h-208)/23)));
    readingTop=std::clamp(readingTop,0,std::max(0,int(wrapped.size())-shown));
    const float height=143+shown*23,y=(h-height)/2;
    box(c,{x,y,width,height},well,0x425979);
    c.text(x+27,y+21,15,reading->kind,mint,width-140);
    c.text(x+width-111,y+21,14,"Esc   Close",muted);
    c.text(x+27,y+55,20,reading->title,paper,width-54);
    for(int i=0;i<shown && readingTop+i<int(wrapped.size());++i)
      c.text(x+27,y+97+23*i,16,wrapped[readingTop+i],paper,width-54);
    if(shown<int(wrapped.size()))
      c.text(x+27,y+height-29,13,"Scroll     "+std::to_string(readingTop+1)+" / "+std::to_string(wrapped.size()),muted);
  }
public:
  Game(Canvas& canvas,Feed& live,bool calm):c(canvas),feed(live),reduced(calm) {world.setReducedMotion(reduced);}
  void event(const SDL_Event& e) {
    switch(e.type){
    case SDL_QUIT: feed.quit=true;break;
    case SDL_KEYDOWN:
      if((e.key.keysym.mod&KMOD_CTRL) && e.key.keysym.sym==SDLK_q)feed.quit=true;
      else key(e.key.keysym.sym,e.key.repeat!=0);
      break;
    case SDL_TEXTINPUT: textInput(e.text.text);break;
    case SDL_MOUSEMOTION: mx=e.motion.x;my=e.motion.y;break;
    case SDL_MOUSEBUTTONDOWN:
      if(e.button.button==SDL_BUTTON_LEFT)click(e.button.x,e.button.y);
      else if(e.button.button==SDL_BUTTON_RIGHT) {
        if(computer.visible)computer.click(feed,e.button.x,e.button.y,true);
        else if(paused||reading) key(SDLK_ESCAPE,false);
        else if(e.button.x<left && e.button.y>=top && e.button.y<h-foot){
          if(picking)pickProject(false);
          search(false);world.click(e.button.x,e.button.y);
        }
      }
      break;
    case SDL_MOUSEWHEEL:
      if(computer.visible)computer.wheel(feed,e.wheel.direction==SDL_MOUSEWHEEL_FLIPPED?e.wheel.y:-e.wheel.y);
      else if(reading)readingTop-=3*e.wheel.y;
      else if(!paused){row-=2*e.wheel.y;clampRows();}
      break;
    case SDL_WINDOWEVENT:
      if(e.window.event==SDL_WINDOWEVENT_FOCUS_LOST)search(false);
      if(e.window.event==SDL_WINDOWEVENT_LEAVE)mx=my=-1;
      break;
    }
  }
  void syncRooms(){
    if(feed.request!=Feed::Request::none){
      paused=false;computer.close(feed);reading.reset();
      if((feed.request==Feed::Request::factory)!=factory)switchFactory();
      else if(picking)pickProject(false);
      feed.request=Feed::Request::none;
    }
    if(revision!=feed.revision){
      revision=feed.revision;
      if(!factory){
        world.updateRooms(feed.rooms);refilter();
        if(!selected.empty()&&!chosen()){computer.close(feed);showList();}
      }
    }
    const bool changed=projectRevision!=feed.projectRevision;
    projectRevision=feed.projectRevision;
    if(factory){
      if(changed&&!chosen())enterProject(0);
      else if(changed||crewRevision!=feed.crewRevision)arrangeFactory();
      if(changed&&picking)refilter();
    }
    crewRevision=feed.crewRevision;
    if(cardRevision!=feed.cardRevision){cardRevision=feed.cardRevision;clampRows();}
  }
  void advance(float dt,int width,int height,bool focused){
    if(w!=width||h!=height){w=width;h=height;resize();}
    Buddy bot=feed.buddy;
    bot.speaking=bot.speaking||feed.level>.03f;
    bot.amplitude=feed.level;
    bot.animated=bot.animated&&!reduced;
    world.setBuddy(bot);
    // File mtimes change independently of the session's running state
    // and keyboard focus. Poll only the selected session, on a wall clock.
    if(!paused && !selected.empty() && feed.linked && Clock::now()>=pollAt){
      pollAt=Clock::now()+std::chrono::seconds(5);
      if(const auto* entry=chosen())feed.inspect(*entry);
    }
    if(paused || reading || (!focused && feed.level<.01f))return;
    now+=dt;
    if(computer.visible)return;
    auto keys=SDL_GetKeyboardState(nullptr);
    auto down=[&](SDL_Scancode key, SDL_Scancode alt){return focused && !searching && (keys[key]||keys[alt]);};
    float x=down(SDL_SCANCODE_D,SDL_SCANCODE_RIGHT)-down(SDL_SCANCODE_A,SDL_SCANCODE_LEFT);
    float y=down(SDL_SCANCODE_S,SDL_SCANCODE_DOWN)-down(SDL_SCANCODE_W,SDL_SCANCODE_UP);
    world.step(dt,x,y);
    const auto [index,agent]=world.takeArrival();
    if(index!=-1)station(index,agent);
    if(factory)return;
    int current=world.collected();
    if(current>score)flash("Energy cell collected    "+std::to_string(current)+" / "+std::to_string(world.goal()),1.35);
    score=current;
    if(!won&&world.goal()>0&&score>=world.goal()){won=true;roundEnd=now;}
  }
  void draw(const std::string& capture){
    c.begin(w,h);
    c.rect(0,0,w,h,ink);
    c.clip({0,top,left,h-top-foot});
    if(factory&&selected.empty()){
      c.text(32,top+36,21,projectRevision?"No projects recorded":"Opening Factory…",paper,left-64);
    } else world.draw(c);
    c.unclip();
    c.rect(0,0,w,top,ink);c.rect(0,top-1,w,1,line);
    // Compact app mark with a bracket and paired status pixels.
    c.rect(22,16,26,5,peach);c.rect(17,21,5,21,peach);c.rect(22,42,26,5,peach);
    c.rect(27,27,6,8,mint);c.rect(37,27,6,8,mint);
    c.text(64,10,20,factory?"Factory":"Studio",paper);
    c.text(64,36,13,factory?hall.title:feed.linked?feed.workspace:"Practice   /   Open /game for your own sessions",muted,w-613);
    if(!factory){
      const float x=w-532;
      c.text(x,22,15,"Round "+std::to_string(round),muted);
      chip(c,x+84,23,peach);
      c.text(x+107,21,16,std::to_string(score)+" / "+std::to_string(world.goal()),peach);
      int seconds=int((won?roundEnd:now)-roundStart);
      c.text(x+166,23,14,std::to_string(seconds/60)+":"+(seconds%60<10?"0":"")+std::to_string(seconds%60),paper);
    } else {
      box(c,projectsButton(),picking?raised:well,mint);
      c.text(w-467,24,14,"F   Projects",mint);
      for(int step:{-1,1}){
        auto button=cycleButton(step);
        box(c,button,hit(button,mx,my)?raised:well,line);
        c.text(button.x+12,button.y+5,20,step<0?"‹":"›",paper);
      }
    }
    box(c,factoryButton(),factory?raised:well,mint);
    c.text(w-293,24,14,factory?"H   Studio":"H   Factory",mint);
    box(c,{w-171,14,92,35},well,line);
    c.text(w-157,24,14,hideRail?(factory?"Show crew":"Sessions"):"Hide list",paper);
    box(c,{w-67,14,50,35},well,line);c.rect(w-48,25,4,13,mint);c.rect(w-40,25,4,13,mint);
    rail();
    if(won&&!factory){
      const float half=left/2;
      box(c,{half-147,top+20,294,62},ink,mint);
      c.text(half-126,top+29,17,"All cells collected!",mint);
      c.text(half-126,top+53,14,"R   Start a new round",paper);
    }
    const auto* near=factory && world.nearby()>=0 ? &hall : room(world.nearby());
    const auto* destination=factory ? nullptr : room(world.target());
    if(!computer.visible && (factory || !won) && (near||destination)){
      const int index=world.nearbyAgent();
      string text;
      if(destination) text="Walking to   "+destination->title;
      else if(index>=0 && index<int(near->agents.size()))
        text=string(index==0?"E   Orchestrator   ·   ":"E   Subagent   ·   ")+near->agents[index];
      else text="E   Project PC   ·   "+near->title;
      const float width=std::min(left-40,c.measure(15,text)+28);
      box(c,{(left-width)/2,h-foot-49,width,36},ink,mint);
      c.text((left-width)/2+14,h-foot-39,15,text,paper,width-28);
    }
    c.rect(0,h-foot,w,foot,ink);c.rect(0,h-foot,w,1,line);
    const bool following=feed.enabled && feed.buddy.visible;
    if(following)droid(c,20,h-39,feed.buddy,feed.buddy.speaking||now<noticeUntil,reduced?1:now);
    const int tx=following?65:22;
    c.text(tx,h-47,14,following?feed.buddy.name+"    ·    C  Guide":factory?"Factory   ·   Newest workers near the entrance":"Studio   ·   Active or recent team",mint,w-250);
    const string hint=noticeUntil>now ? notice : feed.buddy.speaking&&!feed.bubble.empty()?feed.bubble:
      factory?"Right-click  Walk    Left-click  Inspect    [ ]  Projects    Esc  Studio":"Right-click  Walk    Left-click  Inspect    F  Find    H  Factory";
    c.text(tx,h-26,14,hint,paper,w-tx-210);
    const std::string_view badge=feed.linked?"Local  /  Read only":"Vulkan  /  Practice";
    c.text(w-c.measure(14,badge)-20,h-37,14,badge,muted);
    if(computer.visible){
      if(const auto* chosenRoom=chosen()) computer.draw(c,feed,*chosenRoom,w,h,float(now),reduced,factory);
      else computer.close(feed);
    }
    overlay();
    c.end(capture);
  }
};

SDL_Rect initialBounds(bool avatar) {
  SDL_Rect terminal{},screen{0,0,1440,900};
  const char* raw=std::getenv("CLANKER_ANCHOR");
  const bool anchored=raw && std::sscanf(raw,"%d,%d,%d,%d",&terminal.x,&terminal.y,&terminal.w,&terminal.h)==4
      && terminal.w>0 && terminal.h>0 && terminal.w<65536 && terminal.h<65536 &&
      terminal.x>-65536 && terminal.y>-65536 && terminal.x<65536 && terminal.y<65536;
  int display=0;
  if(anchored){
    SDL_Point center{terminal.x+terminal.w/2,terminal.y+terminal.h/2};
    for(int i=0;i<SDL_GetNumVideoDisplays();++i) {
      SDL_Rect bounds{};
      if(SDL_GetDisplayBounds(i,&bounds)==0 && SDL_PointInRect(&center,&bounds)){display=i;break;}
    }
  }
  SDL_GetDisplayUsableBounds(display,&screen);
  const int width=avatar?272:std::clamp(anchored?terminal.x-screen.x-14:screen.w-24,880,1240);
  const int height=avatar?330:std::clamp(screen.h-64,550,756);
  const int x=avatar?(anchored?terminal.x+terminal.w+10:screen.x+screen.w-width-12):
    (anchored?terminal.x-width-12:screen.x+12);
  const int y=anchored?terminal.y+4:screen.y+(avatar?20:44);
  return {std::clamp(x,screen.x,std::max(screen.x,screen.x+screen.w-width-4)),
    std::clamp(y,screen.y,std::max(screen.y,screen.y+screen.h-height-8)),width,height};
}
void avatarEvent(Feed& feed,const SDL_Event& event){
  if(event.type==SDL_QUIT || (event.type==SDL_KEYDOWN && (event.key.keysym.sym==SDLK_ESCAPE ||
    event.key.keysym.sym==SDLK_q)))feed.quit=true;
  else if(event.type==SDL_MOUSEBUTTONDOWN){
    if(event.button.button==SDL_BUTTON_RIGHT)feed.command("SETTINGS");
    else if(event.button.button==SDL_BUTTON_LEFT)feed.command(feed.buddy.speaking||feed.level>.02f?"HUSH":"REPLAY");
  } else if(event.type==SDL_KEYDOWN && event.key.keysym.sym==SDLK_SPACE && !event.key.repeat)
    feed.command(feed.buddy.speaking||feed.level>.02f?"HUSH":"REPLAY");
}
void selfTest(){
  Feed feed;
  feed.consume("C	Shelves");feed.consume("R	1	Próba	Running	2");
  feed.consume("N\t1\tCodex");
  feed.consume("N\t1\tAtlas\tRunning\talpha");
  if(!feed.rooms.empty())throw std::runtime_error("Partial snapshot escaped");
  feed.consume("END");
  if(feed.rooms.size()!=1||feed.rooms[0].workers!=2||feed.rooms[0].title!="Próba")
    throw std::runtime_error("Studio catalogue failed");
  feed.consume("D	1");feed.consume("M	You	Hi	From this room");
  feed.consume("G\tbravo\tMoss\tDone\tWriter\tWrite notes");
  feed.consume("G\talpha\tAtlas\tRunning\tTester\tCheck build");
  feed.consume("DONE");
  if(feed.detailId!="1"||feed.cards[1].size()!=1)throw std::runtime_error("Room detail failed");
  Computer desk;
  desk.show(feed.rooms[0],0);
  if(desk.workerKey!="0" || desk.member(feed))throw std::runtime_error("Orchestrator misidentified");
  if(desk.robot())throw std::runtime_error("The project PC must open first");
  desk.lower={10,10,140,30};desk.panel={0,0,500,500};
  desk.click(feed,20,20);
  if(!desk.robot())throw std::runtime_error("PC button must open the lead");
  desk.key(feed,SDLK_e);
  if(desk.robot())throw std::runtime_error("Orchestrator must open the project PC");
  desk.show(feed.rooms[0],1);
  desk.key(feed,SDLK_1);
  desk.key(feed,SDLK_e);
  if(!desk.workerScreen || desk.answer!="Check build" || desk.member(feed)!=&feed.crew[1])
    throw std::runtime_error("Worker must keep its own record independently of Factory order");
  feed.consume("FACTORY");
  feed.consume("FC");feed.consume("FR\t7\tOrchard\tRunning\t1\tOrchard");
  feed.consume("FN\t7\tLead\tRunning\t0");
  if(!feed.projects.empty()||feed.request!=Feed::Request::factory||!feed.focus)
    throw std::runtime_error("Factory launch must wait for an atomic project snapshot");
  feed.consume("FEND");
  feed.consume("C");feed.consume("R\t1\tNotes\tIdle\t0\tOrchard\t7");feed.consume("END");
  if(feed.projects.size()!=1 || feed.projects[0].agents!=std::vector<string>{"Lead"} ||
     feed.rooms.size()!=1 || feed.projects[0].id!=feed.rooms[0].factoryId)
    throw std::runtime_error("Factory project links must survive a Studio snapshot");
  const auto screens=[&](const char* frame){
    feed.consume("D\t7\tOrchard");feed.consume(frame);feed.consume("DONE");
  };
  screens("S\tHome\tabc");feed.requestImage(0);
  screens("S\tHome\tabc");
  if(feed.requestedImage!=0)throw std::runtime_error("An unchanged capture must retain its pending request");
  screens("S\tHome\txyz");
  if(feed.requestedImage!=-1)throw std::runtime_error("A changed capture must invalidate the preview");
  const auto gallery=[&](bool insert){
    feed.consume("D\t7");
    if(insert){feed.consume("S\tNew\tz\timage");feed.consume("M\tYou\tnew\tnew\tnew");}
    feed.consume("S\tHome\ta\tpdf\tfirst");
    feed.consume("S\tDemo\tb\tvideo\tsecond");
    feed.consume("M\tAgent\tMovie\tmovie\tsecond\tb");
    feed.consume("M\tYou\tHome\thome\tfirst\ta");
    for(int i=0;i<600;++i)feed.consume("S\tItem\titem"+std::to_string(i)+"\timage");
    feed.consume("DONE");
    desk.sync(feed);
  };
  desk.show(feed.projects[0],-1);
  gallery(false);
  if(desk.message!=1 || feed.screens.size()!=602)throw std::runtime_error("Initial gallery link");
  feed.requestImage(0,1);feed.pages=3;
  desk.wheel(feed,1);
  if(desk.page!=1 || desk.message!=1)throw std::runtime_error("Wheel must page the PDF independently");
  desk.picture={10,10,100,100};desk.click(feed,30,30,true);
  if(!desk.zoom)throw std::runtime_error("Right click zoom");
  desk.key(feed,SDLK_ESCAPE);
  if(desk.zoom || !desk.visible)throw std::runtime_error("Esc leaves zoom first");
  desk.click(feed,30,30);
  if(!desk.zoom)throw std::runtime_error("Left click zoom");
  desk.key(feed,SDLK_UP);
  if(desk.shot!=1 || desk.page)throw std::runtime_error("Message navigation must select the movie");
  feed.requestImage(1,1);
  gallery(true);
  if(desk.shot!=2 || desk.message!=1 || feed.requestedImage!=2)throw std::runtime_error("Reordered gallery lost its selection");
  desk.key(feed,SDLK_LEFT);
  if(desk.message!=2 || desk.shot!=1)throw std::runtime_error("Gallery navigation must follow the conversation");
  desk.key(feed,SDLK_LEFT);desk.key(feed,SDLK_LEFT);
  if(desk.shot!=602)throw std::runtime_error("Gallery must wrap beyond the original 128 items");
  desk.key(feed,SDLK_ESCAPE);desk.key(feed,SDLK_ESCAPE);
  if(desk.visible || feed.requestedImage!=-1)throw std::runtime_error("Closing the desk must cancel playback");
  feed.consume("STUDIO");
  if(feed.request!=Feed::Request::studio)throw std::runtime_error("Studio launch command failed");
  World::selfTest();
  std::cout<<"Clanker-Code game self-test passed\n";
}
}
}

int main(int argc,char** argv){
  using namespace studio;
  bool connected=false,reduced=false,smoke=false,avatar=false,factory=false;
  std::string capture;
  for(int i=1;i<argc;++i){
    const std::string_view arg=argv[i];
    if(arg=="--help"||arg=="-h"){
      std::cout<<"Clanker-Code · Game · Studio / Factory\nUsage: clanker-game [--demo] [--factory] [--talk] [--reduced-motion] [--self-test]\n"
                 "Run /game from Clanker-Code to connect your sessions.\n"
                 "Right-click to walk, left-click to inspect, F to search, H to switch views. Factory uses [ ] for projects and G for the gallery.\n";
      return 0;
    }
    if(arg=="--self-test")smoke=true;
    else if(arg=="--demo")continue;
    else if(arg=="--factory")factory=true;
    else if(arg=="--talk")avatar=true;
    else if(arg=="--session-pipe")connected=true;
    else if(arg=="--reduced-motion")reduced=true;
    else if(arg=="--preview"&&i+1<argc)capture=argv[++i];
    else {std::cerr<<"Unknown option. See clanker-game --help.\n";return 2;}
  }
  try {
    if(smoke){selfTest();return 0;}
    if(!capture.empty()&&(connected||std::filesystem::exists(capture)))throw std::runtime_error("Preview requires a new file in practice mode");
    std::signal(SIGPIPE,SIG_IGN);
    Feed feed;
    if(connected)feed.connect();else feed.practice();
    if(factory)feed.request=Feed::Request::factory;
    SDL_SetHint(SDL_HINT_VIDEO_X11_NET_WM_BYPASS_COMPOSITOR,"0");
    if(SDL_Init(SDL_INIT_VIDEO|SDL_INIT_EVENTS|SDL_INIT_TIMER)!=0)throw std::runtime_error(SDL_GetError());
    struct ExitSDL { ~ExitSDL(){SDL_Quit();} } exitSDL;
    const auto bounds=initialBounds(avatar);
    std::unique_ptr<SDL_Window,decltype(&SDL_DestroyWindow)> window(SDL_CreateWindow(
        avatar?"Clanker-Code · Talk":"Clanker-Code · Session studio / Factory",bounds.x,bounds.y,bounds.w,bounds.h,
        SDL_WINDOW_ALLOW_HIGHDPI|SDL_WINDOW_RESIZABLE|SDL_WINDOW_VULKAN|(avatar?SDL_WINDOW_ALWAYS_ON_TOP:0)),SDL_DestroyWindow);
    if(!window)throw std::runtime_error(SDL_GetError());
    SDL_SetWindowMinimumSize(window.get(),avatar?190:880,avatar?235:550);
    SDL_SetWindowPosition(window.get(),bounds.x,bounds.y);
    SDL_StopTextInput();
    Canvas canvas(window.get());
    std::optional<Game> game;
    if(!avatar)game.emplace(canvas,feed,reduced);
    float elapsed=0, amplitude=0;
    auto previous=Clock::now();
    if(connected)feed.command("READY");
    else std::cerr<<"Clanker-Code · Vulkan: "<<canvas.device()<<"\n";
    int frames=0;
    while(!feed.quit){
      auto started=Clock::now();
      float dt=std::clamp(std::chrono::duration<float>(started-previous).count(),0.f,0.06f);
      previous=started;
      feed.poll();
      // Hit testing and the session data must describe the same roster.
      if(game)game->syncRooms();
      if(feed.focus){
        SDL_RestoreWindow(window.get());SDL_RaiseWindow(window.get());feed.focus=false;
      }
      SDL_Event event;
      while(SDL_PollEvent(&event)){if(avatar)avatarEvent(feed,event);else game->event(event);}
      if(feed.quit)break;
      int width=0,height=0,px=0,py=0;
      SDL_GetWindowSize(window.get(),&width,&height);
      SDL_Vulkan_GetDrawableSize(window.get(),&px,&py);
      const auto flags=SDL_GetWindowFlags(window.get());
      if((flags&SDL_WINDOW_MINIMIZED)||px<=0||py<=0){SDL_Delay(80);continue;}
      const bool focused=(flags&SDL_WINDOW_INPUT_FOCUS)!=0;
      bool shot=!capture.empty()&&frames>=8;
      if(avatar){
        elapsed+=dt;
        amplitude+=(feed.level-amplitude)*std::min(1.f,dt*(feed.level>amplitude?35.f:17.f));
        const auto& b=feed.buddy;
        canvas.begin(width,height);
        AvatarPose pose{0,0,100,0,elapsed,0,amplitude,b.look,true,reduced||!b.animated,b.name};
        const bool talking=b.speaking||amplitude>.025f;
        drawAvatarPortrait(canvas,{0,0,float(width),float(height)},pose,
          talking?"Talking…":feed.linked?"Replay  ·  Right-click settings":"Talk  ·  Preview");
        canvas.end(shot?capture:std::string{});
      }else{
        game->advance(dt,width,height,focused);
        game->draw(shot?capture:std::string{});
      }
      if(shot && std::filesystem::exists(capture))break;
      if(shot && frames>150)throw std::runtime_error("Vulkan did not return a preview frame");
      ++frames;
      const int spent=int(std::chrono::duration_cast<std::chrono::milliseconds>(Clock::now()-started).count());
      const int budget=avatar?(feed.level>.02f||amplitude>.02f?22:65):(focused?16:80);
      if(spent<budget)SDL_Delay(budget-spent);
    }
    return 0;
  } catch(const std::exception& e){std::cerr<<"Session studio: "<<e.what()<<"\n";return 1;}
}

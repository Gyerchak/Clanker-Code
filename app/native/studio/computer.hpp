#pragma once
// Drawn inside the game render pass. This screen reads an already selected
// room only. It has no filesystem or network access.
struct Computer {
  bool visible=false,workerScreen=false,projectPC=false,zoom=false,followMedia=true,stopped=false;
  int agent=-1, shot=0, message=0, scroll=0;
  string room, name, workerKey, answer, capture, messageKey;
  int question=-1;
  std::uint64_t revision=0;
  View panel{}, closeBox{}, switchView{}, prev{}, next{}, lower{}, menu{}, picture{}, transcript{};
  View transport{};
  int page=0, angle=0;
  bool robot() const { return !projectPC; }
  void show(const Room& r,int worker) {
    *this=Computer{};
    visible=true;projectPC=worker<=0;
    agent=std::max(0,worker);
    name=agent>=0 && agent<int(r.agents.size())?r.agents[agent]:"Operator "+std::to_string(worker+1);
    room=r.id;
    workerKey=agent==0 ? "0" : worker>0 && worker<int(r.agentKeys.size()) ? r.agentKeys[worker] : "";
  }
  void close(Feed& feed){visible=false;feed.stopMedia();}
  void openDesk(Feed& feed) {
    scroll=0;
    if(agent>0)workerScreen=!workerScreen;
    else {projectPC=!projectPC;feed.stopMedia();revision=0;stopped=false;}
  }
  const Worker* member(const Feed& feed) const {
    if(agent<=0 || workerKey.empty() || room!=feed.detailId) return nullptr;
    auto it=std::find_if(feed.crew.begin(),feed.crew.end(),[&](const auto& worker){return worker.key==workerKey;});
    return it==feed.crew.end()?nullptr:&*it;
  }
  void describe(const Feed& feed,int choice) {
    if(agent>0) {
      auto worker=member(feed);
      if(!worker){answer="This worker is no longer in the session record.";return;}
      if(choice==0)answer=worker->task;
      else if(choice==1)answer=worker->progress.empty()?worker->status:worker->progress;
      else answer=worker->info;
      if(answer.empty())answer="No details were recorded for this worker.";
    } else {
      if(choice==0)answer="Coordinating "+(feed.project.empty()?name:feed.project)+".";
      else if(choice==1) {
        const auto count=std::count_if(feed.crew.begin(),feed.crew.end(),[](auto& w){return w.status=="Running";});
        answer=std::to_string(count)+" active · "+std::to_string(feed.crew.size())+" recorded subagents.";
      } else {
        const auto& words=feed.cards[1];
        auto reply=std::find_if(words.begin(),words.end(),[](const auto& entry){return entry.kind.starts_with("Agent")||entry.kind=="Guide";});
        answer=reply==words.end()?"There is no recorded reply yet.":reply->detail;
      }
    }
  }
  void ask(Feed& feed,int choice) {
    if(feed.detailId!=room)return;
    question=choice;scroll=0;describe(feed,choice);
    if(feed.enabled && (agent==0||member(feed)))feed.command("ASK",room+"\t"+workerKey+"\t"+std::to_string(choice));
  }
  // Preserve the user's selection when either list is reordered. A message
  // chosen explicitly takes priority over the default link for a capture.
  template<class Items>
  static int locate(const Items& items,const string& key,int fallback){
    if(!key.empty())for(int i=0;i<int(items.size());++i)if(items[i].key==key)return i;
    return fallback;
  }
  void select(Feed& feed,int index,bool link=true){
    if(index<0 || index>=int(feed.screens.size()))return;
    shot=index;
    const auto& item=feed.screens[shot];
    if(item.key!=capture){page=angle=0;stopped=false;}
    capture=item.key;
    if(link){
      followMedia=true;
      message=locate(feed.cards[1],item.messageKey,0);
      messageKey=feed.cards[1].empty()?"":feed.cards[1][message].key;
    }
  }
  void sync(Feed& feed){
    if(feed.detailId!=room || revision==feed.cardRevision)return;
    revision=feed.cardRevision;
    const int saved=locate(feed.screens,capture,-1);
    const int selected=locate(feed.cards[1],messageKey,-1);
    message=std::max(0,selected);
    if(feed.screens.empty()){shot=0;capture.clear();zoom=false;return;}
    select(feed,std::max(0,saved),followMedia || selected<0 || saved<0);
  }
  void pick(Feed& feed,int dir){
    if(feed.detailId!=room)return;
    sync(feed);
    const auto count=int(feed.screens.size());
    if(count)select(feed,(shot+dir+count)%count);
  }
  void scrollBy(Feed& feed,int n){
    if(robot()){scroll=std::max(0,scroll+n);return;}
    if(feed.detailId!=room || feed.cards[1].empty())return;
    sync(feed);
    message=std::clamp(message+n,0,int(feed.cards[1].size())-1);
    const auto& item=feed.cards[1][message];
    followMedia=false;messageKey=item.key;
    select(feed,locate(feed.screens,item.screenKey,-1),false);
  }
  void wheel(Feed& feed,int n){
    if(!robot() && feed.detailId==room){
      sync(feed);
      if(!feed.screens.empty()){
        const auto& kind=feed.screens[shot].kind;
        if(kind=="pdf"){page=std::clamp(page+n,0,feed.pages-1);return;}
        if(kind=="model"){angle=(angle+(n%24)*15+360)%360;return;}
      }
    }
    scrollBy(feed,n);
  }
  bool playable(const string& kind)const{return kind=="audio"||kind=="video"||kind=="gif";}
  void play(Feed& feed,bool restart){
    if(feed.detailId!=room || feed.screens.empty())return;
    sync(feed);
    if(!playable(feed.screens[shot].kind))return;
    stopped=!restart && !stopped && !feed.finished && feed.requestedImage==shot;
    if(stopped)feed.command("STOP");
    else feed.requestImage(shot,1,0,0,true);
  }
  void key(Feed& feed,SDL_Keycode key) {
    if(key==SDLK_ESCAPE || key==SDLK_BACKSPACE){if(zoom)zoom=false;else close(feed);return;}
    if(key==SDLK_UP || key==SDLK_DOWN)scrollBy(feed,key==SDLK_UP?-1:1);
    if(key==SDLK_e && !zoom){openDesk(feed);return;}
    if(robot()){
      if(!workerScreen&&key>=SDLK_1&&key<=SDLK_3)ask(feed,int(key-SDLK_1));
    } else {
      if(key==SDLK_LEFT || key==SDLK_RIGHT)pick(feed,key==SDLK_LEFT?-1:1);
      if(key==SDLK_SPACE || key==SDLK_r)play(feed,key==SDLK_r);
      if(key==SDLK_RETURN && !feed.screens.empty())zoom=!zoom;
    }
  }
  void click(Feed& feed,float x,float y,bool right=false) {
    if(!robot() && hit(picture,x,y) && !feed.screens.empty()){zoom=!zoom;return;}
    if(right || !hit(panel,x,y)||hit(closeBox,x,y)){key(feed,SDLK_ESCAPE);return;}
    if(robot()){
      if(hit(lower,x,y))openDesk(feed);
      else if(!workerScreen&&hit(menu,x,y)){
        int option=int((y-menu.y)/46);
        if(option>=0&&option<3)ask(feed,option);
      }
    } else {
      if(!zoom && hit(lower,x,y))openDesk(feed);
      else if(hit(prev,x,y))pick(feed,-1);
      else if(hit(next,x,y))pick(feed,1);
      else if(hit(transport,x,y))play(feed,false);
      else if(!zoom && hit(transcript,x,y))scrollBy(feed,y<transcript.y+transcript.h/2?-1:1);
    }
  }
  void draw(Canvas& c, Feed& feed,const Room& entry,float w,float h,float t,bool reduced,bool factory){
    if(!robot())sync(feed);
    const float pw=std::min(w-60,1030.f),ph=std::min(h-76,568.f);
    const float x=std::round((w-pw)*.5f),y=std::round((h-ph)*.5f);
    panel={x,y,pw,ph};
    c.rect(0,0,w,h,0x040810,.79f);
    box(c,panel,0x111e2f,0x456279);
    const float split=x+std::floor(pw*.57f);
    const float side=split+15;
    const float right=x+pw;
    const float body=y+82;
    const float end=y+ph;
    const bool ready=feed.detailId==room;
    const auto& title=ready&&!feed.project.empty()?feed.project:entry.project.empty()?entry.title:entry.project;
    switchView=closeBox={};
    if(!zoom){
      c.rect(x+22,y+20,7,7,mint);
      const auto role=projectPC?"PROJECT PC   /   Read only":agent==0?"ORCHESTRATOR   /   Main session":
        workerScreen?"SUBAGENT   /   Workstation":"SUBAGENT   /   Recorded updates";
      c.text(x+38,y+15,14,role,agent==0&&!projectPC?peach:mint,pw-(projectPC?446:274));
      c.text(x+22,y+38,21,title==entry.title?title:title+"  /  "+entry.title,paper,pw-(projectPC?422:275));
      switchView={right-230,y+20,112,32};
      box(c,switchView,raised,mint);c.text(right-219,y+28,14,factory?"H  Studio":"H  Factory",mint);
      closeBox={right-110,y+20,90,32};
      box(c,closeBox,well,line);c.text(right-98,y+28,14,"Esc Back",paper);
      c.rect(x+1,y+70,pw-2,1,line);
    } else {panel={0,0,w,h};c.rect(0,0,w,h,ink);}
    if(!ready){c.text(x+23,body+20,17,"Opening the local record…",muted);return;}
    if(robot()){
      if(workerScreen) {
        const auto* worker=member(feed);
        c.text(x+24,body+8,20,name,peach,pw-48);
        c.text(x+24,body+38,14,worker?worker->status+"   ·   "+worker->info:"No longer in the local record",muted,pw-48);
        const auto description=worker ? worker->task+"\n\n"+(worker->progress.empty()?"No additional progress recorded.":worker->progress) : "";
        const auto lines=linesOf(c,description,pw-84);
        const int fit=std::max(1,int((end-body-150)/22));
        scroll=std::clamp(scroll,0,std::max(0,int(lines.size())-fit));
        box(c,{x+22,body+70,pw-44,end-body-136},ink,line);
        for(int i=0;i<fit&&i+scroll<int(lines.size());++i)c.text(x+40,body+81+i*22,16,lines[i+scroll],paper,pw-82);
        lower={x+22,end-54,pw-44,36};
        c.text(x+22,end-47,15,"E   Back to subagent",peach);
        return;
      }
      if(revision!=feed.cardRevision) {
        if(question>=0)describe(feed,question);
        revision=feed.cardRevision;
      }
      const float art=std::min(pw*.34f,330.f);
      const auto pose=AvatarPose{0,0,100,0,t,0,feed.level,agent==0?"amber":"sky",true,reduced,name};
      drawAvatarPortrait(c,{x+18,body+3,art,ph-108},pose,feed.level>.07f?"Speaking":"On the floor");
      const float start=x+art+42, rw=right-start-22;
      const auto* worker=member(feed);
      c.text(start,body+1,19,name,peach,rw);
      c.text(start,body+24,13,worker?worker->status+"   ·   "+worker->info:
        agent==0?"Orchestrator   ·   "+entry.status:"Recorded subagent",muted,rw);
      menu={start,body+44,rw,138};
      static const char* questions[]={"1   What are you working on?","2   How is it going?","3   What was the latest reply?"};
      for(int i=0;i<3;i++){
        box(c,{start,menu.y+46*i,rw,38},raised,line);
        c.text(start+13,menu.y+11+46*i,15,i==2&&agent>0?"3   Role, model and last activity":questions[i],paper,rw-28);
      }
      const float first=body+198;
      const auto lines=linesOf(c,answer.empty()?(worker?worker->task:"Choose a question to view the local record."):answer,rw-8);
      int fit=std::max(1,int((end-63-first)/22));
      scroll=std::clamp(scroll,0,std::max(0,int(lines.size())-fit));
      for(int i=0;i<fit&&i+scroll<int(lines.size());++i)c.text(start,first+i*22,16,lines[i+scroll],mint,rw);
      lower={start,end-54,rw,36};
      c.text(start,end-47,15,agent==0?"E   Project PC":"E   Worker PC",peach);
      c.text(right-130,end-47,13,"Local only",muted);
      return;
    }
    if(!zoom){
      lower={right-390,y+20,152,32};
      box(c,lower,raised,peach);
      c.text(lower.x+13,lower.y+8,14,"E   Orchestrator",peach);
    }
    const float imgW=zoom?std::min(w-56,(h-103)*16/9):std::min(split-x-38,(ph-215)*16/9);
    const float imgH=imgW*9/16;
    picture={zoom?(w-imgW)/2:x+21,zoom?(h-imgH-48)/2:body+31,imgW,imgH};
    if(!zoom){
      c.text(x+21,body+2,15,"Project gallery",mint);
      c.text(split-170,body+3,13,"Click media to zoom",muted);
    }
    box(c,{picture.x-2,picture.y-2,imgW+4,imgH+4},ink,line);
    transport=prev=next={};
    if(!feed.screens.empty()){
      const auto& item=feed.screens[shot];
      const bool moving=playable(item.kind);
      if(!stopped)feed.requestImage(shot,zoom&&!moving?2:1,page,angle);
      if(feed.photoOwner==room && feed.picture==shot && !feed.photo.empty())
        c.image(picture.x,picture.y,imgW,imgH,feed.photoWidth(),feed.photoHeight(),feed.photo,feed.imageRevision);
      else c.text(picture.x+18,picture.y+18,15,stopped?"Stopped":feed.picture==shot?"Preview unavailable":"Loading preview…",muted,imgW-36);
      const float after=picture.y+imgH+9;
      prev={picture.x,after,38,30};next={picture.x+imgW-38,after,38,30};
      box(c,prev,raised,line);box(c,next,raised,line);
      c.text(prev.x+12,prev.y+4,18,"‹",paper);c.text(next.x+12,next.y+4,18,"›",paper);
      if(moving){
        transport={next.x-96,after,88,30};
        box(c,transport,raised,mint);
        c.text(transport.x+16,after+7,14,stopped||feed.finished?"Replay":"Stop",mint);
      }
      c.text(prev.x+47,after+7,14,std::to_string(shot+1)+"/"+std::to_string(feed.screens.size())+"   "+item.name,paper,imgW-(moving?192:95));
      const string hint=item.kind=="pdf"?"Wheel   Page "+std::to_string(page+1)+" / "+std::to_string(feed.pages):
        item.kind=="model"?"Wheel   Rotate":moving?"R   Replay":"";
      c.text(picture.x,after+37,13,string(zoom?"Esc   Back     ":"")+"← →   Media     "+hint,muted,imgW);
      if(zoom)return;
    }else{
      c.text(picture.x+15,picture.y+14,16,"Activity",peach);
      const auto count=std::min(int(feed.cards[0].size()),int((imgH-82)/32));
      for(int n=0;n<count;++n){
        c.rect(picture.x+17,picture.y+56+n*32,6,6,mint);
        c.text(picture.x+34,picture.y+49+n*32,15,feed.cards[0][n].title,paper,imgW-48);
      }
      c.text(picture.x+15,picture.y+imgH-31,14,"Waiting for project media",muted,imgW-24);
    }
    c.rect(split,body+1,1,end-body-21,line);
    c.text(side,body+2,15,"Messages",mint);
    if(!feed.screens.empty() && !feed.cards[1].empty()){
      const auto& item=feed.screens[shot];
      const auto& selected=feed.cards[1][message];
      const bool linked=(!item.messageKey.empty() && item.messageKey==selected.key) || item.key==selected.screenKey;
      c.text(side+112,body+3,13,linked?"Linked to media":"No matching link",linked?mint:muted,right-side-120);
    }
    transcript={side,body+29,right-side-16,end-body-73};
    const auto& messages=feed.cards[1];
    message=std::clamp(message,0,std::max(0,int(messages.size())-1));
    float lineY=transcript.y+3;
    if(messages.empty())c.text(side,lineY,15,"No messages yet.",muted);
    c.clip(transcript);
    for(int i=message;i<int(messages.size()) && lineY<end-82;++i){
      const auto& item=messages[i];
      c.text(side+3,lineY,13,item.kind,item.kind.starts_with("You")?peach:violet,transcript.w-12);
      lineY+=22;
      const auto lines=linesOf(c,item.detail,transcript.w-16);
      for(int j=0;j<std::min(5,int(lines.size()));++j){
        c.text(side+3,lineY,16,lines[j],paper,transcript.w-12);
        lineY+=21;
      }
      if(lines.size()>5){c.text(side+3,lineY,13,"…",muted);lineY+=17;}
      lineY+=8;
      c.rect(side,lineY,transcript.w-8,1,line);
      lineY+=12;
    }
    c.unclip();
    if(!messages.empty())c.text(side,end-37,13,"↑ ↓   Messages   "+std::to_string(message+1)+" / "+std::to_string(messages.size()),muted,transcript.w);
  }
};

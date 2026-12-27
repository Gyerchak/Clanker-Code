#pragma once
// Drawn inside the game render pass. This screen reads an already selected
// room only. It has no filesystem or network access.
struct Computer {
  bool visible=false;
  int agent=-1, shot=0, message=0, scroll=0, requested=-1;
  string room, name, answer;
  std::uint64_t revision=0;
  View panel{}, closeBox{}, prev{}, next{}, lower{}, menu{}, picture{}, transcript{};
  int pageRows=0;
  bool robot() const { return agent>=0; }
  void show(const Room& r,int worker) {
    visible=true;
    agent=worker;
    name=agent>=0 && agent<int(r.agents.size())?r.agents[agent]:"Operator "+std::to_string(worker+1);
    room=r.id;
    answer.clear();
    shot=message=scroll=0;requested=-1;revision=0;
  }
  void close(){visible=false;}
  void ask(Feed& feed,int choice) {
    if(feed.detailId!=room)return;
    const auto& tasks=feed.cards[0];
    const Card* worker=nullptr;
    int index=0;
    for(const auto& item:tasks)if(item.kind.find("Worker")!=string::npos) {
      if(++index==agent){worker=&item;break;}
    }
    if(!worker&&!tasks.empty())worker=&tasks.front();
    const auto& words=feed.cards[1];
    if(choice==0)answer=worker?worker->title:"No outstanding assignments are recorded.";
    else if(choice==1)answer=worker&&!worker->detail.empty()?worker->detail:"No progress notes yet.";
    else {
      auto reply=std::find_if(words.begin(),words.end(),[](const auto& entry){return entry.kind.starts_with("Agent")||entry.kind=="Guide";});
      answer=reply==words.end()?"There is no recorded reply yet.":reply->detail;
    }
    scroll=0;
    if(feed.enabled)feed.command("ASK",room+"\t"+std::to_string(std::clamp(agent,0,5))+"\t"+std::to_string(choice));
  }
  void pick(Feed& feed,int dir){
    if(feed.detailId!=room)return;
    const auto count=int(feed.screens.size());
    if(count)shot=(shot+dir+count)%count;
  }
  void scrollBy(Feed& feed,int n){
    if(robot())scroll=std::max(0,scroll+n);
    else message=std::clamp(message+n,0,std::max(0,int(feed.cards[1].size())-1));
  }
  void key(Feed& feed,SDL_Keycode key) {
    if(key==SDLK_ESCAPE || key==SDLK_BACKSPACE){close();return;}
    if(key==SDLK_UP || key==SDLK_DOWN)scrollBy(feed,key==SDLK_UP?-1:1);
    if(robot()){
      if(key>=SDLK_1&&key<=SDLK_3)ask(feed,int(key-SDLK_1));
      if(key==SDLK_e)agent=-1;
    } else {
      if(key==SDLK_LEFT || key==SDLK_RIGHT)pick(feed,key==SDLK_LEFT?-1:1);
    }
  }
  void click(Feed& feed,float x,float y) {
    if(!hit(panel,x,y)||hit(closeBox,x,y)){close();return;}
    if(robot()){
      if(hit(lower,x,y))agent=-1;
      else if(hit(menu,x,y)){
        int option=int((y-menu.y)/46);
        if(option>=0&&option<3)ask(feed,option);
      }
    } else {
      if(hit(prev,x,y))pick(feed,-1);
      if(hit(next,x,y)||hit(picture,x,y))pick(feed,1);
      if(hit(transcript,x,y))scrollBy(feed,y<transcript.y+transcript.h/2?-1:1);
    }
  }
  void draw(Canvas& c, Feed& feed,const Room& entry,float w,float h,float t,bool reduced){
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
    c.rect(x+22,y+20,7,7,mint);
    c.text(x+38,y+15,14,robot()?"ROBOT   /   Recorded updates":"WORKSTATION   /   Read only",mint,pw-170);
    c.text(x+22,y+38,21,title==entry.title?title:title+"  /  "+entry.title,paper,pw-155);
    closeBox={right-110,y+20,90,32};
    box(c,closeBox,well,line);c.text(right-98,y+28,14,"Esc Back",paper);
    c.rect(x+1,y+70,pw-2,1,line);
    if(!ready){c.text(x+23,body+20,17,"Opening the local record…",muted);return;}
    if(robot()){
      const float art=std::min(pw*.34f,330.f);
      const auto pose=AvatarPose{0,0,100,0,t,0,feed.level,agent%3==0?"sky":agent%3==1?"amber":"violet",true,reduced,name};
      drawAvatarPortrait(c,{x+18,body+3,art,ph-108},pose,feed.level>.07f?"Speaking":"On the floor");
      const float start=x+art+42, rw=right-start-22;
      c.text(start,body+5,20,name,peach,rw);
      menu={start,body+44,rw,138};
      static const char* questions[]={"1   What are you working on?","2   How is it going?","3   What was the latest reply?"};
      for(int i=0;i<3;i++){
        box(c,{start,menu.y+46*i,rw,38},raised,line);
        c.text(start+13,menu.y+11+46*i,15,questions[i],paper,rw-28);
      }
      const float first=body+198;
      const auto lines=linesOf(c,answer.empty()?"Ask about this session. I use its recorded activity and messages.":answer,rw-8);
      int fit=std::max(1,int((end-63-first)/22));
      scroll=std::clamp(scroll,0,std::max(0,int(lines.size())-fit));
      for(int i=0;i<fit&&i+scroll<int(lines.size());++i)c.text(start,first+i*22,16,lines[i+scroll],mint,rw);
      lower={start,end-54,rw,36};
      c.text(start,end-47,15,"E   Open computer",peach);
      c.text(right-130,end-47,13,"Local only",muted);
      return;
    }
    if(revision!=feed.cardRevision) {
      revision=feed.cardRevision;
      shot=std::clamp(shot,0,std::max(0,int(feed.screens.size())-1));
      if(feed.picture<0)requested=-1;
    }
    const float imgW=split-x-38,imgH=imgW*9/16;
    picture={x+21,body+31,imgW,imgH};
    c.text(x+21,body+2,15,"Project screens",mint);
    box(c,{picture.x-2,picture.y-2,imgW+4,imgH+4},ink,line);
    if(!feed.screens.empty()){
      if(requested!=shot){feed.command("IMAGE",room+"\t"+std::to_string(shot));requested=shot;}
      if(feed.photoOwner==room && feed.picture==shot && !feed.photo.empty())
        c.image(picture.x,picture.y,imgW,imgH,544,306,feed.photo,feed.imageRevision);
      else c.text(picture.x+18,picture.y+18,15,feed.picture==shot?"Preview unavailable":"Loading preview…",muted,imgW-36);
      const float after=picture.y+imgH+9;
      prev={picture.x,after,38,30};next={picture.x+imgW-38,after,38,30};
      box(c,prev,raised,line);box(c,next,raised,line);
      c.text(prev.x+12,prev.y+4,18,"‹",paper);c.text(next.x+12,next.y+4,18,"›",paper);
      c.text(prev.x+47,after+7,14,std::to_string(shot+1)+"/"+std::to_string(feed.screens.size())+"   "+feed.screens[shot],muted,imgW-95);
    }else{
      c.text(picture.x+15,picture.y+14,16,"Activity",peach);
      const auto count=std::min(int(feed.cards[0].size()),int((imgH-82)/32));
      for(int n=0;n<count;++n){
        c.rect(picture.x+17,picture.y+56+n*32,6,6,mint);
        c.text(picture.x+34,picture.y+49+n*32,15,feed.cards[0][n].title,paper,imgW-48);
      }
      c.text(picture.x+15,picture.y+imgH-31,14,"No linked screenshots",muted,imgW-24);
    }
    c.rect(split,body+1,1,end-body-21,line);
    c.text(side,body+2,15,"Messages",mint);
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
    if(!messages.empty())c.text(side,end-37,13,"Scroll messages   "+std::to_string(message+1)+" / "+std::to_string(messages.size()),muted,transcript.w);
  }
};

#include "avatar.hpp"

#include <algorithm>
#include <array>
#include <cmath>
#include <numbers>
#include <span>
#include <vector>

namespace studio {
namespace {
constexpr float tau = 2 * std::numbers::pi_v<float>;

struct Point { float x, y; };
struct Vec {
    float x{}, y{}, z{};
    Vec operator+(Vec b) const { return {x + b.x, y + b.y, z + b.z}; }
    Vec operator-(Vec b) const { return {x - b.x, y - b.y, z - b.z}; }
    Vec operator*(float s) const { return {x * s, y * s, z * s}; }
};

float dot(Vec a, Vec b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
Vec cross(Vec a, Vec b) { return {a.y*b.z-a.z*b.y, a.z*b.x-a.x*b.z, a.x*b.y-a.y*b.x}; }
Vec normal(Vec v) {
    const auto length = std::sqrt(dot(v,v));
    return length > 0.00001f ? v*(1/length) : Vec{};
}

struct Transform {
    Vec x{1,0,0}, y{0,1,0}, z{0,0,1}, p{};
    Vec direction(Vec d) const { return x*d.x+y*d.y+z*d.z; }
    Vec point(Vec v) const { return p+direction(v); }
    Transform at(Vec origin) const { return {x,y,z,point(origin)}; }
    Transform pitch(float angle) const {
        const auto c=std::cos(angle), s=std::sin(angle);
        return {x,y*c+z*s,z*c-y*s,p};
    }
    Transform yaw(float angle) const {
        const auto c=std::cos(angle), s=std::sin(angle);
        return {x*c-z*s,y,z*c+x*s,p};
    }
    Transform roll(float angle) const {
        const auto c=std::cos(angle), s=std::sin(angle);
        return {x*c+y*s,y*c-x*s,z,p};
    }
};

float unit(float n) { return std::isfinite(n) ? std::clamp(n,0.f,1.f) : 0.f; }
Color mix(Color left, Color right, float amount) {
    const auto channel = [&](unsigned shift) {
        const float a = (left >> shift) & 255, b = (right >> shift) & 255;
        return static_cast<Color>(std::lround(a + (b-a)*amount)) << shift;
    };
    return channel(16) | channel(8) | channel(0);
}

Color shade(Color color, float light) {
    if (light >= 1) return mix(color,0xf5fbff,std::min(0.27f,(light-1)*0.43f));
    return mix(0x101525,color,std::max(0.f,light));
}

struct Palette {
    std::string_view name;
    Color shell, bevel, trim, seam, accent, display, ink;
    float blinkOffset;
};
constexpr Palette amber{"Pip",0xe2a467,0xf2bc82,0x4c3a3b,0x2a2634,0xffdb94,0x211d30,0x392239,0.f};
constexpr Palette sky{"Lumen",0x6daecd,0x97c9dd,0x354e6e,0x252f47,0x94f4dd,0x152837,0x15313e,1.26f};
constexpr Palette violet{"Rue",0xa183d7,0xbda6e3,0x524670,0x2d293f,0xf8b0d7,0x261e37,0x442847,2.4f};

const Palette& palette(std::string_view look) {
    if (look=="amber" || look=="Pip" || look=="pip") return amber;
    if (look=="violet" || look=="Rue" || look=="rue") return violet;
    return sky;
}

struct Face {
    Point a,b,c;
    std::array<float,3> depth;
    Color color;
};

struct Projection {
    float x, y, scale, distance;
    Transform transform;
    Point point(Vec p) const {
        const auto perspective = distance/std::max(distance-p.z,1.f);
        return {x + scale*p.x*perspective, y - scale*p.y*perspective};
    }
    float depth(float z) const { return std::clamp(1.5f-distance/std::max(distance-z,1.f),0.f,1.f); }
};

struct Mesh {
    Projection camera;
    std::vector<Face> faces;
    int corners;

    Mesh(const AvatarPose& pose, float yaw)
        : camera{pose.x,pose.y,pose.height/4.15f,pose.portrait?10.f:14.f,
                 Transform{}.pitch(pose.portrait?0.12f:0.31f).yaw(yaw)},
          corners(pose.height>=70?4:2) {
        faces.reserve(2600);
    }

    void surface(const Transform& part, std::span<const Vec> vertices, Color color,
                 float emission = 0, float depthBias = 0) {
        const auto a=camera.transform.point(part.point(vertices[0]));
        const auto b=camera.transform.point(part.point(vertices[1]));
        const auto c=camera.transform.point(part.point(vertices[2]));
        const auto n=normal(cross(b-a,c-a));
        const auto center=(a+b+c)*(1.f/3);
        if (dot(n,Vec{0,0,camera.distance}-center)<=0.001f) return;
        const auto light = 0.64f + 0.54f*std::max(0.f,dot(n,Vec{-0.49f,0.73f,0.48f}));
        const Color lit = mix(shade(color,light),color,emission);
        auto previous = b;
        const auto anchor = camera.point(a);
        for (std::size_t i=2;i<vertices.size();++i) {
            const auto v=camera.transform.point(part.point(vertices[i]));
            const auto inset=depthBias*.015f;
            faces.push_back({anchor,camera.point(previous),camera.point(v),
                             {camera.depth(a.z+inset),camera.depth(previous.z+inset),camera.depth(v.z+inset)},lit});
            previous=v;
        }
    }

    std::vector<Vec> rounded(float width,float height,float radius,float z) const {
        std::vector<Vec> ring;
        radius=std::clamp(radius,0.005f,std::min(width,height)*0.49f);
        const float dx=width/2-radius,dy=height/2-radius;
        const std::array<Vec,4> centers{{{dx,dy,z},{-dx,dy,z},{-dx,-dy,z},{dx,-dy,z}}};
        ring.reserve(4*(corners+1));
        for (int corner=0;corner<4;corner++) {
            for (int point=0;point<=corners;point++) {
                const auto angle=(corner+float(point)/corners)*tau/4;
                ring.push_back(centers[corner]+Vec{std::cos(angle)*radius,std::sin(angle)*radius,0});
            }
        }
        return ring;
    }

    // A pill-faced shell with physical chamfer surfaces and a flat back.
    void shell(const Transform& part,float width,float height,float depth,float round,
               float bevel,Color base,Color rim,float bias=0) {
        bevel=std::clamp(bevel,0.005f,std::min({width,height,depth})*0.43f);
        const auto rear=rounded(width-2*bevel,height-2*bevel,round-bevel,-depth/2);
        const auto rearEdge=rounded(width,height,round,-depth/2+bevel);
        const auto frontEdge=rounded(width,height,round,depth/2-bevel);
        const auto front=rounded(width-2*bevel,height-2*bevel,round-bevel,depth/2);
        const std::array<std::span<const Vec>,4> sections{rear,rearEdge,frontEdge,front};
        for (std::size_t i=0;i+1<sections.size();++i) {
            const auto low=sections[i],high=sections[i+1];
            for (std::size_t j=0;j<low.size();++j) {
                const auto next=(j+1)%low.size();
                const std::array quad{low[j],low[next],high[next],high[j]};
                surface(part,quad,i==1?base:rim,0,bias);
            }
        }
        surface(part,front,base,0,bias);
        auto back=rear;
        std::reverse(back.begin(),back.end());
        surface(part,back,base,0,bias);
    }

    void plate(const Transform& part,float w,float h,float r,Color color,float emission=0,float bias=0) {
        surface(part,rounded(w,h,r,0),color,emission,bias);
    }

    void draw(Canvas& canvas) {
        canvas.beginDepth();
        for (const auto& face:faces)
            canvas.triangleDepth(face.a.x,face.a.y,face.depth[0],face.b.x,face.b.y,face.depth[1],
                                 face.c.x,face.c.y,face.depth[2],face.color);
        canvas.endDepth();
    }
};

void ellipse(Canvas& canvas,float x,float y,float rx,float ry,Color color,float opacity=1,int segments=40) {
    Point previous{x+rx,y};
    for (int i=1;i<=segments;i++) {
        const float angle=tau*i/segments;
        const Point current{x+std::cos(angle)*rx,y+std::sin(angle)*ry};
        canvas.triangle(x,y,previous.x,previous.y,current.x,current.y,color,opacity);
        previous=current;
    }
}

float blink(float time,float offset) {
    const float phase=std::fmod(time+offset+40.f,4.0f);
    const float close=std::max(0.f,1-std::abs(phase-3.68f)/0.11f);
    return 1-0.91f*close*close;
}

void foot(Mesh& mesh,const Transform& ankle,const Palette& p) {
    mesh.shell(ankle.at({0,-0.05f,0.085f}),.51f,.20f,.75f,.15f,.031f,p.seam,p.trim);
    mesh.shell(ankle.at({0,0.070f,0.07f}),.50f,.20f,.72f,.13f,.040f,p.shell,p.bevel);
    mesh.plate(ankle.at({0,.077f,.435f}),.25f,.043f,.017f,p.accent,0.8f,.04f);
}

void leg(Mesh& mesh,const Transform& root,const Palette& p,float x,float wave,float stride) {
    const float swing=wave*.43f*stride;
    const float bend=std::max(0.f,-wave)*.58f*stride;
    const auto hip=root.at({x,1.40f,0}).pitch(swing);
    mesh.shell(hip.at({0,-.23f,0}),.34f,.56f,.43f,.12f,.045f,p.trim,p.bevel);
    const auto knee=hip.at({0,-.51f,0}).pitch(bend);
    mesh.shell(knee,.40f,.25f,.47f,.11f,.038f,p.seam,p.trim);
    mesh.shell(knee.at({0,-.28f,0}),.39f,.49f,.43f,.11f,.051f,p.shell,p.bevel);
    mesh.plate(knee.at({0,-.20f,.219f}),.17f,.065f,.025f,p.trim,.1f,.04f);
    foot(mesh,knee.at({0,-.63f,0}).pitch(-swing-bend),p);
}

void arm(Mesh& mesh,const Transform& body,const Palette& p,int side,float wave,float time,float speech,float stride) {
    const float signedSide=float(side);
    const float upperPitch=-wave*.54f*stride+speech*(.11f+.18f*std::sin(time*7+side));
    const auto shoulder=body.at({signedSide*.89f,2.39f,0}).roll(signedSide*(.13f+speech*.29f)).pitch(upperPitch);
    mesh.shell(shoulder,.51f,.46f,.58f,.17f,.065f,p.shell,p.bevel);
    mesh.shell(shoulder.at({0,-.25f,0}),.32f,.51f,.37f,.10f,.048f,p.trim,p.bevel);
    const auto elbow=shoulder.at({0,-.53f,0}).pitch(-.13f-speech*(.46f+.22f*std::sin(time*8+side)));
    mesh.shell(elbow,.34f,.25f,.42f,.11f,.04f,p.seam,p.trim);
    mesh.shell(elbow.at({0,-.24f,.015f}),.39f,.43f,.48f,.135f,.054f,p.shell,p.bevel);
    mesh.plate(elbow.at({0,-.205f,.262f}),.19f,.065f,.026f,p.accent,.7f,.06f);
    const auto hand=elbow.at({0,-.49f,.02f});
    mesh.shell(hand,.40f,.25f,.37f,.113f,.045f,p.trim,p.bevel);
    mesh.shell(hand.at({-signedSide*.17f,.02f,.06f}),.15f,.15f,.19f,.055f,.025f,p.shell,p.bevel);
}

void helmet(Mesh& mesh,const Transform& body,const Palette& p,float time,float motion,float amp) {
    const auto head=body.at({0,3.16f,.045f})
        .yaw(.035f*std::sin(time*1.25f)*motion)
        .pitch((-.08f+.04f*std::sin(time*6))*amp*motion)
        .roll(.028f*std::sin(time*2.4f)*motion);
    mesh.shell(head,1.86f,1.37f,1.17f,.29f,.119f,p.shell,p.bevel);
    mesh.shell(head.at({0,-.64f,.04f}),1.23f,.27f,.83f,.12f,.065f,p.trim,p.seam);
    for (int side : {-1,1}) {
        const auto ear=head.at({side*.99f,-.004f,-.02f}).yaw(side*tau/4);
        mesh.shell(ear,.55f,.65f,.23f,.16f,.055f,p.trim,p.bevel);
        mesh.plate(ear.at({0,0,.117f}),.30f,.42f,.14f,p.shell,.15f,.08f);
        mesh.plate(ear.at({0,0,.119f}),.083f,.26f,.04f,p.accent,.6f,.10f);
    }
    const auto antenna=head.at({-.43f,.77f,-.06f}).roll(.20f+.15f*std::sin(time*5)*motion);
    mesh.shell(antenna,.13f,.36f,.15f,.056f,.025f,p.trim,p.bevel);
    mesh.shell(antenna.at({0,.22f,0}),.26f,.26f,.25f,.102f,.06f,p.bevel,p.accent);
    mesh.plate(antenna.at({0,.22f,.13f}),.095f,.095f,.044f,p.accent,1,.045f);
    mesh.shell(head.at({.43f,.60f,-.16f}),.32f,.19f,.35f,.078f,.04f,p.trim,p.bevel);

    const auto bezel=head.at({0,.029f,.553f});
    mesh.shell(bezel,1.61f,1.06f,.15f,.24f,.055f,p.trim,p.bevel,.035f);
    const auto screen=bezel.at({0,0,.077f});
    mesh.plate(screen,1.44f,.91f,.19f,p.display,1,.10f);
    mesh.plate(screen.at({0,.36f,.001f}),1.08f,.062f,.027f,mix(p.display,p.shell,.27f),1,.105f);

    const auto open=blink(time,p.blinkOffset);
    for (int side : {-1,1}) {
        const auto eye=screen.at({side*.342f+.018f*std::sin(time*1.6f)*motion,.097f,.007f});
        mesh.plate(eye,.41f,.335f*open+.036f,.128f,mix(p.display,p.accent,.24f),1,.117f);
        mesh.plate(eye.at({0,0,.002f}),.278f,.246f*open+.032f,.104f,p.accent,1,.120f);
        if (open>.45f) {
            mesh.plate(eye.at({.036f,.012f,.004f}),.114f,.153f*open,.055f,p.ink,1,.123f);
            mesh.plate(eye.at({.063f,.053f,.006f}),.049f,.049f,.024f,0xf8ffff,1,.126f);
        }
        for (int i=0;i<3;i++)
            mesh.plate(screen.at({side*(.56f+i*.055f),-.20f,.009f}),.022f,.028f,.009f,
                       mix(p.display,p.accent,.46f+.1f*i),1,.13f);
    }

    const float mouthWidth=.31f+.13f*amp;
    const float mouthHeight=.051f+.23f*amp;
    const auto mouth=screen.at({0,-.243f,.013f});
    mesh.plate(mouth,mouthWidth+.093f,mouthHeight+.062f,.13f,p.ink,1,.14f);
    mesh.plate(mouth.at({0,0,.004f}),mouthWidth,mouthHeight,.11f,p.accent,1,.15f);
    if (amp>.11f) {
        for (int i=-1;i<=1;i++)
            mesh.plate(mouth.at({i*.079f,-.016f,.007f}),.026f,mouthHeight*.48f,.013f,
                       mix(p.ink,p.accent,.31f),1,.16f);
    }
}

void torso(Mesh& mesh,const Transform& body,const Palette& p,float time,float amp) {
    mesh.shell(body.at({0,1.42f,0}),1.15f,.39f,.73f,.16f,.07f,p.trim,p.bevel);
    mesh.shell(body.at({0,2.02f,0}),1.58f,1.03f,1.02f,.23f,.104f,p.shell,p.bevel);
    mesh.shell(body.at({0,2.59f,0}),.86f,.22f,.66f,.098f,.045f,p.trim,p.bevel);
    const auto chest=body.at({0,2.00f,.498f});
    mesh.shell(chest,1.22f,.68f,.19f,.17f,.063f,p.trim,p.bevel,.035f);
    mesh.plate(chest.at({0,0,.099f}),1.05f,.52f,.13f,p.display,1,.085f);
    const auto instrument=chest.at({-.29f,.017f,.103f});
    mesh.plate(instrument,.29f,.29f,.139f,mix(p.display,p.accent,.37f),1,.095f);
    mesh.plate(instrument.at({0,0,.004f}),.183f,.183f,.090f,p.accent,1,.10f);
    mesh.plate(instrument.at({0,0,.007f}),.096f,.096f,.047f,p.display,1,.11f);
    for(int i=0;i<4;i++) {
        const float gain=.26f+.34f*(1+std::sin(time*7+i*.79f))*.5f+.31f*amp;
        mesh.plate(chest.at({-.016f+i*.105f,.02f,.105f}),.050f,.090f+gain*.23f,.023f,
                   mix(p.display,p.accent,.35f+gain*.65f),1,.11f);
    }
    mesh.plate(body.at({0,1.425f,.370f}),.50f,.045f,.021f,mix(p.trim,p.accent,.56f),1,.06f);
}

} // namespace

void drawAvatar(Canvas& canvas,const AvatarPose& raw) {
    if (!(raw.height>0) || !std::isfinite(raw.height) || !std::isfinite(raw.x) || !std::isfinite(raw.y)) return;
    auto pose=raw;
    pose.height=std::min(raw.height,2000.f);
    const float time=std::isfinite(pose.time)?std::fmod(std::max(0.f,pose.time),120.f):0.f;
    const float motion=pose.reduced?0.f:1.f;
    const float stride=unit(pose.stride)*motion;
    const float amp=unit(pose.amplitude);
    const float yaw=std::isfinite(pose.yaw)?std::remainder(pose.yaw,tau):0.f;
    const float wave=std::sin(tau*time*1.65f);
    const auto& p=palette(pose.look);
    if (!pose.portrait) {
        ellipse(canvas,pose.x,pose.y+pose.height*.024f,pose.height*.30f,pose.height*.085f,0x121825,.22f,18);
        ellipse(canvas,pose.x,pose.y+pose.height*.025f,pose.height*.23f,pose.height*.055f,0x121825,.21f,18);
    }
    Mesh mesh(pose,yaw);
    const float step=std::abs(wave)*.069f*stride;
    const float idle=.026f*std::sin(time*2.1f)*motion;
    const auto root=Transform{}.at({0,step+idle,0});
    const auto body=root.pitch(.06f*stride+motion*(-.057f*amp+.012f*std::sin(time*3.1f)))
        .roll(.032f*stride*wave+motion*.025f*amp*std::sin(time*5.1f));
    leg(mesh,root,p,-.31f,wave,stride);
    leg(mesh,root,p,.31f,-wave,stride);
    torso(mesh,body,p,time*motion,amp);
    arm(mesh,body,p,-1,wave,time,amp*motion,stride);
    arm(mesh,body,p,1,-wave,time,amp*motion,stride);
    helmet(mesh,body,p,time,motion,amp);
    mesh.draw(canvas);
}

void drawAvatarPortrait(Canvas& canvas,View bounds,const AvatarPose& raw,std::string_view status) {
    if (!(bounds.w>0 && bounds.h>0)) return;
    const auto& p=palette(raw.look);
    canvas.clip(bounds);
    constexpr int bands=24;
    for (int band=0;band<bands;band++) {
        const float q=float(band)/bands;
        canvas.rect(bounds.x,bounds.y+bounds.h*q,bounds.w,bounds.h/bands+1,
                    mix(0x101724,0x232938,q));
    }
    const float cx=bounds.x+bounds.w*.5f, cy=bounds.y+bounds.h*.39f;
    const float radius=std::min(bounds.w*.42f,bounds.h*.335f);
    ellipse(canvas,cx,cy,radius*1.22f,radius*1.22f,mix(0x1b2535,p.shell,.18f));
    ellipse(canvas,cx,cy,radius*1.04f,radius*1.04f,mix(0x202c3b,p.shell,.24f));
    ellipse(canvas,cx,cy,radius,radius,mix(0x192331,p.shell,.30f));
    for (int row=0;row<5;row++) {
        const float y=bounds.y+bounds.h*(.50f+row*.085f);
        canvas.rect(bounds.x+bounds.w*.11f,y,bounds.w*.78f,1,0xadc2d4,.14f);
    }
    const float footer=std::min(52.f,std::max(31.f,bounds.h*.144f));
    const float available=bounds.h-footer;
    auto pose=raw;
    pose.x=cx;
    pose.height=std::min(bounds.w*1.20f,available*1.20f);
    pose.y=bounds.y+available*.037f+pose.height*1.101f;
    pose.portrait=true;
    pose.stride=0;
    if (!std::isfinite(pose.yaw)) pose.yaw=0;
    pose.yaw=std::clamp(pose.yaw,-.67f,.67f);
    canvas.clip({bounds.x,bounds.y,bounds.w,available});
    drawAvatar(canvas,pose);
    canvas.unclip();

    const float y=bounds.y+available;
    const float pad=std::clamp(bounds.w*.05f,7.f,15.f);
    canvas.rect(bounds.x,y,bounds.w,footer,0x111823);
    canvas.rect(bounds.x,y,bounds.w,1,mix(0x344354,p.accent,.3f));
    const float title=std::clamp(footer*.36f,11.f,19.f);
    canvas.text(bounds.x+pad,y+3,title,raw.name.empty()?p.name:raw.name,0xf1f6fc,std::max(0.f,bounds.w-2*pad-45));
    if (!status.empty())
        canvas.text(bounds.x+pad,y+title+5,std::min(12.f,footer*.28f),status,0xb6c4d5,std::max(0.f,bounds.w-2*pad-42));
    const float amp=unit(raw.amplitude),right=bounds.x+bounds.w-pad;
    for (int i=0;i<5;i++) {
        const float h=4+i*2.4f;
        const auto color=i<float(amp*5)?p.accent:mix(0x293443,p.accent,.24f);
        canvas.rect(right-27+i*5,y+footer*.62f-h,3,h,color);
    }
    canvas.unclip();
}

} // namespace studio

#pragma once
#include <cstdint>
#include <memory>
#include <span>
#include <string>
#include <string_view>

struct SDL_Window;
namespace studio {
using Color = std::uint32_t; // 0xRRGGBB. Opacity is a separate 0..1 multiplier.
struct View { float x=0, y=0, w=0, h=0; };
class Canvas {
  struct Impl;
  std::unique_ptr<Impl> impl;
public:
  explicit Canvas(SDL_Window* window);
  ~Canvas();
  Canvas(const Canvas&)=delete;
  Canvas& operator=(const Canvas&)=delete;
  // Logical pixels with (0,0) at top left. Apply DPI scale in renderer.
  void begin(float width, float height);
  void clip(View region);
  void unclip();
  void rect(float x,float y,float w,float h,Color c,float opacity=1);
  void triangle(float ax,float ay,float bx,float by,float cx,float cy,Color c,float opacity=1);
  // Independent depth-tested section for projected 3D geometry. Depths are 0..1, nearer first.
  void beginDepth();
  void triangleDepth(float ax,float ay,float az,float bx,float by,float bz,float cx,float cy,float cz,Color c);
  void endDepth();
  // One cached RGBA8 image, at most 1632×918. A new revision needs packed pixels.
  void image(float x,float y,float w,float h,int sourceWidth,int sourceHeight,
             std::span<const unsigned char> rgba,std::uint64_t revision);
  // UTF-8. y is the top of the text line, px is font height, width<0 is unrestricted.
  void text(float x,float y,float px,std::string_view value,Color c,float width=-1);
  float measure(float px,std::string_view value);
  void end(const std::string& capturePPM={});
  std::string device() const;
};
}

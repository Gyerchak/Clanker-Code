#version 450
layout(push_constant) uniform Viewport {
    vec2 scale;
} viewport;
layout(location = 0) in vec2 position;
layout(location = 1) in vec2 uv;
layout(location = 2) in vec4 color;
layout(location = 3) in uint source;
layout(location = 4) in float depth;
layout(location = 0) out vec2 atlasUV;
layout(location = 1) out vec4 tint;
layout(location = 2) flat out uint textureSource;

void main() {
    gl_Position = vec4(position * viewport.scale - vec2(1.0), depth, 1.0);
    atlasUV = uv;
    tint = color;
    textureSource = source;
}

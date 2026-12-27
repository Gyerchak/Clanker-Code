#version 450
layout(set = 0, binding = 0) uniform sampler2D atlas;
layout(location = 0) in vec2 atlasUV;
layout(location = 1) in vec4 tint;
layout(location = 0) out vec4 color;

void main() {
    float coverage = texture(atlas, atlasUV).r;
    color = vec4(tint.rgb, tint.a * coverage);
}

#version 450
layout(set = 0, binding = 0) uniform sampler2D atlas;
layout(set = 0, binding = 1) uniform sampler2D picture;
layout(location = 0) in vec2 atlasUV;
layout(location = 1) in vec4 tint;
layout(location = 2) flat in uint textureSource;
layout(location = 0) out vec4 color;

void main() {
    if (textureSource == 1)
        color = texture(picture, atlasUV) * tint;
    else
        color = vec4(tint.rgb, tint.a * texture(atlas, atlasUV).r);
}

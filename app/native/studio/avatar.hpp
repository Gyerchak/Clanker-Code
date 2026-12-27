#pragma once

#include "renderer.hpp"

namespace studio {

struct AvatarPose {
    float x{}, y{}, height{100}, yaw{}, time{}, stride{}, amplitude{};
    std::string_view look{"sky"};
    bool portrait{}, reduced{};
    std::string_view name{};
};

// Coordinates anchor the model at its feet in logical canvas pixels. Yaw is
// in radians, time in seconds, and stride/amplitude are normalized to 0–1.
void drawAvatar(Canvas&, const AvatarPose&);

// Render the same model in a close-up and label it with the current state.
void drawAvatarPortrait(Canvas&, View bounds, const AvatarPose&, std::string_view status = {});

} // namespace studio

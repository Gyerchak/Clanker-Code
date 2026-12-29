#pragma once

#include <cstdlib>
#include <string>

namespace clanker {
// Older desktop entries and boxes retain the environment names they shipped with.
inline const char *setting(const char *key) {
  for (auto prefix : {"CLANKER_", "CCODE_", "ACODE_"}) {
    const auto value = std::getenv((std::string(prefix) + key).c_str());
    if (value && *value) return value;
  }
  return nullptr;
}
} // namespace clanker

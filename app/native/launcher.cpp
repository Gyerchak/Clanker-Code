// Linux launch path shared by clanker, clanker-web and their box equivalents.
// Reuse the Node runtime recorded at build time only if the selected executable
// still matches. Leave installation, version discovery and rebuilds to bin/.
#include <cstdlib>
#include <filesystem>
#include <fstream>
#include <string>
#include <string_view>
#include <unistd.h>
#include <vector>
#include "terminal.hpp"

namespace fs = std::filesystem;
using namespace std::literals;

namespace {
int run(const fs::path &program, std::vector<std::string> args, int count,
        char **values) {
  std::vector<char *> argv;
  for (auto &arg : args)
    argv.push_back(arg.data());
  argv.insert(argv.end(), values, values + count);
  argv.push_back(nullptr);
  if (args.size() == 4 && args[1] == "--experimental-ffi")
    return terminal::launch(argv.data());
  return execv(program.c_str(), argv.data());
}

bool current(const fs::path &root, const fs::path &runtime,
             const fs::path &stamp) {
  const auto bundle = root / "dist/index.js";
  if (!fs::is_regular_file(bundle) || !fs::is_regular_file(runtime) ||
      fs::last_write_time(runtime) > fs::last_write_time(stamp))
    return false;
  const auto built = fs::last_write_time(bundle);
  if (!fs::is_regular_file(root / "dist/web/app.js") ||
      !fs::is_regular_file(root / "dist/live.json") ||
      fs::last_write_time(root / "package.json") > built)
    return false;
  for (const auto *dir : {"src", "web", "phone", "native", "scripts"})
    for (const auto &entry : fs::recursive_directory_iterator(root / dir))
      if (entry.is_regular_file() && entry.last_write_time() > built)
        return false;
  return true;
}
} // namespace

int main(int argc, char **argv) {
  if (argc < 3)
    return 2;
  const std::string mode(argv[1]);
  if (mode != "clanker" && mode != "clanker-web")
    return 2;
  const auto root = fs::canonical("/proc/self/exe").parent_path().parent_path();
  const auto stamp = root / "dist/runtime.path";
  try {
    std::ifstream file(stamp);
    std::string runtime;
    if (std::getline(file, runtime) && !runtime.empty() && argv[2][0] &&
        fs::equivalent(runtime, argv[2]) && current(root, runtime, stamp)) {
      if (mode == "clanker-web") {
        run(runtime, {runtime, (root / "web/launch.mjs").string()}, argc - 3,
            argv + 3);
      } else {
        const auto *display = getenv("WAYLAND_DISPLAY");
        if (const auto *saved = clanker::setting("WAYLAND_DISPLAY");
            saved && *saved && (!display || !*display))
          setenv("WAYLAND_DISPLAY", saved, 1);
        const int status = run(runtime,
            {runtime, "--experimental-ffi", "--no-warnings",
             (root / "scripts/start.mjs").string()},
            argc - 3, argv + 3);
        if (status >= 0) return status;
      }
    }
  } catch (const fs::filesystem_error &) {
    // Removed runtime, source checkout in progress, or an inaccessible file.
  }
  const auto fallback = root / "bin" / mode;
  setenv("CLANKER_RECOVER_LAUNCH", "1", 1);
  run(fallback, {fallback.string()}, argc - 3, argv + 3);
  return 126;
}

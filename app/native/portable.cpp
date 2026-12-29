#ifdef _WIN32
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#else
#include <unistd.h>
#include "terminal.hpp"
#ifdef __APPLE__
#include <mach-o/dyld.h>
#endif
#endif

#include <algorithm>
#include <cerrno>
#include <cstdlib>
#include <filesystem>
#include <iostream>
#include <stdexcept>
#include <string>
#include <system_error>
#include <vector>

namespace fs = std::filesystem;

namespace {

fs::path executable_path() {
#ifdef _WIN32
  std::wstring path(MAX_PATH, L'\0');
  for (;;) {
    const DWORD size = GetModuleFileNameW(nullptr, path.data(), static_cast<DWORD>(path.size()));
    if (size == 0) throw std::system_error(GetLastError(), std::system_category(), "GetModuleFileNameW");
    if (size < path.size()) {
      path.resize(size);
      return fs::canonical(path);
    }
    path.resize(path.size() * 2);
  }
#elif defined(__APPLE__)
  uint32_t size = 0;
  _NSGetExecutablePath(nullptr, &size);
  std::vector<char> path(size);
  if (_NSGetExecutablePath(path.data(), &size) != 0) throw std::runtime_error("cannot resolve executable path");
  return fs::canonical(path.data());
#else
  return fs::canonical("/proc/self/exe");
#endif
}

using Arg = fs::path::string_type;

std::vector<Arg> node_arguments() {
  const auto self = executable_path();
  const auto root = self.parent_path().parent_path();
  auto name = self.stem().string();
#ifdef _WIN32
  // Windows can launch the same filename with different casing.
  std::transform(name.begin(), name.end(), name.begin(), [](char c) {
    return c >= 'A' && c <= 'Z' ? static_cast<char>(c - 'A' + 'a') : c;
  });
  const auto node = root / "runtime" / "node.exe";
#else
  const auto node = root / "runtime" / "node";
#endif
  std::vector<Arg> args{node.native()};
  if (name == "clanker") {
    args.push_back(fs::path("--experimental-ffi").native());
    args.push_back(fs::path("--no-warnings").native());
    args.push_back((root / "scripts" / "start.mjs").native());
#ifndef _WIN32
    const char* display = std::getenv("WAYLAND_DISPLAY");
    const char* saved_display = clanker::setting("WAYLAND_DISPLAY");
    if ((!display || !*display) && saved_display && *saved_display) {
      setenv("WAYLAND_DISPLAY", saved_display, 1);
    }
#endif
  } else if (name == "clanker-web") {
    args.push_back((root / "web" / "launch.mjs").native());
  } else if (name == "clanker-connect") {
    args.push_back((root / "src" / "remote" / "client.js").native());
  } else {
    throw std::runtime_error("unexpected launcher name: " + name);
  }
  if (name != "clanker-connect") {
#ifdef _WIN32
    SetEnvironmentVariableW(L"CLANKER_RECOVER_LAUNCH", nullptr);
    SetEnvironmentVariableW(L"CCODE_RECOVER_LAUNCH", nullptr);
    SetEnvironmentVariableW(L"ACODE_RECOVER_LAUNCH", nullptr);
#else
    unsetenv("CLANKER_RECOVER_LAUNCH");
    unsetenv("CCODE_RECOVER_LAUNCH");
    unsetenv("ACODE_RECOVER_LAUNCH");
#endif
  }
  return args;
}

#ifdef _WIN32
void append_argument(Arg& command, const Arg& value) {
  if (!command.empty()) command += L' ';
  command += L'"';
  // The Windows C runtime treats runs of backslashes before a quote specially.
  size_t slashes = 0;
  for (const wchar_t character : value) {
    if (character == L'\\') {
      ++slashes;
      continue;
    }
    command.append(character == L'"' ? 2 * slashes + 1 : slashes, L'\\');
    command += character;
    slashes = 0;
  }
  command.append(2 * slashes, L'\\');
  command += L'"';
}

BOOL WINAPI handle_console_signal(DWORD signal) {
  // Node also receives these events through the shared console.
  return signal == CTRL_C_EVENT || signal == CTRL_BREAK_EVENT;
}
#endif

}

#ifdef _WIN32
int wmain(int argc, wchar_t** argv) {
#else
int main(int argc, char** argv) {
#endif
  try {
    auto args = node_arguments();
#ifndef _WIN32
    const bool terminal_launch = args.size() == 4 && args[1] == "--experimental-ffi";
#endif
    args.insert(args.end(), argv + 1, argv + argc);
#ifdef _WIN32
    Arg command;
    for (const auto& arg : args) append_argument(command, arg);
    SetConsoleCtrlHandler(handle_console_signal, TRUE);
    STARTUPINFOW startup{};
    startup.cb = sizeof(startup);
    startup.dwFlags = STARTF_USESTDHANDLES;
    startup.hStdInput = GetStdHandle(STD_INPUT_HANDLE);
    startup.hStdOutput = GetStdHandle(STD_OUTPUT_HANDLE);
    startup.hStdError = GetStdHandle(STD_ERROR_HANDLE);
    PROCESS_INFORMATION process{};
    if (!CreateProcessW(args.front().c_str(), command.data(), nullptr, nullptr, TRUE, 0,
                        nullptr, nullptr, &startup, &process)) {
      throw std::system_error(GetLastError(), std::system_category(), "start bundled Node");
    }
    CloseHandle(process.hThread);
    DWORD status = 0;
    if (WaitForSingleObject(process.hProcess, INFINITE) != WAIT_OBJECT_0 ||
        !GetExitCodeProcess(process.hProcess, &status)) {
      const DWORD error = GetLastError();
      CloseHandle(process.hProcess);
      throw std::system_error(error, std::system_category(), "wait for bundled Node");
    }
    CloseHandle(process.hProcess);
    ExitProcess(status);
#else
    std::vector<char*> raw_args;
    raw_args.reserve(args.size() + 1);
    for (auto& arg : args) raw_args.push_back(arg.data());
    raw_args.push_back(nullptr);
    if (terminal_launch) {
      const int status = terminal::launch(raw_args.data());
      if (status >= 0) return status;
    } else {
      execv(raw_args.front(), raw_args.data());
    }
    throw std::system_error(errno, std::generic_category(), "start bundled Node");
#endif
  } catch (const std::exception& error) {
    std::cerr << "clanker: " << error.what() << '\n';
    return 1;
  }
}

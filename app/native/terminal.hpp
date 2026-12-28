#pragma once

#include <cerrno>
#include <cstdlib>
#include <filesystem>
#include <iterator>
#include <signal.h>
#include <string>
#include <string_view>
#include <sys/resource.h>
#include <sys/wait.h>
#include <termios.h>
#include <unistd.h>
#ifdef __linux__
#include <sys/prctl.h>
#endif

namespace terminal {
namespace fs = std::filesystem;

// Mirror only the directory changes in src/index.jsx. Never pass user input,
// model selections or session requests to the replacement process.
inline bool interactive(char **args, fs::path &directory) {
  // A live handoff authenticates its saved tabs against the current PID.
  if (const char *saved = getenv("ACODE_LIVE_TABS"); saved && *saved) return false;
  if (!isatty(STDIN_FILENO) || !isatty(STDOUT_FILENO) ||
      tcgetpgrp(STDIN_FILENO) != getpgrp()) return false;
  for (auto prefix : {"ACODE_", "CLANKER_", "CCODE_"}) {
    for (auto key : {"HEADLESS", "BACKGROUND", "CRASH_RECOVERY"}) {
      const auto value = getenv((std::string(prefix) + key).c_str());
      if (value && std::string_view(value) == "1") return false;
    }
  }

  std::error_code error;
  directory = fs::current_path(error);
  if (error) return false;
  const char *first = nullptr;
  for (; *args; ++args) {
    std::string_view arg(*args);
    if (arg == "--cwd" || arg == "--dir") {
      if (!*++args) return false;
      directory /= *args;
      if (!fs::is_directory(directory, error)) return false;
    } else if (arg == "-p" || arg == "--prompt" || arg == "-m" || arg == "--model") {
      if (!*++args) return false;
    } else if (arg == "-r" || arg == "--resume" || arg == "-s" || arg == "--session") {
      if (args[1] && *args[1] && *args[1] != '-') ++args;
    } else if (arg != "--continue" && arg != "-c") {
      if (arg.starts_with('-')) return false;
      if (!first) first = *args;
    }
  }
  if (first && fs::is_directory(directory / first, error)) directory /= first;
  return true;
}

inline volatile sig_atomic_t active = 0, stopping = 0;
inline void forward(int sig, siginfo_t *info, void *) {
  const int saved = errno;
  if (sig == SIGTERM || sig == SIGHUP) stopping = 1;
  // Terminal-generated keys already reach the entire foreground group.
  if (active > 0 && (info->si_pid || sig == SIGHUP || sig == SIGTERM))
    kill(active, sig);
  errno = saved;
}

// The first four arguments are the runtime, its two flags and start.mjs.
// Leave all other launch modes on the usual direct exec path.
inline int launch(char **argv) {
  fs::path directory;
  termios original{};
  if (!interactive(argv + 4, directory) || tcgetattr(STDIN_FILENO, &original))
    return execv(argv[0], argv);

  sigset_t signals, previous;
  sigemptyset(&signals);
  constexpr int relayed[] = {SIGHUP, SIGTERM, SIGINT, SIGQUIT, SIGTSTP, SIGUSR1, SIGUSR2};
  for (int sig : relayed) sigaddset(&signals, sig);
  struct sigaction action{};
  action.sa_sigaction = forward;
  action.sa_flags = SA_SIGINFO;
  sigemptyset(&action.sa_mask);
  struct sigaction inherited[std::size(relayed)]{};
#ifdef __linux__
  const auto parent = getpid();
#endif

  for (int attempt = 0; ; ++attempt) {
    sigprocmask(SIG_BLOCK, &signals, &previous);
    if (attempt) {
      for (unsigned i = 0; i < std::size(relayed); ++i)
        sigaction(relayed[i], &inherited[i], nullptr);
    }
    const auto pid = fork();
    if (pid <= 0) {
#ifdef __linux__
      if (!pid) {
        prctl(PR_SET_PDEATHSIG, SIGHUP);
        if (getppid() != parent) _exit(1);
      }
#endif
      // A failed fork can still proceed via direct exec.
      sigprocmask(SIG_SETMASK, &previous, nullptr);
      if (attempt) {
        if (chdir(directory.c_str()) || setenv("ACODE_CRASH_RECOVERY", "1", 1)) _exit(1);
        argv[4] = nullptr;
        execv(argv[0], argv);
        // Never fall through to the source shell with the old arguments.
        _exit(126);
      }
      return execv(argv[0], argv);
    }
    active = pid;
    for (unsigned i = 0; i < std::size(relayed); ++i)
      sigaction(relayed[i], &action, &inherited[i]);
    sigprocmask(SIG_SETMASK, &previous, nullptr);
    int status;
    for (;;) {
      if (waitpid(pid, &status, WUNTRACED) < 0) {
        if (errno == EINTR) continue;
        return 1;
      }
      if (!WIFSTOPPED(status)) break;
      // Suspend the job until the shell brings it back.
      raise(SIGSTOP);
      kill(pid, SIGCONT);
    }
    active = 0;
    if (WIFEXITED(status)) return WEXITSTATUS(status);
    const int sig = WTERMSIG(status);
    if (sig == SIGSEGV || sig == SIGBUS || sig == SIGABRT) {
      if (tcgetpgrp(STDIN_FILENO) == getpgrp() &&
          !tcsetattr(STDIN_FILENO, TCSAFLUSH, &original)) {
        constexpr char reset[] = "\033[?2026l\033[?1000l\033[?1002l\033[?1003l\033[?1006l"
                                 "\033[?1004l\033[?2004l\033[<u\033[?1049l\033[0m\033[?25h\033]111\007";
        if (write(STDOUT_FILENO, reset, sizeof(reset)-1) == sizeof(reset)-1 &&
            !attempt && !stopping) continue;
      }
    }
    // Preserve signal status without producing a second core dump.
    const rlimit none{};
    setrlimit(RLIMIT_CORE, &none);
    signal(sig, SIG_DFL);
    raise(sig);
    return 128 + sig;
  }
}
} // namespace terminal

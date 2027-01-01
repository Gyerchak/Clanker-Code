"""Run with python3 test/terminal-recovery.py. Uses a disposable PTY and fake Node."""
import json
import os
from pathlib import Path
import pty
import resource
import signal
import subprocess
import sys
import tempfile
import time

ROOT = Path(__file__).resolve().parents[1]
MOCK = r'''
import json, os, signal, sys, termios, tty
retry = os.environ.get("CLANKER_CRASH_RECOVERY")
with open(os.environ["EVENTS"], "a") as out:
    print(json.dumps([os.getpid(), retry, os.getcwd(), sys.argv[4:],
                      bool(os.isatty(0) and termios.tcgetattr(0)[3] & termios.ICANON),
                      os.environ.get("ACODE_CRASH_RECOVERY")]), file=out)
mode = os.environ["MODE"]
if mode == "normal" or retry and mode != "loop":
    sys.exit(75)
if mode == "stop":
    os.kill(os.getpid(), signal.SIGSTOP)
    sys.exit(0)
if mode == "ctrl":
    signal.signal(signal.SIGINT, lambda *_: sys.exit(42))
    while True: signal.pause()
if mode in ("term", "hup"):
    signal.signal(signal.SIGTERM if mode == "term" else signal.SIGHUP, lambda *_: os.kill(os.getpid(), signal.SIGSEGV))
    while True: signal.pause()
if os.isatty(0): tty.setraw(0)
os.kill(os.getpid(), getattr(signal, mode, signal.SIGSEGV))
'''


def exercise(directory, command, flags=(), mode="SIGSEGV", env=None, terminal=True):
    events = directory / "events"
    events.write_text("")
    environment = dict(HOME=str(directory), PATH=os.defpath, EVENTS=str(events), MODE=mode)
    for kind in ("CACHE", "CONFIG", "DATA", "RUNTIME", "STATE"):
        variable = f"XDG_{kind}_DIR" if kind == "RUNTIME" else f"XDG_{kind}_HOME"
        location = directory / "xdg" / kind.lower()
        location.mkdir(mode=0o700, parents=True, exist_ok=True)
        environment[variable] = str(location)
    environment.update(env or {})
    pid, fd = pty.fork()
    if not pid:
        resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
        os.chdir(directory)
        if not terminal:
            os.dup2(os.open(os.devnull, os.O_RDONLY), 0)
        os.execve(command[0], command + list(flags), environment)
    deadline = time.monotonic() + 5
    sent = False
    try:
        while time.monotonic() < deadline:
            done, status = os.waitpid(pid, os.WNOHANG | os.WUNTRACED)
            if done and os.WIFSTOPPED(status):
                os.killpg(pid, signal.SIGCONT)
                continue
            if done:
                rows = [json.loads(line) for line in events.read_text().splitlines()]
                return os.waitstatus_to_exitcode(status), rows, pid
            if not sent and mode in ("ctrl", "term", "hup") and events.stat().st_size:
                time.sleep(.025)
                if mode == "ctrl":
                    os.write(fd, b"\x03")
                else:
                    os.kill(pid, signal.SIGTERM if mode == "term" else signal.SIGHUP)
                sent = True
            time.sleep(.005)
        os.killpg(pid, signal.SIGKILL)
        os.waitpid(pid, 0)
        raise TimeoutError((command, mode, flags))
    finally:
        os.close(fd)


def check(directory, command):
    for mode, flags in [
        ("SIGSEGV", ["-m", "chosen", "-p", "never resend", "project"]),
        ("SIGBUS", ["--cwd", "project", "--resume", "id", "prompt"]),
        ("SIGABRT", ["--dir", "project", "-c"]),
    ]:
        code, rows, _ = exercise(directory, command, flags, mode)
        assert code == 75 and len(rows) == 2, (code, rows)
        assert rows[0][3] == flags and rows[1][1:] == ["1", str(directory / "project"), [], True, None], rows
    code, rows, _ = exercise(directory, command, mode="loop")
    assert code == -signal.SIGSEGV and len(rows) == 2
    for mode, expected in [("normal", 75), ("stop", 0), ("ctrl", 42), ("term", -signal.SIGSEGV), ("hup", -signal.SIGSEGV)]:
        code, rows, _ = exercise(directory, command, mode=mode)
        assert code == expected and len(rows) == 1, (mode, code, rows)
    for skip in [dict(flags=[flag]) for flag in ("--version", "--help", "--doctor", "--pair",
                                                "--background", "--game", "--factory")] + [
            dict(env={"CLANKER_HEADLESS": "1"}), dict(env={"ACODE_LIVE_TABS": "{}"}),
            dict(env={"ACODE_CRASH_RECOVERY": "1"}), dict(terminal=False)]:
        code, rows, pid = exercise(directory, command, **skip)
        assert code == -signal.SIGSEGV and len(rows) == 1 and rows[0][0] == pid, (skip, rows)


with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp).resolve()
    for name in ("project", "bin", "runtime", "src", "native", "phone", "scripts", "web", "dist/web"):
        (root / name).mkdir(parents=True)
    mock = root / "runtime/node"
    mock.write_text("#!" + sys.executable + "\n" + MOCK)
    mock.chmod(0o700)
    (root / "dist/runtime.path").write_text(str(mock) + "\n")
    for name in ("package.json", "dist/web/app.js", "dist/live.json", "dist/index.js"):
        (root / name).touch()
    for source, folder in [("portable", "bin"), ("launcher", "dist")]:
        if source == "launcher" and not sys.platform.startswith("linux"):
            continue
        program = root / folder / "clanker"
        subprocess.run([os.environ.get("CXX", "c++"), "-std=c++23", "-Wall", "-Wextra", "-Werror",
                        ROOT / f"native/{source}.cpp", "-o", program], check=True)
        check(root, [str(program)] + (["clanker", str(mock)] if source == "launcher" else []))
        print(source, "PTY checks passed")

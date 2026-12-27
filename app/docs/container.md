# Clanker-Code in a Linux container

Run the terminal client with bundled Node.js, Git, ripgrep and OpenCode. Use Docker Engine on Linux or Docker Desktop in Linux container mode on macOS and Windows. The host needs no Node.js installation.

The container includes the Linux game executable from the portable archive. It runs headless by default, so `/game` opens the compact terminal view. The optional native window needs a display, SDL2, a Vulkan loader and compatible driver, FreeType, Fontconfig and a DejaVu Sans font.

## Load a release

Download the container archive from [GitHub Releases](https://github.com/Gyerchak/Clanker-Code/releases/latest). Choose `x64` for Intel or AMD and `arm64` for Apple silicon or other ARM64 hosts. In the download folder, run these commands, substituting `arm64` if needed.

```sh
docker load -i clanker-code-container-x64.tar.gz
docker run --rm --pull=never clanker-code:latest --doctor
```

Loading another release updates the local `clanker-code:latest` tag. The saved settings remain separate.

## Open a project

Run the command for your platform **from the project directory**. Clanker-Code can edit everything mounted at `/workspace`. Mount only a trusted project. The separate `/home/agent` mount stores settings, sessions and sign-in credentials. Keep that storage private and reuse it across launches.

### Linux with Docker Engine

```sh
state="$HOME/.local/share/clanker-code-container"
mkdir -p -m 700 "$state"
docker run --rm -it --init --pull=never --user "$(id -u):$(id -g)" \
  -v "$state:/home/agent" -v "$PWD:/workspace" clanker-code:latest
```

For rootless Podman, use `podman` for loading and running. Replace `--user "$(id -u):$(id -g)"` with `--userns=keep-id` in the project command. On SELinux systems where the container cannot access the directories, append `:Z` to each volume mapping only for dedicated folders you can relabel.

### macOS with Docker Desktop

```sh
docker run --rm -it --init --pull=never -v clanker-code-home:/home/agent \
  -v "$PWD:/workspace" clanker-code:latest
```

### Windows PowerShell with Docker Desktop

```powershell
docker run --rm -it --init --pull=never -v clanker-code-home:/home/agent -v "${PWD}:/workspace" clanker-code:latest
```

In Clanker-Code, open `/models`, choose OpenCode and use `/login` or `/connect` as needed. Cloud models require network access. Host agents, credentials and desktop apps are separate. To keep sessions for different projects isolated, use a different settings folder or volume name for each.

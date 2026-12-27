# Build only from a staged portable Linux distribution of the target architecture.
FROM debian:trixie-slim
LABEL org.opencontainers.image.source="https://github.com/Gyerchak/Clanker-Code"

RUN apt-get update && apt-get install -y --no-install-recommends \
        ca-certificates curl git libatomic1 libstdc++6 ripgrep \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --uid 1000 --create-home --shell /bin/bash agent \
    && install -d -o agent -g agent /workspace

# Official opencode-ai platform packages. The x64 baseline supports older CPUs.
# The portable archive includes the matching MIT notice in OPENCODE-LICENSE.
ENV OPENCODE_DISABLE_AUTOUPDATE=1
RUN set -eu; \
    version=1.19.6; \
    case "$(dpkg --print-architecture)" in \
        amd64) arch=x64-baseline; digest='514i1cj8ZGcgQKXg3EqAe2YVV5ID7EK3u6LuIqsSPhpVnWDwWjiJejYzhOWHbRMYpfbVbt6DHabs9BUbwHn7zg==' ;; \
        arm64) arch=arm64; digest='WnlZe6BgxKMeauniWrfiKNSq2tkz4FGwAdsBMeN5WPwsxURVu6Qm2eQuv1SvmJYGEmNKxyVfX3m1worvcP+c9Q==' ;; \
        *) exit 1 ;; \
    esac; \
    package=opencode-linux-$arch; \
    curl -fsSL --retry 3 "https://registry.npmjs.org/$package/-/$package-$version.tgz" -o /tmp/opencode.tgz; \
    test "$(openssl dgst -sha512 -binary /tmp/opencode.tgz | base64 -w0)" = "$digest"; \
    tar -xzf /tmp/opencode.tgz --strip-components=2 -C /usr/local/bin package/bin/opencode; \
    chmod 755 /usr/local/bin/opencode; \
    rm /tmp/opencode.tgz

COPY clanker-code/ /opt/clanker-code/
ENV HOME=/home/agent LANG=C.UTF-8 TERM=xterm-256color \
    PATH="/opt/clanker-code/bin:/opt/clanker-code/runtime:${PATH}"
WORKDIR /workspace
USER agent
ENTRYPOINT ["clanker"]

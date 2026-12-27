# Run from the repository root with make -f native/Makefile
OPTIMIZE ?= -O3
FLAGS = $(CXXFLAGS) $(OPTIMIZE) -std=c++23 -fvisibility=hidden -pthread
NODE_INCLUDE ?= $(shell node -p "require('path').resolve(process.execPath, '../../include/node')")
.PHONY: all desktop core
all: core desktop
core: dist/clanker dist/transcripts.node
desktop: dist/clanker-app

dist:
	mkdir -p $@

dist/transcripts.node: native/transcripts.cpp native/spend.hpp native/Makefile | dist
	$(CXX) $(FLAGS) -I"$(NODE_INCLUDE)" -fPIC -shared $< -o $@.tmp $$(pkg-config --cflags --libs yyjson)
	mv $@.tmp $@

dist/clanker-app: native/desktop.cpp native/Makefile | dist
	$(CXX) $(FLAGS) $< -o $@.tmp $$(pkg-config --cflags --libs gtk+-3.0 vte-2.91)
	mv $@.tmp $@

dist/clanker: native/launcher.cpp native/Makefile | dist
	$(CXX) $(FLAGS) $< -o $@.tmp
	node -e 'const [major,minor]=process.versions.node.split(".").map(Number); if (major<26 || major===26 && minor<4) throw Error("Node 26.4 or newer required"); console.log(process.execPath)' > dist/runtime.path.tmp
	mv dist/runtime.path.tmp dist/runtime.path
	mv $@.tmp $@

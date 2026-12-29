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

dist/clanker-app: native/desktop.cpp native/environment.hpp native/Makefile | dist
	$(CXX) $(FLAGS) $< -o $@.tmp $$(pkg-config --cflags --libs gtk+-3.0 vte-2.91)
	mv $@.tmp $@

dist/clanker: native/launcher.cpp native/terminal.hpp native/environment.hpp native/Makefile | dist
	$(CXX) $(FLAGS) $< -o $@.tmp
	node -e 'const [major,minor]=process.versions.node.split(".").map(Number); if (major<26 || major===26 && minor<4) throw Error("Node 26.4 or newer required"); console.log(process.execPath)' > dist/runtime.path.tmp
	mv dist/runtime.path.tmp dist/runtime.path
	mv $@.tmp $@

# Keep headless and terminal-only installations buildable without the graphics SDK.
PKG_CONFIG ?= pkg-config
GLSLANG_VALIDATOR ?= glslangValidator
GAME_MODULES = sdl2 vulkan freetype2 fontconfig
GAME_CFLAGS ?= $(shell $(PKG_CONFIG) --cflags $(GAME_MODULES))
GAME_LIBS ?= $(shell $(PKG_CONFIG) --libs $(GAME_MODULES))
GAME_DIR = dist/.studio
GAME_DEPS = $(wildcard native/studio/*.hpp) $(GAME_DIR)/studio.vert.inc $(GAME_DIR)/studio.frag.inc
GAME_OBJECTS = $(GAME_DIR)/avatar.o $(GAME_DIR)/main.o $(GAME_DIR)/world.o $(GAME_DIR)/renderer.o

.PHONY: game
game: dist/clanker-game
ifneq ($(filter all,$(MAKECMDGOALS) $(if $(MAKECMDGOALS),,all)),)
ifeq ($(shell command -v $(GLSLANG_VALIDATOR) >/dev/null 2>&1 && $(PKG_CONFIG) --exists $(GAME_MODULES) && echo enabled),enabled)
all: game
endif
endif

$(GAME_DIR): | dist
	mkdir -p "$@"

$(GAME_DIR)/studio.%.inc: native/studio/studio.% native/Makefile | $(GAME_DIR)
	$(GLSLANG_VALIDATOR) -V --target-env vulkan1.1 --vn studio_$* -o "$@.tmp" "$<"
	mv "$@.tmp" "$@"

$(GAME_DIR)/%.o: native/studio/%.cpp $(GAME_DEPS) native/Makefile | $(GAME_DIR)
	$(CXX) $(FLAGS) $(GAME_CFLAGS) -I$(GAME_DIR) -c "$<" -o "$@.tmp"
	mv "$@.tmp" "$@"

dist/clanker-game: $(GAME_OBJECTS) | dist
	$(CXX) $(FLAGS) $(GAME_OBJECTS) $(GAME_LIBS) -o "$@.tmp"
	mv "$@.tmp" "$@"

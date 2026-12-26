// Lookup candidates, not an instruction to install an unverified package.
// The generated prompt includes only the detected manager and selected rows.
const common={git:"git", rg:"ripgrep", uv:"uv", jq:"jq", diff:"diffutils", cmake:"cmake", binutils:"binutils",
  terminal:"tmux", qrencode:"qrencode", openssl:"openssl", espeak:"espeak-ng", ffmpeg:"ffmpeg", imagemagick:"imagemagick",
  blender:"blender", qgis:"qgis", poppler:"poppler", tesseract:"tesseract", xdg:"xdg-utils", npm:"npm"}
const candidates={
  pacman:{...common,python:"python python-pip",cpp:"gcc",libreoffice:"libreoffice-fresh",rubberband:"rubberband",vulkan:"shaderc spirv-tools vulkan-headers vulkan-icd-loader",cairo:"cairo pkgconf"},
  apt:{...common,python:"python3 python3-pip python3-venv",cpp:"g++",poppler:"poppler-utils",tesseract:"tesseract-ocr",libreoffice:"libreoffice",rubberband:"rubberband-cli",vulkan:"glslc spirv-tools libvulkan-dev libvulkan1",cairo:"libcairo2-dev pkg-config"},
  dnf:{...common,python:"python3 python3-pip",cpp:"gcc-c++",ffmpeg:"ffmpeg-free",imagemagick:"ImageMagick",poppler:"poppler-utils",libreoffice:"libreoffice",vulkan:"glslc spirv-tools vulkan-loader-devel vulkan-headers",cairo:"cairo-devel pkgconf-pkg-config"},
  brew:{...common,python:"python",rubberband:"rubberband",cairo:"cairo pkgconf",openssl:"openssl@3",blender:undefined,qgis:undefined,npm:undefined},
  winget:{git:"Git.Git",rg:"BurntSushi.ripgrep.MSVC",cmake:"Kitware.CMake",blender:"BlenderFoundation.Blender",imagemagick:"ImageMagick.ImageMagick",libreoffice:"TheDocumentFoundation.LibreOffice",uv:"astral-sh.uv"},
}
const lookup={pacman:"pacman -Si",apt:"apt-cache policy",dnf:"dnf info",brew:"brew info",winget:"winget show --exact --id"}
const install={pacman:"pacman -S --needed",apt:"apt-get install",dnf:"dnf install",brew:"brew install",winget:"winget install --exact --id"}
export function packageStep(manager,id,platform,env) {
  const key=platform==="win32"?"winget":platform==="darwin"?"brew":manager
  const packages=id==="clipboard"?(env.WAYLAND_DISPLAY?"wl-clipboard":"xclip"):candidates[key]?.[id]
  if(!packages||!lookup[key])return
  return "Check candidates with `"+lookup[key]+" "+packages+"`. Verify the publisher, architecture, version and package size. If needed and approved, use `"+install[key]+" "+packages+"` for only the absent packages. Stop on conflicts or removals."
}

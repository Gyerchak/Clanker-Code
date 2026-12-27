#include "renderer.hpp"

#include <SDL.h>
#include <SDL_vulkan.h>
#include <vulkan/vulkan.h>

#include <fontconfig/fontconfig.h>
#include <ft2build.h>
#include FT_FREETYPE_H

#include <algorithm>
#include <array>
#include <bit>
#include <cmath>
#include <cstddef>
#include <cstdio>
#include <cstring>
#include <limits>
#include <optional>
#include <stdexcept>
#include <unordered_map>
#include <vector>

#include "studio.vert.inc"
#include "studio.frag.inc"

namespace studio {
namespace {
constexpr unsigned atlasSize = 2048;
constexpr int pictureWidth = 544, pictureHeight = 306;
constexpr float whiteUV = 0.5f / atlasSize;
constexpr unsigned frameCount = 2;

template<class T>
T info(VkStructureType type) {
    T value{};
    value.sType = type;
    return value;
}

void checked(VkResult result, const char* action) {
    if (result != VK_SUCCESS)
        throw std::runtime_error(std::string(action) + " (Vulkan error " + std::to_string(result) + ")");
}

View intersection(View a, View b) {
    const float left = std::max(a.x, b.x);
    const float top = std::max(a.y, b.y);
    return {left, top, std::max(0.0f, std::min(a.x + a.w, b.x + b.w) - left),
            std::max(0.0f, std::min(a.y + a.h, b.y + b.h) - top)};
}

bool sameView(View a, View b) {
    return a.x == b.x && a.y == b.y && a.w == b.w && a.h == b.h;
}

using Tint = std::array<std::uint8_t, 4>;
Tint tint(Color color, float opacity = 1) {
    return {std::uint8_t(color >> 16), std::uint8_t(color >> 8), std::uint8_t(color),
            std::uint8_t(std::lround(255 * std::clamp(opacity, 0.0f, 1.0f)))};
}

struct Vertex {
    float x, y, u, v;
    Tint tint;
    std::uint32_t source{};
    float depth{};
};

struct Batch {
    View clip;
    std::uint32_t first, count;
    std::uint64_t pictureRevision{};
    std::uint32_t depthSection{};
};

struct Buffer {
    VkBuffer buffer{};
    VkDeviceMemory memory{};
    void* mapped{};
    VkDeviceSize capacity{};
    bool coherent{};
};

struct Frame {
    VkCommandBuffer command{};
    VkSemaphore acquired{};
    VkFence fence{};
    Buffer vertices, upload, pictureUpload, readback;
};

struct PresentImage {
    VkImage image{};
    VkImageView view{};
    VkImage depth{};
    VkDeviceMemory depthMemory{};
    VkImageView depthView{};
    VkFramebuffer framebuffer{};
    VkSemaphore rendered{};
};

struct Queues {
    std::uint32_t graphics, present;
};

std::optional<Queues> findQueues(VkPhysicalDevice device, VkSurfaceKHR surface) {
    std::uint32_t count = 0;
    vkGetPhysicalDeviceQueueFamilyProperties(device, &count, nullptr);
    std::vector<VkQueueFamilyProperties> families(count);
    vkGetPhysicalDeviceQueueFamilyProperties(device, &count, families.data());
    std::optional<std::uint32_t> graphics, present;
    for (std::uint32_t i = 0; i < count; ++i) {
        if (!families[i].queueCount) continue;
        const bool draws = families[i].queueFlags & VK_QUEUE_GRAPHICS_BIT;
        VkBool32 displays = VK_FALSE;
        if (vkGetPhysicalDeviceSurfaceSupportKHR(device, i, surface, &displays) != VK_SUCCESS)
            continue;
        if (draws && displays) return Queues{i, i};
        if (draws && !graphics) graphics = i;
        if (displays && !present) present = i;
    }
    if (!graphics || !present) return {};
    return Queues{*graphics, *present};
}

bool supportsSwapchain(VkPhysicalDevice device, VkSurfaceKHR surface) {
    std::uint32_t count = 0;
    if (vkEnumerateDeviceExtensionProperties(device, nullptr, &count, nullptr) != VK_SUCCESS)
        return false;
    std::vector<VkExtensionProperties> extensions(count);
    if (vkEnumerateDeviceExtensionProperties(device, nullptr, &count, extensions.data()) != VK_SUCCESS)
        return false;
    const bool presentExtension = std::any_of(extensions.begin(), extensions.end(), [](const auto& extension) {
        return std::strcmp(extension.extensionName, VK_KHR_SWAPCHAIN_EXTENSION_NAME) == 0;
    });
    if (!presentExtension) return false;
    std::uint32_t formats = 0, modes = 0;
    return vkGetPhysicalDeviceSurfaceFormatsKHR(device, surface, &formats, nullptr) == VK_SUCCESS && formats &&
           vkGetPhysicalDeviceSurfacePresentModesKHR(device, surface, &modes, nullptr) == VK_SUCCESS && modes;
}

std::uint32_t nextCodepoint(std::string_view value, std::size_t& offset) {
    constexpr std::uint32_t replacement = 0xfffd;
    const unsigned lead = static_cast<unsigned char>(value[offset++]);
    if (lead < 0x80) return lead;
    int count = 0;
    std::uint32_t code = 0, minimum = 0;
    if (lead >= 0xc2 && lead <= 0xdf) {
        count = 1; code = lead & 0x1f; minimum = 0x80;
    } else if (lead >= 0xe0 && lead <= 0xef) {
        count = 2; code = lead & 0x0f; minimum = 0x800;
    } else if (lead >= 0xf0 && lead <= 0xf4) {
        count = 3; code = lead & 0x07; minimum = 0x10000;
    } else return replacement;
    if (std::size_t(count) > value.size() - offset) return replacement;
    for (int i = 0; i < count; ++i) {
        const unsigned byte = static_cast<unsigned char>(value[offset + i]);
        if ((byte & 0xc0) != 0x80) return replacement;
        code = (code << 6) | (byte & 0x3f);
    }
    offset += count;
    if (code < minimum || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff))
        return replacement;
    return code;
}

struct FontFace {
    FT_Face face{};
    unsigned size{};
    std::string file;
    int index{};
};

struct GlyphRef {
    std::size_t face{};
    FT_UInt index{};
};

struct Glyph {
    float advance{};
    int left{}, top{}, x{}, y{}, width{}, height{};
};

std::uint8_t coverage(const unsigned char* row, unsigned x, const FT_Bitmap& bitmap) {
    switch (bitmap.pixel_mode) {
    case FT_PIXEL_MODE_GRAY:
        return bitmap.num_grays > 1 ? std::uint8_t(row[x] * 255 / (bitmap.num_grays - 1)) : 0;
    case FT_PIXEL_MODE_MONO:
        return row[x / 8] & (0x80 >> (x % 8)) ? 255 : 0;
    case FT_PIXEL_MODE_GRAY2:
        return (row[x / 4] >> (6 - 2 * (x % 4)) & 3) * 85;
    case FT_PIXEL_MODE_GRAY4:
        return (row[x / 2] >> (4 - 4 * (x % 2)) & 15) * 17;
    case FT_PIXEL_MODE_BGRA:
        return row[x * 4 + 3];
    default:
        return 0;
    }
}

bool rgba8(VkFormat format) {
    return format == VK_FORMAT_B8G8R8A8_UNORM || format == VK_FORMAT_B8G8R8A8_SRGB ||
           format == VK_FORMAT_R8G8B8A8_UNORM || format == VK_FORMAT_R8G8B8A8_SRGB;
}

void writePPM(const std::string& path, VkExtent2D extent, VkFormat format, const void* data) {
    auto closeFile = [](std::FILE* file) { std::fclose(file); };
    std::unique_ptr<std::FILE, decltype(closeFile)> file(std::fopen(path.c_str(), "wbx"), closeFile);
    if (!file) throw std::runtime_error("Cannot create PPM capture at " + path);
    if (std::fprintf(file.get(), "P6\n%u %u\n255\n", extent.width, extent.height) < 0)
        throw std::runtime_error("Cannot write the PPM capture header");
    const bool bgra = format == VK_FORMAT_B8G8R8A8_UNORM || format == VK_FORMAT_B8G8R8A8_SRGB;
    const auto* pixels = static_cast<const std::uint8_t*>(data);
    std::vector<std::uint8_t> rgb(std::size_t(extent.width) * 3);
    for (unsigned y = 0; y < extent.height; ++y) {
        for (unsigned x = 0; x < extent.width; ++x) {
            rgb[x * 3] = pixels[bgra ? 2 : 0];
            rgb[x * 3 + 1] = pixels[1];
            rgb[x * 3 + 2] = pixels[bgra ? 0 : 2];
            pixels += 4;
        }
        if (std::fwrite(rgb.data(), 1, rgb.size(), file.get()) != rgb.size())
            throw std::runtime_error("Cannot write PPM capture pixels");
    }
    if (std::fclose(file.release()) != 0)
        throw std::runtime_error("Cannot complete PPM capture");
}

} // namespace

struct Canvas::Impl {
    explicit Impl(SDL_Window* window) : window(window) {}
    ~Impl();

    SDL_Window* window;
    VkInstance instance{};
    VkSurfaceKHR surface{};
    VkPhysicalDevice physical{};
    VkPhysicalDeviceProperties properties{};
    VkPhysicalDeviceMemoryProperties memories{};
    Queues families{};
    VkDevice gpu{};
    VkQueue graphics{}, present{};
    VkCommandPool pool{};
    std::array<Frame, frameCount> frames{};
    std::size_t nextFrame{};

    VkSwapchainKHR swapchain{};
    VkFormat format{VK_FORMAT_UNDEFINED};
    VkFormat depthFormat{VK_FORMAT_UNDEFINED};
    VkExtent2D extent{};
    int drawableWidth{}, drawableHeight{};
    bool recreate{true}, canReadback{};
    std::vector<PresentImage> swapImages;
    VkRenderPass renderPass{};
    VkDescriptorSetLayout descriptorLayout{};
    VkDescriptorPool descriptorPool{};
    VkDescriptorSet descriptor{};
    VkPipelineLayout pipelineLayout{};
    VkPipeline pipeline{};
    VkPipeline depthPipeline{};

    VkImage atlas{};
    VkDeviceMemory atlasMemory{};
    VkImageView atlasView{};
    VkSampler sampler{};
    std::vector<std::uint8_t> pixels = std::vector<std::uint8_t>(atlasSize * atlasSize);
    int penX{1}, penY{3}, rowHeight{};
    bool atlasDirty{true}, atlasReady{}, atlasFull{};
    VkImage picture{};
    VkDeviceMemory pictureMemory{};
    VkImageView pictureView{};
    std::vector<std::uint8_t> picturePixels = std::vector<std::uint8_t>(pictureWidth * pictureHeight * 4);
    std::uint64_t pictureRevision{}, pictureGeneration{};
    int pictureColumns{}, pictureRows{};
    bool pictureDirty{true}, pictureReady{};

    FT_Library freetype{};
    FcConfig* fonts{};
    std::vector<FontFace> faces;
    std::unordered_map<std::uint32_t, GlyphRef> faceByCodepoint;
    std::unordered_map<std::uint64_t, float> advances;
    std::unordered_map<std::uint64_t, Glyph> glyphs;
    float scale{1}, logicalWidth{1}, logicalHeight{1};
    std::vector<Vertex> vertices;
    std::vector<Batch> batches;
    std::vector<View> clips;
    std::string pendingCapture;
    std::uint32_t depthSection{}, depthSerial{};

    void init();
    void initAtlas();
    void makeTexture(VkFormat format, unsigned width, unsigned height,
                     VkImage& image, VkDeviceMemory& memory, VkImageView& view);
    void initFrames();
    void initFonts();
    void destroySwapImage(PresentImage& image);
    void destroyTargets();
    void makeDepth(PresentImage& image);
    bool syncTargets();
    void makePipeline();
    void makeRenderPass();
    VkImageView makeView(VkImage image, VkFormat format, VkImageAspectFlags aspect = VK_IMAGE_ASPECT_COLOR_BIT);
    std::uint32_t memoryType(std::uint32_t mask, VkMemoryPropertyFlags required, VkMemoryPropertyFlags preferred);
    void release(Buffer& buffer);
    void ensure(Buffer& buffer, VkDeviceSize bytes, VkBufferUsageFlags usage);
    void flush(const Buffer& buffer);
    void uploadTexture(VkCommandBuffer command, Buffer& buffer, VkImage image,
                       std::span<const std::uint8_t> data, VkExtent3D extent, bool ready);
    bool presentFrame(const std::string& capture);
    VkRect2D scissor(View view) const;

    std::optional<std::size_t> findFace(std::optional<std::uint32_t> codepoint);
    GlyphRef resolve(std::uint32_t codepoint);
    unsigned fontSize(float px) const;
    FT_Face sized(std::size_t index, unsigned size);
    float advance(std::uint32_t codepoint, unsigned size);
    Glyph glyph(std::uint32_t codepoint, unsigned size);
    void resetAtlas();
    void add(View clip, const Vertex* points, std::size_t count, std::uint64_t pictureRevision = 0);
    void quad(View clip, float x, float y, float w, float h,
              float u0, float v0, float u1, float v1, Tint color, std::uint64_t pictureRevision = 0);
};

void Canvas::Impl::init() {
    unsigned extensionCount = 0;
    if (!window || !SDL_Vulkan_GetInstanceExtensions(window, &extensionCount, nullptr))
        throw std::runtime_error(std::string("SDL Vulkan window unavailable: ") + SDL_GetError());
    std::vector<const char*> extensions(extensionCount);
    if (!SDL_Vulkan_GetInstanceExtensions(window, &extensionCount, extensions.data()))
        throw std::runtime_error(std::string("Cannot get Vulkan surface extensions: ") + SDL_GetError());

    auto application = info<VkApplicationInfo>(VK_STRUCTURE_TYPE_APPLICATION_INFO);
    application.pApplicationName = "Clanker-Code Studio";
    application.apiVersion = VK_API_VERSION_1_1;
    auto create = info<VkInstanceCreateInfo>(VK_STRUCTURE_TYPE_INSTANCE_CREATE_INFO);
    create.pApplicationInfo = &application;
    create.enabledExtensionCount = extensionCount;
    create.ppEnabledExtensionNames = extensions.data();
    checked(vkCreateInstance(&create, nullptr, &instance), "Cannot start Vulkan 1.1");

    if (!SDL_Vulkan_CreateSurface(window, instance, &surface))
        throw std::runtime_error(std::string("Cannot create the Vulkan window surface: ") + SDL_GetError());

    std::uint32_t count = 0;
    checked(vkEnumeratePhysicalDevices(instance, &count, nullptr), "Cannot enumerate Vulkan devices");
    std::vector<VkPhysicalDevice> devices(count);
    if (count) checked(vkEnumeratePhysicalDevices(instance, &count, devices.data()), "Cannot enumerate Vulkan devices");
    int best = -1;
    for (auto device : devices) {
        VkPhysicalDeviceProperties found{};
        vkGetPhysicalDeviceProperties(device, &found);
        if (found.apiVersion < VK_API_VERSION_1_1) continue;
        const auto candidate = findQueues(device, surface);
        if (!candidate || !supportsSwapchain(device, surface)) continue;
        const int score = found.deviceType == VK_PHYSICAL_DEVICE_TYPE_DISCRETE_GPU ? 3 :
                          found.deviceType == VK_PHYSICAL_DEVICE_TYPE_INTEGRATED_GPU ? 2 : 1;
        if (score <= best) continue;
        best = score;
        physical = device;
        properties = found;
        families = *candidate;
    }
    if (!physical) throw std::runtime_error("No Vulkan 1.1 device can draw to this window");
    vkGetPhysicalDeviceMemoryProperties(physical, &memories);
    for (const auto candidate : {VK_FORMAT_D32_SFLOAT,VK_FORMAT_D16_UNORM}) {
        VkFormatProperties supported{};
        vkGetPhysicalDeviceFormatProperties(physical,candidate,&supported);
        if (supported.optimalTilingFeatures&VK_FORMAT_FEATURE_DEPTH_STENCIL_ATTACHMENT_BIT) {
            depthFormat=candidate;
            break;
        }
    }
    if (depthFormat==VK_FORMAT_UNDEFINED) throw std::runtime_error("No Vulkan depth attachment format is supported");

    constexpr float priority = 1.0f;
    const std::array familyIndices{families.graphics, families.present};
    std::array<VkDeviceQueueCreateInfo, 2> queueInfos{};
    const unsigned queueCount = families.graphics == families.present ? 1 : 2;
    for (unsigned i = 0; i < queueCount; ++i) {
        queueInfos[i] = info<VkDeviceQueueCreateInfo>(VK_STRUCTURE_TYPE_DEVICE_QUEUE_CREATE_INFO);
        queueInfos[i].queueFamilyIndex = familyIndices[i];
        queueInfos[i].queueCount = 1;
        queueInfos[i].pQueuePriorities = &priority;
    }
    const char* swapExtension = VK_KHR_SWAPCHAIN_EXTENSION_NAME;
    auto deviceCreate = info<VkDeviceCreateInfo>(VK_STRUCTURE_TYPE_DEVICE_CREATE_INFO);
    deviceCreate.queueCreateInfoCount = queueCount;
    deviceCreate.pQueueCreateInfos = queueInfos.data();
    deviceCreate.enabledExtensionCount = 1;
    deviceCreate.ppEnabledExtensionNames = &swapExtension;
    checked(vkCreateDevice(physical, &deviceCreate, nullptr, &gpu), "Cannot open the Vulkan device");
    vkGetDeviceQueue(gpu, families.graphics, 0, &graphics);
    vkGetDeviceQueue(gpu, families.present, 0, &present);

    initFrames();
    initAtlas();
    initFonts();
}

Canvas::Impl::~Impl() {
    if (gpu) {
        vkDeviceWaitIdle(gpu);
        destroyTargets();
        if (pipeline) vkDestroyPipeline(gpu, pipeline, nullptr);
        if (depthPipeline) vkDestroyPipeline(gpu, depthPipeline, nullptr);
        if (renderPass) vkDestroyRenderPass(gpu, renderPass, nullptr);
        if (pipelineLayout) vkDestroyPipelineLayout(gpu, pipelineLayout, nullptr);
        if (descriptorPool) vkDestroyDescriptorPool(gpu, descriptorPool, nullptr);
        if (descriptorLayout) vkDestroyDescriptorSetLayout(gpu, descriptorLayout, nullptr);
        if (sampler) vkDestroySampler(gpu, sampler, nullptr);
        if (atlasView) vkDestroyImageView(gpu, atlasView, nullptr);
        if (atlas) vkDestroyImage(gpu, atlas, nullptr);
        if (atlasMemory) vkFreeMemory(gpu, atlasMemory, nullptr);
        if (pictureView) vkDestroyImageView(gpu, pictureView, nullptr);
        if (picture) vkDestroyImage(gpu, picture, nullptr);
        if (pictureMemory) vkFreeMemory(gpu, pictureMemory, nullptr);
        for (auto& frame : frames) {
            release(frame.vertices);
            release(frame.upload);
            release(frame.pictureUpload);
            release(frame.readback);
            if (frame.acquired) vkDestroySemaphore(gpu, frame.acquired, nullptr);
            if (frame.fence) vkDestroyFence(gpu, frame.fence, nullptr);
        }
        if (pool) vkDestroyCommandPool(gpu, pool, nullptr);
        vkDestroyDevice(gpu, nullptr);
    }
    if (surface) vkDestroySurfaceKHR(instance, surface, nullptr);
    if (instance) vkDestroyInstance(instance, nullptr);
    for (auto& entry : faces) FT_Done_Face(entry.face);
    if (fonts) FcConfigDestroy(fonts);
    if (freetype) FT_Done_FreeType(freetype);
}

std::uint32_t Canvas::Impl::memoryType(std::uint32_t mask, VkMemoryPropertyFlags required,
                                       VkMemoryPropertyFlags preferred) {
    std::optional<std::uint32_t> fallback;
    for (std::uint32_t i = 0; i < memories.memoryTypeCount; ++i) {
        const auto flags = memories.memoryTypes[i].propertyFlags;
        if (!(mask & (std::uint32_t(1) << i)) || (flags & required) != required) continue;
        if ((flags & preferred) == preferred) return i;
        if (!fallback) fallback = i;
    }
    if (fallback) return *fallback;
    throw std::runtime_error("No compatible Vulkan memory type");
}

void Canvas::Impl::release(Buffer& buffer) {
    if (buffer.mapped) vkUnmapMemory(gpu, buffer.memory);
    if (buffer.buffer) vkDestroyBuffer(gpu, buffer.buffer, nullptr);
    if (buffer.memory) vkFreeMemory(gpu, buffer.memory, nullptr);
    buffer = {};
}

void Canvas::Impl::ensure(Buffer& buffer, VkDeviceSize bytes, VkBufferUsageFlags usage) {
    if (buffer.capacity >= bytes) return;
    release(buffer);
    const auto size = std::bit_ceil(std::max<VkDeviceSize>(bytes, 4096));
    auto create = info<VkBufferCreateInfo>(VK_STRUCTURE_TYPE_BUFFER_CREATE_INFO);
    create.size = size;
    create.usage = usage;
    create.sharingMode = VK_SHARING_MODE_EXCLUSIVE;
    checked(vkCreateBuffer(gpu, &create, nullptr, &buffer.buffer), "Cannot create a Vulkan buffer");

    VkMemoryRequirements requirements{};
    vkGetBufferMemoryRequirements(gpu, buffer.buffer, &requirements);
    auto allocation = info<VkMemoryAllocateInfo>(VK_STRUCTURE_TYPE_MEMORY_ALLOCATE_INFO);
    allocation.allocationSize = requirements.size;
    allocation.memoryTypeIndex = memoryType(requirements.memoryTypeBits, VK_MEMORY_PROPERTY_HOST_VISIBLE_BIT,
                                            VK_MEMORY_PROPERTY_HOST_COHERENT_BIT);
    buffer.coherent = memories.memoryTypes[allocation.memoryTypeIndex].propertyFlags & VK_MEMORY_PROPERTY_HOST_COHERENT_BIT;
    checked(vkAllocateMemory(gpu, &allocation, nullptr, &buffer.memory), "Cannot allocate a Vulkan buffer");
    checked(vkBindBufferMemory(gpu, buffer.buffer, buffer.memory, 0), "Cannot bind a Vulkan buffer");
    checked(vkMapMemory(gpu, buffer.memory, 0, VK_WHOLE_SIZE, 0, &buffer.mapped), "Cannot map a Vulkan buffer");
    buffer.capacity = size;
}

void Canvas::Impl::flush(const Buffer& buffer) {
    if (buffer.coherent) return;
    auto range = info<VkMappedMemoryRange>(VK_STRUCTURE_TYPE_MAPPED_MEMORY_RANGE);
    range.memory = buffer.memory;
    range.size = VK_WHOLE_SIZE;
    checked(vkFlushMappedMemoryRanges(gpu, 1, &range), "Cannot flush Vulkan buffer writes");
}

void Canvas::Impl::initFrames() {
    auto create = info<VkCommandPoolCreateInfo>(VK_STRUCTURE_TYPE_COMMAND_POOL_CREATE_INFO);
    create.queueFamilyIndex = families.graphics;
    create.flags = VK_COMMAND_POOL_CREATE_RESET_COMMAND_BUFFER_BIT;
    checked(vkCreateCommandPool(gpu, &create, nullptr, &pool), "Cannot create the Vulkan command pool");
    auto allocation = info<VkCommandBufferAllocateInfo>(VK_STRUCTURE_TYPE_COMMAND_BUFFER_ALLOCATE_INFO);
    allocation.commandPool = pool;
    allocation.level = VK_COMMAND_BUFFER_LEVEL_PRIMARY;
    allocation.commandBufferCount = frameCount;
    std::array<VkCommandBuffer, frameCount> commands{};
    checked(vkAllocateCommandBuffers(gpu, &allocation, commands.data()), "Cannot allocate Vulkan drawing commands");
    auto semaphore = info<VkSemaphoreCreateInfo>(VK_STRUCTURE_TYPE_SEMAPHORE_CREATE_INFO);
    auto fence = info<VkFenceCreateInfo>(VK_STRUCTURE_TYPE_FENCE_CREATE_INFO);
    fence.flags = VK_FENCE_CREATE_SIGNALED_BIT;
    for (unsigned i = 0; i < frameCount; ++i) {
        frames[i].command = commands[i];
        checked(vkCreateSemaphore(gpu, &semaphore, nullptr, &frames[i].acquired), "Cannot create a Vulkan semaphore");
        checked(vkCreateFence(gpu, &fence, nullptr, &frames[i].fence), "Cannot create a Vulkan frame fence");
    }
}

VkImageView Canvas::Impl::makeView(VkImage image, VkFormat imageFormat, VkImageAspectFlags aspect) {
    auto create = info<VkImageViewCreateInfo>(VK_STRUCTURE_TYPE_IMAGE_VIEW_CREATE_INFO);
    create.image = image;
    create.viewType = VK_IMAGE_VIEW_TYPE_2D;
    create.format = imageFormat;
    create.subresourceRange = {aspect, 0, 1, 0, 1};
    VkImageView view{};
    checked(vkCreateImageView(gpu, &create, nullptr, &view), "Cannot create a Vulkan image view");
    return view;
}

void Canvas::Impl::makeTexture(VkFormat format, unsigned width, unsigned height,
                               VkImage& target, VkDeviceMemory& memory, VkImageView& view) {
    auto image = info<VkImageCreateInfo>(VK_STRUCTURE_TYPE_IMAGE_CREATE_INFO);
    image.imageType = VK_IMAGE_TYPE_2D;
    image.format = format;
    image.extent = {width, height, 1};
    image.mipLevels = image.arrayLayers = 1;
    image.samples = VK_SAMPLE_COUNT_1_BIT;
    image.tiling = VK_IMAGE_TILING_OPTIMAL;
    image.usage = VK_IMAGE_USAGE_TRANSFER_DST_BIT | VK_IMAGE_USAGE_SAMPLED_BIT;
    image.sharingMode = VK_SHARING_MODE_EXCLUSIVE;
    image.initialLayout = VK_IMAGE_LAYOUT_UNDEFINED;
    checked(vkCreateImage(gpu, &image, nullptr, &target), "Cannot create a Studio texture");
    VkMemoryRequirements requirements{};
    vkGetImageMemoryRequirements(gpu, target, &requirements);
    auto allocation = info<VkMemoryAllocateInfo>(VK_STRUCTURE_TYPE_MEMORY_ALLOCATE_INFO);
    allocation.allocationSize = requirements.size;
    allocation.memoryTypeIndex = memoryType(requirements.memoryTypeBits, VK_MEMORY_PROPERTY_DEVICE_LOCAL_BIT, 0);
    checked(vkAllocateMemory(gpu, &allocation, nullptr, &memory), "Cannot allocate a Studio texture");
    checked(vkBindImageMemory(gpu, target, memory, 0), "Cannot bind a Studio texture");
    view = makeView(target, format);
}

void Canvas::Impl::initAtlas() {
    resetAtlas();
    makeTexture(VK_FORMAT_R8_UNORM, atlasSize, atlasSize, atlas, atlasMemory, atlasView);
    makeTexture(VK_FORMAT_R8G8B8A8_UNORM, pictureWidth, pictureHeight, picture, pictureMemory, pictureView);

    VkFormatProperties formatProperties{};
    vkGetPhysicalDeviceFormatProperties(physical, VK_FORMAT_R8_UNORM, &formatProperties);
    const auto filter = formatProperties.optimalTilingFeatures & VK_FORMAT_FEATURE_SAMPLED_IMAGE_FILTER_LINEAR_BIT
                      ? VK_FILTER_LINEAR : VK_FILTER_NEAREST;
    auto sample = info<VkSamplerCreateInfo>(VK_STRUCTURE_TYPE_SAMPLER_CREATE_INFO);
    sample.magFilter = sample.minFilter = filter;
    sample.mipmapMode = VK_SAMPLER_MIPMAP_MODE_NEAREST;
    sample.addressModeU = sample.addressModeV = sample.addressModeW = VK_SAMPLER_ADDRESS_MODE_CLAMP_TO_EDGE;
    checked(vkCreateSampler(gpu, &sample, nullptr, &sampler), "Cannot create the glyph sampler");

    const std::array<VkDescriptorSetLayoutBinding,2> bindings{{
        {0,VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER,1,VK_SHADER_STAGE_FRAGMENT_BIT,nullptr},
        {1,VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER,1,VK_SHADER_STAGE_FRAGMENT_BIT,nullptr},
    }};
    auto layout = info<VkDescriptorSetLayoutCreateInfo>(VK_STRUCTURE_TYPE_DESCRIPTOR_SET_LAYOUT_CREATE_INFO);
    layout.bindingCount = bindings.size();
    layout.pBindings = bindings.data();
    checked(vkCreateDescriptorSetLayout(gpu, &layout, nullptr, &descriptorLayout), "Cannot create the glyph layout");
    const VkDescriptorPoolSize size{VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER, 2};
    auto descriptors = info<VkDescriptorPoolCreateInfo>(VK_STRUCTURE_TYPE_DESCRIPTOR_POOL_CREATE_INFO);
    descriptors.maxSets = descriptors.poolSizeCount = 1;
    descriptors.pPoolSizes = &size;
    checked(vkCreateDescriptorPool(gpu, &descriptors, nullptr, &descriptorPool), "Cannot create the glyph descriptor pool");
    auto set = info<VkDescriptorSetAllocateInfo>(VK_STRUCTURE_TYPE_DESCRIPTOR_SET_ALLOCATE_INFO);
    set.descriptorPool = descriptorPool;
    set.descriptorSetCount = 1;
    set.pSetLayouts = &descriptorLayout;
    checked(vkAllocateDescriptorSets(gpu, &set, &descriptor), "Cannot allocate the glyph descriptor");
    const std::array<VkDescriptorImageInfo,2> textures{{
        {sampler,atlasView,VK_IMAGE_LAYOUT_SHADER_READ_ONLY_OPTIMAL},
        {sampler,pictureView,VK_IMAGE_LAYOUT_SHADER_READ_ONLY_OPTIMAL},
    }};
    std::array<VkWriteDescriptorSet,2> writes{};
    for (unsigned i=0;i<writes.size();++i) {
        auto& write=writes[i];
        write=info<VkWriteDescriptorSet>(VK_STRUCTURE_TYPE_WRITE_DESCRIPTOR_SET);
        write.dstSet=descriptor;
        write.dstBinding=i;
        write.descriptorCount=1;
        write.descriptorType=VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER;
        write.pImageInfo=&textures[i];
    }
    vkUpdateDescriptorSets(gpu,writes.size(),writes.data(),0,nullptr);

    const VkPushConstantRange viewport{VK_SHADER_STAGE_VERTEX_BIT, 0, 2 * sizeof(float)};
    auto pipe = info<VkPipelineLayoutCreateInfo>(VK_STRUCTURE_TYPE_PIPELINE_LAYOUT_CREATE_INFO);
    pipe.setLayoutCount = pipe.pushConstantRangeCount = 1;
    pipe.pSetLayouts = &descriptorLayout;
    pipe.pPushConstantRanges = &viewport;
    checked(vkCreatePipelineLayout(gpu, &pipe, nullptr, &pipelineLayout), "Cannot create the Vulkan pipeline layout");
}

void Canvas::Impl::destroySwapImage(PresentImage& image) {
    if (image.framebuffer) vkDestroyFramebuffer(gpu, image.framebuffer, nullptr);
    if (image.view) vkDestroyImageView(gpu, image.view, nullptr);
    if (image.depthView) vkDestroyImageView(gpu, image.depthView, nullptr);
    if (image.depth) vkDestroyImage(gpu, image.depth, nullptr);
    if (image.depthMemory) vkFreeMemory(gpu, image.depthMemory, nullptr);
    if (image.rendered) vkDestroySemaphore(gpu, image.rendered, nullptr);
    image = {};
}

void Canvas::Impl::makeDepth(PresentImage& target) {
    auto image = info<VkImageCreateInfo>(VK_STRUCTURE_TYPE_IMAGE_CREATE_INFO);
    image.imageType = VK_IMAGE_TYPE_2D;
    image.format = depthFormat;
    image.extent = {extent.width,extent.height,1};
    image.mipLevels = image.arrayLayers = 1;
    image.samples = VK_SAMPLE_COUNT_1_BIT;
    image.tiling = VK_IMAGE_TILING_OPTIMAL;
    image.usage = VK_IMAGE_USAGE_DEPTH_STENCIL_ATTACHMENT_BIT;
    image.sharingMode = VK_SHARING_MODE_EXCLUSIVE;
    image.initialLayout = VK_IMAGE_LAYOUT_UNDEFINED;
    checked(vkCreateImage(gpu,&image,nullptr,&target.depth),"Cannot create the Studio depth image");
    VkMemoryRequirements requirements{};
    vkGetImageMemoryRequirements(gpu,target.depth,&requirements);
    auto allocation=info<VkMemoryAllocateInfo>(VK_STRUCTURE_TYPE_MEMORY_ALLOCATE_INFO);
    allocation.allocationSize=requirements.size;
    allocation.memoryTypeIndex=memoryType(requirements.memoryTypeBits,VK_MEMORY_PROPERTY_DEVICE_LOCAL_BIT,0);
    checked(vkAllocateMemory(gpu,&allocation,nullptr,&target.depthMemory),"Cannot allocate the Studio depth image");
    checked(vkBindImageMemory(gpu,target.depth,target.depthMemory,0),"Cannot bind the Studio depth image");
    target.depthView=makeView(target.depth,depthFormat,VK_IMAGE_ASPECT_DEPTH_BIT);
}

void Canvas::Impl::destroyTargets() {
    for (auto& target : swapImages) destroySwapImage(target);
    swapImages.clear();
    if (swapchain) vkDestroySwapchainKHR(gpu, swapchain, nullptr);
    swapchain = {};
}

bool Canvas::Impl::syncTargets() {
    int width = 0, height = 0;
    SDL_Vulkan_GetDrawableSize(window, &width, &height);
    if (width <= 0 || height <= 0 || (SDL_GetWindowFlags(window) & SDL_WINDOW_MINIMIZED)) return false;
    if (!recreate && swapchain && width == drawableWidth && height == drawableHeight) return true;

    VkSurfaceCapabilitiesKHR caps{};
    checked(vkGetPhysicalDeviceSurfaceCapabilitiesKHR(physical, surface, &caps), "Cannot read Vulkan surface limits");
    VkExtent2D wanted = caps.currentExtent;
    if (wanted.width == std::numeric_limits<std::uint32_t>::max()) {
        wanted.width = std::clamp(std::uint32_t(width), caps.minImageExtent.width, caps.maxImageExtent.width);
        wanted.height = std::clamp(std::uint32_t(height), caps.minImageExtent.height, caps.maxImageExtent.height);
    }
    if (!wanted.width || !wanted.height) return false;

    std::uint32_t count = 0;
    checked(vkGetPhysicalDeviceSurfaceFormatsKHR(physical, surface, &count, nullptr), "Cannot read Vulkan surface formats");
    if (!count) throw std::runtime_error("The Vulkan surface has no image format");
    std::vector<VkSurfaceFormatKHR> available(count);
    checked(vkGetPhysicalDeviceSurfaceFormatsKHR(physical, surface, &count, available.data()), "Cannot read Vulkan surface formats");
    auto chosen = available.front();
    if (chosen.format == VK_FORMAT_UNDEFINED) chosen.format = VK_FORMAT_B8G8R8A8_UNORM;
    for (const auto desired : {VK_FORMAT_B8G8R8A8_UNORM, VK_FORMAT_R8G8B8A8_UNORM,
                                 VK_FORMAT_B8G8R8A8_SRGB, VK_FORMAT_R8G8B8A8_SRGB}) {
        const auto found = std::find_if(available.begin(), available.end(), [&](const auto& candidate) {
            return candidate.format == desired && candidate.colorSpace == VK_COLOR_SPACE_SRGB_NONLINEAR_KHR;
        });
        if (found != available.end()) { chosen = *found; break; }
    }

    auto create = info<VkSwapchainCreateInfoKHR>(VK_STRUCTURE_TYPE_SWAPCHAIN_CREATE_INFO_KHR);
    create.surface = surface;
    create.minImageCount = caps.minImageCount + 1;
    if (caps.maxImageCount) create.minImageCount = std::min(create.minImageCount, caps.maxImageCount);
    create.imageFormat = chosen.format;
    create.imageColorSpace = chosen.colorSpace;
    create.imageExtent = wanted;
    create.imageArrayLayers = 1;
    create.imageUsage = VK_IMAGE_USAGE_COLOR_ATTACHMENT_BIT;
    const bool capture = rgba8(chosen.format) && (caps.supportedUsageFlags & VK_IMAGE_USAGE_TRANSFER_SRC_BIT);
    if (capture) create.imageUsage |= VK_IMAGE_USAGE_TRANSFER_SRC_BIT;
    const std::array familyIndices{families.graphics, families.present};
    if (families.graphics != families.present) {
        create.imageSharingMode = VK_SHARING_MODE_CONCURRENT;
        create.queueFamilyIndexCount = familyIndices.size();
        create.pQueueFamilyIndices = familyIndices.data();
    } else create.imageSharingMode = VK_SHARING_MODE_EXCLUSIVE;
    create.preTransform = caps.currentTransform;
    for (const auto alpha : {VK_COMPOSITE_ALPHA_OPAQUE_BIT_KHR, VK_COMPOSITE_ALPHA_PRE_MULTIPLIED_BIT_KHR,
                              VK_COMPOSITE_ALPHA_POST_MULTIPLIED_BIT_KHR, VK_COMPOSITE_ALPHA_INHERIT_BIT_KHR}) {
        if (caps.supportedCompositeAlpha & alpha) { create.compositeAlpha = alpha; break; }
    }
    create.presentMode = VK_PRESENT_MODE_FIFO_KHR;
    create.clipped = VK_TRUE;
    create.oldSwapchain = swapchain;
    checked(vkDeviceWaitIdle(gpu), "Cannot finish Vulkan work before resizing");

    VkSwapchainKHR replacement{};
    const auto result = vkCreateSwapchainKHR(gpu, &create, nullptr, &replacement);
    if (result == VK_ERROR_OUT_OF_DATE_KHR) { recreate = true; return false; }
    checked(result, "Cannot create the Vulkan swapchain");
    destroyTargets();
    swapchain = replacement;

    if (!renderPass || format != chosen.format) {
        if (pipeline) vkDestroyPipeline(gpu, pipeline, nullptr);
        if (depthPipeline) vkDestroyPipeline(gpu, depthPipeline, nullptr);
        if (renderPass) vkDestroyRenderPass(gpu, renderPass, nullptr);
        pipeline = {};
        depthPipeline = {};
        renderPass = {};
        format = chosen.format;
        makeRenderPass();
        makePipeline();
    }
    extent = wanted;
    canReadback = capture;
    checked(vkGetSwapchainImagesKHR(gpu, swapchain, &count, nullptr), "Cannot count Vulkan swapchain images");
    std::vector<VkImage> images(count);
    checked(vkGetSwapchainImagesKHR(gpu, swapchain, &count, images.data()), "Cannot read Vulkan swapchain images");
    swapImages.resize(count);
    auto semaphore = info<VkSemaphoreCreateInfo>(VK_STRUCTURE_TYPE_SEMAPHORE_CREATE_INFO);
    for (std::size_t i = 0; i < swapImages.size(); ++i) {
        auto& target = swapImages[i];
        target.image = images[i];
        target.view = makeView(target.image, format);
        makeDepth(target);
        const std::array attachments{target.view,target.depthView};
        auto framebuffer = info<VkFramebufferCreateInfo>(VK_STRUCTURE_TYPE_FRAMEBUFFER_CREATE_INFO);
        framebuffer.renderPass = renderPass;
        framebuffer.attachmentCount = attachments.size();
        framebuffer.pAttachments = attachments.data();
        framebuffer.width = extent.width;
        framebuffer.height = extent.height;
        framebuffer.layers = 1;
        checked(vkCreateFramebuffer(gpu, &framebuffer, nullptr, &target.framebuffer), "Cannot create the Vulkan framebuffer");
        // Present waits on an image-owned semaphore. The graphics fence by itself
        // does not guarantee that the presentation queue consumed that semaphore.
        checked(vkCreateSemaphore(gpu, &semaphore, nullptr, &target.rendered), "Cannot create the Vulkan present semaphore");
    }
    drawableWidth = width;
    drawableHeight = height;
    recreate = false;
    return true;
}

void Canvas::Impl::makeRenderPass() {
    VkAttachmentDescription attachment{};
    attachment.format = format;
    attachment.samples = VK_SAMPLE_COUNT_1_BIT;
    attachment.loadOp = VK_ATTACHMENT_LOAD_OP_CLEAR;
    attachment.storeOp = VK_ATTACHMENT_STORE_OP_STORE;
    attachment.stencilLoadOp = VK_ATTACHMENT_LOAD_OP_DONT_CARE;
    attachment.stencilStoreOp = VK_ATTACHMENT_STORE_OP_DONT_CARE;
    attachment.initialLayout = VK_IMAGE_LAYOUT_UNDEFINED;
    attachment.finalLayout = VK_IMAGE_LAYOUT_COLOR_ATTACHMENT_OPTIMAL;
    VkAttachmentDescription depth=attachment;
    depth.format=depthFormat;
    depth.storeOp=VK_ATTACHMENT_STORE_OP_DONT_CARE;
    depth.finalLayout=VK_IMAGE_LAYOUT_DEPTH_STENCIL_ATTACHMENT_OPTIMAL;
    const std::array attachments{attachment,depth};
    const VkAttachmentReference color{0, VK_IMAGE_LAYOUT_COLOR_ATTACHMENT_OPTIMAL};
    const VkAttachmentReference depthRef{1,VK_IMAGE_LAYOUT_DEPTH_STENCIL_ATTACHMENT_OPTIMAL};
    VkSubpassDescription subpass{};
    subpass.pipelineBindPoint = VK_PIPELINE_BIND_POINT_GRAPHICS;
    subpass.colorAttachmentCount = 1;
    subpass.pColorAttachments = &color;
    subpass.pDepthStencilAttachment = &depthRef;
    VkSubpassDependency dependency{};
    dependency.srcSubpass = VK_SUBPASS_EXTERNAL;
    dependency.dstSubpass = 0;
    dependency.srcStageMask = dependency.dstStageMask = VK_PIPELINE_STAGE_COLOR_ATTACHMENT_OUTPUT_BIT|VK_PIPELINE_STAGE_EARLY_FRAGMENT_TESTS_BIT;
    dependency.dstAccessMask = VK_ACCESS_COLOR_ATTACHMENT_WRITE_BIT|VK_ACCESS_DEPTH_STENCIL_ATTACHMENT_WRITE_BIT;
    auto create = info<VkRenderPassCreateInfo>(VK_STRUCTURE_TYPE_RENDER_PASS_CREATE_INFO);
    create.attachmentCount = attachments.size();
    create.subpassCount = create.dependencyCount = 1;
    create.pAttachments = attachments.data();
    create.pSubpasses = &subpass;
    create.pDependencies = &dependency;
    checked(vkCreateRenderPass(gpu, &create, nullptr, &renderPass), "Cannot create the Vulkan render pass");
}

void Canvas::Impl::makePipeline() {
    auto shader = [&](const std::uint32_t* code, std::size_t size, VkShaderModule& module) {
        auto create = info<VkShaderModuleCreateInfo>(VK_STRUCTURE_TYPE_SHADER_MODULE_CREATE_INFO);
        create.pCode = code;
        create.codeSize = size;
        checked(vkCreateShaderModule(gpu, &create, nullptr, &module), "Cannot load a Studio Vulkan shader");
    };
    VkShaderModule vertex{}, fragment{};
    try {
        shader(studio_vert, sizeof(studio_vert), vertex);
        shader(studio_frag, sizeof(studio_frag), fragment);
        std::array<VkPipelineShaderStageCreateInfo, 2> stages{};
        stages[0] = stages[1] = info<VkPipelineShaderStageCreateInfo>(VK_STRUCTURE_TYPE_PIPELINE_SHADER_STAGE_CREATE_INFO);
        stages[0].stage = VK_SHADER_STAGE_VERTEX_BIT;
        stages[0].module = vertex;
        stages[1].stage = VK_SHADER_STAGE_FRAGMENT_BIT;
        stages[1].module = fragment;
        stages[0].pName = stages[1].pName = "main";

        const VkVertexInputBindingDescription binding{0, sizeof(Vertex), VK_VERTEX_INPUT_RATE_VERTEX};
        const std::array<VkVertexInputAttributeDescription, 5> attributes{{
            {0, 0, VK_FORMAT_R32G32_SFLOAT, offsetof(Vertex, x)},
            {1, 0, VK_FORMAT_R32G32_SFLOAT, offsetof(Vertex, u)},
            {2, 0, VK_FORMAT_R8G8B8A8_UNORM, offsetof(Vertex, tint)},
            {3, 0, VK_FORMAT_R32_UINT, offsetof(Vertex, source)},
            {4, 0, VK_FORMAT_R32_SFLOAT, offsetof(Vertex, depth)},
        }};
        auto input = info<VkPipelineVertexInputStateCreateInfo>(VK_STRUCTURE_TYPE_PIPELINE_VERTEX_INPUT_STATE_CREATE_INFO);
        input.vertexBindingDescriptionCount = 1;
        input.pVertexBindingDescriptions = &binding;
        input.vertexAttributeDescriptionCount = attributes.size();
        input.pVertexAttributeDescriptions = attributes.data();

        auto assembly = info<VkPipelineInputAssemblyStateCreateInfo>(VK_STRUCTURE_TYPE_PIPELINE_INPUT_ASSEMBLY_STATE_CREATE_INFO);
        assembly.topology = VK_PRIMITIVE_TOPOLOGY_TRIANGLE_LIST;
        auto viewport = info<VkPipelineViewportStateCreateInfo>(VK_STRUCTURE_TYPE_PIPELINE_VIEWPORT_STATE_CREATE_INFO);
        viewport.viewportCount = viewport.scissorCount = 1;
        auto raster = info<VkPipelineRasterizationStateCreateInfo>(VK_STRUCTURE_TYPE_PIPELINE_RASTERIZATION_STATE_CREATE_INFO);
        raster.polygonMode = VK_POLYGON_MODE_FILL;
        raster.cullMode = VK_CULL_MODE_NONE;
        raster.frontFace = VK_FRONT_FACE_COUNTER_CLOCKWISE;
        raster.lineWidth = 1;
        auto sample = info<VkPipelineMultisampleStateCreateInfo>(VK_STRUCTURE_TYPE_PIPELINE_MULTISAMPLE_STATE_CREATE_INFO);
        sample.rasterizationSamples = VK_SAMPLE_COUNT_1_BIT;

        VkPipelineColorBlendAttachmentState blend{};
        blend.blendEnable = VK_TRUE;
        blend.srcColorBlendFactor = VK_BLEND_FACTOR_SRC_ALPHA;
        blend.dstColorBlendFactor = VK_BLEND_FACTOR_ONE_MINUS_SRC_ALPHA;
        blend.colorBlendOp = VK_BLEND_OP_ADD;
        blend.srcAlphaBlendFactor = VK_BLEND_FACTOR_ONE;
        blend.dstAlphaBlendFactor = VK_BLEND_FACTOR_ONE_MINUS_SRC_ALPHA;
        blend.alphaBlendOp = VK_BLEND_OP_ADD;
        blend.colorWriteMask = VK_COLOR_COMPONENT_R_BIT | VK_COLOR_COMPONENT_G_BIT |
                               VK_COLOR_COMPONENT_B_BIT | VK_COLOR_COMPONENT_A_BIT;
        auto blending = info<VkPipelineColorBlendStateCreateInfo>(VK_STRUCTURE_TYPE_PIPELINE_COLOR_BLEND_STATE_CREATE_INFO);
        blending.attachmentCount = 1;
        blending.pAttachments = &blend;

        const std::array states{VK_DYNAMIC_STATE_VIEWPORT, VK_DYNAMIC_STATE_SCISSOR};
        auto dynamic = info<VkPipelineDynamicStateCreateInfo>(VK_STRUCTURE_TYPE_PIPELINE_DYNAMIC_STATE_CREATE_INFO);
        dynamic.dynamicStateCount = states.size();
        dynamic.pDynamicStates = states.data();

        auto create = info<VkGraphicsPipelineCreateInfo>(VK_STRUCTURE_TYPE_GRAPHICS_PIPELINE_CREATE_INFO);
        create.stageCount = stages.size();
        create.pStages = stages.data();
        create.pVertexInputState = &input;
        create.pInputAssemblyState = &assembly;
        create.pViewportState = &viewport;
        create.pRasterizationState = &raster;
        create.pMultisampleState = &sample;
        auto depth = info<VkPipelineDepthStencilStateCreateInfo>(VK_STRUCTURE_TYPE_PIPELINE_DEPTH_STENCIL_STATE_CREATE_INFO);
        depth.depthCompareOp = VK_COMPARE_OP_LESS_OR_EQUAL;
        create.pDepthStencilState = &depth;
        create.pColorBlendState = &blending;
        create.pDynamicState = &dynamic;
        create.layout = pipelineLayout;
        create.renderPass = renderPass;
        checked(vkCreateGraphicsPipelines(gpu, {}, 1, &create, nullptr, &pipeline), "Cannot create Studio's Vulkan pipeline");
        depth.depthTestEnable=depth.depthWriteEnable=VK_TRUE;
        checked(vkCreateGraphicsPipelines(gpu,{},1,&create,nullptr,&depthPipeline),"Cannot create Studio's depth pipeline");
    } catch (...) {
        if (vertex) vkDestroyShaderModule(gpu, vertex, nullptr);
        if (fragment) vkDestroyShaderModule(gpu, fragment, nullptr);
        throw;
    }
    vkDestroyShaderModule(gpu, vertex, nullptr);
    vkDestroyShaderModule(gpu, fragment, nullptr);
}

void Canvas::Impl::uploadTexture(VkCommandBuffer command, Buffer& buffer, VkImage image,
                                 std::span<const std::uint8_t> data, VkExtent3D extent, bool ready) {
    std::memcpy(buffer.mapped, data.data(), data.size());
    flush(buffer);
    auto barrier = info<VkImageMemoryBarrier>(VK_STRUCTURE_TYPE_IMAGE_MEMORY_BARRIER);
    barrier.srcAccessMask = ready ? VK_ACCESS_SHADER_READ_BIT | VK_ACCESS_TRANSFER_WRITE_BIT : 0;
    barrier.dstAccessMask = VK_ACCESS_TRANSFER_WRITE_BIT;
    barrier.oldLayout = ready ? VK_IMAGE_LAYOUT_SHADER_READ_ONLY_OPTIMAL : VK_IMAGE_LAYOUT_UNDEFINED;
    barrier.newLayout = VK_IMAGE_LAYOUT_TRANSFER_DST_OPTIMAL;
    barrier.srcQueueFamilyIndex = barrier.dstQueueFamilyIndex = VK_QUEUE_FAMILY_IGNORED;
    barrier.image = image;
    barrier.subresourceRange = {VK_IMAGE_ASPECT_COLOR_BIT, 0, 1, 0, 1};
    const VkPipelineStageFlags previous = ready ? VK_PIPELINE_STAGE_FRAGMENT_SHADER_BIT | VK_PIPELINE_STAGE_TRANSFER_BIT
                                                : VK_PIPELINE_STAGE_TOP_OF_PIPE_BIT;
    vkCmdPipelineBarrier(command, previous,
                         VK_PIPELINE_STAGE_TRANSFER_BIT, 0, 0, nullptr, 0, nullptr, 1, &barrier);
    VkBufferImageCopy copy{};
    copy.imageSubresource = {VK_IMAGE_ASPECT_COLOR_BIT, 0, 0, 1};
    copy.imageExtent = extent;
    vkCmdCopyBufferToImage(command, buffer.buffer, image, VK_IMAGE_LAYOUT_TRANSFER_DST_OPTIMAL, 1, &copy);
    barrier.srcAccessMask = VK_ACCESS_TRANSFER_WRITE_BIT;
    barrier.dstAccessMask = VK_ACCESS_SHADER_READ_BIT;
    barrier.oldLayout = VK_IMAGE_LAYOUT_TRANSFER_DST_OPTIMAL;
    barrier.newLayout = VK_IMAGE_LAYOUT_SHADER_READ_ONLY_OPTIMAL;
    vkCmdPipelineBarrier(command, VK_PIPELINE_STAGE_TRANSFER_BIT, VK_PIPELINE_STAGE_FRAGMENT_SHADER_BIT,
                         0, 0, nullptr, 0, nullptr, 1, &barrier);
}

VkRect2D Canvas::Impl::scissor(View view) const {
    // Scissors cut on pixel centers, including on fractional-DPI surfaces.
    auto edge = [](float position, float logical, unsigned drawable) {
        return int(std::clamp(std::ceil(double(position) * drawable / logical - 0.5), 0.0, double(drawable)));
    };
    const int left = edge(view.x, logicalWidth, extent.width);
    const int top = edge(view.y, logicalHeight, extent.height);
    return {{left, top},
            {unsigned(std::max(0, edge(view.x + view.w, logicalWidth, extent.width) - left)),
             unsigned(std::max(0, edge(view.y + view.h, logicalHeight, extent.height) - top))}};
}

bool Canvas::Impl::presentFrame(const std::string& capture) {
    if (!syncTargets()) return false;
    if (!capture.empty() && !canReadback)
        throw std::runtime_error("This Vulkan surface does not support 8-bit PPM readback");
    auto& frame = frames[nextFrame];
    checked(vkWaitForFences(gpu, 1, &frame.fence, VK_TRUE, UINT64_MAX), "Cannot wait for the Vulkan frame");
    if (!vertices.empty()) {
        const auto size = vertices.size() * sizeof(Vertex);
        ensure(frame.vertices, size, VK_BUFFER_USAGE_VERTEX_BUFFER_BIT);
        std::memcpy(frame.vertices.mapped, vertices.data(), size);
        flush(frame.vertices);
    }
    if (atlasDirty) ensure(frame.upload, pixels.size(), VK_BUFFER_USAGE_TRANSFER_SRC_BIT);
    if (pictureDirty) ensure(frame.pictureUpload, picturePixels.size(), VK_BUFFER_USAGE_TRANSFER_SRC_BIT);
    if (!capture.empty())
        ensure(frame.readback, VkDeviceSize(extent.width) * extent.height * 4, VK_BUFFER_USAGE_TRANSFER_DST_BIT);

    std::uint32_t imageIndex = 0;
    const auto acquired = vkAcquireNextImageKHR(gpu, swapchain, UINT64_MAX, frame.acquired, {}, &imageIndex);
    if (acquired == VK_ERROR_OUT_OF_DATE_KHR) { recreate = true; return false; }
    if (acquired == VK_SUBOPTIMAL_KHR) recreate = true;
    else checked(acquired, "Cannot acquire a Vulkan swapchain image");
    auto& target = swapImages[imageIndex];

    checked(vkResetCommandBuffer(frame.command, 0), "Cannot reset Vulkan drawing commands");
    auto begin = info<VkCommandBufferBeginInfo>(VK_STRUCTURE_TYPE_COMMAND_BUFFER_BEGIN_INFO);
    begin.flags = VK_COMMAND_BUFFER_USAGE_ONE_TIME_SUBMIT_BIT;
    checked(vkBeginCommandBuffer(frame.command, &begin), "Cannot begin Vulkan drawing commands");
    if (atlasDirty) uploadTexture(frame.command,frame.upload,atlas,pixels,{atlasSize,atlasSize,1},atlasReady);
    if (pictureDirty)
        uploadTexture(frame.command,frame.pictureUpload,picture,picturePixels,{pictureWidth,pictureHeight,1},pictureReady);

    std::array<VkClearValue,2> clearValues{};
    auto& clear = clearValues[0];
    clear.color.float32[0] = 0.045f;
    clear.color.float32[1] = 0.055f;
    clear.color.float32[2] = 0.075f;
    clear.color.float32[3] = 1.0f;
    clearValues[1].depthStencil={1,0};
    auto pass = info<VkRenderPassBeginInfo>(VK_STRUCTURE_TYPE_RENDER_PASS_BEGIN_INFO);
    pass.renderPass = renderPass;
    pass.framebuffer = target.framebuffer;
    pass.renderArea = {{0, 0}, extent};
    pass.clearValueCount = clearValues.size();
    pass.pClearValues = clearValues.data();
    vkCmdBeginRenderPass(frame.command, &pass, VK_SUBPASS_CONTENTS_INLINE);

    if (!vertices.empty()) {
        const VkViewport viewport{0, 0, float(extent.width), float(extent.height), 0, 1};
        const std::array push{2.0f / logicalWidth, 2.0f / logicalHeight};
        constexpr VkDeviceSize offset = 0;
        VkPipeline currentPipeline{};
        std::uint32_t clearedSection=0;
        vkCmdSetViewport(frame.command, 0, 1, &viewport);
        vkCmdBindVertexBuffers(frame.command, 0, 1, &frame.vertices.buffer, &offset);
        vkCmdBindDescriptorSets(frame.command, VK_PIPELINE_BIND_POINT_GRAPHICS, pipelineLayout, 0, 1, &descriptor, 0, nullptr);
        vkCmdPushConstants(frame.command, pipelineLayout, VK_SHADER_STAGE_VERTEX_BIT, 0, sizeof(push), push.data());
        for (const auto& batch : batches) {
            if (batch.pictureRevision && batch.pictureRevision!=pictureGeneration) continue;
            const auto clip = scissor(batch.clip);
            if (!clip.extent.width || !clip.extent.height) continue;
            const auto selectedPipeline=batch.depthSection?depthPipeline:pipeline;
            if (selectedPipeline!=currentPipeline) {
                vkCmdBindPipeline(frame.command,VK_PIPELINE_BIND_POINT_GRAPHICS,selectedPipeline);
                currentPipeline=selectedPipeline;
            }
            if (batch.depthSection && batch.depthSection!=clearedSection) {
                VkClearAttachment attachment{};
                attachment.aspectMask=VK_IMAGE_ASPECT_DEPTH_BIT;
                attachment.clearValue.depthStencil={1,0};
                const VkClearRect clearDepth{{{0,0},extent},0,1};
                vkCmdClearAttachments(frame.command,1,&attachment,1,&clearDepth);
                clearedSection=batch.depthSection;
            }
            vkCmdSetScissor(frame.command, 0, 1, &clip);
            vkCmdDraw(frame.command, batch.count, 1, batch.first, 0);
        }
    }
    vkCmdEndRenderPass(frame.command);

    auto image = info<VkImageMemoryBarrier>(VK_STRUCTURE_TYPE_IMAGE_MEMORY_BARRIER);
    image.srcAccessMask = VK_ACCESS_COLOR_ATTACHMENT_WRITE_BIT;
    image.oldLayout = VK_IMAGE_LAYOUT_COLOR_ATTACHMENT_OPTIMAL;
    image.newLayout = VK_IMAGE_LAYOUT_PRESENT_SRC_KHR;
    image.srcQueueFamilyIndex = image.dstQueueFamilyIndex = VK_QUEUE_FAMILY_IGNORED;
    image.image = target.image;
    image.subresourceRange = {VK_IMAGE_ASPECT_COLOR_BIT, 0, 1, 0, 1};
    VkPipelineStageFlags finalStage = VK_PIPELINE_STAGE_COLOR_ATTACHMENT_OUTPUT_BIT;
    if (!capture.empty()) {
        image.dstAccessMask = VK_ACCESS_TRANSFER_READ_BIT;
        image.newLayout = VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL;
        vkCmdPipelineBarrier(frame.command, finalStage, VK_PIPELINE_STAGE_TRANSFER_BIT,
                             0, 0, nullptr, 0, nullptr, 1, &image);
        VkBufferImageCopy copy{};
        copy.imageSubresource = {VK_IMAGE_ASPECT_COLOR_BIT, 0, 0, 1};
        copy.imageExtent = {extent.width, extent.height, 1};
        vkCmdCopyImageToBuffer(frame.command, target.image, image.newLayout, frame.readback.buffer, 1, &copy);
        auto host = info<VkBufferMemoryBarrier>(VK_STRUCTURE_TYPE_BUFFER_MEMORY_BARRIER);
        host.srcAccessMask = VK_ACCESS_TRANSFER_WRITE_BIT;
        host.dstAccessMask = VK_ACCESS_HOST_READ_BIT;
        host.srcQueueFamilyIndex = host.dstQueueFamilyIndex = VK_QUEUE_FAMILY_IGNORED;
        host.buffer = frame.readback.buffer;
        host.size = VK_WHOLE_SIZE;
        vkCmdPipelineBarrier(frame.command, VK_PIPELINE_STAGE_TRANSFER_BIT, VK_PIPELINE_STAGE_HOST_BIT,
                             0, 0, nullptr, 1, &host, 0, nullptr);
        image.srcAccessMask = VK_ACCESS_TRANSFER_READ_BIT;
        image.dstAccessMask = 0;
        image.oldLayout = VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL;
        image.newLayout = VK_IMAGE_LAYOUT_PRESENT_SRC_KHR;
        finalStage = VK_PIPELINE_STAGE_TRANSFER_BIT;
    }
    vkCmdPipelineBarrier(frame.command, finalStage, VK_PIPELINE_STAGE_BOTTOM_OF_PIPE_BIT,
                         0, 0, nullptr, 0, nullptr, 1, &image);
    checked(vkEndCommandBuffer(frame.command), "Cannot finish Vulkan drawing commands");

    constexpr VkPipelineStageFlags waitStage = VK_PIPELINE_STAGE_COLOR_ATTACHMENT_OUTPUT_BIT;
    auto submit = info<VkSubmitInfo>(VK_STRUCTURE_TYPE_SUBMIT_INFO);
    submit.waitSemaphoreCount = submit.signalSemaphoreCount = submit.commandBufferCount = 1;
    submit.pWaitSemaphores = &frame.acquired;
    submit.pWaitDstStageMask = &waitStage;
    submit.pSignalSemaphores = &target.rendered;
    submit.pCommandBuffers = &frame.command;
    checked(vkResetFences(gpu, 1, &frame.fence), "Cannot reset the Vulkan frame fence");
    checked(vkQueueSubmit(graphics, 1, &submit, frame.fence), "Cannot submit the Vulkan frame");
    atlasDirty = false;
    atlasReady = true;
    pictureDirty = false;
    pictureReady = true;

    auto display = info<VkPresentInfoKHR>(VK_STRUCTURE_TYPE_PRESENT_INFO_KHR);
    display.waitSemaphoreCount = display.swapchainCount = 1;
    display.pWaitSemaphores = &target.rendered;
    display.pSwapchains = &swapchain;
    display.pImageIndices = &imageIndex;
    const auto shown = vkQueuePresentKHR(present, &display);
    if (shown == VK_ERROR_OUT_OF_DATE_KHR || shown == VK_SUBOPTIMAL_KHR) recreate = true;
    else checked(shown, "Cannot present the Vulkan frame");
    nextFrame = (nextFrame + 1) % frameCount;

    if (!capture.empty()) {
        checked(vkWaitForFences(gpu, 1, &frame.fence, VK_TRUE, UINT64_MAX), "Cannot wait for GPU capture readback");
        if (!frame.readback.coherent) {
            auto range = info<VkMappedMemoryRange>(VK_STRUCTURE_TYPE_MAPPED_MEMORY_RANGE);
            range.memory = frame.readback.memory;
            range.size = VK_WHOLE_SIZE;
            checked(vkInvalidateMappedMemoryRanges(gpu, 1, &range), "Cannot read captured Vulkan pixels");
        }
        writePPM(capture, extent, format, frame.readback.mapped);
    }
    return true;
}

std::optional<std::size_t> Canvas::Impl::findFace(std::optional<std::uint32_t> codepoint) {
    std::unique_ptr<FcPattern, decltype(&FcPatternDestroy)> pattern(FcPatternCreate(), &FcPatternDestroy);
    if (!pattern) return {};
    FcPatternAddString(pattern.get(), FC_FAMILY, reinterpret_cast<const FcChar8*>("monospace"));
    FcPatternAddBool(pattern.get(), FC_SCALABLE, FcTrue);
    if (codepoint) {
        std::unique_ptr<FcCharSet, decltype(&FcCharSetDestroy)> wanted(FcCharSetCreate(), &FcCharSetDestroy);
        if (!wanted || !FcCharSetAddChar(wanted.get(), *codepoint)) return {};
        FcPatternAddCharSet(pattern.get(), FC_CHARSET, wanted.get());
    }
    FcConfigSubstitute(fonts, pattern.get(), FcMatchPattern);
    FcDefaultSubstitute(pattern.get());
    FcResult result{};
    std::unique_ptr<FcFontSet, decltype(&FcFontSetDestroy)> matches(
        FcFontSort(fonts, pattern.get(), FcTrue, nullptr, &result), &FcFontSetDestroy);
    if (!matches) return {};
    for (int i = 0; i < matches->nfont; ++i) {
        auto* candidate = matches->fonts[i];
        if (codepoint) {
            FcCharSet* available = nullptr;
            if (FcPatternGetCharSet(candidate, FC_CHARSET, 0, &available) != FcResultMatch ||
                !FcCharSetHasChar(available, *codepoint)) continue;
        }
        FcChar8* name = nullptr;
        if (FcPatternGetString(candidate, FC_FILE, 0, &name) != FcResultMatch) continue;
        int index = 0;
        FcPatternGetInteger(candidate, FC_INDEX, 0, &index);
        const auto* file = reinterpret_cast<const char*>(name);
        const auto existing = std::find_if(faces.begin(), faces.end(), [&](const auto& entry) {
            return entry.file == file && entry.index == index;
        });
        if (existing != faces.end()) {
            if (!codepoint || FT_Get_Char_Index(existing->face, *codepoint))
                return std::size_t(existing - faces.begin());
            continue;
        }
        FT_Face face{};
        if (FT_New_Face(freetype, file, index, &face)) continue;
        if (!FT_IS_SCALABLE(face) || FT_Select_Charmap(face, FT_ENCODING_UNICODE) ||
            (codepoint && !FT_Get_Char_Index(face, *codepoint))) {
            FT_Done_Face(face);
            continue;
        }
        try {
            faces.push_back({face, 0, file, index});
        } catch (...) {
            FT_Done_Face(face);
            throw;
        }
        return faces.size() - 1;
    }
    return {};
}

void Canvas::Impl::initFonts() {
    if (FT_Init_FreeType(&freetype)) throw std::runtime_error("Cannot initialize FreeType");
    fonts = FcInitLoadConfigAndFonts();
    if (!fonts || !findFace(std::nullopt))
        throw std::runtime_error("No scalable Unicode system font is available");
}

GlyphRef Canvas::Impl::resolve(std::uint32_t codepoint) {
    if (const auto found = faceByCodepoint.find(codepoint); found != faceByCodepoint.end()) return found->second;
    GlyphRef selected{};
    for (std::size_t i = 0; i < faces.size(); ++i) {
        if (const auto index = FT_Get_Char_Index(faces[i].face, codepoint)) {
            selected = {i, index};
            break;
        }
    }
    if (!selected.index) {
        if (const auto face = findFace(codepoint)) selected = {*face, FT_Get_Char_Index(faces[*face].face, codepoint)};
        else if (codepoint != 0xfffd) selected = resolve(0xfffd);
    }
    faceByCodepoint.emplace(codepoint, selected);
    return selected;
}

unsigned Canvas::Impl::fontSize(float px) const {
    return unsigned(std::lround(std::clamp(px * scale, 1.0f, 256.0f)));
}

FT_Face Canvas::Impl::sized(std::size_t index, unsigned size) {
    auto& font = faces[index];
    if (font.size != size) {
        if (FT_Set_Pixel_Sizes(font.face, 0, size)) return nullptr;
        font.size = size;
    }
    return font.face;
}

float Canvas::Impl::advance(std::uint32_t codepoint, unsigned size) {
    const auto key = (std::uint64_t(size) << 32) | codepoint;
    if (const auto found = advances.find(key); found != advances.end()) return found->second;
    const auto ref = resolve(codepoint);
    auto* face = sized(ref.face, size);
    const float result = face && !FT_Load_Glyph(face, ref.index, FT_LOAD_DEFAULT)
                       ? float(face->glyph->advance.x) / 64 : float(size) / 2;
    advances.emplace(key, result);
    return result;
}

Glyph Canvas::Impl::glyph(std::uint32_t codepoint, unsigned size) {
    const auto key = (std::uint64_t(size) << 32) | codepoint;
    if (const auto cached = glyphs.find(key); cached != glyphs.end()) return cached->second;
    const auto ref = resolve(codepoint);
    auto* face = sized(ref.face, size);
    Glyph result{};
    if (!face || FT_Load_Glyph(face, ref.index, FT_LOAD_RENDER)) {
        result.advance = advance(codepoint, size);
        glyphs.emplace(key, result);
        return result;
    }
    auto* slot = face->glyph;
    result.advance = float(slot->advance.x) / 64;
    result.left = slot->bitmap_left;
    result.top = slot->bitmap_top;
    advances.emplace(key, result.advance);
    const auto& bitmap = slot->bitmap;
    if (bitmap.width && bitmap.rows) {
        const int width = int(bitmap.width), height = int(bitmap.rows);
        if (penX + width + 1 >= int(atlasSize)) {
            penX = 1;
            penY += rowHeight;
            rowHeight = 0;
        }
        if (width + 2 >= int(atlasSize) || penY + height + 1 >= int(atlasSize)) {
            // Rendering can continue with cached glyphs. Reset between frames,
            // when no newly submitted vertices still depend on CPU atlas packing.
            atlasFull = true;
            return result;
        }
        result.x = penX;
        result.y = penY;
        result.width = width;
        result.height = height;
        for (int y = 0; y < height; ++y) {
            const auto pitch = std::abs(bitmap.pitch);
            const auto* row = bitmap.buffer + (bitmap.pitch >= 0 ? y : height - y - 1) * pitch;
            auto* target = pixels.data() + std::size_t(penY + y) * atlasSize + penX;
            for (int x = 0; x < width; ++x) target[x] = coverage(row, x, bitmap);
        }
        penX += width + 2;
        rowHeight = std::max(rowHeight, height + 2);
        atlasDirty = true;
    }
    glyphs.emplace(key, result);
    return result;
}

void Canvas::Impl::resetAtlas() {
    std::fill(pixels.begin(), pixels.end(), 0);
    pixels.front() = 255; // Solid geometry shares the same batches and sampler.
    glyphs.clear();
    penX = 1;
    penY = 3;
    rowHeight = 0;
    atlasDirty = true;
    atlasFull = false;
}

void Canvas::Impl::add(View clip, const Vertex* points, std::size_t count, std::uint64_t pictureRevision) {
    if (clip.w <= 0 || clip.h <= 0) return;
    if (vertices.size() > std::numeric_limits<std::uint32_t>::max() - count)
        throw std::runtime_error("Too many Studio vertices in one frame");
    if (batches.empty() || !sameView(batches.back().clip, clip) || batches.back().pictureRevision!=pictureRevision ||
        batches.back().depthSection!=depthSection)
        batches.push_back({clip,std::uint32_t(vertices.size()),0,pictureRevision,depthSection});
    batches.back().count += std::uint32_t(count);
    vertices.insert(vertices.end(), points, points + count);
}

void Canvas::Impl::quad(View clip, float x, float y, float w, float h,
                         float u0, float v0, float u1, float v1, Tint color, std::uint64_t pictureRevision) {
    if (x + w <= clip.x || y + h <= clip.y || x >= clip.x + clip.w || y >= clip.y + clip.h)
        return;
    const std::uint32_t source=pictureRevision?1:0;
    const std::array<Vertex, 6> points{{
        {x, y, u0, v0, color,source}, {x+w, y, u1, v0, color,source}, {x+w, y+h, u1, v1, color,source},
        {x, y, u0, v0, color,source}, {x+w, y+h, u1, v1, color,source}, {x, y+h, u0, v1, color,source},
    }};
    add(clip, points.data(), points.size(),pictureRevision);
}

Canvas::Canvas(SDL_Window* window) : impl(std::make_unique<Impl>(window)) {
    impl->init();
}

Canvas::~Canvas() = default;

void Canvas::begin(float width, float height) {
    auto& state = *impl;
    state.logicalWidth = std::isfinite(width) && width > 0 ? width : 1;
    state.logicalHeight = std::isfinite(height) && height > 0 ? height : 1;
    int drawableWidth = 0, drawableHeight = 0;
    SDL_Vulkan_GetDrawableSize(state.window, &drawableWidth, &drawableHeight);
    state.scale = drawableHeight > 0 ? std::clamp(drawableHeight / state.logicalHeight, 0.25f, 8.0f) : 1;
    state.vertices.clear();
    state.batches.clear();
    state.depthSection=state.depthSerial=0;
    state.clips.clear();
    state.clips.push_back({0, 0, state.logicalWidth, state.logicalHeight});
    if (state.atlasFull) state.resetAtlas();
}

void Canvas::clip(View region) {
    auto& clips = impl->clips;
    if (clips.empty()) return;
    if (!(std::isfinite(region.x) && std::isfinite(region.y) && std::isfinite(region.w) && std::isfinite(region.h)))
        region = {};
    clips.push_back(intersection(clips.back(), region));
}

void Canvas::unclip() {
    if (impl->clips.size() > 1) impl->clips.pop_back();
}

void Canvas::rect(float x, float y, float w, float h, Color c, float opacity) {
    if (impl->clips.empty() || !(w > 0 && h > 0 && opacity > 0) ||
        !(std::isfinite(x) && std::isfinite(y) && std::isfinite(w) && std::isfinite(h))) return;
    impl->quad(impl->clips.back(), x, y, w, h, whiteUV, whiteUV, whiteUV, whiteUV, tint(c, opacity));
}

void Canvas::triangle(float ax, float ay, float bx, float by, float cx, float cy, Color c, float opacity) {
    if (impl->clips.empty() || !(opacity > 0) || !(std::isfinite(ax) && std::isfinite(ay) &&
        std::isfinite(bx) && std::isfinite(by) && std::isfinite(cx) && std::isfinite(cy))) return;
    const auto color = tint(c, opacity);
    const std::array<Vertex, 3> points{{{ax, ay, whiteUV, whiteUV, color},
                                       {bx, by, whiteUV, whiteUV, color},
                                       {cx, cy, whiteUV, whiteUV, color}}};
    impl->add(impl->clips.back(), points.data(), points.size());
}

void Canvas::beginDepth() { impl->depthSection=++impl->depthSerial; }

void Canvas::endDepth() { impl->depthSection=0; }

void Canvas::triangleDepth(float ax,float ay,float az,float bx,float by,float bz,float cx,float cy,float cz,Color c) {
    if (impl->clips.empty() || !impl->depthSection) return;
    const auto color=tint(c);
    const std::array<Vertex,3> points{{{ax,ay,whiteUV,whiteUV,color,0,az},
                                       {bx,by,whiteUV,whiteUV,color,0,bz},
                                       {cx,cy,whiteUV,whiteUV,color,0,cz}}};
    impl->add(impl->clips.back(),points.data(),points.size());
}

void Canvas::image(float x,float y,float w,float h,int sourceWidth,int sourceHeight,
                   std::span<const unsigned char> rgba,std::uint64_t revision) {
    auto& state=*impl;
    if (state.clips.empty() || !(w>0 && h>0) ||
        !(std::isfinite(x) && std::isfinite(y) && std::isfinite(w) && std::isfinite(h))) return;
    if (revision!=state.pictureRevision || sourceWidth!=state.pictureColumns || sourceHeight!=state.pictureRows) {
        state.pictureRevision=revision;
        state.pictureColumns=state.pictureRows=0;
        ++state.pictureGeneration;
        if (sourceWidth<=0 || sourceHeight<=0 || sourceWidth>pictureWidth || sourceHeight>pictureHeight ||
            rgba.size()!=std::size_t(sourceWidth)*sourceHeight*4) return;
        for (int row=0;row<sourceHeight;++row)
            std::memcpy(state.picturePixels.data()+std::size_t(row)*pictureWidth*4,
                        rgba.data()+std::size_t(row)*sourceWidth*4,std::size_t(sourceWidth)*4);
        state.pictureColumns=sourceWidth;
        state.pictureRows=sourceHeight;
        state.pictureDirty=true;
    }
    if (!state.pictureColumns || !state.pictureRows) return;
    state.quad(state.clips.back(),x,y,w,h,0.5f/pictureWidth,0.5f/pictureHeight,
               (sourceWidth-0.5f)/pictureWidth,(sourceHeight-0.5f)/pictureHeight,
               tint(0xffffff),state.pictureGeneration);
}

void Canvas::text(float x, float y, float px, std::string_view value, Color c, float width) {
    auto& state = *impl;
    if (state.clips.empty() || value.empty() || !(px > 0) ||
        !(std::isfinite(x) && std::isfinite(y) && std::isfinite(px))) return;
    const View visible = width >= 0 ? intersection(state.clips.back(), {x, 0, width, state.logicalHeight}) : state.clips.back();
    if (visible.w <= 0 || visible.h <= 0) return;
    const auto size = state.fontSize(px);
    const auto primary = state.sized(0, size);
    const float baseline = primary ? float(primary->size->metrics.ascender) / (64 * state.scale) : px;
    float cursorX = x, cursorY = y + baseline;
    const auto color = tint(c);
    for (std::size_t offset = 0; offset < value.size();) {
        auto codepoint = nextCodepoint(value, offset);
        if (codepoint == '\r') continue;
        if (codepoint == '\n') { cursorX = x; cursorY += px; continue; }
        if (cursorX >= visible.x + visible.w) continue;
        if (codepoint == '\t') {
            cursorX += 4 * state.advance(' ', size) / state.scale;
            continue;
        }
        const auto glyph = state.glyph(codepoint, size);
        if (glyph.width && glyph.height) {
            state.quad(visible, cursorX + glyph.left / state.scale, cursorY - glyph.top / state.scale,
                       glyph.width / state.scale, glyph.height / state.scale,
                       float(glyph.x) / atlasSize, float(glyph.y) / atlasSize,
                       float(glyph.x + glyph.width) / atlasSize, float(glyph.y + glyph.height) / atlasSize, color);
        }
        cursorX += glyph.advance / state.scale;
    }
}

float Canvas::measure(float px, std::string_view value) {
    if (!(px > 0) || !std::isfinite(px)) return 0;
    auto& state = *impl;
    const auto size = state.fontSize(px);
    float line = 0, widest = 0;
    for (std::size_t offset = 0; offset < value.size();) {
        const auto codepoint = nextCodepoint(value, offset);
        if (codepoint == '\r') continue;
        if (codepoint == '\n') { widest = std::max(widest, line); line = 0; continue; }
        line += codepoint == '\t' ? 4 * state.advance(' ', size) : state.advance(codepoint, size);
    }
    return std::max(widest, line) / state.scale;
}

void Canvas::end(const std::string& capturePPM) {
    if (!capturePPM.empty()) impl->pendingCapture = capturePPM;
    if (impl->presentFrame(impl->pendingCapture)) impl->pendingCapture.clear();
}

std::string Canvas::device() const { return impl->properties.deviceName; }

} // namespace studio

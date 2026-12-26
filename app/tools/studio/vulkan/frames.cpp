// Headless Vulkan 1.0 runner. One coherent readback buffer, one dispatch per frame.
#include <vulkan/vulkan.h>
#include <charconv>
#include <cmath>
#include <numbers>
#include <cstdio>
#include <fstream>
#include <functional>
#include <stdexcept>
#include <string>
#include <string_view>
#include <vector>

struct Frame {
    int32_t w, h, frame, mode;
    float fps;
    int32_t samples;
    int32_t camera;
    float swingPhase, swingRate, orbitPhase;
};
static_assert(sizeof(Frame)==40);

double tempo(std::string_view s) {
    double value;
    auto end=s.data()+s.size();
    auto [p, ec]=std::from_chars(s.data(),end,value);
    if(ec!=std::errc{} || p!=end || !(value>=.25 && value<=4.))
        throw std::runtime_error("Invalid motion tempo");
    return value;
}

int number(std::string_view s, int low, int high) {
    int value;
    auto end=s.data()+s.size();
    auto [p, ec]=std::from_chars(s.data(),end,value);
    if(ec!=std::errc{} || p!=end || value<low || value>high)
        throw std::runtime_error("Invalid frame argument");
    return value;
}

void check(VkResult result) {
    if(result!=VK_SUCCESS) throw std::runtime_error("Vulkan error "+std::to_string(result));
}

struct Resources {
    std::vector<std::function<void()>> release;
    ~Resources() { for(auto i=release.rbegin(); i!=release.rend(); ++i) (*i)(); }
};

struct Target { VkPhysicalDevice gpu; uint32_t family; };
Target choose(VkInstance instance, VkDeviceSize bytes) {
    uint32_t count=0;
    check(vkEnumeratePhysicalDevices(instance,&count,nullptr));
    std::vector<VkPhysicalDevice> devices(count);
    check(vkEnumeratePhysicalDevices(instance,&count,devices.data()));
    Target best{};
    int rank=0;
    for(auto gpu:devices) {
        VkPhysicalDeviceProperties props;
        vkGetPhysicalDeviceProperties(gpu,&props);
        if(bytes>props.limits.maxStorageBufferRange) continue;
        int score=props.deviceType==VK_PHYSICAL_DEVICE_TYPE_DISCRETE_GPU ? 3 :
                  props.deviceType==VK_PHYSICAL_DEVICE_TYPE_CPU ? 1 : 2;
        uint32_t n=0;
        vkGetPhysicalDeviceQueueFamilyProperties(gpu,&n,nullptr);
        std::vector<VkQueueFamilyProperties> families(n);
        vkGetPhysicalDeviceQueueFamilyProperties(gpu,&n,families.data());
        for(uint32_t i=0;i<n;++i) if(score>rank && (families[i].queueFlags&VK_QUEUE_COMPUTE_BIT)) {
            best={gpu,i};
            rank=score;
        }
    }
    if(!rank) throw std::runtime_error("No Vulkan compute device for this image size");
    return best;
}

int main(int argc, char** argv) try {
    if(argc!=9 && argc!=11) throw std::runtime_error("frames scene.spv width height fps first count mode samples [camera tempo]");
    Frame f{number(argv[2],1,8192),number(argv[3],1,8192),number(argv[5],0,10000000),
            number(argv[7],0,2147483647),float(number(argv[4],1,240)),number(argv[8],1,64),
            argc==11 ? number(argv[9],0,2) : 0,0,0,0};
    // Pendulum length 75 cm, peak angle 0.82 radians, finite amplitude correction.
    const double rate=std::sqrt(9.81/.75)*(1.-.82*.82/16.)*(argc==11 ? tempo(argv[10]) : 1.);
    f.swingRate=float(rate);
    int count=number(argv[6],1,1000000);
    VkDeviceSize bytes=4ull*f.w*f.h;
    std::ifstream input(argv[1],std::ios::binary|std::ios::ate);
    auto size=std::streamoff(input.tellg());
    if(size<20 || size%4 || size>16*1024*1024) throw std::runtime_error("Invalid shader size");
    std::vector<uint32_t> code(size/4);
    if(!input.seekg(0).read(reinterpret_cast<char*>(code.data()),size)) throw std::runtime_error("Shader read failed");

    Resources resources;
    auto& cleanup=resources.release;
    VkInstanceCreateInfo info{VK_STRUCTURE_TYPE_INSTANCE_CREATE_INFO};
    VkInstance instance;
    check(vkCreateInstance(&info,nullptr,&instance));
    cleanup.emplace_back([=]{vkDestroyInstance(instance,nullptr);});
    auto [gpu,family]=choose(instance,bytes);
    VkPhysicalDeviceProperties props;
    vkGetPhysicalDeviceProperties(gpu,&props);
    std::fprintf(stderr,"Vulkan · %s\n",props.deviceName);

    float priority=1;
    VkDeviceQueueCreateInfo familyInfo{VK_STRUCTURE_TYPE_DEVICE_QUEUE_CREATE_INFO,nullptr,0,family,1,&priority};
    VkDeviceCreateInfo deviceInfo{VK_STRUCTURE_TYPE_DEVICE_CREATE_INFO,nullptr,0,1,&familyInfo};
    VkDevice device;
    check(vkCreateDevice(gpu,&deviceInfo,nullptr,&device));
    cleanup.emplace_back([=]{vkDestroyDevice(device,nullptr);});
    VkQueue queue;
    vkGetDeviceQueue(device,family,0,&queue);

    VkBufferCreateInfo bufferInfo{VK_STRUCTURE_TYPE_BUFFER_CREATE_INFO,nullptr,0,bytes,VK_BUFFER_USAGE_STORAGE_BUFFER_BIT};
    VkBuffer buffer;
    check(vkCreateBuffer(device,&bufferInfo,nullptr,&buffer));
    cleanup.emplace_back([=]{vkDestroyBuffer(device,buffer,nullptr);});
    VkMemoryRequirements req;
    vkGetBufferMemoryRequirements(device,buffer,&req);
    VkPhysicalDeviceMemoryProperties memory;
    vkGetPhysicalDeviceMemoryProperties(gpu,&memory);
    constexpr auto flags=VK_MEMORY_PROPERTY_HOST_VISIBLE_BIT|VK_MEMORY_PROPERTY_HOST_COHERENT_BIT;
    uint32_t type=0;
    while(type<memory.memoryTypeCount && (!(req.memoryTypeBits&(1u<<type)) ||
          (memory.memoryTypes[type].propertyFlags&flags)!=flags)) ++type;
    if(type==memory.memoryTypeCount) throw std::runtime_error("No coherent Vulkan readback memory");
    VkMemoryAllocateInfo alloc{VK_STRUCTURE_TYPE_MEMORY_ALLOCATE_INFO,nullptr,req.size,type};
    VkDeviceMemory storage;
    check(vkAllocateMemory(device,&alloc,nullptr,&storage));
    cleanup.emplace_back([=]{vkFreeMemory(device,storage,nullptr);});
    check(vkBindBufferMemory(device,buffer,storage,0));
    void* pixels;
    check(vkMapMemory(device,storage,0,bytes,0,&pixels));
    cleanup.emplace_back([=]{vkUnmapMemory(device,storage);});

    VkDescriptorSetLayoutBinding binding{0,VK_DESCRIPTOR_TYPE_STORAGE_BUFFER,1,VK_SHADER_STAGE_COMPUTE_BIT};
    VkDescriptorSetLayoutCreateInfo layoutInfo{VK_STRUCTURE_TYPE_DESCRIPTOR_SET_LAYOUT_CREATE_INFO,nullptr,0,1,&binding};
    VkDescriptorSetLayout layout;
    check(vkCreateDescriptorSetLayout(device,&layoutInfo,nullptr,&layout));
    cleanup.emplace_back([=]{vkDestroyDescriptorSetLayout(device,layout,nullptr);});
    VkDescriptorPoolSize poolSize{binding.descriptorType,1};
    VkDescriptorPoolCreateInfo poolInfo{VK_STRUCTURE_TYPE_DESCRIPTOR_POOL_CREATE_INFO,nullptr,0,1,1,&poolSize};
    VkDescriptorPool pool;
    check(vkCreateDescriptorPool(device,&poolInfo,nullptr,&pool));
    cleanup.emplace_back([=]{vkDestroyDescriptorPool(device,pool,nullptr);});
    VkDescriptorSetAllocateInfo setInfo{VK_STRUCTURE_TYPE_DESCRIPTOR_SET_ALLOCATE_INFO,nullptr,pool,1,&layout};
    VkDescriptorSet set;
    check(vkAllocateDescriptorSets(device,&setInfo,&set));
    VkDescriptorBufferInfo range{buffer,0,bytes};
    VkWriteDescriptorSet write{VK_STRUCTURE_TYPE_WRITE_DESCRIPTOR_SET,nullptr,set,0,0,1,binding.descriptorType,nullptr,&range};
    vkUpdateDescriptorSets(device,1,&write,0,nullptr);

    VkPushConstantRange constants{VK_SHADER_STAGE_COMPUTE_BIT,0,sizeof(Frame)};
    VkPipelineLayoutCreateInfo pipelineLayoutInfo{VK_STRUCTURE_TYPE_PIPELINE_LAYOUT_CREATE_INFO,nullptr,0,1,&layout,1,&constants};
    VkPipelineLayout pipelineLayout;
    check(vkCreatePipelineLayout(device,&pipelineLayoutInfo,nullptr,&pipelineLayout));
    cleanup.emplace_back([=]{vkDestroyPipelineLayout(device,pipelineLayout,nullptr);});
    VkShaderModuleCreateInfo shaderInfo{VK_STRUCTURE_TYPE_SHADER_MODULE_CREATE_INFO,nullptr,0,size_t(size),code.data()};
    VkShaderModule shader;
    check(vkCreateShaderModule(device,&shaderInfo,nullptr,&shader));
    cleanup.emplace_back([=]{vkDestroyShaderModule(device,shader,nullptr);});
    VkPipelineShaderStageCreateInfo stage{VK_STRUCTURE_TYPE_PIPELINE_SHADER_STAGE_CREATE_INFO,nullptr,0,VK_SHADER_STAGE_COMPUTE_BIT,shader,"main"};
    VkComputePipelineCreateInfo pipelineInfo{VK_STRUCTURE_TYPE_COMPUTE_PIPELINE_CREATE_INFO,nullptr,0,stage,pipelineLayout};
    VkPipeline pipeline;
    check(vkCreateComputePipelines(device,VK_NULL_HANDLE,1,&pipelineInfo,nullptr,&pipeline));
    cleanup.emplace_back([=]{vkDestroyPipeline(device,pipeline,nullptr);});

    VkCommandPoolCreateInfo commands{VK_STRUCTURE_TYPE_COMMAND_POOL_CREATE_INFO,nullptr,VK_COMMAND_POOL_CREATE_RESET_COMMAND_BUFFER_BIT,family};
    VkCommandPool commandPool;
    check(vkCreateCommandPool(device,&commands,nullptr,&commandPool));
    cleanup.emplace_back([=]{vkDestroyCommandPool(device,commandPool,nullptr);});
    VkCommandBufferAllocateInfo request{VK_STRUCTURE_TYPE_COMMAND_BUFFER_ALLOCATE_INFO,nullptr,commandPool,VK_COMMAND_BUFFER_LEVEL_PRIMARY,1};
    VkCommandBuffer cmd;
    check(vkAllocateCommandBuffers(device,&request,&cmd));
    VkCommandBufferBeginInfo begin{VK_STRUCTURE_TYPE_COMMAND_BUFFER_BEGIN_INFO};
    VkMemoryBarrier barrier{VK_STRUCTURE_TYPE_MEMORY_BARRIER,nullptr,VK_ACCESS_SHADER_WRITE_BIT,VK_ACCESS_HOST_READ_BIT};
    VkSubmitInfo submit{VK_STRUCTURE_TYPE_SUBMIT_INFO,nullptr,0,nullptr,nullptr,1,&cmd};
    for(int i=0;i<count;++i,++f.frame) {
        // Retain subframe motion even when the frame index approaches ten million.
        const double seconds=double(f.frame)/f.fps;
        f.swingPhase=float(std::remainder(rate*seconds,2*std::numbers::pi));
        f.orbitPhase=float(std::remainder(1.05*seconds-.96,2*std::numbers::pi));
        check(vkBeginCommandBuffer(cmd,&begin));
        vkCmdBindPipeline(cmd,VK_PIPELINE_BIND_POINT_COMPUTE,pipeline);
        vkCmdBindDescriptorSets(cmd,VK_PIPELINE_BIND_POINT_COMPUTE,pipelineLayout,0,1,&set,0,nullptr);
        vkCmdPushConstants(cmd,pipelineLayout,constants.stageFlags,0,sizeof(f),&f);
        vkCmdDispatch(cmd,(f.w+7)/8,(f.h+7)/8,1);
        vkCmdPipelineBarrier(cmd,VK_PIPELINE_STAGE_COMPUTE_SHADER_BIT,VK_PIPELINE_STAGE_HOST_BIT,0,1,&barrier,0,nullptr,0,nullptr);
        check(vkEndCommandBuffer(cmd));
        check(vkQueueSubmit(queue,1,&submit,VK_NULL_HANDLE));
        check(vkQueueWaitIdle(queue));
        if(std::fwrite(pixels,1,bytes,stdout)!=bytes) throw std::runtime_error("Frame write failed");
    }
    return std::fflush(stdout)==0 ? 0 : 1;
} catch(const std::exception& e) {
    std::fprintf(stderr,"%s\n",e.what());
    return 1;
}

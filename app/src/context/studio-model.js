import { spawn } from "node:child_process"

// Import geometry only. Studio supplies the camera, lights and material. A
// saved scene's render settings, scripts and compositor are never used.
const scene = String.raw`
import bpy, math, sys, os
from mathutils import Vector, Matrix
ext, w, h, angle = sys.argv[-4:]
path = "/input/model." + ext
bpy.ops.wm.read_factory_settings(use_empty=True)
if ext == "blend":
    with bpy.data.libraries.load(path, link=False) as (src, dst):
        dst.objects = src.objects
    for obj in dst.objects:
        if obj:
            bpy.context.collection.objects.link(obj)
elif ext in ("gltf", "glb"):
    bpy.ops.import_scene.gltf(filepath=path)
elif ext == "fbx":
    bpy.ops.import_scene.fbx(filepath=path, use_anim=False)
else:
    getattr(bpy.ops.wm, ext + "_import")(filepath=path)

bpy.context.view_layer.update()
meshes = [(o.data, o.matrix_world.copy()) for o in bpy.context.scene.objects
          if o.type == "MESH" and len(o.data.polygons)]
if not meshes:
    raise ValueError("No visible mesh")
for obj in list(bpy.data.objects):
    bpy.data.objects.remove(obj, do_unlink=True)

s = bpy.context.scene
def add(data):
    obj = bpy.data.objects.new("Studio", data)
    s.collection.objects.link(obj)
    return obj

models = []
for mesh, transform in meshes:
    mesh.materials.clear()
    obj = add(mesh)
    obj.matrix_world = transform
    models.append(obj)
bpy.context.view_layer.update()
bounds = [obj.matrix_world @ Vector(corner) for obj in models for corner in obj.bound_box]
lo = Vector(map(min, zip(*bounds)))
hi = Vector(map(max, zip(*bounds)))
scale = 2.0 / max(hi-lo)
origin = (hi + lo) * 0.5
normalize = Matrix.Scale(scale, 4) @ Matrix.Translation(-origin)
for obj in models:
    obj.matrix_world = normalize @ obj.matrix_world

cam = s.camera = add(bpy.data.cameras.new("Orbit"))
phi = math.radians(32 + int(angle))
cam.location = Vector((math.sin(phi), -math.cos(phi), .47)).normalized() * 6
cam.rotation_euler = (-cam.location).to_track_quat("-Z","Y").to_euler()
cam.data.type = "ORTHO"
view = cam.rotation_euler.to_matrix().transposed()
corners = [view @ (normalize @ p) for p in bounds]
cam.data.ortho_scale = 2.22 * max(max(abs(p.x), abs(p.y)*int(w)/int(h)) for p in corners)
s.world = bpy.data.worlds.new("Slate")
s.world.color = (.009, .018, .035)
mat = bpy.data.materials.new("Porcelain")
mat.diffuse_color = (.32,.6,.7,1)
s.view_layers[0].material_override = mat
for position, watts, color in [((-3,-4,5),550,(1,.9,.77)), ((2,4,3),650,(.58,.85,1)), ((4,-2,1),170,(.7,.8,1))]:
    lamp = add(bpy.data.lights.new("Softbox","AREA"))
    lamp.location = view.transposed() @ Vector(position)
    lamp.rotation_euler = (-lamp.location).to_track_quat("-Z","Y").to_euler()
    lamp.data.energy, lamp.data.color, lamp.data.size = watts, color, 3

s.render.engine = "CYCLES"
s.cycles.samples = 2
s.cycles.max_bounces = 1
s.cycles.use_denoising = False
s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage = int(w), int(h), 100
s.render.image_settings.file_format = "TARGA_RAW"
s.render.image_settings.color_mode = "RGBA"
s.render.filepath = "/tmp/p.tga"
bpy.ops.render.render(write_still=True)
with open(s.render.filepath, "rb") as image:
    image.seek(18)
    data = image.read(int(w)*int(h)*4)
sys.stdout.buffer.write(b"\0STUDIO-RGBA\0"+data)
sys.stdout.buffer.flush()
`

const marker=Buffer.from("\0STUDIO-RGBA\0")
const runtime=["/usr/bin/blender","/usr/bin/prlimit","/usr/lib","/usr/share/blender","/usr/share/ocio",
  "/opt/rocm/lib","/opt/intel/oneapi/compiler/latest/lib","/opt/cuda/lib64","/etc/ld.so.cache"]

export async function renderModel({handle,extension,width,height,angle=0,signal}) {
  signal?.throwIfAborted()
  if(!["obj","stl","ply","gltf","glb","fbx","blend"].includes(extension) ||
     ![544,1632].includes(width) || height!==width*9/16 || !Number.isInteger(angle))throw Error("Invalid model request")
  const size=width*height*4
  // Only the already validated descriptor is mounted. No project directory,
  // user configuration, display server, graphics device or external network.
  const args=["--unshare-all","--new-session","--die-with-parent","--clearenv",
    ...runtime.flatMap(p=>["--ro-bind-try",p,p]),
    "--symlink","usr/lib","/lib","--symlink","usr/lib","/lib64","--proc","/proc","--dev","/dev",
    "--size","67108864","--tmpfs","/tmp","--chdir","/tmp",
    "--setenv","HOME","/tmp","--setenv","PATH","/usr/bin","--setenv","LANG","C.UTF-8",
    "--setenv","OPENBLAS_NUM_THREADS","1","--ro-bind-fd","3","/input/model."+extension,
    "/usr/bin/prlimit","--as=6442450944","--cpu=30","--fsize=67108864","--",
    "/usr/bin/blender","-b","-t","2","-noaudio","--factory-startup","--disable-autoexec",
    "--python-exit-code","1","--python-expr",scene,"--",extension,String(width),String(height),String(angle)]
  return new Promise((resolve,reject)=>{
    const child=spawn("/usr/bin/bwrap",args,{env:{},cwd:"/",stdio:["ignore","pipe","ignore",handle.fd],
      timeout:30000,killSignal:"SIGKILL",signal})
    const parts=[]
    let length=0
    child.stdout.on("data",chunk=>{
      length+=chunk.length
      if(length>size+1024*1024)child.kill("SIGKILL")
      else parts.push(chunk)
    })
    child.on("error",reject)
    child.on("close",code=>{
      const bytes=Buffer.concat(parts)
      const start=bytes.indexOf(marker)
      if(code!==0 || start<0 || bytes.length<start+marker.length+size)return reject(Error("Model unavailable"))
      // Blender's uncompressed Targa pixels start at bottom left in BGRA.
      const out=Buffer.allocUnsafe(size)
      for(let y=0;y<height;y++) {
        let i=start+marker.length+(height-1-y)*width*4
        for(let x=0,j=y*width*4;x<width;x++,i+=4,j+=4) {
          out[j]=bytes[i+2];out[j+1]=bytes[i+1];out[j+2]=bytes[i];out[j+3]=255
        }
      }
      resolve(out)
    })
  })
}

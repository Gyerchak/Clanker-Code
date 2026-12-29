import test from "node:test"
import assert from "node:assert/strict"
import {execFileSync,spawnSync} from "node:child_process"
import {mkdtempSync,readFileSync,rmSync} from "node:fs"
import {join} from "node:path"
import {tmpdir} from "node:os"
import {toolRoot} from "../tools/catalog.mjs"

test("map projects a local DEM, labels the transect and exports aligned GIS data",t=>{
  const cwd=mkdtempSync(join(tmpdir(),"studio-map-"))
  t.after(()=>rmSync(cwd,{recursive:true,force:true}))
  const py=process.env.CLANKER_PYTHON||"python3"
  const opts={cwd,stdio:"pipe",encoding:"utf8"}
  const requirements="from osgeo import gdal,ogr,osr; import numpy as np; from scipy.ndimage import gaussian_filter; from PIL import Image,ImageFont; ImageFont.truetype('DejaVuSans.ttf',20); gdal.UseExceptions()"
  if(spawnSync(py,["-c",requirements],opts).status!==0)return t.skip("Needs GDAL Python, NumPy, SciPy, Pillow and DejaVu")
  const python=script=>execFileSync(py,["-c",requirements+"\n"+script],opts)
  python(`
ds=gdal.GetDriverByName("GTiff").Create("slope.tif",100,100,1,gdal.GDT_Float32)
s=osr.SpatialReference()
s.ImportFromEPSG(4326)
ds.SetProjection(s.ExportToWkt())
ds.SetGeoTransform((2.9,.002,0,.1,0,-.002))
ds.GetRasterBand(1).WriteArray(np.tile(np.arange(100)*5,(100,1)))
ds=None
`)
  const run=(...args)=>execFileSync(process.execPath,[join(toolRoot,"studio.mjs"),"map","slope.tif","--center","3","0","--title","Synthetic",...args],opts)
  run("--km","10","--out","atlas")
  const report=JSON.parse(readFileSync(join(cwd,"atlas/map.json")))
  assert.equal(report.epsg,32631)
  assert.equal(report.detail_width_km,2.5)
  assert.ok(report.contours>0)
  assert.ok(report.legend_m.every((v,i,s)=>!i||v>s[i-1]))
  python(`
a=gdal.Open("atlas/height.tif")
b=gdal.Open("atlas/relief.tif")
assert a.GetGeoTransform()==b.GetGeoTransform()
assert a.GetSpatialRef().IsSame(b.GetSpatialRef())
assert a.RasterCount==1 and b.RasterCount==3
c=ogr.Open("atlas/contours.gpkg")
assert c.GetLayer(0).GetFeatureCount()>0
profile=np.loadtxt("atlas/profile.csv",delimiter=",",skiprows=1)
assert profile.shape==(2400,3) and np.all(np.diff(profile[:,2])>0)
assert np.allclose(profile[:,2],a.ReadAsArray()[1200],atol=.001)
assert Image.open("atlas/sheet.png").size==(3400,2970)
`)
  assert.throws(()=>run("--km","10","--out","atlas"),/fresh output/)
  assert.throws(()=>run("--km","100","--out","large"),/coverage/)
})

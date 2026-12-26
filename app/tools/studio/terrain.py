"""Build a print sheet and GIS layers from a bounded local elevation window."""
import argparse
import json
import math
import os
from pathlib import Path
import re

import numpy as np
from osgeo import gdal, ogr, osr
from scipy.ndimage import gaussian_filter
from PIL import Image, ImageDraw, ImageFont

gdal.UseExceptions()
ogr.UseExceptions()
gdal.SetConfigOption("GDAL_PAM_ENABLED", "NO")
gdal.SetConfigOption("GDAL_VRT_ENABLE_PYTHON", "NO")
gdal.SetConfigOption("GDAL_DISABLE_READDIR_ON_OPEN", "EMPTY_DIR")
os.environ["PROJ_NETWORK"] = "OFF"

paper = "#f6f3e9"
ink = "#142f37"
muted = "#505f5c"
accent = "#ad4323"
line = "#a9b5ae"
palette = np.array([[30,101,103],[77,141,123],[147,174,124],[204,202,139],
                    [239,213,147],[216,159,92],[171,97,62],[255,238,205]],dtype=np.float32)


def project(lon,lat):
    if not (-180 <= lon <= 180 and -80 <= lat <= 84):
        raise ValueError("Choose a WGS84 point within UTM coverage.")
    zone = min(60,math.floor((lon+180)/6)+1)
    epsg = (32600 if lat >= 0 else 32700) + zone
    source,target = osr.SpatialReference(),osr.SpatialReference()
    source.ImportFromEPSG(4326)
    target.ImportFromEPSG(epsg)
    source.SetAxisMappingStrategy(osr.OAMS_TRADITIONAL_GIS_ORDER)
    return epsg,osr.CoordinateTransformation(source,target)


def raster(ds,epsg,x,y,span,n):
    half=span/2
    warp=gdal.Warp("",ds,format="MEM",dstSRS=f"EPSG:{epsg}",outputType=gdal.GDT_Float32,
                   outputBounds=(x-half,y-half,x+half,y+half),width=n,height=n,
                   dstNodata=float("nan"),resampleAlg="bilinear",warpMemoryLimit=96)
    band=warp.GetRasterBand(1)
    h=band.ReadAsArray()
    if not np.isfinite(h).all():
        raise ValueError("Missing coverage or no-data in the crop. Reduce --km or shift --center.")
    return h,warp


def tint(h,stops):
    rgb = np.empty(h.shape+(3,),dtype=np.float32)
    for i in range(3):
        rgb[...,i]=np.interp(h,stops,palette[:,i])
    return rgb


def paint(h,res,stops,interval):
    # Gradients use ground metres. A broad fill keeps the lee slopes legible.
    illumination=np.zeros_like(h)
    for radius,weight in [(1.2,.46),(4.5,.34),(15,.20)]:
        row,col=np.gradient(gaussian_filter(h,radius),res)
        slope=np.hypot(row,col)
        nw=(col+row)*.7071
        ne=(row-col)*.7071
        strength=2.8+radius*.24
        intensity=(.72+strength*(.76*nw+.24*ne))/np.sqrt(1+(strength*slope)**2)
        illumination+=weight*(intensity-.72)
    rgb=tint(h,stops)
    rgb*=np.clip(1+.82*illumination,.38,1.34)[...,None]
    smooth=gaussian_filter(h,2)
    dx,dy=np.gradient(smooth)
    dist=np.abs((smooth+interval/2)%interval-interval/2)
    stroke=np.exp(-.5*(dist/np.maximum(np.hypot(dx,dy),.01)/.68)**2)
    rgb*=1-.22*stroke[...,None]
    return np.clip(rgb,0,255).astype(np.uint8),smooth


def export_layers(out,rgb,smoothed,warp,interval):
    n=len(rgb)
    target=gdal.GetDriverByName("GTiff").Create(str(out/"relief.tif"),n,n,3,gdal.GDT_Byte,
        options=["TILED=YES","COMPRESS=DEFLATE","PHOTOMETRIC=RGB"])
    target.SetGeoTransform(warp.GetGeoTransform())
    target.SetProjection(warp.GetProjection())
    for i in range(3):
        target.GetRasterBand(i+1).WriteArray(rgb[...,i])
    target.BuildOverviews("AVERAGE",[2,4,8])
    target.FlushCache()
    target=None
    heights=gdal.GetDriverByName("GTiff").CreateCopy(str(out/"height.tif"),warp,
        options=["TILED=YES","COMPRESS=DEFLATE","PREDICTOR=3"])
    heights.GetRasterBand(1).SetUnitType("m")
    heights=None
    warp.GetRasterBand(1).WriteArray(smoothed)
    gpkg=ogr.GetDriverByName("GPKG").CreateDataSource(str(out/"contours.gpkg"))
    curves=gpkg.CreateLayer("contours",warp.GetSpatialRef(),ogr.wkbLineString)
    curves.CreateField(ogr.FieldDefn("elevation_m",ogr.OFTReal))
    gdal.ContourGenerate(warp.GetRasterBand(1),interval,0,[],0,0,curves,-1,0)
    return curves.GetFeatureCount()


def nice(value):
    power=10**math.floor(math.log10(value))
    return max(a*power for a in (1,2,5) if a*power<=value)


def sheet(args,main,detail,h,stops,x,y,dx,dy,epsg):
    board=Image.new("RGB",(3400,2970),paper)
    pen=ImageDraw.Draw(board)
    fonts={}
    def text(a,b,caption,size=32,color=ink,anchor="la",face="sans",limit=None):
        family={"bold":"DejaVuSans-Bold.ttf","sans":"DejaVuSans.ttf","serif":"DejaVuSerif.ttf","mono":"DejaVuSansMono.ttf"}[face]
        while True:
            if (family,size) not in fonts:
                fonts[(family,size)]=ImageFont.truetype(family,size)
            font=fonts[(family,size)]
            if not limit or pen.textlength(caption,font=font)<=limit or size<=16:
                break
            size-=2
        pen.text((a,b),caption,fill=color,font=font,anchor=anchor)
    def rule(x0,y0,x1,y1,color=line,width=2):
        pen.line((x0,y0,x1,y1),color,width)
    def scale(a,b,km,px):
        length=nice(km/4)
        width=round(length*px/km)
        for i in range(4):
            pen.rectangle((a+i*width/4,b,a+(i+1)*width/4,b+15),fill=ink if i%2==0 else paper,outline=ink,width=2)
        text(a,b+25,"0",24)
        text(a+width,b+25,f"{length:g} km",24,anchor="ma")
    # Header
    text(110,72,"T E R R A I N    /    S U R F A C E   E L E V A T I O N",29,accent,face="bold")
    text(102,125,args.title,120,face="serif",limit=2210)
    lon,lat=args.center
    text(3290,80,f"{abs(lat):.4f}° {'N' if lat>=0 else 'S'}    {abs(lon):.4f}° {'E' if lon>=0 else 'W'}",40,ink,"ra","mono")
    text(3290,155,f"UTM {epsg%100}{'N' if lat>=0 else 'S'}    /    EPSG {epsg}",30,muted,"ra")
    rule(110,270,3290,270,ink,4)
    left,top,n=110,350,2400
    board.paste(Image.fromarray(main),(left,top))
    pen.rectangle((left,top,left+n,top+n),outline=ink,width=3)
    span=args.km*1000
    step=nice(args.km/5)*1000
    # UTM ticks and small interior crosses avoid grid lines obscuring ridges.
    xpos,ypos=[],[]
    for center,axis,locations in ((x,0,xpos),(y,1,ypos)):
        lo,hi=center-span/2,center+span/2
        for tick in np.arange(math.ceil(lo/step)*step,hi,step):
            f=(tick-lo)/span
            if not .028<f<.972:
                continue
            label=f"{tick/1000:g}"
            if axis==0:
                u=left+round(n*f)
                locations.append(u)
                rule(u,top-12,u,top,ink)
                text(u,top-26,label,24,muted,"ms","mono")
            else:
                v=top+round(n*(1-f))
                locations.append(v)
                rule(left-12,v,left,v,ink)
                text(left-21,v,label,23,muted,"rm","mono",82)
    for u in xpos:
        for v in ypos:
            rule(u-7,v,u+7,v,ink)
            rule(u,v-7,u,v+7,ink)
    # Location of the detail frame and the west-to-east transect.
    u=left+n*(.5+(dx-x)/span)
    v=top+n*(.5-(dy-y)/span)
    for color,width in [(paper,9),(ink,4)]:
        pen.rectangle((u-300,v-300,u+300,v+300),outline=color,width=width)
    pen.rectangle((u-300,v-300,u-224,v-249),fill=ink)
    text(u-262,v-275,"02",26,paper,"mm","bold")
    for a in range(left,left+n,32):
        rule(a,top+1200,a+16,top+1200,paper,5)
        rule(a,top+1200,a+16,top+1200,ink,2)
    for a,label in [(left+28,"A"),(left+n-28,"B")]:
        pen.ellipse((a-26,top+1174,a+26,top+1226),fill=ink,outline=paper,width=2)
        text(a,top+1200,label,25,paper,"mm","bold")
    scale(left,top+n+37,args.km,n)
    text(left+n,top+n+40,f"Grid north ↑    ·    UTM ticks in km    ·    {args.km:g} × {args.km:g} km",30,muted,"ra")
    # Marginal information
    a,b,w=2620,3290,670
    def heading(y0,label):
        text(a,y0,label,32,accent,face="bold")
        rule(a,y0+64,b,y0+64)
    heading(340,"01   /   Elevation")
    ramp=np.linspace(stops[0],stops[-1],w,dtype=np.float32)
    board.paste(Image.fromarray(np.tile(tint(ramp,stops).astype(np.uint8),(65,1,1))),(a,455))
    for j in range(5):
        xx=a+j*w/4
        rule(xx,520,xx,536,ink)
        text(xx,548,f"{stops[0]+j*(stops[-1]-stops[0])/4:g}",26,ink,"ma","mono")
    text(a,626,"Surface height in metres",32)
    text(a,685,f"Contour interval    {args.interval:g} m",30,muted)
    text(a,738,"Relief lit from the northwest",30,muted)
    heading(865,"02   /   Detail")
    board.paste(Image.fromarray(detail),(a,980))
    pen.rectangle((a,980,b,1650),outline=ink,width=2)
    scale(a,1690,args.km/4,w)
    text(b,1690,f"{args.km/4:g} km across",28,muted,"ra")
    heading(1860,"03   /   Profile A–B")
    row=h[n//2]
    base=2350
    height=305
    spacing=nice(max(1.,float(np.ptp(row))/2))
    floor=math.floor(float(row.min())/spacing)*spacing
    ceiling=math.ceil(float(row.max())/spacing)*spacing
    if ceiling==floor:
        ceiling+=spacing
    west=a+112
    for j in range(3):
        yy=base-height*j/2
        rule(west,yy,b,yy)
        text(west-12,yy,f"{floor+j*(ceiling-floor)/2:g} m",24,muted,"rm","mono",100)
    profile=[(west+i*(b-west)/(n-1),base-(float(m)-floor)/(ceiling-floor)*height) for i,m in enumerate(row)]
    pen.polygon([(west,base),*profile,(b,base)],fill="#79a797")
    pen.line(profile,fill=ink,width=3)
    text(west,2375,"A   /   West",26,ink,face="bold")
    text(b,2375,"East   /   B",26,ink,"ra","bold")
    text(a,2480,f"{args.km:g} km at the sheet midpoint",30)
    text(a,2535,"Vertical scale exaggerated",30,muted)
    text(a,2660,"Sheet range",28,muted)
    text(a,2704,f"{h.min():.0f}–{h.max():.0f} m",48,ink,face="serif")
    rule(110,2880,3290,2880,ink,3)
    text(110,2903,args.credit,25,muted,limit=3180)
    return board


def main():
    parser=argparse.ArgumentParser(description="Create shaded relief, contours and a print sheet from a local metre-height DEM.")
    parser.add_argument("source",type=Path)
    parser.add_argument("--center",type=float,nargs=2,metavar=("LON","LAT"),required=True)
    parser.add_argument("--detail",type=float,nargs=2,metavar=("LON","LAT"))
    parser.add_argument("--km",type=float,required=True,help="Projected sheet width in km")
    parser.add_argument("--interval",type=float,default=50,help="Contour interval in metres")
    parser.add_argument("--title",required=True)
    parser.add_argument("--credit",default="Local elevation model")
    parser.add_argument("--out",type=Path,required=True)
    args=parser.parse_args()
    if args.out.exists():
        parser.error("Choose a fresh output directory")
    if not .5<=args.km<=400 or not 1<=args.interval<=5000:
        parser.error("Choose 0.5–400 km and contour intervals of 1–5000 m")
    if not args.title.strip() or len(args.title)>64 or len(args.credit)>300 or not (args.title+args.credit).isprintable():
        parser.error("Use a single-line title up to 64 characters and credit up to 300 characters")
    if not args.source.is_file() or args.source.suffix.lower() not in {".tif",".tiff",".vrt"}:
        parser.error("Use a local GeoTIFF or trusted local VRT")
    if args.source.suffix.lower()==".vrt":
        data=args.source.read_bytes()
        if re.search(rb"(?i)(://|/vsi|<!doctype|<pixelFunction|<SourceFilename[^>]*>\s*//)",data):
            parser.error("Use a local VRT with regular raster sources")
    source=gdal.OpenEx(str(args.source.resolve()),gdal.OF_RASTER,allowed_drivers=["VRT","GTiff"])
    if source.RasterCount!=1 or not source.GetProjection():
        parser.error("Use a georeferenced single-band elevation raster in metres")
    epsg,transform=project(*args.center)
    x,y,_=transform.TransformPoint(*args.center)
    dx,dy,_=transform.TransformPoint(*(args.detail or args.center))
    if max(abs(x-dx),abs(y-dy))>args.km*375:
        parser.error("Keep the full detail square within the main sheet")
    n=2400
    span=args.km*1000
    h,warp=raster(source,epsg,x,y,span,n)
    fine,_=raster(source,epsg,dx,dy,span/4,670)
    low,high=float(h.min()),float(h.max())
    if high-low<=0 or (high-low)/args.interval>500:
        parser.error("Check the raster's no-data values, height units and contour interval")
    unit=nice((high-low)/5)
    lower=math.floor(low/unit)*unit
    upper=math.ceil(high/unit)*unit
    stops=np.quantile(h,[0,.12,.33,.52,.70,.85,.96,1])
    stops[0],stops[-1]=lower,upper
    stops=stops*.60+np.linspace(lower,upper,len(stops))*.40
    rgb,smoothed=paint(h,span/n,stops,args.interval)
    inset,_=paint(fine,span/4/670,stops,args.interval)
    board=sheet(args,rgb,inset,h,stops,x,y,dx,dy,epsg)
    args.out.mkdir(mode=0o700)
    count=export_layers(args.out,rgb,smoothed,warp,args.interval)
    board.save(args.out/"sheet.png",dpi=(300,300))
    distances=(np.arange(n)+.5)*span/n
    np.savetxt(args.out/"profile.csv",np.column_stack((distances,x-span/2+distances,h[n//2])),
               header="distance_m,easting_m,elevation_m",comments="",delimiter=",",fmt="%.3f")
    receipt=dict(source=str(args.source.resolve()),title=args.title,credit=args.credit,
        center_lon_lat=args.center,detail_lon_lat=args.detail or args.center,epsg=epsg,
        width_km=args.km,grid_spacing_m=span/n,detail_width_km=args.km/4,
        profile_northing_m=y-span/(2*n),
        range_m=[low,high],contour_interval_m=args.interval,contours=count,
        legend_m=stops.tolist(),palette_rgb=palette.astype(int).tolist(),
        method="Bilinear UTM warp, three Gaussian scales, northwest key and northeast fill. Contours use a two-pixel Gaussian. Profile follows central grid row.")
    (args.out/"map.json").write_text(json.dumps(receipt,indent=2)+"\n")
    print(args.out.resolve())


if __name__=="__main__":
    main()

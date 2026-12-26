---
title: Terrain maps and shaded relief
summary: Project a local elevation grid and export a map and GIS layers
category: Image and design
medium: image
tools: node python3 gdalinfo
optional: qgis ogrinfo
example: node studio.mjs map heights.tif --center 12.5 46.5 --km 40 --title Foothills --out Atlas01
technical: reproducible-work delivery-quality data
keywords: cartography GIS GDAL QGIS DEM DSM GeoTIFF VRT contour elevation hillshade relief terrain topography map
---

Use a trusted local single-band GeoTIFF or VRT with metre elevations. Inspect its coverage, vertical datum and missing values with gdalinfo. Record the source notice with --credit. Distinguish surface heights including buildings and trees from a bare-earth terrain model. Keep the requested square within valid coverage. Supply the center in longitude then latitude and set --km to the full width.

Studio projects to local UTM, blends relief at three scales and adds smoothed contours. Choose a representative --detail LON LAT and set --interval in metres. Check the inset, north direction, legend and profile against the source. Compare slope orientation with the height grid. Read sheet.png at print size. In QGIS overlay contours.gpkg on relief.tif and inspect height.tif beneath it. The adaptive color ramp changes with coverage. Use the legend and measured elevations for comparisons. Retain map.json and profile.csv with the sheet.

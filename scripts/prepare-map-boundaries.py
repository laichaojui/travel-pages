"""Natural Earth public-domain admin 0/1 polygons for the offline atlas.
Usage: python scripts/prepare-map-boundaries.py countries.zip regions.zip
Build helpers pyshp/shapely are only needed to regenerate this data.
"""
import io, json, sys, zipfile, subprocess
from pathlib import Path
sys.path.insert(0,str(Path('../../work/geo-build-python').resolve()))
import shapefile
from shapely.geometry import shape, mapping

def features(file,kind):
    z=zipfile.ZipFile(file)
    def part(ext): return io.BytesIO(z.read(next(n for n in z.namelist() if n.endswith('.'+ext))))
    reader=shapefile.Reader(shp=part('shp'),shx=part('shx'),dbf=part('dbf'))
    result=[]
    for record in reader.iterShapeRecords():
        p=record.record.as_dict()
        if kind=='country':
            props={'continent':p.get('CONTINENT',''),'cc':p.get('ISO_A2_EH') or p['ISO_A2'],'code':p['ADM0_A3'],'name':p['NAME_EN'],'localName':p.get('NAME_ZHT') or p.get('NAME_ZH') or p['NAME_EN']}
        else:
            props={'cc':p['iso_a2'],'code':p['iso_3166_2'],'name':p.get('name_en') or p['name'],'localName':p.get('name_zht') or p.get('name_zh') or p['name'],'fips':p.get('fips') or '', 'postal':p.get('postal') or ''}
        geom=shape(record.shape.__geo_interface__).simplify(.018 if kind=='region' else .01,preserve_topology=True)
        result.append({'type':'Feature','properties':props,'geometry':mapping(geom)})
    return {'type':'FeatureCollection','features':result}

def rounded(obj):
    if isinstance(obj,float):return round(obj,4)
    if isinstance(obj,dict):return {k:rounded(v) for k,v in obj.items()}
    if isinstance(obj,(tuple,list)):return [rounded(v) for v in obj]
    return obj
for file,kind,name in [(sys.argv[1],'country','map-countries.json'),(sys.argv[2],'region','map-regions.json')]:
    data=rounded(features(file,kind))
    Path('src/'+name).write_text(json.dumps(data,ensure_ascii=False,separators=(',',':')),encoding='utf-8')
    print(name,len(data['features']),Path('src/'+name).stat().st_size)

subprocess.run(['node','scripts/normalize-map-boundaries.mjs'],check=True)

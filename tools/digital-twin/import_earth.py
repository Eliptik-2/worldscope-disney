# Import the pinned, publicly published mathematical geodesic shell.
import pathlib,struct,math,urllib.request,hashlib,json,sys
root=pathlib.Path(sys.argv[1])
url='https://raw.githubusercontent.com/widget-/OpenSCAD-projects/cbc586988f33576480630b82e11a5d37a5f5dfb8/spaceship_earth/geodesic-polyhedron-kdcccdI.stl'
with urllib.request.urlopen(url,timeout=30) as response: raw=response.read(2000000)
assert hashlib.sha1(('blob '+str(len(raw))+'\0').encode()+raw).hexdigest()=='cadf7285e7270cfb5c92ac71fe8f5539e1de3866'
import re
values=re.findall(r'(?:facet normal|vertex)\s+([-+\d.eE]+)\s+([-+\d.eE]+)\s+([-+\d.eE]+)',raw.decode('ascii'))
assert len(values)%4==0
n=len(values)//4;assert n==3840
tris=[tuple(float(x) for v in values[i:i+4] for x in v) for i in range(0,len(values),4)]
radius=max(math.sqrt(sum(v*v for v in t[j:j+3])) for t in tris for j in (3,6,9))
assert radius>0
a=[]
for t in tris:
 normal=t[:3];l=math.sqrt(sum(v*v for v in normal));assert l>0 and all(math.isfinite(v) for v in t)
 a.extend(round(v/l,5) for v in normal);a.extend(round(v/radius,5) for v in t[3:])
(root/'worldscope-earth-asset.js').write_text('/* Geodesic shell by Bryan Keller, based on Kit Wallace Conway polyhedron code (CC Attribution Share Alike); normalized and converted to triangle normals/positions. Source: '+url+' */\nwindow.WorldscopeEarthAsset='+json.dumps(a,separators=(',',':'))+';\n')
(root/'EARTH_MODEL_CREDITS.txt').write_text('Geodesic shell: Bryan Keller (widget-), derived from Kit Wallace Conway operations code (Creative Commons Attribution Share Alike, version not specified in source). Original unmodified STL and source: '+url+'\nConverted to JavaScript triangle normals/positions, normalized radius, original Worldscope support structure and materials; shell source conversion shared under same attribution/share-alike terms. No claim of Disney survey accuracy.\n')
print('Imported',n,'source triangles; normalized radius',radius)

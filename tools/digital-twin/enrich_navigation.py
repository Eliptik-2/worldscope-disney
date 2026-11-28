"""One batched OSM acquisition + vector tile fallback. Never invent place coordinates.
Exact/explicit alias matching within park bounds. Area references separately labelled.
Local walking graph uses OSM connected pedestrian ways; no straight-line routes.
"""
import sys,json,pathlib,math,urllib.request,urllib.parse,concurrent.futures,re,unicodedata,time,collections
import mapbox_vector_tile
from shapely.geometry import shape,Point
root=pathlib.Path(sys.argv[1]);config=json.loads(pathlib.Path(sys.argv[2]).read_text())
data=json.loads((root/'data.json').read_text());byid={x['id']:x for x in data}
bounds={'Magic Kingdom':[-81.592,28.412,-81.573,28.427],'EPCOT':[-81.558,28.3658,-81.542,28.381],'Hollywood Studios':[-81.569,28.350,-81.552,28.365],'Animal Kingdom':[-81.602,28.346,-81.581,28.365],'Disney Springs':[-81.534,28.366,-81.512,28.379],'BoardWalk':[-81.562,28.363,-81.549,28.370]}
def get(url,body=None,timeout=35):
 req=urllib.request.Request(url,data=body,headers={'User-Agent':'Worldscope navigation audit (github.com/Eliptik-2/worldscope-disney)','Accept':'application/json, application/x-protobuf, */*'})
 with urllib.request.urlopen(req,timeout=timeout) as r:return r.read(40_000_000)
def norm(s):
 s=unicodedata.normalize('NFKD',str(s)).encode('ascii','ignore').decode().lower().replace('&',' and ')
 s=re.sub(r'\s*\(verify[^)]*\)|\s*\(concept[^)]*\)','',s)
 s=re.sub(r"^(disney'?s|the)\s+",'',s)
 return re.sub('[^a-z0-9]','',s)
def inside(x,y,b):return b[0]<=x<=b[2] and b[1]<=y<=b[3]
def dist(a,b):
 return math.hypot((a[0]-b[0])*97800,(a[1]-b[1])*111320)
candidates=[];nodes={};edges=[];sources=[];errors=[]
def add(name,x,y,src,kind):
 if name and isinstance(x,(int,float)) and isinstance(y,(int,float)) and any(inside(x,y,b) for b in bounds.values()):
  candidates.append({'name':name,'lon':x,'lat':y,'source':src,'kind':kind})
# Query public OSM once, for named places and walkable network; fallback to existing public vector tile service.
bbox='28.344,-81.608,28.433,-81.508'
query='[out:json][timeout:45];(nwr["name"]('+bbox+');way["highway"~"^(footway|path|pedestrian|steps|living_street|residential|service|track)$"]('+bbox+'););out body center;>;out skel qt;'
osm=None
for ep in ['https://overpass-api.de/api/interpreter','https://overpass.kumi.systems/api/interpreter']:
 try:
  raw=get(ep,urllib.parse.urlencode({'data':query}).encode(),65);obj=json.loads(raw)
  if len(obj.get('elements',[]))<100:raise ValueError('small or empty OSM response')
  osm=obj['elements'];sources.append(ep);break
 except Exception as e:errors.append(str(e))
if osm:
 for el in osm:
  if el.get('type')=='node' and 'lon' in el:nodes[el['id']]=(el['lon'],el['lat'])
 for el in osm:
  t=el.get('tags',{});center=el if el['type']=='node' else el.get('center',{})
  url='https://www.openstreetmap.org/'+el['type']+'/'+str(el['id'])
  for k in ['name','name:en','alt_name','official_name','short_name']:
   if t.get(k):
    for n in t[k].split(';'):add(n,center.get('lon'),center.get('lat'),url,'OSM named '+('venue '+el['type'] if any(t.get(k) for k in ('shop','amenity','tourism','leisure','attraction')) else 'feature '+el['type']))
  if el.get('type')!='way' or not t.get('highway') or t.get('highway') not in ('footway','path','pedestrian','steps','living_street','residential','service','track'):continue
  if t.get('foot') in ('no','private','customers') or t.get('access') in ('private','no','customers','delivery') or t.get('service') in ('driveway','parking_aisle') or t.get('construction') or t.get('indoor')=='yes' or t.get('tunnel')=='yes':continue
  if t.get('highway') in ('service','track','residential') and t.get('foot') not in ('yes','designated','permissive') and t.get('sidewalk') not in ('yes','both','left','right'):continue
  if t.get('name','').lower().find('backstage')>=0:continue
  ns=el.get('nodes',[])
  for a,b in zip(ns,ns[1:]):
   if a in nodes and b in nodes and a!=b and 0<dist(nodes[a],nodes[b])<400:edges.append((a,b))
# Vector tiles include a second independent representation of OSM named POIs and footprint centroids.
def tilexy(lon,lat,z):
 n=2**z;return int((lon+180)/360*n),int((1-math.asinh(math.tan(math.radians(lat)))/math.pi)/2*n)
try:
 tj=json.loads(get('https://tiles.openfreemap.org/planet',timeout=25));tpl=tj['tiles'][0];z=min(14,tj.get('maxzoom',14));keys=set()
 for b in bounds.values():
  x0,y1=tilexy(b[0],b[1],z);x1,y0=tilexy(b[2],b[3],z)
  keys.update((x,y) for x in range(x0,x1+1) for y in range(y0,y1+1))
 def tile(k):
  x,y=k;url=tpl.replace('{z}',str(z)).replace('{x}',str(x)).replace('{y}',str(y))
  raw=get(url,timeout=25)
  if raw[:2]==b'\x1f\x8b':
   import gzip
   raw=gzip.decompress(raw)
  d=mapbox_vector_tile.decode(raw,default_options={'y_coord_down':True})
  result=[]
  for layer,content in d.items():
   if layer not in ('poi','building','park','place','transportation_name'):continue
   ext=content.get('extent',4096)
   for feature in content.get('features',[]):
    p=feature.get('properties',{});name=p.get('name:en') or p.get('name_en') or p.get('name')
    if not name:continue
    try:
     q=shape(feature['geometry']).representative_point();tx=(x+q.x/ext)/2**z;ty=(y+q.y/ext)/2**z
     lon=tx*360-180;lat=math.degrees(math.atan(math.sinh(math.pi*(1-2*ty))))
     result.append((name,lon,lat,'https://openfreemap.org/','OSM vector-tile '+layer))
    except Exception:pass
  return result
 with concurrent.futures.ThreadPoolExecutor(max_workers=3) as ex:
  for future in [ex.submit(tile,k) for k in sorted(keys)]:
   try:
    for row in future.result():add(*row)
   except Exception as e:errors.append('tile: '+str(e))
 sources.append('OpenFreeMap vector tiles')
except Exception as e:errors.append('tile service: '+str(e))
# Open, source-attributed Overture Places supplement; no proprietary map assets copied.
places=pathlib.Path('/tmp/worldscope-places.geojson')
if places.exists():
 try:
  raw=json.loads(places.read_text())
  for feature in raw.get('features',[]):
   p=feature.get('properties',{});geom=feature.get('geometry',{})
   if geom.get('type')!='Point' or p.get('operating_status')=='permanently_closed':continue
   xy=geom.get('coordinates',[]);names=p.get('names') or {}
   if len(xy)<2:continue
   n=names.get('primary') if isinstance(names,dict) else None
   if n:add(n,xy[0],xy[1],'https://overturemaps.org/','Overture named place')
  sources.append('Overture Maps Places (source attribution retained)')
 except Exception as e:errors.append('Overture places: '+str(e))
# Reuse source-reported named buildings and provenance from the existing Overture scenes.
for p in (root/'architecture/scenes').glob('*.json'):
 if p.name=='manifest.json':continue
 try:
  d=json.loads(p.read_text());lon,lat=d['origin']
  for f in d['features']:
   if f.get('name'):
    x,y=f['center'][:2];add(f['name'],lon+x/(111319.49*math.cos(math.radians(lat))),lat+y/111319.49,'https://overturemaps.org/','Overture named building')
 except Exception as e:errors.append('scene: '+str(e))
non=set(config['nonPlace']);aliases=config['aliases'];report={'total':len(data),'originalMapped':sum(isinstance(e.get('lat'),(float,int)) and isinstance(e.get('lon'),(float,int)) for e in data),'sources':sources,'providerErrors':errors,'matched':[],'unresolved':[],'nonPoint':[]}
# Existing locations are not called verified entrances. Name-only ambiguity is not resolved automatically.
for e in data:
 if e['id'] in non:
  e['navigationKind']='area';report['nonPoint'].append({'id':e['id'],'name':e['name'],'park':e['park']});continue
 if isinstance(e.get('lat'),(int,float)) and isinstance(e.get('lon'),(int,float)) and e.get('geo_source'):
  e['navigationKind']='point';continue
 names=[e['name'],*aliases.get(str(e['id']),[])];names={norm(n) for n in names}
 b=bounds[e['park']]
 matches=[c for c in candidates if norm(c['name']) in names and inside(c['lon'],c['lat'],b)]
 # Prefer a specific exact name; duplicate representations within 80m are treated as one place.
 exact=[c for c in matches if norm(c['name'])==norm(e['name'])]
 if exact:matches=exact
 def rank(c):
  k=c['kind'];return 0 if k=='OSM named venue node' else 1 if k=='OSM vector-tile poi' else 2 if k=='OSM named venue way' else 3 if k=='Overture named place' else 4 if k.startswith('OSM named') else 5
 matches.sort(key=rank)
 # Only accept one consistent cluster among the highest-specificity sources; no arbitrary first match.
 top=[m for m in matches if rank(m)==rank(matches[0])] if matches else []
 if top and all(dist((top[0]['lon'],top[0]['lat']),(m['lon'],m['lat']))<95 for m in top):
  m=top[0];e.update(lat=round(m['lat'],7),lon=round(m['lon'],7),geo_source=m['source'],geo_precision=m['kind']+' — guest entrance unverified',navigationKind='point')
  report['matched'].append({'id':e['id'],'name':e['name'],'park':e['park'],'matchedName':m['name'],'source':m['source'],'kind':m['kind']})
# Preserve legacy coordinates without claiming provenance we do not have.
for e in data:
 if not e.get('navigationKind') and isinstance(e.get('lat'),(int,float)) and isinstance(e.get('lon'),(int,float)):
  e['navigationKind']='point';e['geo_precision']='Legacy directory coordinate — source and guest entrance unverified';e['locationConfidence']='legacy-unverified'
  report.setdefault('legacyUnverified',[]).append({'id':e['id'],'name':e['name'],'park':e['park']})
# Shared venue names within a park (bar/restaurant duplicates); no arbitrary nearby point.
for e in data:
 if e.get('navigationKind') in ('point','area'):continue
 same=next((v for v in data if v['park']==e['park'] and norm(v['name'])==norm(e['name']) and v.get('navigationKind')=='point'),None)
 if same:
  e.update(lat=same['lat'],lon=same['lon'],geo_source=same.get('geo_source'),geo_precision='Same named venue — guest entrance unverified',navigationKind='point')
  report['matched'].append({'id':e['id'],'name':e['name'],'park':e['park'],'matchedName':same['name'],'source':same.get('geo_source'),'kind':'same venue'})
for e in data:
 if e.get('navigationKind') in ('point','area'):continue
 ref=config.get('areaRefs',{}).get(str(e['id']));parent=byid.get(ref)
 if parent and parent.get('navigationKind')=='point':
  e.update(lat=parent['lat'],lon=parent['lon'],geo_source=parent.get('geo_source'),geo_precision='Nearby named reference: '+parent['name']+'; exact detail not mapped',navigationKind='reference',referenceName=parent['name'])
 else:
  e['navigationKind']='lookup';report['unresolved'].append({'id':e['id'],'name':e['name'],'park':e['park'],'category':e['category']})
report['mapped']=sum(e.get('navigationKind') in ('point','reference') for e in data);report['pointMapped']=sum(e.get('navigationKind')=='point' for e in data)
# Map only OSM-connected segments. No snapping straight-line connector is rendered.
used=sorted({n for pair in edges for n in pair});ix={n:i for i,n in enumerate(used)}
graph={'version':1,'source':'OpenStreetMap contributors','nodes':[[round(v,7) for v in nodes[n]] for n in used],'edges':[[ix[a],ix[b]] for a,b in sorted(set(edges))]}
report['graphNodes']=len(used);report['graphEdges']=len(graph['edges']);report['candidateCount']=len(candidates)
# Useful review clues, not automatically applied. Source-derived names and coordinates only.
import difflib
for row in report['unresolved']:
 e=byid[row['id']];b=bounds[e['park']];n=norm(e['name']);near=[]
 for c in candidates:
  if not inside(c['lon'],c['lat'],b):continue
  score=difflib.SequenceMatcher(None,n,norm(c['name'])).ratio()
  if score>=.62:near.append((score,c))
 near.sort(key=lambda q:-q[0]);row['possibleMatches']=[{'score':round(s,3),**c} for s,c in near[:5]]
(root/'data.json').write_text(json.dumps(data,ensure_ascii=False,indent=2));(root/'walk-graph.json').write_text(json.dumps(graph,separators=(',',':')));(root/'navigation-audit.json').write_text(json.dumps(report,ensure_ascii=False,indent=2))
print(json.dumps({k:v for k,v in report.items() if k not in ('matched','unresolved','nonPoint')},indent=2),flush=True)

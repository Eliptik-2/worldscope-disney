"""Remove intersecting source masses while retaining the highest visible roof per point.
Uses original source scene geometry; writes separate preview-only render scenes. Original research scenes remain unmodified.
Models take precedence over source mass only inside their actual convex projected silhouette.
"""
import pathlib,sys,json,base64,math,struct
import numpy as np
from shapely import constrained_delaunay_triangles,make_valid
from shapely.geometry import Polygon,MultiPoint,GeometryCollection
from shapely.ops import unary_union
from shapely.strtree import STRtree
def polys(g):
 if isinstance(g,Polygon): return [g] if g.area>1e-6 else []
 return [p for x in getattr(g,'geoms',[]) for p in polys(x)]
def footprint(a):
 p=[]
 for tri in a.reshape(-1,3,6):
  g=Polygon(tri[:,:2])
  if g.area>1e-5:p.append(g)
 return make_valid(unary_union(p)) if p else GeometryCollection()
def col(a,roof):
 z=a[:,2];sel=a[np.abs(z-z.max())<.02,3:6] if roof else a[z<z.max()-.02,3:6]
 return np.mean(sel if len(sel) else a[:,3:6],axis=0).tolist()
def mesh(g,base,h,roof,wall,turret=False):
 out=[]
 def tri(t,c):
  for x,y,z in t:out.extend((x,y,z,*c))
 for p in polys(g):
  # Decorative tower roof is illustrative, not a survey: preserve the footprint and source top height.
  eave=base+(h-base)*.72 if turret and not p.interiors and p.equals(p.convex_hull) else h
  if eave<h:
   c=p.centroid;rim=list(p.exterior.coords)
   for a,b in zip(rim,rim[1:]):tri([(*a,eave),(*b,eave),(c.x,c.y,h)],[.20,.36,.65])
  else:
   for t in polys(constrained_delaunay_triangles(p)):
    tri([(x,y,h) for x,y in list(t.exterior.coords)[:3]],roof)
  if eave-base>.05:
   for ring in [p.exterior,*p.interiors]:
    for a,b in zip(ring.coords,list(ring.coords)[1:]):
     dx=b[0]-a[0];dy=b[1]-a[1];l=math.hypot(dx,dy)
     if l<1e-6:continue
     c=[max(0,min(1,v*(.78+.22*abs((dy*.65-dx*.76)/l)))) for v in wall]
     tri([(*a,base),(*b,base),(*b,eave)],c);tri([(*a,base),(*b,eave),(*a,eave)],c)
 return out
def audit(geoms,ranges):
 t=STRtree(geoms);volume=roof=0
 for i,g in enumerate(geoms):
  for j in t.query(g,predicate='intersects'):
   if j<=i:continue
   a=g.intersection(geoms[j]).area
   if a<.25:continue
   lo,hi=ranges[i];lo2,hi2=ranges[j]
   if min(hi,hi2)-max(lo,lo2)>.1 and a/min(g.area,geoms[j].area)>=.1:volume+=1
   if abs(hi-hi2)<.08:roof+=1
 return {'volumePairs':volume,'coplanarRoofPairs':roof}
def clean(d,models):
 v=np.frombuffer(base64.b64decode(d['vertices']),dtype='<f4').reshape(-1,6);rows=[];overrides=[]
 earth=any(m['id']=='earth' for m in models)
 skip={'08c08bed-6d9d-418a-9484-e22c7b5a8614','8ca660c2-a136-4cc4-a211-eb4eb967474e','4e9fd984-4c07-4e28-bfac-fa208332ed88'} if earth else set()
 caps={'3246a0b2-a156-4a6e-82e5-daca3dbe2da8':6.0,'0218b937-c46b-4818-ba52-978a8ca67962':6.0,'49d483fb-c099-42a3-9e65-893a7b8bfe21':5.5} if earth else {}
 castle=any(m['id']=='castle' for m in models)
 castle_core=set(["b610ab10-abf4-3ccb-83c5-03750c159237","6e68d410-e43d-33e4-b7e4-eb2ca518632b","49ab2af0-b1e6-396e-9c4c-5c58f0c33653","5030f189-d357-3c42-b47c-74d3ea7583f3","9e629d0f-0325-3f4f-a27b-f72e7d4fc869","36421e9b-c09f-3589-8c7d-9d8891e691ab","6cd1985d-2226-3471-a639-bbd5a898061c","2852c350-3375-34e5-9551-4f910b41c79a","b05cd4d7-1134-3359-89c8-09e36dad0a2c","a40f8873-9259-329b-957c-5cfa3d2bcb0d","41ac50a6-0f9c-3699-8b9c-90b6d48eafbc","4f10d6d3-753d-385b-806e-5de7abd4c37d","82e53236-9467-3dca-bb16-40e33a4206cc","bb06b20a-3066-31d7-bd00-13449ec34f37","accfc748-2395-338d-adc8-93c35123ebc9"]) if castle else set()
 castle_turrets=set(["c8030273-b9da-4e59-a55d-e9351ff34ae9","966cea2f-75f6-4417-8f4f-f306e89ab060","edb257cd-13b0-4c6a-b57a-32d2c28ece0d","5f35eb6c-fab0-46bc-ae04-203ec90f95bf"]) if castle else set()
 skip.update(castle_core)
 for f in d['features']:
  a=v[f['start']:f['start']+f['count']];g=footprint(a)
  if g.is_empty:continue
  lo,hi=map(float,(a[:,2].min(),a[:,2].max()))
  if f['id'] in skip:overrides.append({'id':f['id'],'name':f.get('name'),'action':'omit duplicate castle core mass' if f['id'] in castle_core else 'omit duplicate Spaceship Earth mass','originalHeight':f.get('height')});continue
  if f['id'] in caps and hi>caps[f['id']]:
   original=hi;hi=caps[f['id']];lo=min(lo,hi-.1);f={**f,'height':hi,'visualHeightOverride':True};overrides.append({'id':f['id'],'name':f.get('name'),'action':'illustrative height cap; source height not verified','originalHeight':original,'renderHeight':hi})
  if f.get('mode')=='source-gable':raise ValueError('Gabled source requires dedicated roof clipping; refusing to flatten')
  rows.append((f,g,lo,hi,col(a,True),col(a,False)))
 before=audit([r[1] for r in rows],[(r[2],r[3]) for r in rows])
 # Prioritize named landmark assets in original order; preserve source geometry for rejected competing models.
 accepted=[];rejected=[]
 for m in models:
  hull=MultiPoint(m['points']).convex_hull
  if hull.is_empty or hull.area<.1:continue
  collisions=[n['name'] for n,g in accepted if hull.intersection(g).area>.25]
  if collisions:rejected.append({'name':m['name'],'conflictsWith':collisions});continue
  accepted.append((m,hull))
 mask=unary_union([g.buffer(2.5 if m['id']=='earth' else .15) for m,g in accepted]) if accepted else GeometryCollection()
 # Partition roof footprints in descending top height. This eliminates shared coplanar roof areas and overlapping solid masses.
 rows.sort(key=lambda r:(-r[3],-int(bool(r[0].get('name'))),-r[1].area,r[0]['id']))
 occupied=GeometryCollection();out=[];verts=[];counts={};geoms=[];ranges=[];masked=clipped=removed=0
 for f,g,lo,hi,roof,wall in rows:
  orig=g.area
  if not mask.is_empty and g.intersection(mask).area>.01:masked+=1;g=make_valid(g.difference(mask))
  if not occupied.is_empty and not g.is_empty and g.intersection(occupied).area>1e-6:g=make_valid(g.difference(occupied))
  g=unary_union(polys(g))
  if g.is_empty or g.area<.01:removed+=1;continue
  if orig-g.area>.01:clipped+=1
  turret=f['id'] in castle_turrets
  start=len(verts)//6;buf=mesh(g,lo,hi,roof,wall,turret)
  if turret:overrides.append({'id':f['id'],'name':f.get('name'),'action':'illustrative blue conical roof on mapped decorative tower; source height retained','originalHeight':hi})
  if not buf:removed+=1;continue
  verts.extend(buf);c=g.representative_point()
  out.append({**f,'start':start,'count':len(buf)//6,'center':[c.x,c.y,hi]});counts[f['mode']]=counts.get(f['mode'],0)+1
  occupied=unary_union([occupied,g]);geoms.append(g);ranges.append((lo,hi))
 after=audit(geoms,ranges)
 assert after=={'volumePairs':0,'coplanarRoofPairs':0},after
 assert all(g.intersection(mask).area<.01 for g in geoms)
 assert not castle_core.intersection(f['id'] for f in out), 'duplicate castle core leaked into scene'
 report={'before':before,'after':after,'maskedFeatures':masked,'clippedFeatures':clipped,'removedFeatures':removed,'acceptedModels':len(accepted),'rejectedModels':rejected,'landmarkOverrides':overrides}
 result={**d,'features':out,'counts':counts,'vertexCount':len(verts)//6,'vertices':base64.b64encode(np.asarray(verts,dtype='<f4').tobytes()).decode(),'collisionCleaned':True,'allowedModels':[m['id'] for m,g in accepted],'audit':report}
 return result
def main():
 root=pathlib.Path(sys.argv[1]);models=json.loads(pathlib.Path(sys.argv[2]).read_text());out=root/'render-scenes';out.mkdir(exist_ok=True)
 report={}
 for park,ms in models.items():
  src=json.loads((root/'architecture/scenes'/f'{park}.json').read_text());d=clean(src,ms);report[park]=d['audit'];(out/f'{park}.json').write_text(json.dumps(d,separators=(',',':')));print(park,json.dumps(d['audit']),flush=True)
 (out/'collision-report.json').write_text(json.dumps(report,indent=2))
if __name__=='__main__':main()

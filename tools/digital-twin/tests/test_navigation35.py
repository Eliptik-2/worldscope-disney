from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from functools import partial
from threading import Thread
from playwright.sync_api import sync_playwright
import sys,json,math,urllib.request,urllib.parse,concurrent.futures
root=Path(sys.argv[1]).resolve();out=Path('park-visual-review');out.mkdir(exist_ok=True)
data=json.loads((root/'data.json').read_text());audit=json.loads((root/'navigation-audit.json').read_text());print('LOCATION COVERAGE',audit['originalMapped'],audit['pointMapped'],audit['total'],flush=True)
assert len({e['id'] for e in data})==len(data)
assert all(e.get('navigationKind') in ('point','lookup','area','reference') for e in data)
assert all(e.get('geo_source') for e in data if e['navigationKind'] in ('point','reference'))
server=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=str(root)));Thread(target=server.serve_forever,daemon=True).start();url=f'http://127.0.0.1:{server.server_port}'
def enc(coords):
 out=[];last=[0,0]
 for lon,lat in coords:
  for i,v in enumerate([round(lat*1e6),round(lon*1e6)]):
   d=v-last[i];last[i]=v;n=~(d<<1) if d<0 else d<<1
   while n>=32:out.append(chr((32|(n&31))+63));n>>=5
   out.append(chr(n+63))
 return ''.join(out)
results=[]
try:
 with sync_playwright() as p:
  browser=p.chromium.launch(headless=True,args=['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--use-gl=angle'])
  # All directory TO selections on real browser DOM; no external lookup spam.
  page=browser.new_page(viewport={'width':390,'height':844})
  errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  page.route('**/nominatim.openstreetmap.org/**',lambda r:r.fulfill(status=200,json=[]))
  page.route('**/valhalla1.openstreetmap.de/**',lambda r:r.fulfill(status=503,body='QA offline'))
  page.goto(url+'/index.html',wait_until='domcontentloaded');page.wait_for_function("typeof items!=='undefined'&&items.length>=246&&!!window.WorldscopeNavigation35")
  page.evaluate("go('directory')")
  assert page.locator('#directorycards .card').count()==len(data)
  # Bulk selection coverage without route service calls; each entry must populate the TO control even when unresolved.
  covered=page.evaluate("""async()=>{const out=[];for(const e of items){await WorldscopeNavigation35.select(e.id,{open:false,auto:false});const s=WorldscopeNavigation35.state;out.push({id:e.id,ok:s.selectedId===String(e.id)&&document.getElementById('worldscope-destination').value===String(e.id)&&document.getElementById('ws35-to').textContent.includes(e.name)})}return out}""")
  assert all(x['ok'] for x in covered),[x for x in covered if not x['ok']]
  print('PASS all',len(covered),'directory destinations prefilled',flush=True)
  # Verify actual buttons, stale filters, FROM persistence, saved/favorites/notes/overview/secret/event/settings.
  page.evaluate("go('directory');document.getElementById('query').value='Spaceship Earth';renderDirectory()")
  page.locator('#directorycards .route-chip').first.click();page.wait_for_function("WorldscopeNavigation35.state.selectedName==='Spaceship Earth'")
  assert page.evaluate("document.body.classList.contains('worldscope-right-open')")
  page.evaluate("document.getElementById('routestart').value='place:51';if(!document.getElementById('routestart').value)document.getElementById('routestart').value='boardwalk';routeStartChanged()")
  before=page.evaluate("WorldscopeNavigation35.state.from")
  page.evaluate("WorldscopeNavigation35.select(2,{open:true,auto:false})");assert page.evaluate("WorldscopeNavigation35.state.selectedId==='2' && WorldscopeNavigation35.state.from=== "+json.dumps(before))
  for view in ['overview','directory','secrets','events','saved','settings']:
   page.evaluate('(v)=>go(v)',view);assert page.locator('#'+view).is_visible()
  page.evaluate("toggleFav('2');go('saved')");assert page.locator('#savedcards .card').count()>=1
  page.locator('[data-view="notes"]').click();assert page.locator('#notes').is_visible()
  page.locator('#worldscope-name-edit').click();page.locator('#worldscope-name-input').fill('QA test');page.locator('#worldscope-name-save').click();page.locator('#worldscope-note-text').fill('Local QA note');page.locator('#worldscope-note-post').click();assert page.locator('#worldscope-notes-list').inner_text().find('Local QA note')>=0
  page.evaluate("go('map');WorldscopeExplore.exit()")
  page.close()
  # Real browser with deterministic provider response tests route UI and rejection separately from live requests.
  page=browser.new_page(viewport={'width':390,'height':844})
  page.on('pageerror',lambda e:errors.append(str(e)))
  def provider(r):
   q=json.loads(urllib.parse.parse_qs(urllib.parse.urlparse(r.request.url).query)['json'][0]);a,b=q['locations'];coords=[(a['lon'],a['lat']),((a['lon']+b['lon'])/2,(a['lat']+b['lat'])/2),(b['lon'],b['lat'])]
   m=math.hypot((a['lon']-b['lon'])*97800,(a['lat']-b['lat'])*111320)
   r.fulfill(status=200,json={'trip':{'summary':{'length':m/1000,'time':max(60,m/1.2)},'legs':[{'shape':enc(coords),'maneuvers':[{'instruction':'QA fixture only'}]}]}})
  page.route('**/valhalla1.openstreetmap.de/**',provider)
  page.goto(url+'/index.html',wait_until='domcontentloaded');page.wait_for_function("typeof items!=='undefined'&&items.length>=246")
  page.evaluate("go('map')");page.wait_for_function("typeof map!=='undefined'&&map&&map.isStyleLoaded()",timeout=60000)
  pairs=[(2,9),(51,96),(112,113),(157,158)]
  for a,b in pairs:
   if not all(any(e['id']==i and e['navigationKind']=='point' for e in data) for i in [a,b]):continue
   page.evaluate("""async ([a,b])=>{await WorldscopeNavigation35.select(b,{open:true,auto:false});document.getElementById('routestart').value='place:'+a;await WorldscopeNavigation35.plan()}""",[a,b])
   assert page.evaluate("WorldscopeNavigation35.state.last!==null"),page.locator('#routefeedback').inner_text()
   results.append({'from':a,'to':b,'kind':'simulated browser route','pass':True})
  # BoardWalk -> Magic Kingdom transfer must fill destination automatically.
  page.evaluate("async()=>{await WorldscopeNavigation35.select(3,{open:true,auto:false});document.getElementById('routestart').value='boardwalk';await WorldscopeNavigation35.plan()}")
  assert page.evaluate("WorldscopeNavigation35.state.last?.mode==='bus'")
  page.evaluate("WorldscopeV23.setVisual('atlas');WorldscopeV23.setVisual('park3d')")
  assert page.evaluate("WorldscopeNavigation35.state.selectedId==='3'")
  # Actual connected graph unit scenario; disconnected graph must not fabricate a route.
  assert page.evaluate("""()=>{const f=WorldscopeNavigation35.graphRoute,a={lon:-81.5494,lat:28.3753},b={lon:-81.5494,lat:28.3733},g={nodes:[[-81.5494,28.3753],[-81.5494,28.3743],[-81.5494,28.3733]],edges:[[0,1],[1,2]]};return !!f(g,a,b)&&!f({...g,edges:[[0,1]]},a,b)}""")
  assert not errors,errors
  browser.close()
finally:server.shutdown()
# Live provider audit: real named venue endpoints, never claim a simulated route is a real one.
pairs=[(2,9),(51,96),(3,5),(112,113),(157,158),(51,67),(96,99),(196,209),(231,237),(138,149),(179,188)]
by={e['id']:e for e in data}
def probe(pair):
 a,b=map(by.get,pair)
 if not a or not b or a.get('navigationKind')!='point' or b.get('navigationKind')!='point':return {'from':a and a['name'],'to':b and b['name'],'status':'not mapped'}
 req={'locations':[{'lat':e['lat'],'lon':e['lon']} for e in (a,b)],'costing':'pedestrian','units':'kilometers','language':'en-US'}
 try:
  u='https://valhalla1.openstreetmap.de/route?'+urllib.parse.urlencode({'json':json.dumps(req)})
  with urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'Worldscope navigation QA'}),timeout=15) as r:j=json.load(r)
  trip=j['trip'];km=trip['summary']['length'];direct=math.hypot((a['lon']-b['lon'])*97800,(a['lat']-b['lat'])*111320)
  ok=bool(trip['legs']) and 0<km*1000<=max(700,direct*2.7)
  return {'from':a['name'],'to':b['name'],'status':'provider returned plausible distance' if ok else 'detour rejected','km':km}
 except Exception as e:return {'from':a['name'],'to':b['name'],'status':'provider unavailable/no route','error':str(e)}
with concurrent.futures.ThreadPoolExecutor(max_workers=2) as ex:live=list(ex.map(probe,pairs))
report={'coverage':audit,'directorySelections':len(covered),'browserRouteFixtures':results,'liveProviderProbes':live}
(out/'navigation-test-report.json').write_text(json.dumps(report,indent=2,ensure_ascii=False));print('LIVE ROUTE PROBES',json.dumps(live,ensure_ascii=False),flush=True)

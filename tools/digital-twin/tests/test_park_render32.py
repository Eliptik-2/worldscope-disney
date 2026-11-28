from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from functools import partial
from threading import Thread
from playwright.sync_api import sync_playwright
import sys
root=Path(sys.argv[1]).resolve();out=Path('park-visual-review');out.mkdir(exist_ok=True)
server=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=str(root)));Thread(target=server.serve_forever,daemon=True).start();url=f'http://127.0.0.1:{server.server_port}'
try:
 with sync_playwright() as p:
  browser=p.chromium.launch(headless=True,args=['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--use-gl=angle'])
  for width,height in [(390,844),(1280,800)]:
   page=browser.new_page(viewport={'width':width,'height':height},device_scale_factor=1);errors=[];requests=[]
   page.on('pageerror',lambda e:errors.append(str(e)));page.on('request',lambda r:requests.append(r.url))
   page.goto(url+'/index.html',wait_until='domcontentloaded',timeout=45000)
   page.wait_for_function('!!window.WorldscopeParkRender32 && !!window.WorldscopeRideAtlas25')
   page.locator('[data-view="map"]').click()
   page.wait_for_function("WorldscopeParkRender32.state.loaded==='EPCOT' && WorldscopeParkRender32.state.frames>0",timeout=60000)
   assert page.evaluate("Object.values(map.getStyle().sources).every(s=>s.type!=='raster')")
   assert page.evaluate("WorldscopeParkRender32.state.modelNames.includes('Spaceship Earth')")
   assert page.evaluate("WorldscopeParkRender32.state.audit.landmarkOverrides.length===6")
   assert page.evaluate("WorldscopeParkRender32.state.buildings>200")
   assert page.evaluate("WorldscopeParkRender32.state.audit.after.volumePairs===0 && WorldscopeParkRender32.state.audit.after.coplanarRoofPairs===0")
   assert page.locator('#ws23-map3d').get_attribute('aria-pressed')=='true'
   page.wait_for_timeout(600);page.locator('#mapcanvas').screenshot(path=str(out/f'epcot-{width}.png'),timeout=20000)
   page.evaluate("""()=>{const id='worldscope-route-line';if(!map.getSource('ws32-qa-route'))map.addSource('ws32-qa-route',{type:'geojson',data:{type:'Feature',geometry:{type:'LineString',coordinates:[[-81.5494,28.37529],[-81.5495,28.3748]]}}});if(!map.getLayer(id))map.addLayer({id,type:'line',source:'ws32-qa-route',paint:{'line-color':'#d32772','line-width':5}})}""")
   page.locator('#ws23-map2d').click();page.wait_for_function("!WorldscopeParkRender32.state.layerPresent");assert page.evaluate("!!map.getLayer('worldscope-route-line')")
   page.locator('#ws23-map3d').click();page.wait_for_function("WorldscopeParkRender32.state.loaded==='EPCOT' && WorldscopeParkRender32.state.layerPresent");assert page.evaluate("!!map.getLayer('worldscope-route-line')")
   assert page.evaluate("map.getStyle().layers.findIndex(l=>l.id==='worldscope-route-line')>map.getStyle().layers.findIndex(l=>l.id==='worldscope-v32-scene')")
   page.evaluate("""()=>{const e=document.getElementById('mappark');e.value='Magic Kingdom';e.dispatchEvent(new Event('change'))}""")
   page.wait_for_function("WorldscopeParkRender32.state.loaded==='Magic Kingdom' && WorldscopeParkRender32.state.modelNames.includes('Cinderella Castle')",timeout=45000)
   assert page.evaluate("WorldscopeParkRender32.state.audit.after.volumePairs===0 && WorldscopeParkRender32.state.audit.after.coplanarRoofPairs===0")
   assert page.evaluate("WorldscopeParkRender32.state.modelNames.some(n=>n.includes('Main Street'))")
   assert page.evaluate("WorldscopeParkRender32.state.audit.landmarkOverrides.filter(x=>x.action.includes('duplicate castle core')).length===15")
   page.wait_for_timeout(700);page.locator('#mapcanvas').screenshot(path=str(out/f'magic-kingdom-{width}.png'),timeout=20000)
   page.evaluate("WorldscopeParkRender32.focusLandmark('castle')");page.wait_for_timeout(1000);page.locator('#mapcanvas').screenshot(path=str(out/f'castle-{width}.png'),timeout=20000)
   for bearing in [0,90,180,270]:
    page.evaluate('(b)=>map.jumpTo({bearing:b,pitch:55})',bearing);page.wait_for_timeout(350);page.locator('#mapcanvas').screenshot(path=str(out/f'castle-{width}-{bearing}.png'),timeout=20000)
   page.evaluate("WorldscopeParkRender32.focusLandmark('earth')");page.wait_for_function("WorldscopeParkRender32.state.loaded==='EPCOT' && WorldscopeParkRender32.state.audit.after.volumePairs===0",timeout=45000)
   page.wait_for_timeout(1000);assert page.evaluate("map.getZoom()<18 && document.getElementById('mapstatus').textContent.includes('Spaceship Earth')")
   page.locator('#mapcanvas').screenshot(path=str(out/f'earth-{width}.png'),timeout=20000)
   # Reproduce user workflow: switch parks using the expanded map's own selector and pan during delayed fetch.
   page.evaluate("WorldscopeExplore.enter()");page.wait_for_timeout(350)
   page.evaluate("WorldscopeParkRender32.focusLandmark('earth')");page.wait_for_function("WorldscopeParkRender32.state.loaded==='EPCOT' && WorldscopeParkRender32.state.layerPresent",timeout=45000)
   page.evaluate("""()=>{const el=document.getElementById('explorePark');el.value='Magic Kingdom';el.dispatchEvent(new Event('change'));map.panBy([12,0],{duration:250})}""")
   page.wait_for_function("WorldscopeParkRender32.state.loaded==='Magic Kingdom' && WorldscopeParkRender32.state.layerPresent && WorldscopeParkRender32.state.modelNames.includes('Cinderella Castle')",timeout=45000)
   assert page.evaluate("document.getElementById('mappark').value==='Magic Kingdom'")
   page.evaluate("WorldscopeParkRender32.focusLandmark('castle')");page.wait_for_timeout(1200)
   assert page.evaluate("WorldscopeParkRender32.state.layerPresent && Math.abs(map.getCenter().lng+81.5812)<.001")
   page.locator('#mapcanvas').screenshot(path=str(out/f'expanded-castle-{width}.png'),timeout=20000)
   page.evaluate("WorldscopeExplore.exit()");page.wait_for_timeout(300)
   assert page.evaluate("WorldscopeParkRender32.state.layerPresent")
   assert not any('Aerials2026' in u or 'USGSImageryOnly' in u or 'World_Imagery' in u for u in requests),requests
   print('PASS',width,height,page.evaluate('WorldscopeParkRender32.state'),'page errors:',errors,flush=True);assert not errors,errors;page.close()
  browser.close()
finally: server.shutdown()

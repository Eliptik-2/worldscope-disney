from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from functools import partial
from threading import Thread
from playwright.sync_api import sync_playwright
import sys
root=Path(sys.argv[1]).resolve();out=Path('popup-review');out.mkdir(exist_ok=True)
server=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=str(root)));Thread(target=server.serve_forever,daemon=True).start()
try:
 with sync_playwright() as p:
  b=p.chromium.launch(headless=True,args=['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--use-gl=angle'])
  for width,height in [(390,844),(1280,800)]:
   page=b.new_page(viewport={'width':width,'height':height})
   page.goto(f'http://127.0.0.1:{server.server_port}/index.html',wait_until='domcontentloaded')
   page.wait_for_function("typeof items!=='undefined'&&items.some(e=>e.name==='Connections Eatery'&&Number.isFinite(e.lat))")
   page.evaluate("async()=>{const e=items.find(e=>e.name==='Connections Eatery');await WorldscopeNavigation35.select(e.id,{open:false,auto:false});WorldscopeExplore.enter();WorldscopeExplore.toggleRight(false)}")
   page.wait_for_function("typeof map!=='undefined'&&map&&map.isStyleLoaded()",timeout=60000)
   page.wait_for_timeout(1000)
   page.evaluate("selectedMarker.togglePopup()")
   popup=page.locator('.ws-place-popup .maplibregl-popup-content')
   popup.wait_for(state='visible')
   assert 'Connections Eatery' in popup.inner_text()
   colors=popup.evaluate("(e)=>({background:getComputedStyle(e).backgroundColor,title:getComputedStyle(e.querySelector('b')).color,body:getComputedStyle(e).color,small:getComputedStyle(e.querySelector('small')).color})")
   assert colors=={'background':'rgb(23, 36, 59)','title':'rgb(255, 228, 173)','body':'rgb(242, 245, 252)','small':'rgb(217, 228, 244)'},colors
   page.screenshot(path=str(out/f'connections-eatery-{width}.png'))
   popup.locator('.maplibregl-popup-close-button').click()
   assert popup.count()==0
   print('PASS selected Connections Eatery popup',width,colors,flush=True)
   page.close()
  b.close()
finally: server.shutdown()

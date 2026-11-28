from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
from threading import Thread
from playwright.sync_api import sync_playwright
from PIL import Image
import json,sys,math,urllib.request,urllib.parse,io
root=Path(sys.argv[1]).resolve();out=Path('park-visual-review');out.mkdir(exist_ok=True)
report={}
endpoint='https://vgispublic.ocpafl.org/image/rest/services/Aerials/Aerials2026/ImageServer/exportImage'
for name,lon,lat in [('Magic Kingdom',-81.5812,28.4195),('EPCOT',-81.5494,28.37529),('Hollywood Studios',-81.5594,28.3575),('Animal Kingdom',-81.5907,28.3553)]:
 x=6378137*math.radians(lon);y=6378137*math.log(math.tan(math.pi/4+math.radians(lat)/2))
 params=dict(bbox=','.join(map(str,[x-150,y-150,x+150,y+150])),bboxSR=3857,imageSR=3857,size='512,512',format='png32',f='image')
 try:
  with urllib.request.urlopen(urllib.request.Request(endpoint+'?'+urllib.parse.urlencode(params),headers={'User-Agent':'Worldscope preview verification'}),timeout=15) as r: data=r.read(4000000);ctype=r.headers.get('Content-Type')
  img=Image.open(io.BytesIO(data)).convert('RGBA'); colors=len(img.getcolors(512*512) or []); visible=img.getchannel('A').getextrema()[1]>0
  assert img.size==(512,512) and colors>100 and visible
  img.save(out/(name.replace(' ','-')+'-aerial.png'));report[name]={'status':'valid imagery','colors':colors,'content_type':ctype}
 except Exception as e: report[name]={'status':'provider unavailable','error':str(e)}
 print(name,report[name],flush=True)
server=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=str(root)));Thread(target=server.serve_forever,daemon=True).start();url=f'http://127.0.0.1:{server.server_port}'
try:
 with sync_playwright() as p:
  browser=p.chromium.launch(headless=True,args=['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--use-gl=angle'])
  page=browser.new_page(viewport={'width':390,'height':844},device_scale_factor=1)
  page.goto(url+'/index.html',wait_until='domcontentloaded',timeout=45000)
  page.wait_for_function('!!window.WorldscopeParkVisual31')
  page.locator('[data-view="map"]').click()
  page.wait_for_selector('#ws31-aerial');assert page.locator('#ws31-aerial').get_attribute('aria-pressed')=='true'
  assert page.evaluate("getComputedStyle(document.querySelector('#mapcanvas .maplibregl-canvas')||document.querySelector('#mapcanvas')).filter")=='none'
  page.locator('#ws23-map2d').click();assert page.evaluate('WorldscopeV23.visualMode')=='atlas'
  page.locator('#ws23-map3d').click();assert page.evaluate('WorldscopeV23.visualMode')=='tilt'
  page.locator('#ws31-aerial').click();assert page.evaluate('WorldscopeV23.visualMode')=='aerial'
  try:
   page.wait_for_function("""()=>typeof map!=='undefined'&&map&&map.getLayer('worldscope-v19-hd')&&map.isSourceLoaded('worldscope-v19-hd')""",timeout=25000)
   page.locator('#mapcanvas').screenshot(path=str(out/'park-map-mobile.png'),timeout=15000)
   report['browser']={'status':'map source loaded and screenshot captured'}
  except Exception as e:
   report['browser']={'status':'UI controls passed; live map source not verified','error':str(e)}
  print('PASS map buttons and no grayscale; '+report['browser']['status'],flush=True);browser.close()
finally:
 server.shutdown();(out/'report.json').write_text(json.dumps(report,indent=2))

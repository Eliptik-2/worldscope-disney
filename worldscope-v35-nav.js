/* v3.5: one canonical TO selection, preserved FROM, cancellable route calculation. */
(function(){'use strict';
const $=id=>document.getElementById(id),entry=id=>items.find(e=>String(e.id)===String(id)),located=e=>!!e&&validCoords(e)&&e.navigationKind!=='area';
let selectedId='',selectedPlace=null,revision=0,lookup=null,controller=null,autoTimer=null,graphPromise=null,last=null,routePending=null,rendering=false,settingDestination=false;
const nativeFind=window.findEntry,nativeClear=window.clearRoute,nativeSet=window.setRouteDestination,nativeRender=window.renderRouteLine,nativeStart=window.routeStartChanged;
const travelMode=()=>$('routestart')?.value||'boardwalk';
const storageKey=(location.pathname.includes('/preview/')?'worldscope-preview-':'worldscope-')+'navigation-start-v35';
function cancel(){revision++;controller?.abort();lookup?.abort();controller=null;lookup=null;clearTimeout(autoTimer);autoTimer=null;routePending=null}
function status(msg,warn=false){routeMessage(msg,warn)}
function writeStart(){try{if(travelMode()!=='picked')localStorage.setItem(storageKey,travelMode())}catch{}}
function syncTo(e){
 if(!e)return;selectedId=String(e.id??'');selectedPlace=e;const sel=$('worldscope-destination');
 if(sel){if(![...sel.options].some(o=>o.value===selectedId)){const o=new Option(e.park+' · '+e.name,selectedId);o.dataset.pinned='1';sel.add(o,1)}sel.value=selectedId}
 $('routedestination').textContent=e.name+' · '+e.park;
 const title=$('ws35-to');if(title)title.textContent=e.name+' · '+e.park;
 const note=$('ws35-location');if(note)note.textContent=e.navigationKind==='area'?'Area or experience, not one exact destination.':located(e)?(e.geo_precision||'Mapped feature · guest entrance unverified'):'Finding a mapped location; destination remains selected.';
 const ext=$('ws35-fallback');if(ext)ext.href='https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(e.name+' '+e.park+' Walt Disney World Florida');
}
function showPanel(){if(window.WorldscopeExplore?.enter){if(!document.body.classList.contains('worldscope-immersive'))window.WorldscopeExplore.enter();window.WorldscopeExplore.toggleRight(true)}else $('routepanel')?.scrollIntoView({block:'start'})}
function schedule(){clearTimeout(autoTimer);autoTimer=setTimeout(()=>{if(selectedPlace&&routeDestination)void plan()},180)}
function installSelection(e){syncTo(e);if(located(e)){settingDestination=true;try{showLocation(e,e.lon,e.lat,e.geo_precision||'Mapped feature')}finally{settingDestination=false}syncTo(e);return true}routeDestination=null;return false}
function isSame(a,b){return String(a?.id??'')===String(b?.id??'')&&a?.name===b?.name}
function matches(p,e){const b=boundsByPark[e.park];return b&&Number.isFinite(Number(p.lon))&&Number.isFinite(Number(p.lat))&&matchesPark(p,e.park)}
function cleanName(s){return String(s).normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f]/g,'').replace(/&/g,' and ').replace(/\s*\(verify[^)]*\)/g,'').replace(/[^a-z0-9]/g,'')}
async function resolve(e,ticket){
 if(e.navigationKind==='area'){status(e.name+' is an area or experience, not a single mapped location. Use the official map or choose a specific nearby venue.',true);return false}
 const cached=e.navigationKind!=='area'&&located(e);if(cached)return true;
 const c=new AbortController();lookup=c;const timer=setTimeout(()=>c.abort(),8500);
 try{
  const b=boundsByPark[e.park],q=e.name.replace(/\s*\(verify[^)]*\)/ig,'').trim();
  const url='https://nominatim.openstreetmap.org/search?'+new URLSearchParams({format:'jsonv2',namedetails:'1',limit:'8',bounded:'1',viewbox:[b[0],b[3],b[2],b[1]].join(','),q});
  const response=await fetch(url,{signal:c.signal});if(!response.ok)throw Error('Map lookup HTTP '+response.status);
  const rows=(await response.json()).filter(p=>matches(p,e)&&[p.name,p.namedetails?.name,p.display_name?.split(',')[0]].some(n=>n&&cleanName(n)===cleanName(q)));
  if(ticket!==revision)return false;
  if(rows.length&&rows.every(r=>Math.hypot((+r.lon-+rows[0].lon)*97800,(+r.lat-+rows[0].lat)*111320)<70)){
   const p=rows[0];Object.assign(e,{lat:+p.lat,lon:+p.lon,geo_precision:'Named OSM lookup · entrance unverified',geo_source:'https://www.openstreetmap.org/'+p.osm_type+'/'+p.osm_id,navigationKind:'point'});
   initRouteOriginOptions();installSelection(e);return true
  }
  status(rows.length?'Multiple matching locations. Use the map search to select a specific pin; TO stays filled.':'No unique mapped point for '+e.name+'. TO stays selected. Use the named Google/Disney map link or place a personal pin.',true)
 }catch(err){if(ticket===revision)status('Location lookup unavailable for '+e.name+'. TO stays selected; use the named map links or place a personal pin.',true)}
 finally{clearTimeout(timer);if(lookup===c)lookup=null}
 return false
}
async function select(id,{open=true,auto=true}={}){
 const e=entry(id);if(!e)return false;cancel();nativeClear(false);$('routebutton').disabled=false;routeDestination=null;last=null;const ticket=revision;
 // Reset stale legacy filters; pinned selected option survives later filter changes.
 if(window.WorldscopeDirections22?.chooseCategory)window.WorldscopeDirections22.chooseCategory('all');
 go('map');$('mappark').value=e.park;window.WorldscopeParkRender32?.choosePark(e.park);syncTo(e);
 $('geosearch').value=e.name+', '+e.park;activeEntry=e;lastSearchToken++;if(open)showPanel();
 if(installSelection(e)){if(auto)schedule();return true}
 status('Selected '+e.name+' · finding its mapped location…');linkActions(e);
 if(e.navigationKind==='area'){await resolve(e,ticket);return false}
 const ok=await resolve(e,ticket);if(ok&&ticket===revision&&auto)schedule();return ok
}
function meters(a,b){return haversine(a,b)}
function pathMeters(coords){let n=0;for(let i=1;i<coords.length;i++)n+=meters({lon:coords[i-1][0],lat:coords[i-1][1]},{lon:coords[i][0],lat:coords[i][1]});return n}
function graphRoute(g,start,dest){
 if(!g?.nodes?.length||!g.edges?.length)return null;
 const ns=g.nodes,n=ns.length,adj=Array.from({length:n},()=>[]);
 for(const [a,b] of g.edges){if(!ns[a]||!ns[b])continue;const w=meters({lon:ns[a][0],lat:ns[a][1]},{lon:ns[b][0],lat:ns[b][1]});if(w>0&&w<400){adj[a].push([b,w]);adj[b].push([a,w])}}
 function nearest(p){const a=ns.map((q,i)=>[i,meters(p,{lon:q[0],lat:q[1]})]).filter(([i,d])=>d<=80&&adj[i].length).sort((a,b)=>a[1]-b[1]);return a.filter(x=>x[1]<=a[0][1]+12).slice(0,4)}
 const a=nearest(start),b=nearest(dest);if(!a.length||!b.length)return null;
 const targets=new Map(b),best=new Float64Array(n).fill(Infinity),prev=new Int32Array(n).fill(-1),heap=[];
 function push(v){heap.push(v);let i=heap.length-1;while(i){const p=(i-1)>>1;if(heap[p][1]<=v[1])break;heap[i]=heap[p];i=p}heap[i]=v}
 function pop(){const top=heap[0],v=heap.pop();if(heap.length){let i=0;while(i*2+1<heap.length){let k=i*2+1;if(k+1<heap.length&&heap[k+1][1]<heap[k][1])k++;if(heap[k][1]>=v[1])break;heap[i]=heap[k];i=k}heap[i]=v}return top}
 for(const [i,d] of a){best[i]=d;push([i,d])}let end=-1,score=Infinity;
 while(heap.length){const [i,c]=pop();if(c!==best[i]||c>=score)continue;if(targets.has(i)&&c+targets.get(i)<score){end=i;score=c+targets.get(i)}for(const [j,w] of adj[i])if(c+w<best[j]){best[j]=c+w;prev[j]=i;push([j,c+w])}}
 if(end<0)return null;const coords=[];for(let i=end;i>=0;i=prev[i])coords.push(ns[i]);coords.reverse();
 const len=pathMeters(coords),direct=meters(start,dest);
 if(coords.length<2||len>Math.max(650,direct*2.8)||len<Math.max(0,direct-230)||len>15000)return null;
 return {coords,meters:len,minutes:Math.max(1,Math.ceil(len/75)),steps:[],source:'OSM offline pedestrian graph',snapStart:meters(start,{lon:coords[0][0],lat:coords[0][1]}),snapEnd:meters(dest,{lon:coords.at(-1)[0],lat:coords.at(-1)[1]})}
}
async function loadGraph(){if(!graphPromise)graphPromise=fetch('walk-graph.json?v=35').then(r=>r.ok?r.json():null).catch(()=>null);return graphPromise}
async function online(start,dest,signal){
 const req={locations:[{lat:start.lat,lon:start.lon},{lat:dest.lat,lon:dest.lon}],costing:'pedestrian',units:'kilometers',language:'en-US'};
 const res=await fetch('https://valhalla1.openstreetmap.de/route?json='+encodeURIComponent(JSON.stringify(req)),{signal});if(!res.ok)throw Error('Walking service HTTP '+res.status);
 const r=window.WorldscopeV24.validRoute(await res.json(),start,dest);if(!r)return null;
 r.source='Valhalla / OpenStreetMap';r.snapStart=meters(start,{lon:r.coords[0][0],lat:r.coords[0][1]});r.snapEnd=meters(dest,{lon:r.coords.at(-1)[0],lat:r.coords.at(-1)[1]});
 if(r.snapStart>120||r.snapEnd>120)return null;return r
}
function renderSafe(coords){
 routePending=coords;routeGeo=coords;if(!map)return;
 if(!map.isStyleLoaded?.()){map.once('idle',()=>{if(routePending===coords)renderSafe(coords)});return}
 if(rendering)return;rendering=true;try{nativeRender(coords);window.WorldscopeV24?.keepRoutesOnTop()}finally{rendering=false}
}
function showResult(r,start,dest){last={...r,start,dest};renderSafe(r.coords);$('buslivebox').style.display='none';$('routesummary').textContent=r.minutes+' min estimated walk · '+(r.meters/1609.344).toFixed(2)+' miles';
 $('routesteps').replaceChildren();for(const s of r.steps||[]){const li=document.createElement('li');li.textContent=s.instruction||'Continue along the mapped path';$('routesteps').append(li)}
 if(!r.steps?.length){const li=document.createElement('li');li.textContent='Follow the highlighted connected pedestrian path. Follow park signs at the ends.';$('routesteps').append(li)}
 status(r.source+' · path endpoints may be '+Math.round(r.snapStart||0)+' m / '+Math.round(r.snapEnd||0)+' m from the selected features. Verify guest entrances and closures.');
 updateExternalLinks()
}
async function plan(){
 const e=selectedPlace||entry($('worldscope-destination')?.value);
 if(!e){status('Choose a destination first.',true);return}
 syncTo(e);if(!routeDestination||routeDestination.name!==e.name||routeDestination.park!==e.park){status('Finding '+e.name+'; your destination is already selected. Use Retry location if needed.',true);return}
 clearTimeout(autoTimer);controller?.abort();const ticket=++revision;const dest={...routeDestination};nativeClear(false);last=null;routePending=null;
 $('routebutton').disabled=true;status('Planning to '+dest.name+'…');
 try{
  let start=await getRouteOrigin();if(ticket!==revision)return;
  if(!withinResort(start.lon,start.lat)){status('Starting point is outside Walt Disney World. Change FROM to BoardWalk, a park place or a picked point.',true);return}
  if(meters(start,dest)<20){status('Start and destination are already close. Follow signs to the venue.');return}
  // Narrow park classification avoids overlapping study windows.
  const a=start.park||classifyPark(start),b=dest.park;
  if(a==='BoardWalk'&&b!=='BoardWalk'){const t=transitPlan(start,dest);if(t){showTransitPlan(start,dest,t);last={start,dest,source:'Disney transport planning',mode:t.mode};return}}
  if(a&&b&&a!==b){showTransferNeeded(start,dest);last={start,dest,source:'Disney transfer guidance',mode:'transfer'};return}
  const c=new AbortController();controller=c;const timer=setTimeout(()=>c.abort(),11000);
  let r=null;try{r=await online(start,dest,c.signal)}catch{}finally{clearTimeout(timer)}
  if(ticket!==revision)return;
  if(!r){const g=await loadGraph();if(ticket!==revision)return;r=graphRoute(g,start,dest)}
  if(ticket!==revision)return;
  if(r)showResult(r,start,dest);
  else{status('No connected guest walking path was found between these points. TO and FROM are preserved. Open Disney directions or choose a nearby mapped start; no line through buildings is drawn.',true);$('routesummary').textContent='Walking route unavailable';updateExternalLinks()}
 }catch(err){if(ticket===revision)status(err.message||'Route unavailable',true)}finally{if(ticket===revision){$('routebutton').disabled=false;controller=null}}
}
function refreshSelection(){if(selectedPlace)syncTo(selectedPlace)}
window.directionsFor=id=>select(id,{open:true,auto:true});
window.findEntry=id=>select(id,{open:false,auto:false});
window.worldscopePickDestination=id=>select(id,{open:true,auto:true});
window.setRouteDestination=function(e,lon,lat,source){const internal=settingDestination;settingDestination=true;try{nativeSet(e,lon,lat,source)}finally{settingDestination=internal}syncTo(e);if(!internal&&selectedId)schedule()};
window.planRoute=plan;
window.routeStartChanged=function(){const resolving=!!lookup;cancel();nativeStart();writeStart();refreshSelection();$('routebutton').disabled=false;if(resolving&&selectedId){void select(selectedId,{open:true,auto:true});return}if(selectedPlace&&routeDestination){if(travelMode()==='gps')void plan();else schedule()}};
window.clearRoute=function(full){if(settingDestination){nativeClear(full);return}cancel();last=null;nativeClear(full);$('routebutton').disabled=false;refreshSelection();if(full&&selectedPlace)status('Route cleared. Destination stays selected; recalculate when ready.')};
function ready(){
 const panel=$('routepanel');if(!panel||$('ws35-to'))return;
 const dest=$('routedestination');const box=document.createElement('div');box.className='ws35-selected';box.innerHTML='<small>DESTINATION</small><strong id="ws35-to">Choose a place</strong><small id="ws35-location">Tap Directions on any directory card.</small><div class="toolbar"><button class="tiny" type="button" id="ws35-retry">Retry location</button><a class="tiny" id="ws35-fallback" target="_blank" rel="noopener noreferrer">Named map search ↗</a></div>';
 dest.before(box);dest.hidden=true;const old=$('worldscope-v22-route-status');if(old)old.hidden=true;
 const picker=$('worldscope-destination')?.closest('.worldscope-dest-picker');if(picker){const det=document.createElement('details');det.className='ws35-change';const s=document.createElement('summary');s.textContent='Change destination';det.append(s);picker.before(det);det.append(picker)}
 $('ws35-retry').onclick=()=>{if(selectedId)void select(selectedId,{open:true,auto:true})};
 const sel=$('worldscope-destination');sel?.addEventListener('change',e=>{e.stopImmediatePropagation();if(sel.value)void select(sel.value,{open:true,auto:true})},true);
 // Older filter functions rebuild options asynchronously: preserve the selected item.
 for(const id of ['worldscope-destination-search','worldscope-destination-park','worldscope-v22-category'])$(id)?.addEventListener(id.endsWith('search')?'input':'change',()=>queueMicrotask(refreshSelection));
 $('routebutton').textContent='↗ Recalculate route';
 try{const saved=localStorage.getItem(storageKey);if(saved&&[...$('routestart').options].some(o=>o.value===saved))$('routestart').value=saved}catch{}
 $('routefeedback').textContent='Select a destination once. Your starting point stays selected; changing FROM recalculates automatically.';
}
document.addEventListener('DOMContentLoaded',ready,{once:true});window.addEventListener('worldscope-ready',()=>{ready();refreshSelection();try{const saved=localStorage.getItem(storageKey);if(saved&&[...$('routestart').options].some(o=>o.value===saved))$('routestart').value=saved}catch{}});
window.WorldscopeNavigation35={select,plan,graphRoute,get state(){return{selectedId,selectedName:selectedPlace?.name||null,from:travelMode(),hasLocation:!!routeDestination,last,revision}}};
})();
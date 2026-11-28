/* Single geographic mesh layer, using source buildings + named ride and landmark studies. */
(function(){'use strict';
const $=id=>document.getElementById(id),ID='worldscope-v32-scene',parks={
'Magic Kingdom':{id:'magic-kingdom',bounds:[[-81.5859,28.4148],[-81.5745,28.4230]]},
'EPCOT':{id:'epcot',bounds:[[-81.5550,28.3658],[-81.5438,28.3782]]},
'Hollywood Studios':{id:'hollywood-studios',bounds:[[-81.5654,28.3523],[-81.5531,28.3625]]},
'Animal Kingdom':{id:'animal-kingdom',bounds:[[-81.6000,28.3500],[-81.5828,28.3627]]},
'Disney Springs':{id:'disney-springs',bounds:[[-81.5323,28.3667],[-81.5155,28.3780]]},
'BoardWalk':{id:'boardwalk',bounds:[[-81.5619,28.3630],[-81.5490,28.3718]]}};
const sceneFor=p=>parks[p]||parks.EPCOT,currentPark=()=>$('mappark')?.value||'EPCOT',mapRef=()=>typeof map!=='undefined'?map:null;
const named=/seven dwarfs|big thunder|haunted mansion|pirates of the caribbean|peter pan|small world|guardians of the galaxy|frozen ever after|ratatouille|rise of the resistance|millennium falcon|slinky dog|runaway railway/i;
let attached=null,layer=null,desired=null,loaded=null,revision=0,fetching=null,error='',labels=true,cache=new Map(),meshCache=new Map(),lastStats={buildings:0,models:0,hidden:0,unknown:0},frames=0;
function status(s){const e=$('ws32-scene-status');if(e)e.textContent=s;const live=$('ws34-live');if(live)live.textContent=s}
function project(lon,lat,origin){return [(lon-origin[0])*111319.49*Math.cos(origin[1]*Math.PI/180),(lat-origin[1])*111319.49]}
function decode(d){if(d?.version!==1||d.fixture!==false||!Array.isArray(d.origin)||d.origin.length!==2||!d.origin.every(Number.isFinite)||!Array.isArray(d.features)||!d.features.length||!Number.isInteger(d.vertexCount)||d.vertexCount<3||d.vertexCount>1500000||d.vertexCount%3)throw Error('Invalid building scene');
 const raw=Uint8Array.from(atob(d.vertices),c=>c.charCodeAt(0));if(raw.length!==d.vertexCount*24)throw Error('Building buffer length mismatch');
 const v=new Float32Array(raw.buffer);for(const x of v)if(!Number.isFinite(x))throw Error('Nonfinite vertex');
 for(const f of d.features)if(!Number.isInteger(f.start)||!Number.isInteger(f.count)||f.start<0||f.count<3||f.count%3||f.start+f.count>d.vertexCount||!Array.isArray(f.center)||!f.center.every(Number.isFinite))throw Error('Invalid feature range');return {...d,v}}
function selectedModels(park,origin){const out=[],land=window.WorldscopeV22,ride=window.WorldscopeRideAtlas25;
 for(const l of land?.catalog||[]){if(l.park!==park)continue;const key='land:'+l.id;let mesh=meshCache.get(key);if(!mesh){mesh=land.build(l.type);meshCache.set(key,mesh)}out.push({...l,mesh,xy:project(l.lon,l.lat,origin),scale:1})}
 for(const r of ride?.catalog||[]){if(r.park!==park||r.category!=='Rides'||!r.mapped||r.duplicate||!named.test(r.name))continue;
  const source=typeof items!=='undefined'?items.find(e=>String(e.id)===r.id):null;if(source?.locationConfidence?.includes('user-placed'))continue;
  const key='ride:'+r.id;let mesh=meshCache.get(key);if(!mesh){mesh=ride.buildRide(r.type,r.id+':'+r.name);meshCache.set(key,mesh)}if(mesh.detail!=='named')continue;
  out.push({...r,mesh,xy:project(r.lon,r.lat,origin),scale:1})}return out}
function boundsFor(m){const v=m.mesh.vertices;let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;for(let i=0;i<v.length;i+=9){x0=Math.min(x0,v[i]*m.scale);x1=Math.max(x1,v[i]*m.scale);y0=Math.min(y0,v[i+1]*m.scale);y1=Math.max(y1,v[i+1]*m.scale)}return [m.xy[0]+x0,m.xy[1]+y0,m.xy[0]+x1,m.xy[1]+y1]}
function combine(d,models){if(d.collisionCleaned===true){const allowed=new Set(d.allowedModels||[]);models=models.filter(m=>allowed.has(String(m.id)))}const masks=d.collisionCleaned===true?[]:models.map(boundsFor),kept=[];let count=0,unknown=0,hidden=d.audit?.maskedFeatures||0;
 for(const f of d.features){const [x,y]=f.center;let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
  for(let i=f.start*6;i<(f.start+f.count)*6;i+=6){x0=Math.min(x0,d.v[i]);x1=Math.max(x1,d.v[i]);y0=Math.min(y0,d.v[i+1]);y1=Math.max(y1,d.v[i+1])}
  const area=Math.max(.01,(x1-x0)*(y1-y0));const covered=masks.some(b=>{const o=Math.max(0,Math.min(x1,b[2])-Math.max(x0,b[0]))*Math.max(0,Math.min(y1,b[3])-Math.max(y0,b[1]));return o/area>.42||(x>b[0]&&x<b[2]&&y>b[1]&&y<b[3]&&o/area>.15)});
  if(covered){hidden++;continue}kept.push(f);count+=f.count;if(f.mode==='footprint-only')unknown++}
 const v=new Float32Array((count+models.reduce((a,m)=>a+m.mesh.indices.length,0))*6);let k=0;
 for(const f of kept)for(let i=f.start*6;i<(f.start+f.count)*6;i+=6){v[k++]=d.v[i];v[k++]=d.v[i+1];v[k++]=d.v[i+2]+.04;if(f.mode==='footprint-only'){v[k++]=.87;v[k++]=.76;v[k++]=.63}else{v[k++]=Math.min(1,d.v[i+3]*.84+.15);v[k++]=Math.min(1,d.v[i+4]*.84+.13);v[k++]=Math.min(1,d.v[i+5]*.84+.10)}}
 for(const m of models){const a=m.mesh.vertices;for(const j of m.mesh.indices){const i=j*9,n=Math.max(0,-.31*a[i+3]+.43*a[i+4]+.85*a[i+5]),lit=.59+.41*n;v[k++]=m.xy[0]+a[i]*m.scale;v[k++]=m.xy[1]+a[i+1]*m.scale;v[k++]=a[i+2]*m.scale+.1;v[k++]=Math.min(1,a[i+6]*lit+.04);v[k++]=Math.min(1,a[i+7]*lit+.04);v[k++]=Math.min(1,a[i+8]*lit+.04)}}
 return {v,origin:d.origin,stats:{buildings:kept.length,models:models.length,hidden,unknown},modelNames:models.map(m=>m.name),audit:d.audit||null}}
function multiply(A,B){const o=new Float64Array(16);for(let j=0;j<4;j++)for(let i=0;i<4;i++)for(let k=0;k<4;k++)o[j*4+i]+=Number(A[k*4+i])*Number(B[j*4+k]);return o}
function compile(gl,type,src){const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s}
function makeLayer(data){return{id:ID,type:'custom',renderingMode:'3d',data,onAdd(m,gl){
 const a=compile(gl,gl.VERTEX_SHADER,'attribute vec3 pos;attribute vec3 rgb;uniform mat4 matrix;varying vec3 color;void main(){color=rgb;gl_Position=matrix*vec4(pos,1.0);}'),b=compile(gl,gl.FRAGMENT_SHADER,'precision mediump float;varying vec3 color;void main(){gl_FragColor=vec4(color,1.0);}');
 this.program=gl.createProgram();gl.attachShader(this.program,a);gl.attachShader(this.program,b);gl.linkProgram(this.program);gl.deleteShader(a);gl.deleteShader(b);if(!gl.getProgramParameter(this.program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(this.program));
 this.pos=gl.getAttribLocation(this.program,'pos');this.rgb=gl.getAttribLocation(this.program,'rgb');this.matrix=gl.getUniformLocation(this.program,'matrix');this.buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer);gl.bufferData(gl.ARRAY_BUFFER,data.v,gl.STATIC_DRAW);
 const c=maplibregl.MercatorCoordinate.fromLngLat(data.origin,0),s=c.meterInMercatorCoordinateUnits();this.model=new Float64Array([s,0,0,0,0,-s,0,0,0,0,s,0,c.x,c.y,c.z,1]);
 },render(gl,arg){const p=Array.isArray(arg)||ArrayBuffer.isView(arg)?arg:arg?.defaultProjectionData?.mainMatrix;if(!p||p.length!==16||!this.program)return;gl.useProgram(this.program);gl.enable(gl.DEPTH_TEST);gl.depthMask(true);gl.disable(gl.CULL_FACE);gl.uniformMatrix4fv(this.matrix,false,new Float32Array(multiply(p,this.model)));gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer);gl.enableVertexAttribArray(this.pos);gl.vertexAttribPointer(this.pos,3,gl.FLOAT,false,24,0);gl.enableVertexAttribArray(this.rgb);gl.vertexAttribPointer(this.rgb,3,gl.FLOAT,false,24,12);gl.drawArrays(gl.TRIANGLES,0,data.v.length/6);frames++},
 onRemove(m,gl){if(this.buffer)gl.deleteBuffer(this.buffer);if(this.program)gl.deleteProgram(this.program);this.program=null;this.buffer=null}}}
let styleReady=false,pending=null,retryTimer=null,holdCameraUntil=0;
function remove(){const m=mapRef();if(m?.getLayer(ID))try{m.removeLayer(ID)}catch{}layer=null;loaded=null}
function elevateRoutes(){const m=mapRef();if(!m?.getStyle)return;for(const l of m.getStyle()?.layers||[]){if(/^(worldscope-route-|worldscope-v18-(?:link|bus|walk)-|ws24-waypoint)/.test(l.id))try{m.moveLayer(l.id)}catch{}}}
function add(data,park){const m=mapRef();if(!m||!styleReady)return false;
 try{remove();layer=makeLayer(data);const before=m.getStyle().layers.find(l=>l.type==='symbol')?.id;m.addLayer(layer,before);if(!m.getLayer(ID))throw Error('Layer not installed');loaded=park;lastStats=data.stats;error='';pending=null;status(park+' · 3D ready · '+data.stats.models+' landmark / ride models');elevateRoutes();m.triggerRepaint();return true}catch(e){error=String(e.message||e);remove();status('3D pending · retrying after map loads');return false}}
function retry(){if(retryTimer)return;retryTimer=setTimeout(()=>{retryTimer=null;sync()},450)}
async function sync(){
 const m=mapRef(),park=currentPark(),id=sceneFor(park).id,three=window.WorldscopeV23?.visualMode==='park3d';
 if(!three){desired=null;revision++;fetching=null;pending=null;remove();status('Flat park map · no imagery');return}
 if(!m||!styleReady)return;
 if(loaded===park&&m.getLayer(ID))return;
 if(pending?.park===park){if(!add(pending.data,park))retry();return}
 if(fetching===park)return;
 desired=park;fetching=park;const ticket=++revision;pending=null;error='';status('Loading '+park+' 3D…');
 try{let scene=cache.get(id);if(!scene){const response=await fetch('render-scenes/'+id+'.json?v=341',{cache:'force-cache'});if(!response.ok)throw Error('Scene HTTP '+response.status);scene=decode(await response.json());cache.set(id,scene);if(cache.size>3)cache.delete(cache.keys().next().value)}
  if(ticket!==revision||currentPark()!==park||window.WorldscopeV23?.visualMode!=='park3d')return;
  const data=combine(scene,selectedModels(park,scene.origin));pending={park,data};if(!add(data,park))retry();
 }catch(e){if(ticket!==revision)return;error=String(e.message||e);status('3D scene unavailable · tap Retry 3D');}
 finally{if(ticket===revision)fetching=null}
}
function choosePark(p){const el=$('mappark');if(el&&parks[p])el.value=p;holdCameraUntil=Date.now()+1800}
function inferPark(){if(Date.now()<holdCameraUntil)return;const c=mapRef()?.getCenter?.();if(!c)return;const inside=Object.entries(parks).filter(([p,{bounds:b}])=>c.lng>=b[0][0]&&c.lng<=b[1][0]&&c.lat>=b[0][1]&&c.lat<=b[1][1]);if(inside.length===1&&inside[0][0]!==currentPark()){$('mappark').value=inside[0][0];sync()}}
function focusPark(animated=true,p){if(p)choosePark(p);else holdCameraUntil=Date.now()+1800;const m=mapRef();if(!m?.fitBounds)return false;const w=m.getContainer?.().clientWidth||390;try{m.fitBounds(sceneFor(currentPark()).bounds,{padding:{top:w<600?85:100,bottom:40,left:25,right:25},maxZoom:17.5,pitch:window.WorldscopeV23?.visualMode==='park3d'?52:0,bearing:0,duration:animated?650:0});sync();return true}catch{return false}}
function focusLandmark(id){const l=window.WorldscopeV22?.catalog.find(x=>x.id===id);if(!l)return;choosePark(l.park);if(typeof mapStatus==='function')mapStatus(l.name+' · '+l.park+' · illustrative landmark, not a verified entrance');if(typeof go==='function')go('map');if(!mapRef()&&typeof initMap==='function')initMap();window.WorldscopeV23?.setVisual('park3d');sync();mapRef()?.flyTo({center:[l.lon,l.lat],zoom:id==='earth'?17.65:18.0,pitch:52,bearing:0,duration:750})}
function toggleLabels(){labels=!labels;const m=mapRef();for(const l of m?.getStyle()?.layers||[]){if(l.type==='symbol')try{m.setLayoutProperty(l.id,'visibility',labels?'visible':'none')}catch{}}const b=$('ws32-labels');if(b)b.textContent='Map labels: '+(labels?'ON':'OFF')}
function arrange(){const menu=$('ws27-options');if(menu){for(const [id,txt,fn] of [['ws32-fit','Fit current park',()=>focusPark(true)],['ws32-labels','Map labels: ON',toggleLabels],['ws32-directions','Directions',()=>{menu.open=false;if(window.WorldscopeExplore?.enter&&!document.body.classList.contains('worldscope-immersive'))window.WorldscopeExplore.enter();window.WorldscopeExplore?.toggleRight(true);$('routepanel')?.scrollIntoView({block:'nearest'})}]]){
 if($(id))continue;const b=document.createElement('button');b.id=id;b.type='button';b.className='btn secondary';b.textContent=txt;b.addEventListener('click',fn);menu.append(b)}
 if(!$('ws34-live')){const n=document.createElement('div');n.id='ws34-live';n.setAttribute('role','status');n.textContent='3D scene loading…';document.querySelector('#map .mapwrap')?.append(n)}if(!$('ws34-retry')){const b=document.createElement('button');b.id='ws34-retry';b.textContent='Retry 3D';b.onclick=()=>{error='';window.WorldscopeV23?.setVisual('park3d');sync()};menu.append(b)}if(!$('ws32-scene-status')){const e=document.createElement('small');e.id='ws32-scene-status';e.setAttribute('role','status');e.textContent='Rendered park · no imagery';menu.append(e)}}bind()}
function bind(){const m=mapRef();if(!m||attached===m)return;attached=m;styleReady=!!m.isStyleLoaded?.();
 m.on('load',()=>{styleReady=true;if(!loaded&&!fetching)focusPark(false);sync()});
 m.on('style.load',()=>{styleReady=true;loaded=null;sync()});
 m.on('idle',()=>{if(styleReady&&window.WorldscopeV23?.visualMode==='park3d'&&(!layer||!m.getLayer(ID))&&!fetching&&!error)sync()});
 m.on('moveend',()=>{inferPark();sync()});m.on('resize',()=>sync());
 m.on('webglcontextrestored',()=>{layer=null;loaded=null;styleReady=true;sync()});
 if(styleReady)sync()
}
const init=window.initMap;if(typeof init==='function')window.initMap=function(){const result=init();bind();return result};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',arrange,{once:true});else arrange();window.addEventListener('worldscope-ready',()=>{arrange();sync()});
window.WorldscopeParkRender32={sync,focusPark,focusLandmark,choosePark,decode,combine,selectedModels,parks,get state(){return{loaded,desired,frames,error,layerPresent:!!mapRef()?.getLayer(ID),...lastStats,modelNames:layer?.data.modelNames||[],audit:layer?.data.audit||null}}};})();
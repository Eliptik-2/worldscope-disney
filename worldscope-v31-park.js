/* Worldscope v3.1: visually accurate photographic map first, clean atlas second. */
(function(){'use strict';
const $=id=>document.getElementById(id),PARKS={
'Magic Kingdom':[[-81.5859,28.4148],[-81.5745,28.4230]],
'EPCOT':[[-81.5550,28.3658],[-81.5438,28.3782]],
'Hollywood Studios':[[-81.5654,28.3523],[-81.5531,28.3625]],
'Animal Kingdom':[[-81.6000,28.3500],[-81.5828,28.3627]],
'Disney Springs':[[-81.5323,28.3667],[-81.5155,28.3780]],
'BoardWalk':[[-81.5619,28.3630],[-81.5490,28.3718]]
};
let attached=null,labels=true,saved=new Map(),countyErrors=0;
function focusPark(animated=true){const m=typeof map!=='undefined'?map:null,p=$('mappark')?.value,b=PARKS[p]||PARKS.EPCOT;if(!m?.fitBounds)return false;const width=m.getContainer?.().clientWidth||390;const padding={top:width<600?80:100,bottom:35,left:20,right:20};try{m.fitBounds(b,{padding,maxZoom:17.5,duration:animated?650:0,pitch:['tilt','buildings'].includes(window.WorldscopeV23?.visualMode)?48:0,bearing:0});return true}catch{return false}}
function refresh(){const m=typeof map!=='undefined'?map:null;if(!m?.isStyleLoaded?.())return false;
 const photo=['aerial','tilt','usgs'].includes(window.WorldscopeV23?.visualMode);
 for(const l of m.getStyle()?.layers||[]){
  if(l.id.startsWith('worldscope')||l.id.startsWith('ws'))continue;
  if(l.type==='symbol'){
   if(!saved.has(l.id))saved.set(l.id,{visibility:m.getLayoutProperty(l.id,'visibility')||'visible',color:m.getPaintProperty(l.id,'text-color'),halo:m.getPaintProperty(l.id,'text-halo-color'),width:m.getPaintProperty(l.id,'text-halo-width')});
   const prior=saved.get(l.id),wanted=labels?prior.visibility:'none';
   try{if((m.getLayoutProperty(l.id,'visibility')||'visible')!==wanted)m.setLayoutProperty(l.id,'visibility',wanted);
    const set=(p,v)=>{if(v!==undefined&&JSON.stringify(m.getPaintProperty(l.id,p))!==JSON.stringify(v))m.setPaintProperty(l.id,p,v)};
    if(l.layout?.['text-field']){set('text-color',photo?'#fff5df':prior.color);set('text-halo-color',photo?'#17232d':prior.halo);set('text-halo-width',photo?1.7:prior.width)}
   }catch{}
  }else if(l.type==='fill'&&!photo){
   // Color only actual vector data, never draw imaginary paths or water.
   const c=l['source-layer']==='water'?'#80b7cc':l['source-layer']==='building'?'#ded3c0':null;
   if(c)try{if(m.getPaintProperty(l.id,'fill-color')!==c)m.setPaintProperty(l.id,'fill-color',c)}catch{}
  }
 }
 window.WorldscopeV24?.keepRoutesOnTop();return true
}
function arrange(){const menu=$('ws27-options');if(menu){
 for(const [id,txt,action] of [['ws31-fit','Fit current park',()=>focusPark(true)],['ws31-labels','Map labels: ON',()=>{labels=!labels;const b=$('ws31-labels');if(b){b.textContent='Map labels: '+(labels?'ON':'OFF');b.setAttribute('aria-pressed',String(labels))}refresh()}],['ws31-buildings','Simplified 3D building study',()=>window.WorldscopeV23?.setVisual('buildings')],['ws31-usgs','USGS backup aerial',()=>window.WorldscopeV23?.setVisual('usgs')]]){
  if($(id))continue;const b=document.createElement('button');b.id=id;b.type='button';b.className='btn secondary';b.textContent=txt;b.addEventListener('click',action);menu.append(b);
 }
 const l=$('ws24-landmarks')?.querySelector('summary');if(l)l.textContent='Optional landmark models';
 const studio=$('ws25-open');if(studio)studio.textContent='Separate 3D model gallery';
 const study=$('ws28-twin');if(study)study.textContent='Architecture research viewer ↗';
 }bind()}
function bind(){const m=typeof map!=='undefined'?map:null;if(!m||attached===m)return;attached=m;
 m.on('load',refresh);m.on('style.load',()=>{saved.clear();refresh()});
 m.on('error',e=>{const id=e?.sourceId||e?.source?.id;if(id!=='worldscope-v19-hd')return;if(++countyErrors===3){const s=$('ws23-map-desc');if(s)s.textContent='County aerial temporarily unavailable · USGS imagery underneath';}});
 if(m.isStyleLoaded?.())refresh()
}
const init=window.initMap;if(typeof init==='function')window.initMap=function(){const r=init();bind();return r};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',arrange,{once:true});else arrange();window.addEventListener('worldscope-ready',arrange);
window.WorldscopeParkVisual31={focusPark,refresh,arrange,parks:PARKS,get state(){return{labels,countyErrors}}};
})();
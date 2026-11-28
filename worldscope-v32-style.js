/* Original Worldscope vector-only park cartography. */
(function(){'use strict';
const S='openmaptiles',c={land:'#dce9c7',wood:'#8db77e',grass:'#b9d49d',water:'#79bed2',path:'#fff1d4',road:'#f2e1c3',roof:'#dfc5a6',edge:'#b3a18d'};
const F=(id,src,paint,filter,minzoom)=>({id:'ws32-'+id,type:'fill',source:S,'source-layer':src,paint,...(filter?{filter}:{}),...(minzoom?{minzoom}:{})});
const L=(id,src,paint,filter,minzoom)=>({id:'ws32-'+id,type:'line',source:S,'source-layer':src,layout:{'line-join':'round','line-cap':'round'},paint,...(filter?{filter}:{}),...(minzoom?{minzoom}:{})});
const cls=(...x)=>['in',['get','class'],['literal',x]],geom=t=>['==',['geometry-type'],t];
const width=(a,b,d)=>['interpolate',['exponential',1.5],['zoom'],12,a,16,b,20,d];
const path=cls('path','pedestrian'),road=cls('motorway','trunk','primary','secondary','tertiary','minor','service','track','residential','unclassified','living_street');
const name=['coalesce',['get','name:en'],['get','name_en'],['get','name'],''];
const symbol=(id,src,minzoom,filter,size,halo='#edf2d9')=>({id:'ws32-'+id,type:'symbol',source:S,'source-layer':src,minzoom,...(filter?{filter}:{}),layout:{'text-field':name,'text-font':['Noto Sans Regular'],'text-size':size,'text-max-width':10,'text-padding':4,'text-optional':true},paint:{'text-color':'#374b49','text-halo-color':halo,'text-halo-width':1.5}});
function create(){return {version:8,name:'Worldscope Storybook Park',glyphs:'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',sources:{[S]:{type:'vector',url:'https://tiles.openfreemap.org/planet',attribution:'© OpenStreetMap contributors · OpenFreeMap'}},layers:[
 {id:'ws32-land',type:'background',paint:{'background-color':c.land}},
 F('landuse','landuse',{'fill-color':['match',['get','class'],'residential','#e9e4d0','commercial','#e8dcc5','industrial','#ddd9c7','grass','#b8d49e','#d6e5c0'],'fill-opacity':.7}),
 F('woodland','landcover',{'fill-color':['match',['get','class'],'wood',c.wood,'grass',c.grass,'farmland','#cbdca6','sand','#f2e4c5','wetland','#a7cbb0','#d0dfb7'],'fill-opacity':.95}),
 F('park','park',{'fill-color':'#b3d69b','fill-opacity':.23}),
 F('water','water',{'fill-color':c.water}),
 L('water-edge','water',{'line-color':'#6aa6b8','line-width':width(.25,.9,2.2)},null,13),
 L('streams','waterway',{'line-color':c.water,'line-width':width(.6,2.2,8)}),
 F('plazas','transportation',{'fill-color':c.path,'fill-outline-color':'#dfcba9'},['all',geom('Polygon'),path],13),
 L('roads-case','transportation',{'line-color':'#c8bd9e','line-width':width(1.7,6.4,27)},['all',geom('LineString'),road],12),
 L('roads','transportation',{'line-color':c.road,'line-width':width(1,4.5,23)},['all',geom('LineString'),road],12),
 L('path-case','transportation',{'line-color':'#c2b995','line-width':width(.7,3.2,13)},['all',geom('LineString'),path],13),
 L('paths','transportation',{'line-color':c.path,'line-width':width(.45,2.3,10)},['all',geom('LineString'),path],13),
 L('rail','transportation',{'line-color':'#9e998a','line-width':width(.35,1.1,4),'line-dasharray':[2,2]},cls('rail','transit'),14),
 F('footprints','building',{'fill-color':c.roof,'fill-outline-color':c.edge,'fill-opacity':.94},null,13),
 symbol('water-label','water_name',13,null,12,'#b9e2e9'),symbol('place-label','place',13,null,13),
 symbol('poi-label','poi',15,['all',['!=',name,''],cls('attraction','park','museum','monument','theme_park','zoo','castle','historic','landmark','amusement_park')],['interpolate',['linear'],['zoom'],15,11,19,14]),
 symbol('walk-label','transportation_name',17,['!=',name,''],11)
 ]}}
window.WorldscopeParkStyle32={create,color:c};})();
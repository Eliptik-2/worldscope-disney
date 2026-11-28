/* One map scene; landmark selection does not disable buildings. */
(function(){'use strict';const $=id=>document.getElementById(id);
function arrange(){const wrap=document.querySelector('#map .mapwrap');if(!wrap)return;let menu=$('ws27-options');if(!menu){menu=document.createElement('details');menu.id='ws27-options';const s=document.createElement('summary');s.textContent='Landmarks & map options';menu.append(s);wrap.append(menu)}
 for(const id of ['ws25-open','ws24-landmarks']){const c=$(id);if(c&&c.parentElement!==menu)menu.append(c)}
 const studio=$('ws25-open');if(studio)studio.textContent='Inspect attraction models';
 const landmark=$('ws24-landmarks');if(landmark){const s=landmark.querySelector('summary');if(s)s.textContent='Fly to landmark'}
 const picker=$('worldscope-v21-landmark');if(picker&&!picker.dataset.ws32){picker.dataset.ws32='1';picker.addEventListener('change',()=>{menu.open=false})}
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',arrange,{once:true});else arrange();
window.addEventListener('worldscope-ready',arrange);window.WorldscopeCleanView27={arrange,resetLandmarks(){},get state(){return{landmarkMode:false}}};})();
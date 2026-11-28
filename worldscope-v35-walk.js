/* Projection-based pedestrian router. Uses existing OSM segments only. */
(function(){'use strict';
const cache=new WeakMap();
const R=Math.PI/180;
function meters(a,b){const p=(b[1]-a[1])*R,q=(b[0]-a[0])*R,h=Math.sin(p/2)**2+Math.cos(a[1]*R)*Math.cos(b[1]*R)*Math.sin(q/2)**2;return 12742000*Math.asin(Math.min(1,Math.sqrt(h)))}
function prepare(g){
 if(cache.has(g))return cache.get(g);
 const nodes=g.nodes,adj=Array.from({length:nodes.length},()=>[]),edges=[];
 for(const [a,b] of g.edges){if(!nodes[a]||!nodes[b]||a===b)continue;const w=meters(nodes[a],nodes[b]);if(!Number.isFinite(w)||w<=0||w>400)continue;const e={a,b,w,i:edges.length};edges.push(e);adj[a].push([b,w]);adj[b].push([a,w])}
 const components=new Int32Array(nodes.length).fill(-1);let group=0;for(let i=0;i<nodes.length;i++){if(components[i]>=0||!adj[i].length)continue;const stack=[i];components[i]=group;while(stack.length){const j=stack.pop();for(const [k] of adj[j])if(components[k]<0){components[k]=group;stack.push(k)}}group++}const r={nodes,edges,adj,components};cache.set(g,r);return r
}
function project(p,a,b){const k=111319.49*Math.cos(p[1]*R),l=111319.49,dx=(b[0]-a[0])*k,dy=(b[1]-a[1])*l,x=(p[0]-a[0])*k,y=(p[1]-a[1])*l,z=dx*dx+dy*dy;if(!z)return null;const t=Math.max(0,Math.min(1,(x*dx+y*dy)/z));const xy=[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];return{t,xy,d:Math.hypot(x-t*dx,y-t*dy)}}
function nearest(net,p){const groups=new Map();for(const e of net.edges){const r=project(p,net.nodes[e.a],net.nodes[e.b]);if(!r||r.d>100)continue;const c=net.components[e.a];if(!groups.has(c))groups.set(c,[]);groups.get(c).push({...r,e})}return [...groups.values()].map(a=>a.sort((x,y)=>x.d-y.d).filter((r,i,list)=>r.d<=list[0].d+15).slice(0,8)).sort((a,b)=>a[0].d-b[0].d).slice(0,8).flat()}
function bearing(a,b){const x=(b[0]-a[0])*Math.cos((a[1]+b[1])*R/2),y=b[1]-a[1];return(Math.atan2(x,y)*180/Math.PI+360)%360}
function instructions(coords){const out=[];if(coords.length<2)return out;let distance=0,prior=null;for(let i=1;i<coords.length;i++){const d=meters(coords[i-1],coords[i]);if(d<1)continue;const br=bearing(coords[i-1],coords[i]);if(prior!==null){const turn=(br-prior+540)%360-180;if(Math.abs(turn)>48&&distance>=25){out.push({instruction:'Continue along the mapped walkway for about '+Math.round(distance/5)*5+' m, then bear '+(turn>0?'right':'left')+'.'});distance=0}}distance+=d;prior=br}if(distance>1)out.push({instruction:'Follow the remaining mapped path for about '+Math.max(5,Math.round(distance/5)*5)+' m; follow venue signs for the final approach.'});return out.slice(0,25)}
function route(g,start,dest){
 if(!g?.nodes?.length||!g.edges?.length||![start?.lon,start?.lat,dest?.lon,dest?.lat].every(Number.isFinite))return null;
 const net=prepare(g),n=net.nodes.length,p=[start.lon,start.lat],q=[dest.lon,dest.lat],aa=nearest(net,p),bb=nearest(net,q);if(!aa.length||!bb.length)return null;
 const best=new Float64Array(n).fill(Infinity),prev=new Int32Array(n).fill(-1),root=new Map(),targets=new Map(),heap=[];let winner=null;
 function push(v){heap.push(v);let i=heap.length-1;while(i){const j=(i-1)>>1;if(heap[j][1]<=v[1])break;heap[i]=heap[j];i=j}heap[i]=v}
 function pop(){const top=heap[0],v=heap.pop();if(heap.length){let i=0;while(i*2+1<heap.length){let k=i*2+1;if(k+1<heap.length&&heap[k+1][1]<heap[k][1])k++;if(heap[k][1]>=v[1])break;heap[i]=heap[k];i=k}heap[i]=v}return top}
 function ends(r){return[[r.e.a,r.t*r.e.w],[r.e.b,(1-r.t)*r.e.w]]}
 for(const r of aa)for(const [i,w] of ends(r)){const c=w+3*r.d;if(c<best[i]){best[i]=c;prev[i]=-1;root.set(i,r);push([i,c])}}
 for(const r of bb)for(const [i,w] of ends(r)){if(!targets.has(i))targets.set(i,[]);targets.get(i).push({r,w:w+3*r.d})}
 for(const a of aa)for(const b of bb)if(a.e.i===b.e.i){const c=Math.abs(a.t-b.t)*a.e.w+3*(a.d+b.d);if(!winner||c<winner.cost)winner={cost:c,a,b,node:-1}}
 while(heap.length){const [i,c]=pop();if(c!==best[i]||winner&&c>=winner.cost)continue;for(const t of targets.get(i)||[]){const cost=c+t.w;if(!winner||cost<winner.cost)winner={cost,b:t.r,node:i}}
  for(const [j,w] of net.adj[i])if(c+w<best[j]){best[j]=c+w;prev[j]=i;root.delete(j);push([j,c+w])}}
 if(!winner)return null;let coords=[],a=winner.a,b=winner.b;
 if(winner.node>=0){let i=winner.node;while(i>=0){coords.push(net.nodes[i]);if(prev[i]===-1){a=root.get(i);break}i=prev[i]}coords.reverse()}
 if(!a)return null;coords=[a.xy,...coords,b.xy].filter((v,i,list)=>!i||meters(v,list[i-1])>.10);
 let length=0;for(let i=1;i<coords.length;i++)length+=meters(coords[i-1],coords[i]);
 const direct=meters(p,q),nearby=length<2&&direct<60;
 // No unsurveyed connection from the venue center to the path is drawn. Reject implausible detours.
 if(nearby)return{coords:[],meters:0,minutes:0,nearby:true,snapStart:a.d,snapEnd:b.d,source:'Local OSM pedestrian graph',steps:[]};
 if(coords.length<2||length>Math.max(250,direct*2.8)||length+ a.d+b.d+5<direct||length>15000)return null;
 return{coords,meters:length,minutes:Math.max(1,Math.ceil(length/75)),steps:instructions(coords),source:'Local OSM pedestrian graph',snapStart:a.d,snapEnd:b.d}
}
const api={route};if(typeof module!=='undefined'&&module.exports)module.exports=api;else window.WorldscopeWalk351=api;
})();
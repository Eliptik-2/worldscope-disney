// Export the actual local model silhouette points, not guessed rectangles.
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const root=process.argv[2],items=JSON.parse(fs.readFileSync(path.join(root,'data.json'),'utf8')),window={addEventListener(){}},document={readyState:'loading',addEventListener(){},getElementById(){return null},querySelector(){return null}};
const ctx=vm.createContext({window,document,items,console,Map,atob,Uint8Array,Float32Array,validCoords:e=>Number.isFinite(e.lon)&&Number.isFinite(e.lat)});
for(const p of ['worldscope-earth-asset.js','worldscope-v23-models.js','worldscope-v25-rides.js','worldscope-v32-render.js'])vm.runInContext(fs.readFileSync(path.join(root,p),'utf8'),ctx,{filename:p});
window.WorldscopeRideAtlas25.refreshCatalog();
const api=window.WorldscopeParkRender32,output={};
for(const [park,p] of Object.entries(api.parks)){
 const d=JSON.parse(fs.readFileSync(path.join(root,'architecture/scenes',p.id+'.json'),'utf8'));
 const models=api.selectedModels(park,d.origin);
 output[p.id]=models.map(m=>{const v=m.mesh.vertices,pts=[],seen=new Set();for(let i=0;i<v.length;i+=9){const x=Math.round((m.xy[0]+v[i]*m.scale)*100)/100,y=Math.round((m.xy[1]+v[i+1]*m.scale)*100)/100,k=x+','+y;if(!seen.has(k)){seen.add(k);pts.push([x,y])}}return {id:String(m.id),name:m.name,points:pts}});
 console.log(park,models.length,'model silhouettes exported')
}
fs.writeFileSync(process.argv[3],JSON.stringify(output));

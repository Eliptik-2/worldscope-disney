const fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path');
const root=process.argv[2],engine=require(path.resolve(root,'worldscope-v35-walk.js')),g=JSON.parse(fs.readFileSync(path.join(root,'walk-graph.json'))),d=JSON.parse(fs.readFileSync(path.join(root,'data.json'))),by=new Map(d.map(x=>[x.id,x]));
const pairs=[[2,8],[2,9],[6,5],[3,5],[51,96],[53,67],[99,96],[112,113],[138,149],[157,158],[196,209],[231,237],[179,188],[39,6],[234,237]];
const results=pairs.map(([a,b])=>{const x=by.get(a),y=by.get(b),r=engine.route(g,x,y);return{from:x.name,to:y.name,status:r?(r.nearby?'nearby mapped approach':'connected path'):'no reliable connected path',meters:r&&Math.round(r.meters),snapStart:r&&Math.round(r.snapStart),snapEnd:r&&Math.round(r.snapEnd)}});
for(const i of [0,1,2,3,4,5,6,7,8,10,12,13])assert.notEqual(results[i].status,'no reliable connected path',JSON.stringify(results[i]));
const a={lon:-81.5494,lat:28.3753},b={lon:-81.5494,lat:28.3733},fixture={nodes:[[-81.5494,28.3753],[-81.5494,28.3743],[-81.5494,28.3733]],edges:[[0,1],[1,2]]};
assert.ok(engine.route(fixture,a,b));assert.equal(engine.route({...fixture,edges:[[0,1]]},a,b),null);assert.equal(d.length,248);
console.log(JSON.stringify(results,null,2));fs.writeFileSync(path.join(root,'route-edge-audit.json'),JSON.stringify(results,null,2));

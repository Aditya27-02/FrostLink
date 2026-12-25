function indexLocations(locations){
 const index=new Map();
 locations.forEach(({id},i)=>{
  if(id==null||id===""||index.has(id))throw new Error("Missing or duplicate location ID");
  index.set(id,i);
 });
 return index;
}

// Successive shortest augmenting paths with residual arcs. All costs are integers.
function allocate(depots,shelters,routes,maxDistance=8){
 for(const {stock} of depots){
  if(!Number.isSafeInteger(stock)||stock<0)throw new RangeError("Invalid depot stock");
 }
 for(const {need,priority} of shelters){
  if(!Number.isSafeInteger(need)||need<0)throw new RangeError("Invalid shelter need");
  if(!Number.isSafeInteger(priority)||priority<0)throw new RangeError("Invalid shelter priority");
 }
 const n=depots.length+shelters.length+2, source=n-2,sink=n-1;
 const adj=Array.from({length:n},()=>[]), edges=[];
 function add(a,b,cap,cost){
  const f={to:b,rev:adj[b].length,cap,cost,initial:cap};
  const r={to:a,rev:adj[a].length,cap:0,cost:-cost};
  adj[a].push(f);adj[b].push(r);return f;
 }
 depots.forEach((d,i)=>add(source,i,d.stock,0));
 if(!Number.isFinite(maxDistance)||maxDistance<0)throw new RangeError("Invalid delivery radius");
 const total=depots.reduce((s,d)=>s+d.stock,0);
 const priorityScale=(Math.ceil(maxDistance*10)+1)*(total+1);
 // Leave room for the entire distance term along a residual path.
 if(!Number.isSafeInteger(priorityScale)||shelters.some(s=>!Number.isSafeInteger((s.priority+1)*priorityScale)))
  throw new RangeError("Allocation costs exceed safe integer precision");
 const demand=shelters.map((s,j)=>add(depots.length+j,sink,s.need,-s.priority*priorityScale));
 const depotIndex=indexLocations(depots),shelterIndex=indexLocations(shelters);
 for(const route of routes){
  if(route==null)continue;
  const i=depotIndex.get(route.depot),j=shelterIndex.get(route.shelter);
  if(i===undefined||j===undefined||!Number.isFinite(route.km)||route.km>maxDistance||route.km<0)continue;
  const f=add(i,depots.length+j,Math.min(depots[i].stock,shelters[j].need),Math.round(route.km*10));
  edges.push({route,f});
 }
 let sent=0;
 while(true){
  const dist=Array(n).fill(Infinity),prev=Array(n).fill(null);dist[source]=0;
  for(let pass=0;pass<n-1;pass++){
   let changed=false;
   for(let u=0;u<n;u++) if(Number.isFinite(dist[u])) for(let k=0;k<adj[u].length;k++){
    const e=adj[u][k];
    if(e.cap>0 && dist[e.to]>dist[u]+e.cost){dist[e.to]=dist[u]+e.cost;prev[e.to]=[u,k];changed=true;}
   }
   if(!changed)break;
  }
  if(!prev[sink])break;
  let amount=Infinity;
  for(let v=sink;v!==source;){const [u,k]=prev[v];amount=Math.min(amount,adj[u][k].cap);v=u;}
  for(let v=sink;v!==source;){const [u,k]=prev[v],e=adj[u][k];e.cap-=amount;adj[v][e.rev].cap+=amount;v=u;}
  sent+=amount;
 }
 const assignments=edges.filter(({f})=>f.initial-f.cap>0).map(({route,f})=>({...route,quantity:f.initial-f.cap}));
 return {sent,assignments,blanketKm:Number(assignments.reduce((v,a)=>v+a.km*a.quantity,0).toFixed(1)),unmet:shelters.map((s,j)=>({id:s.id,quantity:demand[j].cap}))};
}
module.exports={allocate};

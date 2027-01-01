const {test}=require("node:test");
const assert=require("node:assert/strict");
const {allocate}=require("../engine");

// Two one-unit depots. Enumerate every possible destination, including staying idle.
test("small networks maximize quantity, then priority, then minimize distance",()=>{
 const depots=[{id:"A",stock:1},{id:"B",stock:1}];
 const shelters=[{id:"X",need:1,priority:5},{id:"Y",need:1,priority:3},{id:"Z",need:1,priority:3}];
 const links=depots.flatMap((d,i)=>shelters.map((s,j)=>({
  depot:d.id,shelter:s.id,km:[[8,3,1],[7,1,2]][i][j]
 })));
 const score=plan=>[plan.length,plan.reduce((n,r)=>n+shelters.find(s=>s.id===r.shelter).priority,0),
  plan.reduce((n,r)=>n+r.km,0)];
 for(let mask=0;mask<64;mask++){
  const routes=links.filter((_,i)=>mask&(1<<i));
  const choices=depots.map(d=>[null,...routes.filter(r=>r.depot===d.id)]);
  const feasible=[];
  for(const a of choices[0])for(const b of choices[1]){
   if(a&&b&&a.shelter===b.shelter)continue;
   feasible.push(score([a,b].filter(Boolean)));
  }
  feasible.sort((a,b)=>b[0]-a[0]||b[1]-a[1]||a[2]-b[2]);
  for(const order of [routes,routes.slice().reverse()]){
   const result=allocate(depots,shelters,order);
   assert.deepEqual(score(result.assignments),feasible[0],"route mask "+mask);
   assert.equal(result.sent,feasible[0][0]);
   assert.equal(result.blanketKm,feasible[0][2]);
  }
 }
});

test("rerouting part of a shipment preserves urgent demand and remaining stock",()=>{
 const depots=[{id:"A",stock:5},{id:"B",stock:2}];
 const shelters=[
  {id:"X",need:5,priority:5},
  {id:"Y",need:3,priority:3},
  {id:"Z",need:1,priority:1}
 ];
 // A initially fills X. B can replace only two of those blankets.
 // Both freed units should go to Y even though Z is closer.
 const routes=[
  {depot:"A",shelter:"X",km:1},
  {depot:"B",shelter:"X",km:2},
  {depot:"A",shelter:"Y",km:8},
  {depot:"A",shelter:"Z",km:0}
 ];
 for(const order of [routes,routes.slice().reverse()]){
  const result=allocate(depots,shelters,order);
  assert.equal(result.sent,7);
  assert.equal(result.blanketKm,23);
  assert.deepEqual(result.assignments.map(a=>[a.depot,a.shelter,a.quantity]).sort(),
   [["A","X",3],["A","Y",2],["B","X",2]]);
  assert.deepEqual(result.unmet,[{id:"X",quantity:0},{id:"Y",quantity:1},{id:"Z",quantity:1}]);
 }
});

const {test}=require("node:test");
const assert=require("node:assert/strict");
const {allocate}=require("../engine");
const {seed}=require("../data");
const {decide}=require("../auth");
test("allocates all feasible stock without exceeding shelter requests; priority 5 is served first",()=>{
 const {depots,shelters,routes}=seed(),r=allocate(depots,shelters,routes);
 assert.equal(r.sent,98);assert.equal(r.unmet.find(s=>s.id==="S1").quantity,0);assert.equal(r.unmet.find(s=>s.id==="S2").quantity,0);
 assert.equal(r.unmet.reduce((a,b)=>a+b.quantity,0),30);
 for(const d of depots)assert.ok(r.assignments.filter(a=>a.depot===d.id).reduce((s,a)=>s+a.quantity,0)<=d.stock);
 for(const s of shelters)assert.ok(r.assignments.filter(a=>a.shelter===s.id).reduce((v,a)=>v+a.quantity,0)<=s.need);
 assert.ok(r.assignments.every(a=>a.km<=8));
});
test("residual path reroutes a flexible depot when only one depot reaches another shelter",()=>{
 const d=[{id:"A",stock:1},{id:"B",stock:1}],s=[{id:"X",need:1,priority:5},{id:"Y",need:1,priority:3}];
 const r=allocate(d,s,[{depot:"A",shelter:"X",km:1},{depot:"A",shelter:"Y",km:2},{depot:"B",shelter:"X",km:3}]);
 assert.equal(r.sent,2);assert.ok(r.assignments.some(a=>a.depot==="B"&&a.shelter==="X"));
});
test("distance breaks equal priority ties and routes outside radius are not used",()=>{
 const r=allocate([{id:"A",stock:1}],[{id:"X",need:1,priority:3},{id:"Y",need:1,priority:3},{id:"Z",need:1,priority:5}],[{depot:"A",shelter:"X",km:4},{depot:"A",shelter:"Y",km:1},{depot:"A",shelter:"Z",km:9}]);
 assert.equal(r.sent,1);assert.equal(r.assignments[0].shelter,"Y");
});
test("empty or disconnected network creates no allocations",()=>{
 const r=allocate([{id:"A",stock:0}],[{id:"X",need:10,priority:5}],[]);assert.equal(r.sent,0);assert.equal(r.unmet[0].quantity,10);
});
test("real Cedar decisions allow only coordinator plan and volunteer claim",()=>{
 assert.equal(decide("maya","plan",{id:"board"}).allow,false);
 assert.equal(decide("coordinator","plan",{id:"board"}).allow,true);
 assert.equal(decide("coordinator","claim",{id:"D",status:"offered"}).allow,false);
 assert.equal(decide("maya","claim",{id:"D",status:"offered"}).allow,true);
 assert.equal(decide("rohan","claim",{id:"D",status:"claimed",assignee:"maya"}).allow,false);
});
test("Cedar limits delivery/release to owner and blocks closed or unknown actors",()=>{
 const r={id:"D",status:"claimed",assignee:"maya"};
 assert.equal(decide("maya","deliver",r).allow,true);assert.equal(decide("rohan","deliver",r).allow,false);
 assert.equal(decide("rohan","release",r).allow,false);assert.equal(decide("maya","release",r).allow,true);
 assert.equal(decide("maya","claim",{...r,status:"delivered"}).allow,false);
 assert.equal(decide("constructor","claim",r).allow,false);
});
test("authorization rejects non-string actors without coercion",()=>{
 for(const actor of [null,42,["coordinator"],{toString:null,valueOf:null}]){
  assert.deepEqual(decide(actor,"plan",{id:"board"}),{allow:false,reason:[],error:"Unknown demo actor"});
 }
});
test("only measured distances qualify, including zero and the radius boundary",()=>{
 const depots=[{id:"D",stock:2}],shelters=[{id:"S",need:2,priority:1}];
 const routes=[null,"1",false,undefined,NaN,Infinity,-1,9,0,8].map(km=>({depot:"D",shelter:"S",km}));
 const result=allocate(depots,shelters,routes);
 assert.deepEqual(result.assignments,[{depot:"D",shelter:"S",km:0,quantity:2}]);
 assert.equal(allocate(depots,shelters,routes.slice(0,-2)).sent,0);
 assert.equal(allocate(depots,shelters,routes.slice(-1)).blanketKm,16);
});
test("unmet quantities account for split deliveries and unreachable shelters",()=>{
 const depots=[{id:"A",stock:2},{id:"B",stock:3}];
 const shelters=[{id:"X",need:8,priority:3},{id:"Y",need:1,priority:5}];
 const routes=depots.map(d=>({depot:d.id,shelter:"X",km:2}));
 const result=allocate(depots,shelters,routes);
 assert.equal(result.sent,5);
 assert.deepEqual(result.unmet,[{id:"X",quantity:3},{id:"Y",quantity:1}]);
});
test("blanket counts and priority weights are nonnegative integers",()=>{
 const depot={id:"D",stock:2},shelter={id:"S",need:1,priority:0};
 for(const bad of [-1,1.5,"2",NaN,Infinity,null,Number.MAX_SAFE_INTEGER+1]){
  assert.throws(()=>allocate([{...depot,stock:bad}],[shelter],[]),/stock/);
  for(const key of ["need","priority"])
   assert.throws(()=>allocate([depot],[{...shelter,[key]:bad}],[]),RangeError);
 }
 assert.equal(allocate([depot],[shelter],[{depot:"D",shelter:"S",km:0}]).sent,1);
});
test("invalid radii and unsafe scaled costs fail before shortest-path search",()=>{
 const {depots,shelters,routes}=seed();
 for(const radius of [NaN,Infinity,-1,null,"8"])
  assert.throws(()=>allocate(depots,shelters,routes,radius),/radius/);
 assert.throws(()=>allocate([{id:"D",stock:Number.MAX_SAFE_INTEGER}],shelters,[]),/precision/);
 assert.throws(()=>allocate(depots,[{id:"S",need:1,priority:Number.MAX_SAFE_INTEGER}],[]),/precision/);
 assert.equal(allocate(depots,shelters,routes,0).sent,0);
});
test("route indexes reject ambiguous locations and ignore missing endpoints",()=>{
 const d={id:0,stock:2},s={id:0,need:2,priority:3};
 assert.throws(()=>allocate([d,d],[s],[]),/duplicate/);
 assert.throws(()=>allocate([d],[s,s],[]),/duplicate/);
 assert.throws(()=>allocate([{stock:2}],[s],[]),/Missing/);
 const route={depot:0,shelter:0,km:3};
 const result=allocate([d],[s],[{...route,depot:1},{...route,shelter:1},route]);
 assert.deepEqual(result.assignments,[{...route,quantity:2}]);
});
test("missing route records do not discard usable links in a custom network",()=>{
 const depots=[{id:0,stock:3}],shelters=[{id:0,need:4,priority:1}];
 const link={depot:0,shelter:0,km:0};
 const routes=[null,link,,null];
 const expected=allocate(depots,shelters,[link],0);
 assert.equal(expected.sent,3);
 assert.deepEqual(allocate(depots,shelters,routes,0),expected);
 assert.deepEqual(allocate(depots,shelters,[null]),allocate(depots,shelters,[]));
});

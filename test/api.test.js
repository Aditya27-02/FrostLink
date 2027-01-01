const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {createApp}=require("../server");
async function app(t,file=null,initial){
 const server=createApp({file,initial});await new Promise(r=>server.listen(0,"127.0.0.1",r));t.after(()=>new Promise(r=>server.close(r)));
 const base="http://127.0.0.1:"+server.address().port;
 return {base,get:async()=>await (await fetch(base+"/api/state")).json(),post:async(endpoint,input)=>{const r=await fetch(base+"/api/"+endpoint,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(input)});return {status:r.status,data:await r.json()}}};
}
test("plan, concurrent claim, ownership denial, delivery and audit",async t=>{
 const a=await app(t);
 assert.equal((await a.post("plan",{actor:"maya",revision:0})).status,403);
 assert.equal((await a.post("plan",{actor:"coordinator",revision:0})).status,200);
 const board=await a.get();const id=board.deliveries[0].id;
 assert.equal((await a.post("plan",{actor:"coordinator",revision:1})).status,409);
 const claims=await Promise.all(["maya","rohan"].map(actor=>a.post("transition",{actor,revision:1,id,action:"claim"})));
 assert.deepEqual(claims.map(c=>c.status).sort(),[200,403]);
 const current=await a.get(),owner=current.deliveries[0].assignee,other=owner==="maya"?"rohan":"maya";
 assert.equal((await a.post("transition",{actor:other,revision:2,id,action:"deliver"})).status,403);
 assert.equal((await a.post("transition",{actor:owner,revision:1,id,action:"deliver"})).status,409);
 assert.equal((await a.post("transition",{actor:owner,revision:2,id,action:"deliver"})).status,200);
 const final=await a.get();assert.equal(final.deliveries[0].status,"delivered");assert.equal(final.revision,3);assert.ok(final.audit.some(x=>x.decision==="DENY"));assert.ok(final.audit.some(x=>x.decision==="ALLOW"));
 assert.equal((await a.post("transition",{actor:owner,revision:3,id,action:"release"})).status,403);
});
test("release permits another volunteer and persisted state survives server restart",async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"frostlink-"));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));const file=path.join(dir,"state.json");
 const a=await app(t,file);await a.post("plan",{actor:"coordinator",revision:0});let s=await a.get(),id=s.deliveries[0].id;
 await a.post("transition",{actor:"maya",revision:1,id,action:"claim"});
 await a.post("transition",{actor:"maya",revision:2,id,action:"release"});
 assert.equal((await a.post("transition",{actor:"rohan",revision:3,id,action:"claim"})).status,200);
 const b=await app(t,file);s=await b.get();assert.equal(s.revision,4);assert.equal(s.deliveries[0].assignee,"rohan");
});
test("malformed identities and actions are rejected",async t=>{
 const a=await app(t);assert.equal((await a.post("plan",{actor:"constructor",revision:0})).status,401);assert.equal((await a.post("plan",{actor:"unknown",revision:0})).status,401);assert.equal((await a.post("transition",{actor:"maya",action:"hack",revision:0})).status,400);
});
test("request size limit counts UTF-8 bytes",async t=>{
 const a=await app(t);
 const input={actor:"coordinator",revision:0,padding:""};
 const overhead=Buffer.byteLength(JSON.stringify(input));
 const paddingBytes=16000-overhead;
 input.padding="é".repeat(Math.floor(paddingBytes/2))+"x".repeat(paddingBytes%2)+"x";
 assert.equal(Buffer.byteLength(JSON.stringify(input)),16001);
 assert.equal((await a.post("plan",input)).status,413);
 assert.equal((await a.get()).revision,0);
 input.padding=input.padding.slice(0,-1);
 assert.equal(Buffer.byteLength(JSON.stringify(input)),16000);
 assert.equal((await a.post("plan",input)).status,200);
});
test("non-string identities return unauthorized without changing state",async t=>{
 const a=await app(t),before=await a.get();
 for(const actor of [null,42,["coordinator"],{toString:null,valueOf:null}]){
  assert.equal((await a.post("plan",{actor,revision:0})).status,401);
 }
 assert.deepEqual(await a.get(),before);
});
test("a zero-delivery plan cannot be applied twice",async t=>{
 const initial=require("../data").seed();initial.routes=[];
 const a=await app(t,null,initial);
 assert.equal((await a.post("plan",{actor:"coordinator",revision:0})).status,200);
 const planned=await a.get();
 assert.equal(planned.plan.sent,0);
 assert.equal(planned.deliveries.length,0);
 assert.equal(planned.revision,1);
 assert.equal((await a.post("plan",{actor:"coordinator",revision:1})).status,409);
 assert.deepEqual(await a.get(),planned);
});
test("invalid UTF-8 in JSON cannot commit a plan",async t=>{
 const a=await app(t),before=await a.get();
 const body=Buffer.concat([Buffer.from('{"actor":"coordinator","revision":0,"note":"'),Buffer.from([0xff]),Buffer.from('"}')]);
 const response=await fetch(a.base+"/api/plan",{method:"POST",headers:{"content-type":"application/json"},body});
 assert.equal(response.status,400);
 assert.deepEqual(await a.get(),before);
});
test("simultaneous plans reserve stock once and only one survives restart",async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"frostlink-race-"));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,"state.json"),a=await app(t,file);
 const responses=await Promise.all(Array.from({length:5},()=>a.post("plan",{actor:"coordinator",revision:0})));
 assert.deepEqual(responses.map(r=>r.status).sort(),[200,409,409,409,409]);
 const board=await a.get();
 assert.equal(board.revision,1);
 assert.equal(board.audit.length,1);
 assert.equal(board.deliveries.reduce((sum,d)=>sum+d.quantity,0),board.plan.sent);
 const restarted=await app(t,file);
 assert.deepEqual(await restarted.get(),board);
});
test("malformed request targets return a client error and leave the board intact",async t=>{
 const a=await app(t),before=await a.get();
 const status=await new Promise((resolve,reject)=>{
  require("node:http").get(a.base+"//[",r=>{r.resume();resolve(r.statusCode);}).on("error",reject);
 });
 assert.equal(status,400);
 assert.deepEqual(await a.get(),before);
});
test("HEAD mirrors readable routes and unsupported methods advertise allowed verbs",async t=>{
 const a=await app(t);
 for(const path of ["/","/api/state","/api/policy"]){
  const head=await fetch(a.base+path,{method:"HEAD"});
  assert.equal(head.status,200);
  assert.equal(head.headers.get("cache-control"),"no-store");
  assert.equal(await head.text(),"");
 }
 for(const [path,allow] of [["/api/state","GET, HEAD"],["/api/plan","POST"],["/api/transition","POST"]]){
  const r=await fetch(a.base+path,{method:"PUT"});
  assert.equal(r.status,405);
  assert.equal(r.headers.get("allow"),allow);
 }
 assert.equal((await fetch(a.base+"/unknown")).status,404);
 assert.equal((await a.get()).revision,0);
});
test("mutation snapshots have the same shape and audit trail as GET state",async t=>{
 const a=await app(t);
 for(const [actor,revision,status] of [["maya",0,403],["coordinator",0,200],["coordinator",0,409],["coordinator",1,409]]){
  const response=await a.post("plan",{actor,revision});
  assert.equal(response.status,status);
  assert.deepEqual(response.data.state,await a.get());
 }
});
test("a failed save leaves memory unchanged and the same revision can be retried",async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),"frostlink-retry-"));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const dir=path.join(root,"board"),file=path.join(dir,"state.json");
 const a=await app(t,file),before=await a.get(),input={actor:"coordinator",revision:0};
 assert.equal((await a.post("plan",input)).status,500);
 assert.deepEqual(await a.get(),before);
 fs.mkdirSync(dir);
 assert.equal((await a.post("plan",input)).status,200);
 const persisted=JSON.parse(fs.readFileSync(file,"utf8"));
 assert.equal(persisted.revision,1);
 assert.equal(persisted.audit.length,1);
 assert.deepEqual(fs.readdirSync(dir),["state.json"]);
});
test("a failed rename removes the temporary state file",async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),"frostlink-rename-"));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const file=path.join(root,"state.json"),a=await app(t,file),before=await a.get();
 const originalRename=fs.renameSync;
 fs.renameSync=()=>{throw new Error("rename failed");};
 t.after(()=>{fs.renameSync=originalRename;});
 assert.equal((await a.post("plan",{actor:"coordinator",revision:0})).status,500);
 assert.deepEqual(await a.get(),before);
 assert.deepEqual(fs.readdirSync(root),[]);
});
test("a state save does not overwrite or remove a pre-existing temporary file",async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),"frostlink-isolation-"));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const file=path.join(root,"state.json"),a=await app(t,file);
 const otherTemporary=file+".tmp";
 fs.writeFileSync(otherTemporary,"another writer's temporary data");
 assert.equal((await a.post("plan",{actor:"coordinator",revision:0})).status,200);
 assert.equal(fs.readFileSync(otherTemporary,"utf8"),"another writer's temporary data");
 assert.equal(JSON.parse(fs.readFileSync(file,"utf8")).revision,1);
 assert.deepEqual(fs.readdirSync(root).sort(),["state.json","state.json.tmp"]);
});
test("competing claims on different deliveries cannot overwrite a newer revision",async t=>{
 const a=await app(t);
 await a.post("plan",{actor:"coordinator",revision:0});
 const board=await a.get();
 const requests=["maya","rohan"].map((actor,i)=>({actor,id:board.deliveries[i].id,action:"claim",revision:1}));
 const replies=await Promise.all(requests.map(request=>a.post("transition",request)));
 assert.deepEqual(replies.map(r=>r.status).sort(),[200,409]);
 const stale=replies.findIndex(r=>r.status===409);
 assert.deepEqual(replies[stale].data.state,await a.get());
 assert.equal((await a.post("transition",{...requests[stale],revision:2})).status,200);
 const final=await a.get();
 assert.equal(final.revision,3);
 for(const {id,actor} of requests)assert.equal(final.deliveries.find(d=>d.id===id).assignee,actor);
});
test("audit retention drops the oldest decisions without advancing revision on denials",async t=>{
 const a=await app(t);
 for(let i=0;i<51;i++){
  const result=await a.post("plan",{actor:i%2?"maya":"rohan",revision:0});
  assert.equal(result.status,403);
 }
 await a.post("plan",{actor:"coordinator",revision:0});
 const {audit,revision}=await a.get();
 assert.equal(revision,1);
 assert.equal(audit.length,50);
 assert.equal(audit[0].decision,"ALLOW");
 assert.equal(audit[0].revision,1);
 assert.ok(audit.slice(1).every((entry,i)=>entry.decision==="DENY"&&entry.revision===0&&entry.actor===(i%2?"maya":"rohan")));
});
test("the policy viewer returns the policy loaded by the decision engine",async t=>{
 const a=await app(t);
 const response=await fetch(a.base+"/api/policy");
 assert.equal(response.status,200);
 const {policy}=await response.json();
 assert.equal(policy,require("../auth").policies);
 assert.match(policy,/coordinator-plan/);
});

test("competing release and delivery requests persist only the winning transition",async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"frostlink-owner-"));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,"state.json");
 const a=await app(t,file);
 const plan=await a.post("plan",{actor:"coordinator",revision:0});
 assert.equal(plan.status,200);
 const id=plan.data.state.deliveries[0].id;
 const transition=(action,revision)=>a.post("transition",{actor:"maya",id,action,revision});
 assert.equal((await transition("claim",1)).status,200);

 // Two tabs act on the same claim. Either request may reach the server first.
 const actions=["release","deliver"];
 const replies=await Promise.all(actions.map(action=>transition(action,2)));
 assert.deepEqual(replies.map(r=>r.status).sort(),[200,403]);
 const winner=replies.findIndex(r=>r.status===200);
 const final=await a.get();
 assert.equal(final.revision,3);
 const delivery=final.deliveries.find(d=>d.id===id);
 assert.equal(delivery.status,actions[winner]==="release"?"offered":"delivered");
 assert.equal(delivery.assignee,actions[winner]==="release"?"":"maya");
 assert.deepEqual(final.audit.slice(0,2).map(entry=>[entry.action,entry.decision,entry.revision]),[
  [actions[1-winner],"DENY",3],[actions[winner],"ALLOW",3]
 ]);
 const restored=await app(t,file);
 assert.deepEqual(await restored.get(),final);
});

test("client-supplied roles and delivery fields cannot override server authorization",async t=>{
 const a=await app(t);
 const denied=await a.post("plan",{actor:"maya",role:"coordinator",revision:0});
 assert.equal(denied.status,403);
 assert.equal(denied.data.state.revision,0);
 assert.deepEqual(denied.data.state.deliveries,[]);

 const plan=await a.post("plan",{actor:"coordinator",revision:0});
 assert.equal(plan.status,200);
 const id=plan.data.state.deliveries[0].id;
 const claim=await a.post("transition",{id,actor:"maya",action:"claim",revision:1});
 assert.equal(claim.status,200);
 const claimed=claim.data.state;
 for(const action of ["deliver","release","claim"]){
  const forged={assignee:"rohan",status:action==="claim"?"offered":"claimed"};
  const response=await a.post("transition",{id,actor:"rohan",action,revision:2,...forged});
  assert.equal(response.status,403,action);
  const board=await a.get();
  assert.equal(board.revision,2);
  assert.deepEqual(board.deliveries,claimed.deliveries);
  const entry=board.audit[0];
  assert.deepEqual([entry.actor,entry.id,entry.action,entry.decision],["rohan",id,action,"DENY"]);
 }
 const delivered=await a.post("transition",{id,actor:"maya",action:"deliver",revision:2});
 assert.equal(delivered.status,200);
});
test("plan and claim reject missing or coerced revisions without changing the board",async t=>{
 const a=await app(t);
 for(const endpoint of ["plan","transition"]){
  const board=await a.get();
  const input=endpoint==="plan"?{actor:"coordinator"}:
   {actor:"maya",action:"claim",id:board.deliveries[0].id};
  const current=board.revision;
  for(const revision of [undefined,null,String(current),Boolean(current),[current],current+0.5,current+1]){
   const response=await a.post(endpoint,{...input,revision});
   assert.equal(response.status,409);
   assert.deepEqual(response.data.state,board);
   assert.deepEqual(await a.get(),board);
  }
  const retry=await a.post(endpoint,{...input,revision:current});
  assert.equal(retry.status,200);
  assert.equal(retry.data.state.revision,current+1);
 }
});

test("a failed delivery save preserves the claim across restart and allows one retry",async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"frostlink-delivery-"));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,"state.json"),a=await app(t,file);
 const plan=await a.post("plan",{actor:"coordinator",revision:0});
 const id=plan.data.state.deliveries[0].id;
 const claim=await a.post("transition",{actor:"maya",id,action:"claim",revision:1});
 assert.equal(claim.status,200);
 const before=claim.data.state,stored=fs.readFileSync(file,"utf8");
 const deliver={actor:"maya",id,action:"deliver",revision:before.revision};

 // Fail the replacement of an existing board, after the temporary write succeeds.
 const rename=fs.renameSync;
 const fail=t.mock.method(fs,"renameSync",(from,to)=>{
  if(to===file)throw new Error("simulated delivery save failure");
  return rename(from,to);
 });
 try{
  assert.equal((await a.post("transition",deliver)).status,500);
 }finally{fail.mock.restore();}
 assert.deepEqual(await a.get(),before);
 assert.equal(fs.readFileSync(file,"utf8"),stored);
 assert.deepEqual(fs.readdirSync(dir),["state.json"]);

 const restarted=await app(t,file);
 assert.deepEqual(await restarted.get(),before);
 const retry=await restarted.post("transition",deliver);
 assert.equal(retry.status,200);
 const after=retry.data.state;
 assert.equal(after.revision,before.revision+1);
 assert.equal(after.deliveries.find(d=>d.id===id).status,"delivered");
 assert.equal(after.audit.filter(e=>e.id===id&&e.action==="deliver"&&e.decision==="ALLOW").length,1);
 assert.deepEqual(await (await app(t,file)).get(),after);
});

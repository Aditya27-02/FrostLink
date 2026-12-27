const {test}=require("node:test");
const assert=require("node:assert/strict");
const vm=require("node:vm");
const fs=require("node:fs");
const path=require("node:path");

test("manual refresh observes a reset board without letting stale reads overwrite it",async()=>{
 const script=fs.readFileSync(path.join(__dirname,"../public/index.html"),"utf8").split("<script>")[1].split("</script>")[0];
 const pending=[],revisions=[];
 const element={addEventListener(){}};
 const context=vm.createContext({
  document:{getElementById:()=>element},window:element,revisions,
  fetch:()=>new Promise(resolve=>pending.push(revision=>resolve({ok:true,json:async()=>({revision})})))
 });
 vm.runInContext(script+'\nrender=()=>revisions.push(state.revision);',context);
 pending.shift()(5);
 await new Promise(resolve=>setImmediate(resolve));
 const old=context.load(),current=context.load();
 pending.pop()(0);
 await current;
 pending.shift()(6);
 await old;
 assert.deepEqual(revisions,[5,0]);
});

test("policy viewer preserves the preview on failure and permits retry",async()=>{
 const script=fs.readFileSync(path.join(__dirname,"../public/index.html"),"utf8").split("<script>")[1].split("</script>")[0];
 let click;
 const policy={addEventListener(event,handler){if(event==="click")click=handler}};
 const element={addEventListener(){}},preview={textContent:"preview"};
 const responses=[
  async()=>({ok:false,json:async()=>({error:"Unavailable"})}),
  async()=>{throw new Error("offline")},
  async()=>({ok:true,json:async()=>({})}),
  async()=>({ok:true,json:async()=>({policy:"full policy"})})
 ];
 const context=vm.createContext({
  window:element,
  document:{getElementById:id=>id==="policy"?policy:element,querySelector:()=>preview},
  fetch:url=>url==="/api/state"?new Promise(()=>{}):responses.shift()()
 });
 vm.runInContext(script,context);
 for(let attempt=0;attempt<3;attempt++){
  await click();
  assert.equal(preview.textContent,"preview");
  assert.equal(policy.disabled,false);
  assert.match(element.textContent,/retry/i);
 }
 await click();
 assert.equal(preview.textContent,"full policy");
 assert.equal(policy.disabled,true);
 assert.equal(responses.length,0);
});

test("a completed allocation with no routes is distinct from an unplanned board",()=>{
 const script=fs.readFileSync(path.join(__dirname,"../public/index.html"),"utf8").split("<script>")[1].split("</script>")[0];
 const elements=new Map();
 const getElementById=id=>{
  if(!elements.has(id))elements.set(id,{addEventListener(){}});
  return elements.get(id);
 };
 const board=require("../data").seed();
 board.routes=[];
 const context=vm.createContext({document:{getElementById},window:{addEventListener(){}},board});
 vm.runInContext(script.replace(/load\(\);\s*$/,"")+"\nrenderMap=()=>{};state=board;render();",context);
 assert.equal(getElementById("plan").disabled,false);
 assert.equal(getElementById("routeCount").textContent,"No plan");
 board.plan={sent:0};
 context.render();
 assert.equal(getElementById("plan").disabled,true);
 assert.equal(getElementById("routeCount").textContent,"0 planned routes");
 assert.match(getElementById("queue").innerHTML,/no feasible deliveries/i);

 for(const shelter of board.shelters)shelter.need=0;
 context.render();
 assert.match(getElementById("metrics").innerHTML,/no demand/i);
 assert.doesNotMatch(getElementById("shelters").innerHTML,/NaN|Infinity/);
});

test("board controls wait for a successful initial load and recover on refresh",async()=>{
 const html=fs.readFileSync(path.join(__dirname,"../public/index.html"),"utf8");
 const controls=new Map();
 function getElementById(id){
  if(!controls.has(id))controls.set(id,{
   disabled:new RegExp('id="'+id+'"[^>]* disabled').test(html),
   addEventListener(event,handler){this[event]=handler}
  });
  return controls.get(id);
 }
 const board=require("../data").seed();
 let attempts=0;
 const context=vm.createContext({
  document:{getElementById},window:{addEventListener(){}},
  fetch:async()=>({ok:++attempts>1,json:async()=>board})
 });
 vm.runInContext(html.split("<script>")[1].split("</script>")[0]+"\nrenderMap=()=>{};",context);
 const plan=getElementById("plan"),actor=getElementById("actor"),refresh=getElementById("refresh");
 assert.equal(plan.disabled,true);
 assert.equal(actor.disabled,true);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(plan.disabled,true);
 assert.equal(actor.disabled,true);
 assert.equal(refresh.disabled,false);
 assert.match(getElementById("notice").textContent,/refresh board/i);
 await refresh.click();
 assert.equal(actor.disabled,false);
 assert.equal(plan.disabled,false);
 assert.doesNotMatch(getElementById("notice").className,/fail/);
});

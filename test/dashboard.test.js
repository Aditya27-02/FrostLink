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

test("route labels, pins and lines distinguish depots and shelters with the same numeric ID",()=>{
 const script=fs.readFileSync(path.join(__dirname,"../public/index.html"),"utf8").split("<script>")[1].split("</script>")[0];
 const board={
  depots:[{id:0,name:"Supply hub",x:10,y:20,stock:3}],
  shelters:[{id:0,name:"Night shelter",x:70,y:80,need:3,priority:5}],
  deliveries:[{id:"FL-01",depot:0,shelter:0,km:4,quantity:3,status:"offered"}],
  actors:{},audit:[]
 };
 const line=[],pins=[],queue={addEventListener(){}};
 const ctx={
  scale(){},beginPath(){},setLineDash(){},stroke(){},
  moveTo:(x,y)=>line.push([x,y]),lineTo:(x,y)=>line.push([x,y])
 };
 const map={clientWidth:100,clientHeight:100,querySelectorAll:()=>[],append:el=>pins.push(el)};
 const elements={queue,map,canvas:{getContext:()=>ctx}};
 const document={getElementById:id=>elements[id]||{addEventListener(){}},createElement:()=>({style:{}})};
 const context=vm.createContext({document,window:{addEventListener(){}},board});
 vm.runInContext(script.replace(/load\(\);\s*$/,"")+"\nstate=board;render();",context);
 assert.match(queue.innerHTML,/FL-01 · Night shelter/);
 assert.match(queue.innerHTML,/From Supply hub/);
 assert.deepEqual(line,[[10,20],[70,80]]);
 assert.deepEqual(pins.filter(p=>p.title).map(p=>p.className),["pin","pin shelter"]);
});

test("a delayed transition cannot restore the pre-reset board or replace its notice",async()=>{
 const script=fs.readFileSync(path.join(__dirname,"../public/index.html"),"utf8").split("<script>")[1].split("</script>")[0];
 const pending=[],revisions=[],notice={};
 const element={addEventListener(){},value:"mira"};
 const context=vm.createContext({
  document:{getElementById:id=>id==="notice"?notice:element},window:element,revisions,
  fetch:()=>new Promise(resolve=>pending.push(data=>resolve({ok:true,json:async()=>data})))
 });
 vm.runInContext(script+'\nrender=()=>revisions.push(state.revision);',context);
 pending.shift()({revision:5});
 await new Promise(resolve=>setImmediate(resolve));
 const old=context.mutate("/api/transition",{action:"claim",id:"FL-01"});
 const refresh=context.load();
 pending.pop()({revision:0});
 await refresh;
 const plan=context.mutate("/api/plan",{});
 pending.pop()({state:{revision:1}});
 await plan;
 pending.shift()({state:{revision:6}});
 await old;
 assert.deepEqual(revisions,[5,0,1]);
 assert.match(notice.textContent,/allocation.*revision 1/);
});

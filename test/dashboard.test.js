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

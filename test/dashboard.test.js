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

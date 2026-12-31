const http=require("node:http");
const fs=require("node:fs");
const {randomUUID}=require("node:crypto");
const path=require("node:path");
const {seed,actors}=require("./data");
const {allocate}=require("./engine");
const {decide,policies}=require("./auth");
function createApp({file=path.join(__dirname,"state.json"),initial=seed()}={}){
 let state=file&&fs.existsSync(file)?JSON.parse(fs.readFileSync(file,"utf8")):structuredClone(initial);
 function persist(next){
  if(file){
   const temporary=file+".tmp-"+randomUUID();
   let fd;
   try{
    // Each save owns its temporary file; never overwrite another writer's sidecar.
    fd=fs.openSync(temporary,"wx",0o600);
    try{fs.writeFileSync(fd,JSON.stringify(next,null,2));}
    finally{fs.closeSync(fd);}
    fs.renameSync(temporary,file);
   }finally{
    if(fd!==undefined){try{fs.unlinkSync(temporary);}catch{}}
   }
  }
  state=next;
 }
 const reply=(res,status,data)=>{res.writeHead(status,{"content-type":"application/json; charset=utf-8","cache-control":"no-store"});res.end(JSON.stringify(data));};
 const snapshot=board=>({...board,actors});
 const audit=(next,actor,action,id,result)=>{next.audit.unshift({time:new Date().toISOString(),actor,action,id,decision:result.allow?"ALLOW":"DENY",policy:result.reason,revision:next.revision});next.audit=next.audit.slice(0,50);};
 const server=http.createServer(async(req,res)=>{
  try{
   let url;
   try{url=new URL(req.url,"http://localhost");}
   catch{return reply(res,400,{error:"Invalid request target"});}
   const read=["/","/api/state","/api/policy"].includes(url.pathname);
   const write=["/api/plan","/api/transition"].includes(url.pathname);
   if(!read&&!write)return reply(res,404,{error:"Not found"});
   const allowed=read?["GET","HEAD"]:["POST"];
   if(!allowed.includes(req.method)){
    res.setHeader("Allow",allowed.join(", "));
    return reply(res,405,{error:"Method not allowed"});
   }
   if(url.pathname==="/api/state")return reply(res,200,snapshot(state));
   if(url.pathname==="/api/policy")return reply(res,200,{engine:"Cedar WASM 4.16.0",policy:policies});
   if(url.pathname==="/"){
    res.writeHead(200,{"content-type":"text/html; charset=utf-8","cache-control":"no-store"});return res.end(fs.readFileSync(path.join(__dirname,"public","index.html")));
   }
   const chunks=[];let bytes=0;
   for await(const chunk of req){bytes+=chunk.length;if(bytes>16000)return reply(res,413,{error:"Request too large"});chunks.push(chunk);}
   let input;try{input=JSON.parse(new TextDecoder("utf-8",{fatal:true,ignoreBOM:true}).decode(Buffer.concat(chunks,bytes)));}catch{return reply(res,400,{error:"Invalid JSON"});}
   if(!input||typeof input!=="object"||typeof input.actor!=="string"||!Object.hasOwn(actors,input.actor))return reply(res,401,{error:"Select a known demo actor"});
   const next=structuredClone(state);
   const isPlan=url.pathname==="/api/plan";
   const action=isPlan?"plan":input.action;
   if(!isPlan&&!["claim","deliver","release"].includes(action))return reply(res,400,{error:"Unknown action"});
   const delivery=isPlan?{id:"board"}:next.deliveries.find(d=>d.id===input.id);
   if(!delivery)return reply(res,404,{error:"Delivery not found"});
   // Cedar evaluation is against fresh authoritative server state, not client-supplied role/status.
   const result=decide(input.actor,action,delivery);
   if(!result.allow){audit(next,input.actor,action,delivery.id,result);persist(next);return reply(res,403,{error:"Cedar denied this action",authorization:result,state:snapshot(next)});}
   if(!Number.isInteger(input.revision)||input.revision!==state.revision)return reply(res,409,{error:"Board changed. Refresh and retry.",state:snapshot(state)});
   if(isPlan){
    if(next.plan||next.deliveries.length)return reply(res,409,{error:"A plan already exists. No duplicate reservations.",state:snapshot(state)});
    const resultPlan=allocate(next.depots,next.shelters,next.routes);
    next.deliveries=resultPlan.assignments.map((a,i)=>({...a,id:"FL-"+String(i+1).padStart(2,"0"),status:"offered",assignee:""}));
    next.plan={sent:resultPlan.sent,blanketKm:resultPlan.blanketKm,unmet:resultPlan.unmet};
   }else if(action==="claim"){delivery.status="claimed";delivery.assignee=input.actor;}
   else if(action==="deliver"){delivery.status="delivered";}
   else{delivery.status="offered";delivery.assignee="";}
   next.revision++;
   audit(next,input.actor,action,delivery.id,result);
   persist(next);return reply(res,200,{authorization:result,state:snapshot(next)});
  }catch(err){console.error(err.message);if(!res.headersSent)reply(res,500,{error:"Server error; no successful change reported"});}
 });
 return server;
}
if(require.main===module){const port=Number(process.env.PORT||4173);createApp().listen(port,"127.0.0.1",()=>console.log("FrostLink at http://127.0.0.1:"+port));}
module.exports={createApp};

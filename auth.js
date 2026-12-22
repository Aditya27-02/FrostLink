const fs=require("node:fs");
const path=require("node:path");
const {isAuthorized}=require("@cedar-policy/cedar-wasm/nodejs");
const {actors}=require("./data");
const policies=fs.readFileSync(path.join(__dirname,"policy.cedar"),"utf8");
function decide(actor,action,resource){
 const user=typeof actor==="string"&&Object.hasOwn(actors,actor)?actors[actor]:null;
 if(!user)return {allow:false,reason:[],error:"Unknown demo actor"};
 try{
 const uid=(type,id)=>({type,id});
 const u=uid("User",actor),r=uid("Delivery",resource.id||"board");
 const result=isAuthorized({
  principal:u,action:uid("Action",action),resource:r,context:{},
  policies:{staticPolicies:policies},
  entities:[{uid:u,attrs:{id:actor,role:user.role},parents:[]},{uid:r,attrs:{status:resource.status||"board",assignee:resource.assignee||""},parents:[]}]
 });
 if(result.type!=="success")return {allow:false,reason:[],error:"Policy evaluation failed"};
 const errors=result.response.diagnostics.errors;
 return {allow:result.response.decision==="allow"&&errors.length===0,reason:result.response.diagnostics.reason,error:errors.length?"Policy evaluation error":null};
 }catch{return {allow:false,reason:[],error:"Policy engine unavailable"}}
}
module.exports={decide,policies};

const actors = {
  coordinator:{name:"Ananya",role:"coordinator"},
  maya:{name:"Maya",role:"volunteer"},
  rohan:{name:"Rohan",role:"volunteer"}
};
function seed(){
 return {
  revision:0,
  depots:[
   {id:"D1",name:"North Community Hall",area:"North district",stock:42,x:17,y:22},
   {id:"D2",name:"College Collection Point",area:"Central district",stock:32,x:47,y:40},
   {id:"D3",name:"Railway Relief Desk",area:"South district",stock:24,x:77,y:76}
  ],
  shelters:[
   {id:"S1",name:"Night Haven",area:"Old town",need:38,priority:5,x:38,y:19},
   {id:"S2",name:"Seva Night Shelter",area:"East district",need:33,priority:5,x:83,y:35},
   {id:"S3",name:"Community Rest Centre",area:"West district",need:28,priority:3,x:19,y:63},
   {id:"S4",name:"Station Outreach",area:"South district",need:29,priority:2,x:59,y:82}
  ],
  routes:[["D1","S1",2.1],["D1","S2",6.8],["D1","S3",4.2],["D2","S1",3.4],["D2","S2",4.0],["D2","S3",3.2],["D2","S4",5.1],["D3","S1",9.1],["D3","S2",4.7],["D3","S3",8.5],["D3","S4",2.0]].map(([depot,shelter,km])=>({depot,shelter,km})),
  deliveries:[],audit:[]
 };
}
module.exports={seed,actors};
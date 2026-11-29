import {readMapData} from './map-data.js';
import packets from './city-pack.json';
const named = new Map(packets.map(p => [p.name,p]));
export const cityIndex=packets.map(({name,state,center,bbox,contextBounds})=>({name,state,center,bbox,contextBounds}));
const cache=new Map();
const pending=new Map();
const pauseDecode=()=>globalThis.scheduler?.yield?.() || new Promise(resolve=>setTimeout(resolve,0));
const imageFromBase64=src=>new Promise((resolve,reject)=>{
 const image=new Image(); image.onload=()=>resolve(image);image.onerror=reject;image.src='data:image/webp;base64,'+src;
});
function softenGroundLayers(layers){
 const result=[layers[0]];
 for(const current of layers.slice(1)){
  const source=current.image;
  const overlay=document.createElement('canvas');overlay.width=source.width;overlay.height=source.height;
  const ink=overlay.getContext('2d');ink.drawImage(source,0,0);ink.globalCompositeOperation='destination-in';
  for(const vertical of [false,true]){
   const gradient=ink.createLinearGradient(0,0,vertical?0:overlay.width,vertical?overlay.height:0);
   for(const [at,alpha] of [[0,0],[.025,.04],[.075,.48],[.14,1],[.86,1],[.925,.48],[.975,.04],[1,0]])gradient.addColorStop(at,'rgba(0,0,0,'+alpha+')');
   ink.fillStyle=gradient;ink.fillRect(0,0,overlay.width,overlay.height);
  }
  const composite=document.createElement('canvas');composite.width=overlay.width;composite.height=overlay.height;
  const ctx=composite.getContext('2d');const [w,s,e,n]=current.bounds;
  for(const prev of result){const [l,b,r,t]=prev.bounds;ctx.drawImage(prev.image,(l-w)/(e-w)*composite.width,(n-t)/(n-s)*composite.height,(r-l)/(e-w)*composite.width,(t-b)/(n-s)*composite.height);}
  ctx.drawImage(overlay,0,0);result.push({bounds:current.bounds,image:composite});
 }
 return result;
}
async function decodeBuildings(buildings,origin){
 const large=[];
 let slice=performance.now();
 for(const [height,bottom,id,...rings] of buildings){
  const coords=rings.map(r=>{
   let a=origin[0],b=origin[1];const ring=[];
   for(let i=0;i<r.length;i+=2){a+=r[i];b+=r[i+1];ring.push([a/1e5,b/1e5]);}
   ring.push(ring[0]);return ring;
  });
  large.push({type:'Feature',properties:{kind:'building',class:'building',osm:'omt'+id,height:height||null,base:bottom||0},geometry:{type:'Polygon',coordinates:coords}});
  if(large.length%256===0&&performance.now()-slice>5){await pauseDecode();slice=performance.now();}
 }
 return large;
}
async function decodeCity(packet){
 const {name,center,bbox,contextBounds}=packet;
 const span=Math.max((bbox[2]-bbox[0])*111.32*Math.cos(center[1]*Math.PI/180),(bbox[3]-bbox[1])*111.32);
 const startZoom=Math.max(1.55,Math.min(12,span/1.9));
 const common={type:'FeatureCollection',name,bbox,contextBounds,startCenter:center,startZoom};
 const [{buildings,origin,base},core]=await Promise.all([readMapData('cities/'+packet.id),name==='Potsdam'?readMapData('potsdam'):null]);
 const [images,large]=await Promise.all([
  Promise.all(base.map(async ([bounds,src])=>({bounds,image:await imageFromBase64(src)}))),
  decodeBuildings(buildings,origin)
 ]);
 const groundLayers=softenGroundLayers(images);
 return {...common,groundLayers,detailBounds:core?.bbox,features:core?[...large,...core.features]:large,
   trees:core?.trees || [],nikolaiParts:core?.nikolaiParts || []};
}
export function loadCity(name) {
 const packet=named.get(name);
 if(!packet)return Promise.reject(new Error('Kein vorbereiteter Stadtausschnitt für '+name));
 if(cache.has(name)){
  const data=cache.get(name);
  cache.delete(name);cache.set(name,data);
  return Promise.resolve(data);
 }
 if(pending.has(name))return pending.get(name);
 const result=decodeCity(packet).then(data=>{
  cache.set(name,data);
  while(cache.size>3)cache.delete(cache.keys().next().value);
  return data;
 }).finally(()=>pending.delete(name));
 pending.set(name,result);
 return result;
}

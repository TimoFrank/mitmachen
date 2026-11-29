import {createCareTileProvider} from './geo-tiles/provider.js';
import {buildCityTile} from './city-tile-geometry.js';

const atlasBounds=[5.5,47,15.5,55.25],clamp=(x,lo,hi)=>Math.min(hi,Math.max(lo,x));
const tileX=(lon,z)=>(lon+180)/360*2**z;
const tileY=(lat,z)=>(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)*.5*2**z;
const lon=(x,z)=>x/2**z*360-180;
const lat=(y,z)=>Math.atan(Math.sinh(Math.PI*(1-2*y/2**z)))*180/Math.PI;
const id=(z,x,y)=>z+'/'+x+'/'+y;
const covers=(a,b)=>a&&a[0]<=b[0]&&a[1]<=b[1]&&a[2]>=b[2]&&a[3]>=b[3];
const intersects=(a,b)=>a[0]<b[2]&&a[2]>b[0]&&a[1]<b[3]&&a[3]>b[1];
const orderedBounds=b=>Array.isArray(b)&&b.length===4&&b.every(Number.isFinite)&&b[0]<b[2]&&b[1]<b[3];

export function visibleCityTiles(bounds,width,height,exclude){
  if(!orderedBounds(bounds)||!Number.isFinite(width)||!Number.isFinite(height)||width<1||height<1||!intersects(bounds,atlasBounds))return [];
  const w=Math.max(bounds[0],atlasBounds[0]),s=Math.max(bounds[1],atlasBounds[1]);
  const e=Math.min(bounds[2],atlasBounds[2]),n=Math.min(bounds[3],atlasBounds[3]);
  // Choose the level from both axes. The edges of a tilted viewport can
  // stretch the latitude extent beyond that of a north-up orthogonal view.
  const ideal=Math.min(360*width/(bounds[2]-bounds[0]),height/(tileY(bounds[1],0)-tileY(bounds[3],0)));
  let z=clamp(Math.round(Math.log2(ideal/300)),10,15);
  let x0,x1,y0,y1;
  for(;;){
    x0=Math.floor(tileX(w,z));x1=Math.ceil(tileX(e,z))-1;
    y0=Math.floor(tileY(n,z));y1=Math.ceil(tileY(s,z))-1;
    if((x1-x0+1)*(y1-y0+1)<=42)break;
    if(z===10)return [];
    z--;
  }
  const cols=[],cx=tileX((w+e)/2,z),cy=tileY((s+n)/2,z);
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
    const b=[lon(x,z),lat(y+1,z),lon(x+1,z),lat(y,z)];
    if(!covers(exclude,b))cols.push({key:id(z,x,y),x,y,z,bounds:b,distance:Math.hypot(x+.5-cx,y+.5-cy)});
  }
  return cols.sort((a,b)=>a.distance-b.distance);
}

// Bound the lifetime of a stream to its regional coordinate system. A change
// of base discards local geometry; the local tile service keeps its own cache.
export function createCityTiles({T,geo,ground=()=>0,requestFrame=()=>{},endpoint}){
  const group=T?new T.Group():null;
  if(group)group.name='Kommunale Kartenkacheln';
  const cut=T?{value:new T.Vector4(1,1,-1,-1)}:null;
  const readTile=createCareTileProvider(document.baseURI,endpoint);
  const cache=new Map(),active=new Set();
  let wanted=[],keys=new Set(),display=[],signature='',alpha=1,excluded=null;
  let disposed=false,retryTimer=null,tick=0;

  function showTiles(){
    // Keep a loaded parent until all its visible children are available.
    // Adjacent levels never draw the same roofs on top of one another.
    const parents=new Map();
    for(const t of wanted){
      if(cache.get(t.key)?.data)continue;
      for(let dz=1;dz<=3&&t.z-dz>=10;dz++){
        const p=cache.get(id(t.z-dz,t.x>>dz,t.y>>dz));
        if(p?.data){parents.set(p.tile.key,p);break;}
      }
    }
    const older=[...parents.values()].sort((a,b)=>a.tile.z-b.tile.z);
    const draw=new Set();
    for(const t of wanted){
      const p=older.find(r=>covers(r.tile.bounds,t.bounds));
      if(p){draw.add(p);continue;}
      const record=cache.get(t.key);
      if(record?.data){draw.add(record);continue;}
      // While zooming out, reuse already detailed children until their parent
      // arrives. Pick the coarsest complete piece at each known location.
      const children=[...cache.values()].filter(r=>r.data&&r.tile.z>t.z&&r.tile.z<=t.z+3&&covers(t.bounds,r.tile.bounds)).sort((a,b)=>a.tile.z-b.tile.z);
      for(const r of children){
        if(![...draw].some(old=>covers(old.tile.bounds,r.tile.bounds)))draw.add(r);
      }
    }
    for(const r of display)if(!draw.has(r)&&group){
      r.data.terrain.removeFromParent();r.data.solid?.removeFromParent();
    }
    display=[...draw];
    for(const r of display){
      r.last=++tick;
      if(group){
        if(!r.data.terrain.parent)group.add(r.data.terrain);
        if(r.data.solid&&!r.data.solid.parent)group.add(r.data.solid);
        r.data.terrain.material.opacity=alpha;
        if(r.data.solid)r.data.solid.material.opacity=alpha;
      }
    }
    if(group)group.visible=alpha>.001&&display.length>0;
  }
  function trim(){
    const protectedKeys=new Set([...keys,...display.map(r=>r.tile.key)]);
    const old=[...cache.values()].filter(r=>!protectedKeys.has(r.tile.key)&&!r.controller).sort((a,b)=>a.last-b.last);
    let bytes=0;
    for(const r of cache.values())bytes+=r.data?.bytes||0;
    for(const r of old){
      if(bytes<88*1024*1024&&cache.size<=70)break;
      bytes-=r.data?.bytes||0;r.data?.dispose();cache.delete(r.tile.key);
    }
  }
  async function load(r){
    const controller=new AbortController();r.controller=controller;active.add(controller);
    const signal=controller.signal;
    try{
      const packet=await readTile(r.tile,signal);signal.throwIfAborted();
      if(!packet){r.unavailable=true;return;}
      if(packet.type!=='FeatureCollection'||!Array.isArray(packet.features))throw new Error('Ungültige Kartenkachel');
      const data=await buildCityTile({T,geo,ground,cut,tile:r.tile,packet,signal});
      if(disposed||signal.aborted){data.dispose();return;}
      r.data=data;r.failed=false;r.last=++tick;
    }catch(err){
      if(!signal.aborted&&!disposed){
        r.failed=true;r.tries++;r.status=err.status||0;
        r.permanent=r.status>=400&&r.status<500&&r.status!==408&&r.status!==429;
        r.retry=r.permanent||r.tries>=3 ? Infinity : Date.now()+1200*2**(r.tries-1);
      }
    }finally{
      active.delete(controller);r.controller=null;
      if(!disposed){showTiles();trim();pump();requestFrame();}
    }
  }
  function pump(){
    if(retryTimer!==null){clearTimeout(retryTimer);retryTimer=null;}
    let firstRetry=Infinity;
    for(const tile of wanted){
      let r=cache.get(tile.key);
      if(!r){r={tile,last:++tick,tries:0,retry:0};cache.set(tile.key,r);}
      if(r.data||r.controller||r.unavailable)continue;
      if(r.retry>Date.now()){firstRetry=Math.min(firstRetry,r.retry);continue;}
      if(active.size<4){r.failed=false;load(r);}
    }
    if(Number.isFinite(firstRetry))retryTimer=setTimeout(()=>{retryTimer=null;if(!disposed)pump()},Math.max(40,firstRetry-Date.now()));
  }
  function update({bounds,width,height,opacity=1,excludeBounds=null}={}){
    if(disposed)return;
    const exclusion=orderedBounds(excludeBounds)?excludeBounds:null;
    const amount=Number.isFinite(opacity)?clamp(opacity,0,1):1;
    const tiles=amount>.001?visibleCityTiles(bounds,width,height,exclusion):[];
    const mark=tiles.map(t=>t.key).join(';')+'|'+(exclusion?.join(',')||'');
    if(mark===signature&&alpha===amount)return;
    alpha=amount;excluded=exclusion;
    if(cut){
      if(excluded){const a=geo.xy([excluded[0],excluded[3]]),b=geo.xy([excluded[2],excluded[1]]);cut.value.set(...a,...b);}
      else cut.value.set(1,1,-1,-1);
    }
    if(mark!==signature){
      signature=mark;wanted=tiles;keys=new Set(tiles.map(t=>t.key));
      for(const [key,r] of cache){
        if(keys.has(key))continue;
        if(r.controller){r.controller.abort();cache.delete(key);}
        else if(r.failed&&!r.permanent)cache.delete(key);
      }
    }
    showTiles();trim();pump();
  }
  function draw2D(ctx){
    if(disposed||!display.length||alpha<=.001)return;
    ctx.save();ctx.globalAlpha*=alpha;
    for(const r of display){
      const [w,s,e,n]=r.tile.bounds,[x,z]=geo.xy([w,n]),[endX,endZ]=geo.xy([e,s]);
      if(excluded&&intersects(excluded,r.tile.bounds)){
        ctx.save();ctx.beginPath();ctx.rect(x,z,endX-x,endZ-z);
        const a=geo.xy([Math.max(excluded[0],w),Math.min(excluded[3],n)]),b=geo.xy([Math.min(excluded[2],e),Math.max(excluded[1],s)]);
        ctx.rect(a[0],a[1],b[0]-a[0],b[1]-a[1]);ctx.clip('evenodd');
        ctx.drawImage(r.data.canvas,x,z,endX-x,endZ-z);ctx.restore();
      }else ctx.drawImage(r.data.canvas,x,z,endX-x,endZ-z);
    }
    ctx.restore();
  }
  function status(){
    const rows=wanted.map(t=>cache.get(t.key));
    const ready=rows.filter(r=>r?.data).length,failed=rows.filter(r=>r?.failed).length;
    const unavailable=rows.filter(r=>r?.unavailable).length;
    return {zoom:wanted[0]?.z||0,wanted:wanted.length,ready,failed,unavailable,pending:wanted.length-ready-failed-unavailable,displayed:display.length,
      buildings:display.reduce((n,r)=>n+r.data.buildings,0),roads:display.reduce((n,r)=>n+r.data.roads,0)};
  }
  function dispose(){
    if(disposed)return;disposed=true;
    clearTimeout(retryTimer);
    for(const c of active)c.abort();
    for(const r of cache.values())r.data?.dispose();
    cache.clear();display=[];wanted=[];keys.clear();group?.removeFromParent();
  }
  return {group,update,draw2D,status,dispose};
}

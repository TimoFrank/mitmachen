import {paintRegionalVectors,paintNationalTopography,addCountryContext,enableDetailUniforms} from './regional-render.js';
import {drawSurfaceDetail} from './regional-render.js';
import {buildLandGeometry,buildStateSurroundings,neighboringStateIds,forNeighborBorders,contextTone,highlightNationalState,makeBoundaryPath,setNationalLandStyle} from './land-mesh.js';
export {prepareNationalTopography,drawSurfaceContext,drawSurfaceDetail} from './regional-render.js';
const makeCanvas = (w,h) => Object.assign(document.createElement('canvas'),{width:w,height:h});
const nationalSurfaces=new WeakMap();
const heroImages=new WeakMap();
// Adjacent BKG polygons always use different groups. Both styles keep that
// grouping distinct from the actual land-cover raster draped over the relief.
const stateGroup={'01':1,'02':2,'03':0,'04':1,'05':2,'06':1,'07':0,'08':2,
 '09':0,'10':1,'11':1,'12':2,'13':3,'14':3,'15':1,'16':2};
const stateTones={
 topographic:['#a5c3ae','#e5c695','#d7b8ad','#b9c1d3'],
 'topographic-muted':['#c8d7c6','#e3dac5','#d9debc','#c5d6d0']
};
export const isNationalTopographic=palette=>Object.hasOwn(stateTones,palette);
const nationalPalette=palette=>isNationalTopographic(palette)?palette:'blue';
const landStyle=palette=>isNationalTopographic(palette)?'topographic':'blue';
const edgeColor=(nation,palette)=>nation&&nationalPalette(palette)==='blue'?'#233c79':palette==='blue'?'#344b76':'#d8e1d0';

export function setHoveredState(part,feature){
 const canvas=part?.textureCanvas,base=nationalSurfaces.get(canvas);
 if(!base)return false;
 const target=isNationalTopographic(canvas.dataset.surfacePalette)?feature:null;
 if((part.hoveredState?.properties.id??null)===(target?.properties.id??null))return false;
 part.hoveredState=target;
 if(part.land)highlightNationalState(part.detailGPU.T,part,target,base.source);
 return true;
}

export function setNationalMapStyle(part,palette){
 const canvas=part?.textureCanvas,base=nationalSurfaces.get(canvas);
 const next=nationalPalette(palette);
 if(!base||canvas.dataset.surfacePalette===next)return false;
 const ctx=canvas.getContext('2d');
 const previous=canvas.dataset.surfacePalette;
 if(!base.styles.has(previous)){
   const saved=makeCanvas(canvas.width,canvas.height);
   saved.getContext('2d').drawImage(canvas,0,0);base.styles.set(previous,saved);
 }
 if(!base.styles.has(next))base.styles.set(next,renderSurface(base.geo,base.source,base.outline,true,next,base.hero));
 const map=base.styles.get(next);
 ctx.clearRect(0,0,canvas.width,canvas.height);ctx.drawImage(map,0,0);
 canvas.dataset.surfacePalette=next;
 if(next==='blue')setHoveredState(part,null);
 if(part.land)setNationalLandStyle(part.land,landStyle(next));
 if(part.top)part.top.material.map.needsUpdate=true;
 if(part.detailGPU)part.detailGPU.edge.value.set(edgeColor(true,next));
 releaseSurface(part);
 return true;
}

export function rings(g) {
  if(g.type==='Polygon') return g.coordinates;
  if(g.type==='MultiPolygon') return g.coordinates.flat();
  if(g.type==='LineString') return [g.coordinates];
  if(g.type==='MultiLineString') return g.coordinates;
  return [];
}
export function boundsOf(feature) {
  let w=180,s=90,e=-180,n=-90;
  for(const r of rings(feature.geometry))for(const [x,y] of r){w=Math.min(w,x);s=Math.min(s,y);e=Math.max(e,x);n=Math.max(n,y)}
  return [w,s,e,n];
}
export function contains(feature,c) {
  if(!feature||!c)return false;
  const pointInRing=(r)=>{let inside=false;for(let i=0,j=r.length-1;i<r.length;j=i++){
    const a=r[i],b=r[j];if((a[1]>c[1])!==(b[1]>c[1])&&c[0]<(b[0]-a[0])*(c[1]-a[1])/(b[1]-a[1])+a[0])inside=!inside;
  }return inside};
  const polys=feature.geometry.type==='Polygon'?[feature.geometry.coordinates]:feature.geometry.coordinates;
  return polys.some(p=>pointInRing(p[0])&&!p.slice(1).some(pointInRing));
}
export function createGeo(bounds) {
  const [w,s,e,n]=bounds, mid=(s+n)/2, mx=111320*Math.cos(mid*Math.PI/180), my=111320;
  const unitsPerMeter=1000/Math.max((e-w)*mx,(n-s)*my),width=(e-w)*mx*unitsPerMeter,depth=(n-s)*my*unitsPerMeter;
  return {bounds,width,depth,unitsPerMeter,xy:([lon,lat])=>[(lon-(w+e)/2)*mx*unitsPerMeter,((s+n)/2-lat)*my*unitsPerMeter],ll:([x,z])=>[(w+e)/2+x/(mx*unitsPerMeter),(s+n)/2-z/(my*unitsPerMeter)]};
}
function sample(dem,c) {
 const [w,s,e,n]=dem.bbox, gx=Math.max(0,Math.min(dem.width-1.0001,(c[0]-w)/(e-w)*(dem.width-1))),gy=Math.max(0,Math.min(dem.height-1.0001,(n-c[1])/(n-s)*(dem.height-1)));
 const x=Math.floor(gx),y=Math.floor(gy),u=gx-x,v=gy-y,k=y*dem.width+x;
 return (dem.values[k]*(1-u)+dem.values[k+1]*u)*(1-v)+(dem.values[k+dem.width]*(1-u)+dem.values[k+dem.width+1]*u)*v;
}
export function groundHeight(dem,geo,c,nation){
 const meters=Math.max(0,sample(dem,c));
 return meters*geo.unitsPerMeter*(nation?14:Math.max(1,Math.min(12,0.066/geo.unitsPerMeter)));
}
export function makeSurfaceTexture(geo,source,outline,nation,palette,heroImage,settings={}){
 const style=nation?nationalPalette(palette):palette;
 const surface=renderSurface(geo,source,outline,nation,style,heroImage,settings);
 if(nation&&!settings.detailLevel){
   nationalSurfaces.set(surface,{geo,source,outline,hero:heroImage,styles:new Map()});
   if(heroImage)heroImages.set(source,heroImage);
 }
 return surface;
}
function renderSurface(geo,source,outline,nation,palette,heroImage,settings={}){
 const [w,s,e,n]=geo.bounds, W=Math.max(1,Math.round((settings.maxPixels||1500)*geo.width/1000)),H=Math.max(1,Math.round((settings.maxPixels||1500)*geo.depth/1000)),surface=makeCanvas(W,H),ctx=surface.getContext('2d');
 surface.dataset.surfacePalette=palette;
 const px=([x,y])=>[(x-w)/(e-w)*W,(n-y)/(n-s)*H];
 const path=(g,target=ctx)=>{target.beginPath();for(const line of rings(g)){if(!line.length)continue;const start=px(line[0]);target.moveTo(...start);for(let i=1;i<line.length;i++)target.lineTo(...px(line[i]));if(g.type.endsWith('Polygon'))target.closePath()}};
 const colorStates=()=>{
   for(const feature of source.states?.features||[]){
     path(feature.geometry);ctx.fillStyle=stateTones[palette][stateGroup[feature.properties.id]]||'#d5ddca';ctx.fill('evenodd');
   }
 };
 if(nation&&isNationalTopographic(palette)){
   path(outline.geometry);ctx.save();ctx.clip('evenodd');
   ctx.fillStyle='#d5ddca';ctx.fillRect(0,0,W,H);colorStates();
   const hasMap=paintNationalTopography(ctx,px,settings.detailLevel||0);
   ctx.restore();
   if(hasMap)return surface;
 }
 const topographic=nation&&isNationalTopographic(palette);
 const dem=source.dem;
 const shadeRaster=makeCanvas(dem.width,dem.height),sr=shadeRaster.getContext('2d'),im=sr.createImageData(dem.width,dem.height);
 const dx=(dem.bbox[2]-dem.bbox[0])*111320*Math.cos((dem.bbox[3]+dem.bbox[1])*Math.PI/360)/dem.width;
 const dy=(dem.bbox[3]-dem.bbox[1])*111320/dem.height;
 for(let y=0;y<dem.height;y++)for(let x=0;x<dem.width;x++){
  const k=y*dem.width+x,h=dem.values[k],gx=(dem.values[y*dem.width+Math.min(dem.width-1,x+1)]-dem.values[y*dem.width+Math.max(0,x-1)])/(2*dx);
  const gy=(dem.values[Math.min(dem.height-1,y+1)*dem.width+x]-dem.values[Math.max(0,y-1)*dem.width+x])/(2*dy);
  const light=Math.max(-24,Math.min(24,(gx*.9+gy*.7)*(nation?170:305)));
  const t=Math.max(0,Math.min(1,h/(nation?1700:1500))),blue=palette==='blue',base=blue?[23+23*t,42+33*t,102+38*t]:[216+17*t,225+6*t,208-6*t];
  for(let c=0;c<3;c++)im.data[k*4+c]=base[c]+light;
  im.data[k*4+3]=255;
 }
 sr.putImageData(im,0,0);
 const imageBounds=(img,b)=>{const [left,top]=px([b[0],b[3]]),[right,bottom]=px([b[2],b[1]]);ctx.drawImage(img,left,top,right-left,bottom-top)};
 path(outline.geometry);ctx.save();ctx.clip('evenodd');
 ctx.fillStyle=nation&&!topographic?'#1d347a':'#cee0d3';ctx.fillRect(0,0,W,H);
 imageBounds(shadeRaster,dem.bbox);
 if(nation&&!topographic&&heroImage){ctx.globalAlpha=.76;imageBounds(heroImage,[5.7,47.17,15.2,55.18]);ctx.globalAlpha=1;ctx.globalCompositeOperation='screen';ctx.fillStyle='rgba(40,82,168,.38)';ctx.fillRect(0,0,W,H);ctx.globalCompositeOperation='source-over'}
 const vector=(collection,fill,stroke,size)=>{ctx.fillStyle=fill||'#fff';ctx.strokeStyle=stroke||'#000';ctx.lineWidth=size||1; ctx.lineCap='round';ctx.lineJoin='round';
  for(const f of collection?.features||[]){path(f.geometry);if(fill)ctx.fill('evenodd');if(stroke)ctx.stroke()}};
 if(!nation){
   paintRegionalVectors(ctx,source,geo.bounds,px,palette,settings.strokeScale||1,settings.detailLevel||0);
 }else if(topographic){
   ctx.globalAlpha=.72;colorStates();ctx.globalAlpha=1;
   vector(source.lakes,'#8caaa9');vector(source.rivers,null,'#90b1ae',1.25);
 }else{
   vector(source.rivers,null,'rgba(124,183,223,.43)',1.15);
 }
 ctx.restore();
 return surface;
}
export function buildSurface(T,geo,source,outline,nation,palette,heroImage,country) {
 const group=new T.Group(),textureCanvas=makeSurfaceTexture(geo,source,outline,nation,palette,heroImage);
 const tex=new T.CanvasTexture(textureCanvas);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=8;
 const land=buildLandGeometry(T,geo,source,outline,nation,palette,c=>groundHeight(source.dem,geo,c,nation));
 if(nation)setNationalLandStyle(land,landStyle(palette));
 const mat=new T.MeshStandardMaterial({map:tex,roughness:.94,metalness:0,side:T.FrontSide,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1});
 const top=new T.Mesh(land.top,mat);top.name='Gelände';top.receiveShadow=true;
 group.add(top,land.walls,land.underside);
 if(land.borders)group.add(land.borders);
 const shadow=makeCanvas(Math.max(100,Math.round(tex.image.width/2)+80),Math.max(100,Math.round(tex.image.height/2)+80));
 const sc=shadow.getContext('2d');sc.filter='blur(12px)';sc.drawImage(textureCanvas,40,40,shadow.width-80,shadow.height-80);sc.filter='none';sc.globalCompositeOperation='source-in';sc.fillStyle=nation?'rgba(20,41,71,.15)':'rgba(20,41,71,.055)';sc.fillRect(0,0,shadow.width,shadow.height);
 const st=new T.CanvasTexture(shadow);st.colorSpace=T.SRGBColorSpace;
 const ground=new T.Mesh(new T.PlaneGeometry(geo.width*shadow.width/(shadow.width-80),geo.depth*shadow.height/(shadow.height-80)),new T.MeshBasicMaterial({map:st,transparent:true,depthWrite:false}));ground.rotation.x=-Math.PI/2;ground.position.set(nation?3:1,nation?-7:-3,nation?4:1.5);group.add(ground);
 if(nation)addCountryContext(T,group,geo,source);
 else if(country){
   const id=outline.properties.id;
   if(country.mesh?.stateRange?.[id]){
     const [w,s,e,n]=source.dem.bbox;
     // Blend the regional and national DEM only outside the focused state's
     // frame. Their elevations agree at the shared edge of the relief.
     const elevation=c=>{
       const t=Math.max(0,Math.min(1,(c[0]-w)/((e-w)*.07),(e-c[0])/((e-w)*.07),
         (c[1]-s)/((n-s)*.07),(n-c[1])/((n-s)*.07)));
       const outer=groundHeight(country.dem,geo,c,false);
       return t?outer+(groundHeight(source.dem,geo,c,false)-outer)*t:outer;
     };
     const context=buildStateSurroundings(T,geo,country,id,elevation);
     if(context)group.add(context);
   }
 }
 const detailGPU=enableDetailUniforms(T,mat,tex,edgeColor(nation,palette));
 return {group,textureCanvas,top,detailGPU,land:nation?land:null,surfaceHeight:land.surfaceHeight,wallScale:land.wallScale};
}

export function setSurfaceView(part,geo,source,outline,nation,palette,{zoom,panX=0,panZ=0,aspect=1.65}={}) {
 if (!part||!geo||!source?.dem||!outline) return;
 if(part.wallScale)part.wallScale.value=Math.min(1,1.65/Math.max(1,zoom||1));
 const detail=part.detail||(part.detail={active:false});
 const gpu=part.detailGPU;
 if (!zoom||zoom<1.5) {
   detail.active=false;
   if(gpu)gpu.rect.value.set(0,0,0,0);
   return;
 }
 const step=zoom<2.65?1.7:zoom<4.15?2.95:zoom<6?4.75:zoom<10?7:12;
 const margin=1.52, maxSpan=1000*margin/step, w=Math.min(geo.width,maxSpan*Math.max(1,aspect)),h=Math.min(geo.depth,maxSpan);
 const leftMost=-geo.width/2,topMost=-geo.depth/2;
 const limit=(x,a,b)=>Math.max(a,Math.min(b,x));
 const x=limit(Math.round((panX-w/2)/(w*.18))*(w*.18),leftMost,-leftMost-w);
 const z=limit(Math.round((panZ-h/2)/(h*.18))*(h*.18),topMost,-topMost-h);
 const key=palette+':'+[x,z,w,h,step].map(v=>v.toFixed(2)).join(',');
 if(detail.key!==key) {
   const [west,north]=geo.ll([x,z]),[east,south]=geo.ll([x+w,z+h]);
   const cutGeo=createGeo([west,south,east,north]);
   const windowCanvas=renderSurface(cutGeo,source,outline,nation,palette,nation?heroImages.get(source):null,{maxPixels:1900,detailLevel:step>=2.95?2:1,strokeScale:1.18});
   Object.assign(detail,{key,canvas:windowCanvas,x,z,w,h});
   if(gpu){
     const previous=gpu.sampler.value;
     const texture=new gpu.T.CanvasTexture(windowCanvas);
     texture.colorSpace=gpu.T.SRGBColorSpace;
     texture.anisotropy=8;
     gpu.sampler.value=texture;
     if(previous!==gpu.texture)previous.dispose();
   }
 }
 detail.active=true;
 if(gpu)gpu.rect.value.set(x/geo.width+.5,.5-(z+h)/geo.depth,w/geo.width,h/geo.depth);
}

// Detail textures live in a custom shader uniform, not in material.map. Restore
// the base sampler before disposing the patch. Repeated releases are harmless.
export function releaseSurface(part) {
 if(!part)return;
 const gpu=part.detailGPU;
 if(gpu) {
   const detailTexture=gpu.sampler.value;
   gpu.rect.value.set(0,0,0,0);
   gpu.sampler.value=gpu.texture;
   if(detailTexture && detailTexture!==gpu.texture)detailTexture.dispose();
 }
 if(part.detail) {
   part.detail.active=false;
   part.detail.canvas=null;
   part.detail.key=null;
 }
}


function featurePath(feature,geo){
   const path=new Path2D();
   for(const ring of rings(feature.geometry)) {
     if(!ring.length)continue;
     path.moveTo(...geo.xy(ring[0]));
     for(let i=1;i<ring.length;i++)path.lineTo(...geo.xy(ring[i]));
     path.closePath();
   }
   return path;
}
function drawStateSurroundings(ctx,part,geo,country,id){
 if(!country?.mesh?.stateRange?.[id])return;
 if(!part.neighborPaths){
   const neighbors=neighboringStateIds(country,id);
   part.neighborPaths=country.states.features.filter(f=>neighbors.includes(f.properties.id)).map(f=>({
     path:featurePath(f,geo),tone:contextTone(f.properties.id)
   }));
   part.neighborBorders=new Path2D();
   forNeighborBorders(country,id,(a,b)=>{
     part.neighborBorders.moveTo(...geo.xy(a));part.neighborBorders.lineTo(...geo.xy(b));
   });
 }
 const fadingInk=tone=>{
   const gradient=ctx.createRadialGradient(0,0,0,0,0,1550);
   gradient.addColorStop(0,tone+'ca');gradient.addColorStop(.42,tone+'ca');gradient.addColorStop(1,tone+'00');
   return gradient;
 };
 ctx.save();
 for(const {path,tone} of part.neighborPaths){
   ctx.fillStyle=fadingInk(tone);ctx.fill(path,'evenodd');
 }
 const transform=ctx.getTransform(),scale=Math.sqrt(Math.abs(transform.a*transform.d-transform.b*transform.c))||1;
 ctx.lineWidth=ctx.canvas.width/(ctx.canvas.clientWidth||ctx.canvas.width)/scale;
 ctx.strokeStyle=fadingInk('#819587');ctx.stroke(part.neighborBorders);
 ctx.restore();
}
export function drawSurfaceBase(ctx,part,geo,source,outline,country) {
 if(!part.landPath) {
   part.landPath=featurePath(outline,geo);
   if(source.mesh?.borders && outline.properties.id==='DE')part.borderPath=makeBoundaryPath(source,geo);
 }
 if(outline.properties.id!=='DE')drawStateSurroundings(ctx,part,geo,country,outline.properties.id);
 ctx.save();ctx.clip(part.landPath,'evenodd');
 const national=outline.properties.id==='DE';
 const palette=part.textureCanvas.dataset.surfacePalette;
 ctx.fillStyle=edgeColor(national,palette);
 ctx.fillRect(-geo.width/2,-geo.depth/2,geo.width,geo.depth);
 ctx.drawImage(part.textureCanvas,-geo.width/2,-geo.depth/2,geo.width,geo.depth);
 drawSurfaceDetail(ctx,part);
 if(part.borderPath) {
   const transform=ctx.getTransform(),scale=Math.sqrt(Math.abs(transform.a*transform.d-transform.b*transform.c)) || 1;
   ctx.strokeStyle='rgba(194,211,237,.74)';
   const pixelRatio=ctx.canvas.width/(ctx.canvas.clientWidth||ctx.canvas.width);
   if(isNationalTopographic(palette)){
     ctx.strokeStyle='rgba(246,245,224,.95)';ctx.lineWidth=pixelRatio*3.05/scale;
     ctx.stroke(part.borderPath);ctx.strokeStyle='#5a6a5b';
   }
   ctx.lineWidth=pixelRatio*(isNationalTopographic(palette)?1.55:1.1)/scale;
   ctx.lineJoin='round';ctx.lineCap='round';
   ctx.stroke(part.borderPath);
   if(part.hoveredState){
     const hover=part.hoveredState;
     if(part.hoverPath?.feature!==hover)part.hoverPath={feature:hover,path:featurePath(hover,geo)};
     const path=part.hoverPath.path;
     ctx.fillStyle='rgba(53,115,93,.61)';ctx.fill(path,'evenodd');
     ctx.strokeStyle='#fff8df';ctx.lineWidth=pixelRatio*4.8/scale;ctx.stroke(path);
     ctx.strokeStyle='#193d35';ctx.lineWidth=pixelRatio*2.5/scale;ctx.stroke(path);
   }
 }
 ctx.restore();
}

import {isGematikPart,bindGematikMesh} from './gematik-berlin.js';
/* Camera-independent municipal map geometry. The same projection is used for a
   direct city view and for streaming this detail into an existing regional scene. */
const bounded = value => Math.max(0,Math.min(1,value));
const ease = value => {const t=bounded(value);return t*t*(3-2*t);};
export function cityToRegionTransform(T,cityGeo,regionGeo){
  const toRegion=(x,z)=>regionGeo.xy(cityGeo.ll([x,z]));
  const [tx,tz]=toRegion(0,0),[xx]=toRegion(1,0),[,zz]=toRegion(0,1);
  return new T.Matrix4().makeScale(xx-tx,regionGeo.unitsPerMeter/cityGeo.unitsPerMeter,zz-tz).setPosition(tx,0,tz);
}

// Sample the actual triangles of the already rendered regional terrain. This
// avoids mismatches caused by sampling the source DEM at a different spacing.
export function makeCityTerrainSampler(cityGeo,regionGeo,regionTop){
  const mesh=regionTop?.geometry || regionTop;
  const attrs=mesh?.attributes?.position, params=mesh?.parameters;
  if(!attrs || !params?.widthSegments || !params?.heightSegments)return null;
  const nx=params.widthSegments,nz=params.heightSegments,stride=nx+1;
  if(attrs.count!==stride*(nz+1))return null;
  const ratio=cityGeo.unitsPerMeter/regionGeo.unitsPerMeter;
  const sx=nx/regionGeo.width,sz=nz/regionGeo.depth;
  const sample=ll=>{
    const [x,z]=regionGeo.xy(ll),gx=Math.max(0,Math.min(nx-1e-8,(x+regionGeo.width/2)*sx)),gz=Math.max(0,Math.min(nz-1e-8,(z+regionGeo.depth/2)*sz));
    const ix=Math.floor(gx),iz=Math.floor(gz),fx=gx-ix,fz=gz-iz,idx=iz*stride+ix;
    const a=attrs.getY(idx),b=attrs.getY(idx+stride),c=attrs.getY(idx+stride+1),d=attrs.getY(idx+1);
    return ratio*(fx+fz<=1?(1-fx-fz)*a+fz*b+fx*d:(fx+fz-1)*c+(1-fx)*b+(1-fz)*d);
  };
  sample.cityGrid={
    x:Array.from({length:nx+1},(_,i)=>cityGeo.xy(regionGeo.ll([i/sx-regionGeo.width/2,0]))[0]),
    z:Array.from({length:nz+1},(_,i)=>cityGeo.xy(regionGeo.ll([0,i/sz-regionGeo.depth/2]))[1])
  };
  return sample;
}

function groundGeometry(T,geo,bounds,sample,offset){
  const [x0,z0]=geo.xy([bounds[0],bounds[3]]),[x1,z1]=geo.xy([bounds[2],bounds[1]]);
  function stops(a,b,source){
    if(source)return [a,...source.filter(v=>v>a+1e-5&&v<b-1e-5),b];
    const steps=sample?Math.max(2,Math.min(90,Math.ceil((b-a)/geo.unitsPerMeter/400))):1;
    return Array.from({length:steps+1},(_,i)=>a+(b-a)*i/steps);
  }
  const xs=stops(x0,x1,sample?.cityGrid?.x),zs=stops(z0,z1,sample?.cityGrid?.z);
  const position=[],uv=[],indices=[];
  for(const z of zs)for(const x of xs){
    position.push(x,(sample?.(geo.ll([x,z])) || 0)+offset,z);uv.push((x-x0)/(x1-x0),1-(z-z0)/(z1-z0));
  }
  for(let i=0;i<zs.length-1;i++)for(let j=0;j<xs.length-1;j++){
    const a=i*xs.length+j,b=a+xs.length,d=a+1,c=b+1;
    indices.push(a,b,d,b,c,d);
  }
  const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(position,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geometry.setIndex(indices);
  geometry.computeVertexNormals();geometry.computeBoundingSphere();return geometry;
}

// Compose all resolutions in one terrain draw. A single global blend avoids
// four overlapping translucent rectangles during the approach to a city.
function groundMaterial(T,layers,outer,softEdge){
  const tex=image=>{const t=new T.CanvasTexture(image);t.colorSpace=T.SRGBColorSpace;t.anisotropy=8;return t;};
  const material=new T.MeshBasicMaterial({map:tex(layers[0].image),transparent:true,depthWrite:false,depthTest:false});
  const [west,south,east,north]=outer;
  const detail=layers.slice(1).map(({image,bounds},i)=>{
    const texture=tex(image);material['cityTexture'+i]=texture;
    return {texture,rect:new T.Vector4((bounds[0]-west)/(east-west),(bounds[1]-south)/(north-south),(bounds[2]-bounds[0])/(east-west),(bounds[3]-bounds[1])/(north-south))};
  });
  material.onBeforeCompile=shader=>{
    let declarations='',replacement='vec4 cityPixel=texture2D(map,vMapUv);\n';
    detail.forEach((layer,i)=>{
      const name='cityMap'+i,rect='cityRect'+i;
      shader.uniforms[name]={value:layer.texture};shader.uniforms[rect]={value:layer.rect};
      declarations+='uniform sampler2D '+name+'; uniform vec4 '+rect+';\n';
      replacement+='{ vec2 p=(vMapUv-'+rect+'.xy)/'+rect+'.zw; if(all(greaterThanEqual(p,vec2(0.)))&&all(lessThanEqual(p,vec2(1.))))cityPixel=texture2D('+name+',p); }\n';
    });
    if(softEdge)replacement+='cityPixel.a*=1.-smoothstep(.62,1.,length((vMapUv-.5)*2.));\n';
    replacement+='diffuseColor*=cityPixel; if(diffuseColor.a<.001)discard;';
    shader.fragmentShader=declarations+shader.fragmentShader.replace('#include <map_fragment>',replacement);
  };
  material.customProgramCacheKey=()=> 'vk-map-mosaic-'+detail.length+(softEdge?'-rim':'');
  return material;
}
const cityDrawStates=new WeakMap();
export function setCityBlend(group,amount=1){
  const state=cityDrawStates.get(group);if(!state)return false;
  const a=bounded(amount);
  if(state.blend===a)return false;
  state.blend=a;
  state.base.material.opacity=a;
  state.base.visible=a>.001;
  const buildings=ease((a-.35)/.65);
  const casts=buildings>.67,shadowsChanged=state.casts!==casts;
  state.casts=casts;
  for(const mesh of state.solids){
    mesh.visible=buildings>.002;
    mesh.material.opacity=buildings;
    mesh.castShadow=casts;
  }
  state.shadow.visible=buildings>.01;state.shadow.material.opacity=.24*buildings;
  return shadowsChanged;
}
// An optional source-space alpha mask for a synchronized Canvas fallback.
export function softCityBoundary(canvas){
  const ctx=canvas.getContext('2d');ctx.save();ctx.scale(canvas.width,canvas.height);
  const mask=ctx.createRadialGradient(.5,.5,0,.5,.5,.5);
  for(const [p,a]of [[0,1],[.62,1],[.715,.84],[.81,.5],[.905,.16],[1,0]])mask.addColorStop(p,'rgba(0,0,0,'+a+')');
  ctx.globalCompositeOperation='destination-in';ctx.fillStyle=mask;ctx.fillRect(0,0,1,1);ctx.restore();
  return canvas;
}
export function buildCity(T,dataset,geo,options={}){
  const iter=buildCityParts(T,dataset,geo,options);
  let result=iter.next();while(!result.done)result=iter.next();return result.value;
}
export async function buildCityAsync(T,dataset,geo,options={}){
  const iter=buildCityParts(T,dataset,geo,options);
  const yieldBrowser=()=>globalThis.scheduler?.yield?.() || new Promise(resolve=>setTimeout(resolve,0));
  let start=performance.now(),result=iter.next();
  while(!result.done){
    if(performance.now()-start>5){await yieldBrowser();start=performance.now();}
    result=iter.next();
  }
  return result.value;
}
function* buildCityParts(T, dataset, geo, options) {
  const gematikParts=new Set(dataset.name==='Berlin'?dataset.features.filter(isGematikPart).map(f=>f.properties):[]), gematikRanges=[];
  const group = new T.Group();
  group.name = dataset.name || 'Potsdamer Innenstadt';
  const {width, depth, unitsPerMeter: unit} = geo;
  const groundY=typeof options.groundY==='function'?options.groundY:null;
  const heightAtLocal=(x,z)=>groundY?.(geo.ll([x,z])) || 0;
  const needsDetail=!!dataset.detailBounds || !dataset.groundLayers?.length;
  const size=needsDetail?2048:1;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1,Math.round(size * width / Math.max(width, depth)));
  canvas.height = Math.max(1,Math.round(size * depth / Math.max(width, depth)));
  const ctx = canvas.getContext('2d');
  const sx = canvas.width / width, sz = canvas.height / depth, pixelMeter = unit * sx;
  const all=[];
  for (const f of dataset.features) {
    const area = f.geometry.type === 'Polygon';
    const rings = (area ? f.geometry.coordinates : [f.geometry.coordinates]).map(r => r.map(v => geo.xy(v)));
    all.push({p:f.properties,rings,area});
    if(all.length%250===0)yield;
  }
  const px = p => [(p[0] + width/2) * sx, (p[1] + depth/2) * sz];
  function trace(rings, closed) {
    ctx.beginPath();
    for (const ring of rings) {
      ring.forEach((point, i) => { const [x,y] = px(point); if(i) ctx.lineTo(x,y); else ctx.moveTo(x,y); });
      if(closed) ctx.closePath();
    }
  }
  function hash(text) {
    let n = 0;
    for (const char of text) n = (Math.imul(31,n) + char.charCodeAt(0)) | 0;
    return (n >>> 0) / 4294967296;
  }
  function buildingHeight(p) {
    if(p.height > 0) return p.height;
    if(p.levels > 0) return 3 * p.levels;
    if(['garage','garages','shed','hut','allotment_house','service','outbuilding'].includes(p.class)) return 3.1;
    if(['apartments','hotel','office','commercial','public','school','civic'].includes(p.class)) return 12;
    return 7.5;
  }
  const ranges = {motorway:19, trunk:17, primary:14, secondary:11, tertiary:9, residential:6.5,
    living_street:5.5, unclassified:5.5, pedestrian:5.2, service:3.8, cycleway:2.7, footway:2.1, path:1.8, steps:1.7};
  const roadWidth = c => ranges[c] || (c.endsWith('_link') ? 6 : 4);
  const buildings=all.filter(f=>f.p.kind==='building');
  yield;
  if(needsDetail){
  const groundFill = '#e5e7dd';
  ctx.fillStyle = groundFill;
  ctx.fillRect(0,0,canvas.width,canvas.height);
  // The same georeferenced background continues beyond the close-range buildings.
  for(const layer of dataset.groundLayers||[]){
    const [x0,y0]=px(geo.xy([layer.bounds[0],layer.bounds[3]]));
    const [x1,y1]=px(geo.xy([layer.bounds[2],layer.bounds[1]]));
    ctx.drawImage(layer.image,x0,y0,x1-x0,y1-y0);
  }
  let untouched=null;
  if(dataset.detailBounds && dataset.groundLayers?.length){
    untouched=document.createElement('canvas');untouched.width=canvas.width;untouched.height=canvas.height;
    untouched.getContext('2d').drawImage(canvas,0,0);
  }
  for (const {p,rings} of all.filter(f=>f.p.kind==='green')) {
    const tones = p.class==='wood'||p.class==='forest' ? ['#a9c8b6','#b1cab8'] : ['#bdd3bc','#c5d8c0','#c0d5c5'];
    ctx.fillStyle=tones[Math.floor(hash(p.osm)*tones.length)];
    trace(rings,true); ctx.fill('evenodd');
  }
  for (const {p,rings} of all.filter(f=>f.p.kind==='water')) {
    trace(rings,true);
    ctx.fillStyle='#9dc7d4'; ctx.fill('evenodd');
    ctx.strokeStyle='#89b3c0'; ctx.lineWidth=1.15*pixelMeter; ctx.stroke();
    ctx.save(); ctx.clip('evenodd');
    ctx.strokeStyle='rgba(239,252,252,.23)'; ctx.lineWidth=1;
    const bounds=rings.flat().map(px);
    const loX=Math.min(...bounds.map(v=>v[0])), hiX=Math.max(...bounds.map(v=>v[0]));
    const loY=Math.min(...bounds.map(v=>v[1])), hiY=Math.max(...bounds.map(v=>v[1]));
    for(let y=loY+19;y<=hiY;y+=31) {
      for(let x=loX+((Math.round(y)*11)%77);x<=hiX;x+=84) {
        ctx.beginPath();ctx.moveTo(x,y);ctx.quadraticCurveTo(x+7,y+1.3,x+15,y);ctx.stroke();
      }
    }
    ctx.restore();
  }
  const roads = all.filter(f=>f.p.kind==='road').sort((a,b)=>roadWidth(a.p.class)-roadWidth(b.p.class));
  const rail = all.filter(f=>f.p.kind==='rail');
  ctx.lineJoin = ctx.lineCap = 'round';
  function* strokeRoads(rows, outline) {
    let painted=0;
    for (const {p,rings} of rows) {
      const w=roadWidth(p.class);
      ctx.lineWidth=(w+(outline ? (p.bridge?2.1:1.1) : 0))*pixelMeter;
      ctx.strokeStyle=outline?(p.bridge?'#92a7ab':'#c5c7bd'):(w>=8?'#fbf2dc':w>=4?'#fcfbf3':'#f5f4eb');
      trace(rings,false);ctx.stroke();
      if(++painted%200===0)yield;
    }
  }
  const roadBase=roads.filter(f=>!f.p.bridge && !f.p.tunnel), roadBridges=roads.filter(f=>f.p.bridge && !f.p.tunnel);
  yield* strokeRoads(roadBase,true);yield* strokeRoads(roadBase,false);
  for (const {p,rings} of rail.filter(f=>!f.p.tunnel)) {
    trace(rings,false); ctx.strokeStyle=p.class==='tram'?'#b6abb2':'#a79e97';
    ctx.lineWidth=(p.class==='tram'?.65:1.8)*pixelMeter;ctx.stroke();
  }
  yield* strokeRoads(roadBridges,true);yield* strokeRoads(roadBridges,false);
  // Short offset footprints suggest contact with the ground even without renderer shadow maps.
  let shaded=0;
  for (const {p,rings} of buildings) {
    const offset=Math.min(4.4, buildingHeight(p)*.17)*pixelMeter;
    ctx.save();ctx.translate(offset*.8,offset*.45);
    ctx.fillStyle='rgba(82,82,75,.19)';trace(rings,true);ctx.fill('evenodd');ctx.restore();
    if(++shaded%250===0)yield;
  }
  // One label per named street. Reserve a box so adjacent labels do not overlap.
  const taken=[], names=new Set();
  const labels=roads.filter(f=>f.p.name && !f.p.tunnel && roadWidth(f.p.class)>=5.5).map(f=>{
    const line=f.rings[0].map(px);
    let best=0,a=line[0],b=line[0];
    for(let i=0;i<line.length;i++)for(let j=i+1;j<line.length;j++) {
      const distance=Math.hypot(line[j][0]-line[i][0],line[j][1]-line[i][1]);
      if(distance>best) {best=distance;a=line[i];b=line[j];}
    }
    return {f,best,a,b,score:Math.min(best,500)*Math.sqrt(roadWidth(f.p.class))};
  }).sort((a,b)=>b.score-a.score);
  ctx.font='500 17px Arial, sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
  for (const {f,best,a,b} of labels) {
    const name=f.p.name, len=ctx.measureText(name).width;
    if(names.has(name)||name.length>33||best<len*1.28||names.size>=19)continue;
    const x=(a[0]+b[0])/2,y=(a[1]+b[1])/2;
    if(x<len/2+15||x>canvas.width-len/2-15||y<20||y>canvas.height-20)continue;
    if(taken.some(k=>Math.hypot(x-k[0],y-k[1])<Math.max(140,(k[2]+len)*.67)))continue;
    let angle=Math.atan2(b[1]-a[1],b[0]-a[0]);if(angle>Math.PI/2)angle-=Math.PI;if(angle< -Math.PI/2)angle+=Math.PI;
    ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.strokeStyle='rgba(254,253,245,.93)';ctx.lineWidth=3.6;
    ctx.strokeText(name,0,0);ctx.fillStyle='#566267';ctx.fillText(name,0,0);ctx.restore();
    names.add(name);taken.push([x,y,len]);
  }
  if(untouched){
    // The original detailed Potsdam survey ends at its extraction bounds. Blend
    // its vectors and shading over the real surroundings within a 170 m band.
    const [w,s,e,n]=dataset.detailBounds,[x0,y0]=px(geo.xy([w,n])),[x1,y1]=px(geo.xy([e,s]));
    const rim=Math.max(2,170*pixelMeter);ctx.globalCompositeOperation='destination-in';
    for(const vertical of [false,true]){
      const min=vertical?y0:x0,max=vertical?y1:x1;
      const bleed=Math.min(.24,rim/(max-min));const g=ctx.createLinearGradient(vertical?0:min,vertical?min:0,vertical?0:max,vertical?max:0);
      for(const [at,alpha]of [[0,0],[bleed*.4,.28],[bleed,1],[1-bleed,1],[1-bleed*.4,.28],[1,0]])g.addColorStop(at,'rgba(0,0,0,'+alpha+')');
      ctx.fillStyle=g;ctx.fillRect(0,0,canvas.width,canvas.height);
    }
    ctx.globalCompositeOperation='destination-over';ctx.drawImage(untouched,0,0);ctx.globalCompositeOperation='source-over';
  }
  }
  yield;
  const layers=[...(dataset.groundLayers||[])];
  if(needsDetail)layers.push({image:canvas,bounds:geo.bounds});
  const outer=layers[0].bounds,softEdge=options.softEdge??Boolean(groundY || options.regionalUnderlay);
  const mat=groundMaterial(T,layers,outer,softEdge);
  const terrainGeometry=groundGeometry(T,geo,outer,groundY,0);
  const base=new T.Mesh(terrainGeometry,mat);base.renderOrder=40;group.add(base);
  const shadeGeometry=groundGeometry(T,geo,geo.bounds,groundY,.018);
  const projectedShade=new T.Mesh(shadeGeometry,new T.ShadowMaterial({opacity:.24,depthWrite:false,depthTest:false}));
  projectedShade.renderOrder=41;projectedShade.receiveShadow=true;group.add(projectedShade);
  const solids=[];

  const pos=[],col=[],swatches=new Map();
  function rgb(hex) {if(!swatches.has(hex))swatches.set(hex,new T.Color(hex));return swatches.get(hex);}
  function facet(a,b,c,tone,up=false) {
    if(up && (b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2])<0) [b,c]=[c,b];
    pos.push(...a,...b,...c);
    for(let j=0;j<3;j++)col.push(tone.r,tone.g,tone.b);
  }
  const vertex=(v,h)=>[v[0],h,v[1]];
  function prism(rings, properties, height, bottom=0, landmark=false) {
    if(height<=bottom)return;
    rings=rings.map(r=>r.filter((v,i)=>i===0 || v[0]!==r[i-1][0] || v[1]!==r[i-1][1]));
    rings=rings.map(r=>r.length>1 && r[0][0]===r.at(-1)[0] && r[0][1]===r.at(-1)[1]?r.slice(0,-1):r).filter(r=>r.length>=3);
    if(!rings.length)return;
    const outer=rings[0];
    const ground=groundY?outer.reduce((highest,v)=>Math.max(highest,heightAtLocal(v[0],v[1])),-Infinity):0;
    const h=ground+height*unit, baseY=ground+bottom*unit+.035;
    const toneIndex=Math.floor(hash(properties.osm)*5);
    const mud=['#d0c5b0','#d2c8b6','#d3cec0','#c8c5b9','#cdc5b5'];
    const lids=['#e9dfca','#e9e4d8','#e4dfd2','#e4e0d4','#e5ddc9'];
    const roofKind=properties.roof;
    const pitched=['gabled','half-hipped','hipped','saltbox','skillion'].includes(roofKind);
    const sculpt=landmark && ['dome','pyramidal'].includes(roofKind);
    const cap = (pitched||sculpt) ? Math.min((properties.roofHeight||Math.min(2.6,height*.16))*unit,(h-baseY)*.9):0;
    const edgeY=h-cap;
    const wall=rgb(landmark?'#e2d7bf':mud[toneIndex]);
    const lid=rgb(landmark?(roofKind==='dome'?'#73968c':'#dbcfb6'):(properties.roofColor==='red'||properties.roofColor==='brown'?'#c7a691':lids[toneIndex]));
    for(const ring of rings) {
      // Outer OSM rings and holes are normalized to opposite winding by the data preparation.
      for(let i=0;i<ring.length;i++) {
        const a=ring[i],b=ring[(i+1)%ring.length];
        const a0=vertex(a,groundY?heightAtLocal(...a)+bottom*unit+.035:baseY),b0=vertex(b,groundY?heightAtLocal(...b)+bottom*unit+.035:baseY),a1=vertex(a,edgeY),b1=vertex(b,edgeY);
        facet(a0,b0,b1,wall);facet(a0,b1,a1,wall);
      }
    }
    if(sculpt && rings.length===1) {
      const center=outer.reduce((c,p)=>[c[0]+p[0]/outer.length,c[1]+p[1]/outer.length],[0,0]);
      const steps=roofKind==='dome'?7:1;
      const section=(p,i)=>{
        const theta=i/steps*Math.PI/2, scale=roofKind==='dome'?Math.cos(theta):1-i/steps;
        return [center[0]+(p[0]-center[0])*scale,edgeY+cap*(roofKind==='dome'?Math.sin(theta):i/steps),center[1]+(p[1]-center[1])*scale];
      };
      for(let j=0;j<steps;j++)for(let i=0;i<outer.length;i++) {
        const a=outer[i],b=outer[(i+1)%outer.length];
        facet(section(a,j),section(b,j),section(b,j+1),lid,true);
        if(j+1<steps)facet(section(a,j),section(b,j+1),section(a,j+1),lid,true);
      }
      return;
    }
    const allPoints=rings.flat(), contours=rings.map(r=>r.map(p=>new T.Vector2(...p)));
    const triangles=T.ShapeUtils.triangulateShape(contours[0],contours.slice(1));
    if(!pitched || cap===0 || rings.length>1) {
      for(const [a,b,c] of triangles)facet(vertex(allPoints[a],h),vertex(allPoints[b],h),vertex(allPoints[c],h),lid,true);
      return;
    }
    let dx=1,dz=0,len=0;
    for(let i=0;i<outer.length;i++){
      const a=outer[i],b=outer[(i+1)%outer.length], l=Math.hypot(b[0]-a[0],b[1]-a[1]);
      if(l>len){dx=(b[0]-a[0])/l;dz=(b[1]-a[1])/l;len=l;}
    }
    const dist=p=>p[1]*dx-p[0]*dz, values=outer.map(dist), min=Math.min(...values),max=Math.max(...values),mid=(max+min)/2;
    const elevation=p=>edgeY+cap*(1-Math.min(1,Math.abs(dist(p)-mid)/Math.max(.0001,(max-min)/2)));
    for(const tri of triangles) {
      const v=tri.map(i=>allPoints[i]);
      for(const side of [-1,1]) {
        const part=[];
        for(let i=0;i<3;i++){
          const a=v[i],b=v[(i+1)%3],da=(dist(a)-mid)*side,db=(dist(b)-mid)*side;
          if(da>=0)part.push(a);
          if((da<0&&db>0)||(da>0&&db<0)){const w=da/(da-db);part.push([a[0]+w*(b[0]-a[0]),a[1]+w*(b[1]-a[1])]);}
        }
        for(let i=1;i<part.length-1;i++){const a=part[0],b=part[i],c=part[i+1];facet(vertex(a,elevation(a)),vertex(b,elevation(b)),vertex(c,elevation(c)),lid,true);}
      }
    }
  }
  let built=0;
  for (const {p,rings} of buildings) {
    if(++built%120===0)yield;
    if(p.osm==='w28491617' && dataset.nikolaiParts?.length) continue;
    const start=pos.length/3;
    prism(rings,p,buildingHeight(p),p.base||0);
    if(gematikParts.has(p))gematikRanges.push([start,pos.length/3]);
  }
  for(const p of dataset.nikolaiParts||[]) {
    const ring=p.ring.map(v=>geo.xy(v));
    const area=ring.reduce((s,v,i)=>i===0?s:s+ring[i-1][0]*v[1]-v[0]*ring[i-1][1],0);
    if(area>0)ring.reverse();
    prism([ring],p,p.height,p.base,true);
  }
  yield;
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(col,3));
  geometry.computeVertexNormals();geometry.computeBoundingSphere();
  const architecture = new T.Mesh(geometry,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide,transparent:true}));
  bindGematikMesh(group,architecture,gematikRanges);
  solids.push(architecture);architecture.renderOrder=42;architecture.castShadow=true;architecture.receiveShadow=true;group.add(architecture);
  const trees=dataset.trees||[];
  if(trees.length) {
    const foliage=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),new T.MeshLambertMaterial({color:0xffffff,transparent:true}),trees.length);
    const o=new T.Object3D();
    trees.forEach((coord,i)=>{
      const [x,z]=geo.xy(coord),v=hash(String(coord[0]+i)), h=(3.3+v*4.1)*unit, r=(2.1+v*1.8)*unit;
      o.position.set(x,(groundY?.(coord)||0)+h*.6,z);o.scale.set(r,h*.56,r*.9);o.rotation.y=v*3.9;o.updateMatrix();foliage.setMatrixAt(i,o.matrix);
      foliage.setColorAt(i,rgb(['#88aa8e','#96b59b','#9bb89b','#a6bc9f'][i%4]));
    });
    foliage.instanceMatrix.needsUpdate=true;foliage.castShadow=true;foliage.renderOrder=43;solids.push(foliage);group.add(foliage);
  }
  cityDrawStates.set(group,{base,shadow:projectedShade,solids});
  setCityBlend(group,options.initialBlend??1);
  return group;
}

// A georeferenced context canvas for the software renderer. Source tiles are decoded once per city.
export function makeCityGroundCanvas(dataset,geo,bounds=dataset.contextBounds || dataset.bbox, options={}) {
 const canvas=document.createElement('canvas');
 const [w,s,e,n]=bounds;
 const ratio=(e-w)*Math.cos((s+n)*Math.PI/360)/(n-s);
 canvas.width=Math.round(2304*Math.min(1,ratio));canvas.height=Math.round(2304*Math.min(1,1/ratio));canvas.geoBounds=bounds;canvas.geoLayers=(dataset.groundLayers||[]).slice(1);
 const ctx=canvas.getContext('2d');ctx.fillStyle='#e5e7dd';ctx.fillRect(0,0,canvas.width,canvas.height);
 for(const {bounds:[l,b,r,t],image} of dataset.groundLayers||[])ctx.drawImage(image,(l-w)/(e-w)*canvas.width,(n-t)/(n-s)*canvas.height,(r-l)/(e-w)*canvas.width,(t-b)/(n-s)*canvas.height);
 if(!dataset.groundLayers?.length){for(const kind of ['green','water','road','rail','building'])for(const f of dataset.features){if(f.properties.kind!==kind)continue;const area=f.geometry.type==='Polygon';ctx.beginPath();for(const line of area?f.geometry.coordinates:[f.geometry.coordinates])line.forEach((v,i)=>{const x=(v[0]-w)/(e-w)*canvas.width,y=(n-v[1])/(n-s)*canvas.height;if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);});ctx.strokeStyle=ctx.fillStyle=({green:'#bed4bc',water:'#96c4d1',road:'#fffaf0',rail:'#aaa6a0',building:'#c1b6a3'})[kind];if(area)ctx.fill('evenodd');else ctx.stroke();}}
 return options.softEdge?softCityBoundary(canvas):canvas;
}

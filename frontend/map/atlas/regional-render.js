import {readMapData} from './map-data.js';
// Vector detail is redrawn in the current geographic window. A GPU texture window
// leaves the existing terrain geometry, lighting and pick coordinates untouched.
const featureBounds = new WeakMap();
function walkCoordinates(geo, callback) {
  if (geo.type === 'Point') callback([geo.coordinates]);
  else if (geo.type === 'LineString') callback(geo.coordinates);
  else if (geo.type === 'MultiLineString' || geo.type === 'Polygon') geo.coordinates.forEach(callback);
  else if (geo.type === 'MultiPolygon') geo.coordinates.forEach(poly => poly.forEach(callback));
}
function extentOf(feature) {
  if (!featureBounds.has(feature)) {
    let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
    walkCoordinates(feature.geometry, line => {
      for (const [x,y] of line) { w=Math.min(w,x); s=Math.min(s,y); e=Math.max(e,x); n=Math.max(n,y); }
    });
    featureBounds.set(feature,[w,s,e,n]);
  }
  return featureBounds.get(feature);
}
function overlaps(a,b) { return a[0]<=b[2] && a[2]>=b[0] && a[1]<=b[3] && a[3]>=b[1]; }
function roadRank(cls) {
  if (['motorway','trunk','Major Highway','Beltway'].includes(cls)) return 0;
  if (['primary','secondary','Secondary Highway'].includes(cls)) return 1;
  if (cls==='tertiary') return 2;
  return 3;
}
export function paintRegionalVectors(ctx, source, bounds, px, palette, scale, detail=0) {
  const blue=palette==='blue';
  const draw=(collection,fill,stroke,width,includes)=>{
    ctx.lineJoin='round';ctx.lineCap='round';ctx.lineWidth=(width||1)*scale;
    if(fill)ctx.fillStyle=fill;if(stroke)ctx.strokeStyle=stroke;
    for (const feature of collection?.features||[]) {
      if ((includes&&!includes(feature)) || !overlaps(extentOf(feature),bounds)) continue;
      ctx.beginPath();
      const poly=feature.geometry.type.endsWith('Polygon');
      walkCoordinates(feature.geometry,line=>{
        if(!line.length)return;
        ctx.moveTo(...px(line[0]));
        for(let i=1;i<line.length;i++)ctx.lineTo(...px(line[i]));
        if(poly)ctx.closePath();
      });
      if(fill)ctx.fill('evenodd');if(stroke)ctx.stroke();
    }
  };
  draw(source.forest||source.forests,blue?'rgba(91,151,154,.32)':'rgba(79,136,102,.43)');
  draw(source.settlement,blue?'rgba(180,177,178,.19)':'rgba(193,172,153,.48)');
  draw(source.lakes,blue?'#6799bc':'#84b7c6',blue?'#8bb3ce':'#73a7b5',.48);
  draw(source.rivers,null,blue?'#8bbbbf':'#76aebe',1.3);
  draw(source.boroughs||source.districts,null,blue?'rgba(218,228,237,.46)':'rgba(90,108,99,.46)',.85);
  if(detail>=1) {
    ctx.setLineDash([3*scale,2*scale]);
    draw(source.rails,null,blue?'rgba(210,211,221,.48)':'rgba(114,117,116,.56)',.78);
    ctx.setLineDash([]);
  }
  const roads=source.roads;
  for (let rank=Math.min(detail+1,3);rank>=0;rank--) {
    const eligible=f=>roadRank(f.properties.class)===rank;
    const width=[2.35,1.6,1.1,.78][rank];
    const casing=blue?'rgba(115,133,152,.62)':'rgba(162,154,132,.85)';
    const inner=rank===0 ? (blue?'#d9c7a1':'#f2d599') : (blue?'#bdcbd2':'#fff9e8');
    if(rank<2)draw(roads,null,casing,width+.68,eligible);
    draw(roads,null,inner,width,eligible);
  }

}

// The offline national landcover is shared by all camera scales. Rivers and
// roads remain vectors, so each zoom window gets a suitably fine stroke.
let nationalMap;
export async function prepareNationalTopography(packet){
  if(!packet)return;
  const image=new Image();image.src=packet.land;
  const [,lines]=await Promise.all([image.decode(),readMapData('gewaesser-verkehr')]);
  const paths={};
  for(const [kind,features] of Object.entries(lines)){
    const path=new Path2D();
    for(const line of features){
      path.moveTo(line[0]/4,line[1]/4);
      for(let i=2;i<line.length;i+=2)path.lineTo(line[i]/4,line[i+1]/4);
    }
    paths[kind]=path;
  }
  nationalMap={image,paths,bounds:packet.bounds};
}
export function paintNationalTopography(ctx,px,detail){
  if(!nationalMap)return false;
  const {image,paths,bounds:[w,s,e,n]}=nationalMap;
  const [x0,y0]=px([w,n]),[x1,y1]=px([e,s]);
  const sx=(x1-x0)/image.width,sy=(y1-y0)/image.height;
  ctx.save();
  // Bring individual land-cover patterns forward only when they occupy enough
  // screen space. The national view gives the state areas visual priority.
  ctx.globalAlpha=detail===0?.24:detail===1?.43:.64;
  ctx.drawImage(image,x0,y0,x1-x0,y1-y0);
  ctx.restore();
  ctx.save();ctx.translate(x0,y0);ctx.scale(sx,sy);
  ctx.lineCap='round';ctx.lineJoin='round';
  const scale=Math.sqrt(sx*sy);
  function stroke(kind,color,width){
    if(!paths[kind])return;
    ctx.strokeStyle=color;ctx.lineWidth=width/scale;ctx.stroke(paths[kind]);
  }
  if(detail)stroke('tributary','#a0bebe',1.1);
  stroke('river',detail?'#87aeb8':'#a1babb',detail?1.65:1.45);
  if(detail>=2)stroke('primary','#faf3da',1.25);
  // Draw light verges around the ochre highway only where two joins are legible.
  if(detail){
    stroke('trunk','#d7c7a6',1.05);
    stroke('motorway','#fcf6e8',2.2);
    stroke('motorway','#cdb88b',1.4);
  }
  ctx.restore();
  return true;
}

export function addCountryContext(T,group,geo,source) {
  if(!source.neighbors)return;
  const lines=[];
  for (const f of (source.neighborLines||source.neighbors).features) {
    walkCoordinates(f.geometry,ring=>{
      let prev=null;
      for(const pos of ring) {
        const v=geo.xy(pos);
        if(prev)lines.push(prev[0],-17,prev[1],v[0],-17,v[1]);
        prev=v;
      }
    });
  }
  const geom=new T.BufferGeometry();
  geom.setAttribute('position',new T.Float32BufferAttribute(lines,3));
  const material=new T.LineBasicMaterial({color:0xabbabc,transparent:true,opacity:.72,depthWrite:false});
  const outlines=new T.LineSegments(geom,material);
  outlines.renderOrder=-2;
  group.add(outlines);
}
export function drawSurfaceContext(ctx,part,geo,source) {
  if(!source?.neighbors)return;
  ctx.save();ctx.strokeStyle='rgba(145,164,170,.68)';ctx.lineWidth=1.25;ctx.lineJoin='round';
  for (const f of (source.neighborLines||source.neighbors).features) {
    ctx.beginPath();
    walkCoordinates(f.geometry,ring=>{
      if(!ring.length)return;
      ctx.moveTo(...geo.xy(ring[0]));
      for(let i=1;i<ring.length;i++)ctx.lineTo(...geo.xy(ring[i]));
    });
    ctx.stroke();
  }
  ctx.restore();
}
export function drawSurfaceDetail(ctx,part) {
  const detail=part?.detail;
  if(detail?.active && detail.canvas) ctx.drawImage(detail.canvas,detail.x,detail.z,detail.w,detail.h);
}

export function enableDetailUniforms(T,material,texture,edgeColor) {
  const rect={value:new T.Vector4(0,0,0,0)},sampler={value:texture},edge={value:new T.Color(edgeColor)};
  material.onBeforeCompile=shader=>{
    shader.uniforms.uAtlasBounds=rect;
    shader.uniforms.uAtlasEdge=edge;
    shader.uniforms.uAtlasDetail=sampler;
    shader.fragmentShader='uniform vec3 uAtlasEdge;\nuniform vec4 uAtlasBounds;\nuniform sampler2D uAtlasDetail;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
      #ifdef USE_MAP
        vec4 atlasTexel = texture2D(map, vMapUv);
        vec2 atlasUV = (vMapUv - uAtlasBounds.xy) / max(uAtlasBounds.zw, vec2(0.000001));
        if (uAtlasBounds.z > 0.0 && all(greaterThanEqual(atlasUV, vec2(0.0))) && all(lessThanEqual(atlasUV, vec2(1.0)))) {
          atlasTexel = texture2D(uAtlasDetail, atlasUV);
        }
        // The physical polygon sets the silhouette. Keep edge texels opaque when
        // minification samples across the cartographic canvas' transparent margin.
        atlasTexel.rgb=mix(uAtlasEdge,atlasTexel.rgb,atlasTexel.a);
        diffuseColor *= vec4(atlasTexel.rgb,1.0);
      #endif
    `);
  };
  material.customProgramCacheKey=()=> 'polygon-cartography-detail-v2';
  material.addEventListener('dispose',()=>{if(sampler.value!==texture)sampler.value?.dispose();});
  return {T,rect,sampler,texture,edge};
}

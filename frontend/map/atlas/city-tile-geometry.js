// A tile canvas uses the same longitude/latitude projection as the regional
// terrain. Both WebGL and the 2D fallback therefore share one street drawing.
const roadMeters={motorway:18,trunk:15,primary:12,secondary:10,tertiary:8,minor:6,
  residential:6,unclassified:5,service:3.7,track:2.8,path:1.9,footway:2,cycleway:2.6};
const classes=f=>f.properties?.class||'';
function roadWidth(f){return roadMeters[classes(f)]||4.5;}
function polygons(g){
  return g?.type==='Polygon'?[g.coordinates]:g?.type==='MultiPolygon'?g.coordinates:[];
}
function chains(g){
  if(g?.type==='LineString')return [g.coordinates];
  if(g?.type==='MultiLineString')return g.coordinates;
  return polygons(g).flat();
}
function heightMeters(p){
  const height=Number(p.height);
  if(height>0)return height;
  if(Number(p.levels)>0)return Number(p.levels)*3;
  if(['garage','shed','hut','service','outbuilding'].includes(p.class))return 3.2;
  return ['commercial','office','apartments','public'].includes(p.class)?12:7.5;
}
function pause(){return globalThis.scheduler?.yield?.()||new Promise(resolve=>setTimeout(resolve,0));}
function groundGrid(T,geo,bounds,ground,z){
  const [west,south,east,north]=bounds;
  const [x0,z0]=geo.xy([west,north]),[x1,z1]=geo.xy([east,south]);
  const n=z>=14?10:16,stride=n+1,pos=[],uv=[],indices=[],heights=[];
  for(let row=0;row<=n;row++)for(let col=0;col<=n;col++){
    const u=col/n,v=row/n,x=x0+(x1-x0)*u,t=z0+(z1-z0)*v;
    const h=ground(geo.ll([x,t]))||0;
    heights.push(h);pos.push(x,h,t);uv.push(u,1-v);
    if(row<n&&col<n){
      const a=row*stride+col,b=a+stride;indices.push(a,b,a+1,b,b+1,a+1);
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3));geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geometry.setIndex(indices);
  function sample(x,t){
    const u=Math.max(0,Math.min(n-1e-8,(x-x0)/(x1-x0)*n)),v=Math.max(0,Math.min(n-1e-8,(t-z0)/(z1-z0)*n));
    const i=Math.floor(u),j=Math.floor(v),a=j*stride+i,b=a+stride,fu=u-i,fv=v-j;
    return fu+fv<=1 ? heights[a]*(1-fu-fv)+heights[a+1]*fu+heights[b]*fv :
      heights[b+1]*(fu+fv-1)+heights[b]*(1-fu)+heights[a+1]*(1-fv);
  }
  return {geometry,sample};
}

function clipToExistingCity(material,cut){
  material.onBeforeCompile=shader=>{
    shader.uniforms.knownCityRect=cut;
    shader.vertexShader='varying vec2 tileXZ;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ntileXZ=position.xz;');
    shader.fragmentShader='varying vec2 tileXZ;\nuniform vec4 knownCityRect;\n'+shader.fragmentShader.replace('#include <clipping_planes_fragment>',
      '#include <clipping_planes_fragment>\nif(all(greaterThanEqual(tileXZ,knownCityRect.xy))&&all(lessThanEqual(tileXZ,knownCityRect.zw)))discard;');
  };
  material.customProgramCacheKey=()=> 'vk-city-tile-cut-1';
  return material;
}

function appendBuilding(T,feature,geo,bounds,field,verts,colors,tones){
  const props=feature.properties||{},bottom=Math.max(0,Number(props.min_height)||0);
  const height=Math.max(bottom+.4,heightMeters(props)),unit=geo.unitsPerMeter;
  const [w,s,e,n]=bounds,eps=2e-7;
  const cutSide=(a,b)=>Math.abs(a[0]-w)<eps&&Math.abs(b[0]-w)<eps||Math.abs(a[0]-e)<eps&&Math.abs(b[0]-e)<eps||
    Math.abs(a[1]-s)<eps&&Math.abs(b[1]-s)<eps||Math.abs(a[1]-n)<eps&&Math.abs(b[1]-n)<eps;
  const add=(v,h,tone)=>{verts.push(v.x,v.y+h*unit,v.z);colors.push(tone.r,tone.g,tone.b)};
  for(const polygon of polygons(feature.geometry)){
    const rings=polygon.map(r=>{
      const pts=[];
      for(const c of r){
        if(pts.length&&pts.at(-1).coord[0]===c[0]&&pts.at(-1).coord[1]===c[1])continue;
        const [x,z]=geo.xy(c);pts.push({x,z,y:field.sample(x,z),coord:c});
      }
      if(pts.length>1&&pts[0].x===pts.at(-1).x&&pts[0].z===pts.at(-1).z)pts.pop();
      return pts;
    });
    if(!rings[0]||rings[0].length<3)continue;
    const valid=rings.filter(r=>r.length>=3);
    const contour=valid.map(r=>r.map(p=>new T.Vector2(p.x,p.z))),pts=valid.flat();
    for(const tri of T.ShapeUtils.triangulateShape(contour[0],contour.slice(1)))for(const i of tri)add(pts[i],height,tones.roof);
    for(const ring of valid)for(let i=0;i<ring.length;i++){
      const a=ring[i],b=ring[(i+1)%ring.length];
      if(cutSide(a.coord,b.coord))continue;
      const dx=b.x-a.x,dz=b.z-a.z,tone=Math.abs(dx)>Math.abs(dz)?tones.light:tones.shade;
      add(a,bottom,tone);add(b,bottom,tone);add(b,height,tone);
      add(a,bottom,tone);add(b,height,tone);add(a,height,tone);
    }
  }
}

export async function buildCityTile({T,geo,ground,cut,tile,packet,signal}){
  const {bounds,z}=tile,[w,s,e,n]=bounds;
  const size=z===15?768:512,canvas=document.createElement('canvas');canvas.width=size;canvas.height=size;
  const ctx=canvas.getContext('2d'),px=([lon,lat])=>[(lon-w)*size/(e-w),(n-lat)*size/(n-s)];
  const meterScale=size/((e-w)*111320*Math.cos((n+s)*Math.PI/360));
  ctx.lineJoin='round';ctx.lineCap='round';
  // At street scale an unclassified square or courtyard still needs a ground
  // color. Otherwise the coarse regional road underneath becomes a wide band.
  if(z>=13){ctx.fillStyle='#e5e6d9';ctx.fillRect(0,0,size,size);}
  const groups={landcover:[],water:[],road:[],building:[]};
  for(const f of packet.features){
    const group=groups[f.properties?.layer];
    if(Array.isArray(group)&&f.geometry)group.push(f);
  }
  groups.road.sort((a,b)=>roadWidth(a)-roadWidth(b));
  let budgetStart=performance.now(),processed=0;
  async function breathe(){
    if(++processed%32||performance.now()-budgetStart<7)return;
    await pause();signal.throwIfAborted();budgetStart=performance.now();
  }
  function trace(g){
    ctx.beginPath();const closed=g.type.endsWith('Polygon');
    for(const coords of chains(g)){
      if(!coords.length)continue;
      ctx.moveTo(...px(coords[0]));for(let i=1;i<coords.length;i++)ctx.lineTo(...px(coords[i]));
      if(closed)ctx.closePath();
    }
  }
  for(const f of groups.landcover){
    trace(f.geometry);
    ctx.fillStyle=['forest','wood','tree'].includes(classes(f))?'#adc7ab':
      ['residential','commercial','industrial','retail'].includes(classes(f))?'#e4e4da':
      ['grass','park','meadow','garden','farmland','agriculture'].includes(classes(f))?'#c8d9b9':'#d7ddcd';
    ctx.fill('evenodd');await breathe();
  }
  for(const f of groups.water){
    trace(f.geometry);ctx.fillStyle='#9ec5ce';ctx.strokeStyle='#9ec5ce';
    if(f.geometry.type.endsWith('Polygon'))ctx.fill('evenodd');
    else {ctx.lineWidth=Math.max(1,(['river','canal'].includes(classes(f))?8:2)*meterScale);ctx.stroke()}
    await breathe();
  }
  for(const outline of [true,false])for(const f of groups.road){
    const c=classes(f),width=roadWidth(f);
    const rail=['rail','transit','tram'].includes(c);
    if(rail&&outline)continue;
    trace(f.geometry);
    ctx.strokeStyle=rail?'#a69f9a':outline?'#c3bfae':width>=10?'#f4ddb0':width>=4?'#fffcf1':'#f7f3e6';
    ctx.lineWidth=Math.max(outline?1.35:.72,(width+(outline?1.7:0))*meterScale);
    if(rail)ctx.setLineDash([3.3,2]);ctx.stroke();if(rail)ctx.setLineDash([]);
    await breathe();
  }
  const field=T?groundGrid(T,geo,bounds,ground,z):null;
  const pos=[],colors=[],tones=T?{roof:new T.Color('#e3ddce'),light:new T.Color('#c4bdab'),shade:new T.Color('#a9a898')}:null;
  for(const f of groups.building){
    trace(f.geometry);ctx.fillStyle='#d5cfbd';ctx.fill('evenodd');
    // A light plan outline in Canvas also keeps adjoining blocks recognizable.
    if(!T){ctx.strokeStyle='#b9b5a5';ctx.lineWidth=.65;ctx.stroke()}
    if(T&&z>=14)appendBuilding(T,f,geo,bounds,field,pos,colors,tones);
    await breathe();
  }
  signal.throwIfAborted();
  let terrain,solid,texture;
  if(T){
    texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=4;
    const material=clipToExistingCity(new T.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false,depthTest:false}),cut);
    terrain=new T.Mesh(field.geometry,material);terrain.renderOrder=50+z*.015;
    if(pos.length){
      const mesh=new T.BufferGeometry();mesh.setAttribute('position',new T.Float32BufferAttribute(pos,3));mesh.setAttribute('color',new T.Float32BufferAttribute(colors,3));
      solid=new T.Mesh(mesh,clipToExistingCity(new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,transparent:true,depthWrite:true}),cut));solid.renderOrder=52;
    }
  }
  return {canvas,terrain,solid,roads:groups.road.length,buildings:groups.building.length,
    bytes:size*size*4+(T?size*size*4:0)+pos.length*8,
    dispose(){
      for(const mesh of [terrain,solid])if(mesh){mesh.removeFromParent();mesh.geometry.dispose();mesh.material.dispose()}
      texture?.dispose();canvas.width=canvas.height=1;
    }
  };
}

// Every coordinate is shared between triangles, relief sides and state borders.
const decodedMeshes = new WeakMap();

function decode(encoded, Type) {
  if (!encoded) return new Type(0);
  const binary = atob(encoded), bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Type(bytes.buffer);
}
function unpack(mesh) {
  if (!decodedMeshes.has(mesh)) {
    const Index = mesh.i32 ? Uint32Array : Uint16Array;
    decodedMeshes.set(mesh, {
      xy: decode(mesh.xy, Int32Array),
      tri: decode(mesh.tri, Index),
      rim: decode(mesh.rim, Index),
      wall: decode(mesh.wall, Uint8Array),
      borders: decode(mesh.borders, Index)
    });
  }
  return decodedMeshes.get(mesh);
}
// The small comparison version can show a single state from the national mesh.
function sliceState(data, range) {
  const tri = data.tri.subarray(range[0], range[1]), edges = new Map();
  const count = data.xy.length / 2;
  for (let i = 0; i < tri.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const a = tri[i+k], b = tri[i+(k+1)%3], key = Math.min(a,b)*count+Math.max(a,b);
      if (!edges.delete(key)) edges.set(key,[a,b]);
    }
  }
  return {...data, tri, rim:new Uint32Array(Array.from(edges.values()).flat()), wall:null, borders:[]};
}
function landData(source, outline, nation) {
  const mesh=source.mesh, data=unpack(mesh);
  const range=!nation && mesh.stateRange?.[outline.properties.id];
  return range ? sliceState(data,range) : data;
}

// Sample the same planar triangle the GPU renders, including holes and islands.
function makeHeightSampler(positions, indices, geo) {
  const dims=48, bins=new Array(dims*dims);
  const bin=(v,span)=>Math.max(0, Math.min(dims-1, Math.floor((v/span+.5)*dims)));
  let ready=false;
  function prepare() {
    for (let i=0;i<indices.length;i+=3) {
      const a=indices[i]*3,b=indices[i+1]*3,c=indices[i+2]*3;
      const x0=bin(Math.min(positions[a],positions[b],positions[c]),geo.width);
      const x1=bin(Math.max(positions[a],positions[b],positions[c]),geo.width);
      const z0=bin(Math.min(positions[a+2],positions[b+2],positions[c+2]),geo.depth);
      const z1=bin(Math.max(positions[a+2],positions[b+2],positions[c+2]),geo.depth);
      for(let z=z0;z<=z1;z++) for(let x=x0;x<=x1;x++) {
        const key=z*dims+x;
        (bins[key]||(bins[key]=[])).push(i);
      }
    }
    ready=true;
  }
  return point=>{
    if(!ready) prepare();
    const [x,z]=geo.xy(point), bucket=bins[bin(z,geo.depth)*dims+bin(x,geo.width)]||[];
    for(const i of bucket) {
      const a=indices[i]*3,b=indices[i+1]*3,c=indices[i+2]*3;
      const ax=positions[a],az=positions[a+2],bx=positions[b]-ax,bz=positions[b+2]-az;
      const cx=positions[c]-ax,cz=positions[c+2]-az,denom=bx*cz-bz*cx;
      if(!denom)continue;
      const u=((x-ax)*cz-(z-az)*cx)/denom,v=(bx*(z-az)-bz*(x-ax))/denom;
      if(u>=-.000001&&v>=-.000001&&u+v<=1.000001) {
        return positions[a+1]*(1-u-v)+positions[b+1]*u+positions[c+1]*v;
      }
    }
    return null;
  };
}

function thicknessMaterial(T,options,scale) {
  const material=new T.MeshBasicMaterial(options);
  material.onBeforeCompile=shader=>{
    shader.uniforms.wallDepthScale=scale;
    shader.vertexShader='attribute float wallDepth;\nuniform float wallDepthScale;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\ntransformed.y += wallDepth * (1.0-wallDepthScale);');
  };
  material.customProgramCacheKey=()=> 'latitude-terrain-shell-v1';
  return material;
}
function buildShell(T,positions,top,data,nation,palette) {
  const count=positions.length/3,edges=data.rim.length/2,scale={value:1};
  const depth=nation?2.25:1.55;
  const vertexDepth=new Float32Array(count).fill(depth);
  const undersidePos=new Float32Array(positions);
  for(let edge=0;edge<edges;edge++) {
    const localDepth=depth*(data.wall?data.wall[edge]/255:1);
    vertexDepth[data.rim[edge*2]]=localDepth;
    vertexDepth[data.rim[edge*2+1]]=localDepth;
  }
  for(let i=0;i<count;i++)undersidePos[3*i+1]-=vertexDepth[i];
  const lower=new T.Color(nation?'#1f366a':palette==='blue'?'#61758d':'#a9b6a6');
  const lid=new T.BufferGeometry();
  lid.setAttribute('position',new T.BufferAttribute(undersidePos,3));
  lid.setAttribute('wallDepth',new T.BufferAttribute(vertexDepth,1));
  lid.setIndex(top.index);
  const underside=new T.Mesh(lid,thicknessMaterial(T,{color:lower,side:T.BackSide},scale));
  underside.name='Geschlossene Unterseite';
  const vertices=new Float32Array(edges*12),colors=new Float32Array(edges*12);
  const wallDepth=new Float32Array(edges*4), Index=edges*4>65535?Uint32Array:Uint16Array, indices=new Index(edges*6);
  const upper=new T.Color(nation?'#2d457b':palette==='blue'?'#74879d':'#bdc8b7');
  for(let edge=0;edge<edges;edge++) {
    const a=data.rim[2*edge],b=data.rim[2*edge+1],off=edge*12,i=edge*4;
    for(let slot=0;slot<4;slot++){
      const id=slot%2?b:a,src=slot<2?positions:undersidePos,at=off+slot*3;
      for(let k=0;k<3;k++)vertices[at+k]=src[3*id+k];
      wallDepth[i+slot]=slot<2?0:vertexDepth[id];
      (slot<2?upper:lower).toArray(colors,at);
    }
    indices.set([i,i+1,i+2,i+1,i+3,i+2],edge*6);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.BufferAttribute(vertices,3));
  geometry.setAttribute('color',new T.BufferAttribute(colors,3));
  geometry.setAttribute('wallDepth',new T.BufferAttribute(wallDepth,1));
  geometry.setIndex(new T.BufferAttribute(indices,1));
  const walls=new T.Mesh(geometry,thicknessMaterial(T,{vertexColors:true,side:T.DoubleSide},scale));
  walls.name='Geländerand';
  return {walls,underside,wallScale:scale};
}

function buildBorders(T, positions, pairs) {
  if(!pairs.length)return null;
  const count=pairs.length/2, starts=new Float32Array(count*3), ends=new Float32Array(count*3);
  for(let i=0;i<count;i++) {
    const a=pairs[i*2]*3,b=pairs[i*2+1]*3;
    for(let j=0;j<3;j++){starts[3*i+j]=positions[a+j];ends[3*i+j]=positions[b+j];}
  }
  const geometry=new T.InstancedBufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute([0,-1,0,1,-1,0,0,1,0,1,1,0],3));
  geometry.setIndex([0,1,2,2,1,3]);
  geometry.setAttribute('segmentStart',new T.InstancedBufferAttribute(starts,3));
  geometry.setAttribute('segmentEnd',new T.InstancedBufferAttribute(ends,3));
  geometry.instanceCount=count;
  const viewport={value:new T.Vector2(1,1)};
  const material=new T.ShaderMaterial({
    uniforms:{viewport,stroke:{value:new T.Color('#c2d3ed')},halo:{value:new T.Color('#f6f5e7')},
      topographic:{value:0},width:{value:1.10}},
    vertexShader:`
      attribute vec3 segmentStart;
      attribute vec3 segmentEnd;
      uniform vec2 viewport;
      uniform float width;
      varying float across;
      void main() {
        vec4 a=projectionMatrix*modelViewMatrix*vec4(segmentStart,1.);
        vec4 b=projectionMatrix*modelViewMatrix*vec4(segmentEnd,1.);
        vec2 edge=(b.xy/b.w-a.xy/a.w)*viewport;
        vec2 along=edge/max(length(edge),0.0001);
        vec2 normal=vec2(-along.y,along.x);
        vec4 p=mix(a,b,position.x);
        across=position.y;
        p.xy+=(normal*position.y*width+along*(position.x-.5)*.22)*p.w/viewport;
        gl_Position=p;
      }`,
    fragmentShader:`
      uniform vec3 stroke;
      uniform vec3 halo;
      uniform float topographic;
      varying float across;
      void main() {
        float rim=smoothstep(.40,.67,abs(across))*topographic;
        gl_FragColor=vec4(mix(stroke,halo,rim),mix(.74,.95,topographic));
        #include <colorspace_fragment>
      }`,
    side:T.DoubleSide,depthWrite:false,transparent:true
  });
  const lines=new T.Mesh(geometry,material);
  lines.name='Bundeslandgrenzen';lines.frustumCulled=false;lines.renderOrder=1;
  lines.onBeforeRender=renderer=>renderer.getSize(viewport.value);
  return lines;
}
export function buildLandGeometry(T,geo,source,outline,nation,palette,height) {
  const data=landData(source,outline,nation), count=data.xy.length/2;
  const positions=new Float32Array(count*3),uv=new Float32Array(count*2);
  for(let i=0;i<count;i++){
    const point=[data.xy[2*i]/1e6,data.xy[2*i+1]/1e6],[x,z]=geo.xy(point);
    positions.set([x,height(point),z],3*i);
    uv.set([.5+x/geo.width,.5-z/geo.depth],2*i);
  }
  const top=new T.BufferGeometry();
  top.setAttribute('position',new T.BufferAttribute(positions,3));
  top.setAttribute('uv',new T.BufferAttribute(uv,2));
  top.setIndex(new T.BufferAttribute(data.tri,1));
  top.computeVertexNormals();
  return {top,...buildShell(T,positions,top,data,nation,palette),borders:buildBorders(T,positions,data.borders),
    surfaceHeight:makeHeightSampler(positions,data.tri,geo)};
}
export function makeBoundaryPath(source,geo) {
  const data=unpack(source.mesh),path=new Path2D();
  for(let i=0;i<data.borders.length;i+=2){
    const a=2*data.borders[i],b=2*data.borders[i+1];
    path.moveTo(...geo.xy([data.xy[a]/1e6,data.xy[a+1]/1e6]));
    path.lineTo(...geo.xy([data.xy[b]/1e6,data.xy[b+1]/1e6]));
  }
  return path;
}

export function setNationalLandStyle(land,palette){
  const topo=palette==='topographic',uniforms=land.borders?.material.uniforms;
  if(uniforms){
    uniforms.topographic.value=topo?1:0;uniforms.width.value=topo?3.05:1.10;
    uniforms.stroke.value.set(topo?'#5a6a5b':'#c2d3ed');
  }
  const colors=land.walls.geometry.attributes.color;
  const lower=land.underside.material.color;
  lower.set(topo?'#899b87':'#1f366a');
  const upper=lower.clone().set(topo?'#b6c4a9':'#2d457b');
  for(let i=0;i<colors.count;i++){
    const c=(i%4)<2?upper:lower;colors.setXYZ(i,c.r,c.g,c.b);
  }
  colors.needsUpdate=true;
}

// Adjacency comes from shared vertices in the BKG mesh. This includes detached
// territory such as Bremerhaven and the land enclosed by a surrounding state.
const adjacentStates=new WeakMap();
export function neighboringStateIds(country,id){
  if(!country?.mesh?.stateRange)return [];
  if(!adjacentStates.has(country)){
    const {tri,xy}=unpack(country.mesh),owners=new Uint32Array(xy.length/2),neighbors={};
    for(const [code,[start,end]] of Object.entries(country.mesh.stateRange)){
      const bit=1<<(Number(code)-1);neighbors[code]=0;
      for(let i=start;i<end;i++)owners[tri[i]]|=bit;
    }
    for(const [code,[start,end]] of Object.entries(country.mesh.stateRange)){
      let mask=0;
      for(let i=start;i<end;i++)mask|=owners[tri[i]];
      neighbors[code]=Object.keys(neighbors).filter(other=>other!==code&&(mask&1<<(Number(other)-1)));
    }
    adjacentStates.set(country,{neighbors,owners});
  }
  return adjacentStates.get(country).neighbors[id]||[];
}

// Emit only shared boundaries between two shaded neighbors. The focused
// state's coast and outer boundary belong to its own detailed surface.
export function forNeighborBorders(country,id,visit){
  const neighbors=neighboringStateIds(country,id);
  if(neighbors.length<2)return;
  const mask=neighbors.reduce((bits,code)=>bits|(1<<(Number(code)-1)),0);
  const {owners}=adjacentStates.get(country),{borders,xy}=unpack(country.mesh);
  for(let i=0;i<borders.length;i+=2){
    const a=borders[i],b=borders[i+1],common=mask&owners[a]&owners[b];
    if(common&(common-1))visit([xy[2*a]/1e6,xy[2*a+1]/1e6],[xy[2*b]/1e6,xy[2*b+1]/1e6]);
  }
}
function contextFade(geo,x,z){
  const d=Math.max(0,Math.abs(x)-geo.width/2,Math.abs(z)-geo.depth/2);
  const t=Math.min(1,Math.max(0,(d-80)/860));
  return 1-t*t*(3-2*t);
}

const contextTones=['#d1d9d0','#dde0d5','#d5dccf','#d2dbd6'];
export function contextTone(id){return contextTones[Number(id)%contextTones.length];}
export function buildStateSurroundings(T,geo,country,id,elevation){
  const neighbors=neighboringStateIds(country,id);
  if(!neighbors.length)return null;
  const {xy,tri}=unpack(country.mesh);
  const pos=[],colors=[],indices=[];
  for(const code of neighbors){
    const [start,end]=country.mesh.stateRange[code],remap=new Map();
    const color=new T.Color(contextTone(code));
    function vertex(index){
      if(remap.has(index))return remap.get(index);
      const c=[xy[index*2]/1e6,xy[index*2+1]/1e6],[x,z]=geo.xy(c);
      const fade=contextFade(geo,x,z);
      const y=elevation(c);
      const shade=1-Math.min(.075,Math.max(0,y)*.0015);
      const mapped=pos.length/3;remap.set(index,mapped);
      pos.push(x,y-1.65,z);colors.push(color.r*shade,color.g*shade,color.b*shade,.79*fade);
      return mapped;
    }
    for(let i=start;i<end;i+=3){
      const a=vertex(tri[i]),b=vertex(tri[i+1]),c=vertex(tri[i+2]);
      if(colors[4*a+3]+colors[4*b+3]+colors[4*c+3]>.001)indices.push(a,b,c);
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,4));geometry.setIndex(indices);
  const layer=new T.Mesh(geometry,new T.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,side:T.FrontSide}));
  layer.name='Benachbarte Bundesländer';layer.renderOrder=-4;
  const edgePos=[],edgeColors=[],ink=new T.Color('#819587');
  forNeighborBorders(country,id,(a,b)=>{
    const [ax,az]=geo.xy(a),[bx,bz]=geo.xy(b);
    const aAlpha=contextFade(geo,ax,az),bAlpha=contextFade(geo,bx,bz);
    if(aAlpha+bAlpha<.01)return;
    edgePos.push(ax,elevation(a)-1.35,az,bx,elevation(b)-1.35,bz);
    edgeColors.push(ink.r,ink.g,ink.b,aAlpha*.83,ink.r,ink.g,ink.b,bAlpha*.83);
  });
  if(edgePos.length){
    const edges=new T.BufferGeometry();
    edges.setAttribute('position',new T.Float32BufferAttribute(edgePos,3));
    edges.setAttribute('color',new T.Float32BufferAttribute(edgeColors,4));
    const lines=new T.LineSegments(edges,new T.LineBasicMaterial({vertexColors:true,transparent:true,depthWrite:false}));
    lines.name='Grenzen der Nachbarländer';lines.renderOrder=-3;layer.add(lines);
  }
  return layer;
}

// The face shares the original index and position buffers. Its draw range is
// the selected state's triangles, so coastlines, islands and holes stay exact.
export function highlightNationalState(T,part,feature,source){
  const code=feature?.properties?.id,range=source.mesh.stateRange?.[code];
  const previous=part.stateHighlight;
  if(!range){
    if(previous){previous.face.visible=false;if(previous.activeEdge)previous.activeEdge.visible=false;}
    return;
  }
  const top=part.top.geometry;
  if(!previous){
    const g=new T.BufferGeometry();
    g.setAttribute('position',top.attributes.position);g.setIndex(top.index);
    const m=new T.MeshBasicMaterial({color:'#35735d',transparent:true,opacity:.61,depthWrite:false,
      polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2,side:T.FrontSide});
    const face=new T.Mesh(g,m);face.name='Aktives Bundesland';face.renderOrder=2;
    part.group.add(face);part.stateHighlight={face,edges:new Map(),activeEdge:null};
  }
  const selection=part.stateHighlight;
  if(selection.activeEdge)selection.activeEdge.visible=false;
  selection.face.geometry.setDrawRange(range[0],range[1]-range[0]);selection.face.visible=true;
  if(!selection.edges.has(code)){
    const rim=sliceState(unpack(source.mesh),range).rim;
    const edge=buildBorders(T,top.attributes.position.array,rim);
    const u=edge.material.uniforms;
    u.stroke.value.set('#193d35');u.halo.value.set('#fff8df');
    u.topographic.value=1;u.width.value=4.8;
    edge.name='Aktive Landesgrenze';edge.renderOrder=3;part.group.add(edge);selection.edges.set(code,edge);
  }
  selection.activeEdge=selection.edges.get(code);selection.activeEdge.visible=true;
}

// Project place names onto the screen separately from the tilted relief.
const font='500 12px KompassInter,Inter,Arial,sans-serif';
const classes={city:0,town:1,suburb:2,village:3,hamlet:4};
const normalized=name=>String(name||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const overlaps=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;

export function createRegionalNames(stage) {
  const layer=document.createElement('div');
  layer.className='regional-names';layer.setAttribute('aria-hidden','true');
  const markersLayer=stage.querySelector('#mapLabels');
  if(markersLayer)markersLayer.before(layer);else stage.append(layer);
  const measure=document.createElement('canvas').getContext('2d');
  measure.font=font;
  let previousSource,previousGeo,places=[];
  const nodes=new Map();

  function load(source,geo) {
    if(source===previousSource&&geo===previousGeo)return;
    previousSource=source;previousGeo=geo;places=[];
    const known=new Set();
    for(const feature of source?.towns?.features||[]) {
      const point=feature.geometry?.coordinates,props=feature.properties;
      if(feature.geometry?.type!=='Point'||!props?.name)continue;
      const key=normalized(props.name);
      if(!key||known.has(key))continue;
      known.add(key);
      const [x,z]=geo.xy(point);
      places.push({name:props.name,key,point,x,z,width:Math.ceil(measure.measureText(props.name).width),
        rank:props.rank??99,kind:classes[props.class]??5});
    }
    places.sort((a,b)=>a.rank-b.rank||a.kind-b.kind||a.name.localeCompare(b.name,'de'));
  }
  function hide(){
    if(!nodes.size)return;
    layer.replaceChildren();nodes.clear();
  }

  function update({source,geo,zoom,panX=0,panZ=0,width,height,projectLocal,markers=[],hidden=false}) {
    if(hidden||!geo||zoom<1.5||width<140||height<120||!source?.towns){hide();return;}
    load(source,geo);
    const rect=stage.getBoundingClientRect(),boxes=[],taken=new Set();
    for(const {obj,entry} of markers) {
      if(entry?.name)taken.add(normalized(entry.name));
      if(obj.hidden)continue;
      const box=obj.getBoundingClientRect();
      if(box.width&&box.height)boxes.push({left:box.left-rect.left-5,right:box.right-rect.left+5,
        top:box.top-rect.top-4,bottom:box.bottom-rect.top+4});
    }
    const radius=1550*Math.max(1,width/height)/zoom,candidates=[];
    for(const place of places) {
      if(taken.has(place.key)||Math.abs(place.x-panX)>radius||Math.abs(place.z-panZ)>radius)continue;
      const projected=projectLocal(place.point);
      if(!projected)continue;
      const [x,y]=projected;
      if(!Number.isFinite(x)||!Number.isFinite(y)||x<2||x>width-2||y<2||y>height-2)continue;
      candidates.push({place,x,y,cell:Math.floor(x/135)+','+Math.floor(y/83)});
    }
    const limit=Math.min(23,Math.max(6,Math.round(width*height/39000)));
    const shown=new Set(),occupiedCells=new Set();
    function placeLabels(spread) {
      for(const {place,x,y,cell} of candidates){
        if(shown.size>=limit)break;
        if(shown.has(place.key)||(spread&&occupiedCells.has(cell)))continue;
        const half=place.width/2,px=Math.max(half+6,Math.min(width-half-6,x));
        if(Math.abs(px-x)>20)continue;
        // Keep the word whole on coasts, at map edges and beside navigable cities.
        for(const shift of [0,-14,14]) {
          const py=y+shift,box={left:px-half-8,right:px+half+8,top:py-10,bottom:py+10};
          if(py<12||py>height-13||boxes.some(a=>overlaps(a,box)))continue;
          boxes.push(box);occupiedCells.add(cell);shown.add(place.key);
          let node=nodes.get(place.key);
          if(!node){
            node=document.createElement('span');node.textContent=place.name;
            layer.append(node);nodes.set(place.key,node);
          }
          node.style.left=px.toFixed(1)+'px';node.style.top=py.toFixed(1)+'px';
          break;
        }
      }
    }
    placeLabels(true);
    if(shown.size<limit)placeLabels(false);
    for(const [key,node] of nodes)if(!shown.has(key)){node.remove();nodes.delete(key);}
  }
  return {update};
}

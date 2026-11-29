import {readMapData} from './map-data.js';
import * as T from 'three';
import {createGeo,contains,boundsOf,rings,groundHeight,buildSurface,makeSurfaceTexture,prepareNationalTopography,isNationalTopographic,setNationalMapStyle,setHoveredState,setSurfaceView,drawSurfaceContext,drawSurfaceBase,releaseSurface} from './surface.js';
import {buildCityAsync,makeCityGroundCanvas,cityToRegionTransform,makeCityTerrainSampler,setCityBlend} from './city.js';
import {cityIndex,loadCity} from './city-data.js';
import {municipalityAt,municipalitiesForState,nearestMunicipality} from './municipalities.js';
import {createCityTiles} from './city-tiles.js';
import {positionLabels} from './label-layout.js';
import {gematikCenter,gematikMarker,gematikOpen,gematikAtBuildingScale,showGematik,closeGematik,drawGematik,isGematikPart} from './gematik-berlin.js';
import {createRegionalNames} from './regional-names.js';
import {neighboringStateIds} from './land-mesh.js';
import {stateContextLabels} from './state-context-labels.js';
const D=window.ATLAS_DATA, stage=document.getElementById('mapStage'),canvas=document.getElementById('mapCanvas'),labels=document.getElementById('mapLabels');
const STATES=D.country.states.features,names=STATES.map(f=>f.properties.name).sort((a,b)=>a.localeCompare(b,'de')),findState=name=>STATES.find(f=>f.properties.name===name);
const stateBounds=STATES.map(feature=>({feature,bounds:boundsOf(feature)}));
const work=window.workspaceLayer;
const regionalNames=createRegionalNames(stage);
const bb='Brandenburg', RAD=Math.PI/180;
const cityPlaces=[
 {id:'markt',name:'Alter Markt',sub:'Platz am Stadtschloss',coords:[13.06101,52.39562]},
 {id:'insel',name:'Freundschaftsinsel',sub:'Grünfläche an der Havel',coords:[13.06415,52.39464]},
 {id:'bahnhof',name:'Hauptbahnhof',sub:'Bahnhof südlich der Havel',coords:[13.06724,52.39179]},
 {id:'kirche',name:'St. Nikolaikirche',sub:'Kirche am Alten Markt',coords:[13.060945,52.396294]},
 {id:'barberini',name:'Museum Barberini',sub:'Museum am Alten Markt',coords:[13.06194,52.39526]}
];
let level='de',stateName=bb,cityName='',cityData=null,pitched=true,palette='land',poi=null,geo,source,outline,part,places=[],camera,renderer,scene,world,animation=0;
let zoom=1,targetZoom=1,panX=0,panZ=0,yaw=0,pitch=51,targetPitch=51,fit=1700,lookHeight=0,markerEls=[],software=null;
const countryMinZoom=.94;
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const hero=new Image(); hero.src=D.texture;
let transition=0,navSerial=0,pending=false;
const regionCache=new Map();
let base=null,overlay=null,loadingOverlay=null,citySerial=0,wheelAnchor=null,hoverCity=null;
let cityTiles=null;
const hostMap=()=>{
 if(!work||parent===window)return null;
 try{
   const url=new URL(parent.location.href);
   return url.origin===location.origin&&(/\/versorgung\/karte\/?$/.test(url.pathname)||/^#map(?:\?|$)/.test(url.hash))?url:null;
 }catch{return null}
};
const entryLocation=hostMap();

function getRegion(id){
 if(!regionCache.has(id)){
   const promise=readMapData('regions/'+id).catch(error=>{
     if(regionCache.get(id)===promise)regionCache.delete(id);
     throw error;
   });
   if(regionCache.size>=3)regionCache.delete(regionCache.keys().next().value);
   regionCache.set(id,promise);
 }
 return regionCache.get(id);
}
let ray=new T.Raycaster(), travel=null, activeState=null, hoverPointer=null;
function sync(){window.syncShell({level,stateName,cityName,cityId:level==='city'?overlay?.spec.cityKey:'',pitched,palette,statePalette,poi,states:names,places,
 municipalities:work&&level!=='de'?municipalitiesForState(stateName):undefined})}
function stateAt(coords){
 if(!coords)return null;
 const [x,y]=coords;
 return stateBounds.find(({feature,bounds:[w,s,e,n]})=>x>=w&&x<=e&&y>=s&&y<=n&&contains(feature,coords))?.feature||null;
}
function highlightState(feature){
 if(feature===activeState)return false;
 activeState=feature;
 const name=feature?.properties.name;
 if(name)stage.dataset.hoverState=name;else delete stage.dataset.hoverState;
 for(const {obj} of markerEls)if(obj.dataset.state)obj.classList.toggle('is-highlighted',obj.dataset.state===name);
 setHoveredState(part,feature);
 if(!travel?.moved)(software||canvas).style.cursor=feature?'pointer':'grab';
 return true;
}
function updateStateHover(target){
 if(!work||!part||level!=='de'||!geographic()||pending||travel?.moved)return highlightState(null);
 let label,feature;
 if(hoverPointer){
   target=target||document.elementFromPoint(hoverPointer.clientX,hoverPointer.clientY);
   label=target?.closest('.land-name[data-state]');
   if(!label&&target===(software||canvas))feature=stateAt(surfacePoint(hoverPointer));
 }else label=labels.querySelector('.land-name:focus-visible');
 return highlightState(label?findState(label.dataset.state):feature||null);
}
function ground(c){return part?.surfaceHeight?.(c)??groundHeight(source.dem,geo,c,base?.next==='de')}
function addLabel(entry,style,action,alt=0){
 const obj=document.createElement(action?'button':'span');obj.className='atlas-map-label '+style;
 if(action){obj.type='button';obj.addEventListener('click',ev=>{ev.stopPropagation();action()})}
 obj.textContent=entry.name;
 if(entry.sub)obj.title=entry.sub;
 if(action&&entry.nav)obj.setAttribute('aria-label',entry.name+' öffnen');
 labels.append(obj);const [x,z]=geo.xy(entry.coords);
 markerEls.push({obj,x,z,y:ground(entry.coords)+(entry.cityLabel?0:alt)*(level==='city'&&overlay?geo.unitsPerMeter/overlay.spec.geo.unitsPerMeter:1),entry});return obj;
}
function setupLabels(){
 labels.replaceChildren();markerEls=[];
 if(stateName==='Berlin'&&(level==='state'||cityName==='Berlin'))gematikMarker(addLabel,openGematikSite,level==='state');
 work.annotate({addLabel,stateLabels:D.stateLabels,places,go,focusPoi,neighbors:!!D.country.neighbors});
 if(level==='state'&&geographic())for(const entry of base.contextNames||[])addLabel({...entry,contextLabel:true},'neighboring-state',null);
 if(activeState)markerEls.find(({obj})=>obj.dataset.state===activeState.properties.name)?.obj.classList.add('is-highlighted');
}
const sourceTag=document.createElement('div');sourceTag.className='atlas-attribution';stage.append(sourceTag);
const orient=document.createElement('button');orient.type='button';orient.className='atlas-north';orient.title='Karte nach Norden ausrichten';orient.setAttribute('aria-label',orient.title);orient.innerHTML='<span>N</span><i></i>';stage.append(orient);orient.onclick=()=>{if(pending||transition)stopFlight();wheelAnchor=null;yaw=0;calculateFit();requestFrame()};
const scaleBar=document.createElement('div');scaleBar.className='atlas-scale';stage.append(scaleBar);
const loadNotice=document.createElement('div');loadNotice.className='atlas-load-notice';loadNotice.hidden=true;loadNotice.setAttribute('role','status');stage.append(loadNotice);
const tileNotice=document.createElement('div');tileNotice.className='atlas-load-notice atlas-tile-notice';tileNotice.hidden=true;tileNotice.setAttribute('role','status');stage.append(tileNotice);
const statePaletteKey='versorgungskompass.landeskarte.farbstil';
let statePalette='natural';
try{if(work&&localStorage.getItem(statePaletteKey)==='muted')statePalette='muted'}catch{}
function surfaceStyle(){
 if(base?.next!=='de')return palette;
 if(!work||window.contactUIState.mode!=='states')return 'blue';
 return statePalette==='muted'?'topographic-muted':'topographic';
}
function syncMapStyle(){
 const style=surfaceStyle();
 if(stage.dataset.surfaceStyle===style)return;
 if(base?.next==='de'&&part)setNationalMapStyle(part,style);
 stage.dataset.surfaceStyle=style;
 stage.dataset.mapStyle=isNationalTopographic(style)?'topographic':style;
 if(isNationalTopographic(style))stage.dataset.statePalette=statePalette;
 else delete stage.dataset.statePalette;
}
function changeStatePalette(value){
 if(!work||!['natural','muted'].includes(value)||statePalette===value)return;
 statePalette=value;
 try{localStorage.setItem(statePaletteKey,value)}catch{}
 syncMapStyle();sync();requestFrame();
}
function credits(){
 const osm='<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap-Mitwirkende</a>';
 const bkg='<a href="https://sg.geodatenzentrum.de/web_public/gdz/datenquellen/datenquellen_vg_nuts.pdf" target="_blank" rel="noreferrer">BKG</a>';
 const tiles='<a href="https://openfreemap.org/" target="_blank" rel="noreferrer">OpenFreeMap</a> / <a href="https://openmaptiles.org/" target="_blank" rel="noreferrer">© OpenMapTiles</a>';
 const natural='<a href="https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-admin-0-countries/" target="_blank" rel="noreferrer">Natural Earth</a>';
 if(level!=='de')sourceTag.innerHTML=bkg+' / '+osm+' / '+tiles+(stateName===bb?' / LfU BB':'');
 else if(isNationalTopographic(surfaceStyle())){
   sourceTag.innerHTML=bkg+' / '+osm+' / ';
   const info=document.createElement('button');info.type='button';info.textContent='Weitere Quellen';
   info.onclick=()=>document.getElementById('sourcesButton')?.click();sourceTag.append(info);
 }else sourceTag.innerHTML=bkg+' / EU-DEM / '+natural;

}
function ancillary(){
 const zoomOut=document.getElementById('zoomOut');
 if(zoomOut)zoomOut.disabled=base?.next==='de'&&targetZoom<=countryMinZoom+.0001;
 orient.lastElementChild.style.transform='rotate('+(Math.atan2(Math.sin(yaw*RAD),Math.sin(pitch*RAD)*Math.cos(yaw*RAD))/RAD)+'deg)';
 if(!geo||(!camera&&!software)){scaleBar.hidden=true;return}
 scaleBar.hidden=false;const r=stage.getBoundingClientRect(),y=r.top+r.height-64,x=r.left+45;
 const a=surfacePoint({clientX:x,clientY:y}),b=surfacePoint({clientX:x+80,clientY:y});if(!a||!b)return;
 const av=geo.xy(a),bv=geo.xy(b),meterPx=Math.hypot(av[0]-bv[0],av[1]-bv[1])/geo.unitsPerMeter/80;
 const choices=[10,20,50,100,200,500,1000,2000,5000,10000,20000,50000,100000,200000];
 const length=choices.filter(k=>k/meterPx<=95).pop()||10;scaleBar.style.width=(length/meterPx)+'px';scaleBar.textContent=length>=1000?(length/1000)+' km':length+' m';
}
function create(){
 try{
 renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:'default'});
 renderer.setPixelRatio(Math.min(devicePixelRatio,1.75)); renderer.setClearColor(0x000000,0);renderer.outputColorSpace=T.SRGBColorSpace;
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;
 // Sun and buildings stay still while the camera moves.
 renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=true;
 scene=new T.Scene();camera=new T.PerspectiveCamera(32,1,1,12500);
 scene.add(new T.HemisphereLight(0xf7f9ff,0xa2aaae,1.75));
 const sun=new T.DirectionalLight(0xfff4df,2.1);sun.position.set(-520,900,340);sun.castShadow=true;
 Object.assign(sun.shadow.camera,{left:-760,right:760,top:760,bottom:-760,near:5,far:2200});sun.shadow.mapSize.set(2048,2048);sun.shadow.bias=-.00025;sun.shadow.normalBias=.2;scene.add(sun);
 const fill=new T.DirectionalLight(0xd8edff,.38);fill.position.set(530,350,-600);scene.add(fill);
 }catch(e){canvas.style.display='none';const c=document.createElement('canvas');c.id='fallbackMapCanvas';canvas.after(c);software=c;renderer=null}
}
function releaseGroup(group){
 if(!group)return;
 if(renderer)renderer.shadowMap.needsUpdate=true;
 group.removeFromParent();const geometries=new Set(),materials=new Set(),textures=new Set();
 group.traverse(n=>{
   if(n.geometry)geometries.add(n.geometry);
   for(const m of (Array.isArray(n.material)?n.material:[n.material])){
     if(!m)continue;materials.add(m);
     for(const t of Object.values(m))if(t?.isTexture)textures.add(t);
   }
 });
 for(const t of textures)t.dispose();
 for(const m of materials)m.dispose();
 for(const g of geometries)g.dispose();
}
function discard(){
 highlightState(null);
 ++citySerial;loadingOverlay=null;hoverCity=null;wheelAnchor=null;
 cityTiles?.dispose();cityTiles=null;tileNotice.hidden=true;delete stage.dataset.tileStatus;
 releaseGroup(overlay?.group);overlay=null;
 releaseSurface(part);releaseGroup(world);world=null;part=null;
}
function regionStops(name,source){
 const stops=cityIndex.filter(c=>c.state===name).map(c=>({id:c.name,name:c.name,coords:c.center,nav:true}));
 // The menu lists every municipality. Only a few principal cities need
 // permanent buttons in the state overview.
 const major=(source.towns?.features||[]).filter(f=>f.properties.class==='city')
   .sort((a,b)=>a.properties.rank-b.properties.rank||a.properties.name.localeCompare(b.properties.name,'de'));
 let added=0;
 for(const town of major){
   const record=municipalityAt(name,town.properties.name);
   if(!record||stops.some(p=>p.name===record.name))continue;
   stops.push({id:record.key,name:record.name,coords:record.center,nav:true});
   if(++added===5)break;
 }
 return stops;
}
async function sceneSpec(next,name,city){
 const feature=findState(name);
 if(next==='de')return {next,name:'',city:'',source:D.country,outline:D.country.outline.features[0],geo:createGeo([5.59,47.12,15.32,55.22]),places:[]};
 if(!feature)return null;
 if(next==='state'){
   const source=await getRegion(feature.properties.id);
   const outline=source===D.country?feature:source.outline.features[0];
   const [w,s,e,n]=boundsOf(outline),dx=(e-w)*.04,dy=(n-s)*.04;
   const places=regionStops(name,source);
   const geo=createGeo([w-dx,s-dy,e+dx,n+dy]);
   const contextNames=work?stateContextLabels(geo,STATES,neighboringStateIds(D.country,feature.properties.id),D.stateLabels):[];
   return {next,name,city:'',source,outline,geo,places,contextNames};
 }
 if(next==='city'){
   const town=municipalityAt(name,city);
   const record=cityIndex.find(c=>c.state===name&&(c.name===city||c.name===town?.key));
   if(record){
     const loaded=await loadCity(record.name);
     const data=record.name==='Potsdam'?{...loaded,startZoom:loaded.startZoom*1.45}:loaded;
     return {next,name,city:record.name,cityKey:record.name,source:null,outline:null,geo:createGeo(data.bbox),cityData:data,places:record.name==='Potsdam'?cityPlaces:[]};
   }
   if(!work||!town)return null;
   return {next,name,city:town.name,cityKey:town.key,streamed:true,source:null,outline:null,geo:createGeo(town.bbox),
     cityData:{bbox:town.bbox,startCenter:town.center},places:[]};
 }
 return null;
}
function publishView(spec){
 if(spec.next!=='city'||spec.city!=='Berlin'){closeGematik();delete stage.dataset.gematikHighlight;}
 level=spec.next;stateName=spec.name;cityName=spec.city;cityData=spec.cityData;places=spec.places;
 work?.enter(level,stateName,cityName);
 stage.dataset.geoLevel=level;stage.dataset.geoPalette=palette;stage.dataset.city=cityName;syncMapStyle();
 credits();setupLabels();sync();
}
function applyScene(spec){
 discard();base=spec;geo=spec.geo;source=spec.source;outline=spec.outline;
 work?.enter(spec.next,spec.name,'');
 if(renderer){
   part=buildSurface(T,geo,source,outline,spec.next==='de',surfaceStyle(),hero,D.country);
   world=part.group;scene.add(world);
 }else{part={textureCanvas:makeSurfaceTexture(geo,source,outline,spec.next==='de',surfaceStyle(),hero)}}
 if(work&&spec.next==='state'){
   cityTiles=createCityTiles({T:renderer?T:null,geo,ground,requestFrame});
   if(cityTiles.group)scene.add(cityTiles.group);
 }
 publishView(spec);
}
function cityEntryZoom(spec){
 if(spec.streamed)return zoom*spanInMeters()/1800;
 return fit*spec.geo.unitsPerMeter*spec.cityData.startZoom/(viewFit(spec.geo,null)*geo.unitsPerMeter);
}
function showCityContactNames(){
 if(level!=='city'||!overlay)return false;
 const size=stage.clientWidth+'x'+stage.clientHeight+':'+pitched;
 if(overlay.captionViewport!==size){
   overlay.captionViewport=size;
   overlay.captionOverviewZoom=cityOpeningView(overlay.spec).zoom;
 }
 return zoom>=overlay.captionOverviewZoom*1.30;
}
function cityOpeningView(spec){
 const center=spec.cityData.startCenter,entryZoom=cityEntryZoom(spec);
 const bounds=spec.cityData.contextBounds||spec.geo.bounds;
 const points=(work?.cityLocations(spec.name,spec.city)||[]).filter(([x,y])=>
   x>=bounds[0]&&y>=bounds[1]&&x<=bounds[2]&&y<=bounds[3]);
 if(!points.length)return {center,zoom:entryZoom};
 // Frame the recorded locations and the old town together on explicit city
 // entry. Wheel gestures always retain their own geographic focus.
 points.push(center);
 const xs=points.map(c=>c[0]),ys=points.map(c=>c[1]);
 const middle=[(Math.min(...xs)+Math.max(...xs))/2,(Math.min(...ys)+Math.max(...ys))/2];
 const [cx,cz]=geo.xy(middle),cy=ground(middle),{right,up,dir}=axes();
 const w=stage.clientWidth,h=stage.clientHeight,tan=Math.tan(16*RAD);
 const sy=pitched?.81:1,scale=Math.min(w/(geo.width*1.12),h/(geo.depth*sy*1.14));
 // Keep the locations in view for the first zoom step that reveals the names.
 const nextStep=1.35;
 let fitted=entryZoom;
 for(const point of points){
   const [x,z]=geo.xy(point),vx=x-cx,vz=z-cz;
   if(software){
     fitted=Math.min(fitted,.41*w/(nextStep*Math.max(.001,Math.abs(vx)*scale)),.39*h/(nextStep*Math.max(.001,Math.abs(vz)*scale*sy)));
   }else{
     const v=new T.Vector3(vx,ground(point)-cy,vz),along=v.dot(dir);
     const distance=along+Math.max(Math.abs(v.dot(right))/(tan*(w/h)*.82),Math.abs(v.dot(up))/(tan*.78));
     if(distance>0)fitted=Math.min(fitted,fit/(nextStep*distance));
   }
 }
 return {center:middle,zoom:fitted};
}
function createCityOverlay(name){
 if(overlay?.spec.cityKey===name)return Promise.resolve(overlay);
 if(loadingOverlay?.name===name)return loadingOverlay.promise;
 const generation=++citySerial,region=base;
 const promise=(async()=>{
   const spec=await sceneSpec('city',region.name,name);
   if(!spec||generation!==citySerial||base!==region)return null;
   const ratio=spec.geo.unitsPerMeter/geo.unitsPerMeter;
   const regionGeo=geo,regional=part,dem=source.dem;
   const groundY=makeCityTerrainSampler(spec.geo,regionGeo,regional.top)||
     (c=>(regional.surfaceHeight?.(c)??groundHeight(dem,regionGeo,c,false))*ratio);
   let group=null,texture=null;
   if(!spec.streamed&&renderer){
     group=await buildCityAsync(T,spec.cityData,spec.geo,{groundY,initialBlend:0,softEdge:true});
     if(generation!==citySerial||base!==region){releaseGroup(group);return null}
     group.applyMatrix4(cityToRegionTransform(T,spec.geo,regionGeo));scene.add(group);
   }else if(!spec.streamed)texture=makeCityGroundCanvas(spec.cityData,spec.geo,undefined,{softEdge:true});
   if(level==='city'&&overlay?.spec.cityKey!==spec.cityKey)publishView(region);
   releaseGroup(overlay?.group);
   const box=spec.cityData.contextBounds||spec.geo.bounds;
   const extentMeters=spec.streamed?Math.max(4500,Math.min(16000,(box[3]-box[1])*111320)):(box[3]-box[1])*111320;
   overlay={spec,group,texture,extentMeters,opacity:0,created:performance.now()};requestFrame();
   return overlay;
 })().finally(()=>{if(generation===citySerial)loadingOverlay=null});
 loadingOverlay={name,promise};return promise;
}
function spanInMeters(){
 if(software)return stage.clientHeight/(Math.min(stage.clientWidth/(geo.width*1.12),stage.clientHeight/(geo.depth*(pitched?.81:1)*1.14))*geo.unitsPerMeter*zoom);
 return 2*fit*Math.tan(16*RAD)/(zoom*geo.unitsPerMeter);
}
function inBox(point,box){
 return !!box&&point[0]>=box[0]&&point[0]<=box[2]&&point[1]>=box[1]&&point[1]<=box[3];
}
function updateOverlay(){
 if(!overlay)return;
 const {spec,extentMeters,created}=overlay;
 const spanMeters=spanInMeters(),ratio=spanMeters/extentMeters;
 // In city-states the regional extent can already be smaller than the city
 // surroundings. Zooming back to the regional overview must still reveal it.
 const blend=Math.min(clamp((1.35-ratio)/.95,0,1),clamp((zoom-1.06)/.94,0,1));
 const opacity=blend*blend*(3-2*blend)*clamp((performance.now()-created)/180,0,1);
 if(overlay.group&&setCityBlend(overlay.group,opacity))renderer.shadowMap.needsUpdate=true;
 overlay.opacity=opacity;
 if(spec.city==='Berlin'){
   const mark=opacity>.54&&gematikAtBuildingScale(spanMeters);
   if(overlay.gematikMarked!==mark){
     overlay.gematikMarked=mark;
     overlay.group?.userData.gematik?.mark(mark);
     if(mark)stage.dataset.gematikHighlight='true';else delete stage.dataset.gematikHighlight;
   }
 }
 if(blend>0&&performance.now()-created<190)requestFrame();
 const focus=wheelAnchor?.coords||geo.ll([panX,panZ]);
 const box=spec.cityData.contextBounds||spec.geo.bounds;
 const inside=inBox(focus,box);
 if(pending)return;
 if(level==='state'&&inside&&opacity>.54){poi=null;publishView(spec);remember(true)}
 else if(level==='city'&&(!inside||opacity<.2)){poi=null;publishView(base);remember(true)}
}
function updateCityTiles(){
 if(!cityTiles||pending)return;
 const span=spanInMeters(),r=stage.getBoundingClientRect();
 let bounds=null;
 if(span<27000&&geographic()){
   // The pitched viewport covers a trapezoid. Project its corners and edge
   // midpoints onto the relief instead of guessing a box around the city.
   const samples=[];
   for(const u of [0,.5,1])for(const v of [0,.5,1]){
     const point=surfacePoint({clientX:r.left+r.width*u,clientY:r.top+r.height*v});
     if(point?.every(Number.isFinite))samples.push(point);
   }
   if(samples.length){
     const xs=samples.map(p=>p[0]),ys=samples.map(p=>p[1]);
     bounds=[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
   }
 }
 const excludeBounds=overlay&&!overlay.spec.streamed&&overlay.opacity>.01?overlay.spec.geo.bounds:null;
 cityTiles.update({bounds,width:r.width,height:r.height,opacity:clamp((27000-span)/6500,0,1),excludeBounds});
 const s=cityTiles.status();
 const absent=s.wanted>0&&s.unavailable===s.wanted;
 const status=absent?'not-packaged':s.failed?'unavailable':s.pending&&s.wanted?'loading':s.ready?'ready':'idle';
 stage.dataset.tileStatus=status;stage.dataset.tileZoom=String(s.zoom??'');
 stage.dataset.tileCounts=[s.wanted,s.ready,s.buildings,s.roads].join(',');
 const message=status==='not-packaged'?'Für diesen Ausschnitt enthält die Demo keine zusätzlichen Kartendetails.':status==='unavailable'?'Ein Teil der Kartendetails ist gerade nicht verfügbar.':status==='loading'&&!s.ready?'Straßen und Gebäude werden geladen …':'';
 if(tileNotice.textContent!==message)tileNotice.textContent=message;
 tileNotice.hidden=!message;
}
function remember(replace=false){
 const params=new URLSearchParams();
 if(work)params.set('ansicht',window.contactUIState.mode==='states'?'bundeslaender':'sektoren');
 if(level!=='de')params.set('land',stateName);
 if(level==='city')params.set('stadt',overlay?.spec.cityKey||cityName);
 const value=params.toString()||'deutschland';
 if(location.hash.slice(1)!==value)history[replace?'replaceState':'pushState']({},'','#'+value);
 reflectHostLocation();
}
function reflectHostLocation(){
 const url=hostMap();
 if(!url)return;
 const prior=url.href,hashMap=/^#map(?:\?|$)/.test(url.hash);
 const selection=hashMap?new URLSearchParams(url.hash.split('?')[1]):url.searchParams;
 if(level==='de')selection.delete('land');else selection.set('land',stateName);
 if(level==='city'){
   const key=municipalityAt(stateName,cityName)?.key===overlay?.spec.cityKey?cityName:overlay?.spec.cityKey||cityName;
   selection.set('stadt',key);
 }else selection.delete('stadt');
 if(hashMap)url.hash=selection.size?'map?'+selection.toString():'map';
 if(url.href!==prior)parent.history.replaceState(parent.history.state,'',url);
}
function viewFit(g,shape){
 if(!camera)return 1700;
 const {right,up,dir}=axes(),aspect=stage.clientWidth/Math.max(1,stage.clientHeight),tan=Math.tan(camera.fov*RAD/2);
 const ring=shape?rings(shape.geometry).flatMap(r=>r.filter((v,i)=>!(i%Math.max(1,Math.floor(r.length/110))))):[[g.bounds[0],g.bounds[1]],[g.bounds[0],g.bounds[3]],[g.bounds[2],g.bounds[1]],[g.bounds[2],g.bounds[3]]];
 let distance=100;
 for(const pt of ring){const [x,z]=g.xy(pt),v=new T.Vector3(x,0,z),along=v.dot(dir);distance=Math.max(distance,along+Math.abs(v.dot(right))/(tan*aspect),along+Math.abs(v.dot(up))/tan)}
 return distance*1.075;
}
function stopFlight(){
 ++navSerial;cancelAnimationFrame(transition);transition=0;pending=false;stage.dataset.transition='false';
 stage.removeAttribute('aria-busy');
}
function flyWithin(center,endZoom,serial,animate,finish){
 const [ex,ez]=geo.xy(center),sx=panX,sz=panZ,begin=zoom;
 const start=performance.now(),duration=animate?460:0;
 function move(now){
   if(serial!==navSerial)return;
   const t=duration?clamp((now-start)/duration,0,1):1,k=t*t*(3-2*t);
   panX=sx+(ex-sx)*k;panZ=sz+(ez-sz)*k;zoom=targetZoom=begin*Math.pow(endZoom/begin,k);
   requestFrame();
   if(t<1)transition=requestAnimationFrame(move);else finish();
 }
 move(start);
}
function reportLoadError(name,err){
 stage.dataset.loadError=String(err);loadNotice.textContent='Die lokale Kartendatei für '+name+' konnte nicht geöffnet werden.';loadNotice.hidden=false;
}
async function go(next,name=stateName||bb,city,save=true,focus=''){
 if(typeof city==='boolean'){save=city;city=undefined}
 if(next==='city'&&!city&&name===bb)city='Potsdam';
 if(next==='city'){
   const town=municipalityAt(name,city);
   if(town)city=town.key;
 }
 if(!['de','state','city'].includes(next)||(!geographic()&&next!=='de'))return;
 stopFlight();wheelAnchor=null;hoverCity=null;highlightState(null);hoverPointer=null;
 if(loadingOverlay&&(next!=='city'||loadingOverlay.name!==city)){++citySerial;loadingOverlay=null}
 const serial=navSerial,animate=save&&!!geo&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
 pending=true;loadNotice.hidden=true;delete stage.dataset.loadError;stage.dataset.transition='true';stage.setAttribute('aria-busy','true');
 function finish(){if(save)remember();stopFlight();requestFrame()}
 try{
   if(next==='city'){
     if(base?.next!=='state'||base.name!==name){
       const state=await sceneSpec('state',name);
       if(serial!==navSerial)return;if(!state){stopFlight();return}
       poi=null;palette='land';applyScene(state);panX=panZ=0;zoom=targetZoom=1;calculateFit();
     }
     const target=await createCityOverlay(city);
     if(serial!==navSerial)return;if(!target){stopFlight();return}
     poi=null;hoverCity=city;
     const building=city==='Berlin'&&focus==='gematik';
     if(building)tilt(true);
     const view=building?{center:gematikCenter,zoom:zoom*spanInMeters()/265}:cityOpeningView(target.spec);
     flyWithin(view.center,view.zoom,serial,animate,()=>{
       publishView(target.spec);finish();
       if(building)showGematik(stage,closeGematikSite);
     });
     return;
   }
   if(base&&next===base.next&&(next==='de'||base.name===name)){
     poi=null;
     if(next==='state'&&level==='city'){
       flyWithin(geo.ll([0,0]),1,serial,animate,()=>{publishView(base);finish()});
     }else{publishView(base);finish()}
     return;
   }
   const spec=await sceneSpec(next,name);
   if(serial!==navSerial)return;if(!spec){stopFlight();return}
   const center=spec.geo.ll([0,0]),newFit=viewFit(spec.geo,spec.outline),old=base;
   const switchBase=()=>{poi=null;palette='land';applyScene(spec);fit=newFit};
   if(!animate||!old||(old.next===next&&old.name!==spec.name)){
     switchBase();panX=panZ=0;zoom=targetZoom=1;finish();return;
   }
   if(next==='de'){
     const priorCenter=geo.ll([panX,panZ]),priorZoom=zoom*geo.unitsPerMeter/fit;
     switchBase();[panX,panZ]=geo.xy(priorCenter);zoom=targetZoom=newFit*priorZoom/geo.unitsPerMeter;
     flyWithin(center,1,serial,true,finish);
   }else{
     const matching=fit*spec.geo.unitsPerMeter/(newFit*geo.unitsPerMeter);
     flyWithin(center,matching,serial,true,()=>{switchBase();panX=panZ=0;zoom=targetZoom=1;finish()});
   }
 }catch(err){if(serial===navSerial){stopFlight();reportLoadError(city||name,err)}}
}
async function overview(){
 if(!base)return;
 wheelAnchor=null;poi=null;yaw=0;pitched=true;pitch=targetPitch=51;
 await go('de','',undefined,false);
 if(pending||base.next!=='de')return;
 panX=panZ=0;zoom=targetZoom=1;calculateFit();sync();remember(true);requestFrame();
}
function parseRoute(){
 const params=new URLSearchParams(location.hash.slice(1)),legacy=location.hash==='#potsdam';
 if(!location.hash&&entryLocation){
   const hostSelection=entryLocation.hash.startsWith('#map')?new URLSearchParams(entryLocation.hash.split('?')[1]):entryLocation.searchParams;
   if(findState(hostSelection.get('land'))){
     params.set('land',hostSelection.get('land'));
     if(hostSelection.has('stadt'))params.set('stadt',hostSelection.get('stadt'));
   }
 }
 const name=legacy?bb:params.get('land'),requestedCity=legacy?'Potsdam':params.get('stadt');
 const city=requestedCity&&(municipalityAt(name,requestedCity)?.key||cityIndex.find(c=>c.state===name&&c.name===requestedCity)?.name);
 if(work)window.contactUIState.mode=params.get('ansicht')==='bundeslaender'||name?'states':'sectors';
 return go(city?'city':name&&findState(name)?'state':'de',name||bb,city,false).then(reflectHostLocation);
}
function focusPoi(id){
 const p=places.find(x=>x.id===id);if(!p)return;
 if(level==='state'&&p.nav){go('city',stateName,p.name);return}
 poi=p;const [x,z]=geo.xy(p.coords);panX=level==='city'?x:x*.65;panZ=level==='city'?z:z*.65;wheelAnchor=null;targetZoom=level==='city'?Math.max(zoom,cityEntryZoom(overlay.spec)*1.25):1.4;setupLabels();sync();requestFrame();
}
function closeGematikSite(){closeGematik(true);requestFrame()}
function openGematikSite(){
 if(!pending&&stateName==='Berlin'&&level!=='de')go('city','Berlin','Berlin',true,'gematik');
}
document.addEventListener('keydown',ev=>{if(ev.key==='Escape'&&gematikOpen()){ev.preventDefault();closeGematikSite()}});
function geographic(){return !work||window.contactUIState.mode==='states'}
function cityUnder(c,hint){
 if(!c||base?.next!=='state')return null;
 const records=cityIndex.filter(row=>row.state===base.name);
 const chosen=hint&&municipalityAt(base.name,hint);
 if(chosen)return chosen;
 const near=work&&nearestMunicipality(base.name,c,2);
 if(near&&inBox(c,near.bbox))return near;
 let best=null,distance=Infinity;
 for(const row of records){
   const [w,s,e,n]=row.contextBounds;
   const dx=(c[0]-row.center[0])/(e-w),dy=(c[1]-row.center[1])/(n-s);
   const d=Math.hypot(dx,dy);if(d<.42&&d<distance){distance=d;best=row}
 }
 return best&&(municipalityAt(base.name,best.name)||{...best,key:best.name});
}
function zoomBy(factor,coords,hint){
 if(base.next==='state'&&factor>1){
   const record=cityUnder(coords,hint);
   if(record){
     hoverCity=record.key;
     if(loadingOverlay&&loadingOverlay.name!==hoverCity){++citySerial;loadingOverlay=null}
     if(overlay?.spec.cityKey!==record.key&&targetZoom*factor>1.15){
       createCityOverlay(record.key).catch(err=>{if(base?.name===record.state&&hoverCity===record.key)reportLoadError(record.name,err)});
     }
   }else hoverCity=null;
 }
 const max=base.next==='de'?8:Math.max(zoom,targetZoom,work||hoverCity||level==='city'?spanInMeters()*zoom/180:32);
 targetZoom=clamp(targetZoom*factor,base.next==='de'?countryMinZoom:.64,max);
 if(base.next==='state'&&factor<1&&targetZoom<.74&&geographic()){go('de');return}
 requestFrame();
}
function setZoom(sign){
 if(pending)return;wheelAnchor=null;zoomBy(Math.pow(1.35,sign),geo.ll([panX,panZ]));
}
function tilt(v){wheelAnchor=null;pitched=!!v;targetPitch=pitched?51:89.95;sync();requestFrame()}
function changePalette(v){
 if(level!=='state'||!['land','blue'].includes(v)||v===palette)return;
 palette=v;applyScene(base);requestFrame();
}
function reset(){
 closeGematik();
 stopFlight();wheelAnchor=null;hoverCity=null;poi=null;yaw=0;
 pitched=true;targetPitch=51;
 const spec=level==='city'?overlay?.spec:null;
 const view=spec?cityOpeningView(spec):{center:geo.ll([0,0]),zoom:1};
 flyWithin(view.center,view.zoom,navSerial,!matchMedia('(prefers-reduced-motion: reduce)').matches,()=>{setupLabels();sync();requestFrame()});
}
function axes(){
 const sy=Math.sin(yaw*RAD),cy=Math.cos(yaw*RAD),sp=Math.sin(pitch*RAD),cp=Math.cos(pitch*RAD);
 return {dir:new T.Vector3(sy*cp,sp,cy*cp),right:new T.Vector3(cy,0,-sy),up:new T.Vector3(-sy*sp,cp,-cy*sp)}
}
function calculateFit(){if(geo)fit=viewFit(geo,outline)}
function resize(){if(!geo)return;wheelAnchor=null;if(renderer){const w=stage.clientWidth,h=stage.clientHeight;renderer.setSize(w,h,false);camera.aspect=w/Math.max(h,1);camera.updateProjectionMatrix()}calculateFit();requestFrame()}
function surfacePoint(ev){
 if(!camera&&software&&geo){
  const r=stage.getBoundingClientRect(),sy=pitched?.81:1,s=Math.min(r.width/(geo.width*1.12),r.height/(geo.depth*sy*1.14))*zoom;
  return geo.ll([(ev.clientX-r.left-r.width/2)/s+panX,(ev.clientY-r.top-r.height/2)/(s*sy)+panZ]);
 }
 if(!camera)return null;
 const rect=stage.getBoundingClientRect();
 ray.setFromCamera(new T.Vector2(2*(ev.clientX-rect.left)/rect.width-1,1-2*(ev.clientY-rect.top)/rect.height),camera);
 const {origin,direction}=ray.ray;
 if(direction.y>=0)return null;
 const at=t=>geo.ll([origin.x+direction.x*t,origin.z+direction.z*t]);
 let t=Math.max(0,(lookHeight-origin.y)/direction.y);
 // Start near the focus plane. A sea-level starting point can be kilometres
 // behind the city when looking closely at the foothills south of Munich.
 for(let i=0;i<4;i++){
   const point=at(t),next=(ground(point)-origin.y)/direction.y;
   if(Math.abs(next-t)<.003)return point;
   if(next<0)break;
   t=next;
 }
 let lo=0,hi=Math.max(0,-origin.y/direction.y);
 if(hi<=0||origin.y<=ground(at(0)))return at(t);
 for(let i=0;i<18;i++){
   const mid=(lo+hi)/2,above=origin.y+direction.y*mid-ground(at(mid));
   if(above>0)lo=mid;else hi=mid;
 }
 return at((lo+hi)/2);
}
const projectedPoint=new T.Vector3();
function localPoint(coords,w,h){
 const [x,z]=geo.xy(coords);
 if(camera){
   const p=projectedPoint.set(x,ground(coords),z).project(camera);
   if(p.z<-1||p.z>1)return null;
   return [(p.x+1)*w/2,(1-p.y)*h/2];
 }
 const sy=pitched?.81:1,s=Math.min(w/(geo.width*1.12),h/(geo.depth*sy*1.14))*zoom;
 return [w/2+(x-panX)*s,h/2+(z-panZ)*s*sy];
}
function wheel(ev){
 ev.preventDefault();if(!Number.isFinite(ev.deltaY)||ev.deltaY===0)return;
 if(pending||transition)stopFlight();
 const label=ev.target.closest?.('.geo-city')?.dataset.city;
 if(!wheelAnchor||Math.hypot(ev.clientX-wheelAnchor.mouseX,ev.clientY-wheelAnchor.mouseY)>1){
   const town=label&&ev.deltaY<0?municipalityAt(base.name,label):null;
   const overGematik=ev.deltaY<0&&ev.target.closest?.('[data-gematik-standort]');
   const stop=town&&base.places.find(p=>p.id===town.key||p.name===town.name);
   const coords=overGematik?gematikCenter:stop?.coords||town?.center||surfacePoint(ev);
   if(!coords)return;
   const [x,z]=geo.xy(coords);
   wheelAnchor={coords,x,z,y:ground(coords),mouseX:ev.clientX,mouseY:ev.clientY,hint:town?.key,
     fromX:panX,fromY:lookHeight,fromZ:panZ,fromZoom:zoom};
 }
 const unit=ev.deltaMode===1?18:ev.deltaMode===2?stage.clientHeight:1;
 const delta=clamp(ev.deltaY*unit,-240,240);
 zoomBy(Math.exp(-delta*.00215),wheelAnchor.coords,wheelAnchor.hint);
}
function nearbyCity(ev,tolerance){
 let pick=null,best=tolerance;
 for(const {obj} of markerEls){if(!obj.dataset.city||obj.hidden)continue;const r=obj.getBoundingClientRect();const distance=Math.hypot(r.left+r.width/2-ev.clientX,r.top+r.height/2-ev.clientY);if(distance<best){best=distance;pick=obj.dataset.city}}
 return pick;
}
function mapActions(ev){
 if(!geographic()||pending||travel?.moved)return;
 if(level==='de'){const hit=stateAt(surfacePoint(ev));if(hit)go('state',hit.properties.name)}
 else if(level==='state'){const name=nearbyCity(ev,18);if(name)go('city',stateName,name)}
 else if(cityName==='Berlin'){
   const groundPoint=surfacePoint(ev);
   const hit=renderer?overlay?.group?.userData.gematik?.hit(ray):groundPoint&&cityData.features.some(f=>isGematikPart(f)&&contains(f,groundPoint));
   if(hit)openGematikSite();
 }
}
function renderFallback(){
 const w=stage.clientWidth,h=stage.clientHeight,c=software;c.width=w;c.height=h;const ctx=c.getContext('2d'),s=Math.min(w/(geo.width*1.12),h/(geo.depth*(pitched?.81:1)*1.14))*zoom,sy=pitched?.81:1;
 const ox=w/2-panX*s,oy=h/2-panZ*s*sy;
 ctx.setTransform(s,0,0,s*sy,ox,oy);
 if(base.next==='de')drawSurfaceContext(ctx,part,geo,source);
 drawSurfaceBase(ctx,part,geo,source,outline,D.country);
 if(overlay?.texture&&overlay.opacity>.001){
   ctx.globalAlpha=overlay.opacity;
   const image=overlay.texture,box=image.geoBounds||overlay.spec.geo.bounds;
   const draw=(img,box)=>{const a=geo.xy([box[0],box[3]]),b=geo.xy([box[2],box[1]]);ctx.drawImage(img,a[0],a[1],b[0]-a[0],b[1]-a[1])};
   draw(image,box);for(const layer of image.geoLayers||[])draw(layer.image,layer.bounds);
   ctx.globalAlpha=1;
 }
 if(overlay?.gematikMarked)drawGematik(ctx,geo,s,overlay.spec.cityData);
 cityTiles?.draw2D(ctx);
 positionLabels(markerEls,m=>[ox+m.x*s,oy+m.z*s*sy],w,h,zoom,showCityContactNames());
}
function positionCamera(){
 if(!camera)return;
 const {dir}=axes(),target=new T.Vector3(panX,lookHeight,panZ),distance=fit/zoom;
 camera.near=Math.max(.002,Math.min(1,distance/200));camera.far=distance+2400;
 camera.position.copy(target).addScaledVector(dir,distance);camera.lookAt(target);
 camera.updateProjectionMatrix();camera.updateMatrixWorld();
}
let lastPaint=0;
function paint(now){
 animation=0;if(!geo||!stage.clientWidth||!stage.clientHeight)return;
 const dt=lastPaint?clamp(now-lastPaint,8,50):16;lastPaint=now;
 const k=matchMedia('(prefers-reduced-motion: reduce)').matches?1:1-Math.exp(-dt/55);
 const tilting=Math.abs(targetPitch-pitch)>.025;
 zoom+= (targetZoom-zoom)*k;pitch+=(targetPitch-pitch)*k;
 if(Math.abs(zoom-targetZoom)<zoom*.00012)zoom=targetZoom;
 if(tilting)calculateFit();
 if(wheelAnchor){
   // Scale the camera and its focus about one fixed geographic point. Reversing
   // the same wheel input gives back the original centre even on steep terrain.
   const a=wheelAnchor,k=a.fromZoom/zoom;
   panX=a.x+(a.fromX-a.x)*k;panZ=a.z+(a.fromZ-a.z)*k;lookHeight=a.y+(a.fromY-a.y)*k;
 }else lookHeight=ground(geo.ll([panX,panZ]));
 positionCamera();
 updateOverlay();
 updateCityTiles();
 if(activeState||hoverPointer)updateStateHover();
 if(!pending)setSurfaceView(part,geo,source,outline,base.next==='de',surfaceStyle(),{zoom,panX,panZ,aspect:stage.clientWidth/stage.clientHeight});
 if(renderer){
   renderer.render(scene,camera);
   const w=stage.clientWidth,h=stage.clientHeight,vector=new T.Vector3();
   positionLabels(markerEls,m=>{const v=vector.set(m.x,m.y,m.z).project(camera);if(v.z<-1||v.z>1)return [-10000,-10000];return [(v.x+1)*w/2,(1-v.y)*h/2]},w,h,zoom,showCityContactNames());
 }else renderFallback();
 const width=stage.clientWidth,height=stage.clientHeight;
 regionalNames.update({source,geo,zoom,panX,panZ,width,height,projectLocal:c=>localPoint(c,width,height),
   markers:markerEls,hidden:level!=='state'||(overlay?.opacity||0)>.25});
 ancillary();
 if(zoom!==targetZoom||tilting)requestFrame();
}
function requestFrame(){if(!animation)animation=requestAnimationFrame(paint)}
function input(){
 const el=software||canvas;
 stage.addEventListener('pointermove',ev=>{
   if(!work||ev.pointerType==='touch'||level!=='de'||!geographic())return;
   hoverPointer={clientX:ev.clientX,clientY:ev.clientY};
   if(!travel&&updateStateHover(ev.target))requestFrame();
 });
 stage.addEventListener('pointerleave',()=>{hoverPointer=null;if(updateStateHover())requestFrame()});
 labels.addEventListener('focusin',ev=>{
   if(ev.target.matches('.land-name:focus-visible')){hoverPointer=null;if(updateStateHover())requestFrame()}
 });
 labels.addEventListener('focusout',()=>{if(activeState)queueMicrotask(()=>{if(updateStateHover())requestFrame()})});
 stage.addEventListener('wheel',e=>{if(e.target===el||e.target.closest('.atlas-map-label'))wheel(e)},{passive:false});
 el.addEventListener('pointerdown',ev=>{if(ev.button!==0)return;wheelAnchor=null;if(pending||transition)stopFlight();travel={x:ev.clientX,y:ev.clientY,px:panX,pz:panZ,yaw,moved:false,rotate:ev.shiftKey};el.setPointerCapture(ev.pointerId)});
 el.addEventListener('pointermove',ev=>{if(!travel){if(!work&&level==='de')el.style.cursor=stateAt(surfacePoint(ev))?'pointer':'grab';return}
  const dx=ev.clientX-travel.x,dy=ev.clientY-travel.y;if(Math.abs(dx)+Math.abs(dy)>4)travel.moved=true;if(!travel.moved)return;
  if(travel.rotate&&pitched)yaw=travel.yaw+dx*.26;else{const scale=2*Math.tan(16*RAD)*fit/(stage.clientHeight*zoom),sy=Math.sin(pitch*RAD),sn=Math.sin(yaw*RAD),cs=Math.cos(yaw*RAD);
  panX=clamp(travel.px-(cs*dx+sn*dy/sy)*scale,-850,850);panZ=clamp(travel.pz-(-sn*dx+cs*dy/sy)*scale,-850,850)}
  el.style.cursor='grabbing';requestFrame();
 });
 el.addEventListener('pointerup',ev=>{
   if(travel&&!travel.moved)mapActions(ev);
   else if(travel?.moved&&!travel.rotate&&work&&base.next==='state'&&spanInMeters()<4500){
     const center=geo.ll([panX,panZ]),current=overlay?.spec;
     // A nearby town hall may be closer than the current city's centre
     // even while the viewport still covers that city's neighbourhoods.
     if(level!=='city'||!inBox(center,current?.cityData.contextBounds||current?.geo.bounds)){
       const record=cityUnder(center);
       if(record&&record.key!==current?.cityKey)createCityOverlay(record.key).catch(err=>reportLoadError(record.name,err));
     }
   }
   travel=null;el.style.cursor=activeState?'pointer':'grab';
   if(el.hasPointerCapture(ev.pointerId))el.releasePointerCapture(ev.pointerId);
   if(updateStateHover())requestFrame();
 });
 el.addEventListener('pointercancel',()=>{travel=null;hoverPointer=null;if(updateStateHover())requestFrame()});
}
window.atlasApi={go,overview,focusPoi,zoom:setZoom,reset,tilt,palette:changePalette,statePalette:changeStatePalette};
work?.connect({go,remember,cancel(){if(pending)stopFlight()},refresh(){
 if(!geo)return;
 if(stage.dataset.surfaceStyle!==surfaceStyle()){syncMapStyle();credits()}
 setupLabels();sync();requestFrame();
}});
export async function startAtlas(){
 await Promise.allSettled([hero.decode(),prepareNationalTopography(D.topography)]);
 create();
 await parseRoute();
 if(!part?.textureCanvas)throw new Error('Der Kartenausschnitt konnte nicht geladen werden.');
 input();new ResizeObserver(resize).observe(stage);addEventListener('popstate',parseRoute);resize();
 // Hidden modules are fitted by ResizeObserver once their host makes them visible.
 await new Promise(resolve=>requestAnimationFrame(resolve));
 if(stage.clientWidth&&stage.clientHeight)paint(performance.now());
 document.documentElement.dataset.atlasReady='true';work.ready();
}

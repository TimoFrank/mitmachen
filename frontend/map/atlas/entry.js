import {readMapData} from './map-data.js';

document.documentElement.dataset.mapBooting='true';
async function start(){
  const [country,municipalities]=await Promise.all([readMapData('deutschland'),readMapData('gemeinden')]);
  const labels=window.MAP_STATE_LABELS;
  if(country?.states?.features?.length!==16||!country?.outline?.features?.length||!country?.mesh?.tri||
    !municipalities?.rows?.length||labels?.length!==16||!window.workspaceLayer||!window.syncShell){
    throw new Error('Die Kartengrundlagen sind unvollständig.');
  }
  window.ATLAS_DATA={country,municipalities,stateLabels:labels,texture:'./data/relief.webp',
    topography:{land:'./data/topografie.webp',bounds:[5.7,47.17,15.2,55.18]}};
  const {startAtlas}=await import('./main.js');
  await startAtlas();
}
start().catch(()=>{
  delete document.documentElement.dataset.mapBooting;
  if(typeof window.reportCareMapError==='function'){window.reportCareMapError();return;}
  document.documentElement.dataset.mapError='true';
  document.getElementById('mapBootError').hidden=false;
  if(parent!==window)parent.postMessage({type:'versorgungs-kompass-map-error',channel:'contacts',version:1},location.origin);
});

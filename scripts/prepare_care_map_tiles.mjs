// Refresh the two checked-in, same-origin city extracts. This is a manual data
// preparation utility; building and serving the static application is offline.
import { PbfReader } from 'pbf';
import { gzipSync } from 'node:zlib';
import { mkdtemp, readdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root=fileURLToPath(new URL('../frontend/map/atlas/geo-tiles/archive/',import.meta.url));
const towns=[{name:'Augsburg',center:[10.8984,48.3681]}, {name:'Nürnberg',center:[11.0775,49.4540]}];
const layers=new Set(['landcover','landuse','water','waterway','transportation','building']);
const headers={'User-Agent':'Versorgungs-Kompass/1.0 (lokale Vorbereitung zweier Stadtzentren)'};
const info=await fetch('https://tiles.openfreemap.org/planet',{headers});
if(!info.ok)throw new Error('OpenFreeMap TileJSON '+info.status);
const template=(await info.json()).tiles[0];
const snapshot=/^https:\/\/tiles\.openfreemap\.org\/planet\/(\w+)\/\{z\}\/\{x\}\/\{y\}\.pbf$/.exec(template)?.[1];
if(!snapshot)throw new Error('Unbekannte OpenFreeMap-Quelle');

function selectLayers(bytes){
  // Mapbox Vector Tiles store each layer as a separate length-delimited
  // protobuf field. Preserve its dictionary, geometry and feature IDs verbatim.
  const reader=new PbfReader(bytes), chunks=[];
  while(reader.pos<reader.length){
    const start=reader.pos, key=reader.readVarint();
    if(key!==26){reader.skip(key & 7);continue}
    const body=reader.readBytes(), fields=new PbfReader(body);
    while(fields.pos<fields.length){
      const tag=fields.readVarint();
      if(tag===10){
        if(layers.has(fields.readString()))chunks.push(bytes.subarray(start,reader.pos));
        break;
      }
      fields.skip(tag & 7);
    }
  }
  return Buffer.concat(chunks);
}

const ids=new Set();
for(const {center:[lon,lat]} of towns){
  const n=2**14, cx=Math.floor((lon+180)/360*n), cy=Math.floor((1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)*n/2);
  for(let x=cx-1;x<=cx+1;x++)for(let y=cy-1;y<=cy+1;y++){
    for(let z=10;z<=14;z++)ids.add([z,x>>(14-z),y>>(14-z)].join('/'));
  }
}
const tiles=[...ids].sort();
const out=await mkdtemp(path.join(path.dirname(root),'tile-update-'));
try{
  let next=0;
  async function fetchNext(){
    while(next<tiles.length){
      const key=tiles[next++],url='https://tiles.openfreemap.org/planet/'+snapshot+'/'+key+'.pbf';
      const response=await fetch(url,{headers,signal:AbortSignal.timeout(20000)});
      if(!response.ok)throw Error(key+': '+response.status);
      const raw=selectLayers(Buffer.from(await response.arrayBuffer()));
      await writeFile(path.join(out,key.replaceAll('/','-')+'.pbf.gz'),gzipSync(raw,{level:9}));
    }
  }
  const results=await Promise.allSettled(Array.from({length:3},fetchNext));
  for(const result of results)if(result.status==='rejected')throw result.reason;
  const manifest={version:1,mode:'archive',snapshot,places:towns.map(p=>p.name),tiles,
    data:'© OpenStreetMap contributors, Open Data Commons Open Database License 1.0',
    schema:'OpenMapTiles',provider:'OpenFreeMap',source:'https://tiles.openfreemap.org/planet'};
  const previous=await readdir(root);
  for(const name of await readdir(out))await rename(path.join(out,name),path.join(root,name));
  await writeFile(path.join(out,'source.json'),JSON.stringify(manifest,null,2)+'\n');
  await rename(path.join(out,'source.json'),path.join(root,'source.json'));
  const keep=new Set(tiles.map(key=>key.replaceAll('/','-')+'.pbf.gz'));
  for(const name of previous)if(/^1[0-4]-\d+-\d+\.pbf\.gz$/.test(name)&&!keep.has(name))await rm(path.join(root,name));
  console.log(tiles.length+' Kacheln aus '+snapshot);
} finally {await rm(out,{recursive:true,force:true})}

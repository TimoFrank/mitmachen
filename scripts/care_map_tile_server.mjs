import {mkdir, readFile, writeFile, rename, stat, readdir, unlink} from 'node:fs/promises';
import {homedir} from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {gzip, gunzip} from 'node:zlib';
import {promisify} from 'node:util';
import {decodeTile, tileBounds} from '../frontend/map/atlas/geo-tiles/decode.mjs';

const compress=promisify(gzip), expand=promisify(gunzip);
const userCache=process.platform==='darwin' ? path.join(homedir(),'Library','Caches')
  : process.platform==='win32' ? (process.env.LOCALAPPDATA||path.join(homedir(),'AppData','Local'))
  : (process.env.XDG_CACHE_HOME||path.join(homedir(),'.cache'));
const directory=path.join(userCache,'Versorgungskarte-3D','geo-tiles-v1');
const MAX_BYTES=48_000_000, MAX_FILES=1700, FRESH_MS=7*24*60*60*1000;
const metadataURL='https://tiles.openfreemap.org/planet';
const userAgent='VersorgungsKompass-Kartenwerkstatt/1.0 (lokale Desktop-Vorschau)';
const pending=new Map(), rawTiles=new Map();
let metadata=null, metadataUntil=0, rawBytes=0;
let writeQueue=Promise.resolve(), active=0;
const queue=new Set();

function schedule(tile) {
  const job={clients:0,start:null,cancel:null,promise:null};
  job.promise=new Promise((resolve,reject)=>{
    job.cancel=()=>resolve(null);
    job.start=()=>{
      active++;
      buildTile(tile).then(resolve,reject).finally(()=>{
        pending.delete(tile.key);
        active--;
        const next=queue.values().next().value;
        if(next){queue.delete(next);next.start()}
      });
    };
  });
  pending.set(tile.key,job);
  if(active<4)job.start();else queue.add(job);
  return job;
}

async function subscribedTile(tile,res) {
  const job=pending.get(tile.key)||schedule(tile);
  job.clients++;
  const leave=()=>{
    job.clients--;
    // A started job may still be shared, and its result is useful in the disk cache.
    if(job.clients===0&&queue.delete(job)){
      pending.delete(tile.key);
      job.cancel();
    }
  };
  res.once('close',leave);
  try{return await job.promise}finally{res.off('close',leave)}
}

function parsePath(pathname) {
  const match=/^\/geo-tiles\/(1[0-5])\/(0|[1-9]\d{0,4})\/(0|[1-9]\d{0,4})\.json$/.exec(pathname);
  if (!match) return null;
  const [z,x,y]=match.slice(1).map(Number), n=2**z;
  if(x>=n || y>=n) return null;
  const [w,s,e,north]=tileBounds(z,x,y);
  // Include the border region so the map doesn't end mid-street at a national boundary.
  return e>=5.5 && w<=15.5 && north>=47.0 && s<=55.25 ? {z,x,y,key:[z,x,y].join('-')} : null;
}

async function fetchResource(url) {
  return fetch(url,{headers:{'user-agent':userAgent},signal:AbortSignal.timeout(9500)});
}
async function sourceInfo() {
  if(!metadata || Date.now()>metadataUntil){
    metadataUntil=Date.now()+60*60*1000;
    metadata=(async()=>{
      const response=await fetchResource(metadataURL);
      if(!response.ok) throw Error('TileJSON '+response.status);
      const data=await response.json(), template=data.tiles?.[0];
      if(!/^https:\/\/tiles\.openfreemap\.org\/planet\/[\w-]+\/\{z\}\/\{x\}\/\{y\}\.pbf$/.test(template) || !Number.isInteger(data.maxzoom) || data.maxzoom<13) throw Error('Unbekannte Kachelquelle');
      return {template,maxzoom:data.maxzoom};
    })().catch(error=>{metadata=null;throw error});
  }
  return metadata;
}
async function getRaw(url) {
  let old=rawTiles.get(url);
  if(old){
    rawTiles.delete(url);rawTiles.set(url,old);
    return old.promise;
  }
  const item={length:0,promise:null};
  item.promise=(async()=>{
    const response=await fetchResource(url);
    if(!response.ok) throw Error('OpenFreeMap '+response.status);
    const bytes=Buffer.from(await response.arrayBuffer());
    if(bytes.length>10_000_000) throw Error('Vektorkachel zu groß');
    item.length=bytes.length;item.ready=true;rawBytes+=bytes.length;
    // Sibling overzoom tiles use the same parent source. Retain only a small hot set.
    for(const [key,entry] of rawTiles){
      if(rawBytes<=8_000_000 && rawTiles.size<=40) break;
      if(key===url || !entry.ready) continue;
      rawTiles.delete(key);rawBytes-=entry.length;
    }
    return bytes;
  })().catch(error=>{rawTiles.delete(url);throw error});
  rawTiles.set(url,item);
  return item.promise;
}

async function prune() {
  const names=(await readdir(directory)).filter(name=>/^\d+-\d+-\d+\.gz$/.test(name));
  const files=await Promise.all(names.map(async name=>{
    const file=path.join(directory,name);
    try{const info=await stat(file);return {file,size:info.size,time:info.mtimeMs}}
    catch(error){if(error.code!=='ENOENT')throw error;return null}
  }));
  const ordered=files.filter(Boolean).sort((a,b)=>a.time-b.time);
  let bytes=ordered.reduce((sum,item)=>sum+item.size,0), count=ordered.length;
  for(const item of ordered){
    if(bytes<=MAX_BYTES && count<=MAX_FILES) break;
    await unlink(item.file).catch(error=>{if(error.code!=='ENOENT')throw error});
    bytes-=item.size;count--;
  }
}
function persist(file,data) {
  const write=async()=>{
    await mkdir(directory,{recursive:true});
    const temp=file+'.'+randomUUID()+'.tmp';
    try{
      await writeFile(temp,data,{flag:'wx'});
      await rename(temp,file);
    }finally{await unlink(temp).catch(error=>{if(error.code!=='ENOENT')throw error})}
    await prune();
  };
  writeQueue=writeQueue.then(write,write);
  return writeQueue;
}
async function buildTile({z,x,y,key}) {
  const file=path.join(directory,key+'.gz');
  let stale=null;
  try{
    const [bytes,info]=await Promise.all([readFile(file),stat(file)]);
    if(Date.now()-info.mtimeMs<FRESH_MS) return {bytes,status:'HIT'};
    stale=bytes;
  }catch(error){if(error.code!=='ENOENT')console.warn('Geokachelcache:',error.code)}
  try{
    const {template,maxzoom}=await sourceInfo();
    const sourceZoom=Math.min(z,maxzoom), factor=2**(z-sourceZoom);
    const url=template.replace('{z}',sourceZoom).replace('{x}',Math.floor(x/factor)).replace('{y}',Math.floor(y/factor));
    const raw=await getRaw(url), features=decodeTile(raw,z,x,y,sourceZoom);
    const bytes=await compress(Buffer.from(JSON.stringify(features)),{level:5});
    try {await persist(file,bytes)}catch(error){console.warn('Geokachelcache:',error.code||error.message)}
    return {bytes,status:'MISS'};
  }catch(error){if(stale)return {bytes:stale,status:'STALE'};throw error}
}

export async function serveGeoTile(req,res,pathname) {
  if(pathname==='/geo-tiles/status.json'&&(req.method==='GET'||req.method==='HEAD')){
    res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});
    res.end(req.method==='HEAD'?undefined:'{"version":1,"minzoom":10,"maxzoom":15}');
    return;
  }
  const tile=parsePath(pathname);
  const fail=(status,text)=>{
    res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
    res.end(req.method==='HEAD'?undefined:JSON.stringify({error:text}));
  };
  if(!tile){fail(404,'Unbekannte Geokachel');return}
  if(req.method!=='GET' && req.method!=='HEAD'){fail(405,'GET oder HEAD erforderlich');return}
  try{
    if(res.destroyed)return;
    const result=await subscribedTile(tile,res);
    if(!result||res.destroyed)return;
    const {bytes,status}=result;
    const compressed=/(?:^|,)\s*gzip\s*(?:,|$)/i.test(req.headers['accept-encoding']||'');
    const headers={'Content-Type':'application/geo+json; charset=utf-8','Cache-Control':status==='STALE'?'private, max-age=300':'private, max-age=3600','Vary':'Accept-Encoding','X-Geo-Cache':status};
    if(compressed)headers['Content-Encoding']='gzip';
    const content=(compressed || req.method==='HEAD') ? bytes : await expand(bytes);
    if(res.destroyed)return;
    res.writeHead(200,headers);
    res.end(req.method==='HEAD'?undefined:content);
  }catch(error){
    console.warn('Geokachel',tile.key,error.message);
    if(!res.destroyed)fail(502,'Die Kartendaten sind vorübergehend nicht verfügbar.');
  }
}

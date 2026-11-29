import {decodeTile} from './decode.mjs';

function httpError(status) {
  const error=new Error('Kartendaten '+status);
  error.status=status;
  return error;
}
function localURL(value, base) {
  const url=new URL(value, base);
  if (url.origin!==base.origin) throw httpError(422);
  return url;
}
async function resource(url, signal) {
  const response=await fetch(url,{signal,mode:'same-origin',credentials:'same-origin'});
  if (!response.ok) throw httpError(response.status);
  return response;
}
async function rawTile(url, signal) {
  const data=new Uint8Array(await (await resource(url,signal)).arrayBuffer());
  if (data[0]!==0x1f || data[1]!==0x8b) return data;
  const stream=new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export function createCareTileProvider(baseURL, explicitEndpoint) {
  const base=new URL(baseURL), indexURL=localURL('./tiles/source.json',base);
  const cache=new Map();
  let configPromise=null;
  async function config() {
    if (explicitEndpoint) return {mode:'server',endpoint:localURL(explicitEndpoint,base)};
    if (!configPromise) {
      configPromise=(async()=>{
        const manifest=await (await resource(indexURL)).json();
        if(manifest.version!==1)throw httpError(422);
        if(manifest.mode==='server' && typeof manifest.endpoint==='string')return {mode:'server',endpoint:localURL(manifest.endpoint,base)};
        if(manifest.mode!=='archive'||!Array.isArray(manifest.tiles)||!/^\w+$/.test(manifest.snapshot))throw httpError(422);
        return {mode:'archive',tiles:new Set(manifest.tiles),snapshot:manifest.snapshot};
      })().catch(error=>{
        if(!error.status || error.status>=500)configPromise=null;
        throw error;
      });
    }
    return configPromise;
  }
  function nativeTile(key,url,signal) {
    let item=cache.get(key);
    if (!item) {
      const controller=new AbortController();
      item={controller,clients:0,ready:false,promise:null};
      cache.set(key,item);
      item.promise=rawTile(url,controller.signal).then(bytes=>{
        item.ready=true;
        // The checked-in compressed tiles are small. Retain only twelve
        // decoded byte buffers across sibling perspective tiles and pans.
        for(const [id,candidate] of cache){
          if(cache.size<=12)break;
          if(candidate.ready && candidate!==item)cache.delete(id);
        }
        return bytes;
      }).catch(error=>{if(cache.get(key)===item)cache.delete(key);throw error});
    }else{
      cache.delete(key);cache.set(key,item);
    }
    item.clients++;
    let onAbort;
    return new Promise((resolve,reject)=>{
      onAbort=()=>reject(signal.reason);
      signal.addEventListener('abort',onAbort,{once:true});
      item.promise.then(resolve,reject);
    }).finally(()=>{
      signal.removeEventListener('abort',onAbort);
      item.clients--;
      if(!item.ready && item.clients===0){
        if(cache.get(key)===item)cache.delete(key);
        item.controller.abort();
      }
    });
  }
  return async function readTile(tile,signal) {
    const source=await config();signal.throwIfAborted();
    if(source.mode==='server'){
      const endpoint=String(source.endpoint).replace(/\/$/,'');
      const packet=await (await resource(endpoint+'/'+tile.key+'.json',signal)).json();
      signal.throwIfAborted();return packet;
    }
    const z=Math.min(tile.z,14), factor=2**(tile.z-z);
    const key=[z,Math.floor(tile.x/factor),Math.floor(tile.y/factor)].join('/');
    if(!source.tiles.has(key))return null;
    const url=localURL('./'+key.replaceAll('/','-')+'.pbf.gz',indexURL);
    url.searchParams.set('v',source.snapshot);
    const bytes=await nativeTile(key,url,signal);
    signal.throwIfAborted();
    return decodeTile(bytes,tile.z,tile.x,tile.y,z);
  };
}

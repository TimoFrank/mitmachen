import assert from 'node:assert/strict';
import {mkdtemp, readFile, readdir, rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {createCareTileProvider} from '../frontend/map/atlas/geo-tiles/provider.js';
import {copyCareMapTileAssets} from './care_map_tile_assets.mjs';

const page=new URL('https://preview.invalid/projekt/versorgungskarte/index.html?embed=1&channel=contacts');
function tileAt(z,lon,lat) {
  const n=2**z,x=Math.floor((lon+180)/360*n),y=Math.floor((1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)/2*n);
  return {z,x,y,key:[z,x,y].join('/')};
}
function checkRealCity(packet) {
  assert.equal(packet.type,'FeatureCollection');
  for(const layer of ['road','building'])assert(packet.features.some(f=>f.properties.layer===layer),layer);
  const [west,south,east,north]=packet.bbox;
  function check(coords) {
    if(typeof coords[0]!=='number'){for(const child of coords)check(child);return}
    assert(coords[0]>=west && coords[0]<=east && coords[1]>=south && coords[1]<=north);
  }
  for(const feature of packet.features)check(feature.geometry.coordinates);
}

test('Statische Unterpfade liefern echte Stadtgeometrien und überzoomen gemeinsam genutzte Kacheln',async t=>{
  const out=await mkdtemp(path.join(os.tmpdir(),'versorgungskarte-tiles-'));
  t.after(()=>rm(out,{recursive:true,force:true}));
  await copyCareMapTileAssets(out);
  const dir=path.join(out,'tiles'), listing=await readdir(dir);
  const manifest=JSON.parse(await readFile(path.join(dir,'source.json'),'utf8'));
  assert.deepEqual(listing.toSorted(),['source.json','LIZENZEN.txt',...manifest.tiles.map(k=>k.replaceAll('/','-')+'.pbf.gz')].toSorted());
  const requests=[];
  t.mock.method(globalThis,'fetch',async (url,opts)=>{
    const location=new URL(url);
    assert.equal(location.origin,page.origin);assert.equal(opts.mode,'same-origin');
    assert.match(location.pathname,/^\/projekt\/versorgungskarte\/tiles\/[^/]+$/);
    requests.push(location.pathname);
    return new Response(await readFile(path.join(dir,path.basename(location.pathname))));
  });
  const read=createCareTileProvider(page);
  const controller=new AbortController(),signal=controller.signal;
  const nbg=tileAt(15,11.0775,49.4540),sibling={...nbg,x:nbg.x^1};sibling.key=[sibling.z,sibling.x,sibling.y].join('/');
  const packets=await Promise.all([read(nbg,signal),read(sibling,signal)]);
  packets.forEach(checkRealCity);assert.equal(requests.length,2,'one descriptor and one shared parent');
  checkRealCity(await read(tileAt(14,10.8984,48.3681),signal));
  const before=requests.length;
  for(let i=0;i<3;i++)assert.equal(await read(tileAt(15,7.1,50.73),signal),null);
  assert.equal(requests.length,before,'no request for areas outside the archive');
});

test('Vorschau und optionale Konfiguration bleiben auf demselben Ursprung',async t=>{
  const tile=tileAt(14,8.46,49.48),signal=new AbortController().signal,requests=[];
  t.mock.method(globalThis,'fetch',async (url,opts)=>{
    const u=new URL(url);requests.push(u.pathname);assert.equal(u.origin,page.origin);assert.equal(opts.mode,'same-origin');
    if(u.pathname.endsWith('/source.json'))return Response.json({version:1,mode:'server',endpoint:'/geo-tiles'});
    assert.equal(u.pathname,'/geo-tiles/'+tile.key+'.json');
    return Response.json({type:'FeatureCollection',features:[]});
  });
  assert.deepEqual((await createCareTileProvider(page)(tile,signal)).features,[]);
  assert.equal(requests.length,2);
  await assert.rejects(createCareTileProvider(page,'https://third-party.example/tiles')(tile,signal),err=>err.status===422);
  assert.equal(requests.length,2);
});

test('Ein abgebrochener Zoom lässt parallel benötigte Quellkacheln weiterlaufen',async t=>{
  const a=tileAt(15,10.8984,48.3681),b={...a,x:a.x^1};
  b.key=[b.z,b.x,b.y].join('/');
  const parent=[14,a.x>>1,a.y>>1].join('/');
  const archive=new URL('../frontend/map/atlas/geo-tiles/archive/',import.meta.url);
  const bytes=await readFile(new URL(parent.replaceAll('/','-')+'.pbf.gz',archive));
  let start,release,upstream,calls=0;
  const started=new Promise(resolve=>{start=resolve});
  const gate=new Promise(resolve=>{release=resolve});
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    if(new URL(url).pathname.endsWith('/source.json'))return Response.json({version:1,mode:'archive',tiles:[parent],snapshot:'test'});
    calls++;upstream=options.signal;start();await gate;
    return new Response(bytes);
  });
  const provider=createCareTileProvider(page),first=new AbortController(),second=new AbortController();
  const abandoned=provider(a,first.signal),remaining=provider(b,second.signal);
  await started;first.abort();await assert.rejects(abandoned,{name:'AbortError'});
  assert.equal(upstream.aborted,false);
  release();checkRealCity(await remaining);assert.equal(calls,1);
});

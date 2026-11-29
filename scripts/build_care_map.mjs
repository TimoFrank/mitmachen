import {build} from 'esbuild';
import {copyFile, mkdir, readFile, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {copyCareMapTileAssets} from './care_map_tile_assets.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const atlas=path.join(root,'frontend/map/atlas');
if(!process.argv[2])throw new Error('Aufruf: node scripts/build_care_map.mjs AUSGABEORDNER');
const output=path.resolve(process.argv[2]);
const fromRoot=path.relative(root,output);
if(!fromRoot||(!fromRoot.startsWith('..'+path.sep)&&!path.isAbsolute(fromRoot)&&!fromRoot.startsWith('dist'+path.sep))){
  throw new Error('Im Repository ist nur ein Unterordner von dist/ als Ausgabe zulässig.');
}
await mkdir(output,{recursive:true});
const expected=JSON.parse(await readFile(path.join(atlas,'public-assets.json'),'utf8'));
const own=new Set(expected);
if(own.size!==expected.length)throw new Error('Doppelter Eintrag im öffentlichen Dateiverzeichnis.');
function destination(name){
  if(!own.delete(name))throw new Error('Nicht deklarierte Kartendatei: '+name);
  return path.join(output,name);
}

const thirdParty={
  'media/gematik-logo-standard.png':'public/brand/gematik/gematik-logo-standard.png',
  'sector-registry.js':'frontend/data/sector-registry.js',
  'state-labels.js':'frontend/map/data/state-labels.js',
  'inter.woff2':'frontend/pages/atlas/inter.woff2',
  'sources/inter-license.txt':'frontend/pages/atlas/inter-license.txt',
  'sources/three-license.txt':'node_modules/three/LICENSE'
};
const generated=new Set(['index.html','atlas.js','atlas.css']);
for(const name of expected){
  if(generated.has(name))continue;
  if(!/^[a-zA-Z0-9_./-]+$/.test(name)||name.split('/').includes('..')||path.isAbsolute(name))throw new Error('Ungültiger Ausgabepfad.');
  const source=thirdParty[name]?path.join(root,thirdParty[name]):path.join(atlas,name.replace(/^media\//,''));
  const target=destination(name);
  await mkdir(path.dirname(target),{recursive:true});await copyFile(source,target);
}

const sources=[
  ['Deutschland und Bundesländer','terrain-quelle.txt'],
  ['Gemeindeverzeichnis','gemeinden-quelle.txt'],
  ['42 Stadtansichten und ihr Umland','city-quellen.txt'],
  ['Potsdamer Stadtmodell','stadt-quelle.txt'],
  ['Weitere Straßen und Gebäude','geo-tiles-quellen.txt'],
  ['Bürostandort der gematik in Berlin','gematik-quellen.txt'],
  ['Three.js','three-license.txt'],['Schrift Inter','inter-license.txt']
];
const htmlText=value=>value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const intro='<p>Die Sektorenkarte zeigt Kontakte an ihren hinterlegten Positionen. In der Länderansicht unterscheiden die Flächenfarben benachbarte Bundesländer. Die Waldflächen stammen aus Daten zur Landbedeckung. Straßen, Gewässer und Gebäude werden beim Vergrößern sichtbar.</p>';
const sourceDetails=[];
for(const [name,file] of sources){
  const value=await readFile(path.join(output,'sources',file),'utf8');
  const body=htmlText(value).replace(/https?:\/\/[^\s<>]+/g,url=>'<a href="'+url+'" target="_blank" rel="noreferrer">'+url+'</a>');
  sourceDetails.push('<details><summary>'+htmlText(name)+'</summary><pre>'+body+'</pre></details>');
}
const template=await readFile(path.join(atlas,'index.html'),'utf8');
await writeFile(destination('index.html'),template.replace('<!-- atlas-sources -->',intro+sourceDetails.join('\n')));
const css=await Promise.all(['arbeitsplatz.css','labels.css','workspace-pins.css'].map(file=>readFile(path.join(atlas,file),'utf8')));
await writeFile(destination('atlas.css'),'@font-face{font-family:KompassInter;src:url("./inter.woff2") format("woff2");font-weight:100 900;font-display:swap}\n'+css.join('\n'));
await build({absWorkingDir:root,entryPoints:[path.join(atlas,'entry.js')],outfile:destination('atlas.js'),bundle:true,
  format:'iife',target:'es2020',minify:true,charset:'utf8',legalComments:'eof',logLevel:'warning'});
if(own.size)throw new Error('Nicht erzeugte Kartenressourcen: '+[...own].join(', '));
await copyCareMapTileAssets(output);

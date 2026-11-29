import {copyFile, mkdir, readFile, readdir, unlink} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const archive=fileURLToPath(new URL('../frontend/map/atlas/geo-tiles/archive/',import.meta.url));
export async function copyCareMapTileAssets(outputDir) {
  const manifest=JSON.parse(await readFile(path.join(archive,'source.json'),'utf8'));
  const files=['LIZENZEN.txt','source.json'];
  for(const key of manifest.tiles){
    if(!/^1[0-4]\/\d{1,5}\/\d{1,5}$/.test(key))throw Error('Ungültiger Kachelschlüssel '+key);
    files.push(key.replaceAll('/','-')+'.pbf.gz');
  }
  const target=path.join(outputDir,'tiles');
  await mkdir(target,{recursive:true});
  await Promise.all(files.filter(file=>file!=='source.json').map(file=>copyFile(path.join(archive,file),path.join(target,file))));
  await copyFile(path.join(archive,'source.json'),path.join(target,'source.json'));
  const expected=new Set(files);
  for(const file of await readdir(target)){
    if(/^1[0-4]-\d{1,5}-\d{1,5}\.pbf\.gz$/.test(file)&&!expected.has(file))await unlink(path.join(target,file));
  }
}

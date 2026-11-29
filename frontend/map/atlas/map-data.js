// The static host can send gzip files verbatim or expand them during transport.
export async function readMapData(name) {
  const url=new URL('./data/'+name+'.json.gz',document.baseURI);
  const response=await fetch(url,{credentials:'same-origin'});
  if(!response.ok)throw new Error('Kartendatei nicht verfügbar ('+response.status+').');
  const bytes=new Uint8Array(await response.arrayBuffer());
  if(bytes[0]===31&&bytes[1]===139){
    const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new Response(stream).json();
  }
  return JSON.parse(new TextDecoder().decode(bytes));
}

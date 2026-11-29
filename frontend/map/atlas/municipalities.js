// BKG VG250, Stand 01.01.2025. Quellen und Aufbereitung in gemeinden-quelle.txt.
const dataset=window.ATLAS_DATA.municipalities;
import packets from './city-pack.json';

const states=['','Schleswig-Holstein','Hamburg','Niedersachsen','Bremen','Nordrhein-Westfalen','Hessen','Rheinland-Pfalz','Baden-Württemberg','Bayern','Saarland','Berlin','Brandenburg','Mecklenburg-Vorpommern','Sachsen','Sachsen-Anhalt','Thüringen'];
const oldLabels={'03403000':'Oldenburg','09763000':'Kempten'};
const packetNames=new Set(packets.map(p=>p.state+'|'+p.name));
const byState=new Map(),byId=new Map(),byName=new Map(),grids=new Map();
const empty=[];
const bucket=(x,y)=>x+':'+y;
const collator=new Intl.Collator('de');
const normalized=name=>name.trim().toLocaleLowerCase('de').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ß/g,'ss');
const counters=new Map();
for(const [id,officialName] of dataset.rows){
  const k=id.slice(0,2)+officialName;counters.set(k,(counters.get(k)||0)+1);
}
for(const [id,officialName,x,y,w,s,e,n,city,association] of dataset.rows){
  const state=states[Number(id.slice(0,2))],district=dataset.districts[id.slice(0,5)],name=oldLabels[id]||officialName;
  const key=packetNames.has(state+'|'+name)?name:id;
  const hint=association?'Amt '+association:district;
  const label=counters.get(id.slice(0,2)+officialName)>1?name+' ('+hint+')':name;
  const record={id,key,name,officialName,label,district,state,isCity:!!city,center:[x/10000,y/10000],bbox:[(x+w)/10000,(y+s)/10000,(x+e)/10000,(y+n)/10000]};
  if(!byState.has(state)){byState.set(state,[]);byName.set(state,new Map());grids.set(state,new Map());}
  byId.set(id,record);byState.get(state).push(record);
  const aliases=byName.get(state);
  for(const token of new Set([name,officialName,label].map(normalized))){
    aliases.set(token,aliases.has(token)?null:record);
  }
  const grid=grids.get(state),cell=bucket(Math.floor(x/2500),Math.floor(y/2500));
  if(!grid.has(cell))grid.set(cell,[]);
  grid.get(cell).push(record);
}
for(const rows of byState.values())rows.sort((a,b)=>collator.compare(a.label,b.label));

export function municipalitiesForState(state){
  return byState.get(state)||empty;
}
export function municipalityAt(state,nameOrId){
  if(typeof nameOrId!=='string'||!nameOrId.trim())return null;
  const direct=byId.get(nameOrId);
  if(direct)return direct.state===state?direct:null;
  return byName.get(state)?.get(normalized(nameOrId))||null;
}

const rad=Math.PI/180,earthRadius=6371.0088;
export function nearestMunicipality(state,coords,radiusKm=Infinity){
  const grid=grids.get(state),[lon,lat]=coords||[];
  if(!grid||!Number.isFinite(lon)||!Number.isFinite(lat)||!(radiusKm>=0))return null;
  const cosLat=Math.cos(lat*rad),radius=Math.min(Math.PI,radiusKm/earthRadius);
  let best=null,limit=Math.sin(radius/2)**2;
  function consider(record){
    const [x,y]=record.center;
    const distance=Math.sin((y-lat)*rad/2)**2+cosLat*Math.cos(y*rad)*Math.sin((x-lon)*rad/2)**2;
    if(distance<=limit){limit=distance;best=record;}
  }
  if(radiusKm>100){
    for(const record of byState.get(state))consider(record);
  }else{
    const dy=radius/rad,dx=Math.asin(Math.min(1,Math.sin(radius)/Math.max(.01,cosLat)))/rad;
    for(let x=Math.floor((lon-dx)*4);x<=Math.floor((lon+dx)*4);x++){
      for(let y=Math.floor((lat-dy)*4);y<=Math.floor((lat+dy)*4);y++){
        for(const record of grid.get(bucket(x,y))||empty)consider(record);
      }
    }
  }
  return best;
}

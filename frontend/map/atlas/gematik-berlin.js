const logo='./media/gematik-logo-standard.png';
const fassadenfoto='./media/gematik-berlin-aussen-2007.jpg';

// The official address point falls within the municipal LoD2 exterior. Two
// polygon fragments in the local OpenMapTiles sheet represent that building.
// IDs repeat on the sheet, so identify fragments by ID AND their first vertex.
const site = {name:'gematik', coords:[13.40345,52.52588], sub:'Bürostandort der gematik in Berlin'};
export const gematikCenter = [13.40315,52.52588];
const parts = new Map([['omt16333850',[13.40319,52.52558]],['omt77822990',[13.40350,52.52606]]]);

export function isGematikPart(feature) {
  const first=parts.get(feature.properties.osm);
  if (!first) return false;
  const coord=feature.geometry.coordinates[0][0];
  return Math.abs(coord[0]-first[0])<1e-7 && Math.abs(coord[1]-first[1])<1e-7;
}

export function bindGematikMesh(group, mesh, ranges) {
  if (!ranges.length) return;
  const color=mesh.geometry.getAttribute('color');
  const normals=mesh.geometry.getAttribute('normal');
  const originals=ranges.map(([from,to])=>color.array.slice(from*3,to*3));
  let marked=false;
  group.userData.gematik={
    hit(ray) {
      const nearest=ray.intersectObject(mesh,false)[0];
      return !!nearest && ranges.some(([from,to])=>nearest.face.a>=from && nearest.face.a<to);
    },
    mark(value) {
      if (value===marked) return;
      marked=value;
      ranges.forEach(([from,to],index)=>{
        if (!value) { color.array.set(originals[index],from*3); return }
        for(let i=from;i<to;i++){
          const roof=normals.getY(i)>.55;
          color.setXYZ(i,roof?.10:.035,roof?.31:.15,roof?.64:.38);
        }
      });
      color.needsUpdate=true;
    }
  };
}

let panel=null, trigger=null;
const footprints=new WeakMap();
export function gematikAtBuildingScale(spanMeters) {
  return !!panel || spanMeters<=1050;
}
function getFootprint(cityData) {
  if (!footprints.has(cityData)) {
    footprints.set(cityData,cityData.features.filter(isGematikPart).map(f=>f.geometry.coordinates));
  }
  return footprints.get(cityData);
}
export function gematikOpen(){return !!panel}
export function closeGematik(restoreFocus=false) {
  if(!panel)return;
  panel.remove();panel=null;
  trigger?.setAttribute('aria-expanded','false');
  if(restoreFocus)trigger?.focus({preventScroll:true});
}
export function gematikMarker(addLabel,open,landesansicht) {
  trigger=addLabel(site,'gematik-map-label',open,landesansicht?0:3);
  trigger.dataset.gematikStandort='berlin';
  trigger.setAttribute('aria-label','Gebäude der gematik in Berlin ansehen');
  trigger.setAttribute('aria-expanded',String(!!panel));
  const image=new Image();image.src=logo;image.alt='gematik';
  const credit=document.createElement('small');credit.className='gematik-logo-credit';
  credit.textContent='Logo: gematik GmbH';trigger.replaceChildren(image,credit);
}
export function showGematik(stage,close) {
  if(panel)return;
  panel=document.createElement('section');panel.id='gematikBuildingDetail';panel.className='gematik-building-detail';panel.setAttribute('aria-labelledby','gematikBuildingTitle');
  const heading=document.createElement('h3');heading.id='gematikBuildingTitle';heading.textContent='gematik in Berlin';
  const dismiss=document.createElement('button');dismiss.type='button';dismiss.className='gematik-dismiss';dismiss.setAttribute('aria-label','Gebäudeansicht schließen');dismiss.textContent='×';dismiss.onclick=close;
  const address=document.createElement('p');address.className='gematik-address';address.textContent='Rosenthaler Straße 30, 10178 Berlin';
  const figure=document.createElement('figure');
  const photo=new Image();photo.src=fassadenfoto;photo.alt='Gerundete Glasfassade an der Rosenthaler Straße, aufgenommen 2007';photo.dataset.gematikFoto='aussenansicht';figure.append(photo);
  const caption=document.createElement('figcaption');
  const date=document.createElement('span');date.textContent='Archivfoto von 2007';
  const credit=document.createElement('span');credit.textContent='lenore* · CC BY-SA 2.0 · Ausschnitt';
  caption.append(date,credit);figure.append(caption);
  panel.append(dismiss,heading,address,figure);stage.append(panel);
  trigger?.setAttribute('aria-controls',panel.id);trigger?.setAttribute('aria-expanded','true');
  dismiss.focus({preventScroll:true});
}
export function drawGematik(ctx,geo,scale,cityData) {
  ctx.save();ctx.fillStyle='rgba(43,103,179,.62)';ctx.strokeStyle='#244e91';ctx.lineWidth=1.6/scale;
  for(const rings of getFootprint(cityData)){
    ctx.beginPath();
    for(const ring of rings) {
      ring.forEach((p,i)=>{const [x,y]=geo.xy(p);if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y)});ctx.closePath();
    }
    ctx.fill('evenodd');ctx.stroke();
  }
  ctx.restore();
}

import {VectorTile, classifyRings} from '@mapbox/vector-tile';
import {PbfReader} from 'pbf';
import {clipPolyline} from 'lineclip';
import polygonClipping from 'polygon-clipping';

const layers = [
  ['landcover', 'landcover'], ['landuse', 'landcover'], ['water', 'water'],
  ['waterway', 'water'], ['transportation', 'road'], ['building', 'building'],
];
const precision = n => Math.round(n * 1e7) / 1e7;
const latitude = y => Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180 / Math.PI;

export function tileBounds(z, x, y) {
  const n = 2 ** z;
  return [x/n*360-180, latitude((y+1)/n), (x+1)/n*360-180, latitude(y/n)];
}

function attributes(feature, source, layer) {
  const p = feature.properties;
  const props = {layer, class: p.class || layer, source_layer: source};
  for (const key of ['subclass', 'brunnel', 'name', 'ref']) {
    if (typeof p[key] === 'string' && p[key]) props[key] = p[key];
  }
  if (layer === 'building') {
    if (Number.isFinite(p.render_height)) props.height = p.render_height;
    if (Number.isFinite(p.render_min_height)) props.min_height = p.render_min_height;
  }
  return props;
}

function geometry(feature, sourceZoom, sourceX, sourceY, factor, dx, dy) {
  const extent = feature.extent, width = extent/factor;
  const box = [dx*width, dy*width, (dx+1)*width, (dy+1)*width];
  const [l,t,r,b] = feature.bbox();
  if (r<box[0] || b<box[1] || l>=box[2] || t>=box[3]) return null;
  const inside = l>=box[0] && t>=box[1] && r<=box[2] && b<=box[3];
  const lines = feature.loadGeometry(), n = 2 ** sourceZoom;
  const toCoords = ring => ring.map(p => [p.x, p.y]);
  const project = ring => ring.map(([x,y]) => [precision((sourceX+x/extent)/n*360-180), precision(latitude((sourceY+y/extent)/n))]);
  if (feature.type === 2) {
    const paths = lines.map(toCoords);
    const clipped = (inside ? paths : paths.flatMap(line => clipPolyline(line, box))).filter(line => line.length>1 && line.some(p => p[0]!==line[0][0] || p[1]!==line[0][1])).map(project);
    if (!clipped.length) return null;
    return clipped.length === 1 ? {type:'LineString', coordinates:clipped[0]} : {type:'MultiLineString', coordinates:clipped};
  }
  if (feature.type !== 3) return null;
  let polygons = classifyRings(lines).map(p => p.map(toCoords));
  if (!inside) {
    const [w,n,e,s] = box;
    const boundary = [[[w,n],[e,n],[e,s],[w,s],[w,n]]];
    polygons = polygonClipping.intersection(polygons,boundary);
  }
  if (!polygons.length) return null;
  // Latitude increases upward. Orient exterior rings counterclockwise in WGS84.
  const clipped = polygons.map(polygon => polygon.map((ring,index)=>{
    const result=project(ring);
    let area=0;
    for(let i=1;i<ring.length;i++) area+=(ring[i][0]-ring[0][0])*(ring[i-1][1]-ring[0][1])-(ring[i-1][0]-ring[0][0])*(ring[i][1]-ring[0][1]);
    if((index===0 && area<0)||(index>0 && area>0)) result.reverse();
    return result;
  }));
  return clipped.length === 1 ? {type:'Polygon', coordinates:clipped[0]} : {type:'MultiPolygon', coordinates:clipped};
}

export function decodeTile(bytes, z, x, y, sourceZoom) {
  const tile = bytes.length ? new VectorTile(new PbfReader(bytes)) : {layers:{}};
  const factor = 2 ** (z-sourceZoom), sx=Math.floor(x/factor), sy=Math.floor(y/factor);
  const features = [];
  for (const [name, layer] of layers) {
    const data = tile.layers[name];
    if (!data) continue;
    for (let index=0; index<data.length; index++) {
      const source = data.feature(index);
      const shape = geometry(source, sourceZoom, sx, sy, factor, x%factor, y%factor);
      if (!shape) continue;
      const feature = {type:'Feature', properties:attributes(source,name,layer), geometry:shape};
      if (Number.isSafeInteger(source.id)) feature.id = name+'/'+source.id;
      features.push(feature);
    }
  }
  return {type:'FeatureCollection', bbox:tileBounds(z,x,y).map(precision), features};
}

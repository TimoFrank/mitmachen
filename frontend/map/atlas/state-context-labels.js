// Label the part of each adjacent state that is actually visible in the regional view.
// Horizontal scanlines respect islands and holes without projecting thousands of vertices per cell.
export function stateContextLabels(geo,features,neighborIds,stateLabels=[]) {
  const [west,south,east,north]=geo.bounds;
  const cols=31,rows=25,margin=.14;
  const left=west-(east-west)*margin,bottom=south-(north-south)*margin;
  const dx=(east-west)*(1+2*margin)/cols,dy=(north-south)*(1+2*margin)/rows;
  const cellAspect=dx*Math.cos((north+south)*Math.PI/360)/dy;
  const included=new Set(neighborIds),result=[];
  for(const feature of features) {
    const {id,name}=feature.properties;
    if(!included.has(id))continue;
    const rings=feature.geometry.type==='Polygon'?feature.geometry.coordinates:feature.geometry.coordinates.flat();
    const crossings=Array.from({length:rows},()=>[]);
    for(const ring of rings) {
      for(let i=0,j=ring.length-1;i<ring.length;j=i++) {
        const [x1,y1]=ring[j],[x2,y2]=ring[i];
        if(y1===y2)continue;
        const start=Math.max(0,Math.ceil((Math.min(y1,y2)-bottom)/dy-.5));
        const end=Math.min(rows,Math.ceil((Math.max(y1,y2)-bottom)/dy-.5));
        for(let row=start;row<end;row++) {
          const y=bottom+(row+.5)*dy;
          crossings[row].push(x1+(x2-x1)*(y-y1)/(y2-y1));
        }
      }
    }
    const interior=[],outside=[];
    for(let row=0;row<rows;row++) {
      const edges=crossings[row].sort((a,b)=>a-b);
      let edge=0;
      for(let col=0;col<cols;col++){
        const x=left+(col+.5)*dx;
        while(edge<edges.length&&edges[edge]<=x)edge++;
        if(edge%2===0){outside.push([col,row]);continue;}
        const halfWidth=Math.min(x-Math.max(left,edges[edge-1]),Math.min(left+cols*dx,edges[edge])-x)/dx;
        interior.push({col,row,halfWidth});
      }
    }
    if(interior.length<5)continue;
    const canonical=stateLabels.find(label=>label.name===name);
    let best=null,score=-Infinity;
    for(const {col,row,halfWidth} of interior) {
      if(halfWidth<Math.max(1.15,name.length*.096))continue;
      const northSouth=Math.min(row+.5,rows-row-.5);
      let clear=Math.min(halfWidth*cellAspect,northSouth);
      for(const [x,y] of outside){
        const squared=((x-col)*cellAspect)**2+(y-row)**2;
        if(squared<clear*clear)clear=Math.sqrt(squared);
      }
      if(clear<.8)continue;
      const coord=[left+(col+.5)*dx,bottom+(row+.5)*dy];
      const centrality=canonical?Math.hypot((coord[0]-canonical.lon)*cellAspect/dx,(coord[1]-canonical.lat)/dy):0;
      const rank=clear+.10*Math.min(5,halfWidth)-.012*centrality;
      if(rank>score){score=rank;best=coord;}
    }
    if(best)result.push({name,coords:best});
  }
  return result;
}

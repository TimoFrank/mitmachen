// Separate nearby contacts just far enough to keep each one selectable.
// The fine connector preserves the actual projected position when a symbol moves.
export function positionLabels(markers,project,width,height,zoom=1,cityDetail=false) {
  const points=[], names=[], boxes=[], landmarks=[];
  for(const marker of markers){
    const pick=project(marker);
    const {obj,entry}=marker;
    const x=pick[0],y=pick[1];
    obj.hidden=x < -5||x > width+5||y < -5||y > height+5;
    if(entry.contextLabel&&!obj.hidden){
      const half=obj.offsetWidth/2;
      obj.hidden=zoom>1.7||x<half+13||x>width-half-13||y<30||y>height-47;
    }
    if(obj.hidden)continue;
    if(entry.pin){points.push({obj,x,y,entry});continue}
    if(entry.stateLabel||entry.cityLabel){names.push({obj,x,y,entry});continue}
    if(obj.classList.contains('neighbor-name')){
      const half=obj.offsetWidth/2;
      obj.style.left=Math.max(half+4,Math.min(width-half-4,x))+'px';
    }else obj.style.left=x+'px';
    obj.style.top=y+'px';
    obj.classList.toggle('flip-label',x>width-obj.offsetWidth-12);
    if(obj.classList.contains('city-location')||obj.dataset.gematikStandort)landmarks.push(obj);
  }
  // Closely spaced landmarks share only a few pixels at the regional scale.
  const landmarkBoxes=[];
  landmarks.sort((a,b)=>Number(b.classList.contains('picked'))-Number(a.classList.contains('picked')));
  for(const el of landmarks){
    const box=el.getBoundingClientRect();
    el.hidden=landmarkBoxes.some(other=>box.left<other.right+5&&box.right+5>other.left&&box.top<other.bottom+4&&box.bottom+4>other.top);
    if(!el.hidden)landmarkBoxes.push(box);
  }
  for(const {obj,x,y,entry} of names){
    const w=obj.offsetWidth,h=obj.offsetHeight;
    const offsets=[0,15,-15,30,-30,45,-45,60,-60];
    let px=x,py=y;
    for(const dy of offsets){
      px=Math.max(w/2+3,Math.min(width-w/2-3,x));py=y+dy;
      if(boxes.every(box=>Math.abs(px-box.x)>(w+box.w)/2+3||Math.abs(py-box.y)>(h+box.h)/2+2))break;
    }
    boxes.push({x:px,y:py,w,h});obj.style.left=px+'px';obj.style.top=py+'px';
    obj.style.setProperty('--callout',Math.max(0,Math.abs(y-py)-h/2)+'px');
    obj.classList.toggle('below-anchor',py>y);
  }
  const occupied=[];
  const regional=points.some(p=>p.obj.classList.contains('care-point'));
  if(regional&&landmarks.length){
    const origin=landmarks[0].parentElement.getBoundingClientRect();
    for(const el of landmarks.filter(el=>!el.hidden)){
      const b=el.getBoundingClientRect();
      boxes.push({x:b.left-origin.left+b.width/2,y:b.top-origin.top+b.height/2,w:b.width,h:b.height});
    }
  }
  for(const point of points){
    const {obj,x,y,entry}=point;
    const city=Boolean(entry.siteCaption),spacing=city?400:130;
    const attempts=city?Math.max(100,Math.min(900,points.length*9)):100;
    let px=x,py=y;
    for(let i=0;i<attempts;i++){
      const radius=i?(city?9:6.3)*Math.sqrt(i):0,angle=i*2.3999632297;
      px=x+radius*Math.cos(angle);py=y+radius*Math.sin(angle);
      if(px>4&&px<width-4&&py>4&&py<height-4&&(!regional||boxes.every(b=>Math.abs(b.x-px)>b.w/2+8||Math.abs(b.y-py)>b.h/2+8))&&occupied.every(pt=>(px-pt[0])**2+(py-pt[1])**2>spacing))break;
    }
    point.px=px;point.py=py;occupied.push([px,py]);obj.style.left=px+'px';obj.style.top=py+'px';
    const dx=x-px,dy=y-py;
    obj.style.setProperty('--lead',Math.hypot(dx,dy)+'px');
    obj.style.setProperty('--angle',Math.atan2(dy,dx)+'rad');
    obj.classList.toggle('bubble-left',px>width-155);
  }
  placeCareCaptions(points,boxes,occupied,width,height,cityDetail);
}

// Every contact keeps its own focusable map point. In the city overview only
// people sharing both the organization and its exact coordinates share a name.
function placeCareCaptions(points,boxes,occupied,width,height,detail){
  const cityPoints=points.filter(p=>p.entry.siteCaption);
  if(!cityPoints.length)return;
  const mode=detail?'person':'site',named=new Set();
  cityPoints.sort((a,b)=>a.entry.contactNumber-b.entry.contactNumber);
  for(const {obj,entry,px,py} of cityPoints){
    const site=entry.siteCaption,caption=obj.querySelector('.care-caption');
    const previousMode=obj.dataset.captionMode;
    obj.dataset.captionMode=mode;
    obj.dataset.captionVisible='false';
    if(!detail&&named.has(site))continue;
    const w=caption.offsetWidth,h=caption.offsetHeight;
    if(!w||!h)continue;
    const positions=[];
    if(previousMode===mode&&entry.captionPlacement)positions.push(entry.captionPlacement);
    // Try both sides at the same height first. Crowded or co-located points
    // may use a higher or lower row with a connector back to the real marker.
    for(const row of [0,-1,1,-2,2,-3,3,-4,4,-5,5]){
      for(const side of [1,-1])positions.push({row,side});
    }
    for(const placement of positions){
      const {row,side}=placement,cy=py+row*(h+6);
      const cx=px+side*(w/2+12);
      if(cx-w/2<5||cx+w/2>width-5||cy-h/2<4||cy+h/2>height-4)continue;
      if(boxes.some(b=>Math.abs(cx-b.x)<(b.w+w)/2+4&&Math.abs(cy-b.y)<(b.h+h)/2+3))continue;
      if(occupied.some(([x,y])=>Math.abs(cx-x)<w/2+7&&Math.abs(cy-y)<h/2+7))continue;
      obj.style.setProperty('--caption-x',cx-w/2-px+'px');
      obj.style.setProperty('--caption-y',cy-py+'px');
      const dx=side*12,dy=cy-py;
      obj.style.setProperty('--caption-lead',row?Math.hypot(dx,dy)+'px':'0px');
      obj.style.setProperty('--caption-angle',Math.atan2(dy,dx)+'rad');
      obj.dataset.captionVisible='true';entry.captionPlacement=placement;
      boxes.push({x:cx,y:cy,w,h});named.add(site);break;
    }
  }
}

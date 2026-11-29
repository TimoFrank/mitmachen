(() => {
  const model = window.contactModel;
  const filters = window.contactUIState;
  const params = new URLSearchParams(location.search);
  const embedded = window.parent !== window && params.get('embed') === '1' && params.get('channel') === 'contacts';
  const stateNames = model.getStates();
  const format = value => String(value || '').toLocaleLowerCase('de').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ß/g,'ss');
  const numberById = new Map();
  const ownerName = owner => owner?.displayName || '';
  let nextNumber = 1, available = [], sectors = model.getSectors([]), owners = [];
  let showOwnerFilter = true, scopeText = '';
  let rows=[], counts=new Map(), pins=new Map(), activeHover=null, lastGlow=null;
  let level='de', stateName='', cityName='', controls, entryId, currentOwner=null, initialized=false;
  const filterKinds=['state','sector','owner'];
  const choices=value=>[...new Set((Array.isArray(value)?value:value?[value]:[]).filter(Boolean))];
  for(const kind of filterKinds)filters[kind]=choices(filters[kind]);

  function filteredContacts(state,city) {
    const words=format(filters.query).trim().split(/\s+/).filter(Boolean);
    return available.filter(row=>{
      if(filters.sector.length&&!filters.sector.includes(row.sector))return false;
      if(filters.owner.length&&!(row.owners||[]).some(o=>filters.owner.includes(ownerName(o))))return false;
      if(filters.state.length&&!filters.state.includes(row.state))return false;
      if(state&&row.state!==state)return false;
      if(city&&row.city!==city)return false;
      if(!words.length) return true;
      const content=format([row.name,row.org,row.role,row.specialty,row.city,row.state,row.sector,row.owner,...(row.themes||[])].join(' '));
      return words.every(w=>content.includes(w));
    });
  }
  function recount() {
    const regional=filters.mode==='states'&&level!=='de';
    rows=filteredContacts(regional?stateName:'',regional&&level==='city'?cityName:'');
    if(filters.selectedId&&!rows.some(row=>row.id===filters.selectedId))filters.selectedId=null;
    if(activeHover&&!rows.some(row=>row.id===activeHover))activeHover=null;
    counts=new Map();
    for(const row of rows)counts.set(row.state,(counts.get(row.state)||0)+1);
  }
  function panel(){
    const selected=rows.find(row=>row.id===filters.selectedId)||null;
    window.syncContactPanel({rows,selected,filters,sectors,states:stateNames,owners,currentOwner,showOwnerFilter,
      counts:{total:available.length,mapped:rows.filter(r=>r.coords).length,scopeText},cityName,scope:filters.mode==='states'&&level!=='de'?(cityName||stateName):''});
  }
  function showHighlight(){
    const next=activeHover||filters.selectedId;
    if(lastGlow && lastGlow!==next)pins.get(lastGlow)?.classList.remove('lit');
    if(next)pins.get(next)?.classList.add('lit');
    lastGlow=next;
    window.highlightContact?.(next||null);
  }
  function hover(id){if(activeHover===id)return;activeHover=id;showHighlight()}
  function select(id,fromMap=false){
    activeHover=null;
    filters.selectedId=id&&(fromMap||id!==filters.selectedId)?id:null;
    panel();showHighlight();
    if(fromMap&&filters.selectedId)window.revealMappedContact(id);
  }
  function changed(){recount();panel();controls?.refresh();showHighlight()}
  function enter(next,name,city){
    if(level!==next||name!==stateName||city!==cityName){activeHover=null;filters.selectedId=null}
    level=next;stateName=name||'';cityName=city||'';
    recount();panel();
  }
  function update(changes){
    const priorMode=filters.mode;
    for(const [kind,value] of Object.entries(changes))filters[kind]=filterKinds.includes(kind)?choices(value):value;
    if(priorMode!==filters.mode){
      controls?.cancel();
      filters.selectedId=null;activeHover=null;
      if(filters.mode==='sectors'&&level!=='de'){controls.go('de');return}
      controls?.remember();
    }
    // A nationwide selection can span multiple states. Keep those contacts together
    // when the user widens the filter from within a regional or municipal view.
    if('state' in changes&&level!=='de'&&filters.mode==='states'&&filters.state.some(name=>name!==stateName)){
      controls.go('de');return;
    }
    changed();
  }
  function pin(add,row,site){
    if(!row.coords)return;
    const regional=filters.mode==='states',organization=row.org||row.organization||'';
    const n=numberById.get(row.id),label=[row.name,regional&&organization,row.sector,row.city].filter(Boolean).join(', ');
    const button=add({name:'',coords:row.coords,sub:label,pin:true,siteCaption:site,contactNumber:n},regional?'contact-point care-point':'contact-point',()=>select(row.id,true),regional?0:2.25);
    button.dataset.pointId=row.id;button.dataset.site=row.city;button.dataset.number=n;button.dataset.sector=row.sector;
    button.setAttribute('aria-label','Kontakt '+n+', '+label);
    button.style.setProperty('--pin',row.sectorColor);
    const dot=document.createElement('i'),tooltip=document.createElement('span');
    dot.className='pin-dot';tooltip.className='pin-bubble';tooltip.textContent=regional&&organization?row.name+' · '+organization:n+' · '+row.name;
    button.append(dot,tooltip);
    if(site){
      const caption=document.createElement('span'),leader=document.createElement('i');
      caption.className='care-caption';caption.setAttribute('aria-hidden','true');
      leader.className='care-caption-leader';leader.setAttribute('aria-hidden','true');
      const line=(name,value)=>{const el=document.createElement('span');el.className=name;el.textContent=value;caption.append(el)};
      line('care-name',row.name);
      if(organization)line('care-organization',organization);
      else caption.classList.add('person-only');
      if(site.rows.length>1){
        line('care-count',site.rows.length+' Kontakte');
        button.setAttribute('aria-description',site.rows.length+' Kontakte an diesem Standort. Jeder Kontakt hat einen eigenen Kartenpunkt.');
      }
      button.append(leader,caption);
    }
    button.onpointerenter=()=>hover(row.id);button.onpointerleave=()=>hover(null);
    button.onfocus=()=>hover(row.id);button.onblur=()=>hover(null);
    pins.set(row.id,button);
  }
  function annotate({addLabel:add,stateLabels,places,go,focusPoi,neighbors}){
    pins=new Map();lastGlow=null;
    if(level==='de'){
      for(const [name,coords] of [['Nordsee',[6.55,54.58]],['Ostsee',[12.9,54.83]]])add({name,coords},'sea-name',null);
      for(const [name,coords] of [['Niederlande',[5.78,52.21]],['Belgien',[4.9,50.72]],['Frankreich',[6.04,48.78]],['Polen',[15.7,52.12]],['Tschechien',[14.32,49.48]],['Österreich',[13.51,47.52]],['Schweiz',[7.86,46.94]],['Dänemark',[9.29,55.3]],['Luxemburg',[5.98,49.69]]])if(neighbors)add({name,coords},'neighbor-name',null);
    }
    if(filters.mode==='sectors'){for(const row of rows)pin(add,row);showHighlight();return}
    if(level==='de')for(const place of stateLabels){
      const n=counts.get(place.name)||0,desc=place.name+', '+n+(n===1?' Kontakt':' Kontakte')+', Bundesland öffnen';
      const obj=add({name:place.name,coords:[place.lon,place.lat],sub:desc,stateLabel:true},'land-name',()=>go('state',place.name),3);
      obj.dataset.state=place.name;obj.dataset.count=String(n);obj.setAttribute('aria-label',desc);
    }
    if(level==='state'){
      for(const place of places){
        const obj=add({name:place.name,coords:place.coords,sub:place.name+' öffnen',nav:true,cityLabel:true},'geo-city',()=>go('city',stateName,place.name),3);
        obj.dataset.city=place.name;
      }
      if(stateName==='Brandenburg')for(const [name,coords] of [['Uckermark',[13.82,53.27]],['Prignitz',[11.97,53.15]],['Fläming',[12.87,52.0]],['Spreewald',[13.94,51.89]]])add({name,coords},'district-name',null,1);
    }
    if(level==='city')for(const p of places.filter(p=>['markt','insel','bahnhof'].includes(p.id)))add(p,'city-location',()=>focusPoi(p.id),3);
    if(level==='city'){
      const sites=new Map();
      for(const row of rows){
        if(!row.coords)continue;
        const organization=row.org||row.organization;
        const key=JSON.stringify([row.coords[0],row.coords[1],organization?(row.organizationId||organization):row.id,organization||'']);
        if(!sites.has(key))sites.set(key,{rows:[]});
        sites.get(key).rows.push(row);
      }
      for(const site of sites.values())for(const row of site.rows)pin(add,row,site);
    }else if(level==='state')for(const row of rows)pin(add,row);
    if(level!=='de')showHighlight();
  }
  function replaceContacts(data) {
    // The host sends contacts in directory order, already scoped to the active user.
    // Keep the displayed numbers stable across filter changes and later snapshots.
    available = [];
    const seen = new Set(), byOwner = new Map();
    scopeText = '';
    if (data.contacts.length > 5_000) {
      scopeText = 'Die Karte unterstützt bis zu 5.000 Kontakte gleichzeitig.';
    } else {
      for (const value of data.contacts) {
        const row = model.fromHost(value);
        if (!row || seen.has(row.id)) continue;
        seen.add(row.id);
        if (!numberById.has(row.id)) numberById.set(row.id, nextNumber++);
        row.mapNumber = numberById.get(row.id);
        available.push(row);
        for (const owner of row.owners) {
          const name = ownerName(owner);
          if (!byOwner.has(name) || (!byOwner.get(name).avatarUrl && owner.avatarUrl)) byOwner.set(name, owner);
        }
      }
    }
    // Forgotten contacts must not remain in the frame after a permissions change.
    for (const id of numberById.keys()) if (!seen.has(id)) numberById.delete(id);
    currentOwner = model.owner(data.currentOwner);
    sectors = model.getSectors(available);
    owners = [...byOwner.values()];
    showOwnerFilter = data.showOwnerFilter !== false;
    if (!showOwnerFilter) filters.owner = [];
  }
  function post(type,extra={}){if(embedded)parent.postMessage({type,version:1,channel:'contacts',context:'contacts',...extra},location.origin)}
  function acknowledge(){
    if(!initialized||!entryId)return;
    const id=entryId;entryId=null;
    requestAnimationFrame(()=>requestAnimationFrame(()=>post('versorgungs-kompass-map-rendered',{entryRequestId:id})));
  }
  window.addEventListener('message',event=>{
    const data=event.data;
    if (!embedded || event.source !== parent || event.origin !== location.origin ||
        !data || data.version !== 1 || data.channel !== 'contacts' || (data.context ?? 'contacts') !== 'contacts') return;
    if (data.type === 'versorgungs-kompass-map-dismiss-preview') {
      if (filters.selectedId) select(null);
      return;
    }
    if (data.type !== 'versorgungs-kompass-map-data' || !Array.isArray(data.contacts)) return;
    replaceContacts(data);
    if (Number.isSafeInteger(data.entryRequestId) && data.entryRequestId > 0) entryId = data.entryRequestId;
    changed();
    acknowledge();
  });
  window.atlasWork={update,select,hover,openProfile(id){
    if(rows.some(row=>row.id===id)) post('versorgungs-kompass-open-detail',{id,realm:'contacts',entity:'contact'});
  }};
  window.workspaceLayer={enter,annotate,cityLocations(state,city){return filteredContacts(state,city).map(row=>row.coords).filter(Boolean)},connect(api){controls=api},
    ready(){
      if(initialized)return;
      initialized=true;
      delete document.documentElement.dataset.mapBooting;
      document.documentElement.dataset.mapReady='true';
      post('versorgungs-kompass-map-ready');
      acknowledge();
    }
  };
})();

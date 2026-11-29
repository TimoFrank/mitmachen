(() => {
  const byId = id => document.getElementById(id);
  const create = (tag, text, className) => {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  };
  function action(label, callback, className) {
    const button = create('button', label, className);
    button.type = 'button';
    button.addEventListener('click', callback);
    return button;
  }
  function icon(id) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
    const use = document.createElementNS(svg.namespaceURI,'use');
    svg.setAttribute('class','ico');
    svg.setAttribute('aria-hidden','true');
    use.setAttribute('href','#ic-'+id);
    svg.append(use);
    return svg;
  }
  const filtersInitial = {state:[],sector:[],query:'',mode:'sectors',selectedId:null,site:'',owner:[]};
  window.contactUIState ||= {...filtersInitial};
  let state = {level:'de',stateName:'Brandenburg',pitched:true,palette:'land',states:[],places:[]};
  let data = {rows:[],sectors:[],states:[],counts:{total:0,mapped:0},selected:null,filters:window.contactUIState};
  const update = changes => window.atlasWork?.update(changes);
  const select = id => window.atlasWork?.select(id);
  const mapCall = (method,...args) => window.atlasApi?.[method]?.(...args);
  const nameOf = value => typeof value === 'string' ? value : value.name;


  const ownerName = value => typeof value === 'string' ? value : value?.displayName || value?.name || value?.label || '';
  function rowOwners(row) {
    const declared=(row.owners||[]).filter(ownerName);
    const labels=row.ownerLabels?.length ? row.ownerLabels : String(row.owner||'').split(/[,;|]+/).map(x=>x.trim()).filter(Boolean);
    return [...declared,...labels.filter(label=>!declared.some(owner=>ownerName(owner)===label))];
  }
  function initials(name) {
    const words=String(name||'').replace(/^(?:(?:Prof|Dr)\.\s*)+/gi,'').trim().split(/\s+/);
    return ((words[0]?.[0]||'')+(words.length>1 ? words.at(-1)[0] : '')).toLocaleUpperCase('de');
  }
  function avatar(label, source, letters, className) {
    const wrap=create('span',letters||initials(label),className);
    wrap.setAttribute('aria-hidden','true');
    const candidate=String(source||'').trim();
    if(!candidate||/[\u0000-\u001f\u007f]/.test(candidate))return wrap;
    let url=candidate;
    if(!(/^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/]+={0,2}$/i.test(candidate)&&candidate.length<=3_000_000)){
      try{
        const parsed=new URL(candidate,window.parent===window?document.baseURI:window.parent.location.href);
        const local=['http:','blob:'].includes(parsed.protocol)&&parsed.origin===window.location.origin;
        if((parsed.protocol!=='https:'&&!local)||parsed.username||parsed.password)return wrap;
        url=parsed.href;
      }catch{return wrap}
    }
    const img=create('img');img.alt='';img.decoding='async';img.referrerPolicy='no-referrer';
    img.addEventListener('error',()=>{wrap.textContent=letters||initials(label)},{once:true});
    img.src=url;wrap.replaceChildren(img);
    return wrap;
  }
  const allFlags = new Map([...byId('stateFlagAssets').content.children].map(el=>[el.dataset.name,el]));
  function flag(name) {
    const wrap=create('span',undefined,'map-filter-state-flag');
    wrap.setAttribute('aria-hidden','true');
    const graphic=allFlags.get(name||'Deutschland');
    if(graphic) wrap.append(graphic.cloneNode(true));
    return wrap;
  }
  function sectorDot(name) {
    const dot=create('span',undefined,'map-filter-sector-dot');
    dot.setAttribute('aria-hidden','true');
    const color=data.sectors.find(v=>nameOf(v)===name)?.color||data.rows.find(r=>r.sector===name)?.sectorColor;
    if(color) dot.style.setProperty('--filter-sector-color',color);
    return dot;
  }
  let owners=[];
  function ownerPhoto(profile) {
    const url=String(profile?.avatarUrl||profile?.avatar_url||profile?.avatar||'').trim();
    // These bundled illustrations were also stored as versioned URLs in older demo data.
    const path=url.split(/[?#]/,1)[0];
    if(/(?:^|\/)demo-profile-(?:admin|editor|viewer)\.svg$/i.test(path))return '';
    return url;
  }
  function ownerAvatar(owner, className='map-filter-owner-avatar') {
    const name=ownerName(owner);
    const samePerson=o=>owner?.id&&o?.id?owner.id===o.id:ownerName(o)===name;
    const profiles=[owner,data.currentOwner,...owners].filter(o=>o&&typeof o==='object'&&samePerson(o));
    const parts=name.replace(/\([^)]*\)/g,'').trim().split(/\s+/).filter(Boolean);
    const letters=profiles.find(o=>o.initials)?.initials||(parts.length>1?parts[0][0]+parts.at(-1)[0]:parts[0]?.slice(0,2))||'OW';
    return avatar(name,profiles.map(ownerPhoto).find(Boolean),letters.toLocaleUpperCase('de'),className);
  }
  function filterIcon(kind,val) {
    if(kind==='state') return flag(val);
    if(val) return kind==='sector'?sectorDot(val):ownerAvatar(val);
    const symbol=icon(kind==='sector'?'grid':'users');
    symbol.classList.add('filter-group-icon');
    return symbol;
  }
  function filterCaption(kind,value,label=value||'Alle') {
    const caption=create('span',undefined,'map-filter-value');
    caption.append(filterIcon(kind,value),create('span',label,'map-filter-value__label'));
    return caption;
  }
  const filterDefinitions={sector:'Sektor',state:'Bundesland',owner:'Owner'};
  const pickers = new Map();
  function closePicker(picker,focus=false) {
    picker.root.classList.remove('is-open');picker.popup.hidden=true;
    picker.trigger.setAttribute('aria-expanded','false');
    if(focus)picker.trigger.focus({preventScroll:true});
  }
  function makePicker(kind) {
    const label=filterDefinitions[kind],id=kind+'Filter';
    const root=create('div',undefined,'map-filter-dropdown');
    const title=create('span',label,'map-filter-label');
    const trigger=action('',()=>openMenu(picker.popup.hidden),'map-filter-trigger');
    trigger.id=id;trigger.setAttribute('aria-haspopup','listbox');trigger.setAttribute('aria-expanded','false');trigger.setAttribute('aria-controls',id+'Menu');
    const popup=create('div',undefined,'map-filter-popup');popup.hidden=true;
    const menu=create('div',undefined,'map-filter-menu');menu.id=id+'Menu';
    menu.setAttribute('role','listbox');menu.setAttribute('aria-label',label);menu.setAttribute('aria-multiselectable','true');
    const footer=create('div',undefined,'filter-menu-footer');
    const count=create('span');count.setAttribute('aria-live','polite');
    const done=action('Fertig',()=>closePicker(picker,true));
    footer.append(count,done);popup.append(menu,footer);
    const picker={root,trigger,popup,menu,count,optionsKey:''};
    function openMenu(open) {
      for(const other of pickers.values())closePicker(other);
      if(!open)return;
      const rect=trigger.getBoundingClientRect();
      const below=document.documentElement.clientHeight-rect.bottom-14,above=rect.top-14;
      const upwards=below<235&&above>below;
      popup.classList.toggle('opens-up',upwards);
      popup.style.setProperty('--picker-room',Math.max(90,(upwards?above:below)-42)+'px');
      root.classList.add('is-open');popup.hidden=false;trigger.setAttribute('aria-expanded','true');
      const active=menu.querySelector('[aria-selected="true"]')||menu.firstElementChild;
      active?.focus({preventScroll:true});active?.scrollIntoView({block:'nearest'});
    }
    trigger.addEventListener('keydown',event=>{if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();openMenu(true)}});
    root.addEventListener('focusout',event=>{
      if(event.relatedTarget&&!root.contains(event.relatedTarget))closePicker(picker);
    });
    root.addEventListener('keydown',event=>{
      if(event.key==='Escape'&&!popup.hidden){event.preventDefault();closePicker(picker,true)}
    });
    menu.addEventListener('keydown',event=>{
      const items=[...menu.children],pos=items.indexOf(document.activeElement);
      if(event.key==='Tab'&&event.shiftKey){event.preventDefault();closePicker(picker,true);return}
      const destination={ArrowDown:(pos+1)%items.length,ArrowUp:(pos-1+items.length)%items.length,Home:0,End:items.length-1}[event.key];
      if(destination!==undefined){event.preventDefault();items[destination]?.focus();return}
      if(event.key.length===1&&event.key.trim()&&!event.metaKey&&!event.ctrlKey){
        const sequence=[...items.slice(pos+1),...items.slice(0,pos+1)];
        const hit=sequence.find(item=>item.getAttribute('aria-label').toLocaleLowerCase('de').startsWith(event.key.toLocaleLowerCase('de')));
        if(hit){event.preventDefault();hit.focus()}
      }
    });
    root.append(title,trigger,popup);pickers.set(kind,picker);return picker;
  }
  function drawPicker(kind,choices,values) {
    const picker=pickers.get(kind)||makePicker(kind);
    if(!picker.root.isConnected)byId('filterPickers').append(picker.root);
    const names=[...new Set([...choices,...values].filter(Boolean))];
    const portraits=kind==='owner'?[data.currentOwner,...owners].map(o=>[ownerName(o),o?.initials,ownerPhoto(o)]):null;
    const key=JSON.stringify([names,portraits]);
    if(key!==picker.optionsKey){
      picker.optionsKey=key;
      picker.menu.replaceChildren(...['',...names].map(name=>{
        const btn=action('',()=>{
          const current=data.filters[kind];
          const selected=name?(current.includes(name)?current.filter(item=>item!==name):[...current,name]):[];
          update({[kind]:selected});
        },'map-filter-option');
        btn.dataset.value=name;btn.setAttribute('role','option');btn.setAttribute('aria-label',name||'Alle');
        btn.tabIndex=-1;btn.append(filterCaption(kind,name));return btn;
      }));
    }
    const title=filterDefinitions[kind]+', '+(values.join(', ')||'Alle');
    picker.trigger.setAttribute('aria-label',title);picker.trigger.title=title;
    const grouped=values.length>1&&kind!=='state';
    const caption=grouped?filterCaption(kind,'',values.length+' gewählt'):filterCaption(kind,values[0]);
    if(values.length>1&&!grouped)caption.append(create('span','+'+(values.length-1),'extra-options'));
    picker.trigger.replaceChildren(caption);
    picker.root.classList.toggle('has-selection',values.length>0);
    for(const option of picker.menu.children){
      const checked=option.dataset.value?values.includes(option.dataset.value):!values.length;
      option.setAttribute('aria-selected',String(checked));option.classList.toggle('is-active',checked);
    }
    picker.count.textContent=values.length?values.length+' ausgewählt':'Alle';
  }
  document.addEventListener('click',event=>{
    for(const picker of pickers.values())if(!picker.root.contains(event.target))closePicker(picker);
  });
  function setPressed(id,value) { byId(id).setAttribute('aria-pressed',String(!!value)); }
  const cityNamesByState=new Map(),emptyCityList=[];
  const geoPickers=new Map();
  function closeGeoPicker(picker,returnFocus=false) {
    if(picker.menu.hidden)return;
    picker.menu.hidden=true;picker.trigger.setAttribute('aria-expanded','false');
    if(returnFocus)picker.trigger.focus({preventScroll:true});
  }
  function makeGeoPicker(select) {
    const root=select.parentElement,trigger=byId(select.id+'Trigger'),menu=byId(select.id+'Menu');
    const picker={root,trigger,menu,caption:trigger.querySelector('.level-caption')};
    const isState=select.id==='stateNav';
    const search=isState?null:create('input',undefined,'municipality-search');
    const list=isState?menu:create('div',undefined,'municipality-results');
    let cities=[],matches=[],shown=0;
    const pageSize=60;
    const fold=text=>text.toLocaleLowerCase('de').replace(/ä/g,'ae').replace(/ö/g,'oe').replace(/ü/g,'ue').replace(/ß/g,'ss').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
    const plain=text=>fold(text).replace(/ae/g,'a').replace(/oe/g,'o').replace(/ue/g,'u');
    function cityOption(value,label){
      const option=create('button',undefined,'level-option');
      option.type='button';option.tabIndex=-1;option.dataset.value=value;
      option.setAttribute('role','option');option.setAttribute('aria-selected',String(value===select.value));
      option.append(icon('pin'),create('span',label));return option;
    }
    function moreCities(){
      const end=Math.min(shown+pageSize,matches.length);
      const fragment=document.createDocumentFragment();
      while(shown<end){const entry=matches[shown++];fragment.append(cityOption(entry.key,entry.label));}
      list.append(fragment);
    }
    function findCities(){
      const query=plain(search.value.trim());
      const tokens=query.split(/\s+/);
      matches=query?cities.filter(c=>tokens.every(token=>c.search.includes(token))):cities;
      if(query)matches.sort((a,b)=>Number(b.search.startsWith(query))-Number(a.search.startsWith(query)));
      shown=0;list.scrollTop=0;list.replaceChildren();
      if(!query)list.append(cityOption('','Alle Gemeinden'));
      if(!matches.length)list.append(create('p','Keine Gemeinde gefunden.','municipality-empty'));
      moreCities();
    }
    if(search){
      menu.setAttribute('role','dialog');trigger.setAttribute('aria-haspopup','dialog');
      search.type='search';search.placeholder='Gemeinde suchen';search.setAttribute('aria-label','Gemeinde suchen');
      search.autocomplete='off';list.id='cityNavResults';list.setAttribute('role','listbox');
      list.setAttribute('aria-label','Gemeinden');search.setAttribute('aria-controls',list.id);
      menu.append(search,list);search.addEventListener('input',findCities);
      list.addEventListener('scroll',()=>{if(shown<matches.length&&list.scrollTop+list.clientHeight>=list.scrollHeight-45)moreCities()});
      picker.setCities=(records,selectedId,selectedName)=>{
        const changed=picker.records!==records;
        if(changed){
          cities=records.map(r=>{
            const name=typeof r==='string'?r:r.name;
            const key=typeof r==='string'?r:r.key||r.id||r.name;
            const label=typeof r==='string'?r:r.label||r.name;
            return {name,key,label,id:r.id,search:plain([label,r.officialName,r.district].filter(Boolean).join(' '))};
          });
          select.replaceChildren(new Option('Alle Gemeinden',''),...cities.map(c=>new Option(c.label,c.key)));
          picker.records=records;
        }
        const active=cities.find(c=>c.id&&c.id===selectedId)||cities.find(c=>c.key===selectedId||c.key===selectedName||c.name===selectedName);
        const key=active?.key||'',caption=active?.name||selectedName||'Gemeinde wählen';
        const selectionChanged=select.value!==key;
        select.value=key;picker.caption.textContent=caption;trigger.title=active?.label||caption;
        trigger.setAttribute('aria-label',active?'Gemeinde wählen, '+active.label:'Gemeinde wählen');
        root.classList.toggle('is-current',Boolean(active));
        root.classList.toggle('is-prompt',!active);
        if(!menu.hidden&&(changed||selectionChanged))findCities();
      };
    }
    function open() {
      for(const other of geoPickers.values())if(other!==picker)closeGeoPicker(other);
      for(const other of pickers.values())closePicker(other);
      const rect=trigger.getBoundingClientRect(),width=Math.min(isState?245:310,document.documentElement.clientWidth-20);
      const left=Math.max(10,Math.min(rect.left,document.documentElement.clientWidth-width-10));
      menu.style.setProperty('--menu-shift',(left-root.getBoundingClientRect().left)+'px');
      menu.style.setProperty('--menu-room',Math.max(80,document.documentElement.clientHeight-rect.bottom-18)+'px');
      menu.hidden=false;trigger.setAttribute('aria-expanded','true');
      if(search){search.value='';findCities();search.focus({preventScroll:true});return;}
      const current=menu.querySelector('[aria-selected="true"]')||menu.firstElementChild;
      current?.focus({preventScroll:true});current?.scrollIntoView({block:'nearest'});
    }
    trigger.addEventListener('click',()=>menu.hidden?open():closeGeoPicker(picker,true));
    trigger.addEventListener('keydown',event=>{
      if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();open();}
    });
    select.addEventListener('mousedown',event=>event.preventDefault());
    select.addEventListener('click',event=>{event.preventDefault();trigger.click();});
    root.addEventListener('focusout',event=>{
      if(event.relatedTarget&&!root.contains(event.relatedTarget))closeGeoPicker(picker);
    });
    menu.addEventListener('click',event=>{
      const item=event.target.closest('[role="option"]');
      if(!item||!menu.contains(item))return;
      select.value=item.dataset.value;closeGeoPicker(picker,true);
      select.dispatchEvent(new Event('change',{bubbles:true}));
    });
    let prefix='',lastType=0;
    menu.addEventListener('keydown',event=>{
      if(event.key==='Escape'){
        event.preventDefault();event.stopPropagation();closeGeoPicker(picker,true);return;
      }
      if(event.key==='Tab'){closeGeoPicker(picker,true);return;}
      if(event.target===search){
        if(event.key==='ArrowDown'||event.key==='Enter'){
          const current=search.value.trim()?list.querySelector('[role="option"]'):list.querySelector('[aria-selected="true"]')||list.querySelector('[role="option"]');
          event.preventDefault();if(event.key==='Enter')current?.click();else current?.focus();
        }
        return;
      }
      if(search&&event.key==='ArrowDown'&&document.activeElement===list.lastElementChild&&shown<matches.length)moreCities();
      if(search&&event.key==='End')while(shown<matches.length)moreCities();
      const options=[...list.querySelectorAll('[role="option"]')],index=options.indexOf(document.activeElement);
      if(search&&event.key==='ArrowUp'&&index===0){event.preventDefault();search.focus();return;}
      if(search&&event.key.length===1&&event.key.trim()&&!event.ctrlKey&&!event.metaKey&&!event.altKey){
        event.preventDefault();search.focus();search.value+=event.key;findCities();return;
      }
      const next={Home:0,End:options.length-1,ArrowDown:(index+1)%options.length,ArrowUp:(index-1+options.length)%options.length}[event.key];
      if(next!==undefined){event.preventDefault();options[next]?.focus();return;}
      if(event.key.length!==1||!event.key.trim()||event.altKey||event.ctrlKey||event.metaKey)return;
      event.preventDefault();
      const key=event.key.toLocaleLowerCase('de'),now=performance.now();
      prefix=now-lastType>700||prefix===key?key:prefix+key;lastType=now;
      const ordered=[...options.slice(index+1),...options.slice(0,index+1)];
      ordered.find(option=>option.textContent.trim().toLocaleLowerCase('de').startsWith(prefix))?.focus();
    });
    picker.renderOptions=(values,resetLabel)=>{
      menu.replaceChildren(...['',...values].map(value=>{
        const option=create('button',undefined,'level-option');option.type='button';option.tabIndex=-1;option.dataset.value=value;
        option.setAttribute('role','option');option.setAttribute('aria-label',value||resetLabel);option.setAttribute('aria-selected','false');
        option.append(isState?flag(value):icon('pin'),create('span',value||resetLabel));
        return option;
      }));
    };
    geoPickers.set(select.id,picker);return picker;
  }
  document.addEventListener('pointerdown',event=>{
    for(const picker of geoPickers.values())if(!picker.root.contains(event.target))closeGeoPicker(picker);
  });
  function fillGeoPicker(select,names,selected,prompt,resetLabel) {
    const picker=geoPickers.get(select.id)||makeGeoPicker(select);
    const values=[...new Set(names.filter(Boolean))].sort((a,b)=>a.localeCompare(b,'de'));
    if(selected&&!values.includes(selected))values.push(selected);
    const first=selected?resetLabel:prompt;
    const signature=JSON.stringify([first,values]);
    if(select.dataset.entries!==signature){
      select.replaceChildren(new Option(first,''),...values.map(name=>new Option(name,name)));
      picker.renderOptions(values,resetLabel);
      select.dataset.entries=signature;
    }
    select.value=selected||'';
    const caption=selected||prompt;
    picker.caption.textContent=caption;picker.trigger.title=caption;
    picker.trigger.setAttribute('aria-label', selected ? prompt+', '+selected : prompt);
    const active=picker.menu.children[select.selectedIndex];
    if(active!==picker.active){
      picker.active?.setAttribute('aria-selected','false');
      active?.setAttribute('aria-selected','true');picker.active=active;
    }
    select.parentElement.classList.toggle('is-prompt',!selected);
    select.parentElement.classList.toggle('is-current',Boolean(selected));
  }
  function drawGeo() {
    const geographic=data.filters.mode==='states', national=state.level==='de', regional=state.level==='state';
    const stateName=national?'':state.stateName||'', cityName=state.level==='city'?state.cityName||'':'';
    byId('geoCrumb').hidden=!geographic;
    byId('geoHeading').textContent=cityName||stateName||'Deutschland';
    const country=byId('geoCountry');
    country.disabled=national;country.title=national?'Deutschland':'Zur Deutschlandansicht';
    const states=(state.states?.length?state.states:data.states||[]).map(nameOf);
    fillGeoPicker(byId('stateNav'),states,stateName,'Bundesland wählen','Alle Bundesländer');
    const flagBox=byId('geoStateFlag');
    if(flagBox.dataset.value!==stateName){
      flagBox.replaceChildren(flag(stateName));flagBox.dataset.value=stateName;
    }
    if(regional&&stateName&&!Array.isArray(state.municipalities)){
      const available=(state.places||[]).filter(place=>place?.nav).map(place=>place.name);
      cityNamesByState.set(stateName,available);
    }
    const destinations=stateName&&Array.isArray(state.municipalities)?state.municipalities:cityNamesByState.get(stateName)||emptyCityList;
    const cityPicker=geoPickers.get('cityNav')||makeGeoPicker(byId('cityNav'));
    cityPicker.setCities(destinations,cityName?state.cityId:'',cityName);
    const hasCities=geographic&&!national&&(Boolean(cityName)||destinations.length>0);
    byId('citySeparator').hidden=!hasCities;byId('cityPicker').hidden=!hasCities;
    if(!geographic)closeGeoPicker(geoPickers.get('stateNav'));
    if(!hasCities)closeGeoPicker(geoPickers.get('cityNav'));
    byId('paletteBlock').hidden=!regional;
    byId('nationalPaletteBlock').hidden=!national||!geographic;
    setPressed('statePaletteNatural',state.statePalette!=='muted');
    setPressed('statePaletteMuted',state.statePalette==='muted');
    setPressed('viewTilt',state.pitched);setPressed('viewFlat',!state.pitched);
    setPressed('landTone',state.palette!=='blue');setPressed('blueTone',state.palette==='blue');
    byId('mapStage').dataset.level=state.level;
    const chips=byId('mapFilterChips');chips.replaceChildren();
    for(const kind of ['state','sector','owner']){
      const values=data.filters[kind];
      if(!values.length)continue;
      const title=filterDefinitions[kind]+' zurücksetzen ('+values.join(', ')+')';
      const remove=action('',()=>update({[kind]:[]}));
      remove.title=title;remove.setAttribute('aria-label',title);
      const label=values.length===1?values[0]:values.length+' '+({state:'Bundesländer',sector:'Sektoren',owner:'Owner'})[kind];
      const symbolValue=values.length===1||kind==='state'?values[0]:'';
      remove.append(filterIcon(kind,symbolValue),create('span',label),icon('close'));chips.append(remove);
    }
    byId('geoToolbar').hidden=!geographic&&!chips.childElementCount;
  }
  function refreshLegend() {
    const legend=byId('mapLegend'), national=state.level==='de';
    const mode=data.filters.mode==='states'?'states':'sectors';
    const wasOpen=legend.dataset.mode===mode?legend.querySelector('details')?.open:byId('mapStage').clientWidth>=600 && byId('mapStage').clientHeight>=550;
    legend.dataset.mode=mode;
    const regionalContacts=mode==='states'&&!national;
    legend.hidden=regionalContacts&&!data.rows.some(row=>row.coords);
    if(legend.hidden){legend.replaceChildren();return}
    if(mode==='states'&&national) {
      const details=create('details');details.open=Boolean(wasOpen);
      details.append(create('summary','Kartenlegende'));
      const list=create('div',undefined,'geography-legend');
      for(const [name,kind] of [['Bundesländer','states'],['Landesgrenze','border'],['Wald','forest'],['Gewässer','water'],['Hauptstraße','road']]){
        const item=create('span'),swatch=create('i',undefined,kind);swatch.setAttribute('aria-hidden','true');
        item.append(swatch,document.createTextNode(name));list.append(item);
      }
      details.append(list);legend.replaceChildren(details);
      return;
    }
    const colors=new Map();
    for(const person of data.rows)if(person.sector&&(!regionalContacts||person.coords)&&!colors.has(person.sector))colors.set(person.sector,person.sectorColor||'#4e7286');
    const details=create('details');details.open=Boolean(wasOpen);
    details.append(create('summary',regionalContacts?'Kontaktstandorte':'Sektorenlegende'));
    const list=create('div',undefined,'legend-lines');
    for(const [title,color] of colors){
      const item=create('span'),dot=create('i',undefined,'legend-dot');dot.style.setProperty('--sector',color);
      item.append(dot,document.createTextNode(title));list.append(item);
    }
    details.append(colors.size?list:create('span','Keine Sektoren in dieser Auswahl.','legend-foot'));legend.replaceChildren(details);
  }
  function contactRow(row, selectedId) {
    const button=action('',()=>select(row.id),'item contact-row');
    button.dataset.contactId=row.id;button.dataset.mapContactId=row.id;
    button.setAttribute('aria-expanded',String(row.id===selectedId));
    button.setAttribute('aria-pressed',String(row.id===selectedId));
    const copy=create('span',undefined,'item-copy');
    copy.append(create('span',row.name,'t'),create('span',row.org||row.organization||'Organisation nicht dokumentiert','m'));
    const chevron=icon('caret');chevron.classList.add('item-chevron');
    button.append(avatar(row.name,row.image,row.initials,'item-avatar'),copy,chevron);
    return button;
  }
  const selectionBar=byId('selectedContact');
  let disclosedPerson=null;
  function showSelected(person,current) {
    if(!person||!current){
      selectionBar.remove();selectionBar.hidden=true;disclosedPerson=null;
      return;
    }
    if(person===disclosedPerson&&selectionBar.previousElementSibling===current)return;
    const facts=create('dl',undefined,'contact-facts');
    function field(label,value){
      const entry=create('dd');
      entry.append(value);
      facts.append(create('dt',label),entry);
    }
    const locality=[person.postalCode,person.city].filter(Boolean).join(' ');
    const where=[locality,person.state!==person.city&&person.state].filter(Boolean).join(', ');
    field('Ort',where||'Nicht angegeben');
    if(person.sector){
      const sector=create('span',undefined,'selected-sector');
      const marker=create('i',undefined,'contact-sector-marker');
      marker.setAttribute('aria-hidden','true');
      marker.style.setProperty('--pin',person.sectorColor||'#526782');
      sector.append(marker,document.createTextNode(person.sector));
      field('Sektor',sector);
    }else field('Sektor','Nicht angegeben');
    const assigned=rowOwners(person);
    if(assigned.length){
      const names=create('ul',undefined,'assigned-owners');
      for(const owner of assigned){
        const item=create('li');
        item.append(ownerAvatar(owner,'assigned-owner-avatar'),create('span',ownerName(owner)));
        names.append(item);
      }
      field('Owner',names);
    }else field('Owner','Kein Owner zugeordnet');
    const open=action('Kontaktprofil öffnen',()=>window.atlasWork?.openProfile(person.id),'profile-button');
    open.append(icon('go'));
    selectionBar.hidden=false;
    selectionBar.setAttribute('aria-label','Kontaktdetails für '+person.name);
    selectionBar.replaceChildren(facts);
    const mapHint=person.mapHint||(person.locationSource==='organization'?'Der Kartenpunkt zeigt den Standort der Organisation.':'');
    if(mapHint)selectionBar.append(create('p',mapHint,'position-hint'));
    selectionBar.append(open);
    current.after(selectionBar);
    disclosedPerson=person;
  }
  function siteName(site, rows) {
    const value=String(site).trim();
    if(value && !/^(?:org(?:anization)?[:_-]|site[:_-]|demo-|[-+]?\d+(?:\.\d+)?\s*,\s*[-+]?\d)/i.test(value)) return value;
    const cities=[...new Set(rows.map(row=>row.city).filter(Boolean))];
    const organizations=[...new Set(rows.map(row=>row.org||row.organization).filter(Boolean))];
    return [organizations.length===1?organizations[0]:'',cities.join(', ')].filter(Boolean).join(', ') || 'Ausgewählter Kartenpunkt';
  }
  let lastListKey='',lastRows=null,selectedKey=null,highlightedId=null;
  let rowButtons=new Map();
  window.highlightContact=id=>{
    if(id===highlightedId)return;
    rowButtons.get(highlightedId)?.classList.remove('item-map-hover');
    highlightedId=id||null;rowButtons.get(highlightedId)?.classList.add('item-map-hover');
  };
  const list=byId('contactRows');
  let pointer=null,keyboardRow=null,lastHover=null,scrollFrame=0;
  function sendHover(row) {
    const id=row?.dataset.contactId||null;
    if(id!==lastHover){lastHover=id;window.atlasWork?.hover?.(id)}
  }
  const rowFor=el=>el?.closest?.('#selectedContact')?selectionBar.previousElementSibling:el?.closest?.('[data-contact-id]');
  list.addEventListener('pointermove',ev=>{
    if(ev.pointerType==='touch')return;
    pointer={x:ev.clientX,y:ev.clientY};sendHover(rowFor(ev.target));
  });
  list.addEventListener('pointerover',ev=>{
    if(ev.pointerType==='touch')return;
    pointer={x:ev.clientX,y:ev.clientY};sendHover(rowFor(ev.target));
  });
  list.addEventListener('pointerleave',()=>{pointer=null;sendHover(keyboardRow)});
  list.addEventListener('focusin',ev=>{keyboardRow=rowFor(ev.target);sendHover(keyboardRow)});
  list.addEventListener('focusout',ev=>{keyboardRow=rowFor(ev.relatedTarget);sendHover(keyboardRow)});
  list.addEventListener('scroll',()=>{
    if(!pointer||scrollFrame)return;
    scrollFrame=requestAnimationFrame(()=>{
      scrollFrame=0;
      if(pointer){const el=document.elementFromPoint(pointer.x,pointer.y);sendHover(list.contains(el)?rowFor(el):null)}
    });
  },{passive:true});
  function drawContacts() {
    const {rows,filters,selected,counts}=data;
    const stateNames=(data.states?.length?data.states:state.states)||[];
    owners=data.owners||[];
    if(!data.owners){
      const byName=new Map();for(const row of rows)for(const owner of rowOwners(row))byName.set(ownerName(owner),owner);
      owners=[...byName.values()].sort((a,b)=>ownerName(a).localeCompare(ownerName(b),'de'));
    }
    const signedIn=ownerName(data.currentOwner);
    owners=[...owners].sort((a,b)=>Number(ownerName(b)===signedIn)-Number(ownerName(a)===signedIn)||ownerName(a).localeCompare(ownerName(b),'de'));
    drawPicker('sector',(data.sectors||[]).map(nameOf),filters.sector);
    drawPicker('state',stateNames.map(nameOf),filters.state);
    drawPicker('owner',owners.map(ownerName),filters.owner);
    const showOwners=Boolean(owners.length)&&data.showOwnerFilter!==false;
    pickers.get('owner').root.hidden=!showOwners;
    byId('filterPickers').classList.toggle('has-owner-filter',showOwners);
    if(byId('contactSearch').value!==(filters.query||''))byId('contactSearch').value=filters.query||'';
    setPressed('modeSectors',filters.mode!=='states');setPressed('modeStates',filters.mode==='states');
    byId('panelCount').textContent=rows.length+' / '+(counts?.total??rows.length);
    const mapped=Number.isFinite(counts?.mapped)?counts.mapped:rows.filter(r=>r.coords).length;
    const isFiltered=Boolean(filters.query||filters.state.length||filters.sector.length||filters.owner.length||filters.site);
    byId('filterSummary').textContent=counts?.scopeText||rows.length+' Treffer'+(data.scope?' in '+data.scope:'')+', '+mapped+' mit Standort';
    byId('clearFilters').hidden=!isFiltered;
    byId('filterNote').hidden=!counts?.scopeText&&!data.scope&&!isFiltered;
    const siteBox=byId('siteChip');siteBox.hidden=!filters.site;
    if(filters.site) {
      const label=filters.siteLabel||siteName(filters.site,rows);
      const btn=action(label,()=>update({site:''}));
      btn.setAttribute('aria-label','Standortauswahl aufheben, '+label);
      btn.title=btn.getAttribute('aria-label');btn.append(icon('close'));siteBox.replaceChildren(btn);
    } else siteBox.replaceChildren();
    const id=selected?.id??filters.selectedId;
    const listKey=JSON.stringify(rows.map(r=>r.id)),selectionChanged=selectedKey!==id;
    if(lastRows!==rows) {
      const previous=list.contains(document.activeElement)?document.activeElement.dataset.contactId:null;
      const top=list.scrollTop;
      rowButtons=new Map(rows.map(row=>[row.id,contactRow(row,id)]));
      list.replaceChildren(...rowButtons.values());
      if(!rows.length)list.append(create('div','Keine Kontakte im aktuellen Kartenfilter.','list-empty'));
      list.scrollTop=listKey!==lastListKey?0:top;
      lastRows=rows;lastListKey=listKey;
      rowButtons.get(highlightedId)?.classList.add('item-map-hover');
      if(previous)rowButtons.get(previous)?.focus({preventScroll:true});
    }
    const previous=rowButtons.get(selectedKey),current=rowButtons.get(id);
    if(previous&&previous!==current){
      previous.classList.remove('item-active');previous.setAttribute('aria-pressed','false');
      previous.setAttribute('aria-expanded','false');previous.removeAttribute('aria-controls');
    }
    if(current){
      current.classList.add('item-active');current.setAttribute('aria-pressed','true');
      current.setAttribute('aria-expanded','true');current.setAttribute('aria-controls',selectionBar.id);
    }
    showSelected(selected,current);
    if(current&&selectionChanged){
      const r=current.getBoundingClientRect(),v=list.getBoundingClientRect();
      const bottom=selectionBar.hidden?r.bottom:selectionBar.getBoundingClientRect().bottom;
      if(r.top<v.top||bottom-r.top>v.height)list.scrollTop+=r.top-v.top;
      else if(bottom>v.bottom)list.scrollTop+=bottom-v.bottom;
    }
    selectedKey=id;drawGeo();refreshLegend();
  }
  window.syncShell=next=>{state={...state,...next};drawGeo();refreshLegend()};
  window.syncContactPanel=next=>{
    data={...data,...next,filters:{...filtersInitial,...(next.filters||window.contactUIState)}};
    for(const kind of Object.keys(filterDefinitions)){
      const value=data.filters[kind];
      if(!Array.isArray(value))data.filters[kind]=value?[value]:[];
    }
    drawContacts();
  };
  byId('contactSearch').addEventListener('input',ev=>update({query:ev.target.value}));
  byId('clearFilters').onclick=()=>update({state:'',sector:'',owner:'',site:'',query:'',selectedId:null});
  byId('modeSectors').onclick=()=>update({mode:'sectors'});byId('modeStates').onclick=()=>update({mode:'states'});
  byId('geoCountry').onclick=()=>mapCall('go','de');
  byId('stateNav').addEventListener('change',event=>{
    const chosen=event.target.value;
    if(chosen)mapCall('go','state',chosen);else mapCall('go','de');
  });
  byId('cityNav').addEventListener('change',event=>{
    const chosen=event.target.value;
    if(chosen)mapCall('go','city',state.stateName,chosen);else mapCall('go','state',state.stateName);
  });
  byId('viewTilt').onclick=()=>mapCall('tilt',true);byId('viewFlat').onclick=()=>mapCall('tilt',false);
  byId('statePaletteNatural').onclick=()=>mapCall('statePalette','natural');
  byId('statePaletteMuted').onclick=()=>mapCall('statePalette','muted');
  byId('landTone').onclick=()=>mapCall('palette','land');byId('blueTone').onclick=()=>mapCall('palette','blue');
  byId('zoomIn').onclick=()=>mapCall('zoom',1);byId('zoomOut').onclick=()=>mapCall('zoom',-1);byId('resetView').onclick=()=>mapCall('reset');
  const settings=byId('settingsPop'),settingsButton=byId('mapSettings');
  function menu(open) {settings.hidden=!open;settingsButton.setAttribute('aria-expanded',String(open));}
  settingsButton.onclick=()=>menu(settings.hidden);
  document.addEventListener('click',e=>{if(!settings.hidden&&!settings.contains(e.target)&&!settingsButton.contains(e.target))menu(false)});
  byId('sourcesButton').onclick=()=>{menu(false);byId('sourceDialog').showModal()};
  byId('closeSources').onclick=()=>byId('sourceDialog').close();
  byId('sourceDialog').addEventListener('close',()=>settingsButton.focus());
  const embedded=document.documentElement.classList.contains('embedded-host');
  function focusSearch() {
    if(embedded) {
      try {
        const hostSearch=window.parent.document.getElementById('search');
        if(hostSearch){hostSearch.focus();return}
      } catch {}
    }
    setContacts(true);
    byId(embedded?'sectorFilter':'contactSearch').focus();
  }
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&!settings.hidden){menu(false);settingsButton.focus()}
    if(e.key==='/'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.target.closest('input,select,textarea,[contenteditable="true"]')&&!byId('sourceDialog').open){
      e.preventDefault();focusSearch();
    }
  });
  const contactToggle=byId('toggleContacts');
  function setContacts(show) {
    document.documentElement.classList.toggle('hide-contacts',!show);
    const caption=show?'Kontakte ausblenden':'Kontakte anzeigen';
    contactToggle.querySelector('span').textContent=caption;
    contactToggle.setAttribute('aria-expanded',String(show));
    for(const picker of pickers.values())if(!picker.popup.hidden)closePicker(picker);
  }
  contactToggle.onclick=()=>setContacts(document.documentElement.classList.contains('hide-contacts'));
  window.revealMappedContact=id=>{
    setContacts(true);
    const current=rowButtons.get(id);
    if(!current)return;
    const rect=current.getBoundingClientRect(),view=list.getBoundingClientRect();
    const detail=selectionBar.getBoundingClientRect();
    const spaceAbove=Math.max(0,(view.height-(detail.bottom-rect.top))/2);
    list.scrollTop+=rect.top-view.top-spaceAbove;
    current.focus({preventScroll:true});
  };
  byId('panelSkip').onclick=event=>{event.preventDefault();setContacts(true);byId('sectorFilter').focus()};
  function enterOverview() {
    setContacts(false);menu(false);
    pointer=null;keyboardRow=null;lastHover=null;
    window.atlasWork?.hover(null);
    update({selectedId:null});
    list.scrollTop=0;
    mapCall('overview');
  }
  if(embedded){
    const hostShell=window.frameElement?.closest('.app-shell');
    if(hostShell){
      let previous=hostShell.dataset.activeView;
      new MutationObserver(()=>{
        const next=hostShell.dataset.activeView;
        if(next==='map'&&previous&&previous!=='map')enterOverview();
        previous=next;
      }).observe(hostShell,{attributes:true,attributeFilter:['data-active-view']});
    }
  }else{
    window.addEventListener('pageshow',event=>{if(event.persisted)enterOverview()});
  }
  drawGeo();drawContacts();
})();

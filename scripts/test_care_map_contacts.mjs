import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const scripts = ['data/sector-registry.js', 'map/data/state-labels.js', 'map/atlas/contact-model.js', 'map/atlas/workspace-layer.js']
  .map(file => readFileSync(new URL('../frontend/' + file, import.meta.url), 'utf8'));

function atlas(search = '?embed=1&channel=contacts') {
  const location = new URL('https://kompass.example/atlas/' + search);
  const events = [], dataset = {mapBooting: 'true'};
  const parent = {postMessage(message, origin) { events.push({message, origin}); }};
  let receive, panel;
  const window = {
    parent, location, contactUIState: {mode: 'sectors'}, addEventListener(type, listener) { if (type === 'message') receive = listener; },
    syncContactPanel(next) { panel = next; }, revealMappedContact() {}
  };
  const context = vm.createContext({window, parent, location, URL, URLSearchParams, document: {documentElement: {dataset}}, requestAnimationFrame: cb => cb()});
  for (const script of scripts) vm.runInContext(script, context);
  return {
    window, events, dataset, panel: () => panel,
    send(contacts, payload = {}, headers = {}) {
      receive({origin: location.origin, source: parent, data: {type: 'versorgungs-kompass-map-data', channel: 'contacts', version: 1, contacts, ...payload}, ...headers});
    }
  };
}

test('der Atlas quittiert die geladene Szene einmal und akzeptiert nur das eigene Kontaktfenster', () => {
  const app = atlas();
  const item = {id: '2f76825c-421e-4a97-98e0-5b15d92ead28', name: 'Beispiel'};
  app.send([item], {}, {origin: 'https://fremd.example'});
  app.send([item], {}, {source: {}});
  app.send([item], {context: 'politics'});
  app.send([item], {channel: 'stakeholders'});
  app.send([item], {version: 2});
  assert.equal(app.panel(), undefined);
  app.send([item], {entryRequestId: 19});
  assert.equal(app.dataset.mapReady, undefined);
  assert.equal(app.events.length, 0);
  app.window.workspaceLayer.ready();
  app.window.workspaceLayer.ready();
  assert.equal(app.dataset.mapReady, 'true');
  assert.equal(app.dataset.mapBooting, undefined);
  assert.deepEqual(app.events.map(e => e.message.type), ['versorgungs-kompass-map-ready', 'versorgungs-kompass-map-rendered']);
  assert.equal(app.events[1].message.entryRequestId, 19);
  app.window.atlasWork.openProfile('unknown');
  app.window.atlasWork.openProfile(item.id);
  assert.equal(app.events.length, 3);
  assert.equal(app.events[2].message.id, item.id);
  assert.equal(app.events[2].message.realm, 'contacts');
  assert.equal(app.events[2].origin, 'https://kompass.example');
  const standalone = atlas('');
  standalone.send([item]);
  standalone.window.workspaceLayer.enter('de');
  assert.equal(standalone.panel().rows.length, 0);
});

test('Projektsektoren, Standort, Mehrfachowner, Bilder und geschützte Kontakte', () => {
  const app = atlas();
  const base = {id: 'profile.2', name: 'Zwei', category: 'Therapie', longitude: '11.57', latitude: 48.14, organizationId: 'org:1',
    owners: [{id:'user-a', display_name:'A', avatar_url:'/public/demo-profile-admin.svg?v=2026'}, {id:'user-b', label:'B'}],
    ownerId:'user-b', ownerAvatar:'https://kompass.example/assets/profile.png', ownerLabels:['C'], owner:'A, C',
    image:'data:image/jpeg;base64,Zm9v', email:'hidden@example.test', sources:['secret'], note:'secret'};
  const model = app.window.contactModel;
  const row = model.fromHost(base);
  assert.equal(row.organizationId, 'org:1');
  assert.deepEqual([...row.coords], [11.57,48.14]);
  assert.equal(row.sector, 'Physio / Heilmittel');
  assert.equal(row.sectorColor, '#0f766e');
  assert.deepEqual(Array.from(row.owners,o=>o.displayName), ['A','B','C']);
  assert.deepEqual(Array.from(row.owners,o=>o.avatarUrl), ['',base.ownerAvatar,'']);
  assert.equal(row.image, base.image);
  for (const key of ['email','sources','note']) assert.ok(!(key in row));
  assert.equal(model.fromHost({...base, lon:'', mapPositionSource:'contact'}).coords,null);
  assert.equal(model.fromHost({...base, lat:100}).coords,null);
  assert.equal(model.fromHost({...base, mapPositionSource:''}).coords,null);
  assert.equal(model.fromHost({...base, mapPositionSource:'organization'}).locationSource,'organization');
  assert.equal(model.fromHost({...base, image:'javascript:1'}).image,'');
  const masked = model.fromHost({...base, profile_access:'ehc_restricted', themes:['secret']});
  assert.equal(masked.coords,null);
  assert.equal(masked.image,'');
  assert.equal(masked.owners.length,0);
  assert.equal(masked.themes.length,0);
  assert.equal(masked.name,'Geschützter EHC-Kontakt');
  assert.equal(model.getStates().length,16);
  app.send([base,{id:'special-1', category:'Neuer Sektor'}]);
  assert.ok(app.panel().sectors.some(s=>s.name==='Neuer Sektor'));
});

test('beliebige Host-IDs behalten ihre Nummer beim Umsortieren und Filtern, auch jenseits des Demobestands', () => {
  const app = atlas();
  const contacts = Array.from({length:5000},(_,i)=>({id:'abc-123.'+i,name:'Kontakt '+i,category:i%2?'Klinik':'Praxis',
    state:i%3?'Hessen':'Bayern',ownerLabels:[i%2?'A':'B'],city:'Stadt', lat:50.12, lon:8.67}));
  app.send([contacts[40],contacts[40],{},null]);
  assert.equal(app.panel().rows.length,1);
  assert.equal(app.panel().rows[0].mapNumber,1);
  app.send(contacts);
  assert.equal(app.panel().rows.length,5000);
  assert.equal(app.panel().counts.mapped,5000);
  assert.equal(app.panel().rows[40].mapNumber,1);
  const last=app.panel().rows.at(-1);
  app.send(contacts.toReversed());
  assert.equal(app.panel().rows[0].id,last.id);
  assert.equal(app.panel().rows[0].mapNumber,last.mapNumber);
  app.window.atlasWork.select(last.id,true);
  assert.equal(app.panel().selected.id,last.id);
  app.window.atlasWork.update({sector:['Krankenhaus'],state:['Bayern'],owner:['A','B']});
  assert.equal(app.panel().rows.length,833);
  assert.ok(app.panel().rows.every(r=>r.state==='Bayern' && r.sector==='Krankenhaus'));
  const kept=app.panel().rows[0];
  app.window.atlasWork.update({sector:[],state:[],owner:[]});
  app.send([kept],{showOwnerFilter:false});
  assert.equal(app.panel().rows[0].mapNumber,kept.mapNumber);
  assert.equal(app.panel().showOwnerFilter,false);
  app.send([...contacts,contacts[0]]);
  assert.equal(app.panel().rows.length,0);
  assert.ok(app.panel().counts.scopeText);
});

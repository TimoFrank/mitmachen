(() => {
  'use strict';

  const registry = window.VersorgungsCompassSectors;
  const text = (value, limit = 240) => typeof value === 'string' || typeof value === 'number'
    ? String(value).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, limit) : '';
  const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const cleanId = value => {
    const id = typeof value === 'string' ? value.trim() : '';
    return /^[A-Za-z0-9][A-Za-z0-9._:-]{0,159}$/.test(id) ? id : '';
  };

  function photo(value) {
    if (typeof value !== 'string' || !value.trim() || /[\u0000-\u001f\u007f]/.test(value)) return '';
    const source = value.trim();
    if (/^data:/i.test(source)) {
      return source.length <= 3_000_000 && /^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/]+={0,2}$/i.test(source) ? source : '';
    }
    try {
      const url = new URL(source, window.location.href);
      if (url.username || url.password || /(?:^|\/)demo-profile-(?:admin|editor|viewer)\.svg$/i.test(url.pathname)) return '';
      const sameOrigin = url.origin === window.location.origin;
      return url.protocol === 'https:' || (sameOrigin && (url.protocol === 'http:' || url.protocol === 'blob:')) ? url.href : '';
    } catch { return ''; }
  }

  function owner(value) {
    const data = record(value) ? value : { displayName: value };
    const displayName = text(data.displayName || data.display_name || data.label || data.name);
    if (!displayName) return null;
    return { id: cleanId(data.id), displayName, initials: text(data.initials, 12), avatarUrl: photo(data.avatarUrl || data.avatar_url || data.avatar) };
  }

  function ownersFor(contact) {
    const assigned = [], seen = new Set(), labels = new Set();
    for (const value of (Array.isArray(contact.owners) ? contact.owners : []).slice(0, 20)) {
      const entry = owner(value);
      if (!entry || seen.has(entry.id || entry.displayName)) continue;
      assigned.push(entry);
      seen.add(entry.id || entry.displayName);
      labels.add(entry.displayName);
    }
    const legacy = [text(contact.owner, 500), ...(Array.isArray(contact.ownerLabels) ? contact.ownerLabels.slice(0, 20).map(x => text(x)) : [])];
    for (const label of legacy.join(',').split(/[,;|]/).map(x => x.trim()).filter(Boolean)) {
      if (!labels.has(label) && assigned.length < 20) {
        assigned.push(owner(label));
        labels.add(label);
      }
    }
    const primaryId = cleanId(contact.ownerId || contact.owner_id);
    const primary = primaryId && assigned.some(item => item.id) ? assigned.find(item => item.id === primaryId) : assigned[0];
    if (primary && !primary.avatarUrl) primary.avatarUrl = photo(contact.ownerAvatar || contact.owner_avatar || contact.ownerAvatarUrl);
    return assigned;
  }

  function coordinate(value, max) {
    if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return null;
    const n = Number(value);
    return Number.isFinite(n) && Math.abs(n) <= max ? n : null;
  }

  function fromHost(contact) {
    if (!record(contact)) return null;
    const id = cleanId(contact.id);
    if (!id) return null;
    if ((contact.profileAccess || contact.profile_access) === 'ehc_restricted') contact = {id, name: 'Geschützter EHC-Kontakt'};
    const name = text(contact.name, 300) || 'Kontakt';
    const org = text(contact.organization || contact.org, 300);
    const sector = registry.normalizeSector(text(contact.category || contact.sector, 120));
    const lon = coordinate(contact.lon ?? contact.longitude, 180);
    const lat = coordinate(contact.lat ?? contact.latitude, 90);
    const source = contact.mapPositionSource ?? contact.map_position_source ?? 'contact';
    const coords = (source === 'contact' || source === 'organization') && lon !== null && lat !== null ? [lon, lat] : null;
    const owners = ownersFor(contact);
    const themes = (Array.isArray(contact.themes) ? contact.themes : []).slice(0, 50).map(t => text(t, 160)).filter(Boolean);
    const topic = text(contact.topic, 1000);
    if (topic) themes.push(topic);
    return {
      id, name, org, organization: org, organizationId: cleanId(contact.organizationId || contact.organization_id),
      sector, sectorColor: registry.colorFor(sector), coords, locationSource: coords ? source : '',
      mapHint: text(contact.mapHint), city: text(contact.city, 160), state: text(contact.state, 120),
      postalCode: text(contact.postalCode ?? contact.postal_code, 40), role: text(contact.contactRole || contact.role),
      specialty: text(contact.specialty), owners, owner: owners.map(o => o.displayName).join(', '),
      image: photo(contact.image), initials: text(contact.initials, 12), themes
    };
  }

  function getSectors(rows) {
    const present = new Set(rows.map(row => row.sector).filter(Boolean));
    const ordered = registry.labels();
    const extra = [...present].filter(name => !ordered.includes(name)).sort((a, b) => a.localeCompare(b, 'de'));
    return [...ordered, ...extra].map(name => ({name, color: registry.colorFor(name)}));
  }

  const getStates = () => (window.MAP_STATE_LABELS || []).map(state => state.name);
  window.contactModel = Object.freeze({fromHost, owner, getSectors, getStates});
})();

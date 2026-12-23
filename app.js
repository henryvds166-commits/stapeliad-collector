// ---------- v2.0-r2: make sure the page and this program belong together ----------
window.APP_BUILD = '2.2';
window.__showUpdateFix = function () {
  if (document.getElementById('updateFixBar')) return;
  const af = /(^|[?&])lang=af/.test(location.search) || (function () { try { return /af/.test(localStorage.getItem('stapeliad-lang') || ''); } catch (e) { return false; } })();
  const bar = document.createElement('div');
  bar.id = 'updateFixBar';
  bar.setAttribute('role', 'alert');
  bar.style.cssText = 'position:fixed;left:0;right:0;top:0;z-index:99999;background:#a3261b;color:#fff;padding:14px 16px;font:16px/1.4 system-ui,sans-serif;text-align:center;box-shadow:0 2px 10px rgba(0,0,0,.3)';
  bar.innerHTML = (af
    ? '<strong>Die opdatering is nie klaar nie.</strong> Party knoppies werk dalk nie. Jou plante is veilig.<br>'
    : '<strong>The update did not finish.</strong> Some buttons may not work. Your plants are safe.<br>') +
    '<button type="button" id="updateFixBtn" style="margin-top:8px;padding:10px 18px;border-radius:10px;border:0;background:#fff;color:#a3261b;font-weight:800;font-size:16px;cursor:pointer">' +
    (af ? '🔄 Voltooi die opdatering' : '🔄 Finish the update') + '</button>';
  document.body.appendChild(bar);
  document.getElementById('updateFixBtn').addEventListener('click', async function () {
    this.disabled = true;
    this.textContent = af ? 'Besig…' : 'Updating…';
    try { const keys = await caches.keys(); await Promise.all(keys.filter((k) => !/inbox/.test(k)).map((k) => caches.delete(k))); } catch (e) { /* ignore */ }
    try { const regs = await navigator.serviceWorker.getRegistrations(); await Promise.all(regs.map((r) => r.unregister())); } catch (e) { /* ignore */ }
    const u = new URL(location.href); u.searchParams.set('fresh', String(Date.now()));
    location.replace(u.href);
  });
};
(function () {
  const m = document.querySelector('meta[name="app-build"]');
  if (!m || m.content !== window.APP_BUILD) {
    if (document.body) window.__showUpdateFix();
    else document.addEventListener('DOMContentLoaded', window.__showUpdateFix);
  }
})();

(() => {
  'use strict';

  const CFG = window.APP_CONFIG || {};
  const STATUS_LABELS = {
    collection: 'In collection',
    propagating: 'Rooting',
    reference: 'Wishlist',
    deceased: 'Lost'
  };
  const DORMANCY_LABELS = {
    summer: 'Summer grower',
    winter: 'Winter grower',
    opportunistic: 'Opportunistic'
  };
  const LEGALITY_LABELS = {
    nursery: 'Nursery-propagated',
    permit: 'Wild-collected under permit',
    exchange: 'Collector exchange with paperwork',
    unknown: 'Unknown / no paperwork'
  };
  const POT_STATUSES = ['collection', 'propagating'];
  const MACRO_LABEL = 'Corona macro';

  const TAXONOMY_TYPOS = {
    'Stapelia bayllissii': 'Stapelia baylissii',
    'Stapelia longipedicelata': 'Stapelia longipedicellata',
    'Orbea abyensis': 'Orbea abayensis'
  };

  const SYNONYM_MAP = {
    'Caralluma frerei': 'Frerea indica',
    'Caralluma hexagona': 'Monolluma hexagona',
    'Caralluma vibratilis': 'Orbea vibratilis',
    'Huernia maccoyi': 'Huernia mccoyi',
    'Pectinaria asperiflora': 'Pectinaria articulata subsp. asperiflora',
    'Pectinaria borealis': 'Pectinaria articulata subsp. borealis',
    'Pectinaria namaquensis': 'Pectinaria articulata subsp. namaquensis',
    'Tromotriche longipes': 'Tromotriche pedunculata subsp. longipes',
    'Stapelia kougabergensis': 'Stapelia paniculata subsp. kougabergensis',
    'Stapelia scitula': 'Stapelia paniculata subsp. scitula',
    'Stapelia conformis': 'Stapelia grandiflora var. conformis',
    'Huernia echidnopsioides': 'Huernia longii subsp. echidnopsoides',
    'Huernia hystrix var. parvula': 'Huernia hystrix subsp. parvula'
  };

  const state = {
    showSource: true,
    customNames: [],
    plants: [],
    treatments: [],
    products: [],
    view: 'cards',
    favouritesOnly: false,
    hasPhotoOnly: false,
    treatmentsDueOnly: false,
    floweredThisYearOnly: false,
    showDuePanel: true,
    showLossPanel: false,
    expandedGenera: new Set(),
    lastUndo: null,
    db: null,
    waitingSw: null,
    codeSeq: 0,
    codeMax: {},
    searchMode: 'exact',
    flowerTargetId: null,
    flowerShots: [],
    captureLabel: 'Flower face',
    eventPhotoTarget: null,
    labelPlants: [],
    labelOneId: null,
    scanStream: null,
    scanTimer: null
  };

  const $ = (id) => document.getElementById(id);

  // ---------- small utilities ----------
  function esc(str) {
    return String(str ?? '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  function uuid() {
    if (window.crypto && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 9);
  }

  const pad2 = (n) => String(n).padStart(2, '0');
  function localISO(d) {
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }
  // Local date (not UTC) so entries made after midnight in South Africa get the right day.
  function todayISO() { return localISO(new Date()); }
  function addDays(iso, days) {
    const d = iso ? new Date(iso + 'T12:00:00') : new Date();
    d.setDate(d.getDate() + Number(days));
    return localISO(d);
  }
  function fmtDate(iso) {
    if (!iso) return '';
    const d = new Date(iso + 'T12:00:00');
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleDateString(window.I18N && window.I18N.lang === 'af' ? 'af-ZA' : undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  }

  function parseBool(v) {
    if (typeof v === 'boolean') return v;
    if (typeof v === 'number') return v !== 0;
    return ['true', '1', 'yes', 'y', 'ja'].includes(String(v ?? '').trim().toLowerCase());
  }

  function safeImageUrl(url) {
    if (typeof url !== 'string') return '';
    return url.startsWith('data:image/') ? url : '';
  }

  function deriveGenus(name) {
    const words = String(name || '').trim().split(/\s+/);
    if (/^[×xX]$/.test(words[0] || '') && words[1]) return `× ${words[1][0].toUpperCase()}${words[1].slice(1).toLowerCase()}`;
    const first = words[0] || '';
    return first ? first[0].toUpperCase() + first.slice(1) : 'Unspecified';
  }

  const isPot = (p) => POT_STATUSES.includes(p.status);

  // v1.7.5: a plant can be saved with only a photo and named later
  const UNNAMED_GENUS = 'Not yet named';
  const showName = (p) => (p && p.unnamed ? L(p.scientificName, p.scientificName.replace(/^Unnamed plant/, 'Onbenoemde plant')) : (p ? p.scientificName : ''));
  const showGenus = (g) => (g === UNNAMED_GENUS ? L('❓ Not yet named', '❓ Nog nie benoem nie') : g);
  function nextUnnamedName() {
    let n = 0;
    state.plants.forEach((p) => { const m = /^Unnamed plant (\d+)$/.exec(p.scientificName || ''); if (m) n = Math.max(n, +m[1]); });
    return `Unnamed plant ${n + 1}`;
  }

  // ---------- fuzzy text matching ----------
  function normText(s) {
    return String(s ?? '')
      .toLowerCase()
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/-/g, '')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\b(subsp|ssp|var|forma|cv)\b/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  // Optimal string alignment distance with an early exit when it exceeds max.
  function editDistance(a, b, max = 3) {
    if (a === b) return 0;
    if (Math.abs(a.length - b.length) > max) return max + 1;
    const prev2 = new Array(b.length + 1).fill(0);
    let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      let rowMin = i;
      for (let j = 1; j <= b.length; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
        cur[j] = v;
        if (v < rowMin) rowMin = v;
      }
      if (rowMin > max) return max + 1;
      for (let j = 0; j <= b.length; j++) prev2[j] = prev[j];
      prev = cur;
    }
    return prev[b.length];
  }

  function allowedTypos(token) {
    if (token.length <= 3) return 0;
    if (token.length <= 6) return 1;
    return 2;
  }

  function tokenFuzzyMatch(qTok, hayTokens) {
    const allowed = allowedTypos(qTok);
    for (const h of hayTokens) {
      if (h.includes(qTok)) return true;
      if (!allowed) continue;
      if (editDistance(qTok, h, allowed) <= allowed) return true;
      if (h.length > qTok.length && editDistance(qTok, h.slice(0, qTok.length), allowed) <= allowed) return true;
    }
    return false;
  }

  const hayCache = new WeakMap();
  function plantHay(p) {
    let h = hayCache.get(p);
    if (!h) {
      const text = normText([
        p.plantCode, ...(p.oldCodes || []), p.scientificName, p.author, p.acceptedName, p.genus, p.family,
        p.siNumber, p.fieldNumber, p.tagNumber, p.locality, p.gps, p.colourForm, p.notes,
        p.acquiredFrom, p.floweringSeason, p.rootstock, p.permitNumber, p.lossCause
      ].join(' '));
      h = { text, tokens: [...new Set(text.split(' ').filter(Boolean))] };
      hayCache.set(p, h);
    }
    return h;
  }

  // ---------- normalisation ----------
  const repairedNames = new WeakSet();
  // A plant code such as ECH-MON-0004 (or "ech - mon-0004") written where the species should be.
  function codeInName(name) {
    const s = String(name || '').trim();
    if (!s) return '';
    const test = (t) => { const c = String(t).replace(/\s+/g, '').toUpperCase(); return /^[A-Z]{3}-[A-Z]{3}-\d{3,4}$/.test(c) ? c : ''; };
    return test(s) || test(s.split(/\s+/).slice(1).join(''));
  }
  function nameFromCode(code, genusHint, p) {
    const prefix = code.slice(0, 7);
    for (const c of [p.codeName, p.labelPrintedName, p.acceptedName]) {
      const n = String(c || '').trim();
      if (n && !codeInName(n) && n.split(/\s+/).length >= 2 && codePrefix(n) === prefix) return n;
    }
    const all = [...new Set([...Object.values(checklist()).flat(), ...(state.customNames || []).map((c) => c.name)])];
    const hits = all.filter((n) => codePrefix(n) === prefix);
    if (hits.length === 1) return hits[0];
    const g = String(genusHint || '').trim();
    const inGenus = g && !codeInName(g) ? hits.filter((n) => n.startsWith(g + ' ')) : [];
    return inGenus.length === 1 ? inGenus[0] : '';
  }

  function normalizePlant(raw) {
    const p = { ...raw };
    const str = (v) => String(v ?? '').trim();
    p.id = String(p.id || uuid());
    p.scientificName = str(p.scientificName).replace(/\s+/g, ' ');
    p.genus = str(p.genus) || deriveGenus(p.scientificName);
    p.family = str(p.family) || 'Apocynaceae';
    ['author', 'acceptedName', 'siNumber', 'fieldNumber', 'tagNumber', 'propagationType', 'rootstock',
      'dormancy', 'floweringSeason', 'acquiredDate', 'acquiredFrom', 'locality', 'gps', 'colourForm', 'notes',
      'plantCode', 'codeName', 'labelPrintedName', 'labelPrintedCode', 'labelPrintedAt', 'labelHow', 'listPhotoId',
      'lossDate', 'lossCause', 'lossNotes', 'permitNumber', 'sourceLegality', 'citesAppendix',
      // legacy v1.1 pollination fields are preserved in JSON backups but no longer shown
      'pollinatedWith', 'podSetDate', 'seedHarvestDate'
    ].forEach((k) => { p[k] = str(p[k]); });
    p.plantCode = p.plantCode.toUpperCase();
    p.favourite = parseBool(p.favourite);
    p.sensitiveLocality = parseBool(p.sensitiveLocality);
    p.quantity = Math.min(999, Math.max(1, parseInt(p.quantity, 10) || 1));
    p.forSale = parseBool(p.forSale);
    p.hybrid = parseBool(p.hybrid);
    p.parentage = str(p.parentage);
    p.taxonType = ['new-species', 'natural-hybrid', 'garden-hybrid'].includes(p.taxonType) ? p.taxonType : (p.hybrid ? 'garden-hybrid' : '');
    p.forSaleQty = Math.min(999, Math.max(1, parseInt(p.forSaleQty, 10) || 1));
    p.unnamed = parseBool(p.unnamed);
    p.oldCodes = Array.isArray(p.oldCodes) ? p.oldCodes.map((c) => String(c || '').trim()).filter(Boolean) : [];
    // v1.7.7 fix: some older imports put the plant code where the species name belongs
    // (e.g. "Echidnopsis ech-mon-0004" instead of "Echidnopsis montana"). Put the real name back.
    const codeHere = !p.unnamed && codeInName(p.scientificName);
    if (codeHere) {
      const real = nameFromCode(codeHere, p.genus, p);
      if (!p.plantCode) p.plantCode = codeHere;
      else if (p.plantCode.replace(/\s+/g, '') !== codeHere && !p.oldCodes.includes(codeHere)) p.oldCodes.push(codeHere);
      if (real) { p.scientificName = real; p.genus = deriveGenus(real); if (!p.codeName || codeInName(p.codeName)) p.codeName = real; }
      else { p.unnamed = true; p.scientificName = 'Unnamed plant'; }
      repairedNames.add(p);
    }
    if (codeInName(p.genus)) p.genus = deriveGenus(p.scientificName);
    if (p.unnamed) { p.genus = UNNAMED_GENUS; if (!p.scientificName) p.scientificName = 'Unnamed plant'; p.hybrid = false; p.taxonType = ''; }

    if (Array.isArray(p.photos)) {
      p.photos = p.photos
        .map((ph) => ({
          id: String(ph.id || uuid()),
          label: String(ph.label || 'General') === 'Seed pod / tag' ? 'Label / tag' : String(ph.label || 'General'),
          dataUrl: safeImageUrl(ph.dataUrl || ph.photo || ''),
          thumb: safeImageUrl(ph.thumb || ''),
          eventId: String(ph.eventId || ''),
          macro: Boolean(ph.macro),
          takenAt: String(ph.takenAt || '')
        }))
        .filter((ph) => ph.dataUrl);
    } else if (safeImageUrl(p.photo)) {
      p.photos = [{ id: uuid(), label: 'General', dataUrl: safeImageUrl(p.photo), eventId: '', macro: false, takenAt: '' }];
    } else {
      p.photos = [];
    }
    // v1.6.9: the old single "photo" field held a second full copy of the first photo. No longer stored.
    p.photo = '';

    // Flowering log (v1.2). Migrate the single v1.1 "last flowered" date into the log once.
    p.floweringLog = Array.isArray(p.floweringLog)
      ? p.floweringLog
        .map((ev) => ({ id: String(ev.id || uuid()), date: str(ev.date), note: str(ev.note) }))
        .filter((ev) => ev.date)
      : [];
    if (!p.floweringLog.length && p.lastFlowered) {
      p.floweringLog.push({ id: uuid(), date: p.lastFlowered, note: 'Carried over from v1.1 "last flowered" date' });
    }
    p.lastFlowered = p.floweringLog.reduce((max, ev) => (ev.date > max ? ev.date : max), '');

    const validStatuses = ['collection', 'propagating', 'reference', 'deceased'];
    if (!validStatuses.includes(p.status)) {
      const hasDetails = Boolean(
        p.tagNumber || p.fieldNumber || p.locality || p.notes ||
        p.acquiredDate || p.acquiredFrom || p.photos.length || p.favourite
      );
      p.status = hasDetails ? 'collection' : 'reference';
    }
    delete p.demo;
    delete p.starter;
    return p;
  }

  function normalizeTreatment(raw) {
    const interval = parseInt(raw.intervalDays, 10);
    return {
      id: String(raw.id || uuid()),
      scope: ['specimen', 'genus', 'collection'].includes(raw.scope) ? raw.scope : 'genus',
      plantId: String(raw.plantId || '').trim(),
      genus: String(raw.genus || '').trim(),
      type: ['Pest', 'Fungus', 'Preventative'].includes(raw.type) ? raw.type : 'Pest',
      issue: String(raw.issue || '').trim(),
      product: String(raw.product || '').trim(),
      productId: String(raw.productId || '').trim(),
      group: String(raw.group || '').trim(),
      intervalDays: Number.isFinite(interval) && interval > 0 ? interval : '',
      dateTreated: String(raw.dateTreated || '').trim(),
      nextDue: String(raw.nextDue || '').trim(),
      notes: String(raw.notes || '').trim(),
      done: Boolean(raw.done)
    };
  }

  function normalizeProduct(raw) {
    return {
      id: String(raw.id || uuid()),
      name: String(raw.name || '').trim(),
      active: String(raw.active || '').trim(),
      group: String(raw.group || '').trim(),
      type: ['Pest', 'Fungus', 'Preventative'].includes(raw.type) ? raw.type : 'Pest',
      notes: String(raw.notes || '').trim()
    };
  }

  // ---------- IndexedDB ----------
  function openDB(name = CFG.dbName || 'stapeliads-research-explorer', version = CFG.dbVersion || 1) {
    return new Promise((resolve, reject) => {
      const req = version ? indexedDB.open(name, version) : indexedDB.open(name);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('plants')) db.createObjectStore('plants', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('treatments')) db.createObjectStore('treatments', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  // In-memory fallback when IndexedDB is unavailable (private mode, embedded viewers).
  const memDB = { plants: new Map(), treatments: new Map(), meta: new Map() };
  const memKey = (store, item) => (store === 'meta' ? item.key : item.id);

  function dbGetAll(storeName, db = state.db) {
    if (!db) return Promise.resolve([...memDB[storeName].values()].map((x) => JSON.parse(JSON.stringify(x))));
    return new Promise((resolve, reject) => {
      if (!db.objectStoreNames.contains(storeName)) { resolve([]); return; }
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  let lastChangeAt = 0;
  const markChanged = (storeName) => { if (storeName !== 'meta') lastChangeAt = Date.now(); };
  function dbPut(storeName, item) {
    markChanged(storeName);
    if (!state.db) { memDB[storeName].set(memKey(storeName, item), JSON.parse(JSON.stringify(item))); return Promise.resolve(); }
    return new Promise((resolve, reject) => {
      const tx = state.db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  function dbPutMany(storeName, items) {
    markChanged(storeName);
    if (!state.db) { items.forEach((it) => memDB[storeName].set(memKey(storeName, it), JSON.parse(JSON.stringify(it)))); return Promise.resolve(); }
    return new Promise((resolve, reject) => {
      const tx = state.db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      items.forEach((it) => store.put(it));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  function dbDelete(storeName, key) {
    markChanged(storeName);
    if (!state.db) { memDB[storeName].delete(key); return Promise.resolve(); }
    return new Promise((resolve, reject) => {
      const tx = state.db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  function dbReplaceAll(storeName, items) {
    if (!state.db) { memDB[storeName].clear(); return dbPutMany(storeName, items); }
    return new Promise((resolve, reject) => {
      const tx = state.db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      store.clear();
      items.forEach((it) => store.put(it));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async function saveMeta(key, value) { await dbPut('meta', { key, value }); }
  async function loadMeta(key, fallback = null) {
    const all = await dbGetAll('meta');
    const found = all.find((x) => x.key === key);
    return found ? found.value : fallback;
  }

  async function savePlant(p) {
    await dbPut('plants', p);
    const idx = state.plants.findIndex((x) => x.id === p.id);
    if (idx >= 0) state.plants[idx] = p; else state.plants.push(p);
  }

  // ---------- notices ----------
  let noticeTimer = null;
  function showNotice(msg, isSticky = false) {
    const el = $('notice');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(noticeTimer);
    if (!isSticky) noticeTimer = setTimeout(() => el.classList.add('hidden'), 7000);
  }

  let toastTimer = null;
  function showToast(msg, undoFn = null) {
    state.lastUndo = undoFn;
    $('toastMsg').textContent = msg;
    $('toastUndo').classList.toggle('hidden', !undoFn);
    $('toast').classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      $('toast').classList.add('hidden');
      state.lastUndo = null;
    }, 7000);
  }

  // ---------- plant ID codes ----------
  function codePrefix(name) {
    const parts = String(name || '').trim().split(/\s+/).filter((w) => !/^(×|x|hybrid|hybr\.?|baster)$/i.test(w));
    const clean = (s) => String(s || '').normalize('NFD').replace(/[^A-Za-z]/g, '').toUpperCase();
    const g = (clean(parts[0]) + 'XXX').slice(0, 3);
    const e = parts[1] ? (clean(parts[1]) + 'XXX').slice(0, 3) : 'SPP';
    return `${g}-${e}`;
  }

  function codeNumber(code) {
    const m = String(code || '').match(/(\d+)\s*$/);
    return m ? parseInt(m[1], 10) : 0;
  }

  // v1.7.7: each species counts on its own — ANG-ABA-001, ANG-ABA-002, ANG-ARA-001 …
  // Codes made before v1.7.7 (one number for the whole collection, 4 digits) are left exactly as they are.
  // A number once given is never given again (not after a name correction, nor after a plant is deleted).
  async function issueCode(p, nameForCode = p.scientificName) {
    const prefix = codePrefix(nameForCode);
    const re = new RegExp(`^${prefix}-(\\d{3})$`);
    const taken = new Set();
    let max = Number(state.codeMax[prefix]) || 0;
    state.plants.forEach((x) => [x.plantCode, ...(x.oldCodes || [])].forEach((c) => {
      if (!c) return;
      taken.add(c);
      const m = re.exec(c);
      if (m) max = Math.max(max, Number(m[1]));
    }));
    let n = max + 1;
    let code = `${prefix}-${String(n).padStart(3, '0')}`;
    while (taken.has(code)) { n += 1; code = `${prefix}-${String(n).padStart(3, '0')}`; }
    state.codeMax[prefix] = n;
    await saveMeta('codeMax', state.codeMax);
    p.plantCode = code;
    p.codeName = nameForCode;
    return code;
  }
  function retireCode(p) {
    if (p.plantCode && !(p.oldCodes || []).includes(p.plantCode)) p.oldCodes = [...(p.oldCodes || []), p.plantCode];
  }

  // v1.7.7: after a name correction, show the new code big so it can be written on the pot
  function showCorrected(p, c) {
    if (!state.advanced || !p.plantCode || !isPot(p)) {
      showToast(L(`Name corrected to ${p.scientificName}. Your photos and history stay with this plant.`, `Naam reggemaak na ${p.scientificName}. Jou foto’s en geskiedenis bly by hierdie plant.`));
      return;
    }
    $('ncPlantId').value = p.id;
    $('ncName').textContent = p.scientificName;
    $('ncOldName').textContent = c.oldName;
    $('ncCode').textContent = p.plantCode;
    $('ncOldCodeRow').classList.toggle('hidden', !c.newCode || !c.oldCode);
    $('ncOldCode').textContent = c.oldCode;
    $('ncSameCode').classList.toggle('hidden', Boolean(c.newCode));
    $('nameCorrectedDialog').showModal();
  }
  async function markWritten(p) {
    p.labelPrintedName = p.scientificName;
    p.labelPrintedCode = p.plantCode;
    p.labelPrintedAt = todayISO();
    p.labelHow = 'written';
    hayCache.delete(p);
    await dbPut('plants', p);
    refreshAll();
  }

  function labelStatus(p) {
    if (!p.plantCode) return 'none';
    if (!p.labelPrintedName) return 'unprinted';
    if (p.labelPrintedName !== p.scientificName || p.labelPrintedCode !== p.plantCode) return 'outdated';
    return 'ok';
  }

  function codeMatchesName(p) {
    return !p.plantCode || p.plantCode.startsWith(codePrefix(p.scientificName) + '-');
  }

  function findByCode(input) {
    const q = String(input || '').toUpperCase().replace(/\s+/g, '');
    if (!q) return null;
    const exact = state.plants.find((p) => p.plantCode && p.plantCode.replace(/\s+/g, '') === q);
    if (exact) return exact;
    const old = state.plants.find((p) => (p.oldCodes || []).some((c) => c.replace(/\s+/g, '').toUpperCase() === q));
    if (old) return old;
    const n = codeNumber(q);
    if (n) {
      const byNum = state.plants.filter((p) => codeNumber(p.plantCode) === n);
      if (byNum.length === 1) return byNum[0];
    }
    return null;
  }

  // ---------- treatments ----------
  function isTreatmentDue(t) {
    if (!t.nextDue || t.done) return false;
    return t.nextDue <= addDays(todayISO(), 7);
  }

  function isOverdue(t) {
    return Boolean(t.nextDue && !t.done && t.nextDue < todayISO());
  }

  function treatmentsForPlant(plant) {
    return state.treatments.filter((t) => {
      if (t.scope === 'collection') return true;
      if (t.scope === 'genus') return t.genus && plant.genus && t.genus.toLowerCase() === plant.genus.toLowerCase();
      return t.plantId === plant.id;
    });
  }

  function groupKey(group) {
    const g = String(group || '').trim().toUpperCase();
    if (!g) return null;
    if (/^FRAC\s*M/.test(g)) return null; // multi-site, low resistance risk
    if (/PHYSICAL|NOT CLASS|UN\b|NONE/.test(g)) return null;
    const m = g.match(/^(IRAC|FRAC)\s*([A-Z]?)(\d+)/);
    if (m) return `${m[1]} ${m[2]}${parseInt(m[3], 10)}`;
    return g;
  }

  // ---------- filtering & search ----------
  function baseFilter(p, { ignoreStatus = false } = {}) {
    const statusF = $('statusFilter').value;
    const genusF = $('genusFilter').value;
    const dormF = $('dormancyFilter').value;
    if (!ignoreStatus && statusF !== 'all' && p.status !== statusF) return false;
    if (genusF && p.genus !== genusF) return false;
    if (dormF && p.dormancy !== dormF) return false;
    if (state.favouritesOnly && !p.favourite) return false;
    if (state.hasPhotoOnly && !p.photos.length) return false;
    if (state.floweredThisYearOnly) {
      const yr = String(new Date().getFullYear());
      if (!p.floweringLog.some((ev) => ev.date.startsWith(yr))) return false;
    }
    if (state.treatmentsDueOnly) {
      const due = treatmentsForPlant(p).some(isTreatmentDue);
      if (!due) return false;
    }
    return true;
  }

  function searchPlants(list, rawQuery) {
    const q = normText(rawQuery);
    if (!q) return { results: list, mode: 'exact' };
    const tokens = q.split(' ').filter(Boolean);
    const exact = list.filter((p) => {
      const h = plantHay(p);
      return tokens.every((t) => h.text.includes(t));
    });
    if (exact.length) return { results: exact, mode: 'exact' };
    const fuzzy = list.filter((p) => {
      const h = plantHay(p);
      return tokens.every((t) => tokenFuzzyMatch(t, h.tokens));
    });
    return { results: fuzzy, mode: fuzzy.length ? 'fuzzy' : 'none' };
  }

  function getFilteredPlants() {
    const pre = state.plants.filter((p) => baseFilter(p));
    const { results, mode } = searchPlants(pre, $('search').value);
    state.searchMode = mode;
    return results;
  }

  function updateFilterControls() {
    const hasFilter = Boolean(
      $('search').value.trim() ||
      $('statusFilter').value !== 'collection' ||
      $('genusFilter').value ||
      $('dormancyFilter').value ||
      state.favouritesOnly ||
      state.hasPhotoOnly ||
      state.treatmentsDueOnly ||
      state.floweredThisYearOnly
    );
    $('clearFilters').classList.toggle('hidden', !hasFilter);
    const active = [
      $('statusFilter').value !== 'collection', Boolean($('genusFilter').value), Boolean($('dormancyFilter').value),
      state.favouritesOnly, state.hasPhotoOnly, state.treatmentsDueOnly, state.floweredThisYearOnly
    ].filter(Boolean).length;
    $('filterBadge').textContent = active;
    $('filterBadge').classList.toggle('hidden', !active);
  }

  function renderSearchHint(resultsCount) {
    const hint = $('searchHint');
    const q = $('search').value.trim();
    const parts = [];
    if (state.floweredThisYearOnly) {
      parts.push(`Showing plants that flowered in ${new Date().getFullYear()}. <button type="button" class="smallbtn" data-hint="clear-flowered">Show all</button>`);
    }
    if (q && state.searchMode === 'fuzzy') {
      parts.push(`No exact match for <strong>${esc(q)}</strong> — showing ${resultsCount} close spelling${resultsCount === 1 ? '' : 's'}.`);
    }
    if (q && resultsCount === 0 && $('statusFilter').value !== 'all') {
      const elsewhere = searchPlants(state.plants.filter((p) => baseFilter(p, { ignoreStatus: true })), q);
      if (elsewhere.results.length) {
        parts.push(`${elsewhere.results.length} match${elsewhere.results.length === 1 ? '' : 'es'} in other lists (wishlist, losses…). <button type="button" class="smallbtn" data-hint="search-all">Search all records</button>`);
      }
    }
    hint.innerHTML = parts.join('<br>');
    hint.classList.toggle('hidden', !parts.length);
  }

  function populateDropdowns() {
    const genera = [...new Set(state.plants.map((p) => p.genus).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    const families = [...new Set(state.plants.map((p) => p.family).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    const names = [...new Set(state.plants.filter((p) => !p.unnamed).flatMap((p) => [p.scientificName, p.acceptedName]).filter((n) => n && !codeInName(n)))].sort((a, b) => a.localeCompare(b));

    const gf = $('genusFilter');
    const prevG = gf.value;
    gf.innerHTML = '<option value="">All genera</option>' + genera.map((g) => `<option value="${esc(g)}">${esc(g)}</option>`).join('');
    if (genera.includes(prevG)) gf.value = prevG;

    $('genusList').innerHTML = genera.map((g) => `<option value="${esc(g)}">`).join('');
    $('familyList').innerHTML = families.map((f) => `<option value="${esc(f)}">`).join('');
    $('nameList').innerHTML = names.map((n) => `<option value="${esc(n)}">`).join('');
  }

  const COLOUR_FORMS_EN = ['Typical colour', 'Yellow form', 'Red form', 'Dark maroon / almost black', 'Pale / cream form', 'Heavily spotted', 'Lightly spotted', 'Striped', 'Hairy form', 'Smooth (hairless) form', 'Unusual colour (locality form)'];
  const COLOUR_FORMS_AF = ['Tipiese kleur', 'Geel vorm', 'Rooi vorm', 'Donker maroen / byna swart', 'Bleek / roomkleurige vorm', 'Swaar gespikkel', 'Liggies gespikkel', 'Gestreep', 'Harige vorm', 'Gladde (haarlose) vorm', 'Ongewone kleur (lokaliteitsvorm)'];

  // ---------- rendering ----------
  function renderStats() {
    const inColl = state.plants.filter(isPot).reduce((sum, p) => sum + (p.quantity || 1), 0);
    const refs = state.plants.filter((p) => p.status === 'reference').length;
    const genera = new Set(state.plants.filter((p) => p.status !== 'reference' && !p.unnamed).map((p) => p.genus).filter(Boolean)).size;
    const due = state.treatments.filter(isTreatmentDue).length;
    const yr = String(new Date().getFullYear());
    const flowered = state.plants.filter((p) => p.floweringLog.some((ev) => ev.date.startsWith(yr))).length;
    const losses = state.plants.filter((p) => p.status === 'deceased').length;
    const photos = state.plants.reduce((sum, p) => sum + p.photos.length, 0);

    $('collectionCount').textContent = inColl;
    if ($('restoreFirst')) $('restoreFirst').classList.toggle('hidden', CFG.demo || state.plants.some((p) => !String(p.id).startsWith('demo-')));
    {
      const pots = state.plants.filter(isPot);
      const named = pots.filter((p) => !p.unnamed);
      const species = new Set(named.map((p) => p.scientificName)).size;
      const gen = new Set(named.map((p) => p.genus).filter(Boolean)).size;
      const unnamedN = pots.length - named.length;
      const el = $('collSummary');
      el.classList.toggle('hidden', !pots.length);
      const w = (n, one, many) => `<b>${n}</b> ${n === 1 ? one : many}`;
      el.innerHTML = `🌵 ${esc(L('My collection:', 'My versameling:'))} ${w(inColl, L('plant', 'plant'), L('plants', 'plante'))} · ${w(species, L('species', 'spesie'), L('species', 'spesies'))} · ${w(gen, 'genus', 'genera')}${unnamedN ? ` · ${w(unnamedN, L('not yet named', 'nog nie benoem nie'), L('not yet named', 'nog nie benoem nie'))}` : ''}`;
    }
    $('referenceCount').textContent = refs;
    $('genusCount').textContent = genera;
    $('dueCount').textContent = due;
    $('flowerCount').textContent = flowered;
    $('lossCount').textContent = losses;
    $('statDueBtn').classList.toggle('has-due', due > 0);
    $('treatmentsDueOnly').classList.toggle('hidden', due === 0);
    $('storageInfo').textContent = `${state.plants.length} records · ${photos} photos · ${state.treatments.length} treatments stored offline${state.persisted ? ' · protected from automatic clearing' : ''}`;

    const pots = state.plants.filter(isPot);
    const noCode = pots.filter((p) => !p.plantCode).length;
    const needLabel = pots.filter((p) => ['unprinted', 'outdated'].includes(labelStatus(p))).length;
    $('codeInfo').textContent = pots.length
      ? `${pots.length - noCode} of ${pots.length} pots have codes · ${needLabel} label${needLabel === 1 ? '' : 's'} to print`
      : 'Codes are issued when a plant joins your collection.';
  }

  function plantName(id) {
    const p = state.plants.find((x) => x.id === id);
    return p ? `${p.scientificName}${state.advanced && p.plantCode ? ' · ' + p.plantCode : ''}` : 'Deleted plant';
  }

  function renderDuePanel() {
    const dueList = state.treatments
      .filter(isTreatmentDue)
      .sort((a, b) => (a.nextDue || '').localeCompare(b.nextDue || ''));

    const panel = $('duePanel');
    if (!dueList.length || !state.showDuePanel) {
      panel.classList.add('hidden');
      return;
    }
    panel.classList.remove('hidden');

    $('dueList').innerHTML = dueList.map((t) => {
      const target = t.scope === 'collection'
        ? 'Whole collection'
        : t.scope === 'genus' ? `Genus: ${t.genus || '—'}` : plantName(t.plantId);
      const badgeCls = t.type === 'Fungus' ? 'fungus' : t.type === 'Preventative' ? 'preventative' : 'pest';
      return `
        <div class="treat-row">
          <span class="badge ${badgeCls}">${esc(t.type)}</span>
          <div class="treat-main">
            <h3>${esc(t.issue || 'Follow-up treatment')} <em>(${esc(target)})</em></h3>
            <p>${esc(t.product || 'No product listed')}${t.intervalDays ? ` · every ${t.intervalDays} days` : ''}${t.notes ? ' — ' + esc(t.notes) : ''}</p>
          </div>
          <div class="treat-date">
            <small>${isOverdue(t) ? 'Overdue' : 'Due'}</small>
            <strong class="${isOverdue(t) ? 'overdue' : ''}">${esc(fmtDate(t.nextDue))}</strong>
            <button type="button" class="smallbtn" data-done-treat="${esc(t.id)}">Mark done</button>
          </div>
        </div>`;
    }).join('');
  }

  function renderLossPanel() {
    const panel = $('lossPanel');
    if (!state.showLossPanel || !state.advanced) { panel.classList.add('hidden'); return; }
    panel.classList.remove('hidden');
    const grown = state.plants.filter((p) => isPot(p) || p.status === 'deceased');
    const lost = grown.filter((p) => p.status === 'deceased');

    if (!lost.length) {
      $('lossSummary').innerHTML = '<span style="background:#e4f3e8;color:#175933">No losses recorded. When a plant dies, set its status to Deceased / Lost and record the cause.</span>';
      $('lossTableBody').innerHTML = '';
      return;
    }

    const causeCount = new Map();
    lost.forEach((p) => {
      const c = p.lossCause || 'Not recorded';
      causeCount.set(c, (causeCount.get(c) || 0) + 1);
    });
    $('lossSummary').innerHTML = [...causeCount.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([c, n]) => `<span>${esc(c)} × ${n}</span>`).join('');

    const byGenus = new Map();
    grown.forEach((p) => {
      const g = p.genus || 'Unspecified';
      if (!byGenus.has(g)) byGenus.set(g, { grown: 0, lost: 0, causes: new Map() });
      const r = byGenus.get(g);
      r.grown++;
      if (p.status === 'deceased') {
        r.lost++;
        const c = p.lossCause || 'Not recorded';
        r.causes.set(c, (r.causes.get(c) || 0) + 1);
      }
    });
    const rows = [...byGenus.entries()]
      .filter(([, r]) => r.lost > 0)
      .sort((a, b) => (b[1].lost / b[1].grown) - (a[1].lost / a[1].grown) || b[1].lost - a[1].lost);
    const noLoss = [...byGenus.values()].filter((r) => r.lost === 0).length;

    $('lossTableBody').innerHTML = rows.map(([g, r]) => {
      const rate = Math.round((r.lost / r.grown) * 100);
      const main = [...r.causes.entries()].sort((a, b) => b[1] - a[1])[0];
      return `<tr>
        <td>${esc(g)}</td><td>${r.grown}</td><td>${r.lost}</td>
        <td><span class="rate-bar" style="width:${Math.max(4, rate * 0.6)}px"></span>${rate}%</td>
        <td>${esc(main[0])}${main[1] > 1 ? ` (${main[1]})` : ''}</td>
      </tr>`;
    }).join('') + (noLoss ? `<tr><td colspan="5" style="font:12px Inter,sans-serif;color:var(--muted)">${noLoss} other genera with no losses.</td></tr>` : '');
  }

  function cardTags(p, dueCount) {
    const ls = labelStatus(p);
    return [
      state.advanced && p.plantCode ? `<span class="si-tag code-tag">${esc(p.plantCode)}</span>` : '',
      `<span class="si-tag status-${esc(p.status)}">${esc(STATUS_LABELS[p.status] || p.status)}</span>`,
      p.dormancy ? `<span class="si-tag ${p.dormancy === 'winter' ? 'winter-tag' : p.dormancy === 'summer' ? 'summer-tag' : ''}">${esc(DORMANCY_LABELS[p.dormancy] || p.dormancy)}</span>` : '',
      p.quantity > 1 ? `<span class="si-tag qty-tag">🪴 ×${p.quantity}</span>` : '',
      p.colourForm ? `<span class="si-tag colour-tag">🎨 ${esc(p.colourForm)}</span>` : '',
      taxonTag(p),
      p.lastFlowered ? `<span class="si-tag flower-tag">🌸 ${esc(fmtDate(p.lastFlowered))}</span>` : (p.floweringSeason ? `<span class="si-tag flower-tag">${esc(p.floweringSeason)}</span>` : ''),
      p.status === 'deceased' ? `<span class="si-tag status-deceased">✝ ${esc(p.lossCause || 'Cause not recorded')}</span>` : '',
      dueCount ? `<span class="si-tag status-deceased">⚠ ${dueCount} due</span>` : '',
      state.advanced && isPot(p) && ls === 'outdated' ? `<span class="si-tag warn-tag">🏷 ${esc(L('New code for the pot', 'Nuwe kode vir die pot'))}</span>` : '',
      state.advanced && isPot(p) && (ls === 'unprinted' || ls === 'none') ? '<span class="si-tag warn-tag">🏷 Needs label</span>' : '',
      p.sensitiveLocality ? '<span class="si-tag lock-tag">🔒 Place hidden</span>' : '',
      state.advanced && (p.citesAppendix === 'I' || p.citesAppendix === 'II') ? `<span class="si-tag lock-tag">CITES ${esc(p.citesAppendix)}</span>` : ''
    ].filter(Boolean).join('');
  }

  // ---------- v1.6.9 speed: small thumbnails for the plant list ----------
  const THUMB_MAX = 320;
  function makeThumb(dataUrl) {
    return new Promise((resolve) => {
      const src = safeImageUrl(dataUrl);
      if (!src) { resolve(''); return; }
      const img = new Image();
      img.onload = () => {
        try {
          const r = Math.min(1, THUMB_MAX / Math.max(img.naturalWidth, img.naturalHeight));
          const c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(img.naturalWidth * r)); c.height = Math.max(1, Math.round(img.naturalHeight * r));
          const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, c.width, c.height);
          resolve(c.toDataURL('image/jpeg', 0.72));
        } catch (_) { resolve(''); }
      };
      img.onerror = () => resolve('');
      img.src = src;
    });
  }
  async function addThumbs(photos) {
    for (const ph of photos) if (ph && ph.dataUrl && !ph.thumb) ph.thumb = await makeThumb(ph.dataUrl);
    return photos;
  }
  // Short blob: addresses for thumbnails keep the list's HTML small (no megabytes of photo text to parse).
  const thumbUrls = new Map();
  function thumbSrc(ph) {
    if (!ph) return '';
    if (!ph.thumb) return safeImageUrl(ph.dataUrl || '');
    const key = ph.id + ':' + ph.thumb.length;
    let u = thumbUrls.get(key);
    if (!u) {
      try {
        const [head, b64] = ph.thumb.split(',');
        const bin = atob(b64), bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        u = URL.createObjectURL(new Blob([bytes], { type: (head.match(/data:([^;]+)/) || [])[1] || 'image/jpeg' }));
        thumbUrls.set(key, u);
      } catch (_) { return safeImageUrl(ph.thumb); }
    }
    return u;
  }
  // Older records get thumbnails once, quietly in the background, then the list redraws.
  let thumbJob = null;
  function ensureThumbs() {
    if (thumbJob) return thumbJob;
    const todo = state.plants.filter((p) => p.photos.some((ph) => ph.dataUrl && !ph.thumb));
    if (!todo.length) return Promise.resolve();
    thumbJob = (async () => {
      const BATCH = 8;
      for (let i = 0; i < todo.length; i += BATCH) {
        const batch = todo.slice(i, i + BATCH);
        for (const p of batch) await addThumbs(p.photos);
        try { await dbPutMany('plants', batch); } catch (_) { /* try again next time */ }
        await new Promise((r) => setTimeout(r, 30));
      }
      thumbJob = null;
      renderCollection();
    })().catch(() => { thumbJob = null; });
    return thumbJob;
  }

  function renderCard(p) {
    const img = thumbSrc(p.photos[0]);
    const dueCount = treatmentsForPlant(p).filter(isTreatmentDue).length;
    const metaParts = [p.locality && !p.sensitiveLocality ? (window.t ? window.t(p.locality) : p.locality) : '', state.showSource ? p.acquiredFrom : ''].filter(Boolean).map(esc).join(' · ');

    return `
      <article class="plant-card">
        <div class="plant-image">
          ${img
            ? `<img src="${img}" alt="${esc(showName(p))}" data-zoom-plant="${esc(p.id)}" loading="lazy" decoding="async">`
            : `<img class="ph-placeholder" src="brand-icon.jpg" alt="" aria-hidden="true">`}
          ${p.photos.length > 1 ? `<span class="photo-count-badge" data-zoom-plant="${esc(p.id)}">📷 ${p.photos.length} ${esc(L('photos', 'foto’s'))} ›</span>` : ''}
        </div>
        <div class="plant-body">
          <h3>${esc(showName(p))}</h3>
          ${p.unnamed ? `<div class="tags"><span class="si-tag needs-name-tag">${esc(L('Needs a name', 'Het ’n naam nodig'))}</span></div>` : ''}
          ${p.acceptedName ? `<div class="plant-syn">→ ${esc(p.acceptedName)}</div>` : ''}
          <div class="tags">${cardTags(p, dueCount)}</div>
          ${metaParts ? `<div class="plant-meta">${metaParts}</div>` : ''}
          ${p.notes ? `<p class="plant-note">${esc(p.notes)}</p>` : ''}
          <div class="card-actions">
            ${p.unnamed ? `<button type="button" class="smallbtn addname-btn" data-edit="${esc(p.id)}">✏️ ${esc(L('Add the name', 'Voeg die naam by'))}</button>` : `<button type="button" class="smallbtn" data-edit="${esc(p.id)}">Edit</button>`}
            ${isPot(p) ? `<button type="button" class="smallbtn flowerbtn" data-flower="${esc(p.id)}">🌸 Flowering today</button>` : ''}
            ${p.status === 'reference' ? `<button type="button" class="smallbtn" data-add-bench="${esc(p.id)}">＋ To collection</button>` : ''}
            ${isPot(p) ? `<button type="button" class="smallbtn salebtn${p.forSale ? ' on' : ''}" data-sale="${esc(p.id)}">🛒 ${p.forSale ? esc(saleLabel(p)) : esc(L('For sale?', 'Te koop?'))}</button>` : ''}
            <button type="button" class="smallbtn star" data-fav="${esc(p.id)}" aria-label="Toggle favourite">${p.favourite ? '★' : '☆'}</button>
          </div>
        </div>
      </article>`;
  }

  function renderRow(p) {
    const dueCount = treatmentsForPlant(p).filter(isTreatmentDue).length;
    return `
      <div class="plant-row">
        <div class="row-main">
          <strong>${esc(showName(p))}</strong>
          ${p.unnamed ? `<span class="si-tag needs-name-tag">${esc(L('Needs a name', 'Het ’n naam nodig'))}</span>` : ''}
          ${cardTags(p, dueCount)}
          ${p.photos.length ? `<span class="si-tag">📷 ${p.photos.length}</span>` : ''}
          ${p.acceptedName ? `<span class="plant-meta">→ ${esc(p.acceptedName)}</span>` : ''}
        </div>
        <div class="card-actions">
          ${isPot(p) ? `<button type="button" class="smallbtn flowerbtn" data-flower="${esc(p.id)}" aria-label="Flowering today">🌸</button>` : ''}
          ${p.status === 'reference' ? `<button type="button" class="smallbtn" data-add-bench="${esc(p.id)}">＋ Collect</button>` : ''}
          ${isPot(p) ? `<button type="button" class="smallbtn salebtn${p.forSale ? ' on' : ''}" data-sale="${esc(p.id)}" aria-label="${esc(L('For sale', 'Te koop'))}">🛒${p.forSale ? ` ×${p.forSaleQty}` : ''}</button>` : ''}
          <button type="button" class="smallbtn" data-edit="${esc(p.id)}">Edit</button>
          <button type="button" class="smallbtn star" data-fav="${esc(p.id)}" aria-label="Toggle favourite">${p.favourite ? '★' : '☆'}</button>
        </div>
      </div>`;
  }

  function renderCollection() {
    updateFilterControls();
    const list = getFilteredPlants().sort((a, b) => a.scientificName.localeCompare(b.scientificName) || a.plantCode.localeCompare(b.plantCode));
    renderSearchHint(list.length);
    const container = $('plantGrid');
    $('exampleNote').classList.toggle('hidden', CFG.demo || !(state.plants.length && state.plants.every((p) => String(p.id || '').startsWith('demo-'))));

    if (!list.length) {
      const hasAny = state.plants.length > 0;
      const statusVal = $('statusFilter').value;
      container.innerHTML = `<div class="empty">${
        !hasAny
          ? 'No plants yet. Tap <strong>＋ Add plant</strong> to record your first stapeliad, or <strong>Restore from a backup</strong> at the bottom of the page.'
          : statusVal === 'collection' && !$('search').value.trim() && state.plants.some((p) => p.status === 'reference')
            ? 'No plants in your collection yet. Tap <strong>＋ Add plant</strong> to record your first one.'
            : 'No plants match your current search and filters.'
      }</div>${!hasAny ? '<div class="empty-move"><button type="button" class="btn primary" data-open-move="get">📲 Get my plants from my other phone or PC</button></div>' : ''}${!hasAny && !CFG.demo ? '<div class="empty-example"><button type="button" class="btn secondary" id="showExample">Show me an example</button> <button type="button" class="btn secondary" id="emptyImportList">📥 Import my Excel list</button></div>' : ''}`;
      return;
    }

    const byGenus = new Map();
    list.forEach((p) => {
      const g = p.genus || 'Unspecified';
      if (!byGenus.has(g)) byGenus.set(g, []);
      byGenus.get(g).push(p);
    });

    const sortedGenera = [...byGenus.keys()].sort((a, b) => (b === UNNAMED_GENUS) - (a === UNNAMED_GENUS) || a.localeCompare(b));
    const autoOpen = sortedGenera.length <= 3 || list.length <= 24 || Boolean($('search').value.trim()) || state.floweredThisYearOnly;

    state.groupItems = byGenus;
    container.innerHTML = sortedGenera.map((g) => {
      const items = byGenus.get(g);
      const isOpen = autoOpen || state.expandedGenera.has(g);
      // v1.6.9: closed groups are filled in when opened, so a big collection opens quickly
      const body = isOpen || g === UNNAMED_GENUS ? groupBody(items) : '<div class="group-lazy"></div>';
      return `
        <details class="genus-group${g === UNNAMED_GENUS ? ' unnamed-group' : ''}" data-genus="${esc(g)}" ${isOpen || g === UNNAMED_GENUS ? 'open' : ''}>
          <summary class="genus-title">
            <span>${esc(showGenus(g))}</span>
            <span class="fam-count">${esc(groupCount(items))}</span>
          </summary>
          ${body}
        </details>`;
    }).join('');
  }

  function groupCount(items) {
    const plants = items.filter(isPot).reduce((s, p) => s + (p.quantity || 1), 0);
    const wish = items.filter((p) => p.status === 'reference').length;
    const lost = items.filter((p) => p.status === 'deceased').length;
    const bits = [];
    if (plants) bits.push(`${plants} ${plants === 1 ? L('plant', 'plant') : L('plants', 'plante')}`);
    if (wish) bits.push(`${wish} ${L('wishlist', 'wenslys')}`);
    if (lost) bits.push(`${lost} ${L('lost', 'verloor')}`);
    return bits.join(' · ') || `${items.length}`;
  }

  function groupBody(items) {
    return state.view === 'list'
      ? `<div class="plant-list">${items.map(renderRow).join('')}</div>`
      : `<div class="plant-grid">${items.map(renderCard).join('')}</div>`;
  }
  function fillGroup(d) {
    const holder = d.querySelector(':scope > .group-lazy');
    const items = state.groupItems && state.groupItems.get(d.dataset.genus);
    if (holder && items) holder.outerHTML = groupBody(items);
  }

  function refreshAll() {
    setTimeout(ensureThumbs, 400);
    if (document.getElementById('saleCount')) renderSaleCount();
    renderLicence();
    renderWelcome();
    renderLastBackup();
    populateDropdowns();
    renderStats();
    renderDuePanel();
    renderLossPanel();
    renderCollection();
  }

  // ---------- record dialog ----------
  let workingPhotos = [];
  let workingFlowerLog = [];

  function switchDialogTab(tabName) {
    document.querySelectorAll('#recordDialog .tab-btn').forEach((btn) => {
      const active = btn.dataset.tab === tabName;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    document.querySelectorAll('#recordDialog .tab-panel').forEach((panel) => {
      panel.classList.toggle('hidden', panel.dataset.panel !== tabName);
    });
  }

  function photoThumb(ph, idx) {
    const ev = ph.eventId ? workingFlowerLog.find((e) => e.id === ph.eventId) : null;
    return `
      <div class="photo-item">
        <img src="${safeImageUrl(ph.dataUrl)}" alt="${esc(ph.label)}" data-zoom-working="${idx}">
        <div class="photo-item-foot">
          <span>${esc(ph.label)}${ev ? ` · 🌸 ${esc(fmtDate(ev.date))}` : ''}</span>
          <button type="button" class="smallbtn photo-del" data-remove-photo="${idx}" aria-label="${esc(L('Delete photo', 'Skrap foto'))}">🗑 ${esc(L('Delete', 'Skrap'))}</button>
        </div>
      </div>`;
  }

  function renderPhotoGallery() {
    setTimeout(() => updateUnnamedBox(), 0);
    const gal = $('photoGallery');
    if (!workingPhotos.length) {
      gal.innerHTML = '<div class="empty small">No photos attached yet. Add a flower face, corona macro or stem photo above.</div>';
      return;
    }
    gal.innerHTML = workingPhotos.map(photoThumb).join('');
  }

  function renderFlowerLog() {
    const list = $('flowerLogList');
    if (!workingFlowerLog.length) {
      list.innerHTML = '<div class="empty small">No flowering recorded yet. Use <strong>🌸 Flowering today</strong> on the plant card, or log a date below.</div>';
      return;
    }
    const sorted = [...workingFlowerLog].sort((a, b) => b.date.localeCompare(a.date));
    list.innerHTML = sorted.map((ev) => {
      const thumbs = workingPhotos
        .map((ph, idx) => ({ ph, idx }))
        .filter(({ ph }) => ph.eventId === ev.id)
        .map(({ ph, idx }) => `<img src="${safeImageUrl(ph.dataUrl)}" alt="${esc(ph.label)}" title="${esc(ph.label)}" data-zoom-working="${idx}">`)
        .join('');
      return `
        <div class="flower-event">
          <div class="flower-event-head">
            <strong>🌸 ${esc(fmtDate(ev.date))}</strong>
            <span>${esc(ev.note)}</span>
            <span class="btn-row" style="margin:0;flex:none">
              <button type="button" class="smallbtn" data-event-photo="${esc(ev.id)}">＋ Photo</button>
              <button type="button" class="smallbtn" data-del-event="${esc(ev.id)}">Delete</button>
            </span>
          </div>
          ${thumbs ? `<div class="flower-thumbs">${thumbs}</div>` : ''}
        </div>`;
    }).join('');
  }


  // ---------- built-in checklist picker ----------
  const OTHER = '__other';
  function checklist() { return window.STAPELIAD_CHECKLIST || {}; }

  function pickerGenera() {
    const set = new Set(Object.keys(checklist()));
    state.customNames.forEach((c) => set.add(c.genus));
    state.plants.forEach((p) => { if (p.genus && p.genus !== 'Unspecified' && p.genus !== UNNAMED_GENUS && !codeInName(p.genus)) set.add(p.genus); });
    return [...set].sort((a, b) => a.localeCompare(b));
  }

  function speciesFor(genus) {
    const set = new Set(checklist()[genus] || []);
    state.customNames.forEach((c) => { if (c.genus === genus) set.add(c.name); });
    state.plants.forEach((p) => { if (p.genus === genus && p.scientificName && !p.unnamed && !codeInName(p.scientificName)) set.add(p.scientificName); });
    return [...set].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
  }

  function populateGenusPick(selected) {
    const genera = pickerGenera();
    $('genusPick').innerHTML = '<option value="">— choose genus —</option>'
      + genera.map((g) => `<option value="${esc(g)}">${esc(g)} (${speciesFor(g).length})</option>`).join('')
      + `<option value="${NEWNAME}">➕ Add a new genus…</option>`;
    $('genusPick').value = selected || '';
  }

  function populateSpeciesPick(genus, selected) {
    const sel = $('speciesPick');
    if (!genus) {
      sel.innerHTML = '<option value="">— choose a genus first —</option>';
      sel.disabled = true;
      return;
    }
    sel.disabled = false;
    const list = genus === OTHER ? [] : speciesFor(genus);
    sel.innerHTML = (list.length ? '<option value="">— choose species —</option>' : '')
      + list.map((n) => `<option value="${esc(n)}">${esc(n.split(' ').slice(1).join(' '))}${isHybridKind(customKind(n)) ? ' ✚' : customKind(n) === 'new-species' ? ' 🆕' : customKind(n) ? ' ★' : ''}</option>`).join('')
      + (genus === OTHER ? '' : `<option value="${NEWNAME}">➕ Add a new species or hybrid…</option>`)
      + `<option value="${OTHER}">Not in the list — type the name…</option>`;
    sel.value = selected || (list.length ? '' : OTHER);
  }

  // Set both pickers to match whatever is in the genus / name fields.
  function syncPickersFromFields() {
    const name = $('scientificName').value.trim();
    const genus = $('genus').value.trim() || (name ? deriveGenus(name) : '');
    const genera = pickerGenera();
    if (!genus) {
      populateGenusPick('');
      $('genus').classList.add('hidden');
      populateSpeciesPick('', '');
      return;
    }
    if (genera.includes(genus)) {
      populateGenusPick(genus);
      $('genus').classList.add('hidden');
      $('genus').value = genus;
      const list = speciesFor(genus);
      populateSpeciesPick(genus, list.includes(name) ? name : (name ? OTHER : ''));
    } else {
      populateGenusPick(OTHER);
      $('genus').classList.remove('hidden');
      $('genus').value = genus;
      populateSpeciesPick(OTHER, OTHER);
    }
  }

  function afterNameChange() {
    const name = $('scientificName').value.trim();
    if (name && !$('acceptedName').value.trim() && SYNONYM_MAP[name]) $('acceptedName').value = SYNONYM_MAP[name];
    updateNameCheck();
    updateCodeBox();
    updateCitesHint();
  }

  function knownNameIndex() {
    const map = new Map();
    state.customNames.forEach((c) => { if (!map.has(normText(c.name))) map.set(normText(c.name), { name: c.name, plant: null, custom: c }); });
    Object.values(checklist()).flat().forEach((n) => {
      if (!map.has(normText(n))) map.set(normText(n), { name: n, plant: null });
    });
    state.plants.forEach((p) => {
      [p.scientificName, p.acceptedName].forEach((n) => {
        if (n && !map.has(normText(n))) map.set(normText(n), { name: n, plant: p });
      });
    });
    return map;
  }

  function closestNames(input, max = 3) {
    const q = normText(input);
    if (!q) return [];
    const idx = knownNameIndex();
    const scored = [];
    idx.forEach((v, key) => {
      const allowed = Math.min(4, Math.max(1, Math.floor(q.length / 5)));
      const d = editDistance(q, key, allowed);
      if (d <= allowed) scored.push({ name: v.name, d });
    });
    return scored.sort((a, b) => a.d - b.d || a.name.localeCompare(b.name)).slice(0, max).map((s) => s.name);
  }

  function updateNameCheck() {
    const el = $('nameCheck');
    const val = $('scientificName').value.trim();
    el.className = 'namecheck';
    if (!val) { el.innerHTML = ''; return; }
    const hit = knownNameIndex().get(normText(val));
    const ownId = $('recordId').value;
    if (hit && hit.custom) {
      el.classList.add('ok');
      const ck = hit.custom.kind;
      el.innerHTML = isHybridKind(ck)
        ? `✓ ${esc(ck === 'natural-hybrid' ? L('Your own natural hybrid', 'Jou eie natuurlike baster') : L('Your own hybrid', 'Jou eie baster'))}${hit.custom.parentage ? ` (${esc(hit.custom.parentage)})` : ''}.`
        : ck === 'new-species'
          ? `✓ ${esc(L('Your own new species (newly found, not in the list yet).', 'Jou eie nuwe spesie (pas gevind, nog nie in die lys nie).'))}`
          : `✓ ${esc(L('In your own list (added by you).', 'In jou eie lys (deur jou bygevoeg).'))}`;
      return;
    }
    if (hit) {
      const isSelf = Boolean(hit.plant && hit.plant.id === ownId && hit.plant.scientificName === val);
      const ref = state.plants.find((p) => p.status === 'reference' && normText(p.scientificName) === normText(val) && p.id !== ownId);
      el.classList.add('ok');
      el.innerHTML = `✓ In the checklist${hit.name !== val && !isSelf ? ` (<em>${esc(hit.name)}</em>)` : ''}.${ref ? ' This species is also on your wishlist.' : ''}`;
      return;
    }
    const sugg = closestNames(val);
    el.classList.add('warn');
    el.innerHTML = sugg.length
      ? `Not in your checklist. Did you mean: ${sugg.map((n) => `<button type="button" data-suggest="${esc(n)}">${esc(n)}</button>`).join('')}`
      : 'New name — not in your checklist. Check the spelling against a reference before printing a label.';
  }

  function updateCitesHint() {
    const genus = ($('genus').value.trim() || deriveGenus($('scientificName').value)).toLowerCase();
    const accepted = $('acceptedName').value.toLowerCase();
    const isHoodia = genus === 'hoodia' || accepted.includes('hoodia');
    if (isHoodia && !$('citesAppendix').value) $('citesAppendix').value = 'II';
    $('citesHint').textContent = isHoodia ? 'All Hoodia species are listed on CITES Appendix II.' : '';
    $('citesHint').className = isHoodia ? 'namecheck warn' : 'namecheck';
  }

  function updateLossBox() {
    const dead = $('status').value === 'deceased';
    $('lossBox').classList.toggle('hidden', !dead);
    if (dead && !$('lossDate').value) $('lossDate').value = todayISO();
  }

  function updateCodeBox() {
    const id = $('recordId').value;
    const p = id ? state.plants.find((x) => x.id === id) : null;
    const status = $('status').value;
    const potStatus = POT_STATUSES.includes(status) || status === 'deceased';
    const display = $('plantCodeDisplay');
    const hint = $('codeHint');
    $('printOneLabel').classList.toggle('hidden', !(p && p.plantCode));
    $('newCode').classList.toggle('hidden', !(p && p.plantCode));

    if (p && p.plantCode) {
      display.textContent = p.plantCode;
      const ls = labelStatus(p);
      const parts = [];
      if (ls === 'unprinted') parts.push(L('Not on the pot yet: write the code on the tag or print a label.', 'Nog nie op die pot nie: skryf die kode op die etiket of druk een.'));
      if (ls === 'ok') parts.push(p.labelHow === 'written' ? L(`Written on the pot ${fmtDate(p.labelPrintedAt)}.`, `Op die pot geskryf ${fmtDate(p.labelPrintedAt)}.`) : L(`Label printed ${fmtDate(p.labelPrintedAt)}.`, `Etiket gedruk ${fmtDate(p.labelPrintedAt)}.`));
      if (ls === 'outdated') parts.push(L('⚠ The name or code changed: write the new code on the pot or print a new label.', '⚠ Die naam of kode het verander: skryf die nuwe kode op die pot of druk ’n nuwe etiket.'));
      const typed = $('scientificName').value.trim();
      if (typed && typed !== p.scientificName && !p.plantCode.startsWith(codePrefix(typed) + '-')) {
        parts.push(L(`When you save, this plant gets a new code ${codePrefix(typed)}-··· to match the new name.`, `Wanneer jy stoor, kry hierdie plant ’n nuwe kode ${codePrefix(typed)}-··· wat by die nuwe naam pas.`));
      }
      if ((p.oldCodes || []).length) parts.push(L(`Old code ${p.oldCodes.join(', ')} still finds this plant.`, `Ou kode ${p.oldCodes.join(', ')} kry steeds hierdie plant.`));
      hint.textContent = parts.join(' ');
      $('codeWritten').classList.toggle('hidden', !(ls === 'unprinted' || ls === 'outdated'));
    } else if (potStatus) {
      const typed = $('scientificName').value.trim();
      display.textContent = typed ? `${codePrefix(typed)}-···` : '—';
      $('codeWritten').classList.add('hidden');
      hint.textContent = 'A permanent code is assigned when you save.';
    } else {
      display.textContent = '—';
      $('codeWritten').classList.add('hidden');
      hint.textContent = 'Wishlist entries don\'t get codes. A code is issued when the plant joins your collection.';
    }
  }

  // ---------- treatment form ----------
  function populateProductSelect() {
    const names = [...new Set(state.products.map((p) => p.name).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    $('myProductsList').innerHTML = names.map((n) => `<option value="${esc(n)}">`).join('');
  }

  function relevantTreatmentHistory() {
    const scope = $('tScope').value;
    const type = $('tType').value;
    const editId = $('tEditId').value;
    const plantId = $('recordId').value;
    const genus = ($('genus').value.trim() || deriveGenus($('scientificName').value)).toLowerCase();
    let pool;
    if (scope === 'specimen' && plantId) {
      const p = state.plants.find((x) => x.id === plantId);
      pool = p ? treatmentsForPlant(p) : [];
    } else if (scope === 'genus') {
      pool = state.treatments.filter((t) => t.scope === 'collection' || (t.scope === 'genus' && t.genus.toLowerCase() === genus));
    } else {
      pool = state.treatments.filter((t) => t.scope === 'collection');
    }
    return pool
      .filter((t) => t.id !== editId && t.type === type && t.dateTreated)
      .sort((a, b) => b.dateTreated.localeCompare(a.dateTreated));
  }

  // Without resistance groups, remind the collector when the same product is used repeatedly.
  function updateRotationHint() {
    const el = $('rotationHint');
    const product = $('tProduct').value.trim();
    el.classList.remove('ok', 'warn', 'info');
    if (!product || $('tType').value === 'Preventative') { el.classList.add('hidden'); return; }
    const key = normText(product);
    const recent = relevantTreatmentHistory().filter((t) => t.product).slice(0, 2);
    const same = recent.filter((t) => normText(t.product) === key);
    if (recent.length === 2 && same.length === 2) {
      el.classList.remove('hidden');
      el.classList.add('warn');
      el.innerHTML = `⚠ This would be the <strong>third treatment in a row</strong> with ${esc(product)} (last used ${esc(fmtDate(recent[0].dateTreated))} and ${esc(fmtDate(recent[1].dateTreated))}). Pests can become resistant — consider alternating with a product that works differently (check the label for its chemical group).`;
    } else if (same.length && normText(recent[0].product) === key) {
      el.classList.remove('hidden');
      el.classList.add('info');
      el.innerHTML = `Same product as your last treatment (${esc(fmtDate(recent[0].dateTreated))}). Fine for a follow-up, but consider alternating next round.`;
    } else {
      el.classList.add('hidden');
    }
  }

  function autoNextDue() {
    const interval = $('tInterval').value;
    if (interval) $('tNext').value = addDays($('tDate').value || todayISO(), interval);
  }

  function renderDialogTreatments() {
    const plantId = $('recordId').value;
    const genus = $('genus').value.trim() || deriveGenus($('scientificName').value);
    $('treatGenusLabel').textContent = plantId
      ? `Showing treatments for this specimen, genus ${genus || '—'}, and whole collection.`
      : 'New unsaved record: choose Genus or Whole collection, or save the plant first for pot-specific treatments.';

    const specimenOpt = $('tScope').querySelector('option[value="specimen"]');
    specimenOpt.disabled = !plantId;
    if (!plantId && $('tScope').value === 'specimen') $('tScope').value = 'genus';

    const matching = state.treatments.filter((t) => {
      if (t.scope === 'collection') return true;
      if (t.scope === 'genus') return genus && t.genus.toLowerCase() === genus.toLowerCase();
      return plantId && t.plantId === plantId;
    }).sort((a, b) => (b.dateTreated || '').localeCompare(a.dateTreated || ''));

    if (!matching.length) {
      $('treatmentList').innerHTML = '<div class="empty small">No treatments recorded for this specimen or genus yet.</div>';
    } else {
      $('treatmentList').innerHTML = matching.map((t) => {
        const badgeCls = t.type === 'Fungus' ? 'fungus' : t.type === 'Preventative' ? 'preventative' : 'pest';
        const scopeLabel = t.scope === 'collection' ? 'Whole collection' : t.scope === 'genus' ? `Genus: ${t.genus}` : 'This specimen';
        return `
          <div class="treat-row">
            <span class="badge ${badgeCls}">${esc(t.type)}</span>
            <div class="treat-main">
              <h3>${esc(t.issue || 'Treatment')} <span class="badge scope">${esc(scopeLabel)}</span></h3>
              <p>${esc(t.product || 'No product specified')}${t.intervalDays ? ` · every ${t.intervalDays} days` : ''}${t.notes ? ' — ' + esc(t.notes) : ''}</p>
            </div>
            <div class="treat-date">
              <small>${esc(fmtDate(t.dateTreated) || 'No date')}</small>
              ${t.nextDue && !t.done ? `<strong class="${isOverdue(t) ? 'overdue' : ''}">Due ${esc(fmtDate(t.nextDue))}</strong>` : ''}
              ${t.done ? '<small>✓ done</small>' : ''}
            </div>
            <div class="treat-actions">
              <button type="button" class="smallbtn" data-edit-treat="${esc(t.id)}">Edit</button>
              <button type="button" class="smallbtn" data-del-treat="${esc(t.id)}">Del</button>
            </div>
          </div>`;
      }).join('');
    }
    updateRotationHint();
  }

  function resetTreatmentForm() {
    $('tEditId').value = '';
    $('tType').value = 'Pest';
    $('tIssue').value = '';
    $('tProduct').value = '';
    $('tInterval').value = '';
    $('tDate').value = todayISO();
    $('tNext').value = '';
    $('tNotes').value = '';
    $('saveTreat').textContent = '＋ Add treatment';
    $('cancelTreatEdit').classList.add('hidden');
  }

  function openPlantDialog(plant = null, cloneFrom = null) {
    const src = plant || cloneFrom;
    const isEdit = Boolean(plant);
    $('dialogTitle').textContent = isEdit ? (plant.unnamed ? L('Add the name for this plant', 'Voeg die naam vir hierdie plant by') : `Edit: ${plant.scientificName}`) : cloneFrom ? `Another pot of ${showName(cloneFrom)}` : 'Add a plant';
    dialogUnnamed = isEdit && plant.unnamed ? plant.scientificName : '';
    $('correctBox').classList.toggle('hidden', !(isEdit && !plant.unnamed));
    $('recordId').value = isEdit ? plant.id : '';
    $('status').value = src ? (cloneFrom ? 'collection' : src.status) : 'collection';
    $('scientificName').value = src?.unnamed ? '' : (src?.scientificName || '');
    $('genus').value = src?.unnamed ? '' : (src?.genus || '');
    $('family').value = src?.family || 'Apocynaceae';
    $('acceptedName').value = src?.acceptedName || '';
    $('propagationType').value = cloneFrom ? 'cutting' : (src?.propagationType || '');
    $('dormancy').value = src?.dormancy || '';
    $('floweringSeason').value = src?.floweringSeason || '';
    $('acquiredDate').value = cloneFrom || !src ? todayISO() : (src?.acquiredDate || '');
    $('acquiredFrom').value = cloneFrom ? 'Own propagation' : (src?.acquiredFrom || '');
    $('quantity').value = cloneFrom ? 1 : (src?.quantity || 1);
    $('colourForm').value = src?.colourForm || '';
    $('forSale').checked = cloneFrom ? false : Boolean(src?.forSale);
    $('forSaleQty').value = src?.forSaleQty || 1;
    $('saleQtyWrap').classList.toggle('hidden', !$('forSale').checked);
    $('colourList').innerHTML = (isAf() ? COLOUR_FORMS_AF : COLOUR_FORMS_EN).map((c) => `<option value="${esc(c)}">`).join('');
    {
      const loc = $('locality'); const v = src?.locality || '';
      loc.querySelectorAll('option[data-old]').forEach((o) => o.remove());
      if (v && ![...loc.options].some((o) => o.value === v)) {
        const o = document.createElement('option'); o.value = v; o.textContent = v; o.dataset.old = '1';
        loc.insertBefore(o, loc.options[1]);
      }
      loc.value = v;
    }
    $('notes').value = isEdit ? (src?.notes || '') : '';
    $('lossDate').value = isEdit ? (src?.lossDate || '') : '';
    $('lossCause').value = isEdit ? (src?.lossCause || '') : '';
    $('lossNotes').value = isEdit ? (src?.lossNotes || '') : '';
    $('sourceLegality').value = src?.sourceLegality || '';
    $('permitNumber').value = src?.permitNumber || '';
    $('citesAppendix').value = src?.citesAppendix || '';
    $('sensitiveLocality').checked = Boolean(src?.sensitiveLocality);
    $('gps').value = src?.gps || '';
    $('gpsRow').classList.toggle('blurred', $('sensitiveLocality').checked);

    workingPhotos = isEdit ? src.photos.map((ph) => ({ ...ph })) : [];
    workingFlowerLog = isEdit ? src.floweringLog.map((ev) => ({ ...ev })) : [];
    $('fDate').value = todayISO();
    $('fNote').value = '';
    renderPhotoGallery();
    renderFlowerLog();
    updateUnnamedBox(isEdit, cloneFrom);

    $('deleteRecord').classList.toggle('hidden', !isEdit);
    $('cloneRecord').classList.toggle('hidden', !isEdit);
    resetTreatmentForm();
    populateProductSelect();
    $('tScope').value = isEdit ? 'specimen' : 'genus';
    renderDialogTreatments();
    syncPickersFromFields();
    updateLossBox();
    updateNameCheck();
    updateCitesHint();
    updateCodeBox();
    switchDialogTab('details');
    $('recordDialog').showModal();
  }

  let dialogUnnamed = '';
  let unnamedBoxMode = 'off';
  function updateUnnamedBox(isEdit, cloneFrom) {
    if (isEdit !== undefined) unnamedBoxMode = dialogUnnamed ? 'edit' : (!isEdit && !cloneFrom ? 'new' : 'named');
    const box = $('unnamedBox');
    if (!box) return;
    box.classList.toggle('hidden', unnamedBoxMode === 'off');
    if (unnamedBoxMode === 'off') return;
    const editing = unnamedBoxMode === 'edit';
    const named = unnamedBoxMode === 'named';
    box.classList.toggle('photo-box', named || unnamedBoxMode === 'new');
    $('unnamedTitle').textContent = named ? L('📷 Photos of this plant', '📷 Foto’s van hierdie plant') : editing ? L('🌱 This plant has no name yet', '🌱 Hierdie plant het nog nie ’n naam nie') : L('📷 Start with a photo', '📷 Begin met ’n foto');
    $('unnamedText').textContent = named
      ? L('Add more photos here. Tap a photo to see it big. Flowering dates and photo types are on the “Photos & flowers” tab.', 'Voeg hier nog foto’s by. Tik ’n foto om dit groot te sien. Blomdatums en fotosoorte is op die “Foto’s en blomme”-oortjie.')
      : editing
      ? L('Choose the genus and species below when you know them, then tap Save. Not sure yet? Just tap Save and it stays under “Not yet named”.', 'Kies die genus en spesie hieronder wanneer jy dit weet, en tik dan Stoor. Nog nie seker nie? Tik net Stoor en dit bly onder “Nog nie benoem nie”.')
      : L('Take or choose a photo, then pick the name below. Don’t know the name? Just tap ✅ Save plant: you can add the name later.', 'Neem of kies ’n foto en kies dan die naam hieronder. Ken jy nie die naam nie? Tik net ✅ Stoor plant: jy kan die naam later byvoeg.');
    $('unnamedCam').classList.toggle('hidden', editing);
    $('unnamedGallery').classList.toggle('hidden', editing);
    const n = workingPhotos.length;
    $('quickThumbs').innerHTML = workingPhotos.slice(0, 8).map((ph, k) => `<button type="button" class="qt" data-zoom-working="${k}" aria-label="${esc(L(`Photo ${k + 1}`, `Foto ${k + 1}`))}"><img src="${thumbSrc(ph)}" alt=""></button>`).join('') + (n > 8 ? `<span class="qt-more">+${n - 8}</span>` : '');
    $('unnamedCount').classList.toggle('hidden', editing || !n);
    $('unnamedCount').textContent = n === 1 ? L('✅ 1 photo added.', '✅ 1 foto bygevoeg.') : L(`✅ ${n} photos added.`, `✅ ${n} foto’s bygevoeg.`);
  }

  // ---------- photos ----------
  // v1.7.6: the viewer can step through every photo of a plant (swipe, arrows, or the little pictures)
  const lb = { list: [], i: 0, title: '' };
  let lbSwiped = 0;
  function openLightbox(dataUrl, caption) {
    if (!safeImageUrl(dataUrl)) return;
    openGallery([{ dataUrl, label: '' }], 0, caption || 'Specimen photograph');
  }
  function openGallery(photos, start = 0, title = '', from = null) {
    const all = photos || [];
    lb.from = from;   // { kind: 'plant', id } or { kind: 'working' }: where a deleted photo is removed from
    lb.orig = [];
    lb.list = all.filter((ph, k) => { const ok = ph && safeImageUrl(ph.dataUrl); if (ok) lb.orig.push(k); return ok; });
    if (!lb.list.length) return;
    const okStart = lb.orig.indexOf(start); if (okStart >= 0) start = okStart;
    $('lbDelete').classList.toggle('hidden', !from);
    $('lbDelete').textContent = `🗑 ${L('Delete', 'Skrap')}`;
    lb.i = Math.min(Math.max(0, start), lb.list.length - 1);
    lb.title = title;
    const many = lb.list.length > 1;
    ['lbPrev', 'lbNext', 'lbFoot'].forEach((id) => $(id).classList.toggle('hidden', !many));
    $('lbStrip').innerHTML = many ? lb.list.map((ph, k) => `<button type="button" data-lb="${k}" aria-label="${esc(L(`Photo ${k + 1}`, `Foto ${k + 1}`))}"><img src="${thumbSrc(ph) || safeImageUrl(ph.dataUrl)}" alt=""></button>`).join('') : '';
    $('lbSwipe').textContent = L('Swipe or tap ‹ › to see the other photos', 'Swiep of tik ‹ › om die ander foto’s te sien');
    lbShow();
    if (!$('photoLightbox').open) $('photoLightbox').showModal();
  }
  function lbShow() {
    const ph = lb.list[lb.i];
    $('lightboxImg').src = safeImageUrl(ph.dataUrl);
    $('lightboxBody').classList.remove('zoomed');
    const lab = ph.label ? (window.t ? window.t(ph.label) : ph.label) : '';
    $('lightboxCaption').textContent = [lb.title, lab].filter(Boolean).join(' — ');
    $('lbCount').textContent = L(`Photo ${lb.i + 1} of ${lb.list.length}`, `Foto ${lb.i + 1} van ${lb.list.length}`);
    $('lbPrev').disabled = lb.i === 0;
    $('lbNext').disabled = lb.i === lb.list.length - 1;
    $('lbStrip').querySelectorAll('[data-lb]').forEach((b) => b.classList.toggle('on', Number(b.dataset.lb) === lb.i));
    const on = $('lbStrip').querySelector('.on'); if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest', inline: 'center' });
  }
  async function lbDeleteCurrent() {
    if (!lb.from) return;
    if (!window.confirm(L('Delete this photo?', 'Skrap hierdie foto?'))) return;
    const k = lb.orig[lb.i];
    if (lb.from.kind === 'working') {
      workingPhotos.splice(k, 1);
      renderPhotoGallery();
      renderFlowerLog();
      showNotice(L('Photo deleted. Tap Save to keep the change.', 'Foto geskrap. Tik Stoor om die verandering te hou.'));
      openGallery(workingPhotos, Math.min(k, workingPhotos.length - 1), lb.title, lb.from);
    } else {
      const p = state.plants.find((x) => x.id === lb.from.id);
      if (!p) return;
      const photos = p.photos.filter((_, j) => j !== k);
      await savePlant({ ...p, photos });
      renderCollection();
      showNotice(L('Photo deleted.', 'Foto geskrap.'));
      openGallery(photos, Math.min(k, photos.length - 1), lb.title, lb.from);
    }
    if (!lb.list.length || !(lb.from.kind === 'working' ? workingPhotos.length : (state.plants.find((x) => x.id === lb.from.id) || { photos: [] }).photos.length)) $('photoLightbox').close();
  }
  function lbStep(n) {
    const j = lb.i + n;
    if (j < 0 || j >= lb.list.length) return;
    lb.i = j; lbShow();
  }

  function resizeImage(file, macro = false, maxOverride = 0) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        try {
          const maxDim = maxOverride || (macro ? (CFG.maxMacroDimension || 2400) : (CFG.maxPhotoDimension || 1200));
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            const ratio = Math.min(maxDim / width, maxDim / height);
            width = Math.round(width * ratio);
            height = Math.round(height * ratio);
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          canvas.getContext('2d').drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/jpeg', macro ? (CFG.macroQuality || 0.9) : (CFG.photoQuality || 0.82)));
        } catch (err) {
          reject(err);
        } finally {
          URL.revokeObjectURL(url);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('Could not decode image'));
      };
      img.src = url;
    });
  }

  // ---------- v1.6.8 photo enhancement (natural colour, automatic brightness) ----------
  // Runs in enhance-worker.js so the screen stays smooth. Colours are never shifted (true colour forms).
  const ENH_KEY = 'stapeliad-enhance';
  const enh = { on: CFG.enhanceDefault !== false, style: 'auto', amount: 100, worker: null, failed: false, seq: 0, waiting: new Map() };
  try {
    const s = JSON.parse(localStorage.getItem(ENH_KEY) || 'null');
    if (s && typeof s === 'object') {
      if (typeof s.on === 'boolean') enh.on = s.on;
      if (['auto', 'crisp', 'corona', 'coronaClean', 'insects', 'dew', 'rich', 'dark', 'soft', 'green'].includes(s.style)) enh.style = s.style;
      if (Number.isFinite(s.amount)) enh.amount = Math.max(0, Math.min(100, s.amount));
    }
  } catch (_) { /* storage blocked */ }
  function saveEnh() { try { localStorage.setItem(ENH_KEY, JSON.stringify({ on: enh.on, style: enh.style, amount: enh.amount })); } catch (_) { /* ignore */ } }
  const enhOriginals = new Map();   // photo object -> { orig, enh } while the camera is open (never saved)

  function enhWorker() {
    if (enh.worker || enh.failed) return enh.worker;
    try {
      enh.worker = new Worker('enhance-worker.js');
      enh.worker.onmessage = (e) => { const cb = enh.waiting.get(e.data.id); if (cb) { enh.waiting.delete(e.data.id); cb(e.data); } };
      enh.worker.onerror = () => {
        enh.failed = true; enh.worker = null;
        enh.waiting.forEach((cb) => cb({ ok: false })); enh.waiting.clear();
      };
    } catch (_) { enh.failed = true; enh.worker = null; }
    return enh.worker;
  }

  function enhanceCanvas(canvas, label) {
    const w = enhWorker();
    if (!w) return Promise.resolve(false);
    const ctx = canvas.getContext('2d');
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const style = state.advanced ? enh.style : 'auto';
    const amount = state.advanced ? enh.amount / 100 : 1;
    return new Promise((resolve) => {
      const id = ++enh.seq;
      const timer = setTimeout(() => { enh.waiting.delete(id); resolve(false); }, 45000);
      enh.waiting.set(id, (m) => {
        clearTimeout(timer);
        if (m.ok) { ctx.putImageData(new ImageData(new Uint8ClampedArray(m.buf), m.w, m.h), 0, 0); resolve(true); } else resolve(false);
      });
      try { w.postMessage({ id, w: canvas.width, h: canvas.height, buf: img.data.buffer, style, label, amount }, [img.data.buffer]); }
      catch (_) { clearTimeout(timer); enh.waiting.delete(id); resolve(false); }
    });
  }

  async function decodeToCanvas(file, maxDim) {
    let src = null, w = 0, h = 0, close = null;
    try {
      src = await createImageBitmap(file, { imageOrientation: 'from-image' });
      w = src.width; h = src.height; close = () => { if (src.close) src.close(); };
    } catch (_) {
      src = await new Promise((res, rej) => {
        const u = URL.createObjectURL(file); const im = new Image();
        im.onload = () => { URL.revokeObjectURL(u); res(im); };
        im.onerror = () => { URL.revokeObjectURL(u); rej(new Error('Could not decode image')); };
        im.src = u;
      });
      w = src.naturalWidth; h = src.naturalHeight;
    }
    if (w > maxDim || h > maxDim) { const r = Math.min(maxDim / w, maxDim / h); w = Math.round(w * r); h = Math.round(h * r); }
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    c.getContext('2d').drawImage(src, 0, 0, w, h);
    if (close) close();
    return c;
  }

  async function processPhoto(file, macro, label, keepOriginal) {
    const maxDim = macro ? (CFG.maxMacroDimension || 2400) : (CFG.maxPhotoDimension || 1200);
    const q = macro ? (CFG.macroQuality || 0.9) : (CFG.photoQuality || 0.82);
    const c = await decodeToCanvas(file, maxDim);
    const original = keepOriginal ? c.toDataURL('image/jpeg', q) : '';
    const ok = await enhanceCanvas(c, label);
    return { dataUrl: c.toDataURL('image/jpeg', q), original: ok ? original : '', enhanced: ok };
  }

  async function filesToPhotos(files, label, eventId = '', opts = {}) {
    const out = [];
    const macro = label === MACRO_LABEL;
    const doEnh = enh.on && opts.enhance !== false;
    for (const f of files) {
      try {
        const ph = { id: uuid(), label, dataUrl: '', eventId, macro, takenAt: opts.live ? todayISO() : ((await photoDate(f)) || todayISO()) };
        if (doEnh) {
          const r = await processPhoto(f, macro, label, opts.keepOriginal);
          ph.dataUrl = r.dataUrl;
          if (r.original) enhOriginals.set(ph, { orig: r.original, enh: r.dataUrl });
        } else {
          ph.dataUrl = await resizeImage(f, macro);
        }
        ph.thumb = await makeThumb(ph.dataUrl);
        out.push(ph);
      } catch (err) {
        showNotice(`Could not process image ${f.name || 'from camera'}: ${err.message}`);
      }
    }
    return out;
  }


  // ---------- in-app camera with macro mode ----------
  const cam = { stream: null, track: null, caps: {}, label: 'Flower face', onPhotos: null, count: 0, torch: false, busy: false };

  function cameraSupported() { return Boolean(navigator.mediaDevices?.getUserMedia); }

  // Falls back to the phone's own camera app (must be called inside a tap).
  function openNativeCamera(label, onPhotos) {
    state.captureLabel = label;
    state.nativeOnPhotos = onPhotos;
    $('captureInput').value = '';
    $('captureInput').click();
  }

  // v1.6.9 r5: explain how to come back before handing over to the phone's own camera.
  const NATIVE_TIP_KEY = 'stapeliad-native-tip';
  let nativePending = null;
  function nativeCameraWithTip(label, onPhotos) {
    let hide = false;
    try { hide = localStorage.getItem(NATIVE_TIP_KEY) === 'hide'; } catch (_) { /* ignore */ }
    if (hide) { openNativeCamera(label, onPhotos); return; }
    nativePending = { label, onPhotos };
    $('nativeCamNoShow').checked = false;
    $('nativeCamDialog').showModal();
  }

  // v1.7.6: some phones (e.g. newer Samsung Galaxy models) hang on parts of the in-app camera.
  // Every camera step now has a time limit with a simpler fallback, and the collector can choose the phone's own camera app.
  const NATIVE_PREF_KEY = 'stapeliad-use-phone-camera';
  function prefersNativeCamera() { try { return localStorage.getItem(NATIVE_PREF_KEY) === '1'; } catch (_) { return false; } }
  function setNativePref(on) { try { if (on) localStorage.setItem(NATIVE_PREF_KEY, '1'); else localStorage.removeItem(NATIVE_PREF_KEY); } catch (_) { /* ignore */ } document.querySelectorAll('.native-pref-box').forEach((b) => { b.checked = on; }); }
  function timeLimit(promise, ms, what) {
    let t;
    return Promise.race([promise, new Promise((_, rej) => { t = setTimeout(() => rej(Object.assign(new Error(`${what} took too long`), { name: 'TimeoutError' })), ms); })])
      .finally(() => clearTimeout(t));
  }
  function camFailed(reason) {
    $('camShutter').disabled = true;
    $('cameraStatus').innerHTML = L(
      `The in-app camera did not start on this phone (${esc(reason)}). Tap <strong>📷 Phone camera app</strong> below to use your phone’s own camera. Tick “Always use my phone’s camera app” so it goes straight there next time.`,
      `Die kamera in die app het nie op hierdie foon begin nie (${esc(reason)}). Tik <strong>📷 Foon se kameratoep</strong> hieronder om jou foon se eie kamera te gebruik. Merk “Gebruik altyd my foon se kameratoep” sodat dit volgende keer reguit soontoe gaan.`);
    $('camNative').classList.add('pulse-native');
    $('camNativePrefRow').classList.remove('hidden');
    $('cameraStage').classList.add('hidden');
    $('camShutter').classList.add('hidden');
    setTimeout(() => $('cameraStatus').scrollIntoView({ block: 'center' }), 50);
  }

  async function cameraShowsLight(v, ms) {
    const c = document.createElement('canvas'); c.width = 32; c.height = 24;
    const g = c.getContext('2d', { willReadFrequently: true });
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      try {
        g.drawImage(v, 0, 0, 32, 24);
        const px = g.getImageData(0, 0, 32, 24).data;
        let max = 0;
        for (let i = 0; i < px.length; i += 4) max = Math.max(max, px[i], px[i + 1], px[i + 2]);
        if (max > 14) return true;
      } catch (_) { return true; }   // can't check: assume it works
      await new Promise((r) => setTimeout(r, 200));
    }
    return false;
  }

  let camHelpThen = null;
  function openCamera(opts) {
    if (!cameraSupported() || prefersNativeCamera()) { openCameraNow(opts); return; }
    let seen = false;
    try { seen = localStorage.getItem('stapeliad-cam-help') === '1'; } catch (_) { /* ignore */ }
    const go = () => { try { localStorage.setItem('stapeliad-cam-help', '1'); } catch (_) { /* ignore */ } openCameraNow(opts); };
    if (seen || !navigator.permissions || !navigator.permissions.query) { if (!seen) { camHelpThen = go; $('camHelpDialog').showModal(); } else openCameraNow(opts); return; }
    navigator.permissions.query({ name: 'camera' }).then((st) => {
      if (st.state === 'granted') go(); else { camHelpThen = go; $('camHelpDialog').showModal(); }
    }).catch(() => { camHelpThen = go; $('camHelpDialog').showModal(); });
  }
  function openCameraNow({ label = 'Flower face', title = 'Take photo', onPhotos }) {
    if (!cameraSupported() || prefersNativeCamera()) { nativeCameraWithTip(label, onPhotos); return; }
    $('camNative').classList.remove('pulse-native');
    $('camNativePrefRow').classList.add('hidden');
    $('cameraStage').classList.remove('hidden');
    $('camShutter').classList.remove('hidden');
    cam.onPhotos = onPhotos;
    cam.count = 0;
    cam.torch = false;
    cam.cur = {};
    $('cameraTitle').textContent = title;
    $('camThumbs').innerHTML = '';
    cam.photos = [];
    $('camHint').textContent = '';
    syncCamOpts();
    startMotion();
    $('cameraStatus').textContent = 'Starting camera…';
    $('camShutter').disabled = false;
    ['zoomWrap', 'focusWrap', 'camTorch'].forEach((id) => $(id).classList.add('hidden'));
    $('cameraDialog').showModal();
    setCamLabel(label, false);
    startCameraStream();
  }

  async function startCameraStream() {
    // Try the sharpest setting first, then simpler ones. A phone that refuses or freezes on one gets the next.
    const tries = [
      { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } },
      { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
      { facingMode: 'environment' },
      true
    ];
    let lastErr = null, timeouts = 0;
    for (const video of tries) {
      if (!$('cameraDialog').open) return;
      let stream = null;
      try {
        stream = await timeLimit(navigator.mediaDevices.getUserMedia({ video, audio: false }), 10000, 'Starting the camera');
        if (!$('cameraDialog').open) { stream.getTracks().forEach((t) => t.stop()); return; }
        const v = $('cameraVideo');
        v.srcObject = stream;
        await timeLimit(v.play(), 5000, 'Showing the picture').catch(() => {});
        // wait for real pictures from the camera, not just an empty stream
        const t0 = Date.now();
        while (!v.videoWidth && Date.now() - t0 < 4000) await new Promise((r) => setTimeout(r, 100));
        if (!v.videoWidth) throw Object.assign(new Error('the camera sent no picture'), { name: 'NoPicture' });
        // v1.7.6: some Samsung phones send a picture that stays completely black. Look for ~3 s before giving up on this setting.
        if (!(await cameraShowsLight(v, 3000))) throw Object.assign(new Error(L('the camera showed only a black picture', 'die kamera het net ’n swart prent gewys')), { name: 'BlackPicture' });
        cam.stream = stream;
        cam.track = stream.getVideoTracks()[0];
        $('cameraStatus').textContent = '';
        try { cam.caps = typeof cam.track.getCapabilities === 'function' ? cam.track.getCapabilities() : {}; } catch (_) { cam.caps = {}; }
        try { setupCamControls(); } catch (_) { /* controls are optional */ }
        await timeLimit(applyCamMode(), 6000, 'Setting focus').catch(() => {});
        return;
      } catch (err) {
        lastErr = err;
        if (stream) stream.getTracks().forEach((t) => t.stop());
        $('cameraVideo').srcObject = null;
        if (err && (err.name === 'NotAllowedError' || err.name === 'SecurityError')) break;   // permission refused: trying again won't help
        if (err && err.name === 'TimeoutError' && ++timeouts >= 2) break;   // a camera that hangs twice won't start: offer the phone's camera app
      }
    }
    if (lastErr && lastErr.name === 'NotAllowedError') {
      $('camShutter').disabled = true;
      $('camShutter').classList.add('hidden');
      $('cameraStage').classList.add('hidden');
      $('cameraStatus').innerHTML = L(
        '<strong>The camera is switched off for this app.</strong><br>To switch it on: tap the <b>🔒 or ⓘ</b> next to the web address (or in the installed app: <b>⋮ › App info › Permissions › Camera › Allow</b>), then come back and tap Take photo again.<br>Or tap <strong>📷 Phone camera app</strong> below.',
        '<strong>Die kamera is vir hierdie app afgeskakel.</strong><br>Om dit aan te skakel: tik die <b>🔒 of ⓘ</b> langs die webadres (of in die geïnstalleerde app: <b>⋮ › App-inligting › Toestemmings › Kamera › Laat toe</b>), kom dan terug en tik weer Neem foto.<br>Of tik <strong>📷 Foon se kameratoep</strong> hieronder.');
      $('camNative').classList.add('pulse-native');
      return;
    }
    camFailed(lastErr && lastErr.name === 'NotAllowedError'
      ? L('camera permission was not given', 'kamera-toestemming is nie gegee nie')
      : lastErr && lastErr.name === 'TimeoutError' ? L('it took too long', 'dit het te lank gevat')
        : lastErr && lastErr.name === 'BlackPicture' ? L('it showed only a black screen', 'dit het net ’n swart skerm gewys')
        : (lastErr && (lastErr.message || lastErr.name)) || 'unknown');
  }

  function stopCamera() {
    closeReview();
    stopMotion();
    if (cancelWait) cancelWait();
    hideRing();
    enhOriginals.clear();
    if (cam.stream) cam.stream.getTracks().forEach((t) => t.stop());
    cam.stream = null;
    cam.track = null;
    $('cameraVideo').srcObject = null;
  }

  function setupCamControls() {
    const c = cam.caps;
    const settings = cam.track?.getSettings ? cam.track.getSettings() : {};
    if (c.zoom && c.zoom.max > c.zoom.min) {
      const z = $('camZoom');
      z.min = c.zoom.min; z.max = c.zoom.max; z.step = c.zoom.step || 0.1;
      z.value = settings.zoom || c.zoom.min;
      $('zoomWrap').classList.remove('hidden');
    }
    if (c.focusDistance && Array.isArray(c.focusMode) && c.focusMode.includes('manual')) {
      const f = $('camFocus');
      f.min = c.focusDistance.min; f.max = c.focusDistance.max; f.step = c.focusDistance.step || 0.001;
      f.value = settings.focusDistance || c.focusDistance.min;
    }
    $('camTorch').classList.toggle('hidden', !c.torch);
  }

  function setCamLabel(label, apply = true) {
    cam.label = label;
    document.querySelectorAll('[data-cam-label]').forEach((b) => b.classList.toggle('active', b.dataset.camLabel === label));
    const macro = label === MACRO_LABEL;
    $('cameraMode').textContent = macro ? '🔬 Macro — corona close-up' : label;
    $('macroGuide').classList.toggle('hidden', !macro);
    $('cameraStage').classList.toggle('macro', macro);
    if (apply) applyCamMode();
  }

  // v1.6.9: each call ADDS to the camera's settings (light, zoom, focus, exposure) instead of replacing them,
  // so switching the light on no longer cancels macro focus, and the darker exposure no longer switches the light off.
  async function applyCamConstraint(adv) {
    if (!cam.track || !Object.keys(adv).length) return false;
    const merged = { ...(cam.cur || {}), ...adv };
    try { await timeLimit(cam.track.applyConstraints({ advanced: [merged] }), 2500, 'Camera setting'); cam.cur = merged; return true; }
    catch (_) {
      try { if (cam.cur && Object.keys(cam.cur).length) await timeLimit(cam.track.applyConstraints({ advanced: [cam.cur] }), 2500, 'Camera setting'); } catch (_) { /* keep going */ }
      return false;
    }
  }

  async function applyCamMode() {
    if (!cam.track) return;
    const c = cam.caps;
    cam.cur = cam.torch ? { torch: true } : {};   // new photo type: fresh focus/zoom/exposure, keep the light as it is
    const macro = cam.label === MACRO_LABEL;
    const canManualFocus = Boolean(c.focusDistance && Array.isArray(c.focusMode) && c.focusMode.includes('manual'));
    const adv = {};
    const notes = [];
    if (macro) {
      if (canManualFocus) { adv.focusMode = 'manual'; adv.focusDistance = c.focusDistance.min; notes.push('closest focus'); }
      else if (Array.isArray(c.focusMode) && c.focusMode.includes('continuous')) adv.focusMode = 'continuous';
      if (c.zoom && c.zoom.max >= 2) { adv.zoom = Math.max(c.zoom.min, 2); notes.push('2× zoom'); }
    } else {
      if (Array.isArray(c.focusMode) && c.focusMode.includes('continuous')) adv.focusMode = 'continuous';
      if (c.zoom) adv.zoom = Math.max(c.zoom.min, 1);
    }
    await applyCamConstraint(adv);
    // v1.6.8: a little darker than the phone's own guess, so white and yellow flowers keep their detail
    cam.darker = false;
    const ec = c.exposureCompensation;
    if (ec && typeof ec.min === 'number' && typeof ec.max === 'number' && ec.max > ec.min) {
      const want = cam.label === 'Stem / habit' ? (CFG.stemExposureComp ?? -0.3) : (CFG.cameraExposureComp ?? -0.7);
      const st = ec.step || 0.1;
      const val = Math.max(ec.min, Math.min(ec.max, Math.round(want / st) * st));
      cam.darker = await applyCamConstraint({ exposureCompensation: val }) && val < 0;
    }
    if (adv.zoom) $('camZoom').value = adv.zoom;
    if (adv.focusDistance !== undefined) $('camFocus').value = adv.focusDistance;
    $('focusWrap').classList.toggle('hidden', !(macro && canManualFocus));

    $('cameraStatus').innerHTML = macro
      ? (notes.length
        ? `<strong>Macro mode:</strong> ${notes.join(' + ')}. Hold the phone about 10 cm from the corona, slide <em>Focus</em> until the hairs and papillae are sharp, then hold still and tap ● Take photo. Saved at high resolution.`
        : '<strong>Macro mode:</strong> this browser can\'t control focus or zoom. Move back until the corona is sharp — the photo is saved at high resolution so you can zoom in later. For the sharpest close-up, tap <strong>Phone camera app</strong> and use its own macro mode.')
      : 'Tap ● Take photo. Choose <strong>🔬 Macro</strong> for close-ups of the corona.';
    $('camExpNote').classList.toggle('hidden', !cam.darker);
  }

  // ---------- v1.6.8 steady shot, timer, best-of-burst ----------
  const CAMOPT_KEY = 'stapeliad-cam-opts';
  const camOpts = { steady: true, timer: false };
  try {
    const s = JSON.parse(localStorage.getItem(CAMOPT_KEY) || 'null');
    if (s && typeof s === 'object') { if (typeof s.steady === 'boolean') camOpts.steady = s.steady; if (typeof s.timer === 'boolean') camOpts.timer = s.timer; }
  } catch (_) { /* ignore */ }
  function saveCamOpts() { try { localStorage.setItem(CAMOPT_KEY, JSON.stringify(camOpts)); } catch (_) { /* ignore */ } }

  function syncCamOpts() {
    const set = (id, on, label) => { const b = $(id); b.setAttribute('aria-pressed', String(on)); b.classList.toggle('active', on); b.textContent = `${label}: ${on ? 'On' : 'Off'}`; };
    set('camEnhance', enh.on, '✨ Enhance');
    set('camSteady', camOpts.steady, '✋ Steady shot');
    set('camTimer', camOpts.timer, '⏱ 2 s timer');
    $('camStyle').value = enh.style;
    $('camAmount').value = enh.amount;
    $('camStyleWrap').classList.toggle('dim', !enh.on);
  }

  const motion = { seen: false, rate: 0, handler: null, asked: false };
  function startMotion() {
    if (motion.handler || typeof window.DeviceMotionEvent === 'undefined') return;
    motion.handler = (e) => {
      const r = e.rotationRate;
      if (!r || (r.alpha == null && r.beta == null && r.gamma == null)) return;
      const v = Math.sqrt((r.alpha || 0) ** 2 + (r.beta || 0) ** 2 + (r.gamma || 0) ** 2);
      motion.rate = motion.seen ? motion.rate * 0.6 + v * 0.4 : v;
      motion.seen = true;
    };
    window.addEventListener('devicemotion', motion.handler);
  }
  function stopMotion() {
    if (motion.handler) window.removeEventListener('devicemotion', motion.handler);
    motion.handler = null; motion.seen = false; motion.rate = 0;
  }

  let cancelWait = null, shutterBusy = false;
  const RING_LEN = 276.46;
  function showRing(fill, text) {
    $('steadyRing').classList.remove('hidden');
    $('steadyFill').style.strokeDashoffset = String(RING_LEN * (1 - Math.max(0, Math.min(1, fill))));
    if (text != null && $('steadyTxt').textContent !== text) $('steadyTxt').textContent = text;
  }
  function hideRing() { $('steadyRing').classList.add('hidden'); }

  function countdown(sec) {
    return new Promise((resolve) => {
      const t0 = performance.now(); let raf = 0;
      const done = () => { cancelAnimationFrame(raf); cancelWait = null; resolve(); };
      cancelWait = done;
      const tick = () => {
        const left = sec - (performance.now() - t0) / 1000;
        if (left <= 0) { done(); return; }
        showRing(1 - left / sec, String(Math.ceil(left)));
        raf = requestAnimationFrame(tick);
      };
      tick();
    });
  }

  function waitSteady() {
    const TH = CFG.steadyThreshold || 4, HOLD = 300, MAX = 3500;
    return new Promise((resolve) => {
      const t0 = performance.now(); let still = 0, last = t0, raf = 0;
      const done = () => { cancelAnimationFrame(raf); cancelWait = null; resolve(); };
      cancelWait = done;
      const tick = () => {
        const now = performance.now(), dt = now - last; last = now;
        still = motion.rate < TH ? still + dt : 0;
        if (still >= HOLD || now - t0 >= MAX) { done(); return; }
        showRing(Math.max(still / HOLD, 1 - Math.min(1, motion.rate / (TH * 4))), 'Hold still…');
        raf = requestAnimationFrame(tick);
      };
      tick();
    });
  }

  async function onShutter() {
    if (cancelWait) { cancelWait(); return; }          // second tap: take it now
    if (!cam.track || cam.busy || shutterBusy) return;
    shutterBusy = true;
    try {
      if (camOpts.steady && !motion.asked && typeof window.DeviceMotionEvent !== 'undefined' && typeof window.DeviceMotionEvent.requestPermission === 'function') {
        motion.asked = true;
        try { if (await window.DeviceMotionEvent.requestPermission() === 'granted') { stopMotion(); startMotion(); } } catch (_) { /* ignore */ }
      }
      if (camOpts.timer) await countdown(2);
      if (camOpts.steady && motion.seen) await waitSteady();
      hideRing();
      await takeCamPhoto();
    } finally { shutterBusy = false; cancelWait = null; hideRing(); }
  }

  // Sharpness of the middle of a frame (where the macro circle is): higher = sharper.
  function sharpness(src) {
    const S = 320, c = document.createElement('canvas'); c.width = S; c.height = S;
    const x = c.getContext('2d', { willReadFrequently: true });
    const sw = src.videoWidth || src.width, sh = src.videoHeight || src.height, side = Math.min(sw, sh) * 0.5;
    x.drawImage(src, (sw - side) / 2, (sh - side) / 2, side, side, 0, 0, S, S);
    const d = x.getImageData(0, 0, S, S).data, g = new Float32Array(S * S);
    for (let i = 0; i < S * S; i++) g[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
    let sum = 0, sq = 0, n = 0;
    for (let y = 1; y < S - 1; y++) for (let xx = 1; xx < S - 1; xx++) {
      const i = y * S + xx, l = 4 * g[i] - g[i - 1] - g[i + 1] - g[i - S] - g[i + S];
      sum += l; sq += l * l; n++;
    }
    const m = sum / n; return sq / n - m * m;
  }

  async function grabBurst(n) {
    const v = $('cameraVideo'), frames = [];
    try {
      for (let i = 0; i < n; i++) {
        const bmp = await createImageBitmap(v);
        frames.push({ bmp, score: sharpness(bmp), rate: motion.seen ? motion.rate : 0 });
        if (i < n - 1) await new Promise((r) => setTimeout(r, 90));
      }
      frames.sort((a, b) => b.score - a.score);
      const best = frames[0];
      const c = document.createElement('canvas'); c.width = best.bmp.width; c.height = best.bmp.height;
      c.getContext('2d').drawImage(best.bmp, 0, 0);
      const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.95));
      return blob ? { blob, rate: best.rate, n } : null;
    } finally { frames.forEach((f) => { if (f.bmp.close) f.bmp.close(); }); }
  }

  function camThumbHtml(ph) {
    return `<button type="button" class="cam-thumb" data-cam-ph="${esc(ph.id)}" title="${esc(ph.label)}">
      <img src="${safeImageUrl(ph.dataUrl)}" alt="${esc(ph.label)}">${enhOriginals.has(ph) ? '<span class="cam-badge">✨</span>' : ''}</button>`;
  }

  function refreshPhotoLists() {
    try { renderPhotoGallery(); } catch (_) { /* form not open */ }
    try { renderFlowerShots(); } catch (_) { /* flowering dialog not open */ }
  }

  // Switch a just-taken photo between its enhanced and original version.
  function setCamVersion(ph, wantOriginal) {
    const pair = enhOriginals.get(ph);
    if (!pair) return;
    const next = wantOriginal ? pair.orig : pair.enh;
    if (ph.dataUrl === next) return;
    ph.dataUrl = next;
    makeThumb(ph.dataUrl).then((th) => { if (th) ph.thumb = th; refreshPhotoLists(); });
    const btn = $('camThumbs').querySelector(`[data-cam-ph="${CSS.escape(ph.id)}"]`);
    if (btn) {
      btn.querySelector('img').src = safeImageUrl(ph.dataUrl);
      const b = btn.querySelector('.cam-badge'); if (b) b.textContent = wantOriginal ? 'Original' : '✨';
      btn.classList.toggle('orig', wantOriginal);
    }
    refreshPhotoLists();
  }

  function deleteCamPhoto(ph) {
    cam.photos = (cam.photos || []).filter((p) => p !== ph);
    const wi = workingPhotos.findIndex((p) => p === ph || p.id === ph.id);
    if (wi >= 0) workingPhotos.splice(wi, 1);
    if (Array.isArray(state.flowerShots)) {
      const fi = state.flowerShots.findIndex((p) => p === ph || p.id === ph.id);
      if (fi >= 0) state.flowerShots.splice(fi, 1);
    }
    enhOriginals.delete(ph);
    cam.count = Math.max(0, cam.count - 1);
    const btn = $('camThumbs').querySelector(`[data-cam-ph="${CSS.escape(ph.id)}"]`);
    if (btn) btn.remove();
    refreshPhotoLists();
  }

  // ---------- review screen: zoom, compare, keep or delete ----------
  const rv = { i: 0, s: 1, x: 0, y: 0, pts: new Map(), pinch: null, lastTap: 0, moved: false };
  function rvPhoto() { return (cam.photos || [])[rv.i]; }
  function rvApply() {
    const st = $('rvStage'), W = st.clientWidth, H = st.clientHeight;
    const mx = (rv.s - 1) * W / 2, my = (rv.s - 1) * H / 2;
    rv.x = Math.max(-mx, Math.min(mx, rv.x)); rv.y = Math.max(-my, Math.min(my, rv.y));
    $('rvImg').style.transform = `translate(${rv.x}px, ${rv.y}px) scale(${rv.s})`;
  }
  function rvZoom(s, cx, cy) {
    const st = $('rvStage').getBoundingClientRect();
    const ns = Math.max(1, Math.min(6, s));
    if (cx == null) { cx = st.width / 2; cy = st.height / 2; }
    const px = cx - st.width / 2, py = cy - st.height / 2;   // keep the point under the finger in place
    rv.x = px - (px - rv.x) * (ns / rv.s); rv.y = py - (py - rv.y) * (ns / rv.s);
    rv.s = ns; if (ns === 1) { rv.x = 0; rv.y = 0; }
    rvApply();
  }
  function rvShow() {
    const list = cam.photos || [], ph = rvPhoto();
    if (!ph) { closeReview(); return; }
    rv.s = 1; rv.x = 0; rv.y = 0;
    $('rvImg').src = safeImageUrl(ph.dataUrl);
    $('rvImg').style.transform = '';
    $('rvCount').textContent = `Photo ${rv.i + 1} of ${list.length}`;
    $('rvPrev').hidden = rv.i <= 0; $('rvNext').hidden = rv.i >= list.length - 1;
    const pair = enhOriginals.get(ph), isOrig = Boolean(pair) && ph.dataUrl === pair.orig;
    $('rvSeg').classList.toggle('hidden', !pair);
    $('rvEnh').setAttribute('aria-pressed', String(!isOrig)); $('rvOrig').setAttribute('aria-pressed', String(isOrig));
  }
  function openReview(id) {
    const i = (cam.photos || []).findIndex((p) => p.id === id);
    if (i < 0) return;
    rv.i = i; $('camReview').classList.remove('hidden'); rvShow();
    $('rvTip').classList.remove('hidden'); setTimeout(() => $('rvTip').classList.add('hidden'), 2500);
    $('rvKeep').focus();
  }
  function closeReview() { $('camReview').classList.add('hidden'); rv.pts.clear(); rv.pinch = null; }

  async function takeCamPhoto() {
    if (!cam.track || cam.busy) return;
    cam.busy = true;
    $('camShutter').disabled = true;
    try {
      let blob = null, burst = null;
      let rateAtShot = motion.seen ? motion.rate : 0;
      const v0 = $('cameraVideo');
      const nBurst = CFG.burstFrames || 4;
      if (cam.label === MACRO_LABEL && nBurst > 1 && v0.videoWidth >= 1600) {
        try { burst = await grabBurst(nBurst); } catch (_) { burst = null; }
        if (burst) { blob = burst.blob; rateAtShot = burst.rate; }
      }
      if (!blob && 'ImageCapture' in window && !cam.skipImageCapture) {
        try { blob = await timeLimit(new window.ImageCapture(cam.track).takePhoto(), 4000, 'Taking the photo'); }
        catch (e) { blob = null; if (e && e.name === 'TimeoutError') cam.skipImageCapture = true; }   // hung once: use the picture on screen from now on
        if (blob && !blob.size) blob = null;
      }
      if (!blob) {
        const v = $('cameraVideo');
        if (!v.videoWidth) throw new Error(L('the camera is not sending a picture. Tap 📷 Phone camera app.', 'die kamera stuur nie ’n prent nie. Tik 📷 Foon se kameratoep.'));
        const canvas = document.createElement('canvas');
        canvas.width = v.videoWidth;
        canvas.height = v.videoHeight;
        canvas.getContext('2d').drawImage(v, 0, 0);
        blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.95));
      }
      if (!blob) throw new Error(L('no picture came from the camera', 'geen prent het van die kamera gekom nie'));
      const flash = $('cameraFlash');
      flash.classList.remove('go'); void flash.offsetWidth; flash.classList.add('go');
      if (enh.on) $('camHint').textContent = '✨ Enhancing…';
      const photos = await filesToPhotos([blob], cam.label, '', { keepOriginal: true });
      if (photos.length) {
        if (typeof cam.onPhotos === 'function') cam.onPhotos(photos);
        cam.count += photos.length;
        cam.photos = (cam.photos || []).concat(photos);
        $('camThumbs').insertAdjacentHTML('beforeend', photos.map(camThumbHtml).join(''));
        const shaky = rateAtShot > (CFG.shakeWarn || 12);
        const notes = [];
        if (shaky) notes.push('⚠ The phone moved while taking this one, so it may be blurry. Take another?');
        else if (burst) notes.push(`Sharpest of ${burst.n} quick shots kept.`);
        notes.push('Tap a photo below to zoom in, compare or delete it.');
        $('camHint').textContent = notes.join(' ');
        $('camHint').classList.toggle('warn', shaky);
        $('cameraStatus').innerHTML = `${cam.count} photo${cam.count === 1 ? '' : 's'} added (${esc(cam.label)}). Take another, switch type, or tap <strong>Done</strong>.`;
      }
    } catch (err) {
      $('cameraStatus').textContent = `Could not take the photo: ${err.message}`;
      $('camNativePrefRow').classList.remove('hidden');
    } finally {
      cam.busy = false;
      $('camShutter').disabled = false;
    }
  }

  // ---------- flowering today ----------
  function openFlowerDialog(plant) {
    state.flowerTargetId = plant.id;
    state.flowerShots = [];
    $('flowerTitle').textContent = plant.scientificName + (state.advanced && plant.plantCode ? ` · ${plant.plantCode}` : '');
    $('flowerDate').value = todayISO();
    $('flowerNote').value = '';
    $('flowerDateHint').classList.add('hidden');
    renderFlowerShots();
    $('flowerDialog').showModal();
  }

  function addFlowerShots(photos) {
    state.flowerShots.push(...photos);
    renderFlowerShots();
  }
  function addFlowerGalleryShots(photos) {
    addFlowerShots(photos);
    const dates = photos.map((ph) => ph.takenAt).filter(Boolean).sort();
    const d = dates[0] || '';
    if (d && d !== todayISO()) {
      $('flowerDate').value = d;
      $('flowerDateHint').textContent = L(`📅 Date taken from the photo (${fmtDate(d)}). Change it if needed.`, `📅 Datum uit die foto geneem (${fmtDate(d)}). Verander dit as nodig.`);
      $('flowerDateHint').classList.remove('hidden');
    }
  }

  function renderFlowerShots() {
    const gal = $('flowerShots');
    gal.innerHTML = state.flowerShots.length
      ? state.flowerShots.map((ph, idx) => `
        <div class="photo-item">
          <img src="${safeImageUrl(ph.dataUrl)}" alt="${esc(ph.label)}" data-zoom-shot="${idx}">
          <div class="photo-item-foot"><span>${esc(ph.label)}</span>
          <button type="button" class="smallbtn" data-remove-shot="${idx}" aria-label="Remove photo">×</button></div>
        </div>`).join('')
      : '<div class="empty small">No photo yet — tap a button below to open the camera, or save without a photo.</div>';
  }


  async function saveFlowering() {
    const p = state.plants.find((x) => x.id === state.flowerTargetId);
    if (!p) { $('flowerDialog').close(); return; }
    const before = { ...p, photos: [...p.photos], floweringLog: [...p.floweringLog] };
    const ev = { id: uuid(), date: $('flowerDate').value || todayISO(), note: $('flowerNote').value.trim() };
    const shots = state.flowerShots.map((ph) => ({ ...ph, eventId: ev.id }));
    const updated = normalizePlant({ ...p, floweringLog: [...p.floweringLog, ev], photos: [...shots, ...p.photos] });
    await savePlant(updated);
    $('flowerDialog').close();
    refreshAll();
    showToast(`Flowering logged for ${p.scientificName}${shots.length ? ` with ${shots.length} photo${shots.length > 1 ? 's' : ''}` : ''}.`, async () => {
      await savePlant(normalizePlant(before));
      refreshAll();
    });
  }

  // ---------- labels ----------
  async function assignMissingCodes(list) {
    const missing = list.filter((p) => isPot(p) && !p.plantCode)
      .sort((a, b) => a.scientificName.localeCompare(b.scientificName));
    for (const p of missing) {
      await issueCode(p);
      await dbPut('plants', p);
      hayCache.delete(p);
    }
    return missing.length;
  }

  function labelHTML(p, opts) {
    const extra = '';
    return `<div class="plabel ${opts.size}">
      ${opts.qr ? window.QR.svg(p.plantCode, { quiet: 1 }) : ''}
      <div class="plabel-text">
        ${trialLocked() ? '<span class="plabel-demo">DEMO</span>' : ''}
        <span class="plabel-code">${esc(p.plantCode)}</span>
        <span class="plabel-name">${esc(p.scientificName)}</span>
        ${extra ? `<span class="plabel-extra">${esc(extra)}</span>` : ''}
      </div>
    </div>`;
  }

  function labelOptions() {
    return { size: $('labelSize').value, qr: $('labelQr').checked };
  }

  function computeLabelPlants() {
    const which = $('labelWhich').value;
    let list;
    if (which === 'one') list = state.plants.filter((p) => p.id === state.labelOneId && p.plantCode);
    else if (which === 'all') list = state.plants.filter((p) => isPot(p) && p.plantCode);
    else if (which === 'filtered') list = getFilteredPlants().filter((p) => p.plantCode && p.status !== 'reference');
    else list = state.plants.filter((p) => isPot(p) && ['unprinted', 'outdated'].includes(labelStatus(p)));
    return list.sort((a, b) => a.plantCode.localeCompare(b.plantCode));
  }

  function renderLabelPreview() {
    state.labelPlants = computeLabelPlants();
    const opts = labelOptions();
    $('labelCount').textContent = state.labelPlants.length
      ? `${state.labelPlants.length} label${state.labelPlants.length === 1 ? '' : 's'} ready. Shown at actual print size.`
      : 'No labels to print for this selection.';
    $('labelPreview').innerHTML = state.labelPlants.map((p) => labelHTML(p, opts)).join('');
    $('printLabels').disabled = !state.labelPlants.length;
  }

  async function openLabelDialog(oneId = null) {
    const assigned = await assignMissingCodes(state.plants);
    if (assigned) {
      refreshAll();
      showNotice(`Assigned ${assigned} new plant code${assigned === 1 ? '' : 's'} to pots that had none.`);
    }
    state.labelOneId = oneId;
    const oneOpt = $('labelWhich').querySelector('option[value="one"]');
    oneOpt.hidden = !oneId;
    if (oneId) {
      const p = state.plants.find((x) => x.id === oneId);
      oneOpt.textContent = `This plant only (${p?.plantCode || ''})`;
      $('labelWhich').value = 'one';
    } else if ($('labelWhich').value === 'one') {
      $('labelWhich').value = 'needed';
    }
    renderLabelPreview();
    $('labelDialog').showModal();
  }

  async function printLabels() {
    const list = state.labelPlants;
    if (!list.length) return;
    const opts = labelOptions();
    $('printRoot').innerHTML = list.map((p) => labelHTML(p, opts)).join('');
    const reopenRecord = $('recordDialog').open;
    $('labelDialog').close();
    if (reopenRecord) $('recordDialog').close();
    document.body.classList.add('printing');
    const cleanup = () => {
      document.body.classList.remove('printing');
      $('printRoot').innerHTML = '';
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    setTimeout(cleanup, 1500);

    const before = list.map((p) => ({ id: p.id, name: p.labelPrintedName, code: p.labelPrintedCode, at: p.labelPrintedAt }));
    const today = todayISO();
    for (const p of list) {
      p.labelPrintedName = p.scientificName;
      p.labelPrintedCode = p.plantCode;
      p.labelPrintedAt = today;
    }
    await dbPutMany('plants', list);
    refreshAll();
    showToast(`${list.length} label${list.length === 1 ? '' : 's'} sent to the printer and marked as printed.`, async () => {
      before.forEach((b) => {
        const p = state.plants.find((x) => x.id === b.id);
        if (p) { p.labelPrintedName = b.name; p.labelPrintedCode = b.code; p.labelPrintedAt = b.at; }
      });
      await dbPutMany('plants', state.plants.filter((p) => before.some((b) => b.id === p.id)));
      refreshAll();
    });
  }

  // ---------- scanning ----------
  async function openScanDialog() {
    $('scanManual').value = '';
    $('scanDialog').showModal();
    const video = $('scanVideo');
    const status = $('scanStatus');
    const canDetect = 'BarcodeDetector' in window && navigator.mediaDevices?.getUserMedia;
    if (!canDetect) {
      video.classList.add('hidden');
      status.textContent = 'This browser cannot read QR codes directly (for example Safari on iPhone). Point your phone\'s camera app at the label to read the code, then type it below.';
      $('scanManual').focus();
      return;
    }
    try {
      const formats = await window.BarcodeDetector.getSupportedFormats?.() || ['qr_code'];
      if (!formats.includes('qr_code')) throw new Error('QR not supported');
      const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
      state.scanStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      video.srcObject = state.scanStream;
      video.classList.remove('hidden');
      await video.play();
      status.textContent = 'Point the camera at the QR code on the plant label…';
      state.scanTimer = setInterval(async () => {
        try {
          const codes = await detector.detect(video);
          if (codes.length) handleScannedCode(codes[0].rawValue);
        } catch (_) { /* keep trying */ }
      }, 350);
    } catch (err) {
      video.classList.add('hidden');
      status.textContent = `Camera scanning is not available (${err.message}). Type the plant code below instead.`;
    }
  }

  function stopScan() {
    clearInterval(state.scanTimer);
    state.scanTimer = null;
    if (state.scanStream) state.scanStream.getTracks().forEach((t) => t.stop());
    state.scanStream = null;
  }

  function handleScannedCode(value) {
    const p = findByCode(value);
    if (!p) {
      $('scanStatus').textContent = `No plant found with code “${value}”.`;
      return;
    }
    stopScan();
    $('scanDialog').close();
    openPlantDialog(p);
  }

  // ---------- products ----------
  async function saveProducts() {
    await saveMeta('products', state.products);
    populateProductSelect();
  }

  function renderProductList() {
    const list = [...state.products].sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name));
    $('productList').innerHTML = list.length ? list.map((p) => `
      <div class="product-row">
        <span class="badge ${p.type === 'Fungus' ? 'fungus' : p.type === 'Preventative' ? 'preventative' : 'pest'}">${esc(p.type)}</span>
        <div class="pmain"><strong>${esc(p.name)}</strong>${p.notes ? `<small>${esc(p.notes)}</small>` : ''}</div>
        <button type="button" class="smallbtn" data-edit-product="${esc(p.id)}">Edit</button>
        <button type="button" class="smallbtn" data-del-product="${esc(p.id)}">Del</button>
      </div>`).join('') : '<div class="empty small">No products yet. Add the products you use, or just type one when you log a treatment.</div>';
  }

  function resetProductForm() {
    ['pEditId', 'pName', 'pNotes'].forEach((id) => { $(id).value = ''; });
    $('pType').value = 'Pest';
    $('saveProduct').textContent = '＋ Add product';
    $('cancelProductEdit').classList.add('hidden');
  }

  // ---------- CSV ----------
  function parseCSV(text) {
    const clean = text.replace(/^﻿/, '');
    const rows = [];
    let row = [];
    let cell = '';
    let inQuotes = false;

    for (let i = 0; i < clean.length; i++) {
      const ch = clean[i];
      if (inQuotes) {
        if (ch === '"' && clean[i + 1] === '"') {
          cell += '"';
          i++;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          cell += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(cell);
        cell = '';
      } else if (ch === '\r' || ch === '\n') {
        if (ch === '\r' && clean[i + 1] === '\n') i++;
        row.push(cell);
        if (row.some((v) => v !== '')) rows.push(row);
        row = [];
        cell = '';
      } else {
        cell += ch;
      }
    }
    row.push(cell);
    if (row.some((v) => v !== '')) rows.push(row);
    if (!rows.length) return [];

    const headers = rows[0].map((h) => h.trim());
    return rows.slice(1).map((cols) => {
      const obj = {};
      headers.forEach((h, idx) => { obj[h] = cols[idx] ?? ''; });
      return obj;
    });
  }

  function toCSV(rows, cols) {
    const q = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
    const lines = [cols.join(',')];
    rows.forEach((r) => lines.push(cols.map((c) => q(r[c])).join(',')));
    return '﻿' + lines.join('\r\n');
  }

  const FULL_CSV_COLS = [
    'id', 'plantCode', 'status', 'family', 'genus', 'scientificName', 'author', 'acceptedName',
    'siNumber', 'fieldNumber', 'tagNumber', 'propagationType', 'rootstock', 'dormancy',
    'floweringSeason', 'lastFlowered', 'quantity', 'colourForm', 'hybrid', 'taxonType', 'parentage', 'forSale', 'forSaleQty', 'acquiredDate', 'acquiredFrom', 'locality', 'gps', 'notes',
    'sourceLegality', 'permitNumber', 'citesAppendix', 'sensitiveLocality',
    'lossDate', 'lossCause', 'lossNotes', 'favourite'
  ];

  // Merge an imported row into an existing record: blank or missing values never overwrite data.
  function mergeIncoming(existing, raw) {
    const merged = { ...existing };
    Object.entries(raw).forEach(([k, v]) => {
      if (k === 'id') return;
      if (v === undefined || v === null) return;
      if (typeof v === 'string' && v.trim() === '') return;
      if (Array.isArray(v) && v.length === 0) return;
      merged[k] = v;
    });
    // Derived from the flowering log; let normalizePlant recompute it.
    if (Array.isArray(raw.floweringLog) && raw.floweringLog.length) merged.lastFlowered = '';
    return normalizePlant(merged);
  }

  async function ingest(incomingPlants, incomingTreatments, { emptyAsRef = true } = {}) {
    const byId = new Map(state.plants.map((p) => [p.id, p]));
    const byCode = new Map(state.plants.filter((p) => p.plantCode).map((p) => [p.plantCode.toUpperCase(), p]));
    const bySi = new Map(state.plants.filter((p) => p.siNumber).map((p) => [p.siNumber.toLowerCase(), p]));
    let added = 0;
    let updated = 0;
    const toSave = [];

    for (const raw of incomingPlants) {
      if (!raw || (!raw.scientificName && !raw.genus)) continue;
      const existing = (raw.id && byId.get(String(raw.id)))
        || (raw.plantCode && byCode.get(String(raw.plantCode).toUpperCase()))
        || (raw.siNumber && bySi.get(String(raw.siNumber).toLowerCase()))
        || null;
      if (existing) {
        const merged = mergeIncoming(existing, raw);
        byId.set(existing.id, merged);
        toSave.push(merged);
        updated++;
      } else {
        const cloned = { ...raw };
        if (!cloned.status && emptyAsRef) {
          const populated = Boolean(
            cloned.tagNumber || cloned.fieldNumber || cloned.locality || cloned.notes ||
            cloned.acquiredDate || cloned.acquiredFrom || cloned.photo ||
            (Array.isArray(cloned.photos) && cloned.photos.length) || parseBool(cloned.favourite)
          );
          cloned.status = populated ? 'collection' : 'reference';
        }
        const norm = normalizePlant(cloned);
        if (byId.has(norm.id)) norm.id = uuid();
        byId.set(norm.id, norm);
        toSave.push(norm);
        added++;
      }
    }
    await dbPutMany('plants', toSave);

    const treatMap = new Map(state.treatments.map((t) => [t.id, t]));
    let addedT = 0;
    const tSave = [];
    for (const rawT of incomingTreatments) {
      const nt = normalizeTreatment(rawT);
      if (!treatMap.has(nt.id)) addedT++;
      treatMap.set(nt.id, nt);
      tSave.push(nt);
    }
    if (tSave.length) await dbPutMany('treatments', tSave);

    state.plants = [...byId.values()];
    state.treatments = [...treatMap.values()];
    return { added, updated, addedT };
  }

  async function importPayload(rawText, fileName) {
    let incomingPlants = [];
    let incomingTreatments = [];
    let incomingProducts = [];

    if (fileName.toLowerCase().endsWith('.csv')) {
      incomingPlants = parseCSV(rawText);
    } else {
      const parsed = JSON.parse(rawText);
      if (Array.isArray(parsed)) {
        incomingPlants = parsed;
      } else {
        incomingPlants = Array.isArray(parsed.plants) ? parsed.plants : [];
        incomingTreatments = Array.isArray(parsed.treatments) ? parsed.treatments : [];
        incomingProducts = Array.isArray(parsed.products) ? parsed.products : [];
        if (parsed.codeSeq) state.codeSeq = Math.max(state.codeSeq, Number(parsed.codeSeq) || 0);
        if (parsed.codeMax && typeof parsed.codeMax === 'object') Object.entries(parsed.codeMax).forEach(([k, v]) => { state.codeMax[k] = Math.max(Number(state.codeMax[k]) || 0, Number(v) || 0); });
        if (parsed.ownerName && !state.ownerName) await saveOwner(parsed.ownerName);
        if (Array.isArray(parsed.customNames)) await mergeCustomNames(parsed.customNames);
        const backupCode = (parsed.licence && parsed.licence.code) || (typeof parsed.license === 'string' ? parsed.license : '');
        if (backupCode && trialLocked()) {
          const lic = await verifyUnlockCode(backupCode);
          if (lic) await applyLicence(lic);
        }
      }
    }

    const { added, updated, addedT } = await ingest(incomingPlants, incomingTreatments, { emptyAsRef: $('importEmptyAsRef').checked });

    if (incomingProducts.length) {
      const map = new Map(state.products.map((p) => [p.id, p]));
      incomingProducts.map(normalizeProduct).forEach((p) => map.set(p.id, p));
      state.products = [...map.values()];
      await saveProducts();
    }
    await saveMeta('codeSeq', state.codeSeq);
    await saveMeta('codeMax', state.codeMax);

    if (added > 0 && !state.plants.some(isPot) && $('statusFilter').value === 'collection') {
      $('statusFilter').value = 'reference';
    }
    refreshAll();
    showNotice(`Imported ${added} new records, updated ${updated}, and loaded ${addedT} treatments.`);
    renderLastBackup();
  }

  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function backupPayload() {
    return {
      format: 'stapeliads-offline-explorer',
      version: 4,
      appVersion: '1.6',
      ownerName: state.ownerName || '',
      exportedAt: new Date().toISOString(),
      codeSeq: state.codeSeq,
      codeMax: state.codeMax,
      plants: state.plants.map((p) => ({ ...p, photo: '', photos: p.photos.map(({ thumb, ...ph }) => ph) })),
      treatments: state.treatments,
      products: state.products,
      customNames: state.customNames,
      licence: state.license ? { code: state.license.code } : null
    };
  }

  // v1.7.8: say how many plants and photos a backup holds, so a backup without photos is noticed straight away
  function backupSummary(payload, bytes) {
    const plants = (payload.plants || []).length;
    const photos = (payload.plants || []).reduce((s, p) => s + ((p.photos || []).filter((ph) => ph && String(ph.dataUrl || '').startsWith('data:image/')).length), 0);
    const mb = bytes ? ` (${(bytes / 1048576).toFixed(bytes > 10485760 ? 0 : 1)} MB)` : '';
    return { plants, photos, text: L(`${plants} plant${plants === 1 ? '' : 's'} and ${photos} photo${photos === 1 ? '' : 's'}${mb}`, `${plants} plant${plants === 1 ? '' : 'e'} en ${photos} foto${photos === 1 ? '' : '’s'}${mb}`) };
  }

  async function backupDone() {
    await saveMeta('lastBackupAt', Date.now());
    $('backupBanner').classList.add('hidden');
    await renderLastBackup();
  }

  async function sendBackupWhatsApp() {
    const fileName = `stapeliad-collector-backup-${todayISO()}.json`;
    const payloadW = backupPayload();
    const json = JSON.stringify(payloadW);
    const sumW = backupSummary(payloadW, json.length);
    const tw = (en, af) => (window.I18N && window.I18N.lang === 'af' ? af : en);
    // Chrome only shares certain file types (not .json), so the shared copy is a .txt file.
    // Restore reads the contents, so the file ending does not matter.
    const shareName = fileName.replace(/\.json$/, '.txt');
    let file = null;
    try { file = new File([json], shareName, { type: 'text/plain' }); } catch (_) { file = null; }
    const onPc = !window.matchMedia?.('(pointer: coarse)').matches;
    if (file && navigator.canShare && navigator.share && !onPc) {
      let ok = false;
      try { ok = navigator.canShare({ files: [file] }); } catch (_) { ok = false; }
      if (ok) {
        showNotice(tw('In the menu that opens, choose WhatsApp (or WhatsApp Business), then the chat with your own name, and send.', 'Kies in die lys wat oopmaak WhatsApp (of WhatsApp Business), dan die klets met jou eie naam, en stuur.'));
        try {
          await navigator.share({ files: [file], title: 'Stapeliad Collector backup' });
          await backupDone();
          showNotice(tw(`Backup sent: ${sumW.text}. On your other device, open WhatsApp › Message yourself, download the file with today’s date, then tap ♻️ Get my plants back. It should say the same number of photos.`, `Rugsteun gestuur: ${sumW.text}. Maak WhatsApp › Message yourself op jou ander toestel oop, laai die lêer met vandag se datum af en tik ♻️ Kry my plante terug. Dit moet dieselfde getal foto’s wys.`));
          return;
        } catch (err) {
          if (err && err.name === 'AbortError') {
            showNotice(tw('Backup not sent. Tap Send backup to WhatsApp again when you are ready.', 'Rugsteun nie gestuur nie. Tik weer op Stuur rugsteun na WhatsApp wanneer jy gereed is.'));
            return;
          }
          // The share menu refused: fall through and save the file instead.
        }
      }
    }
    // No share menu: save the file. On a PC the collector then picks their WhatsApp (app, Business or Web).
    // .txt, not .json: phones have no app for .json files, so WhatsApp on the other phone could not open or share it
    downloadFile(shareName, json, 'text/plain');
    await backupDone();
    const phone = window.matchMedia?.('(pointer: coarse)').matches;
    if (!phone) { openWaPc(shareName, sumW.text); return; }
    showNotice(phone
      ? tw(`Your backup (${shareName}) was saved to Downloads. Open WhatsApp › Message yourself, tap 📎 › Document and choose the file.`, `Jou rugsteun (${shareName}) is in Downloads gestoor. Maak WhatsApp › Message yourself oop, tik op 📎 › Document en kies die lêer.`)
      : tw(`Your backup (${shareName}) is in Downloads. In WhatsApp, open Message yourself, click 📎 › Document and choose the file.`, `Jou rugsteun (${shareName}) is in Downloads. Maak in WhatsApp Message yourself oop, klik op 📎 › Document en kies die lêer.`));
  }


  // v2.2: on a PC, the collector says which WhatsApp they use; the app remembers it for next time
  const WA_PC_KEY = 'stapeliad-wa-pc';
  function waPcChoice() { try { return localStorage.getItem(WA_PC_KEY) || ''; } catch (_) { return ''; } }
  function waPcSteps(kind, fileName) {
    const f = `<b>${esc(fileName)}</b>`;
    if (kind === 'web') return L(`1. WhatsApp Web has opened in a new tab (link your phone if it asks). 2. Open the chat with your own name. 3. Click <b>📎</b> or <b>+</b> › <b>Document</b>. 4. Open <b>Downloads</b>, choose ${f} and send ➤.`, `1. WhatsApp Web het in ’n nuwe oortjie oopgemaak (koppel jou foon as dit vra). 2. Maak die klets met jou eie naam oop. 3. Klik <b>📎</b> of <b>+</b> › <b>Document</b>. 4. Maak <b>Downloads</b> oop, kies ${f} en stuur ➤.`);
    const app = kind === 'business' ? 'WhatsApp Business' : 'WhatsApp';
    return L(`1. Open the <b>${app}</b> app on this PC. 2. Open the chat with your own name (or a chat you keep for notes). 3. Click <b>📎</b> or <b>+</b> › <b>Document</b>. 4. Open <b>Downloads</b>, choose ${f} and send ➤. Tip: you can also drag the file from Downloads into the chat.`, `1. Maak die <b>${app}</b>-app op hierdie rekenaar oop. 2. Maak die klets met jou eie naam oop (of ’n klets vir notas). 3. Klik <b>📎</b> of <b>+</b> › <b>Document</b>. 4. Maak <b>Downloads</b> oop, kies ${f} en stuur ➤. Wenk: jy kan die lêer ook uit Downloads in die klets insleep.`);
  }
  let waPcFile = '';
  function openWaPc(fileName, summary) {
    waPcFile = fileName;
    $('waPcLead').innerHTML = L(`✅ Your safe copy (${esc(summary)}) is saved in <b>Downloads</b> as <b>${esc(fileName)}</b>.`, `✅ Jou veilige kopie (${esc(summary)}) is in <b>Downloads</b> gestoor as <b>${esc(fileName)}</b>.`);
    const last = waPcChoice();
    document.querySelectorAll('[data-wapc]').forEach((b) => b.classList.toggle('gd-last', b.dataset.wapc === last));
    $('waPcSteps').classList.add('hidden');
    $('waPcDialog').showModal();
  }
  // A WhatsApp message link that respects the PC choice (wa.me itself also offers app or Web)
  function waTextLink(text, phone) {
    const p = String(phone || '').replace(/[^0-9]/g, '');
    const pc = !window.matchMedia?.('(pointer: coarse)').matches;
    if (pc && waPcChoice() === 'web') return `https://web.whatsapp.com/send?${p ? `phone=${p}&` : ''}text=${encodeURIComponent(text)}`;
    return `https://wa.me/${p}?text=${encodeURIComponent(text)}`;
  }

  // ---------- restore a backup file (used by the Restore button, the Move helper and WhatsApp Share) ----------
  async function restoreFromFile(file) {
    try {
      const text = await file.text();
      let parsed = null;
      try { parsed = JSON.parse(text); } catch (_) { parsed = null; }
      if (!parsed || !(Array.isArray(parsed) || Array.isArray(parsed.plants))) {
        showNotice(tr('That file is not a Stapeliad Collector backup. Choose the file whose name starts with stapeliad-collector-backup (for example from WhatsApp Documents or Downloads).'));
        return null;
      }
      const before = state.plants.length;
      const inFile = backupSummary(Array.isArray(parsed) ? { plants: parsed } : parsed, text.length);
      await importPayload(text, 'backup.json');
      const total = state.plants.length;
      const ids = new Set((Array.isArray(parsed) ? parsed : parsed.plants).map((p) => String(p && p.id)));
      const kept = state.plants.filter((p) => ids.has(String(p.id))).reduce((s, p) => s + p.photos.length, 0);
      let msg = L(`Backup restored from ${file.name}: ${inFile.text} in the file. Nothing was deleted.`, `Rugsteun herstel uit ${file.name}: ${inFile.text} in die lêer. Niks is geskrap nie.`);
      const isSafeCopy = !Array.isArray(parsed) && parsed && typeof parsed.format === 'string';
      if (isSafeCopy && inFile.plants && !inFile.photos) msg += ' ' + L('⚠ This file has NO photos in it. It may be an Excel/CSV table or an older backup. On the other phone, tap 💾 Back up now (or Send backup to WhatsApp) again and use the newest file.', '⚠ Hierdie lêer het GEEN foto’s nie. Dit is dalk ’n Excel/CSV-tabel of ’n ouer rugsteun. Tik op die ander foon weer 💾 Rugsteun nou (of Stuur rugsteun na WhatsApp) en gebruik die nuutste lêer.');
      else if (kept < inFile.photos) msg += ' ' + L(`⚠ Only ${kept} of the ${inFile.photos} photos could be saved. The phone may be short of space: free some space and restore again.`, `⚠ Net ${kept} van die ${inFile.photos} foto’s kon gestoor word. Die foon het dalk te min spasie: maak plek en herstel weer.`);
      showNotice(msg, Boolean(inFile.plants && (!inFile.photos || kept < inFile.photos)));
      return { name: file.name, total, added: Math.max(0, total - before), photos: inFile.photos, kept, warn: isSafeCopy && inFile.plants && !inFile.photos ? 'none' : kept < inFile.photos ? 'short' : '' };
    } catch (err) {
      showNotice(`Could not restore that file: ${err.message}. Choose a stapeliad-collector-backup….json file.`);
      return null;
    }
  }

  // ---------- Move my plants to another device ----------
  const MOVE_INBOX = 'stapeliad-collector-inbox';
  function moveDeviceKind() {
    const ua = navigator.userAgent || '';
    if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
    if (/Android/i.test(ua)) return window.matchMedia?.('(display-mode: standalone)').matches ? 'android-app' : 'android-web';
    return 'pc';
  }
  function moveShow(step, kind) {
    const dlg = $('moveDialog');
    const k = kind || dlg.dataset.kind || moveDeviceKind();
    dlg.dataset.kind = k;
    dlg.querySelectorAll('[data-move-step]').forEach((s) => { s.hidden = s.dataset.moveStep !== step; });
    dlg.querySelectorAll('[data-dev]').forEach((el) => {
      const devs = el.dataset.dev.split(' ');
      el.hidden = !devs.some((d) => d === k || (d === 'phone' && k !== 'pc'));
    });
    dlg.querySelectorAll('[data-move-kind]').forEach((b) => b.classList.toggle('active', b.dataset.moveKind === k || (b.dataset.moveKind === 'android' && k.startsWith('android'))));
    const body = dlg.querySelector('.move-body');
    if (body) body.scrollTop = 0;
  }
  function openMove(step = 'choose', result = null) {
    const dlg = $('moveDialog');
    delete dlg.dataset.kind;
    const n = state.plants.filter((p) => !String(p.id || '').startsWith('demo-')).length;
    $('moveCount').textContent = n
      ? L(`This device has ${n} plant record${n === 1 ? '' : 's'}.`, `Hierdie toestel het ${n} plantrekord${n === 1 ? '' : 's'}.`)
      : L('This device has no plants yet — so it is probably the one that must GET the plants.', 'Hierdie toestel het nog geen plante nie — dit is dus waarskynlik die een wat die plante moet KRY.');
    if (result) {
      $('moveDoneText').textContent = L(
        `${result.total} plant record${result.total === 1 ? ' is' : 's are'} now in the app on this device (${result.added} new). Nothing was deleted.`,
        `${result.total} plantrekord${result.total === 1 ? ' is' : 's is'} nou in die app op hierdie toestel (${result.added} nuut). Niks is uitgevee nie.`);
      if (result.photos !== undefined) {
        $('moveDoneText').textContent += ' ' + L(`📷 ${result.kept} of ${result.photos} photos restored.`, `📷 ${result.kept} van ${result.photos} foto’s herstel.`);
        if (result.warn === 'none') $('moveDoneText').textContent += ' ' + L('⚠ That backup file has NO photos in it: it is probably a CSV table or an older backup. Make a new backup on the other phone and use the newest file.', '⚠ Daardie rugsteunlêer het GEEN foto’s nie: dit is waarskynlik ’n CSV-tabel of ’n ouer rugsteun. Maak ’n nuwe rugsteun op die ander foon en gebruik die nuutste lêer.');
        if (/Android/i.test(navigator.userAgent || '') && !otherAndroidBrowser()) $('moveDoneText').textContent += ' ' + L('📱 Two Stapeliad icons on your phone now? Open each one: the old one says “OLD COPY”, so remove that one. Keep this one.', '📱 Nou twee Stapeliad-ikone op jou foon? Maak elkeen oop: die ou een sê “OU KOPIE”, verwyder daardie een. Hou hierdie een.');
        if (result.warn === 'short') $('moveDoneText').textContent += ' ' + L('⚠ Not all photos could be saved. The phone may be short of space: free some space and restore again.', '⚠ Nie al die foto’s kon gestoor word nie. Die foon het dalk te min spasie: maak plek en herstel weer.');
      }
    }
    moveShow(step);
    if (!dlg.open) dlg.showModal();
  }
  async function pickBackupFile() {
    const pc = moveDeviceKind() === 'pc';
    if (pc && window.showOpenFilePicker) {
      try {
        const [handle] = await window.showOpenFilePicker({
          id: 'plant-backup', startIn: 'downloads', multiple: false,
          types: [{ description: 'Plant backup', accept: { 'text/plain': ['.txt'], 'application/json': ['.json'] } }]
        });
        return handle ? await handle.getFile() : null;
      } catch (err) {
        if (err && err.name === 'AbortError') return null;
        // Not allowed here (for example inside a preview frame): use the normal file chooser.
      }
    }
    return new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.style.display = 'none';
      input.addEventListener('change', () => { resolve(input.files?.[0] || null); input.remove(); });
      document.body.appendChild(input);
      input.click();
    });
  }
  async function moveGetFile() {
    const file = await pickBackupFile();
    if (!file) return;
    const res = await restoreFromFile(file);
    if (res) openMove('done', res);
  }
  async function checkSharedBackup() {
    const q = new URLSearchParams(location.search);
    if (!q.has('shared')) return;
    try { history.replaceState(null, '', location.pathname); } catch (_) { /* ignore */ }
    let file = null;
    try {
      const key = new URL('./shared-backup', location.href).href;
      const cache = await caches.open(MOVE_INBOX);
      const resp = await cache.match(key);
      if (resp) {
        const name = decodeURIComponent(resp.headers.get('X-File-Name') || 'backup.txt');
        file = new File([await resp.blob()], name, { type: resp.headers.get('X-File-Type') || 'text/plain' });
        await cache.delete(key);
      }
    } catch (_) { file = null; }
    if (!file) {
      showNotice(L('No file came through. In WhatsApp, press and hold the file, tap Share and choose this app again.', 'Geen lêer het deurgekom nie. Druk en hou die lêer in WhatsApp, tik op Deel en kies weer hierdie app.'), true);
      return;
    }
    await openAnyImport(file, true);
  }
  function wireMove() {
    document.addEventListener('click', (e) => {
      const t = e.target.closest && e.target.closest('[data-open-move],[data-move-go],[data-move-kind],#moveClose,#moveSendNow,#moveGetNow,#moveOpenWa');
      if (!t) return;
      if (t.matches('[data-open-move]')) { openMove(t.dataset.openMove || 'choose'); return; }
      if (t.matches('[data-move-go]')) { moveShow(t.dataset.moveGo); return; }
      if (t.matches('[data-move-kind]')) {
        const k = t.dataset.moveKind === 'android' ? (moveDeviceKind() === 'android-app' ? 'android-app' : 'android-web') : t.dataset.moveKind;
        moveShow('get', k);
        return;
      }
      if (t.id === 'moveClose') { $('moveDialog').close(); return; }
      if (t.id === 'moveSendNow') { sendBackupWhatsApp().then(() => $('moveSendNext').classList.add('move-next-on')); return; }
      if (t.id === 'moveGetNow') { moveGetFile(); return; }
      if (t.id === 'moveOpenWa') window.open('https://web.whatsapp.com/', '_blank', 'noopener');
    });
  }


  // ---------- install screen: a link ending in ?install=1 opens on one big Install button ----------
  const INSTALL_LINK = `${location.origin}${location.pathname.replace(/index\.html$/, '')}?install=1`;
  // v1.7.8: on Android the app should run in Chrome (or Edge). Other browsers keep a separate copy of the data,
  // which made collectors think their plants were lost. A web page can't refuse to open, so it shows this screen instead.
  function otherAndroidBrowser() {
    const ua = navigator.userAgent || '';
    if (!/Android/i.test(ua)) return '';
    if (/SamsungBrowser/i.test(ua)) return 'Samsung Internet';
    if (/Firefox|FxiOS/i.test(ua)) return 'Firefox';
    if (/\bOPR\/|Opera/i.test(ua)) return 'Opera';
    if (/MiuiBrowser|XiaoMi/i.test(ua)) return 'Mi Browser';
    if (/HuaweiBrowser|HeyTapBrowser|VivoBrowser|UCBrowser|YaBrowser|DuckDuckGo/i.test(ua)) return ua.match(/(HuaweiBrowser|HeyTapBrowser|VivoBrowser|UCBrowser|YaBrowser|DuckDuckGo)/i)[1];
    if (/EdgA\//i.test(ua) || /Chrome\//i.test(ua)) return '';
    return L('another browser', '’n ander blaaier');
  }
  function browserIntent(pkg, keepInstall, getBack) {
    const u = new URL(location.href);
    u.hash = '';
    ['shared', 'inapp'].forEach((k) => u.searchParams.delete(k));
    ['install', 'getback'].forEach((k) => u.searchParams.delete(k));
    if (getBack) u.searchParams.set('getback', '1');
    else if (keepInstall) u.searchParams.set('install', '1');
    return `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=https;package=${pkg};S.browser_fallback_url=${encodeURIComponent(`https://play.google.com/store/apps/details?id=${pkg}`)};end`;
  }
  async function checkBrowser() {
    const name = otherAndroidBrowser();
    const scr = $('browserScreen');
    if (!name || !scr) return;
    try { if (sessionStorage.getItem('stapeliad-stay-browser') === '1') return; } catch (_) { /* ignore */ }
    const own = state.plants.filter((p) => !String(p.id).startsWith('demo-')).length;
    $('bsWhy').innerHTML = L(
      `Hello! 👋 You opened the app in <strong>${esc(name)}</strong>. That’s fine, but each browser keeps its own copy of your plants, and the automatic safe copies only work in Chrome. Using Chrome every time keeps all your plants together.`,
      `Hallo! 👋 Jy het die app in <strong>${esc(name)}</strong> oopgemaak. Dis reg so, maar elke blaaier hou sy eie kopie van jou plante, en die outomatiese veilige kopieë werk net in Chrome. As jy elke keer Chrome gebruik, bly al jou plante bymekaar.`);
    $('bsTrust').innerHTML = [
      L(`It is the same Stapeliad Collector app, from <b>${esc(location.host)}</b>.`, `Dit is dieselfde Stapeliad-versamelaar-app, van <b>${esc(location.host)}</b>.`),
      L('Chrome is Google’s own browser. It is already on almost every Android phone.', 'Chrome is Google se eie blaaier. Dit is reeds op byna elke Android-foon.'),
      L('Nothing is paid, sent or shared when you tap the button.', 'Niks word betaal, gestuur of gedeel wanneer jy die knoppie tik nie.')
    ].map((t) => `<li>${t}</li>`).join('');
    $('bsChrome').href = browserIntent('com.android.chrome', !own);
    $('bsEdge').href = browserIntent('com.microsoft.emmx', !own);
    $('bsTitle').textContent = L('Your Stapeliad Collector works best in Chrome', 'Jou Stapeliad-versamelaar werk die beste in Chrome');
    $('bsChrome').textContent = L('Open my app in Chrome', 'Maak my app in Chrome oop');
    $('bsTrust').classList.remove('hidden');
    $('bsEdge').classList.remove('hidden');
    $('bsMove').textContent = L('📲 Move my plants to Chrome', '📲 Skuif my plante na Chrome');
    if (!own) $('bsWhy').innerHTML += ' ' + L('<br><br>🗑 <strong>This copy has no plants</strong>, so you can safely remove its icon after the app is in Chrome.', '<br><br>🗑 <strong>Hierdie kopie het geen plante nie</strong>, so jy kan sy ikoon veilig verwyder nadat die app in Chrome is.');
    const moved = await loadMeta('movedOut', null);
    if (moved && moved.at) {
      $('bsTitle').textContent = L('This is your old copy', 'Dit is jou ou kopie');
      $('bsTrust').classList.add('hidden');
      $('bsWhy').innerHTML = L(
        `Your plants were moved to Chrome on <strong>${esc(fmtDate(moved.at))}</strong> (${esc(String(moved.plants))} plants, ${esc(String(moved.photos))} photos). From now on, open Stapeliad Collector in <strong>Chrome</strong>.<br><br>🗑 You can remove <strong>this</strong> icon: press and hold it, then tap <strong>Remove</strong> or <strong>Uninstall</strong>. First check that your plants show in Chrome.`,
        `Jou plante is op <strong>${esc(fmtDate(moved.at))}</strong> na Chrome geskuif (${esc(String(moved.plants))} plante, ${esc(String(moved.photos))} foto’s). Maak voortaan Stapeliad-versamelaar in <strong>Chrome</strong> oop.<br><br>🗑 Jy kan <strong>hierdie</strong> ikoon verwyder: druk en hou dit, en tik dan <strong>Verwyder</strong> of <strong>Deïnstalleer</strong>. Kyk eers dat jou plante in Chrome wys.`);
      $('bsChrome').href = browserIntent('com.android.chrome', false);
      $('bsChrome').textContent = L('Open my app in Chrome', 'Maak my app in Chrome oop');
      $('bsEdge').classList.add('hidden');
      $('bsMove').textContent = L('📲 Move my plants again (if I added more here)', '📲 Skuif my plante weer (as ek hier meer bygevoeg het)');
      $('bsHasText').textContent = L('Added plants here after the move? Then move them again:', 'Plante hier bygevoeg ná die skuif? Skuif hulle dan weer:');
    }
    $('bsHas').classList.toggle('hidden', !own);
    if (!(moved && moved.at)) $('bsHasText').textContent = L(
      `⚠ This browser already has ${own} plant record${own === 1 ? '' : 's'}. Move them to Chrome first, otherwise Chrome will start empty.`,
      `⚠ Hierdie blaaier het reeds ${own} plantrekord${own === 1 ? '' : 's'}. Skuif hulle eers na Chrome, anders begin Chrome leeg.`);
    scr.hidden = false;
    document.body.classList.add('install-screen-open');
  }
  function closeBrowserScreen() {
    $('browserScreen').hidden = true;
    if ($('installScreen').hidden) document.body.classList.remove('install-screen-open');
  }

  function installKind() {
    const ua = navigator.userAgent || '';
    const ios = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
    const android = /Android/i.test(ua);
    const inapp = /FBAN|FBAV|FB_IAB|FBIOS|FB4A|Instagram|Messenger|\bLine\/|TikTok|musical_ly|BytedanceWebview/i.test(ua);
    if (inapp) return ios ? 'inapp-ios' : 'inapp-android';
    if (deferredInstall) return 'prompt';
    if (ios) return 'ios';
    if (android) return 'android';
    return 'pc';
  }
  function renderInstallScreen(force) {
    const scr = $('installScreen');
    if (!scr || scr.hidden) return;
    const k = force || installKind();
    scr.dataset.kind = k;
    scr.querySelectorAll('[data-is]').forEach((el) => { el.hidden = el.dataset.is !== k; });
    $('isLater').textContent = k === 'done' ? L('Open the app here', 'Maak die app hier oop') : L('Not now — just look around', 'Nie nou nie — kyk net rond');
  }
  function closeInstallScreen() {
    $('installScreen').hidden = true;
    document.body.classList.remove('install-screen-open');
    try { history.replaceState(null, '', location.pathname); } catch (_) { /* ignore */ }
  }
  function openInstallScreen() {
    const scr = $('installScreen');
    if (!scr || isStandalone()) return;
    scr.hidden = false;
    document.body.classList.add('install-screen-open');
    renderInstallScreen();
    const k = scr.dataset.kind;
    if (k === 'inapp-android') {
      const u = new URL(INSTALL_LINK);
      const fallback = new URL(INSTALL_LINK);
      fallback.searchParams.set('inapp', '1');
      const intent = `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(fallback.toString())};end`;
      $('isOpenChrome').href = intent;
      let tried = false;
      try { tried = sessionStorage.getItem('install-chrome-tried') === '1'; sessionStorage.setItem('install-chrome-tried', '1'); } catch (_) { /* ignore */ }
      if (!tried && new URLSearchParams(location.search).get('inapp') !== '1') setTimeout(() => { window.location.href = intent; }, 800);
    }
  }
  function wireInstallScreen() {
    $('isInstallNow').addEventListener('click', async () => {
      if (!deferredInstall) { renderInstallScreen(); return; }
      const ev = deferredInstall;
      ev.prompt();
      let choice = null;
      try { choice = await ev.userChoice; } catch (_) { choice = null; }
      deferredInstall = null;
      renderInstallScreen(choice && choice.outcome === 'accepted' ? 'done' : undefined);
    });
    $('isLater').addEventListener('click', closeInstallScreen);
    $('isCopyLink').addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(INSTALL_LINK); $('isCopyLink').textContent = L('✓ Link copied — now open Safari and paste it', '✓ Skakel gekopieer — maak nou Safari oop en plak dit'); }
      catch (_) { window.prompt(L('Copy this link:', 'Kopieer hierdie skakel:'), INSTALL_LINK); }
    });
    window.addEventListener('appinstalled', () => renderInstallScreen('done'));
    $('shareAppBtn').addEventListener('click', shareAppLink);
    if (new URLSearchParams(location.search).has('getback')) {
      setTimeout(() => { $('gbNote').classList.remove('hidden'); $('getFolder').classList.toggle('hidden', !folderSupported()); if (!$('getBackDialog').open) $('getBackDialog').showModal(); }, 600);
    } else if (new URLSearchParams(location.search).has('install')) openInstallScreen();
  }
  async function shareAppLink() {
    const msg = L('🌵 Try the free *Stapeliad Collector* app — keep a record of your stapeliads with photos, flowering dates and notes. Works without internet.', '🌵 Probeer die gratis *Stapeliad-versamelaar*-app — hou rekord van jou stapeliads met foto’s, blomdatums en notas. Werk sonder internet.');
    const how = L('Tap this link, then tap *Install the app*:', 'Tik op hierdie skakel en dan op *Installeer die app*:');
    const text = `${msg}\n\n${how}\n${INSTALL_LINK}`;
    if (navigator.share && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '')) {
      try { await navigator.share({ title: 'Stapeliad Collector', text }); return; } catch (err) { if (err && err.name === 'AbortError') return; }
    }
    window.open(waTextLink(text), '_blank', 'noopener');
  }


  // ---------- v1.7.1: photos from the gallery — is this flowering? ----------
  // Reads the date the photo was taken (EXIF), else the file's own date.
  async function exifDate(file) {
    try {
      const isJpeg = /jpe?g/i.test(file.type || '') || /\.jpe?g$/i.test(file.name || '');
      if (!isJpeg) return '';
      const v = new DataView(await file.slice(0, 262144).arrayBuffer());
      if (v.byteLength < 12 || v.getUint16(0) !== 0xFFD8) return '';
      let o = 2;
      while (o + 4 < v.byteLength) {
        const marker = v.getUint16(o);
        if (marker === 0xFFE1 && v.getUint32(o + 4) === 0x45786966) {
          const t = o + 10;
          const le = v.getUint16(t) === 0x4949;
          const g16 = (p) => v.getUint16(p, le);
          const g32 = (p) => v.getUint32(p, le);
          const find = (ifd, tag) => {
            if (ifd + 2 > v.byteLength) return null;
            const n = g16(ifd);
            for (let i = 0; i < n; i++) {
              const e = ifd + 2 + i * 12;
              if (e + 12 > v.byteLength) return null;
              if (g16(e) === tag) return e;
            }
            return null;
          };
          const readStr = (e) => {
            const cnt = g32(e + 4);
            const off = cnt > 4 ? t + g32(e + 8) : e + 8;
            let s = '';
            for (let i = 0; i < cnt - 1 && off + i < v.byteLength; i++) s += String.fromCharCode(v.getUint8(off + i));
            return s;
          };
          const ifd0 = t + g32(t + 4);
          let s = '';
          const exifPtr = find(ifd0, 0x8769);
          if (exifPtr) {
            const exif = t + g32(exifPtr + 8);
            const e = find(exif, 0x9003) || find(exif, 0x9004);
            if (e) s = readStr(e);
          }
          if (!s) { const e = find(ifd0, 0x0132); if (e) s = readStr(e); }
          const m = s.match(/^(\d{4}):(\d{2}):(\d{2})/);
          return m ? `${m[1]}-${m[2]}-${m[3]}` : '';
        }
        if ((marker & 0xFF00) !== 0xFF00) break;
        o += 2 + v.getUint16(o + 2);
      }
    } catch (_) { /* no date */ }
    return '';
  }
  async function photoDate(file) {
    const ok = (iso) => iso && iso >= '1990-01-01' && iso <= todayISO();
    const ex = await exifDate(file);
    if (ok(ex)) return ex;
    if (file && file.lastModified) {
      const iso = localISO(new Date(file.lastModified));
      if (ok(iso)) return iso;
    }
    return '';
  }
  let flowerAsk = null;
  function askFlowering(photos) {
    flowerAsk = photos;
    const dates = photos.map((ph) => ph.takenAt).filter(Boolean).sort();
    const d = dates[dates.length - 1] || todayISO();
    $('faDate').value = d;
    $('faDate').max = todayISO();
    $('faCount').textContent = L(`${photos.length} photo${photos.length === 1 ? '' : 's'} added.`, `${photos.length} foto${photos.length === 1 ? '' : '’s'} bygevoeg.`);
    $('faToday').querySelector('small').textContent = fmtDate(todayISO());
    $('faDateNote').textContent = d !== todayISO()
      ? L(`The photo was taken on ${fmtDate(d)}.`, `Die foto is op ${fmtDate(d)} geneem.`)
      : L('Pick the day it flowered.', 'Kies die dag toe dit geblom het.');
    $('flowerAskDialog').showModal();
  }
  function linkToFlowering(photos, date) {
    let ev = workingFlowerLog.find((e) => e.date === date);
    if (!ev) {
      ev = { id: uuid(), date, note: '' };
      workingFlowerLog.push(ev);
    }
    photos.forEach((ph) => { ph.eventId = ev.id; });
    renderPhotoGallery();
    renderFlowerLog();
    showNotice(L(`🌸 Flowering on ${fmtDate(date)} recorded with ${photos.length} photo${photos.length === 1 ? '' : 's'} — it is saved when you tap Save.`,
      `🌸 Blom op ${fmtDate(date)} aangeteken met ${photos.length} foto${photos.length === 1 ? '' : '’s'} — dit word gestoor wanneer jy op Stoor tik.`));
  }
  function wireFlowerAsk() {
    const dlg = $('flowerAskDialog');
    const done = () => { flowerAsk = null; dlg.close(); };
    $('faToday').addEventListener('click', () => { if (flowerAsk) linkToFlowering(flowerAsk, todayISO()); done(); });
    $('faOnDate').addEventListener('click', () => {
      const d = $('faDate').value;
      if (!d) { $('faDate').focus(); return; }
      if (flowerAsk) linkToFlowering(flowerAsk, d);
      done();
    });
    $('faNo').addEventListener('click', done);
    dlg.addEventListener('cancel', () => { flowerAsk = null; });
    $('flowerGalleryInput').addEventListener('change', async (e) => {
      const files = [...(e.target.files || [])];
      e.target.value = '';
      if (!files.length) return;
      const label = state.flowerGalleryLabel || 'Flower face';
      addFlowerGalleryShots(await filesToPhotos(files, label));
    });
    $('flowerGalleryBtn').addEventListener('click', () => $('flowerGalleryInput').click());
  }

  // ---------- v1.7.2: your own genus, species and hybrid names ----------
  const NEWNAME = '__newname';
  const KINDS = ['species', 'new-species', 'natural-hybrid', 'hybrid'];
  const KIND_TAG = {
    'new-species': ['🆕', 'New species', 'Nuwe spesie'],
    'natural-hybrid': ['✚', 'Natural hybrid', 'Natuurlike baster'],
    'garden-hybrid': ['✚', 'Hybrid', 'Baster'],
    hybrid: ['✚', 'Hybrid', 'Baster']
  };
  function taxonTag(p) {
    const t = KIND_TAG[p.taxonType] || (p.hybrid ? KIND_TAG.hybrid : null);
    if (!t) return '';
    const cls = p.taxonType === 'new-species' ? 'newsp-tag' : 'hybrid-tag';
    return `<span class="si-tag ${cls}" title="${esc(p.parentage)}">${t[0]} ${esc(L(t[1], t[2]))}</span>`;
  }
  function normalizeCustomNames(list) {
    return (Array.isArray(list) ? list : []).map((c) => ({
      genus: String(c.genus || '').replace(/\s+/g, ' ').trim(),
      name: String(c.name || '').replace(/\s+/g, ' ').trim(),
      kind: KINDS.includes(c.kind) ? c.kind : 'species',
      parentage: String(c.parentage || '').trim(),
      addedAt: String(c.addedAt || '')
    })).filter((c) => c.genus && c.name);
  }
  async function mergeCustomNames(list) {
    const have = new Set(state.customNames.map((c) => normText(c.name)));
    normalizeCustomNames(list).forEach((c) => { if (!have.has(normText(c.name))) { state.customNames.push(c); have.add(normText(c.name)); } });
    await saveMeta('customNames', state.customNames);
  }
  function customEntry(name) { return state.customNames.find((x) => normText(x.name) === normText(name)) || null; }
  function customKind(name) {
    const c = customEntry(name);
    return c ? c.kind : '';
  }
  const isHybridKind = (k) => k === 'hybrid' || k === 'natural-hybrid';
  // "Huernia × alexis" (× straight before one small epithet) is written like a natural hybrid
  function isNaturalHybridName(name) { return /^\S+(\s\S+)?\s+×\s?[a-z][a-z-]+$/.test(String(name || '').trim()) && !/^×/.test(String(name || '').trim()); }
  function isHybridName(name) { return /\s[×x]\s|^×|\s×|\bhybrid\b|\bbaster\b|['‘’"“”]|\s[xX×]$/i.test(String(name || '')); }
  function hybridInfoFor(name, existing) {
    const c = customEntry(name);
    if (c) {
      const hy = isHybridKind(c.kind);
      return {
        hybrid: hy,
        taxonType: c.kind === 'hybrid' ? 'garden-hybrid' : (c.kind === 'species' ? '' : c.kind),
        parentage: hy ? (c.parentage || (existing && existing.parentage) || '') : ''
      };
    }
    const h = isHybridName(name);
    return { hybrid: h, taxonType: h ? 'garden-hybrid' : '', parentage: h ? ((existing && existing.parentage) || '') : '' };
  }
  let newNameFrom = 'species';
  let nnFinalTouched = false;
  function nnKind() { return document.querySelector('input[name="nnKind"]:checked').value; }
  function openNewName(from) {
    newNameFrom = from;
    const g = $('genus').value.trim() && $('genusPick').value !== NEWNAME ? $('genus').value.trim() : '';
    $('nnGenus').value = from === 'genus' ? '' : g;
    $('nnGenusList').innerHTML = pickerGenera().map((x) => `<option value="${esc(x)}">`).join('');
    ['nnEpithet', 'nnHybName', 'nnMother', 'nnFather', 'nnFinal'].forEach((id) => { $(id).value = ''; });
    nnFinalTouched = false;
    $('nnParentList').innerHTML = [...knownNameIndex().values()].map((x) => `<option value="${esc(x.name)}">`).join('');
    document.querySelector('input[name="nnKind"][value="species"]').checked = true;
    $('nnTitle').textContent = from === 'genus' ? L('Add a new genus', 'Voeg ’n nuwe genus by') : L('Add a new name', 'Voeg ’n nuwe naam by');
    renderNewName();
    $('newNameDialog').showModal();
    setTimeout(() => (from === 'genus' || !g ? $('nnGenus') : $('nnEpithet')).focus(), 50);
  }
  function nnGenusValue() {
    const genus = $('nnGenus').value.replace(/\s+/g, ' ').trim();
    return /^[×xX]\s*\S/.test(genus) && genus.length > 2 ? '× ' + tidyName(genus.replace(/^[×xX]\s*/, '').split(' ')[0]) : tidyName(genus.split(' ')[0]);
  }
  function autoName() {
    const kind = nnKind();
    const genus = nnGenusValue();
    if (!genus) return '';
    // species epithets are one word: "saudi arabica" -> "saudi-arabica"
    const ep = $('nnEpithet').value.trim().toLowerCase().replace(/^×\s*/, '').replace(/\s+/g, '-');
    const mother = $('nnMother').value.trim();
    const father = $('nnFather').value.trim();
    const strip = (n) => (n.startsWith(genus + ' ') ? n.slice(genus.length + 1) : n);
    if (kind === 'species' || kind === 'new-species') return ep ? `${genus} ${ep}` : '';
    if (kind === 'natural-hybrid') {
      if (ep) return `${genus} × ${ep}`;
      return mother || father ? `${genus} ${strip(mother || '?')} × ${strip(father || '?')}` : '';
    }
    const hyb = $('nnHybName').value.trim().replace(/^['‘’"“”]+|['‘’"“”]+$/g, '');
    if (hyb) return `${genus} '${hyb}'`;
    if (mother || father) return `${genus} ${strip(mother || '?')} × ${strip(father || '?')}`;
    return `${genus} hybrid`;
  }
  function newNameValue() {
    const kind = nnKind();
    const mother = $('nnMother').value.trim();
    const father = $('nnFather').value.trim();
    const hy = isHybridKind(kind);
    const parentage = hy && (mother || father) ? `${mother || '?'} × ${father || '?'}` : '';
    const name = ($('nnFinal').value || '').replace(/\s+/g, ' ').trim();
    const genus = nnGenusValue() || deriveGenus(name);
    return { kind, genus, name, parentage };
  }
  function renderNewName() {
    const kind = nnKind();
    const hy = isHybridKind(kind);
    $('nnSpeciesBox').classList.toggle('hidden', kind === 'hybrid');
    $('nnEpLabel').firstChild.textContent = kind === 'natural-hybrid' ? L('Name of the natural hybrid ', 'Naam van die natuurlike baster ') : L('Species name ', 'Spesienaam ');
    $('nnEpithet').placeholder = kind === 'natural-hybrid' ? L('e.g. alexis', 'bv. alexis') : L('e.g. pillansii or saudi-arabica', 'bv. pillansii of saudi-arabica');
    $('nnHybNameBox').classList.toggle('hidden', kind !== 'hybrid');
    $('nnParentsBox').classList.toggle('hidden', !hy);
    $('nnNewNote').classList.toggle('hidden', kind !== 'new-species');
    if (!nnFinalTouched) $('nnFinal').value = autoName();
    const v = newNameValue();
    const known = v.name && knownNameIndex().get(normText(v.name));
    const t = KIND_TAG[kind];
    $('nnPreview').innerHTML = v.name
      ? `${esc(L('It will be called:', 'Dit sal heet:'))} <strong><em>${esc(v.name)}</em></strong>${t ? ` <span class="si-tag ${kind === 'new-species' ? 'newsp-tag' : 'hybrid-tag'}">${t[0]} ${esc(L(t[1], t[2]))}</span>` : ''}${known ? `<br><small>${esc(L('This name is already in your list.', 'Hierdie naam is reeds in jou lys.'))}</small>` : ''}`
      : esc(L('Type a genus and a name.', 'Tik ’n genus en ’n naam.'));
    $('nnSave').disabled = !v.name || v.name.split(' ').length < 2;
  }
  async function saveNewName() {
    const v = newNameValue();
    if (!v.name) return;
    const cur = customEntry(v.name);
    if (cur) Object.assign(cur, { kind: v.kind, parentage: v.parentage || cur.parentage });
    else if (!knownNameIndex().has(normText(v.name)) || v.kind !== 'species') state.customNames.push({ ...v, addedAt: todayISO() });
    await saveMeta('customNames', state.customNames);
    $('newNameDialog').close();
    $('genus').value = v.genus;
    $('scientificName').value = v.name;
    syncPickersFromFields();
    afterNameChange();
    renderMyNames();
    showNotice(L(`“${v.name}” is now in your list.`, `“${v.name}” is nou in jou lys.`));
  }
  function cancelNewName() {
    $('newNameDialog').close();
    syncPickersFromFields();
  }
  function renderMyNames() {
    const box = $('nnMine');
    if (!box) return;
    box.innerHTML = state.customNames.length
      ? state.customNames.map((c, i) => `<li><em>${esc(c.name)}</em> ${c.kind === 'species' ? '★' : (KIND_TAG[c.kind] || KIND_TAG.hybrid)[0]}${c.parentage ? ` <small>(${esc(c.parentage)})</small>` : ''}
          <button type="button" class="smallbtn" data-del-name="${i}" aria-label="Remove">×</button></li>`).join('')
      : `<li class="muted">${esc(L('None yet.', 'Nog geen nie.'))}</li>`;
    $('nnMineCount').textContent = String(state.customNames.length);
  }
  function wireNewName() {
    ['nnGenus', 'nnEpithet', 'nnHybName', 'nnMother', 'nnFather'].forEach((id) => $(id).addEventListener('input', renderNewName));
    $('nnFinal').addEventListener('input', () => { nnFinalTouched = Boolean($('nnFinal').value.trim()); renderNewName(); });
    document.querySelectorAll('input[name="nnKind"]').forEach((r) => r.addEventListener('change', renderNewName));
    $('nnSave').addEventListener('click', saveNewName);
    $('nnCancel').addEventListener('click', cancelNewName);
    $('newNameDialog').addEventListener('cancel', () => setTimeout(syncPickersFromFields, 0));
    $('nnMine').addEventListener('click', async (e) => {
      const b = e.target.closest('[data-del-name]');
      if (!b) return;
      const c = state.customNames[Number(b.dataset.delName)];
      if (!c) return;
      const used = state.plants.some((p) => normText(p.scientificName) === normText(c.name));
      if (!window.confirm(used
        ? L(`Remove “${c.name}” from your list? Plants with this name keep it.`, `Verwyder “${c.name}” uit jou lys? Plante met hierdie naam hou dit.`)
        : L(`Remove “${c.name}” from your list?`, `Verwyder “${c.name}” uit jou lys?`))) return;
      state.customNames.splice(Number(b.dataset.delName), 1);
      await saveMeta('customNames', state.customNames);
      renderMyNames();
    });
    renderMyNames();
  }

  async function exportJSON() {
    const payload = backupPayload();
    const fileName = `stapeliad-collector-backup-${todayISO()}.json`;
    const json = JSON.stringify(payload);
    const sumE = backupSummary(payload, json.length);
    let done = false;
    const onPhone = window.matchMedia?.('(pointer: coarse)').matches;
    if (onPhone && typeof File === 'function' && navigator.canShare) {
      try {
        const file = new File([json], fileName.replace(/\.json$/, '.txt'), { type: 'text/plain' });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], title: 'Stapeliad Collector backup', text: 'Backup of my stapeliad collection — save this file on your PC.' });
          done = true;
        }
      } catch (err) {
        if (err && err.name === 'AbortError') {
          showNotice('Backup not sent. Tap Back up now again when you are ready.');
          return;
        }
      }
    }
    if (!done) {
      downloadFile(fileName, json, 'application/json');
      done = true;
    }
    await saveMeta('lastBackupAt', Date.now());
    $('backupBanner').classList.add('hidden');
    await renderLastBackup();
    showNotice(onPhone
      ? L(`Backup made: ${sumE.text}. Keep a copy on your PC or in Google Drive.`, `Rugsteun gemaak: ${sumE.text}. Hou ’n kopie op jou rekenaar of in Google Drive.`)
      : L(`Backup saved as ${fileName}: ${sumE.text}. Keep it somewhere safe, such as Documents › Stapeliad backups.`, `Rugsteun gestoor as ${fileName}: ${sumE.text}. Hou dit veilig, soos in Documents › Stapeliad backups.`));
  }

  // ---------- Word (.docx) plant list, built offline ----------
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();

  function crc32(bytes) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  // Minimal uncompressed ZIP writer (a .docx is a ZIP of XML files).
  function zipStore(files, mime) {
    const enc = new TextEncoder();
    const parts = [];
    const central = [];
    let offset = 0;
    const DOS_DATE = 33; // 1980-01-01
    files.forEach((f) => {
      const name = enc.encode(f.name);
      const data = typeof f.data === 'string' ? enc.encode(f.data) : f.data;
      const crc = crc32(data);
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true);
      lh.setUint16(8, 0, true); lh.setUint16(10, 0, true); lh.setUint16(12, DOS_DATE, true);
      lh.setUint32(14, crc, true); lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true);
      lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
      parts.push(new Uint8Array(lh.buffer), name, data);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true);
      ch.setUint16(10, 0, true); ch.setUint16(12, 0, true); ch.setUint16(14, DOS_DATE, true);
      ch.setUint32(16, crc, true); ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true);
      ch.setUint16(28, name.length, true); ch.setUint32(42, offset, true);
      central.push(new Uint8Array(ch.buffer), name);
      offset += 30 + name.length + data.length;
    });
    const cdSize = central.reduce((sum, a) => sum + a.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
    end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
    return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: mime });
  }

  function xmlEsc(s) {
    return String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  }

  // Word paragraph; runs = [{ text, italic, bold, size (half-points), color }]
  function wPara(runs, { spaceBefore = 0, spaceAfter = 60, indent = 0, keepNext = false } = {}) {
    const pPr = `<w:pPr>${keepNext ? '<w:keepNext/>' : ''}<w:spacing w:before="${spaceBefore}" w:after="${spaceAfter}"/>${indent ? `<w:ind w:left="${indent}"/>` : ''}</w:pPr>`;
    const r = runs.map((run) => `<w:r><w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia" w:cs="Georgia"/>${run.bold ? '<w:b/>' : ''}${run.italic ? '<w:i/>' : ''}${run.color ? `<w:color w:val="${run.color}"/>` : ''}<w:sz w:val="${run.size || 22}"/></w:rPr><w:t xml:space="preserve">${xmlEsc(run.text)}</w:t></w:r>`).join('');
    return `<w:p>${pPr}${r}</w:p>`;
  }

  // Botanical style: names in italics, rank words (subsp., var., f.) upright.
  function nameRuns(name, size = 22) {
    return String(name).split(' ').map((word, i, arr) => ({
      text: word + (i < arr.length - 1 ? ' ' : ''),
      italic: !/^(subsp\.|ssp\.|var\.|f\.|forma|cv\.|aff\.|cf\.|sp\.|spp\.)$/i.test(word),
      size
    }));
  }

  function buildPlantListDocx(groups, subtitle, note = '', topNote = '') {
    const body = [
      wPara([{ text: isAf() ? 'Stapeliad-versamelaar — Plantlys' : 'Stapeliad Collector — Plant list', bold: true, size: 36, color: '183D32' }], { spaceAfter: 60 }),
      wPara([{ text: subtitle, size: 20, color: '68766F' }], { spaceAfter: topNote ? 60 : 240 })
    ];
    if (topNote) body.push(wPara([{ text: topNote, bold: true, size: 18, color: '9A7A2A' }], { spaceAfter: 240 }));
    groups.forEach(([genus, names]) => {
      body.push(wPara([{ text: genus, bold: true, italic: true, size: 26, color: '183D32' }, { text: `  (${names.length})`, size: 20, color: '68766F' }], { spaceBefore: 200, spaceAfter: 60, keepNext: true }));
      names.forEach((n) => body.push(wPara(nameRuns(n), { spaceAfter: 20, indent: 360 })));
    });
    if (note) body.push(wPara([{ text: note, italic: true, size: 18, color: '68766F' }], { spaceBefore: 360 }));
    const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body.join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`;
    const types = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`;
    const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`;
    return zipStore([
      { name: '[Content_Types].xml', data: types },
      { name: '_rels/.rels', data: rels },
      { name: 'word/document.xml', data: doc }
    ], 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  }

  // v1.7.6: Word list with one photo per plant (each pot on its own row, with colour form and how many)
  function jpegForWord(dataUrl, maxSide = 900) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
        const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
        c.toBlob(async (b) => resolve(b ? { bytes: new Uint8Array(await b.arrayBuffer()), w: c.width, h: c.height } : null), 'image/jpeg', 0.82);
      };
      img.onerror = () => resolve(null);
      img.src = dataUrl;
    });
  }
  // v2.2: the collector can choose the photo for the Word list (or "no photo"); otherwise a flower-face photo, else the first
  function bestPhoto(p) {
    if (p.listPhotoId === 'none') return null;
    const chosen = p.listPhotoId && p.photos.find((ph) => ph.id === p.listPhotoId);
    return chosen || p.photos.find((ph) => ph.label === 'Flower face') || p.photos[0] || null;
  }
  const sortForList = (list) => [...list].sort((a, b) => (b.genus === UNNAMED_GENUS) - (a.genus === UNNAMED_GENUS) || (a.genus || '').localeCompare(b.genus || '') || a.scientificName.localeCompare(b.scientificName) || String(a.colourForm || '').localeCompare(String(b.colourForm || '')));
  let wpList = [];
  let wpDone = null;
  const wpPick = new Map();
  function openWordPhotoChooser(list, opts = {}) {
    wpList = list;
    wpDone = opts.onDone || exportPhotoList;
    wpPick.clear();
    $('wpMake').textContent = opts.button || L('📄 Make the Word document', '📄 Maak die Word-dokument');
    $('wpLeadText').innerHTML = opts.lead || L('Tap the photo you want in the Word list next to each plant, or <b>No photo</b>. The app remembers your choice for next time.', 'Tik die foto wat jy in die Word-lys wil hê langs elke plant, of <b>Geen foto</b>. Die app onthou jou keuse vir volgende keer.');
    const withPh = sortForList(list).filter((p) => p.photos.length);
    if (!withPh.length) { wpDone(list); return; }
    $('wpList').innerHTML = withPh.map((p) => {
      const cur = bestPhoto(p);
      const sel = cur ? cur.id : 'none';
      wpPick.set(p.id, sel);
      const thumbs = p.photos.map((ph, k) => `<button type="button" class="wp-ph${ph.id === sel ? ' on' : ''}" data-wp-plant="${esc(p.id)}" data-wp-photo="${esc(ph.id)}" aria-pressed="${ph.id === sel}" aria-label="${esc(L(`Photo ${k + 1}`, `Foto ${k + 1}`))}"><img src="${thumbSrc(ph)}" alt="" loading="lazy"></button>`).join('');
      const none = `<button type="button" class="wp-ph wp-none${sel === 'none' ? ' on' : ''}" data-wp-plant="${esc(p.id)}" data-wp-photo="none" aria-pressed="${sel === 'none'}">${esc(L('No photo', 'Geen foto'))}</button>`;
      return `<div class="wp-row"><div class="wp-name"><strong>${esc(showName(p))}</strong>${p.colourForm ? `<small>${esc(window.t ? window.t(p.colourForm) : p.colourForm)}</small>` : ''}</div><div class="wp-strip">${thumbs}${none}</div></div>`;
    }).join('');
    const without = list.length - withPh.length;
    $('wpNote').textContent = without ? L(`${without} plant${without === 1 ? '' : 's'} without a photo will be listed without one.`, `${without} plant${without === 1 ? '' : 'e'} sonder ’n foto sal sonder een gelys word.`) : '';
    $('wordPhotoDialog').showModal();
  }
  async function exportPhotoList(list, sale = false) {
    const af = isAf();
    showNotice(af ? 'Besig om die Word-dokument met foto’s te maak…' : 'Making the Word document with photos…');
    const sorted = [...list].sort((a, b) => (b.genus === UNNAMED_GENUS) - (a.genus === UNNAMED_GENUS) || (a.genus || '').localeCompare(b.genus || '') || a.scientificName.localeCompare(b.scientificName) || String(a.colourForm || '').localeCompare(String(b.colourForm || '')));
    const media = [];
    const body = [];
    const genera = new Set(sorted.filter((p) => !p.unnamed).map((p) => p.genus));
    const withPhoto = sorted.filter((p) => p.photos.length).length;
    const subtitle = (af
      ? `${state.ownerName ? `Versameling van ${state.ownerName} · ` : ''}${sorted.length} ${sorted.length === 1 ? 'plant' : 'plante'} in ${genera.size} ${genera.size === 1 ? 'genus' : 'genera'} · ${fmtDate(todayISO())}`
      : `${state.ownerName ? `Collection of ${state.ownerName} · ` : ''}${sorted.length} ${sorted.length === 1 ? 'plant' : 'plants'} in ${genera.size} ${genera.size === 1 ? 'genus' : 'genera'} · ${fmtDate(todayISO())}`);
    const saleTotal = list.reduce((s, p) => s + (p.forSaleQty || 1), 0);
    const saleSub = af
      ? `${state.ownerName ? `Van ${state.ownerName} · ` : ''}${list.length} ${list.length === 1 ? 'soort' : 'soorte'}, ${saleTotal} ${saleTotal === 1 ? 'plant' : 'plante'} altesaam · ${fmtDate(todayISO())}`
      : `${state.ownerName ? `From ${state.ownerName} · ` : ''}${list.length} kind${list.length === 1 ? '' : 's'}, ${saleTotal} plant${saleTotal === 1 ? '' : 's'} in total · ${fmtDate(todayISO())}`;
    body.push(wPara([{ text: sale ? (af ? '🛒 Plante te koop' : '🛒 Plants for sale') : (af ? 'Stapeliad-versamelaar — Plantlys met foto’s' : 'Stapeliad Collector — Plant list with photos'), bold: true, size: 36, color: '183D32' }], { spaceAfter: 60 }));
    body.push(wPara([{ text: sale ? saleSub : subtitle, size: 20, color: '68766F' }], { spaceAfter: trialLocked() ? 60 : 240 }));
    if (trialLocked()) body.push(wPara([{ text: af ? 'DEMO-KOPIE — gemaak met die demo-weergawe van Stapeliad-versamelaar' : 'DEMO COPY — made with the demo version of Stapeliad Collector', bold: true, size: 18, color: '9A7A2A' }], { spaceAfter: 240 }));
    const PHOTO_W = 1980000; // 5.5 cm
    const MAX_H = 2340000;  // 6.5 cm
    const border = '<w:top w:val="single" w:sz="4" w:color="D5DDD8"/><w:left w:val="nil"/><w:bottom w:val="single" w:sz="4" w:color="D5DDD8"/><w:right w:val="nil"/><w:insideH w:val="single" w:sz="4" w:color="D5DDD8"/><w:insideV w:val="nil"/>';
    let rows = [];
    let curGenus = null;
    const flush = () => {
      if (!rows.length) return;
      body.push(`<w:tbl><w:tblPr><w:tblW w:w="9638" w:type="dxa"/><w:tblBorders>${border}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="80" w:type="dxa"/><w:left w:w="80" w:type="dxa"/><w:bottom w:w="80" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid><w:gridCol w:w="3400"/><w:gridCol w:w="6238"/></w:tblGrid>${rows.join('')}</w:tbl>`);
      body.push(wPara([{ text: '' }], { spaceAfter: 0 }));
      rows = [];
    };
    for (const p of sorted) {
      if (p.genus !== curGenus) {
        flush();
        curGenus = p.genus;
        const count = sorted.filter((x) => x.genus === curGenus).length;
        body.push(wPara([{ text: p.unnamed ? (af ? 'Nog nie benoem nie' : 'Not yet named') : curGenus, bold: true, italic: !p.unnamed, size: 26, color: '183D32' }, { text: `  (${count})`, size: 20, color: '68766F' }], { spaceBefore: 200, spaceAfter: 60, keepNext: true }));
      }
      let pic = `<w:p><w:r><w:rPr><w:i/><w:color w:val="98A39D"/><w:sz w:val="18"/></w:rPr><w:t>${xmlEsc(af ? '(geen foto nie)' : '(no photo)')}</w:t></w:r></w:p>`;
      const ph = bestPhoto(p);
      const j = ph ? await jpegForWord(ph.dataUrl) : null;
      if (j) {
        const n = media.length + 1;
        media.push(j.bytes);
        let cx = PHOTO_W, cy = Math.round(PHOTO_W * j.h / j.w);
        if (cy > MAX_H) { cx = Math.round(cx * MAX_H / cy); cy = MAX_H; }
        pic = `<w:p><w:pPr><w:spacing w:after="0"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${n}" name="Photo ${n}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${n}" name="photo${n}.jpg"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rImg${n}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
      }
      const name = p.unnamed ? [{ text: showName(p), bold: true, size: 24 }] : nameRuns(p.scientificName, 24).map((r) => ({ ...r, bold: true }));
      const lines = [wPara(name, { spaceAfter: 40 })];
      if (p.acceptedName) lines.push(wPara([{ text: `→ ${p.acceptedName}`, italic: true, size: 20, color: '68766F' }], { spaceAfter: 40 }));
      if (p.hybrid && p.parentage) lines.push(wPara([{ text: `${af ? 'Ouers' : 'Parents'}: ${p.parentage}`, size: 20 }], { spaceAfter: 40 }));
      if (p.colourForm) lines.push(wPara([{ text: `${af ? 'Kleurvorm' : 'Colour form'}: `, size: 20, color: '68766F' }, { text: window.t ? window.t(p.colourForm) : p.colourForm, size: 20 }], { spaceAfter: 40 }));
      if (sale) lines.push(wPara([{ text: `${p.forSaleQty || 1} ${af ? 'beskikbaar' : 'available'}`, size: 24, color: '1F6B2E', bold: true }], { spaceAfter: 40 }));
      if (!sale && (p.quantity || 1) > 1) lines.push(wPara([{ text: `${af ? 'Hoeveel' : 'How many'}: `, size: 20, color: '68766F' }, { text: String(p.quantity), size: 20 }], { spaceAfter: 40 }));
      if (!sale && p.status === 'reference') lines.push(wPara([{ text: af ? 'Wenslys' : 'Wishlist', size: 18, color: '9A7A2A' }], { spaceAfter: 40 }));
      if (!sale && p.forSale && isPot(p)) lines.push(wPara([{ text: `🛒 ${af ? 'Te koop' : 'For sale'}${p.forSaleQty > 1 ? ` (${p.forSaleQty})` : ''}`, size: 20, color: '1F6B2E', bold: true }], { spaceAfter: 40 }));
      rows.push(`<w:tr><w:trPr><w:cantSplit/></w:trPr><w:tc><w:tcPr><w:tcW w:w="3400" w:type="dxa"/></w:tcPr>${pic}</w:tc><w:tc><w:tcPr><w:tcW w:w="6238" w:type="dxa"/></w:tcPr>${lines.join('')}</w:tc></w:tr>`);
    }
    flush();
    if (sale) body.push(wPara([{ text: af ? 'Pryse, afhaal en pos: kontak die verkoper.' : 'Prices, collection and postage: please contact the seller.', italic: true, size: 20, color: '68766F' }], { spaceBefore: 360 }));
    if (state.license) body.push(wPara([{ text: `${af ? 'Stapeliad-versamelaar · Gelisensieer aan' : 'Stapeliad Collector · Licensed to'} ${state.license.name}`, italic: true, size: 18, color: '68766F' }], { spaceBefore: sale ? 120 : 360 }));
    const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><w:body>${body.join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`;
    const types = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`;
    const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`;
    const docRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${media.map((_, i) => `<Relationship Id="rImg${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/photo${i + 1}.jpg"/>`).join('')}</Relationships>`;
    const blob = zipStore([
      { name: '[Content_Types].xml', data: types },
      { name: '_rels/.rels', data: rels },
      { name: 'word/document.xml', data: doc },
      { name: 'word/_rels/document.xml.rels', data: docRels },
      ...media.map((bytes, i) => ({ name: `word/media/photo${i + 1}.jpg`, data: bytes }))
    ], 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = sale ? `${af ? 'stapeliad-plante-te-koop-met-fotos' : 'stapeliad-plants-for-sale-with-photos'}-${todayISO()}.docx` : `${af ? 'stapeliad-plantlys-met-fotos' : 'stapeliad-plant-list-with-photos'}-${todayISO()}.docx`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    const shown = sorted.filter((p) => bestPhoto(p)).length;
    showNotice(sale
      ? (af ? `Plante te koop as Word-dokument uitgevoer: ${sorted.length} soorte, ${shown} met ’n foto.` : `Plants for sale exported as a Word document: ${sorted.length} kinds, ${shown} with a photo.`)
      : (af ? `Plantlys met foto’s as Word-dokument uitgevoer: ${sorted.length} plante, ${shown} met ’n foto.` : `Plant list with photos exported as a Word document: ${sorted.length} plants, ${shown} with a photo.`));
  }

  function exportShareList() {
    const collectionOnly = $('shareCollectionOnly').checked;
    if ($('shareWithPhotos').checked) {
      const listP = state.plants.filter((p) => (collectionOnly ? isPot(p) : p.status !== 'deceased'));
      if (!listP.length) { showNotice(collectionOnly ? 'No plants in your collection yet — nothing to export.' : 'No plants to export.'); return; }
      openWordPhotoChooser(listP);
      return;
    }
    const list = state.plants.filter((p) => !p.unnamed && (collectionOnly ? isPot(p) : p.status !== 'deceased'));
    if (!list.length) {
      showNotice(collectionOnly ? 'No plants in your collection yet — nothing to export.' : 'No plants to export.');
      return;
    }
    const byGenus = new Map();
    list.forEach((p) => {
      const g = p.genus || deriveGenus(p.scientificName);
      if (!byGenus.has(g)) byGenus.set(g, new Set());
      byGenus.get(g).add(p.scientificName);
    });
    const groups = [...byGenus.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([g, set]) => [g, [...set].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()))]);
    const total = groups.reduce((sum, [, names]) => sum + names.length, 0);
    const subtitle = isAf()
      ? `${state.ownerName ? `Versameling van ${state.ownerName} · ` : ''}${total} ${total === 1 ? 'spesie' : 'spesies'} in ${groups.length} ${groups.length === 1 ? 'genus' : 'genera'} · ${fmtDate(todayISO())}`
      : `${state.ownerName ? `Collection of ${state.ownerName} · ` : ''}${total} species in ${groups.length} ${groups.length === 1 ? 'genus' : 'genera'} · ${fmtDate(todayISO())}`;
    const af = isAf();
    const topNote = trialLocked()
      ? (af ? 'DEMO-KOPIE — gemaak met die demo-weergawe van Stapeliad-versamelaar' : 'DEMO COPY — made with the demo version of Stapeliad Collector')
      : '';
    const note = state.license ? `${af ? 'Stapeliad-versamelaar · Gelisensieer aan' : 'Stapeliad Collector · Licensed to'} ${state.license.name}` : '';
    const blob = buildPlantListDocx(groups, subtitle, note, topNote);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `stapeliad-collector-plant-list-${todayISO()}.docx`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showNotice(`Plant list exported as a Word document: ${total} species in ${groups.length} genera (names only).`);
  }

  // ---------- taxonomy cleanup ----------
  function tidyRankNotation(name) {
    return name
      .replace(/\bssp\.?\s+/g, 'subsp. ')
      .replace(/\bsubsp\s+/g, 'subsp. ')
      .replace(/\bvar\s+/g, 'var. ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function hasUserContent(p) {
    return Boolean(
      p.status !== 'reference' || p.tagNumber || p.fieldNumber || p.locality || p.plantCode ||
      p.notes || p.acquiredDate || p.acquiredFrom || p.photos.length || p.favourite || p.floweringLog.length
    );
  }

  async function runTaxonomyCleanup() {
    if (!state.plants.length) {
      showNotice('No plants in the database to check.');
      return;
    }

    const snapshot = state.plants.map((p) => JSON.parse(JSON.stringify(p)));
    const working = state.plants.map((p) => normalizePlant(JSON.parse(JSON.stringify(p))));
    let fixedNames = 0;
    let mappedSynonyms = 0;
    let mergedDuplicates = 0;

    for (const p of working) {
      const tidy = tidyRankNotation(p.scientificName);
      const target = TAXONOMY_TYPOS[tidy] || tidy;
      if (target !== p.scientificName) {
        p.scientificName = target;
        p.genus = deriveGenus(p.scientificName);
        fixedNames++;
      }
      if (p.genus === 'Angolluma') {
        if (!p.acceptedName) {
          p.acceptedName = 'Orbea ' + p.scientificName.split(/\s+/).slice(1).join(' ');
          mappedSynonyms++;
        }
      } else if (SYNONYM_MAP[p.scientificName] && !p.acceptedName) {
        p.acceptedName = SYNONYM_MAP[p.scientificName];
        mappedSynonyms++;
      }
      if (/(hybrids|freaks|unknown\??$)/i.test(p.scientificName) && !p.notes) {
        p.notes = 'Flagged by taxonomy cleanup: placeholder / unverified entry, not a natural taxon.';
      }
    }

    // Remove empty stubs that duplicate another record exactly, or whose accepted name already exists.
    const kept = [];
    const seen = new Map();
    const names = new Set(working.map((p) => p.scientificName.toLowerCase()));
    const sorted = [...working].sort((a, b) => Number(hasUserContent(b)) - Number(hasUserContent(a)));
    for (const p of sorted) {
      const key = p.scientificName.toLowerCase();
      if (!hasUserContent(p)) {
        if (seen.has(key)) { mergedDuplicates++; continue; }
        if (p.acceptedName && names.has(p.acceptedName.toLowerCase()) && p.acceptedName.toLowerCase() !== key) {
          mergedDuplicates++;
          continue;
        }
      }
      if (!seen.has(key)) seen.set(key, p);
      kept.push(p);
    }

    state.plants = kept;
    await dbReplaceAll('plants', kept);
    refreshAll();
    showToast(
      `Cleaned: ${fixedNames} names tidied, ${mappedSynonyms} synonym links, ${mergedDuplicates} empty duplicate stubs removed.`,
      async () => {
        state.plants = snapshot.map(normalizePlant);
        await dbReplaceAll('plants', state.plants);
        refreshAll();
      }
    );
  }

  // ---------- events ----------
  function wireEvents() {
    window.addEventListener('online', updateConnectionStatus);
    window.addEventListener('offline', updateConnectionStatus);

    let heroTapAt = 0;
    $('toggleHero').addEventListener('click', async (e) => {
      // A quick double tap (common on some Samsung phones and for new users) used to hide and show the cover again at once.
      const now = Date.now();
      if (now - heroTapAt < 700) { e.preventDefault(); return; }
      heroTapAt = now;
      const hero = $('heroCover');
      const collapsed = hero.classList.toggle('collapsed');
      $('toggleHero').textContent = collapsed ? 'Show cover' : 'Hide cover';
      $('toggleHero').setAttribute('aria-expanded', String(!collapsed));
      await saveMeta('heroCollapsed', collapsed);
    });

    $('guideDrawer').addEventListener('toggle', async () => {
      await saveMeta('guideOpen', $('guideDrawer').open);
    });

    // Search re-renders on "input" only. Listening to "change" as well re-rendered the list when the
    // search box lost focus, which swallowed the first tap on a card button.
    $('search').addEventListener('input', renderCollection);
    ['statusFilter', 'genusFilter', 'dormancyFilter'].forEach((id) => {
      $(id).addEventListener('change', renderCollection);
    });

    $('searchHint').addEventListener('click', (e) => {
      const b = e.target.closest('[data-hint]');
      if (!b) return;
      if (b.dataset.hint === 'search-all') $('statusFilter').value = 'all';
      if (b.dataset.hint === 'clear-flowered') state.floweredThisYearOnly = false;
      renderCollection();
    });

    $('favouritesOnly').addEventListener('click', () => {
      state.favouritesOnly = !state.favouritesOnly;
      $('favouritesOnly').classList.toggle('active', state.favouritesOnly);
      renderCollection();
    });

    $('hasPhotoOnly').addEventListener('click', () => {
      state.hasPhotoOnly = !state.hasPhotoOnly;
      $('hasPhotoOnly').classList.toggle('active', state.hasPhotoOnly);
      renderCollection();
    });

    $('treatmentsDueOnly').addEventListener('click', () => {
      state.treatmentsDueOnly = !state.treatmentsDueOnly;
      $('treatmentsDueOnly').classList.toggle('active', state.treatmentsDueOnly);
      renderCollection();
    });

    $('clearFilters').addEventListener('click', () => {
      $('search').value = '';
      $('statusFilter').value = 'collection';
      $('genusFilter').value = '';
      $('dormancyFilter').value = '';
      state.favouritesOnly = false;
      state.hasPhotoOnly = false;
      state.treatmentsDueOnly = false;
      state.floweredThisYearOnly = false;
      $('favouritesOnly').classList.remove('active');
      $('hasPhotoOnly').classList.remove('active');
      $('treatmentsDueOnly').classList.remove('active');
      renderCollection();
    });

    document.querySelectorAll('[data-stat-status]').forEach((btn) => {
      btn.addEventListener('click', () => {
        $('statusFilter').value = btn.dataset.statStatus;
        renderCollection();
        $('plantGrid').scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });

    $('statDueBtn').addEventListener('click', () => {
      state.showDuePanel = true;
      renderDuePanel();
      if (!$('duePanel').classList.contains('hidden')) {
        $('duePanel').scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else {
        showNotice('No treatments due in the next 7 days.');
      }
    });

    $('statFlowerBtn').addEventListener('click', () => {
      state.floweredThisYearOnly = !state.floweredThisYearOnly;
      if (state.floweredThisYearOnly) $('statusFilter').value = 'all';
      renderCollection();
      $('plantGrid').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    $('statLossBtn').addEventListener('click', () => {
      state.showLossPanel = !state.showLossPanel;
      renderLossPanel();
      if (state.showLossPanel) $('lossPanel').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    $('toggleLossPanel').addEventListener('click', () => {
      state.showLossPanel = false;
      renderLossPanel();
    });

    $('toggleDuePanel').addEventListener('click', () => {
      state.showDuePanel = false;
      renderDuePanel();
    });

    $('showSource').addEventListener('change', async () => {
      state.showSource = $('showSource').checked;
      await saveMeta('showSource', state.showSource);
      renderCollection();
    });
    $('viewCards').addEventListener('click', async () => {
      state.view = 'cards';
      $('viewCards').classList.add('active');
      $('viewList').classList.remove('active');
      await saveMeta('view', 'cards');
      renderCollection();
    });

    $('viewList').addEventListener('click', async () => {
      state.view = 'list';
      $('viewList').classList.add('active');
      $('viewCards').classList.remove('active');
      await saveMeta('view', 'list');
      renderCollection();
    });

    $('expandAll').addEventListener('click', () => {
      document.querySelectorAll('.genus-group').forEach((d) => {
        fillGroup(d);
        d.open = true;
        state.expandedGenera.add(d.dataset.genus);
      });
    });

    $('collapseAll').addEventListener('click', () => {
      state.expandedGenera.clear();
      document.querySelectorAll('.genus-group').forEach((d) => { d.open = false; });
    });

    $('plantGrid').addEventListener('toggle', (e) => {
      if (e.target.matches('.genus-group')) {
        const g = e.target.dataset.genus;
        if (e.target.open) fillGroup(e.target);
        if (e.target.open) state.expandedGenera.add(g);
        else state.expandedGenera.delete(g);
      }
    }, true);

    $('plantGrid').addEventListener('click', async (e) => {
      const editBtn = e.target.closest('[data-edit]');
      if (editBtn) {
        const p = state.plants.find((x) => x.id === editBtn.dataset.edit);
        if (p) openPlantDialog(p);
        return;
      }

      const flowerBtn = e.target.closest('[data-flower]');
      if (flowerBtn) {
        const p = state.plants.find((x) => x.id === flowerBtn.dataset.flower);
        if (p) {
          openFlowerDialog(p);
          openCamera({ label: 'Flower face', title: `Flowering: ${p.scientificName}`, onPhotos: addFlowerShots }); // one tap opens the camera
        }
        return;
      }

      const favBtn = e.target.closest('[data-fav]');
      if (favBtn) {
        const p = state.plants.find((x) => x.id === favBtn.dataset.fav);
        if (p) {
          p.favourite = !p.favourite;
          await dbPut('plants', p);
          refreshAll();
        }
        return;
      }

      const benchBtn = e.target.closest('[data-add-bench]');
      if (benchBtn) {
        const p = state.plants.find((x) => x.id === benchBtn.dataset.addBench);
        if (p) {
          const before = { status: p.status, acquiredDate: p.acquiredDate, plantCode: p.plantCode, codeName: p.codeName };
          p.status = 'collection';
          if (!p.acquiredDate) p.acquiredDate = todayISO();
          if (!p.plantCode) await issueCode(p);
          hayCache.delete(p);
          await dbPut('plants', p);
          refreshAll();
          showToast(state.advanced ? `Added ${p.scientificName} to your collection as ${p.plantCode}.` : `Added ${p.scientificName} to your collection.`, async () => {
            Object.assign(p, before);
            hayCache.delete(p);
            await dbPut('plants', p);
            refreshAll();
          });
        }
        return;
      }

      const zoomImg = e.target.closest('[data-zoom-plant]');
      if (zoomImg) {
        const p = state.plants.find((x) => x.id === zoomImg.dataset.zoomPlant);
        if (p && p.photos.length) openGallery(p.photos, 0, showName(p), { kind: 'plant', id: p.id });
      }
    });

    $('dueList').addEventListener('click', async (e) => {
      const doneBtn = e.target.closest('[data-done-treat]');
      if (!doneBtn) return;
      const t = state.treatments.find((x) => x.id === doneBtn.dataset.doneTreat);
      if (!t) return;
      const today = todayISO();
      t.done = true;
      const next = normalizeTreatment({
        ...t,
        id: uuid(),
        dateTreated: today,
        nextDue: t.intervalDays ? addDays(today, t.intervalDays) : '',
        done: !t.intervalDays
      });
      await dbPut('treatments', t);
      await dbPut('treatments', next);
      state.treatments.push(next);
      refreshAll();
      showToast(t.intervalDays ? `Application logged. Next due ${fmtDate(next.nextDue)}.` : 'Application logged.', async () => {
        t.done = false;
        await dbPut('treatments', t);
        await dbDelete('treatments', next.id);
        state.treatments = state.treatments.filter((x) => x.id !== next.id);
        refreshAll();
      });
    });

    $('filterToggle').addEventListener('click', () => {
      const open = $('filterPanel').classList.toggle('hidden') === false;
      $('filterToggle').setAttribute('aria-expanded', String(open));
      $('filterToggle').classList.toggle('active', open);
    });
    $('fabAdd').addEventListener('click', () => openPlantDialog(null));
    $('advancedToggle').addEventListener('change', async () => {
      state.advanced = $('advancedToggle').checked;
      await saveMeta('advanced', state.advanced);
      applyMode();
      refreshAll();
      showToast(state.advanced ? 'Advanced features are on.' : 'Simple mode: advanced features hidden. Nothing was deleted.');
    });
    $('welcomeReopen').addEventListener('click', async () => {
      state.welcomeDone = false;
      await saveMeta('welcomeDone', false);
      renderWelcome();
      $('welcomeCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    $('welcomeDismiss').addEventListener('click', async () => {
      state.welcomeDone = true;
      await saveMeta('welcomeDone', true);
      renderWelcome();
    });
    $('wsNameBtn').addEventListener('click', () => { window.scrollTo({ top: 0, behavior: 'smooth' }); openOwnerEditor(); });
    $('wsPlantBtn').addEventListener('click', () => openPlantDialog(null));
    $('sensitiveLocality').addEventListener('change', () => $('gpsRow').classList.toggle('blurred', $('sensitiveLocality').checked));
    $('gpsHere').addEventListener('click', () => {
      const tr_ = (m) => (window.t ? window.t(m) : m);
      if (!navigator.geolocation) { showToast(tr_('Could not get your location. Check that location is switched on and allowed for this app.')); return; }
      $('gpsHere').disabled = true;
      navigator.geolocation.getCurrentPosition((pos) => {
        $('gps').value = `${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)}`;
        $('gpsHere').disabled = false;
        showToast(tr_('Location added.'));
      }, () => {
        $('gpsHere').disabled = false;
        showToast(tr_('Could not get your location. Check that location is switched on and allowed for this app.'));
      }, { enableHighAccuracy: true, timeout: 15000 });
    });
    $('wsHomeBtn').addEventListener('click', () => {
      if (deferredInstall) { $('installBtn').click(); return; }
      try { localStorage.removeItem('stapeliad-install-dismissed'); } catch (_) { /* ignore */ }
      renderInstallBar();
      $('installBar').scrollIntoView({ behavior: 'smooth', block: 'center' });
      $('installBar').classList.remove('flash'); void $('installBar').offsetWidth; $('installBar').classList.add('flash');
    });
    document.addEventListener('click', async (e) => {
      if (!e.target.closest) return;
      if (e.target.closest('#showExample')) {
        try {
          if (typeof window.buildExamplePlant !== 'function') {
            await new Promise((ok, fail) => { const sc = document.createElement('script'); sc.src = 'example-plant.js'; sc.onload = ok; sc.onerror = fail; document.head.appendChild(sc); });
          }
          await savePlant(normalizePlant(window.buildExamplePlant(isAf() ? 'af' : 'en')));
          refreshAll();
          showToast(tr('Here is an example plant. Tap it to see the full record.'));
        } catch (_) { showToast(tr('The example could not be loaded.')); }
      }
      if (e.target.closest('#removeExample')) {
        await removeSamplePlants();
        showToast(tr('Example removed.'));
      }
    });
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver((entries) => {
        entries.forEach((en) => document.body.classList.toggle('welcome-in-view', en.isIntersecting && !$('welcomeCard').classList.contains('hidden')));
      }, { threshold: 0.05 });
      io.observe($('welcomeCard'));
    }
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredInstall = e;
      renderInstallScreen();
      renderWelcome();
    });
    $('installNowBar').addEventListener('click', () => $('installBtn').click());
    $('installDismiss').addEventListener('click', () => {
      try { localStorage.setItem('stapeliad-install-dismissed', '1'); } catch (_) { /* ignore */ }
      renderInstallBar();
    });
    $('installChip').addEventListener('click', () => {
      try { localStorage.removeItem('stapeliad-install-dismissed'); } catch (_) { /* ignore */ }
      renderInstallBar();
      $('installBar').scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
    window.addEventListener('appinstalled', () => { deferredInstall = null; renderWelcome(); });
    $('installBtn').addEventListener('click', async () => {
      if (!deferredInstall) return;
      deferredInstall.prompt();
      try { await deferredInstall.userChoice; } catch (_) { /* ignore */ }
      deferredInstall = null;
      renderWelcome();
    });
    $('restoreFile').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try { await restoreFromFile(file); } finally { e.target.value = ''; }
    });

    $('ownerShow').addEventListener('click', openOwnerEditor);
    $('ownerCancel').addEventListener('click', closeOwnerEditor);
    $('ownerInput').addEventListener('keydown', (e) => { if (e.key === 'Escape') closeOwnerEditor(); });
    $('ownerForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      await saveOwner($('ownerInput').value);
      closeOwnerEditor();
    });

    $('addRecord').addEventListener('click', () => openPlantDialog(null));
    $('closeDialog').addEventListener('click', () => $('recordDialog').close());
    $('cancelDialog').addEventListener('click', () => $('recordDialog').close());

    document.querySelectorAll('#recordDialog .tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.tab === 'treatments') renderDialogTreatments();
        switchDialogTab(btn.dataset.tab);
      });
    });

    $('genusPick').addEventListener('change', () => {
      const g = $('genusPick').value;
      if (g === NEWNAME) { openNewName('genus'); return; }
      if (g === OTHER) {
        $('genus').classList.remove('hidden');
        $('genus').value = '';
        $('scientificName').value = '';
        populateSpeciesPick(OTHER, OTHER);
        $('genus').focus();
      } else {
        $('genus').classList.add('hidden');
        $('genus').value = g;
        if (!$('scientificName').value.trim().startsWith(g + ' ')) $('scientificName').value = '';
        populateSpeciesPick(g, speciesFor(g).includes($('scientificName').value.trim()) ? $('scientificName').value.trim() : '');
      }
      afterNameChange();
    });
    $('speciesPick').addEventListener('change', () => {
      const v = $('speciesPick').value;
      if (v === NEWNAME) { openNewName('species'); return; }
      if (v === OTHER) {
        const g = $('genus').value.trim();
        if (!$('scientificName').value.trim() && g) $('scientificName').value = g + ' ';
        $('scientificName').focus();
      } else if (v) {
        $('scientificName').value = v;
      }
      afterNameChange();
    });
    $('scientificName').addEventListener('input', () => {
      const name = $('scientificName').value.trim();
      const g = $('genus').value.trim();
      if (g && $('genusPick').value !== OTHER && $('speciesPick').options.length) {
        $('speciesPick').value = speciesFor(g).includes(name) ? name : (name ? OTHER : '');
      }
      updateNameCheck();
      updateCodeBox();
    });
    $('scientificName').addEventListener('blur', () => {
      const name = $('scientificName').value.trim();
      if (name && (!$('genus').value.trim() || !name.startsWith($('genus').value.trim() + ' '))) {
        $('genus').value = deriveGenus(name);
        syncPickersFromFields();
      }
      afterNameChange();
    });
    $('nameCheck').addEventListener('click', (e) => {
      const b = e.target.closest('[data-suggest]');
      if (!b) return;
      $('scientificName').value = b.dataset.suggest;
      $('genus').value = deriveGenus(b.dataset.suggest);
      syncPickersFromFields();
      afterNameChange();
    });
    $('genus').addEventListener('input', updateCitesHint);
    $('acceptedName').addEventListener('input', updateCitesHint);
    $('status').addEventListener('change', () => { updateLossBox(); updateCodeBox(); });

    $('photo').addEventListener('change', async (e) => {
      const files = [...(e.target.files || [])];
      if (!files.length) return;
      const added = await filesToPhotos(files, $('photoLabel').value || 'General');
      workingPhotos.push(...added);
      e.target.value = '';
      renderPhotoGallery();
      if (added.length) askFlowering(added);
    });

    const galleryClick = (e) => {
      const rem = e.target.closest('[data-remove-photo]');
      if (rem) {
        if (!window.confirm(L('Delete this photo?', 'Skrap hierdie foto?'))) return;
        workingPhotos.splice(Number(rem.dataset.removePhoto), 1);
        renderPhotoGallery();
        renderFlowerLog();
        return;
      }
      const zoom = e.target.closest('[data-zoom-working]');
      if (zoom) {
        const ph = workingPhotos[Number(zoom.dataset.zoomWorking)];
        if (ph) openGallery(workingPhotos, Number(zoom.dataset.zoomWorking), $('scientificName').value || L('Specimen', 'Plant'), { kind: 'working' });
      }
    };
    $('photoGallery').addEventListener('click', galleryClick);
    $('flowerLogList').addEventListener('click', (e) => {
      const add = e.target.closest('[data-event-photo]');
      if (add) {
        state.eventPhotoTarget = add.dataset.eventPhoto;
        $('eventPhotoInput').value = '';
        $('eventPhotoInput').click();
        return;
      }
      const del = e.target.closest('[data-del-event]');
      if (del) {
        const id = del.dataset.delEvent;
        workingFlowerLog = workingFlowerLog.filter((ev) => ev.id !== id);
        workingPhotos.forEach((ph) => { if (ph.eventId === id) ph.eventId = ''; });
        renderFlowerLog();
        renderPhotoGallery();
        return;
      }
      galleryClick(e);
    });
    $('eventPhotoInput').addEventListener('change', async (e) => {
      const files = [...(e.target.files || [])];
      if (!files.length || !state.eventPhotoTarget) return;
      const label = $('photoLabel').value || 'Flower face';
      const added = await filesToPhotos(files, label, state.eventPhotoTarget);
      workingPhotos.push(...added);
      renderPhotoGallery();
      renderFlowerLog();
    });
    $('addFlowerEvent').addEventListener('click', () => {
      const date = $('fDate').value || todayISO();
      workingFlowerLog.push({ id: uuid(), date, note: $('fNote').value.trim() });
      $('fNote').value = '';
      renderFlowerLog();
    });

    // Flowering today dialog
    document.querySelectorAll('[data-shot]').forEach((b) => b.addEventListener('click', () => {
      const p = state.plants.find((x) => x.id === state.flowerTargetId);
      openCamera({ label: b.dataset.shot, title: `Flowering: ${p ? p.scientificName : ''}`, onPhotos: addFlowerShots });
    }));
    $('captureInput').addEventListener('change', async (e) => {
      const files = [...(e.target.files || [])];
      if (!files.length) return;
      showToast(enh.on ? '✨ Adding and enhancing your photo…' : 'Adding your photo…');
      const shots = await filesToPhotos(files, state.captureLabel);
      if (typeof state.nativeOnPhotos === 'function') state.nativeOnPhotos(shots);
      if (shots.length) showToast(shots.length === 1 ? '✓ Photo added from the phone camera.' : `✓ ${shots.length} photos added from the phone camera.`);
    });

    // In-app camera
    const addWorkingPhotos = (photos) => { workingPhotos.push(...photos); renderPhotoGallery(); };
    const camTitle = () => `Photos: ${$('scientificName').value.trim() || 'new plant'}`;
    $('takePhotoBtn').addEventListener('click', () => {
      const label = $('photoLabel').value || 'Flower face';
      openCamera({ label: ['Flower face', MACRO_LABEL, 'Side / tube', 'Stem / habit'].includes(label) ? label : 'Flower face', title: camTitle(), onPhotos: addWorkingPhotos });
    });
    $('takeMacroBtn').addEventListener('click', () => openCamera({ label: MACRO_LABEL, title: camTitle(), onPhotos: addWorkingPhotos }));
    document.querySelectorAll('[data-cam-label]').forEach((b) => b.addEventListener('click', () => setCamLabel(b.dataset.camLabel)));
    $('camShutter').addEventListener('click', onShutter);
    $('camThumbs').addEventListener('click', (e) => { const b = e.target.closest('[data-cam-ph]'); if (b) openReview(b.dataset.camPh); });
    $('rvClose').addEventListener('click', closeReview);
    $('cameraDialog').addEventListener('cancel', (e) => {
      if (!$('camReview').classList.contains('hidden')) { e.preventDefault(); closeReview(); }
    });
    $('rvKeep').addEventListener('click', closeReview);
    $('rvIn').addEventListener('click', () => rvZoom(rv.s * 1.6));
    $('rvOut').addEventListener('click', () => rvZoom(rv.s / 1.6));
    $('rvPrev').addEventListener('click', () => { if (rv.i > 0) { rv.i--; rvShow(); } });
    $('rvNext').addEventListener('click', () => { if (rv.i < (cam.photos || []).length - 1) { rv.i++; rvShow(); } });
    $('rvEnh').addEventListener('click', () => { const ph = rvPhoto(); if (ph) { setCamVersion(ph, false); rvShow(); } });
    $('rvOrig').addEventListener('click', () => { const ph = rvPhoto(); if (ph) { setCamVersion(ph, true); rvShow(); } });
    $('rvDelete').addEventListener('click', () => {
      const ph = rvPhoto(); if (!ph) return;
      deleteCamPhoto(ph);
      $('camHint').classList.remove('warn');
      $('camHint').textContent = 'Photo deleted.';
      if (!(cam.photos || []).length) { closeReview(); return; }
      rv.i = Math.min(rv.i, cam.photos.length - 1); rvShow();
    });
    $('camReview').addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeReview(); }
      else if (e.key === 'ArrowLeft') $('rvPrev').click();
      else if (e.key === 'ArrowRight') $('rvNext').click();
      else if (e.key === '+' || e.key === '=') rvZoom(rv.s * 1.6);
      else if (e.key === '-') rvZoom(rv.s / 1.6);
    });
    const stg = $('rvStage');
    stg.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.rv-nav')) return;
      try { stg.setPointerCapture(e.pointerId); } catch (_) { /* not a real pointer */ }
      rv.pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); rv.moved = false;
      if (rv.pts.size === 2) {
        const [a, b] = [...rv.pts.values()], r = stg.getBoundingClientRect();
        rv.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, s: rv.s, cx: (a.x + b.x) / 2 - r.left, cy: (a.y + b.y) / 2 - r.top };
      }
    });
    stg.addEventListener('pointermove', (e) => {
      const prev = rv.pts.get(e.pointerId); if (!prev) return;
      const cur = { x: e.clientX, y: e.clientY }; rv.pts.set(e.pointerId, cur);
      if (Math.hypot(cur.x - prev.x, cur.y - prev.y) > 2) rv.moved = true;
      if (rv.pts.size === 2 && rv.pinch) {
        const [a, b] = [...rv.pts.values()];
        rvZoom(rv.pinch.s * (Math.hypot(a.x - b.x, a.y - b.y) / rv.pinch.d), rv.pinch.cx, rv.pinch.cy);
      } else if (rv.pts.size === 1 && rv.s > 1) {
        rv.x += cur.x - prev.x; rv.y += cur.y - prev.y; rvApply();
      }
    });
    const endPtr = (e) => {
      if (!rv.pts.has(e.pointerId)) return;
      rv.pts.delete(e.pointerId);
      if (rv.pts.size < 2) rv.pinch = null;
      if (e.type === 'pointerup' && !rv.moved && rv.pts.size === 0) {
        const now = Date.now();
        if (now - rv.lastTap < 320) {
          const r = stg.getBoundingClientRect();
          rvZoom(rv.s > 1 ? 1 : 2.5, e.clientX - r.left, e.clientY - r.top); rv.lastTap = 0;
        } else rv.lastTap = now;
      }
    };
    stg.addEventListener('pointerup', endPtr); stg.addEventListener('pointercancel', endPtr);
    stg.addEventListener('wheel', (e) => { e.preventDefault(); const r = stg.getBoundingClientRect(); rvZoom(rv.s * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
    $('camEnhance').addEventListener('click', () => { enh.on = !enh.on; saveEnh(); syncCamOpts(); });
    $('camSteady').addEventListener('click', () => { camOpts.steady = !camOpts.steady; saveCamOpts(); syncCamOpts(); });
    $('camTimer').addEventListener('click', () => { camOpts.timer = !camOpts.timer; saveCamOpts(); syncCamOpts(); });
    $('camStyle').addEventListener('change', () => { enh.style = $('camStyle').value; saveEnh(); });
    $('camAmount').addEventListener('change', () => { enh.amount = Number($('camAmount').value); saveEnh(); });
    $('camDone').addEventListener('click', () => $('cameraDialog').close());
    $('closeCamera').addEventListener('click', () => $('cameraDialog').close());
    $('cameraDialog').addEventListener('close', stopCamera);
    document.querySelectorAll('.native-pref-box').forEach((b) => { b.checked = prefersNativeCamera(); b.addEventListener('change', () => setNativePref(b.checked)); });
    $('camNative').addEventListener('click', () => {
      const { label, onPhotos } = { label: cam.label, onPhotos: cam.onPhotos };
      $('cameraDialog').close();
      nativeCameraWithTip(label, onPhotos);
    });
    $('nativeCamGo').addEventListener('click', () => {
      if ($('nativeCamNoShow').checked) { try { localStorage.setItem(NATIVE_TIP_KEY, 'hide'); } catch (_) { /* ignore */ } }
      $('nativeCamDialog').close();
      const p = nativePending; nativePending = null;
      if (p) openNativeCamera(p.label, p.onPhotos);          // still inside the tap, so the phone allows it
    });
    const nativeCancel = () => { nativePending = null; $('nativeCamDialog').close(); };
    $('nativeCamCancel').addEventListener('click', nativeCancel);
    $('closeNativeCam').addEventListener('click', nativeCancel);
    $('captureInput').addEventListener('cancel', () => {
      showNotice('No photo came back from the phone camera. Next time, tap ✓ or OK after taking the photo.');
    });
    $('camZoom').addEventListener('input', () => applyCamConstraint({ zoom: Number($('camZoom').value) }));
    $('camFocus').addEventListener('input', () => applyCamConstraint({ focusMode: 'manual', focusDistance: Number($('camFocus').value) }));
    $('camTorch').addEventListener('click', async () => {
      if (await applyCamConstraint({ torch: !cam.torch })) {
        cam.torch = !cam.torch;
        $('camTorch').classList.toggle('active', cam.torch);
      }
    });
    $('flowerShots').addEventListener('click', (e) => {
      const rem = e.target.closest('[data-remove-shot]');
      if (rem) { state.flowerShots.splice(Number(rem.dataset.removeShot), 1); renderFlowerShots(); return; }
      const z = e.target.closest('[data-zoom-shot]');
      if (z) {
        const ph = state.flowerShots[Number(z.dataset.zoomShot)];
        if (ph) openGallery(state.flowerShots, Number(z.dataset.zoomShot), '');
      }
    });
    $('saveFlower').addEventListener('click', saveFlowering);
    $('cancelFlower').addEventListener('click', () => $('flowerDialog').close());
    $('closeFlower').addEventListener('click', () => $('flowerDialog').close());

    // Lightbox
    $('closeLightbox').addEventListener('click', () => $('photoLightbox').close());
    $('lbPrev').addEventListener('click', () => lbStep(-1));
    $('lbDelete').addEventListener('click', () => lbDeleteCurrent());
    $('lbNext').addEventListener('click', () => lbStep(1));
    $('lbStrip').addEventListener('click', (e) => { const b = e.target.closest('[data-lb]'); if (b) { lb.i = Number(b.dataset.lb); lbShow(); } });
    $('photoLightbox').addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') { e.preventDefault(); lbStep(1); } else if (e.key === 'ArrowLeft') { e.preventDefault(); lbStep(-1); }
    });
    {
      let sx = null, sy = 0, multi = false;
      const body = $('lightboxBody');
      body.addEventListener('touchstart', (e) => { multi = e.touches.length > 1; if (!multi) { sx = e.touches[0].clientX; sy = e.touches[0].clientY; } }, { passive: true });
      body.addEventListener('touchmove', (e) => { if (e.touches.length > 1) multi = true; }, { passive: true });
      body.addEventListener('touchend', (e) => {
        if (sx === null || multi || body.classList.contains('zoomed')) { sx = null; return; }
        const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
        sx = null;
        if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.3) { lbStep(dx < 0 ? 1 : -1); lbSwiped = Date.now(); }
      });
    }
    $('zoomToggle').addEventListener('click', () => $('lightboxBody').classList.toggle('zoomed'));
    $('lightboxImg').addEventListener('click', () => { if (Date.now() - lbSwiped > 400) $('lightboxBody').classList.toggle('zoomed'); });
    $('photoLightbox').addEventListener('click', (e) => {
      if (e.target === $('photoLightbox')) $('photoLightbox').close();
    });

    $('quickThumbs').addEventListener('click', (e) => {
      const b = e.target.closest('[data-zoom-working]');
      if (b) openGallery(workingPhotos, Number(b.dataset.zoomWorking), $('scientificName').value || L('Specimen', 'Plant'), { kind: 'working' });
    });
    // v1.7.5 quick photo buttons for a plant without a name
    $('unnamedCam').addEventListener('click', () => { switchDialogTab('photos'); $('photoLabel').value = 'General'; $('takePhotoBtn').click(); });
    $('unnamedGallery').addEventListener('click', () => { switchDialogTab('photos'); $('photoLabel').value = 'General'; $('photo').click(); });

    // a "choose a name" warning must never block a later save
    $('saveRecordBtn').addEventListener('click', () => $('scientificName').setCustomValidity(''), true);

    // Save record
    $('recordForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const id = $('recordId').value;
      const existing = id ? state.plants.find((p) => p.id === id) : null;
      let sci = $('scientificName').value.trim();
      let unnamed = false;
      if (!sci) {
        if (dialogUnnamed) { sci = dialogUnnamed; unnamed = true; }
        else if (workingPhotos.length) { sci = nextUnnamedName(); unnamed = true; }
        else {
          switchDialogTab('details');
          const f = $('scientificName');
          f.setCustomValidity(L('Choose the plant’s name, or add a photo and save. You can add the name later.', 'Kies die plant se naam, of voeg ’n foto by en stoor. Jy kan die naam later byvoeg.'));
          f.reportValidity();
          f.addEventListener('input', () => f.setCustomValidity(''), { once: true });
          return;
        }
      }
      const status = $('status').value;

      const updated = normalizePlant({
        ...(existing || {}),
        id: id || uuid(),
        status,
        scientificName: sci,
        unnamed,
        genus: unnamed ? UNNAMED_GENUS : ($('genus').value.trim() || deriveGenus(sci)),
        family: $('family').value.trim() || 'Apocynaceae',
        acceptedName: $('acceptedName').value,
        propagationType: $('propagationType').value,
        dormancy: $('dormancy').value,
        floweringSeason: $('floweringSeason').value,
        acquiredDate: $('acquiredDate').value,
        acquiredFrom: $('acquiredFrom').value,
        locality: $('locality').value,
        gps: $('gps').value,
        quantity: $('quantity').value,
        colourForm: $('colourForm').value,
        ...(unnamed ? { hybrid: false, taxonType: '', parentage: '' } : hybridInfoFor(sci, existing)),
        forSale: $('forSale').checked,
        forSaleQty: $('forSaleQty').value,
        notes: $('notes').value,
        lossDate: status === 'deceased' ? $('lossDate').value : '',
        lossCause: status === 'deceased' ? $('lossCause').value : '',
        lossNotes: status === 'deceased' ? $('lossNotes').value : '',
        sourceLegality: $('sourceLegality').value,
        permitNumber: $('permitNumber').value,
        citesAppendix: $('citesAppendix').value,
        sensitiveLocality: $('sensitiveLocality').checked,
        photos: workingPhotos,
        floweringLog: workingFlowerLog,
        lastFlowered: ''
      });

      let corrected = null;
      if (existing && !existing.unnamed && !updated.unnamed && existing.scientificName !== updated.scientificName) {
        corrected = { oldName: existing.scientificName, oldCode: existing.plantCode || '' };
        if (updated.plantCode && !updated.plantCode.startsWith(codePrefix(updated.scientificName) + '-')) {
          retireCode(updated);
          updated.plantCode = '';
        }
      }
      if (isPot(updated) && !updated.plantCode && !updated.unnamed) await issueCode(updated);
      if (corrected) corrected.newCode = updated.plantCode !== corrected.oldCode ? updated.plantCode : '';

      await savePlant(updated);
      if ($('statusFilter').value !== 'all' && $('statusFilter').value !== updated.status) {
        $('statusFilter').value = updated.status;
      }
      state.expandedGenera.add(updated.genus);
      $('recordDialog').close();
      refreshAll();
      if (updated.unnamed && !(existing && existing.unnamed)) showToast(L('Saved. Find it under “Not yet named” and tap ✏️ Add the name when you know it.', 'Gestoor. Kry dit onder “Nog nie benoem nie” en tik ✏️ Voeg die naam by wanneer jy dit weet.'));
      else if (existing && existing.unnamed && !updated.unnamed) showToast(L(`Named: ${updated.scientificName}. It has moved to ${updated.genus}.`, `Benoem: ${updated.scientificName}. Dit is nou onder ${updated.genus}.`));
      else if (corrected) showCorrected(updated, corrected);
      else if (!existing) {
        const np = updated.photos.length;
        const ph = np ? L(` with ${np} photo${np === 1 ? '' : 's'}`, ` met ${np} foto${np === 1 ? '' : '’s'}`) : '';
        showToast(state.advanced && updated.plantCode ? L(`✅ Saved ${updated.scientificName}${ph}. Plant code ${updated.plantCode}.`, `✅ ${updated.scientificName}${ph} gestoor. Plantkode ${updated.plantCode}.`) : L(`✅ Saved ${updated.scientificName}${ph}.`, `✅ ${updated.scientificName}${ph} gestoor.`));
      }
    });

    $('deleteRecord').addEventListener('click', async () => {
      const id = $('recordId').value;
      const target = state.plants.find((p) => p.id === id);
      if (!target) return;
      const ownTreatments = state.treatments.filter((t) => t.scope === 'specimen' && t.plantId === id);
      await dbDelete('plants', id);
      for (const t of ownTreatments) await dbDelete('treatments', t.id);
      state.plants = state.plants.filter((p) => p.id !== id);
      state.treatments = state.treatments.filter((t) => !ownTreatments.includes(t));
      $('recordDialog').close();
      refreshAll();
      showToast(`Deleted ${target.scientificName}${ownTreatments.length ? ` and ${ownTreatments.length} pot treatment${ownTreatments.length > 1 ? 's' : ''}` : ''}.`, async () => {
        await dbPut('plants', target);
        if (ownTreatments.length) await dbPutMany('treatments', ownTreatments);
        state.plants.push(target);
        state.treatments.push(...ownTreatments);
        refreshAll();
      });
    });

    $('cloneRecord').addEventListener('click', () => {
      const id = $('recordId').value;
      const target = state.plants.find((p) => p.id === id);
      if (!target) return;
      $('recordDialog').close();
      openPlantDialog(null, target);
    });

    $('printOneLabel').addEventListener('click', () => {
      const id = $('recordId').value;
      if (id) openLabelDialog(id);
    });
    // v1.7.9 guided safe copy / get back
    document.querySelectorAll('[data-close-guide]').forEach((b) => b.addEventListener('click', () => b.closest('dialog').close()));
    $('openSafe').addEventListener('click', () => {
      const own = state.plants.filter((p) => !String(p.id).startsWith('demo-'));
      const s = backupSummary({ plants: own });
      $('safeLead').textContent = L(`Your copy will hold ${s.text}. Keep it outside the app, so your plants are safe if the phone is cleaned or the app is removed.`, `Jou kopie sal ${s.text} hou. Hou dit buite die app, sodat jou plante veilig is as die foon skoongemaak of die app verwyder word.`);
      const sup = folderSupported();
      $('safeFolder').classList.toggle('hidden', !sup);
      if (state.backupDir) {
        $('safeFolderTitle').textContent = L('In my backup folder (already on)', 'In my rugsteunvouer (reeds aan)');
        $('safeFolderText').textContent = L(`Saves a copy now in “${state.backupDir.name}”. The app also does this by itself every day.`, `Stoor nou ’n kopie in “${state.backupDir.name}”. Die app doen dit ook self elke dag.`);
      }
      if (!window.matchMedia?.('(pointer: coarse)').matches) $('safeWaText').innerHTML = L('The app saves the copy in <b>Downloads</b>, then you choose <b>WhatsApp</b>, <b>WhatsApp Business</b> or <b>WhatsApp Web</b> and it shows you the steps.', 'Die app stoor die kopie in <b>Downloads</b>, dan kies jy <b>WhatsApp</b>, <b>WhatsApp Business</b> of <b>WhatsApp Web</b> en dit wys jou die stappe.');
      else $('safeWaText').innerHTML = L('1. Tap here. 2. Choose <b>WhatsApp</b> (or <b>WhatsApp Business</b>). 3. Choose the chat with your own name (<b>You</b> / <b>Message yourself</b>). 4. Tap send ➤.', '1. Tik hier. 2. Kies <b>WhatsApp</b> (of <b>WhatsApp Business</b>). 3. Kies die klets met jou eie naam (<b>You</b> / <b>Message yourself</b>). 4. Tik stuur ➤.');
      $('safeDialog').showModal();
    });
    $('safeFolder').addEventListener('click', async () => {
      $('safeDialog').close();
      if (state.backupDir) { if (await abWrite(state.backupDir, true)) showNotice(L('✅ Safe copy saved in your backup folder.', '✅ Veilige kopie in jou rugsteunvouer gestoor.')); }
      else await abSetup();
    });
    $('safeWa').addEventListener('click', () => { $('safeDialog').close(); sendBackupWhatsApp(); });
    $('safeFile').addEventListener('click', () => { $('safeDialog').close(); exportJSON(); });
    const openGetBack = () => {
      $('getFolder').classList.toggle('hidden', !folderSupported());
      $('getBackDialog').showModal();
    };
    $('openGetBack').addEventListener('click', openGetBack);
    $('getFolder').addEventListener('click', () => { $('getBackDialog').close(); restoreFromFolder(); });
    $('getFile').addEventListener('click', async () => {
      $('getBackDialog').close();
      const f = await pickBackupFile();
      if (f) { const r = await restoreFromFile(f); if (r) openMove('done', r); }
    });
    $('camHelpOk').addEventListener('click', () => { $('camHelpDialog').close(); const go = camHelpThen; camHelpThen = null; if (go) go(); });
    $('bigText').addEventListener('click', () => {
      const on = !document.documentElement.classList.contains('big-text');
      document.documentElement.classList.toggle('big-text', on);
      $('bigText').setAttribute('aria-pressed', String(on));
      try { localStorage.setItem('stapeliad-big-text', on ? '1' : ''); } catch (_) { /* ignore */ }
    });
    {
      const mt = $('moreTools');
      try { if (localStorage.getItem('stapeliad-more-tools') === '1') mt.open = true; } catch (_) { /* ignore */ }
      mt.addEventListener('toggle', () => { try { localStorage.setItem('stapeliad-more-tools', mt.open ? '1' : ''); } catch (_) { /* ignore */ } });
    }

    $('whatsNewOk').addEventListener('click', () => $('whatsNewDialog').close());
    try { $('saleWithPhotos').checked = localStorage.getItem('stapeliad-sale-photos') === '1'; } catch (_) { /* ignore */ }
    $('saleWithPhotos').addEventListener('change', () => { try { localStorage.setItem('stapeliad-sale-photos', $('saleWithPhotos').checked ? '1' : ''); } catch (_) { /* ignore */ } });
    $('wpList').addEventListener('click', (e) => {
      const b = e.target.closest('[data-wp-photo]');
      if (!b) return;
      wpPick.set(b.dataset.wpPlant, b.dataset.wpPhoto);
      b.closest('.wp-strip').querySelectorAll('[data-wp-photo]').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); });
    });
    $('wpFlowerAll').addEventListener('click', () => {
      document.querySelectorAll('#wpList .wp-strip').forEach((strip) => {
        const first = strip.querySelector('[data-wp-photo]');
        const p = first && state.plants.find((x) => x.id === first.dataset.wpPlant);
        if (!p) return;
        const ph = p.photos.find((x) => x.label === 'Flower face') || p.photos[0];
        wpPick.set(p.id, ph.id);
        strip.querySelectorAll('[data-wp-photo]').forEach((x) => { const on = x.dataset.wpPhoto === ph.id; x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on)); });
      });
    });
    $('wpMake').addEventListener('click', async () => {
      const changed = [];
      wpPick.forEach((photoId, plantId) => {
        const p = state.plants.find((x) => x.id === plantId);
        if (p && (p.listPhotoId || '') !== photoId) { p.listPhotoId = photoId; changed.push(p); }
      });
      if (changed.length) await dbPutMany('plants', changed);
      $('wordPhotoDialog').close();
      (wpDone || exportPhotoList)(wpList);
    });
    document.querySelectorAll('[data-wapc]').forEach((b) => b.addEventListener('click', () => {
      const kind = b.dataset.wapc;
      try { localStorage.setItem(WA_PC_KEY, kind); } catch (_) { /* ignore */ }
      document.querySelectorAll('[data-wapc]').forEach((x) => x.classList.toggle('gd-last', x === b));
      if (kind === 'web') window.open('https://web.whatsapp.com/', '_blank', 'noopener');
      $('waPcSteps').innerHTML = waPcSteps(kind, waPcFile);
      $('waPcSteps').classList.remove('hidden');
      $('waPcSteps').scrollIntoView({ block: 'nearest' });
    }));
    $('openWaImport').addEventListener('click', () => {
      const ua = navigator.userAgent || '';
      const android = /Android/i.test(ua), ios = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
      $('waImpShare').classList.toggle('hidden', !android);
      $('waImpPhone').classList.toggle('hidden', !android && !ios ? true : ios);
      $('waImpIos').classList.toggle('hidden', !ios);
      $('waImpPc').classList.toggle('hidden', android || ios);
      const sm = (id, en, af) => { const el = $(id).querySelector('small'); if (el) el.innerHTML = L(en, af); };
      sm('waImpShare', '1. In WhatsApp, <b>press and hold</b> the file. 2. Tap <b>Share</b> (↗). 3. Choose <b>Stapeliad Collector</b>. The app opens and shows the plants.', '1. Druk en <b>hou</b> die lêer in WhatsApp. 2. Tik <b>Deel</b> (↗). 3. Kies <b>Stapeliad Collector</b>. Die app maak oop en wys die plante.');
      sm('waImpPhone', '1. In WhatsApp (or WhatsApp Business), <b>press and hold</b> the file until icons appear at the top (↪ and ⋮). 2. Tap <b>⋮ › Share</b> and choose <b>Stapeliad Collector</b>. Not in the list? 3. Come back here and tap <b>Choose the file</b>. Look under <b>Recent</b>, or open <b>☰ › Internal storage › Android › media › com.whatsapp</b> (WhatsApp Business: <b>com.whatsapp.w4b</b>) <b>› Media › WhatsApp Documents</b> and tap the newest <b>stapeliad-collector-backup</b> file.', '1. Druk en <b>hou</b> die lêer in WhatsApp (of WhatsApp Business) totdat ikone bo verskyn (↪ en ⋮). 2. Tik <b>⋮ › Deel</b> en kies <b>Stapeliad Collector</b>. Nie in die lys nie? 3. Kom terug hierheen en tik <b>Kies die lêer</b>. Kyk onder <b>Onlangs/Recent</b>, of maak <b>☰ › Internal storage › Android › media › com.whatsapp</b> (WhatsApp Business: <b>com.whatsapp.w4b</b>) <b>› Media › WhatsApp Documents</b> oop en tik die nuutste <b>stapeliad-collector-backup</b>-lêer.');
      sm('waImpIos', '1. In WhatsApp, tap the file, then <b>Share › Save to Files</b>. 2. Come back here, tap <b>Choose the file</b> and open <b>Files</b>.', '1. Tik die lêer in WhatsApp, dan <b>Deel › Save to Files</b>. 2. Kom terug hierheen, tik <b>Kies die lêer</b> en maak <b>Files</b> oop.');
      sm('waImpPc', '1. Click the file in WhatsApp so it saves to <b>Downloads</b>. 2. Click <b>Choose the file</b> below and pick it from Downloads.', '1. Klik die lêer in WhatsApp sodat dit in <b>Downloads</b> gestoor word. 2. Klik <b>Kies die lêer</b> hieronder en kies dit uit Downloads.');
      $('waImportDialog').showModal();
    });
    $('waImpChoose').addEventListener('click', () => { $('waImportDialog').close(); $('listFile').click(); });
    $('copyMyCode').addEventListener('click', async () => {
      const c = state.license && state.license.code;
      if (!c) return;
      try { await navigator.clipboard.writeText(c); showToast(L('Code copied.', 'Kode gekopieer.')); }
      catch (_) { const r = document.createRange(); r.selectNodeContents($('myCode')); const s = window.getSelection(); s.removeAllRanges(); s.addRange(r); showToast(L('Press and hold, then Copy.', 'Druk en hou, dan Kopieer.')); }
    });
    $('lostGetBack').addEventListener('click', () => { $('unlockDialog').close(); $('getFolder').classList.toggle('hidden', !folderSupported()); $('getBackDialog').showModal(); });

    $('ncWritten').addEventListener('click', async () => {
      const p = state.plants.find((x) => x.id === $('ncPlantId').value);
      $('nameCorrectedDialog').close();
      if (p) { await markWritten(p); showToast(L(`Noted: ${p.plantCode} is on the pot.`, `Aangeteken: ${p.plantCode} is op die pot.`)); }
    });
    $('ncPrint').addEventListener('click', () => { const id = $('ncPlantId').value; $('nameCorrectedDialog').close(); if (id) openLabelDialog(id); });
    $('ncLater').addEventListener('click', () => $('nameCorrectedDialog').close());
    $('codeWritten').addEventListener('click', async () => {
      const p = state.plants.find((x) => x.id === $('recordId').value);
      if (!p || !p.plantCode) return;
      await markWritten(p);
      updateCodeBox();
      showToast(L(`Noted: ${p.plantCode} is on the pot.`, `Aangeteken: ${p.plantCode} is op die pot.`));
    });
    $('correctNameBtn').addEventListener('click', () => {
      const pick = $('genusPick');
      pick.scrollIntoView({ block: 'center', behavior: 'smooth' });
      pick.closest('.picker')?.classList.add('flash-pick');
      setTimeout(() => pick.closest('.picker')?.classList.remove('flash-pick'), 2200);
      setTimeout(() => pick.focus(), 400);
    });

    $('newCode').addEventListener('click', async () => {
      const p = state.plants.find((x) => x.id === $('recordId').value);
      if (!p) return;
      const before = { plantCode: p.plantCode, codeName: p.codeName, oldCodes: [...(p.oldCodes || [])] };
      retireCode(p);
      await issueCode(p, $('scientificName').value.trim() || p.scientificName);
      hayCache.delete(p);
      await dbPut('plants', p);
      updateCodeBox();
      refreshAll();
      showToast(L(`New code ${p.plantCode}. Write it on the pot or print a label. The old code ${before.plantCode} still finds this plant.`, `Nuwe kode ${p.plantCode}. Skryf dit op die pot of druk ’n etiket. Die ou kode ${before.plantCode} kry steeds hierdie plant.`), async () => {
        Object.assign(p, before);
        hayCache.delete(p);
        await dbPut('plants', p);
        updateCodeBox();
        refreshAll();
      });
    });

    // Treatments
    $('tProduct').addEventListener('input', updateRotationHint);
    $('tProduct').addEventListener('change', () => {
      const prod = state.products.find((p) => normText(p.name) === normText($('tProduct').value));
      if (prod && prod.type) $('tType').value = prod.type;
      updateRotationHint();
    });
    ['tType', 'tScope'].forEach((id) => $(id).addEventListener('change', updateRotationHint));
    $('tInterval').addEventListener('change', autoNextDue);
    $('tDate').addEventListener('change', autoNextDue);

    $('saveTreat').addEventListener('click', async () => {
      const editId = $('tEditId').value;
      const scope = $('tScope').value;
      const plantId = $('recordId').value;
      const genus = $('genus').value.trim() || deriveGenus($('scientificName').value);
      const issue = $('tIssue').value.trim();
      const product = $('tProduct').value.trim();
      if (!issue && !product) {
        showNotice('Enter at least a pest/issue or treatment product.');
        return;
      }
      const item = normalizeTreatment({
        id: editId || uuid(),
        scope,
        plantId: scope === 'specimen' ? plantId : '',
        genus: scope === 'genus' ? genus : '',
        type: $('tType').value,
        issue,
        product,
        intervalDays: $('tInterval').value,
        dateTreated: $('tDate').value || todayISO(),
        nextDue: $('tNext').value,
        notes: $('tNotes').value,
        done: false
      });

      await dbPut('treatments', item);
      if (editId) {
        state.treatments = state.treatments.map((t) => (t.id === editId ? item : t));
      } else {
        state.treatments.push(item);
      }
      if (product && !state.products.some((p) => normText(p.name) === normText(product))) {
        state.products.push(normalizeProduct({ name: product, type: item.type }));
        await saveProducts();
        showToast(`Treatment saved. “${product}” was added to My products.`);
      }
      resetTreatmentForm();
      renderDialogTreatments();
      refreshAll();
    });

    $('cancelTreatEdit').addEventListener('click', () => { resetTreatmentForm(); updateRotationHint(); });

    $('treatmentList').addEventListener('click', async (e) => {
      const editBtn = e.target.closest('[data-edit-treat]');
      if (editBtn) {
        const t = state.treatments.find((x) => x.id === editBtn.dataset.editTreat);
        if (!t) return;
        $('tEditId').value = t.id;
        $('tScope').value = t.scope;
        $('tType').value = t.type;
        $('tIssue').value = t.issue;
        $('tProduct').value = t.product;
        $('tInterval').value = t.intervalDays ? String(t.intervalDays) : '';
        $('tDate').value = t.dateTreated;
        $('tNext').value = t.nextDue;
        $('tNotes').value = t.notes;
        $('saveTreat').textContent = 'Save treatment';
        $('cancelTreatEdit').classList.remove('hidden');
        updateRotationHint();
        return;
      }

      const delBtn = e.target.closest('[data-del-treat]');
      if (delBtn) {
        const id = delBtn.dataset.delTreat;
        const target = state.treatments.find((x) => x.id === id);
        if (!target) return;
        await dbDelete('treatments', id);
        state.treatments = state.treatments.filter((x) => x.id !== id);
        renderDialogTreatments();
        refreshAll();
        showToast('Treatment deleted.', async () => {
          await dbPut('treatments', target);
          state.treatments.push(target);
          renderDialogTreatments();
          refreshAll();
        });
      }
    });

    // Product library
    const openProducts = () => { resetProductForm(); renderProductList(); $('productDialog').showModal(); };
    $('openProducts').addEventListener('click', openProducts);
    $('manageProductsInline').addEventListener('click', openProducts);
    $('closeProducts').addEventListener('click', () => $('productDialog').close());
    $('cancelProductEdit').addEventListener('click', resetProductForm);
    $('saveProduct').addEventListener('click', async () => {
      const name = $('pName').value.trim();
      if (!name) { $('pName').focus(); return; }
      const dupe = state.products.find((p) => normText(p.name) === normText(name) && p.id !== $('pEditId').value);
      if (dupe) { showToast(`“${dupe.name}” is already in My products.`); return; }
      const item = normalizeProduct({
        id: $('pEditId').value || uuid(),
        name,
        type: $('pType').value,
        notes: $('pNotes').value
      });
      const idx = state.products.findIndex((p) => p.id === item.id);
      if (idx >= 0) state.products[idx] = item; else state.products.push(item);
      await saveProducts();
      resetProductForm();
      renderProductList();
    });
    $('productList').addEventListener('click', async (e) => {
      const ed = e.target.closest('[data-edit-product]');
      if (ed) {
        const p = state.products.find((x) => x.id === ed.dataset.editProduct);
        if (!p) return;
        $('pEditId').value = p.id;
        $('pName').value = p.name;
        $('pType').value = p.type;
        $('pNotes').value = p.notes;
        $('saveProduct').textContent = 'Save product';
        $('cancelProductEdit').classList.remove('hidden');
        return;
      }
      const del = e.target.closest('[data-del-product]');
      if (del) {
        const target = state.products.find((x) => x.id === del.dataset.delProduct);
        state.products = state.products.filter((x) => x.id !== del.dataset.delProduct);
        await saveProducts();
        renderProductList();
        if (target) {
          showToast(`Removed ${target.name} from the library.`, async () => {
            state.products.push(target);
            await saveProducts();
            renderProductList();
          });
        }
      }
    });

    // Labels
    $('assignCodes').addEventListener('click', async () => {
      const n = await assignMissingCodes(state.plants);
      refreshAll();
      showNotice(n ? `Assigned ${n} new plant code${n === 1 ? '' : 's'}.` : 'Every pot in your collection already has a code.');
    });
    $('openLabels').addEventListener('click', () => openLabelDialog(null));
    ['labelWhich', 'labelSize', 'labelQr'].forEach((id) => $(id).addEventListener('change', renderLabelPreview));
    $('printLabels').addEventListener('click', printLabels);
    $('cancelLabels').addEventListener('click', () => $('labelDialog').close());
    $('closeLabels').addEventListener('click', () => $('labelDialog').close());

    // Scanning
    $('scanLabelBtn').addEventListener('click', openScanDialog);
    $('closeScan').addEventListener('click', () => $('scanDialog').close());
    $('scanDialog').addEventListener('close', stopScan);
    $('scanGo').addEventListener('click', () => handleScannedCode($('scanManual').value));
    $('scanManual').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); handleScannedCode($('scanManual').value); }
    });

    // Import / export
    $('importFile').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        await importPayload(text, file.name);
      } catch (err) {
        showNotice(`Import failed: ${err.message}`);
      } finally {
        e.target.value = '';
      }
    });

    $('loadSampleBtn').addEventListener('click', async () => {
      try {
        const res = await fetch('sample-import.json');
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        await importPayload(await res.text(), 'sample-import.json');
      } catch (err) {
        showNotice(`Could not load sample-import.json: ${err.message}`);
      }
    });

    $('cleanupTaxonomy').addEventListener('click', runTaxonomyCleanup);
    $('exportData').addEventListener('click', exportJSON);
    $('sendWhatsApp').addEventListener('click', sendBackupWhatsApp);
    $('exportCsv').addEventListener('click', () => {
      downloadFile(`stapeliad-collector-plant-table-${todayISO()}.csv`, toCSV(state.plants.map((p) => (p.sensitiveLocality ? { ...p, gps: '' } : p)), FULL_CSV_COLS), 'text/csv;charset=utf-8');
      showNotice('Plant table saved for Excel. It has no photos — use Back up now for a full backup.');
    });
    $('exportShare').addEventListener('click', exportShareList);


    $('backupNow').addEventListener('click', () => $('openSafe').click());
    $('bsStay').addEventListener('click', () => { try { sessionStorage.setItem('stapeliad-stay-browser', '1'); } catch (_) { /* ignore */ } closeBrowserScreen(); });
    $('bsMove').addEventListener('click', () => {
      $('mcSaved').classList.add('hidden');
      $('mcStep2').classList.add('mc-off');
      $('mcOpen').href = browserIntent('com.android.chrome', false, true);
      $('moveChromeDialog').showModal();
    });
    $('mcSave').addEventListener('click', async () => {
      const payload = backupPayload();
      const json = JSON.stringify(payload);
      const s = backupSummary(payload, json.length);
      downloadFile(`stapeliad-collector-backup-${todayISO()}.json`, json, 'application/json');
      await backupDone();
      await saveMeta('movedOut', { at: todayISO(), plants: s.plants, photos: s.photos });
      $('mcSaved').textContent = L(`✅ Saved in Downloads: ${s.text}. Now do step 2.`, `✅ In Downloads gestoor: ${s.text}. Doen nou stap 2.`);
      $('mcSaved').classList.remove('hidden');
      $('mcStep2').classList.remove('mc-off');
    });
    $('autoBackupSetup').addEventListener('click', abSetup);
    $('autoBackupNow').addEventListener('click', async () => {
      if (await abWrite(state.backupDir, true)) showToast(L('✅ Backup saved in your backup folder.', '✅ Rugsteun in jou rugsteunvouer gestoor.'));
    });
    $('abBarBtn').addEventListener('click', async () => {
      if (await abWrite(state.backupDir, true)) showToast(L('✅ Today’s backup is saved.', '✅ Vandag se rugsteun is gestoor.'));
    });
    $('autoBackupOff').addEventListener('click', async () => {
      if (!window.confirm(L('Stop the automatic daily backups? The backups already in the folder stay there.', 'Stop die outomatiese daaglikse rugsteun? Die rugsteun wat reeds in die vouer is, bly daar.'))) return;
      state.backupDir = null;
      await saveMeta('backupDir', null);
      renderAutoBackup();
    });
    $('restoreFolder').addEventListener('click', restoreFromFolder);
    $('restoreFirstBtn').addEventListener('click', () => { $('getFolder').classList.toggle('hidden', !folderSupported()); $('getBackDialog').showModal(); });
    $('backupEvery').addEventListener('change', async () => { await saveMeta('backupEvery', Number($('backupEvery').value)); await saveMeta('backupSnoozedAt', 0); });
    // save again when the collector leaves the app, if something changed since the last backup today
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden' && state.backupDir && lastChangeAt > abSavedAt && !state.abNeedsTap) abWrite(state.backupDir, false);
    });
    $('backupLater').addEventListener('click', async () => {
      $('backupBanner').classList.add('hidden');
      await saveMeta('backupSnoozedAt', Date.now());
    });

    $('migrateNow').addEventListener('click', migrateFromLegacy);
    $('migrateDismiss').addEventListener('click', async () => {
      $('migrateBar').classList.add('hidden');
      await saveMeta('migrateDismissed', true);
    });

    $('toastUndo').addEventListener('click', async () => {
      if (typeof state.lastUndo === 'function') {
        const fn = state.lastUndo;
        state.lastUndo = null;
        $('toast').classList.add('hidden');
        await fn();
      }
    });

    $('updateNow').addEventListener('click', () => {
      if (state.waitingSw) state.waitingSw.postMessage({ type: 'SKIP_WAITING' });
      else window.location.reload();
    });
  }


  // ---------- import my plant list (Excel / CSV) ----------
  const L = (en, af) => (window.I18N && window.I18N.lang === 'af' ? af : en);
  const LIST_FIELDS = [
    ['name', 'Plant name (genus + species)', 'Plantnaam (genus + spesie)'],
    ['genus', 'Genus (if in its own column)', 'Genus (as dit ’n eie kolom het)'],
    ['species', 'Species (if in its own column)', 'Spesie (as dit ’n eie kolom het)'],
    ['quantity', 'Number of plants', 'Aantal plante'],
    ['colourForm', 'Colour variation / form', 'Kleurvariasie / vorm'],
    ['locality', 'Where it grows in the wild', 'Waar dit in die natuur groei'],
    ['acquiredFrom', 'Where you got it', 'Waar jy dit gekry het'],
    ['notes', 'Notes', 'Notas'],
    ['parentage', 'Parents of a hybrid (mother × father)', 'Ouers van ’n baster (moeder × vader)'],
    ['hybrid', 'Hybrid? (yes / no)', 'Baster? (ja / nee)']
  ];
  const LIST_SYNONYMS = {
    name: ['scientificname', 'scientific_name', 'plant name', 'plantname', 'plantnaam', 'name', 'naam', 'scientific name', 'botanical name', 'species name', 'spesienaam', 'taxon', 'plant', 'plante'],
    genus: ['genus', 'geslag', 'genera'],
    species: ['species', 'spesie', 'specie', 'epithet', 'sp'],
    quantity: ['quantity', 'qty', 'aantal', 'number', 'no of plants', 'number of plants', 'count', 'hoeveel', 'nr', 'no', 'pots', 'potte'],
    colourForm: ['colourform', 'colour', 'color', 'kleur', 'colour form', 'form', 'vorm', 'variation', 'variasie', 'kleurvorm', 'flower colour', 'blomkleur'],
    locality: ['locality', 'lokaliteit', 'location', 'origin', 'oorsprong', 'herkoms', 'provenance', 'province', 'provinsie', 'country', 'land', 'area', 'distribution', 'verspreiding'],
    acquiredFrom: ['acquiredfrom', 'source', 'bron', 'from', 'bought from', 'supplier', 'nursery', 'kwekery', 'gekry by', 'where from'],
    notes: ['notes', 'note', 'notas', 'nota', 'comments', 'comment', 'remarks', 'opmerkings', 'kommentaar'],
    parentage: ['parentage', 'parents', 'parent', 'ouers', 'cross', 'kruising', 'mother × father', 'mother x father', 'parents (mother × father)', 'hybrid parents', 'baster ouers', 'seed × pollen'],
    hybrid: ['hybrid', 'baster', 'is hybrid', 'hybrid?', 'baster?']
  };
  const PLACE_AF = { 'Eastern Cape': 'Oos-Kaap', 'Free State': 'Vrystaat', 'North West': 'Noordwes', 'Northern Cape': 'Noord-Kaap', 'Western Cape': 'Wes-Kaap', Namibia: 'Namibië', Mozambique: 'Mosambiek', Zambia: 'Zambië', Tanzania: 'Tanzanië', Kenya: 'Kenia', Ethiopia: 'Ethiopië', Somalia: 'Somalië', Madagascar: 'Madagaskar', Yemen: 'Jemen', 'Saudi Arabia': 'Saoedi-Arabië' };
  const listState = { headers: [], rows: [], map: {}, items: [], fileName: '', zip: null, sheets: [], sheetIdx: 0, withPhotos: true, thumbs: new Map() };
  const colLetter = (i) => (i < 26 ? String.fromCharCode(65 + i) : String.fromCharCode(64 + Math.floor(i / 26)) + String.fromCharCode(65 + (i % 26)));
  const looksLikePlant = (v, idx) => Boolean(v) && (idx.has(normText(tidyName(v))) || /^[A-Z][a-z]+ [a-z]/.test(String(v).trim()));
  function guessNameCol(rows) {
    const idx = knownNameIndex();
    const width = Math.max(0, ...rows.map((r) => r.length));
    let best = 0; let bestScore = -1;
    for (let c = 0; c < width; c++) {
      const score = rows.slice(0, 80).filter((r) => looksLikePlant(r[c], idx)).length;
      if (score > bestScore) { best = c; bestScore = score; }
    }
    return best;
  }

  // Reads an .xlsx (zip) piece by piece from the file, so big files with many photos never load whole into memory.
  async function openZip(blob) {
    const tailLen = Math.min(blob.size, 66000);
    const tail = new DataView(await blob.slice(blob.size - tailLen).arrayBuffer());
    let eocd = -1;
    for (let i = tailLen - 22; i >= 0; i--) if (tail.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error('zip');
    const count = tail.getUint16(eocd + 10, true);
    const cdSize = tail.getUint32(eocd + 12, true);
    const cdOff = tail.getUint32(eocd + 16, true);
    const cdBuf = await blob.slice(cdOff, cdOff + cdSize).arrayBuffer();
    const cd = new DataView(cdBuf);
    const u8 = new Uint8Array(cdBuf);
    const entries = {};
    let p = 0;
    for (let n = 0; n < count && p + 46 <= cd.byteLength; n++) {
      if (cd.getUint32(p, true) !== 0x02014b50) break;
      const nlen = cd.getUint16(p + 28, true);
      const elen = cd.getUint16(p + 30, true);
      const clen = cd.getUint16(p + 32, true);
      const name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nlen));
      entries[name] = { method: cd.getUint16(p + 10, true), csize: cd.getUint32(p + 20, true), loc: cd.getUint32(p + 42, true) };
      p += 46 + nlen + elen + clen;
    }
    return { blob, entries };
  }
  async function zipBlob(zip, name, type = '') {
    const e = zip.entries[name];
    if (!e) return null;
    const head = new DataView(await zip.blob.slice(e.loc, e.loc + 30).arrayBuffer());
    const start = e.loc + 30 + head.getUint16(26, true) + head.getUint16(28, true);
    const raw = zip.blob.slice(start, start + e.csize);
    if (e.method === 0) return new Blob([raw], { type });
    if (typeof DecompressionStream === 'undefined') throw new Error('nodeflate');
    const out = await new Response(raw.stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
    return new Blob([out], { type });
  }
  async function zipText(zip, name) { const b = await zipBlob(zip, name); return b ? b.text() : ''; }
  const xmlDoc = (t) => new DOMParser().parseFromString(t, 'application/xml');
  const byTag = (node, tag) => Array.from(node.getElementsByTagNameNS('*', tag));
  const REL_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  function resolvePart(dir, target) {
    if (target.startsWith('/')) return target.slice(1);
    const out = [];
    (dir + target).split('/').forEach((s) => { if (s === '..') out.pop(); else if (s && s !== '.') out.push(s); });
    return out.join('/');
  }
  async function relsOf(zip, partPath) {
    const dir = partPath.slice(0, partPath.lastIndexOf('/') + 1);
    const t = await zipText(zip, dir + '_rels/' + partPath.slice(dir.length) + '.rels');
    const map = {};
    if (t) byTag(xmlDoc(t), 'Relationship').forEach((r) => { map[r.getAttribute('Id')] = resolvePart(dir, r.getAttribute('Target')); });
    return map;
  }
  async function xlsxSheets(zip) {
    const wb = xmlDoc(await zipText(zip, 'xl/workbook.xml'));
    const rels = await relsOf(zip, 'xl/workbook.xml');
    return byTag(wb, 'sheet').map((s, i) => {
      const rid = s.getAttributeNS(REL_NS, 'id') || s.getAttribute('r:id');
      return { name: s.getAttribute('name') || `Sheet ${i + 1}`, path: rels[rid] || `xl/worksheets/sheet${i + 1}.xml` };
    });
  }
  async function readXlsxSheet(zip, sheetPath) {
    const shared = [];
    const sst = await zipText(zip, 'xl/sharedStrings.xml');
    if (sst) byTag(xmlDoc(sst), 'si').forEach((si) => shared.push(byTag(si, 't').map((t) => t.textContent).join('')));
    // Pictures placed inside cells (newer Excel): cell vm → metadata → rich value → picture.
    let cellImage = () => null;
    try {
      const meta = await zipText(zip, 'xl/metadata.xml');
      if (meta && zip.entries['xl/richData/rdrichvalue.xml']) {
        const md = xmlDoc(meta);
        const fm = byTag(md, 'futureMetadata').find((f) => f.getAttribute('name') === 'XLRICHVALUE');
        const fut = fm ? byTag(fm, 'rvb').map((b) => Number(b.getAttribute('i'))) : [];
        const vmb = byTag(md, 'valueMetadata')[0];
        const vms = vmb ? Array.from(vmb.children).map((bk) => Number(byTag(bk, 'rc')[0]?.getAttribute('v'))) : [];
        const structs = byTag(xmlDoc(await zipText(zip, 'xl/richData/rdrichvaluestructure.xml')), 's').map((s) => byTag(s, 'k').map((k) => k.getAttribute('n')));
        const rvs = byTag(xmlDoc(await zipText(zip, 'xl/richData/rdrichvalue.xml')), 'rv').map((rv) => ({ s: Number(rv.getAttribute('s')), v: byTag(rv, 'v').map((v) => v.textContent) }));
        const relIds = byTag(xmlDoc(await zipText(zip, 'xl/richData/richValueRel.xml')), 'rel').map((r) => r.getAttributeNS(REL_NS, 'id') || r.getAttribute('r:id'));
        const rrels = await relsOf(zip, 'xl/richData/richValueRel.xml');
        cellImage = (vm) => {
          const rv = rvs[fut[vms[vm - 1]]];
          if (!rv) return null;
          const keyPos = (structs[rv.s] || []).indexOf('_rvRel:LocalImageIdentifier');
          return rrels[relIds[Number(rv.v[keyPos >= 0 ? keyPos : 0])]] || null;
        };
      }
    } catch (_) { /* no pictures in cells */ }
    const sheet = xmlDoc(await zipText(zip, sheetPath));
    const colIdx = (ref) => { let n = 0; for (const ch of ref.replace(/[0-9]/g, '')) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; };
    const newRow = (rn) => { const row = []; row.rowNum = rn; row.images = []; return row; };
    const byRow = new Map();
    byTag(sheet, 'row').forEach((r) => {
      const rn = Number(r.getAttribute('r'));
      const row = newRow(rn);
      byTag(r, 'c').forEach((c, i) => {
        const ref = c.getAttribute('r');
        const ci = ref ? colIdx(ref) : i;
        const type = c.getAttribute('t');
        const vm = c.getAttribute('vm');
        if (vm) { const img = cellImage(Number(vm)); if (img) row.images.push(img); }
        const v = byTag(c, 'v')[0];
        let val = '';
        if (type === 's') val = shared[Number(v?.textContent)] ?? '';
        else if (type === 'inlineStr') val = byTag(c, 't').map((t) => t.textContent).join('');
        else if (type !== 'e') val = v ? v.textContent : '';
        row[ci] = String(val).trim();
      });
      byRow.set(rn, row);
    });
    // Pictures floating over cells: each belongs to the row its top-left corner is on.
    const srels = await relsOf(zip, sheetPath);
    for (const target of Object.values(srels)) {
      if (!/drawings\/[^/]+\.xml$/.test(target)) continue;
      const dr = xmlDoc(await zipText(zip, target));
      const drels = await relsOf(zip, target);
      [...byTag(dr, 'twoCellAnchor'), ...byTag(dr, 'oneCellAnchor')].forEach((anc) => {
        const from = byTag(anc, 'from')[0];
        const rn = from ? Number(byTag(from, 'row')[0]?.textContent) + 1 : 0;
        byTag(anc, 'blip').forEach((b) => {
          const img = drels[b.getAttributeNS(REL_NS, 'embed') || b.getAttribute('r:embed')];
          if (!img || !rn) return;
          if (!byRow.has(rn)) byRow.set(rn, newRow(rn));
          byRow.get(rn).images.push(img);
        });
      });
    }
    const rows = [...byRow.values()].sort((a, b) => a.rowNum - b.rowNum);
    rows.forEach((row) => { for (let i = 0; i < row.length; i++) if (row[i] === undefined) row[i] = ''; });
    return rows.filter((row) => row.some((x) => x) || row.images.length);
  }
  function readDelimited(text) {
    const clean = text.replace(/^﻿/, '');
    const firstLine = clean.split(/\r?\n/)[0] || '';
    const count = (ch) => firstLine.split(ch).length - 1;
    const delim = [';', '\t', ','].sort((a, b) => count(b) - count(a))[0];
    const rows = [];
    let row = [];
    let cell = '';
    let q = false;
    for (let i = 0; i < clean.length; i++) {
      const ch = clean[i];
      if (q) {
        if (ch === '"' && clean[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch;
      } else if (ch === '"') q = true;
      else if (ch === delim) { row.push(cell.trim()); cell = ''; }
      else if (ch === '\r' || ch === '\n') {
        if (ch === '\r' && clean[i + 1] === '\n') i++;
        row.push(cell.trim()); if (row.some((x) => x)) rows.push(row); row = []; cell = '';
      } else cell += ch;
    }
    row.push(cell.trim()); if (row.some((x) => x)) rows.push(row);
    return rows;
  }
  function headerKey(h) { return String(h || '').toLowerCase().replace(/[^a-zà-ÿ ]+/g, ' ').replace(/\s+/g, ' ').trim(); }
  function guessMap(headers) {
    const map = {};
    const used = new Set();
    Object.keys(LIST_SYNONYMS).forEach((field) => {
      const syn = LIST_SYNONYMS[field];
      let idx = headers.findIndex((h, i) => !used.has(i) && syn.includes(headerKey(h)));
      if (idx < 0) idx = headers.findIndex((h, i) => !used.has(i) && syn.some((s) => s.length > 3 && headerKey(h).includes(s)));
      if (idx >= 0) { map[field] = idx; used.add(idx); }
    });
    if (map.name === undefined && map.genus === undefined && map.species !== undefined) { map.name = map.species; delete map.species; }
    return map;
  }
  function tidyName(s) {
    const words = String(s || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
    if (!words.length) return '';
    if (/^[×xX]$/.test(words[0]) && words.length > 1) return `× ${tidyName(words.slice(1).join(' '))}`;
    return words.map((w, i) => (i === 0 ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : (i === 1 && /^[A-Za-z-]+$/.test(w) ? w.toLowerCase() : w))).join(' ');
  }
  function canonPlace(v) {
    const k = normText(v);
    if (!k) return '';
    for (const o of Array.from($('locality').options)) {
      if (o.value && !o.disabled && (normText(o.value) === k || normText(o.textContent) === k)) return o.value;
    }
    const hit = Object.entries(PLACE_AF).find(([, af]) => normText(af) === k);
    return hit ? hit[0] : String(v).trim();
  }
  function buildListItems() {
    const { rows, map } = listState;
    const cell = (r, f) => (map[f] === undefined || map[f] === '' ? '' : String(r[map[f]] ?? '').trim());
    const idx = knownNameIndex();
    listState.items = rows.map((r) => {
      let name = cell(r, 'name');
      const g = cell(r, 'genus');
      const sp = cell(r, 'species');
      if (!name && (g || sp)) name = sp && g && normText(sp).startsWith(normText(g)) ? sp : [g, sp].filter(Boolean).join(' ');
      else if (name && g && !normText(name).startsWith(normText(g)) && name.split(/\s+/).length === 1) name = `${g} ${name}`;
      name = tidyName(name);
      if (!name) return null;
      const item = {
        name, use: name, check: true, dupMode: 'skip',
        quantity: Math.min(999, Math.max(1, parseInt(cell(r, 'quantity'), 10) || 1)),
        colourForm: cell(r, 'colourForm'), locality: canonPlace(cell(r, 'locality')),
        acquiredFrom: cell(r, 'acquiredFrom'), notes: cell(r, 'notes'),
        parentage: cell(r, 'parentage').replace(/\s+[xX]\s+/g, ' × ').replace(/\s+/g, ' '),
        photos: (r.images || []).slice(0, 4)
      };
      if (/^(unknown|onbekend|\?|-|n\/a)$/i.test(item.parentage)) item.parentage = '';
      const hyCell = cell(r, 'hybrid');
      const natCell = /natur|wild|veld/i.test(hyCell);
      item.hybrid = natCell || (hyCell ? parseBool(hyCell) : false) || Boolean(item.parentage) || isHybridName(name) || isHybridKind(customKind(name));
      item.natural = false;
      const hit = idx.get(normText(name));
      if (item.hybrid) { item.kind = 'hybrid'; if (hit) item.use = hit.name; } else if (hit) { item.kind = 'ok'; item.use = hit.name; } else {
        const s = closestNames(name, 1)[0];
        item.kind = s ? 'fix' : 'new';
        item.suggest = s || '';
      }
      item.dup = state.plants.find((p) => p.status !== 'deceased' && !String(p.id).startsWith('demo-') && normText(p.scientificName) === normText(item.use) && normText(p.colourForm || '') === normText(item.colourForm || '')) || null;
      if (item.dup) item.check = false;
      return item;
    }).filter(Boolean);
  }
  function renderListDialog() {
    const { headers, map, items } = listState;
    $('listColGrid').innerHTML = LIST_FIELDS.map(([f, en, af]) => `<label>${esc(L(en, af))}<select data-listcol="${f}"><option value="">${esc(L('— not in my list —', '— nie in my lys nie —'))}</option>${headers.map((h, i) => `<option value="${i}"${map[f] === i ? ' selected' : ''}>${esc(h || L(`Column ${i + 1}`, `Kolom ${i + 1}`))}</option>`).join('')}</select></label>`).join('');
    const nOk = items.filter((i) => i.kind === 'ok').length;
    const nFix = items.filter((i) => i.kind === 'fix').length;
    const nNew = items.filter((i) => i.kind === 'new').length;
    const nHyb = items.filter((i) => i.kind === 'hybrid').length;
    const nDup = items.filter((i) => i.dup).length;
    const nPhotos = items.reduce((s, i) => s + (i.photos.length ? 1 : 0), 0);
    $('listSheetWrap').classList.toggle('hidden', listState.sheets.length < 2);
    $('listSheet').innerHTML = listState.sheets.map((s, i) => `<option value="${i}"${i === listState.sheetIdx ? ' selected' : ''}>${esc(s.name)}</option>`).join('');
    const nOpenFix = items.filter((i) => i.kind === 'fix' && i.use === i.name).length;
    $('listFixAll').classList.toggle('hidden', !nOpenFix);
    $('listFixAll').textContent = L(`Use all suggested spellings (${nOpenFix})`, `Gebruik al die voorgestelde spellings (${nOpenFix})`);
    $('listPhotosWrap').classList.toggle('hidden', !nPhotos);
    $('listPhotos').checked = listState.withPhotos;
    $('listPhotosText').textContent = L(`Also add the photos (${nPhotos} plants have one)`, `Voeg ook die foto’s by (${nPhotos} plante het een)`);
    $('listSummary').innerHTML = L(
      `<strong>${items.length} plants</strong> found in <em>${esc(listState.fileName)}</em>: ${nOk} match the stapeliad list, ${nHyb ? `${nHyb} hybrid${nHyb === 1 ? '' : 's'}, ` : ''}${nFix} may be misspelt, ${nNew} new names${nDup ? `, ${nDup} already in your app` : ''}.`,
      `<strong>${items.length} plante</strong> gevind in <em>${esc(listState.fileName)}</em>: ${nOk} pas by die stapeliad-lys, ${nHyb ? `${nHyb} baster${nHyb === 1 ? '' : 's'}, ` : ''}${nFix} is dalk verkeerd gespel, ${nNew} nuwe name${nDup ? `, ${nDup} reeds in jou toep` : ''}.`);
    $('listRows').innerHTML = items.map((it, i) => {
      const meta = [it.quantity > 1 ? `🪴 ×${it.quantity}` : '', it.colourForm ? `🎨 ${esc(it.colourForm)}` : '', it.locality ? esc(window.t ? window.t(it.locality) : it.locality) : ''].filter(Boolean).join(' · ');
      let badge = '';
      if (it.kind === 'ok') badge = `<span class="lbadge ok">✓ ${esc(L('In the stapeliad list', 'In die stapeliad-lys'))}</span>`;
      else if (it.kind === 'fix') badge = it.use === it.name
        ? `<span class="lbadge fix">? ${esc(L('Did you mean', 'Bedoel jy'))} <button type="button" class="linkbtn" data-listfix="${i}"><em>${esc(it.suggest)}</em></button></span>`
        : `<span class="lbadge ok">✓ ${esc(L('Corrected from', 'Reggemaak van'))} “${esc(it.name)}” <button type="button" class="linkbtn" data-listunfix="${i}">${esc(L('undo', 'ontdoen'))}</button></span>`;
      else if (it.kind === 'hybrid') badge = `<span class="lbadge hyb">✚ ${esc(it.natural ? L('Natural hybrid', 'Natuurlike baster') : L('Hybrid', 'Baster'))}${it.parentage ? ` · ${esc(it.parentage)}` : ''}</span>`;
      else badge = `<span class="lbadge new">${esc(L('New name – kept as typed', 'Nuwe naam – gehou soos getik'))}</span>`;
      const dup = it.dup ? `<label class="ldup">${esc(L('Already in your app:', 'Reeds in jou toep:'))} <select data-listdup="${i}">
          <option value="skip"${it.dupMode === 'skip' ? ' selected' : ''}>${esc(L('Skip it', 'Slaan oor'))}</option>
          <option value="add"${it.dupMode === 'add' ? ' selected' : ''}>${esc(L(`Add ${it.quantity} to its number`, `Tel ${it.quantity} by sy aantal`))}</option>
          <option value="separate"${it.dupMode === 'separate' ? ' selected' : ''}>${esc(L('Add as a separate plant', 'Voeg by as ’n aparte plant'))}</option></select></label>` : '';
      return `<div class="lrow ${it.dup ? 'is-dup' : ''} ${it.check || (it.dup && it.dupMode !== 'skip') ? '' : 'is-off'}">
        <label class="lpick">${it.dup ? '' : `<input type="checkbox" data-listcheck="${i}"${it.check ? ' checked' : ''}>`}${it.photos.length && listState.withPhotos ? `<img class="lthumb" data-thumb="${i}" alt="">` : ''}<span class="lname"><em>${esc(it.use)}</em></span></label>
        <div class="linfo">${badge}${meta ? `<span class="lmeta">${meta}</span>` : ''}${dup}</div></div>`;
    }).join('') || `<p class="empty">${esc(L('No plant names were found. Check which column has the plant names.', 'Geen plantname is gevind nie. Kyk watter kolom die plantname het.'))}</p>`;
    updateListCount();
    loadThumbs();
  }
  const mimeOf = (p) => ({ jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', tif: 'image/tiff', tiff: 'image/tiff' }[String(p).split('.').pop().toLowerCase()] || '');
  function loadThumbs() {
    if (!listState.zip) return;
    const imgs = Array.from(document.querySelectorAll('#listRows img[data-thumb]'));
    const show = async (img) => {
      const it = listState.items[Number(img.dataset.thumb)];
      const path = it && it.photos[0];
      if (!path) return;
      try {
        if (!listState.thumbs.has(path)) listState.thumbs.set(path, URL.createObjectURL(await zipBlob(listState.zip, path, mimeOf(path))));
        img.onerror = () => img.classList.add('broken');
        img.src = listState.thumbs.get(path);
      } catch (_) { img.classList.add('broken'); }
    };
    if (!('IntersectionObserver' in window)) { imgs.forEach(show); return; }
    if (listState.io) listState.io.disconnect();
    listState.io = new IntersectionObserver((ents) => ents.forEach((en) => { if (en.isIntersecting) { listState.io.unobserve(en.target); show(en.target); } }), { root: $('listDialog').querySelector('.list-body'), rootMargin: '300px' });
    imgs.forEach((im) => listState.io.observe(im));
  }
  function clearThumbs() {
    listState.thumbs.forEach((u) => URL.revokeObjectURL(u));
    listState.thumbs.clear();
    if (listState.io) listState.io.disconnect();
  }
  function setListRows(rows) {
    const width = Math.max(1, ...rows.map((r) => r.length));
    rows.forEach((r) => { while (r.length < width) r.push(''); });
    const idx = knownNameIndex();
    const first = rows[0] || [];
    const looksLikeHeader = first.some((h) => Object.values(LIST_SYNONYMS).flat().includes(headerKey(h)))
      || (!first.some((v) => looksLikePlant(v, idx)) && first.some((v) => v));
    listState.headers = looksLikeHeader ? first.map(String) : first.map((_, i) => L(`Column ${colLetter(i)}`, `Kolom ${colLetter(i)}`));
    listState.rows = looksLikeHeader ? rows.slice(1) : rows;
    listState.map = looksLikeHeader ? guessMap(listState.headers) : {};
    if (listState.map.name === undefined && listState.map.genus === undefined) listState.map.name = guessNameCol(listState.rows);
    buildListItems();
  }
  function updateListCount() {
    const n = listState.items.filter((it) => (it.dup ? it.dupMode !== 'skip' : it.check)).length;
    $('doList').textContent = L(`Add ${n} plant${n === 1 ? '' : 's'}`, `Voeg ${n} ${n === 1 ? 'plant' : 'plante'} by`);
    $('doList').disabled = n === 0;
  }
  // v2.2: a safe copy chosen (or shared from WhatsApp) here is recognised and restored instead
  async function looksLikeBackup(file) {
    try {
      const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
      if (head[0] === 0x50 && head[1] === 0x4b) return false;   // Excel (.xlsx)
      const start = (await file.slice(0, 4000).text()).replace(/^\uFEFF/, '').trimStart();
      if (start[0] !== '{' && start[0] !== '[') return false;
      return /"plants"\s*:|"scientificName"\s*:|stapeliads-offline-explorer/.test(start) || /^\[\s*\{/.test(start);
    } catch (_) { return false; }
  }
  async function openAnyImport(file, fromWhatsApp) {
    if (!file) return;
    if (await looksLikeBackup(file)) {
      const res = await restoreFromFile(file);
      if (res) openMove('done', res);
      return;
    }
    if (fromWhatsApp) showToast(L(`📥 Opened “${file.name}” from WhatsApp.`, `📥 “${file.name}” uit WhatsApp oopgemaak.`));
    await openListFile(file);
  }
  async function openListFile(file) {
    if (!file) return;
    clearThumbs();
    try {
      const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
      let rows;
      if (head[0] === 0x50 && head[1] === 0x4b) {
        listState.zip = await openZip(file);
        listState.sheets = await xlsxSheets(listState.zip);
        listState.sheetIdx = 0;
        rows = await readXlsxSheet(listState.zip, listState.sheets[0].path);
      } else {
        listState.zip = null; listState.sheets = [];
        const buf = await file.arrayBuffer();
        let text;
        try { text = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch (_) { text = new TextDecoder('windows-1252').decode(buf); }
        rows = readDelimited(text);
      }
      if (!rows.length) throw new Error('empty');
      listState.fileName = file.name;
      listState.withPhotos = true;
      setListRows(rows);
      renderListDialog();
      if (!$('listDialog').open) $('listDialog').showModal();
    } catch (err) {
      const msg = String(err && err.message) === 'nodeflate'
        ? L('This browser cannot open Excel files. In Excel, choose File › Save As › CSV, then import the CSV file.', 'Hierdie blaaier kan nie Excel-lêers oopmaak nie. Kies in Excel File › Save As › CSV en voer dan die CSV-lêer in.')
        : L('That file could not be read. Use an Excel (.xlsx) or CSV file with the plant names in one column.', 'Daardie lêer kon nie gelees word nie. Gebruik ’n Excel- (.xlsx) of CSV-lêer met die plantname in een kolom.');
      showToast(msg);
    }
  }
  async function listPhotosFor(it) {
    if (!listState.withPhotos || !listState.zip || !it.photos.length) return { photos: [], failed: 0 };
    const out = [];
    let failed = 0;
    for (const path of it.photos) {
      try {
        const blob = await zipBlob(listState.zip, path, mimeOf(path));
        const dataUrl = await resizeImage(blob, false, CFG.importPhotoDimension || 900);
        out.push({ id: uuid(), label: '', dataUrl, thumb: await makeThumb(dataUrl), eventId: '', macro: false, takenAt: todayISO() });
      } catch (_) { failed++; }
    }
    return { photos: out, failed };
  }
  async function doListImport() {
    const status = $('listStatus').value;
    const work = listState.items.filter((it) => (it.dup ? it.dupMode !== 'skip' : it.check));
    if (!work.length) return;
    const btn = $('doList');
    btn.disabled = true;
    $('cancelList').disabled = true;
    let added = 0; let topped = 0; let photoCount = 0; let photoFailed = 0; let done = 0;
    const newHybrids = [];
    let batch = [];
    const flush = async () => {
      if (!batch.length) return;
      await dbPutMany('plants', batch);
      const byId = new Map(state.plants.map((p) => [p.id, p]));
      batch.forEach((p) => byId.set(p.id, p));
      state.plants = [...byId.values()];
      batch = [];
    };
    try {
      for (const it of work) {
        btn.textContent = L(`Adding… ${done + 1} of ${work.length}`, `Besig… ${done + 1} van ${work.length}`);
        const { photos, failed } = await listPhotosFor(it);
        photoCount += photos.length; photoFailed += failed;
        if (it.dup && it.dupMode === 'add') {
          const cur = state.plants.find((p) => p.id === it.dup.id) || it.dup;
          batch.push(normalizePlant({ ...cur, quantity: (cur.quantity || 1) + it.quantity, photos: cur.photos && cur.photos.length ? cur.photos : photos }));
          topped++;
        } else {
          batch.push(normalizePlant({
            id: uuid(), scientificName: it.use, genus: deriveGenus(it.use), status,
            quantity: it.quantity, colourForm: it.colourForm, locality: it.locality,
            acquiredFrom: it.acquiredFrom, notes: it.notes, photos,
            hybrid: it.hybrid, parentage: it.hybrid ? it.parentage : '',
            taxonType: it.hybrid ? (it.natural ? 'natural-hybrid' : 'garden-hybrid') : ''
          }));
          if (it.hybrid) newHybrids.push({ genus: deriveGenus(it.use), name: it.use, kind: it.natural ? 'natural-hybrid' : 'hybrid', parentage: it.parentage, addedAt: todayISO() });
          added++;
        }
        done++;
        if (batch.length >= 20) await flush();
      }
      await flush();
      if (newHybrids.length) await mergeCustomNames(newHybrids);
    } finally {
      btn.disabled = false;
      $('cancelList').disabled = false;
    }
    clearThumbs();
    $('listDialog').close();
    refreshAll();
    let msg = L(`Added ${added} plant${added === 1 ? '' : 's'} from your list${topped ? `, ${topped} counted in with plants you already had` : ''}.`,
      `${added} ${added === 1 ? 'plant' : 'plante'} uit jou lys bygevoeg${topped ? `, ${topped} by plante getel wat jy reeds gehad het` : ''}.`);
    if (photoCount) msg += L(` ${photoCount} photos added.`, ` ${photoCount} foto’s bygevoeg.`);
    if (photoFailed) msg += L(` ${photoFailed} photo${photoFailed === 1 ? '' : 's'} could not be read (for example TIFF pictures).`, ` ${photoFailed} foto${photoFailed === 1 ? '' : '’s'} kon nie gelees word nie (byvoorbeeld TIFF-prente).`);
    showToast(msg);
  }
  document.addEventListener('change', (e) => {
    const t = e.target;
    if (t.id === 'listFile') { openAnyImport(t.files && t.files[0]); t.value = ''; return; }
    if (t.id === 'listSheet') {
      listState.sheetIdx = Number(t.value);
      clearThumbs();
      readXlsxSheet(listState.zip, listState.sheets[listState.sheetIdx].path).then((rows) => { setListRows(rows); renderListDialog(); });
      return;
    }
    if (t.id === 'listPhotos') { listState.withPhotos = t.checked; renderListDialog(); return; }
    if (t.dataset && t.dataset.listcol) {
      listState.map[t.dataset.listcol] = t.value === '' ? undefined : Number(t.value);
      buildListItems(); renderListDialog(); return;
    }
    if (t.dataset && t.dataset.listcheck !== undefined) {
      listState.items[Number(t.dataset.listcheck)].check = t.checked;
      t.closest('.lrow').classList.toggle('is-off', !t.checked); updateListCount(); return;
    }
    if (t.dataset && t.dataset.listdup !== undefined) {
      listState.items[Number(t.dataset.listdup)].dupMode = t.value;
      t.closest('.lrow').classList.toggle('is-off', t.value === 'skip'); updateListCount();
    }
  });
  document.addEventListener('click', (e) => {
    const t = e.target.closest && e.target.closest('[data-listfix],[data-listunfix],#listFixAll,#listAll,#listNone,#doList,#cancelList,#closeList,#emptyImportList');
    if (!t) return;
    if (t.dataset.listunfix !== undefined) { const it = listState.items[Number(t.dataset.listunfix)]; it.use = it.name; renderListDialog(); return; }
    if (t.id === 'listFixAll') { listState.items.forEach((it) => { if (it.kind === 'fix' && it.suggest) it.use = it.suggest; }); renderListDialog(); return; }
    if (t.dataset.listfix !== undefined) { const it = listState.items[Number(t.dataset.listfix)]; it.use = it.suggest; renderListDialog(); return; }
    if (t.id === 'listAll' || t.id === 'listNone') { listState.items.forEach((it) => { if (!it.dup) it.check = t.id === 'listAll'; }); renderListDialog(); return; }
    if (t.id === 'doList') { doListImport(); return; }
    if (t.id === 'cancelList' || t.id === 'closeList') { clearThumbs(); $('listDialog').close(); return; }
    if (t.id === 'emptyImportList') $('listFile').click();
  });

  // ---------- plants for sale ----------
  const saleLabel = (p) => L(`For sale ×${p.forSaleQty}`, `Te koop ×${p.forSaleQty}`);
  const saleState = { id: null, yes: false };
  function openSaleDialog(id) {
    const p = state.plants.find((x) => x.id === id);
    if (!p) return;
    saleState.id = id;
    saleState.yes = p.forSale;
    $('saleName').textContent = p.scientificName + (p.colourForm ? ` — ${p.colourForm}` : '');
    $('saleQtyInput').value = p.forSaleQty || 1;
    $('saleHave').textContent = L(`You have ${p.quantity || 1} of this plant.`, `Jy het ${p.quantity || 1} van hierdie plant.`);
    renderSaleChoice();
    $('saleDialog').showModal();
  }
  function renderSaleChoice() {
    $('saleYes').setAttribute('aria-pressed', String(saleState.yes));
    $('saleNo').setAttribute('aria-pressed', String(!saleState.yes));
    $('saleQtyRow').classList.toggle('hidden', !saleState.yes);
  }
  async function saveSaleDialog() {
    const p = state.plants.find((x) => x.id === saleState.id);
    if (!p) return;
    const qty = Math.min(999, Math.max(1, parseInt($('saleQtyInput').value, 10) || 1));
    const updated = normalizePlant({ ...p, forSale: saleState.yes, forSaleQty: qty });
    await savePlant(updated);
    state.plants = state.plants.map((x) => (x.id === updated.id ? updated : x));
    $('saleDialog').close();
    refreshAll();
    showToast(saleState.yes
      ? L(`${p.scientificName}: ${qty} for sale.`, `${p.scientificName}: ${qty} te koop.`)
      : L(`${p.scientificName} is no longer for sale.`, `${p.scientificName} is nie meer te koop nie.`));
  }
  function renderSaleCount() {
    const list = state.plants.filter((p) => p.forSale && p.status !== 'deceased');
    const n = list.reduce((s, p) => s + (p.forSaleQty || 1), 0);
    $('saleCount').textContent = list.length
      ? L(`${list.length} plant${list.length === 1 ? '' : 's'} marked for sale (${n} in total).`, `${list.length} ${list.length === 1 ? 'plant' : 'plante'} gemerk as te koop (${n} altesaam).`)
      : L('No plants marked for sale yet. Tap 🛒 For sale? on a plant card.', 'Nog geen plante as te koop gemerk nie. Tik op 🛒 Te koop? op ’n plantkaart.');
    $('exportSale').disabled = !list.length;
    $('sendSaleWa').disabled = !list.length;
  }
  function exportSaleList() {
    const list = state.plants.filter((p) => p.forSale && p.status !== 'deceased');
    if (!list.length) { showNotice(L('No plants are marked for sale yet.', 'Nog geen plante is as te koop gemerk nie.')); return; }
    if ($('saleWithPhotos').checked) {
      openWordPhotoChooser(list, {
        onDone: (l) => exportPhotoList(l, true),
        lead: L('Tap the photo buyers should see for each plant, or <b>No photo</b>. The app remembers your choice for next time.', 'Tik die foto wat kopers vir elke plant moet sien, of <b>Geen foto</b>. Die app onthou jou keuse vir volgende keer.')
      });
      return;
    }
    const af = isAf();
    const byGenus = new Map();
    list.forEach((p) => {
      const g = p.genus || deriveGenus(p.scientificName);
      if (!byGenus.has(g)) byGenus.set(g, []);
      byGenus.get(g).push(p);
    });
    const groups = [...byGenus.entries()].sort((x, y) => x[0].localeCompare(y[0]));
    const total = list.reduce((s, p) => s + (p.forSaleQty || 1), 0);
    const body = [
      wPara([{ text: af ? 'Plante te koop' : 'Plants for sale', bold: true, size: 40, color: '183D32' }], { spaceAfter: 60 }),
      wPara([{ text: `${state.ownerName ? (af ? `Van ${state.ownerName} · ` : `From ${state.ownerName} · `) : ''}${af ? `${list.length} ${list.length === 1 ? 'soort' : 'soorte'}, ${total} ${total === 1 ? 'plant' : 'plante'} altesaam` : `${list.length} kind${list.length === 1 ? '' : 's'}, ${total} plant${total === 1 ? '' : 's'} in total`} · ${fmtDate(todayISO())}`, size: 20, color: '68766F' }], { spaceAfter: trialLocked() ? 60 : 240 })
    ];
    if (trialLocked()) body.push(wPara([{ text: af ? 'DEMO-KOPIE — gemaak met die demo-weergawe van Stapeliad-versamelaar' : 'DEMO COPY — made with the demo version of Stapeliad Collector', bold: true, size: 18, color: '9A7A2A' }], { spaceAfter: 240 }));
    groups.forEach(([genus, plants]) => {
      body.push(wPara([{ text: genus, bold: true, italic: true, size: 26, color: '183D32' }], { spaceBefore: 200, spaceAfter: 60, keepNext: true }));
      plants.sort((x, y) => x.scientificName.localeCompare(y.scientificName) || String(x.colourForm || '').localeCompare(String(y.colourForm || '')))
        .forEach((p) => {
          const runs = nameRuns(p.scientificName);
          if (p.colourForm) runs.push({ text: ` — ${p.colourForm}`, size: 22 });
          runs.push({ text: `   ${p.forSaleQty || 1} ${af ? 'beskikbaar' : 'available'}`, bold: true, size: 22, color: '183D32' });
          body.push(wPara(runs, { spaceAfter: 20, indent: 360 }));
        });
    });
    body.push(wPara([{ text: af ? 'Pryse, afhaal en pos: kontak die verkoper.' : 'Prices, collection and postage: please contact the seller.', italic: true, size: 20, color: '68766F' }], { spaceBefore: 360 }));
    if (state.license) body.push(wPara([{ text: `${af ? 'Stapeliad-versamelaar · Gelisensieer aan' : 'Stapeliad Collector · Licensed to'} ${state.license.name}`, italic: true, size: 18, color: '68766F' }], { spaceBefore: 120 }));
    const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body.join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`;
    const types = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`;
    const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`;
    const blob = zipStore([{ name: '[Content_Types].xml', data: types }, { name: '_rels/.rels', data: rels }, { name: 'word/document.xml', data: doc }], 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${af ? 'plante-te-koop' : 'plants-for-sale'}-${todayISO()}.docx`;
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showNotice(L(`Plants for sale exported as a Word document: ${list.length} kinds, ${total} plants.`, `Plante te koop as ’n Word-dokument uitgevoer: ${list.length} soorte, ${total} plante.`));
  }
  // The sale list as a WhatsApp message (WhatsApp formatting: *bold*, _italic_).
  function saleListText() {
    const list = state.plants.filter((p) => p.forSale && p.status !== 'deceased');
    const af = isAf();
    const byGenus = new Map();
    list.forEach((p) => {
      const g = p.genus || deriveGenus(p.scientificName);
      if (!byGenus.has(g)) byGenus.set(g, []);
      byGenus.get(g).push(p);
    });
    const total = list.reduce((s, p) => s + (p.forSaleQty || 1), 0);
    const lines = [];
    const who = (state.ownerName || '').trim();
    const possessive = who ? (af ? `${who} se` : (/s$/i.test(who) ? `${who}’` : `${who}’s`)) : '';
    lines.push(who
      ? `🌵 *${af ? `Stapeliads – ${possessive} plante te koop` : `Stapeliads – ${possessive} plants for sale`}*`
      : `🌵 *${af ? 'Stapeliads te koop' : 'Stapeliads for sale'}*`);
    lines.push(`${fmtDate(todayISO())} · ${af ? `${total} ${total === 1 ? 'plant' : 'plante'}` : `${total} plant${total === 1 ? '' : 's'}`}`);
    [...byGenus.entries()].sort((x, y) => x[0].localeCompare(y[0])).forEach(([genus, plants]) => {
      lines.push('');
      lines.push(`*${genus}*`);
      plants.sort((x, y) => x.scientificName.localeCompare(y.scientificName) || String(x.colourForm || '').localeCompare(String(y.colourForm || '')))
        .forEach((p) => lines.push(`• _${p.scientificName}_${p.colourForm ? ` – ${p.colourForm}` : ''}: ${p.forSaleQty || 1} ${af ? 'beskikbaar' : 'available'}`));
    });
    lines.push('');
    lines.push(af ? 'Pryse, afhaal en pos: stuur vir my ’n boodskap.' : 'Prices, collection and postage: send me a message.');
    if (trialLocked()) lines.push(af ? '(Gemaak met die demo van Stapeliad-versamelaar)' : '(Made with the demo of Stapeliad Collector)');
    return { text: lines.join('\n'), count: list.length };
  }
  // v2.2: sale pictures, one per plant, with name, colour form and how many written on the picture
  function loadImage(src) {
    return new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src; });
  }
  function fitText(g, text, max, size, weight, style) {
    let s = size;
    do { g.font = `${style || ''} ${weight || 400} ${s}px Inter, system-ui, sans-serif`; s -= 2; } while (g.measureText(text).width > max && s > 18);
  }
  async function salePicture(p) {
    const ph = bestPhoto(p);
    const im = ph ? await loadImage(safeImageUrl(ph.dataUrl)) : null;
    if (!im) return null;
    const W = 1080, PAD = 44, BAND = 200;
    const ih = Math.min(Math.round(W * im.naturalHeight / im.naturalWidth), 1350);
    const c = document.createElement('canvas'); c.width = W; c.height = ih + BAND;
    const g = c.getContext('2d');
    // photo, cropped to fit (cover)
    const sc = Math.max(W / im.naturalWidth, ih / im.naturalHeight);
    const sw = W / sc, sh = ih / sc;
    g.drawImage(im, (im.naturalWidth - sw) / 2, (im.naturalHeight - sh) / 2, sw, sh, 0, 0, W, ih);
    g.fillStyle = '#183d32'; g.fillRect(0, ih, W, BAND);
    g.fillStyle = '#ffffff'; g.textBaseline = 'alphabetic';
    const name = showName(p);
    fitText(g, name, W - PAD * 2, 54, 700, p.unnamed ? '' : 'italic');
    g.fillText(name, PAD, ih + 72);
    const qty = p.forSaleQty || 1;
    const line2 = [p.colourForm ? (window.t ? window.t(p.colourForm) : p.colourForm) : '', L(`${qty} available`, `${qty} beskikbaar`)].filter(Boolean).join('  ·  ');
    g.fillStyle = '#e9cf8a'; fitText(g, line2, W - PAD * 2, 38, 600);
    g.fillText(line2, PAD, ih + 128);
    g.fillStyle = 'rgba(255,255,255,.72)';
    const who = (state.ownerName || '').trim();
    const foot = `🌵 ${L('For sale', 'Te koop')}${who ? ` · ${who}` : ''} · ${fmtDate(todayISO())}`;
    fitText(g, foot, W - PAD * 2, 26, 500);
    g.fillText(foot, PAD, ih + 176);
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.86));
    if (!blob) return null;
    const safe = name.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
    return { blob, name: `${safe || 'plant'}.jpg` };
  }
  async function sendSalePhotos(list) {
    const { text } = saleListText();
    const sorted = sortForList(list);
    showNotice(L('Making the sale pictures…', 'Besig om die verkoopprente te maak…'));
    const pics = [];
    for (const p of sorted) { const pic = await salePicture(p); if (pic) pics.push(pic); }
    const n = pics.length;
    const num = (k) => String(k + 1).padStart(2, '0');
    const files = pics.map((pic, k) => new File([pic.blob], `for-sale-${num(k)}-${pic.name}`, { type: 'image/jpeg' }));
    let copied = false;
    try { await navigator.clipboard.writeText(text); copied = true; } catch (_) { copied = false; }
    const phone = window.matchMedia?.('(pointer: coarse)').matches;
    const MAX = 30;
    if (phone && files.length && navigator.canShare && navigator.share) {
      const batch = files.slice(0, MAX);
      let ok = false;
      try { ok = navigator.canShare({ files: batch }); } catch (_) { ok = false; }
      if (ok) {
        try {
          await navigator.share({ files: batch, text });
          showNotice(L(`✅ ${batch.length} sale picture${batch.length === 1 ? '' : 's'} sent.${copied ? ' The list text was also copied: if WhatsApp did not add it, press and hold in the message box and tap Paste.' : ''}${files.length > MAX ? ` WhatsApp takes ${MAX} pictures at a time: tap Send again for the rest.` : ''}`,
            `✅ ${batch.length} verkoopprent${batch.length === 1 ? '' : 'e'} gestuur.${copied ? ' Die lys se teks is ook gekopieer: as WhatsApp dit nie bygevoeg het nie, druk en hou in die boodskapblokkie en tik Plak.' : ''}${files.length > MAX ? ` WhatsApp neem ${MAX} prente op ’n slag: tik weer Stuur vir die res.` : ''}`));
          return;
        } catch (err) {
          if (err && err.name === 'AbortError') { showNotice(L('Not sent. Tap Send sale list to WhatsApp again when you are ready.', 'Nie gestuur nie. Tik weer Stuur verkooplys na WhatsApp wanneer jy gereed is.')); return; }
        }
      }
    }
    // PC (or no share menu): save the pictures, then the collector attaches them in their own WhatsApp
    files.forEach((f, k) => setTimeout(() => {
      const url = URL.createObjectURL(f);
      const a = document.createElement('a'); a.href = url; a.download = f.name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    }, k * 350));
    const kind = waPcChoice();
    const app = kind === 'business' ? 'WhatsApp Business' : kind === 'web' ? 'WhatsApp Web' : L('WhatsApp (or WhatsApp Business)', 'WhatsApp (of WhatsApp Business)');
    if (kind === 'web') window.open('https://web.whatsapp.com/', '_blank', 'noopener');
    showNotice(L(`✅ ${n} sale picture${n === 1 ? '' : 's'} saved in Downloads (names start with “for-sale-”). If the browser asks, allow it to download several files. In ${app}, open the chat or group, click 📎 › Photos & videos, choose the pictures and send.${copied ? ' The list text is copied: click in the message box and press Ctrl+V to paste it.' : ''}`,
      `✅ ${n} verkoopprent${n === 1 ? '' : 'e'} in Downloads gestoor (name begin met “for-sale-”). As die blaaier vra, laat dit toe om verskeie lêers af te laai. Maak in ${app} die klets of groep oop, klik 📎 › Foto’s en video’s, kies die prente en stuur.${copied ? ' Die lys se teks is gekopieer: klik in die boodskapblokkie en druk Ctrl+V om dit te plak.' : ''}`), true);
  }

  async function sendSaleWhatsApp() {
    const { text, count } = saleListText();
    if (!count) { showNotice(L('No plants are marked for sale yet.', 'Nog geen plante is as te koop gemerk nie.')); return; }
    if ($('saleWithPhotos').checked) {
      const list = state.plants.filter((p) => p.forSale && p.status !== 'deceased');
      openWordPhotoChooser(list, {
        onDone: sendSalePhotos,
        button: L('📲 Make the pictures and send', '📲 Maak die prente en stuur'),
        lead: L('Tap the photo to show buyers for each plant. The name, colour form and how many are written on each picture.', 'Tik die foto wat kopers vir elke plant moet sien. Die naam, kleurvorm en hoeveel word op elke prent geskryf.')
      });
      return;
    }
    const url = waTextLink(text);
    if (url.length <= 7000) {
      window.open(url, '_blank', 'noopener');
      showNotice(L('WhatsApp opens with your sale list ready. Choose a chat or group and tap send.', 'WhatsApp maak oop met jou verkooplys gereed. Kies ’n klets of groep en tik op stuur.'));
      return;
    }
    // Very long lists: copy the text, then open WhatsApp so it can be pasted.
    let copied = false;
    try { await navigator.clipboard.writeText(text); copied = true; } catch (_) { copied = false; }
    window.open(!window.matchMedia?.('(pointer: coarse)').matches && waPcChoice() === 'web' ? 'https://web.whatsapp.com/' : 'https://wa.me/', '_blank', 'noopener');
    showNotice(copied
      ? L('Your sale list is long, so it was copied. In WhatsApp, open a chat or group, press and hold in the message box and tap Paste.', 'Jou verkooplys is lank, so dit is gekopieer. Maak in WhatsApp ’n klets of groep oop, druk en hou in die boodskapblokkie en tik op Paste/Plak.')
      : L('Your sale list is too long to send in one go. Use Export plants for sale (Word) and send the document instead.', 'Jou verkooplys is te lank om in een keer te stuur. Gebruik Voer plante te koop uit (Word) en stuur eerder die dokument.'));
  }
  document.addEventListener('click', (e) => {
    const t = e.target.closest && e.target.closest('[data-sale],#saleYes,#saleNo,#saleMinus,#salePlus,#saleSave,#saleCancel,#saleClose,#exportSale,#sendSaleWa');
    if (!t) return;
    if (t.dataset.sale) { openSaleDialog(t.dataset.sale); return; }
    if (t.id === 'saleYes' || t.id === 'saleNo') { saleState.yes = t.id === 'saleYes'; renderSaleChoice(); return; }
    if (t.id === 'saleMinus' || t.id === 'salePlus') {
      const v = (parseInt($('saleQtyInput').value, 10) || 1) + (t.id === 'salePlus' ? 1 : -1);
      $('saleQtyInput').value = Math.min(999, Math.max(1, v)); return;
    }
    if (t.id === 'saleSave') { saveSaleDialog(); return; }
    if (t.id === 'saleCancel' || t.id === 'saleClose') { $('saleDialog').close(); return; }
    if (t.id === 'exportSale') exportSaleList();
    if (t.id === 'sendSaleWa') sendSaleWhatsApp();
  });
  document.addEventListener('change', (e) => {
    if (e.target.id === 'forSale') $('saleQtyWrap').classList.toggle('hidden', !e.target.checked);
  });

  // ---------- demo copy & full licence ----------
  const LIC = CFG.licence || {};
  const isSample = (p) => String(p.id || '').startsWith('demo-');
  const trialLocked = () => Boolean(CFG.demoCopy) && !state.license;
  const tr = (s) => (window.t ? window.t(s) : s);
  const isAf = () => Boolean(window.I18N && window.I18N.lang === 'af');
  const licPrice = () => LIC.price || 'R149';

  const LICENCE_ERRORS = {
    empty: 'Paste your unlock code first.',
    format: "That doesn't look like an unlock code. Copy the whole code or link and try again.",
    invalid: 'This unlock code is not valid. Check that you copied all of it, or ask for a new one.',
    insecure: "This browser can't check codes on this connection. Open the app from its https:// web address and try again."
  };

  // Returns { name, code } for a valid code, or null. `reason` explains a failure.
  async function verifyUnlockCode(raw) {
    if (!window.LICENCE) return null;
    const res = await window.LICENCE.verify(raw);
    return res.ok ? { name: res.name, code: res.code } : null;
  }

  function renderLicence() {
    const locked = trialLocked();
    document.body.classList.toggle('demo-copy', locked);
    document.querySelectorAll('.price').forEach((el) => { el.textContent = licPrice(); });
    $('trialBar').classList.toggle('hidden', !locked);
    $('trialBar').classList.toggle('compact', locked && state.plants.filter((p) => !isSample(p)).length < 3);
    $('trialText').textContent = `— everything works. Remove the demo label for a once-off ${licPrice()}.`;
    $('licenceCard').classList.toggle('hidden', !CFG.demoCopy);
    $('licenceCard').classList.toggle('licensed', Boolean(state.license));
    $('removeSamplesAny').classList.toggle('hidden', !state.plants.some(isSample));
    const line = $('licenceLine');
    if (state.license) {
      line.innerHTML = `Licensed to <strong>${esc(state.license.name)}</strong>`;
    } else if (CFG.demoCopy) {
      line.innerHTML = 'Demo copy · <button type="button" class="linkbtn inline" data-open-licence>Get full licence</button>';
      line.querySelector('[data-open-licence]').addEventListener('click', () => openUnlock());
    } else {
      line.textContent = '';
    }
    if (locked) {
      $('licenceTitle').textContent = 'Demo copy';
      $('licenceText').textContent = `Everything works. A once-off ${licPrice()} licence removes the demo label and shows your name as the licence holder.`;
      $('licenceBtn').textContent = 'Get full licence';
    } else if (state.license) {
      $('licenceTitle').textContent = 'Full licence';
      $('licenceText').textContent = `Licensed to ${state.license.name}. Thank you for your support.`;
      $('licenceBtn').textContent = 'Your licence';
    }
  }

  function renderPayment() {
    const rows = [
      ['Bank', LIC.bank], ['Account name', LIC.accountName], ['Account number', LIC.accountNumber],
      ['Branch code', LIC.branchCode], ['Account type', LIC.accountType]
    ].filter(([, v]) => v);
    if (rows.length) {
      rows.push(['Reference', LIC.reference || 'Your name and surname']);
      rows.push(['Amount', licPrice()]);
      if (LIC.swift) rows.push(['SWIFT/BIC (international)', LIC.swift]);
    }
    const copyable = ['Account number', 'Branch code', 'SWIFT/BIC (international)'];
    $('payTitle').textContent = `Pay ${licPrice()} by EFT`;
    $('payDetails').innerHTML = rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd><span>${esc(v)}</span>${copyable.includes(k) ? ` <button type="button" class="smallbtn copybtn" data-copy-text="${esc(String(v).replace(/\s+/g, ''))}">Copy</button>` : ''}</dd>`).join('');
    $('payDetails').classList.toggle('hidden', !rows.length);
    $('payNotReady').classList.toggle('hidden', Boolean(rows.length));

    const seller = LIC.sellerName || 'the seller';
    const proof = String(LIC.sendProofTo || '').trim();
    $('popNote').textContent = proof
      ? `Send it to ${seller} (${proof}), together with the name you want on your licence.`
      : `Send it to ${seller}, together with the name you want on your licence.`;
    const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(proof) ? proof : '';
    const acts = $('proofActions');
    if (email) {
      const af = isAf();
      const subject = af ? 'Stapeliad-versamelaar — bewys van betaling' : 'Stapeliad Collector — proof of payment';
      const body = af
        ? `Hallo ${seller},\n\nEk het ${licPrice()} per EFT betaal vir ’n Stapeliad-versamelaar-lisensie. My bewys van betaling is aangeheg.\n\nNaam op die lisensie: \n\nDankie`
        : `Hi ${seller},\n\nI have paid ${licPrice()} by EFT for a Stapeliad Collector licence. My proof of payment is attached.\n\nName for the licence: \n\nThank you`;
      acts.innerHTML = `<a class="btn primary" href="mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}">✉ Send proof of payment</a> <button type="button" class="btn secondary" data-copy-text="${esc(email)}">Copy email</button>`;
    } else {
      acts.innerHTML = '';
    }
    acts.classList.toggle('hidden', !email);

    // v2.0: lost code? ask the seller again
    const wa = String(LIC.sellerWhatsApp || '').replace(/[^0-9]/g, '');
    const ask = L(`Hi ${seller}, I paid for Stapeliad Collector but can’t find my unlock code. Please send it again. The name on my licence: `, `Hallo ${seller}, ek het vir Stapeliad-versamelaar betaal maar kan nie my ontsluitkode kry nie. Stuur dit asseblief weer. Die naam op my lisensie: `);
    const btns = [];
    if (wa) btns.push(`<a class="btn wa-btn" href="${esc(waTextLink(ask, wa))}" target="_blank" rel="noopener">💬 ${esc(L(`Ask ${seller} on WhatsApp`, `Vra ${seller} op WhatsApp`))}</a>`);
    if (email) btns.push(`<a class="btn secondary" href="mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(L('Please send my Stapeliad Collector code again', 'Stuur asseblief my Stapeliad-versamelaar-kode weer'))}&body=${encodeURIComponent(ask)}">✉ ${esc(L('Ask by email', 'Vra per e-pos'))}</a>`);
    $('lostAskText').textContent = btns.length
      ? L(`${seller} can send your code again: it costs nothing.`, `${seller} kan jou kode weer stuur: dit kos niks.`)
      : L(`Contact ${seller}, who can send your code again at no cost.`, `Kontak ${seller}, wat jou kode gratis weer kan stuur.`);
    $('lostAskBtns').innerHTML = btns.join(' ');
  }

  function showLicensedPanel(fresh) {
    $('unlockTitle').textContent = fresh ? 'Thank you!' : 'Your licence';
    $('unlockDoneTitle').textContent = `Licensed to ${state.license.name}`;
    $('unlockDoneText').textContent = fresh
      ? 'The demo label is gone from the app, your pot labels and your plant list. Your plants are not touched. Thank you for your support!'
      : 'This copy of Stapeliad Collector is fully licensed.';
    $('sampleChoice').classList.toggle('hidden', !(fresh && state.plants.some(isSample)));
    $('myCode').textContent = state.license.code || '';
    $('waMyCode').href = waTextLink(L(`🔑 My Stapeliad Collector unlock code (licensed to ${state.license.name}):\n\n${state.license.code}\n\nTo unlock: open the app › Get full licence › paste this message.`, `🔑 My Stapeliad-versamelaar-ontsluitkode (gelisensieer aan ${state.license.name}):\n\n${state.license.code}\n\nOm te ontsluit: maak die app oop › Kry volle lisensie › plak hierdie boodskap.`));
    $('unlockBuy').classList.add('hidden');
    $('unlockDone').classList.remove('hidden');
    $('doUnlock').classList.add('hidden');
  }

  function openUnlock() {
    $('unlockCode').value = '';
    $('unlockStatus').textContent = '';
    $('unlockStatus').className = 'unlock-status';
    if (state.license) {
      showLicensedPanel(false);
    } else {
      $('unlockTitle').textContent = 'Remove the demo label';
      renderPayment();
      $('unlockBuy').classList.remove('hidden');
      $('unlockDone').classList.add('hidden');
      $('doUnlock').classList.remove('hidden');
    }
    if (!$('unlockDialog').open) $('unlockDialog').showModal();
  }

  async function applyLicence(lic) {
    state.license = { name: lic.name, code: lic.code, at: new Date().toISOString() };
    await saveMeta('license', state.license);
    try { localStorage.setItem(LIC_COPY_KEY, lic.code); } catch (_) { /* ignore */ }
    askToKeepData();
    if (!state.ownerName && lic.name) await saveOwner(lic.name);
    refreshAll();
  }

  // Checks a pasted code or link. Returns true when unlocked.
  async function tryUnlock(input) {
    const status = $('unlockStatus');
    const res = window.LICENCE ? await window.LICENCE.verify(input) : { ok: false, reason: 'insecure' };
    if (!res.ok) {
      status.className = 'unlock-status err';
      status.textContent = LICENCE_ERRORS[res.reason] || LICENCE_ERRORS.invalid;
      return false;
    }
    await applyLicence(res);
    status.textContent = '';
    showLicensedPanel(true);
    return true;
  }

  async function doUnlock() {
    $('unlockStatus').className = 'unlock-status';
    $('unlockStatus').textContent = '';
    await tryUnlock($('unlockCode').value);
  }

  async function removeSamplePlants() {
    const keepPlants = state.plants.filter((p) => !isSample(p));
    const removed = state.plants.length - keepPlants.length;
    state.plants = keepPlants;
    state.treatments = state.treatments.filter((t) => !String(t.id).startsWith('demo-'));
    state.products = state.products.filter((p) => !String(p.id).startsWith('demo-'));
    await dbReplaceAll('plants', state.plants);
    await dbReplaceAll('treatments', state.treatments);
    await saveMeta('products', state.products);
    refreshAll();
    return removed;
  }

  // Tap-to-unlock link: https://your-site/#unlock=STP1.…  (works on first open and while the app is open)
  async function unlockFromLink() {
    const m = (location.hash || '').match(/unlock=([^&]+)/) || (location.search || '').match(/[?&]unlock=([^&]+)/);
    if (!m) return;
    const raw = decodeURIComponent(m[1]);
    try { history.replaceState(null, '', location.pathname); } catch (_) { /* ignore */ }
    if (!CFG.demoCopy) return;
    if (state.license) {
      const again = await verifyUnlockCode(raw);
      if (again && again.name === state.license.name) { openUnlock(); return; }
    }
    openUnlock();
    $('unlockCode').value = raw;
    await tryUnlock(raw);
  }

  function openTerms() {
    const contact = CFG.contactEmail || LIC.sendProofTo || '';
    $('termsContact').textContent = contact ? `Questions about these terms? Contact ${contact}` : '';
    $('termsContact').classList.toggle('hidden', !contact);
    $('termsDialog').showModal();
  }

  async function copyText(btn) {
    const text = btn.dataset.copyText;
    try { await navigator.clipboard.writeText(text); } catch (_) {
      const ta = document.createElement('textarea');
      ta.value = text; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); } catch (__) { /* ignore */ }
      ta.remove();
    }
    const old = btn.textContent;
    btn.textContent = tr('Copied ✓');
    setTimeout(() => { btn.textContent = old; }, 1400);
  }

  function wireLicence() {
    document.querySelectorAll('[data-open-licence]').forEach((b) => b.addEventListener('click', () => openUnlock()));
    ['closeUnlock', 'cancelUnlock'].forEach((id) => $(id).addEventListener('click', () => $('unlockDialog').close()));
    $('doUnlock').addEventListener('click', doUnlock);
    $('unlockCode').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); doUnlock(); } });
    $('unlockDialog').addEventListener('click', (e) => {
      const b = e.target.closest('[data-copy-text]');
      if (b) copyText(b);
    });
    $('removeSamples').addEventListener('click', async () => {
      const n = await removeSamplePlants();
      $('unlockDialog').close();
      showToast(`Removed ${n} sample plants. Your own plants are kept.`);
    });
    $('keepSamples').addEventListener('click', () => $('unlockDialog').close());
    $('removeSamplesAny').addEventListener('click', async () => {
      const n = await removeSamplePlants();
      showToast(`Removed ${n} sample plants. Your own plants are kept.`);
    });
    window.addEventListener('hashchange', unlockFromLink);
  }

  // ---------- simple / advanced mode ----------
  function applyMode() {
    document.body.classList.toggle('simple', !state.advanced);
    $('advancedToggle').checked = state.advanced;
    document.querySelectorAll('option.adv-opt').forEach((o) => { o.hidden = !state.advanced; });
    if (!state.advanced) {
      if ($('statusFilter').value === 'propagating') $('statusFilter').value = 'collection';
      $('dormancyFilter').value = '';
      state.showLossPanel = false;
    }
  }

  // ---------- first-visit welcome ----------
  let deferredInstall = null;
  const isStandalone = () => window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
  const UA = navigator.userAgent || '';
  const isInApp = /FBAN|FBAV|FB_IAB|FBIOS|Instagram/i.test(UA);
  const isIOS = /iPhone|iPad|iPod/i.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(UA);
  const isMac = /Macintosh/.test(UA) && !isIOS;
  function renderInstallBar() {
    const bar = $('installBar');
    if (!bar) return;
    let dismissed = false;
    try { dismissed = localStorage.getItem('stapeliad-install-dismissed') === '1'; } catch (_) { /* ignore */ }
    const show = !isStandalone() && (isInApp || !dismissed);
    bar.classList.toggle('hidden', !show);
    $('installChip').classList.toggle('hidden', show || isStandalone());
    if (!show) return;
    const mode = isInApp ? 'inapp' : deferredInstall ? 'prompt' : isIOS ? 'ios' : isAndroid ? 'android' : isMac ? 'mac' : 'pc';
    bar.querySelectorAll('[data-inst]').forEach((el) => el.classList.toggle('hidden', el.dataset.inst !== mode));
    $('installNowBar').classList.toggle('hidden', mode !== 'prompt');
    $('installDismiss').classList.toggle('hidden', isInApp);
  }

  function renderWelcome() {
    const card = $('welcomeCard');
    if (state.welcomeDone) { card.classList.add('hidden'); return; }
    card.classList.remove('hidden');
    const steps = [
      ['wsName', Boolean(state.ownerName)],
      ['wsPlant', state.plants.some((p) => isPot(p) && !String(p.id).startsWith('demo-'))],
      ['wsHome', isStandalone()]
    ];
    steps.forEach(([id, done], i) => {
      $(id).classList.toggle('done', done);
      $(id).querySelector('.ws-tick').textContent = done ? '✓' : String(i + 1);
    });
    $('installBtn').classList.toggle('hidden', !deferredInstall);
    renderInstallBar();
  }

  // ---------- backup ----------
  function daysSince(ts) { return Math.floor((Date.now() - ts) / 86400000); }

  async function renderLastBackup() {
    const last = await loadMeta('lastBackupAt', 0);
    const el = $('lastBackupText');
    el.classList.remove('ok', 'warn');
    const hasOwn = state.plants.some((p) => isPot(p) && !String(p.id).startsWith('demo-'));
    if (!last) {
      el.textContent = hasOwn ? '⚠ No backup made yet.' : 'No backup made yet.';
      if (hasOwn) el.classList.add('warn');
      return;
    }
    const d = daysSince(last);
    const when = d === 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`;
    el.textContent = `Last backup: ${when} (${fmtDate(localISO(new Date(last)))}).`;
    el.classList.add(d > (CFG.backupReminderDays || 14) ? 'warn' : 'ok');
  }

  // ---------- collector's name in the header ----------
  function renderOwner() {
    const name = state.ownerName;
    const btn = $('ownerShow');
    btn.classList.toggle('empty', !name);
    btn.innerHTML = name
      ? `Collection of <strong>${esc(name)}</strong> <span class="owner-pen" aria-hidden="true">✎</span>`
      : '＋ Add your name';
    btn.setAttribute('aria-label', name ? `Collection of ${name}. Tap to change the name` : 'Add your name');
    document.title = name ? `Stapeliad Collector — ${name}` : (CFG.demo ? 'Stapeliad Collector — Demo' : 'Stapeliad Collector');
  }

  function openOwnerEditor() {
    $('ownerInput').value = state.ownerName || '';
    $('ownerShow').classList.add('hidden');
    $('ownerForm').classList.remove('hidden');
    $('ownerInput').focus();
  }

  function closeOwnerEditor() {
    $('ownerForm').classList.add('hidden');
    $('ownerShow').classList.remove('hidden');
  }

  async function saveOwner(name) {
    state.ownerName = String(name || '').trim().replace(/\s+/g, ' ').slice(0, 60);
    await saveMeta('ownerName', state.ownerName);
    renderOwner();
    renderWelcome();
  }

  // ---------- demo mode ----------
  async function loadDemo() {
    if (typeof window.buildDemoData !== 'function') return;
    const data = window.buildDemoData();
    state.plants = data.plants.map(normalizePlant);
    state.treatments = data.treatments.map(normalizeTreatment);
    state.products = data.products.map(normalizeProduct);
    state.codeSeq = data.codeSeq || 0;
    state.codeMax = {};
    await saveMeta('codeMax', {});
    await dbReplaceAll('plants', state.plants);
    await dbReplaceAll('treatments', state.treatments);
    await saveMeta('products', state.products);
    await saveMeta('codeSeq', state.codeSeq);
    $('search').value = '';
    $('statusFilter').value = 'collection';
    state.showDuePanel = true;
    refreshAll();
  }

  // ---------- migration from v1.1 ----------
  async function legacyDbAvailable() {
    if (!state.db || !window.indexedDB || !indexedDB.databases) return null;
    try {
      const dbs = await indexedDB.databases();
      return (CFG.legacyDbNames || []).find((n) => dbs.some((d) => d.name === n)) || null;
    } catch (_) {
      return null;
    }
  }

  async function migrateFromLegacy() {
    const name = await legacyDbAvailable();
    if (!name) { showNotice('No earlier-version data found on this device.'); return; }
    try {
      const old = await openDB(name, 0);
      const [plants, treatments] = await Promise.all([dbGetAll('plants', old), dbGetAll('treatments', old)]);
      old.close();
      const res = await ingest(plants, treatments, { emptyAsRef: true });
      $('migrateBar').classList.add('hidden');
      await saveMeta('migrateDismissed', true);
      if (!state.plants.some(isPot)) $('statusFilter').value = 'reference';
      refreshAll();
      showNotice(`Copied ${res.added} records and ${res.addedT} treatments from the earlier version (${name.replace('stapeliads-research-explorer-', '')}). The old data was left untouched.`);
    } catch (err) {
      showNotice(`Could not copy earlier data: ${err.message}`);
    }
  }

  function updateConnectionStatus() {
    const online = navigator.onLine;
    $('connection').textContent = online ? '' : 'Offline';
    $('connDot').classList.toggle('offline', !online);
    document.querySelector('.topbar .status').classList.toggle('is-online', online);
  }

  async function checkBackupReminder() {
    if (CFG.demo) return;
    if (!state.plants.some((p) => isPot(p) && !String(p.id).startsWith('demo-'))) return;
    if (state.backupDir && (await loadMeta('autoBackupDay', '')) === todayISO()) return;   // the folder already has today's backup
    const every = Number(await loadMeta('backupEvery', 1));
    if (!every) return;
    const lastBackup = await loadMeta('lastBackupAt', 0);
    const snoozed = await loadMeta('backupSnoozedAt', 0);
    const now = Date.now();
    const lastDay = lastBackup ? localISO(new Date(lastBackup)) : '';
    const due = !lastBackup || (every === 1 ? lastDay !== todayISO() : now - lastBackup > every * 86400000);
    if (due && (!snoozed || now - snoozed > Math.min(3, every) * 20 * 3600000)) {
      $('backupText').textContent = lastBackup
        ? L(every === 1 ? '💾 Save today’s backup, so your plants are safe if the phone is cleaned or the app is removed.' : `💾 It has been over ${every} days since your last backup.`,
          every === 1 ? '💾 Stoor vandag se rugsteun, sodat jou plante veilig is as die foon skoongemaak of die app verwyder word.' : `💾 Dit is meer as ${every} dae sedert jou laaste rugsteun.`)
        : L('💾 You haven’t made a backup of your plants yet. Tap Back up now to keep a copy safe.', '💾 Jy het nog nie ’n rugsteun van jou plante gemaak nie. Tik Rugsteun nou om ’n kopie veilig te hou.');
      $('backupBanner').classList.remove('hidden');
    }
  }

  // ---------- v1.7.8: automatic daily backup into a folder (Chrome on Android and PC) ----------
  const LIC_COPY_KEY = 'stapeliad-licence-copy';
  const AB_SUB = 'Stapeliad backups';
  const AB_FILE = /^stapeliad-(collector-)?backup-\d{4}-\d{2}-\d{2}\.(json|txt)$/;
  const folderSupported = () => typeof window.showDirectoryPicker === 'function' && window.isSecureContext !== false;
  let abBusy = false;
  let abSavedAt = 0;

  async function askToKeepData() {
    try {
      if (!navigator.storage || !navigator.storage.persist) { state.persisted = null; return; }
      state.persisted = (await navigator.storage.persisted()) || (await navigator.storage.persist());
    } catch (_) { state.persisted = null; }
    renderAutoBackup();
  }

  async function abPermission(h, ask) {
    try {
      const q = await h.queryPermission({ mode: 'readwrite' });
      if (q === 'granted') return true;
      if (!ask) return false;
      return (await h.requestPermission({ mode: 'readwrite' })) === 'granted';
    } catch (_) { return false; }
  }
  async function abWrite(h, ask) {
    if (!h || abBusy) return false;
    if (!(await abPermission(h, ask))) { state.abNeedsTap = true; renderAutoBackup(); return false; }
    abBusy = true;
    try {
      const fh = await h.getFileHandle(`stapeliad-backup-${todayISO()}.json`, { create: true });
      const w = await fh.createWritable();
      await w.write(JSON.stringify(backupPayload()));
      await w.close();
      abSavedAt = Date.now();
      state.abNeedsTap = false;
      state.abError = '';
      await saveMeta('autoBackupDay', todayISO());
      await saveMeta('autoBackupAt', abSavedAt);
      await backupDone();
      abPrune(h);
      return true;
    } catch (err) {
      state.abError = (err && (err.message || err.name)) || 'unknown';
      return false;
    } finally {
      abBusy = false;
      renderAutoBackup();
    }
  }
  async function abPrune(h) {
    try {
      const names = [];
      for await (const [n, e] of h.entries()) if (e.kind === 'file' && /^stapeliad-backup-\d{4}-\d{2}-\d{2}\.json$/.test(n)) names.push(n);
      names.sort().reverse().slice(7).forEach((n) => { h.removeEntry(n).catch(() => {}); });
    } catch (_) { /* keeping extra old files is fine */ }
  }
  async function abSetup() {
    if (!folderSupported()) return;
    let dir;
    try { dir = await window.showDirectoryPicker({ id: 'stapeliad-backups', mode: 'readwrite', startIn: 'documents' }); }
    catch (err) {
      if (err && err.name === 'AbortError') return;
      showNotice(L(`This phone did not allow a backup folder (${err.message || err.name}). Use 💾 Back up now instead: the app will remind you each day.`, `Hierdie foon het nie ’n rugsteunvouer toegelaat nie (${err.message || err.name}). Gebruik eerder 💾 Rugsteun nou: die app sal jou elke dag herinner.`), true);
      return;
    }
    let target = dir;
    if (dir.name !== AB_SUB) { try { target = await dir.getDirectoryHandle(AB_SUB, { create: true }); } catch (_) { target = dir; } }
    state.backupDir = target;
    const ok = await abWrite(target, true);
    if (ok) {
      try { await saveMeta('backupDir', target); } catch (_) { /* this browser can't remember folders */ }
      showNotice(L(`✅ Automatic backups are on. Each day a backup is saved in “${target === dir ? dir.name : `${dir.name} › ${AB_SUB}`}”. The last 7 days are kept.`, `✅ Outomatiese rugsteun is aan. Elke dag word ’n rugsteun in “${target === dir ? dir.name : `${dir.name} › ${AB_SUB}`}” gestoor. Die laaste 7 dae word gehou.`));
    } else {
      state.backupDir = null;
      showNotice(L(`The backup could not be saved in that folder (${state.abError || 'no permission'}). Try another folder, or use 💾 Back up now.`, `Die rugsteun kon nie in daardie vouer gestoor word nie (${state.abError || 'geen toestemming'}). Probeer ’n ander vouer, of gebruik 💾 Rugsteun nou.`), true);
    }
    renderAutoBackup();
  }
  async function abDaily() {
    if (CFG.demo || !state.backupDir) return;
    if (!state.plants.some((p) => !String(p.id).startsWith('demo-'))) return;
    if ((await loadMeta('autoBackupDay', '')) === todayISO()) return;
    const ok = await abWrite(state.backupDir, false);
    if (!ok && !state.abNeedsTap) { $('backupBanner').classList.remove('hidden'); $('backupText').textContent = L(`💾 Today’s automatic backup could not be saved (${state.abError}). Tap Back up now.`, `💾 Vandag se outomatiese rugsteun kon nie gestoor word nie (${state.abError}). Tik Rugsteun nou.`); }
  }
  // Find the newest backup in a folder the collector picks (it may be Documents or the “Stapeliad backups” folder itself).
  async function newestBackupIn(dir) {
    const found = [];
    const look = async (h, depth) => {
      for await (const [n, e] of h.entries()) {
        if (e.kind === 'file' && AB_FILE.test(n)) found.push({ n, e });
        else if (e.kind === 'directory' && depth === 0 && n === AB_SUB) await look(e, 1);
      }
    };
    await look(dir, 0);
    if (!found.length) return null;
    const day = (n) => n.match(/\d{4}-\d{2}-\d{2}/)[0];
    found.sort((a, b) => day(b.n).localeCompare(day(a.n)) || b.n.localeCompare(a.n));
    return found[0].e.getFile();
  }
  async function restoreFromFolder() {
    if (!folderSupported()) { const f = await pickBackupFile(); if (f) { const r = await restoreFromFile(f); if (r) openMove('done', r); } return; }
    let dir;
    try { dir = await window.showDirectoryPicker({ id: 'stapeliad-backups', mode: 'readwrite', startIn: 'documents' }); }
    catch (err) {
      if (err && err.name === 'AbortError') return;
      const f = await pickBackupFile(); if (f) { const r = await restoreFromFile(f); if (r) openMove('done', r); } return;
    }
    let file = null;
    try { file = await newestBackupIn(dir); } catch (_) { file = null; }
    if (!file) {
      showNotice(L(`No Stapeliad backup was found in “${dir.name}”. Choose the “${AB_SUB}” folder (usually in Documents), or tap ↺ Restore from a backup to pick the file yourself.`, `Geen Stapeliad-rugsteun is in “${dir.name}” gevind nie. Kies die “${AB_SUB}”-vouer (gewoonlik in Documents), of tik ↺ Herstel van ’n rugsteun om self die lêer te kies.`), true);
      return;
    }
    const res = await restoreFromFile(file);
    if (!res) return;
    // keep using the same folder for the daily backups
    let target = dir;
    if (dir.name !== AB_SUB) { try { target = await dir.getDirectoryHandle(AB_SUB, { create: false }); } catch (_) { target = dir; } }
    state.backupDir = target;
    try { await saveMeta('backupDir', target); } catch (_) { /* ignore */ }
    askToKeepData();
    renderAutoBackup();
    openMove('done', res);
  }
  function fillWhatsNew() {
    const rows = [
      ['📷', L('<strong>Add a plant</strong> now starts with the photo. The button says <b>✅ Save plant</b>. “Status” is now <b>Where is this plant?</b>, a bit lower down.', '<strong>Voeg ’n plant by</strong> begin nou met die foto. Die knoppie sê <b>✅ Stoor plant</b>. “Status” is nou <b>Waar is hierdie plant?</b>, ’n bietjie laer af.')],
      ['💾', L('<strong>Backups:</strong> use <b>Save a safe copy</b> and <b>Get my plants back</b>. The old buttons are under <b>More backup options</b>.', '<strong>Rugsteun:</strong> gebruik <b>Stoor ’n veilige kopie</b> en <b>Kry my plante terug</b>. Die ou knoppies is onder <b>Meer rugsteunopsies</b>.')],
      ['🧰', L('<strong>Excel and Word lists, plants for sale and help</strong> are under <b>More tools</b>.', '<strong>Excel- en Word-lyste, plante te koop en hulp</strong> is onder <b>Meer gereedskap</b>.')],
      ['⚙️', L('<strong>Show advanced features</strong> is now just under <b>My plants</b>. <b>A+</b> at the top makes the text bigger.', '<strong>Wys gevorderde funksies</strong> is nou net onder <b>My plante</b>. <b>A+</b> bo-aan maak die teks groter.')]
    ];
    $('whatsNewBody').innerHTML = `<p class="gd-lead">${L('Your plants, photos and licence are all still here. A few things have a new place:', 'Jou plante, foto’s en lisensie is almal nog hier. ’n Paar dinge het ’n nuwe plek:')}</p><ul class="wn-list">${rows.map(([i, t]) => `<li><span>${i}</span><span>${t}</span></li>`).join('')}</ul>`;
  }
  function renderAutoBackup() {
    const box = $('autoBackupBox');
    if (!box) return;
    const sup = folderSupported();
    const on = Boolean(state.backupDir);
    $('autoBackupSetup').classList.toggle('hidden', !sup || on);
    $('autoBackupNow').classList.toggle('hidden', !on);
    $('autoBackupOff').classList.toggle('hidden', !on);
    $('restoreFolder').classList.toggle('hidden', !sup);
    const st = $('autoBackupState');
    st.classList.remove('ok', 'warn');
    if (!sup) {
      st.textContent = L('This phone or browser can’t save backups to a folder by itself (for example iPhone or Samsung Internet). The app reminds you to tap 💾 Back up now.', 'Hierdie foon of blaaier kan nie self rugsteun in ’n vouer stoor nie (byvoorbeeld iPhone of Samsung Internet). Die app herinner jou om 💾 Rugsteun nou te tik.');
    } else if (!on) {
      st.textContent = L('Choose a folder once (for example Documents). The app makes its own “Stapeliad backups” folder there and saves a backup every day. That folder stays even if the app is removed.', 'Kies een keer ’n vouer (byvoorbeeld Documents). Die app maak self ’n “Stapeliad backups”-vouer daar en stoor elke dag ’n rugsteun. Daardie vouer bly selfs as die app verwyder word.');
    } else if (state.abNeedsTap) {
      st.textContent = L('📁 The phone wants your OK before saving today’s backup. Tap “Save a backup now”.', '📁 Die foon wil jou toestemming hê voordat vandag se rugsteun gestoor word. Tik “Stoor nou ’n rugsteun”.');
      st.classList.add('warn');
    } else if (state.abError) {
      st.textContent = L(`⚠ The last automatic backup failed (${state.abError}). Tap “Save a backup now” or use 💾 Back up now.`, `⚠ Die laaste outomatiese rugsteun het misluk (${state.abError}). Tik “Stoor nou ’n rugsteun” of gebruik 💾 Rugsteun nou.`);
      st.classList.add('warn');
    } else {
      st.textContent = L(`✅ On: a backup is saved each day in the folder “${state.backupDir.name}”. The last 7 days are kept.`, `✅ Aan: elke dag word ’n rugsteun in die vouer “${state.backupDir.name}” gestoor. Die laaste 7 dae word gehou.`);
      st.classList.add('ok');
    }
    $('abBar').classList.toggle('hidden', !(on && state.abNeedsTap));
    const pr = $('persistState');
    pr.classList.toggle('hidden', state.persisted == null);
    pr.textContent = state.persisted
      ? L('🛡 This phone has agreed to keep the app’s data safe from automatic clean-ups.', '🛡 Hierdie foon het ingestem om die app se data teen outomatiese skoonmaak te beskerm.')
      : L('⚠ This phone has not agreed to protect the app’s data yet. Installing the app (Add to Home screen) and making backups helps.', '⚠ Hierdie foon het nog nie ingestem om die app se data te beskerm nie. Om die app te installeer (Voeg by tuisskerm) en rugsteun te maak help.');
    const rf = $('restoreFirst');
    if (rf) rf.classList.toggle('hidden', CFG.demo || state.plants.some((p) => !String(p.id).startsWith('demo-')));
  }

  async function registerSW() {
    if (!('serviceWorker' in navigator)) return;
    if (!location.protocol.startsWith('http')) return;
    try {
      const reg = await navigator.serviceWorker.register('./sw.js');
      if (reg.waiting) {
        state.waitingSw = reg.waiting;
        $('updateBar').classList.remove('hidden');
      }
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        if (!nw) return;
        nw.addEventListener('statechange', () => {
          if (nw.state === 'installed' && navigator.serviceWorker.controller) {
            state.waitingSw = nw;
            $('updateBar').classList.remove('hidden');
          }
        });
      });
      // Reload only when an existing version is replaced, not on the very first visit.
      const hadController = Boolean(navigator.serviceWorker.controller);
      navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) window.location.reload(); });
    } catch (_) {
      // Service worker registration is optional on local file contexts
    }
  }

  async function requestPersistentStorage() {
    try {
      if (navigator.storage?.persisted) {
        state.persisted = await navigator.storage.persisted();
        if (!state.persisted && navigator.storage.persist) state.persisted = await navigator.storage.persist();
      }
    } catch (_) {
      state.persisted = false;
    }
  }

  async function init() {
    $('brandName').textContent = CFG.brandName || 'STAPELIAD COLLECTOR';
    $('brandTag').textContent = CFG.brandTag || 'MY STAPELIAD COLLECTION';
    $('footerName').textContent = CFG.footerName || 'Stapeliad Collector v2.2';
    $('footerNote').textContent = CFG.footerNote || 'Offline-first IndexedDB';

    updateConnectionStatus();
    try {
      state.db = await openDB();
    } catch (_) {
      state.db = null;
      state.memoryOnly = true;
    }

    const [plants, treatments, savedView, heroCollapsed, guideOpen, products, codeSeq, migrateDismissed, ownerName, advanced, welcomeDone, customNames, showSource, codeMax] = await Promise.all([
      dbGetAll('plants'),
      dbGetAll('treatments'),
      loadMeta('view', 'cards'),
      loadMeta('heroCollapsed', null),
      loadMeta('guideOpen', false),
      loadMeta('products', null),
      loadMeta('codeSeq', 0),
      loadMeta('migrateDismissed', false),
      loadMeta('ownerName', ''),
      loadMeta('advanced', false),
      loadMeta('welcomeDone', false),
      loadMeta('customNames', []),
      loadMeta('showSource', true),
      loadMeta('codeMax', {})
    ]);
    state.customNames = normalizeCustomNames(customNames);
    state.showSource = showSource !== false;
    $('showSource').checked = state.showSource;

    state.plants = plants.map(normalizePlant);
    {
      const fixed = state.plants.filter((p) => repairedNames.has(p));
      if (fixed.length) {
        await dbPutMany('plants', fixed);
        const named = fixed.filter((p) => !p.unnamed).length;
        setTimeout(() => showNotice(L(
          `Fixed ${fixed.length} plant name${fixed.length === 1 ? '' : 's'} that showed a code instead of the species.${fixed.length - named ? ` ${fixed.length - named} could not be worked out and are under “Not yet named”.` : ''}`,
          `${fixed.length} plantnaam${fixed.length === 1 ? '' : 'e'} wat ’n kode in plaas van die spesie gewys het, is reggemaak.${fixed.length - named ? ` ${fixed.length - named} kon nie uitgewerk word nie en is onder “Nog nie benoem nie”.` : ''}`)), 1500);
      }
    }
    state.treatments = treatments.map(normalizeTreatment);
    // v1.3: only the collector's own products. Starter entries from v1.2 (ids starting "p-") are dropped.
    state.products = (Array.isArray(products) ? products : []).filter((p) => !String(p.id || '').startsWith('p-')).map(normalizeProduct);
    state.codeSeq = Number(codeSeq) || 0;
    state.codeMax = codeMax && typeof codeMax === 'object' ? codeMax : {};
    state.ownerName = String(ownerName || '');
    state.advanced = Boolean(advanced);
    state.welcomeDone = Boolean(welcomeDone);
    applyMode();
    renderOwner();
    state.view = savedView === 'list' ? 'list' : 'cards';
    $('viewCards').classList.toggle('active', state.view === 'cards');
    $('viewList').classList.toggle('active', state.view === 'list');

    // Cover starts collapsed on phones so the collection is reachable without scrolling past it.
    const collapseHero = heroCollapsed === true;
    if (collapseHero) {
      $('heroCover').classList.add('collapsed');
      $('toggleHero').textContent = 'Show cover';
      $('toggleHero').setAttribute('aria-expanded', 'false');
    }
    if (guideOpen) $('guideDrawer').open = true;

    if (!state.plants.some(isPot) && state.plants.some((p) => p.status === 'reference')) {
      $('statusFilter').value = 'reference';
    }

    wireEvents();
    document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('[data-open-terms]')) openTerms(); });
    ['closeTerms', 'closeTerms2'].forEach((id) => $(id).addEventListener('click', () => $('termsDialog').close()));
    if (CFG.demoCopy) {
      const saved = await loadMeta('license', null);
      let savedCode = typeof saved === 'string' ? saved : saved && saved.code;
      // v1.7.8: second copy of the licence, in case only the app's database was cleared
      let fromCopy = false;
      if (!savedCode) { try { savedCode = localStorage.getItem(LIC_COPY_KEY) || ''; fromCopy = Boolean(savedCode); } catch (_) { /* ignore */ } }
      if (savedCode) {
        const lic = await verifyUnlockCode(savedCode);
        if (lic) {
          state.license = { name: lic.name, code: lic.code, at: (saved && saved.at) || '' };
          if (fromCopy) await saveMeta('license', state.license);
          try { localStorage.setItem(LIC_COPY_KEY, lic.code); } catch (_) { /* ignore */ }
        }
      }
      wireLicence();
    }
    if (CFG.demo) {
      $('demoBar').classList.remove('hidden');
      $('demoReset').addEventListener('click', async () => {
        await loadDemo();
        showToast('Demo collection reset to the original sample data.');
      });
      if (!state.plants.length) {
        await loadDemo();
      } else if (typeof window.buildDemoData === 'function') {
        // Remove sample plants that were taken out of newer demo versions (e.g. Huernia guttata).
        const current = new Set(window.buildDemoData().plants.map((p) => p.id));
        const outdated = state.plants.filter((p) => String(p.id).startsWith('demo-') && !current.has(p.id));
        for (const p of outdated) await dbDelete('plants', p.id);
        if (outdated.length) state.plants = state.plants.filter((p) => !outdated.includes(p));
      }
    }
    await requestPersistentStorage();
    refreshAll();
    renderLastBackup();
    if (CFG.demoCopy) await unlockFromLink();
    if (state.memoryOnly) showNotice('This browser is not allowing the app to store data, so changes last only until the page is closed.', true);
    try { state.backupDir = (await loadMeta('backupDir', null)) || null; } catch (_) { state.backupDir = null; }
    if (state.backupDir && typeof state.backupDir.queryPermission !== 'function') state.backupDir = null;
    $('backupEvery').value = String(await loadMeta('backupEvery', 1));
    abSavedAt = Number(await loadMeta('autoBackupAt', 0)) || 0;
    renderAutoBackup();
    askToKeepData();
    checkBrowser();
    // v2.0: show "What's new" once to people who already had plants
    {
      const seen = await loadMeta('whatsNewSeen', '');
      const has = state.plants.some((p) => !String(p.id).startsWith('demo-'));
      if (seen !== '2.0') {
        await saveMeta('whatsNewSeen', '2.0');
        if (has && !CFG.demo && !/[?&](getback|install|shared)=/.test(location.search)) setTimeout(() => { if (!document.querySelector('dialog[open]') && $('browserScreen').hidden) { fillWhatsNew(); $('whatsNewDialog').showModal(); } }, 900);
      }
    }
    await abDaily();
    await checkBackupReminder();
    if (!state.plants.length && !migrateDismissed && await legacyDbAvailable()) {
      $('migrateBar').classList.remove('hidden');
    }
    wireMove();
    wireFlowerAsk();
    wireNewName();
    wireInstallScreen();
    await checkSharedBackup();
    registerSW();
  }

  document.addEventListener('DOMContentLoaded', init);
})();

// ---------- collapsible resources ----------
document.addEventListener('click', (e) => {
  const btn = e.target.closest && e.target.closest('#resourcesToggle');
  if (!btn) return;
  const panel = document.getElementById('resourcesPanel');
  const open = btn.getAttribute('aria-expanded') !== 'true';
  btn.setAttribute('aria-expanded', String(open));
  panel.hidden = !open;
  if (open) panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
});

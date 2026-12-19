
// État, helpers et stockage local du CRM
window.CRM = {
  v: { 'core/store.js': 5 },
  pages: {},
  order: [],
  db: null,
  company: {},
  TIMBRE: 0,
  current: 'dashboard',
  detail: null,
  focus: null,
  cat: '',
  query: '',
  editing: null,
  formPage: null
};

CRM.$ = id => document.getElementById(id);
CRM.uid = () => 'id_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2,8);
CRM.today = new Date().toISOString().slice(0, 10);
CRM.ago = days => {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
};

CRM.fmt = n => (+n || 0).toLocaleString('fr-FR', {
  minimumFractionDigits: 3,
  maximumFractionDigits: 3
}) + ' DT';

CRM.sum = a => a.reduce((s, x) => s + (+x.total || 0), 0);

CRM.esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;'
}[c]));

CRM.label = x => [x.prenom, x.nom].filter(Boolean).join(' ');
CRM.name = (col, id) => {
  const r = CRM.db?.[col]?.find(x => x.id === id);
  return r ? CRM.label(r) || r.nom || '—' : '—';
};

CRM.calc = (lignes, tva = 0, timbre = 0) => {
  const ht = (lignes || []).reduce(
    (s, x) => s + (+x.qte || 0) * (+x.pu || 0), 0
  );
  const tv = ht * tva / 100;
  return { ht, tv, timbre, ttc: ht + tv + timbre };
};

CRM.stockState = p =>
  +p.stock <= 0 ? 'Rupture' :
  +p.stock <= (+p.seuil || CRM.LOW) ? 'Alerte' : 'OK';

// Images
CRM.PH = 'data:image/svg+xml;utf8,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200" fill="#f3f4fb"/><text x="100" y="120" font-size="70" text-anchor="middle">📦</text></svg>'
);

CRM.img = (src, cls = '', extra = '') =>
  `<img class="${cls}" ${extra} src="${CRM.esc(src || CRM.PH)}" onerror="this.onerror=null;this.src=CRM.PH">`;


// ----- CATALOGUE PRODUITS (code, désignation, prix, stock) -----
CRM.LOW = 5; // seuil d'alerte de stock commun à tous les produits
CRM.prodLabel = p => p ? `${p.ref || ''} — ${p.nom || ''}` : '—';
CRM.prodById = id => (CRM.db?.produits || []).find(x => x.id === id);
CRM._plDirty = true;

// Premier import : ajoute (ou met à jour) les produits du catalogue. Ne se relance pas ensuite.
CRM.ensureCatalog = () => {
  const cat = window.CRM_CATALOG;
  if (!Array.isArray(cat) || !CRM.db) return false;
  if (!Array.isArray(CRM.db.produits)) CRM.db.produits = [];
  const rows = CRM.db.produits;
  if (rows.some(p => String(p.id).startsWith('p_'))) return false;   // déjà importé
  const byRef = new Map(rows.map(p => [String(p.ref), p]));
  for (const [ref, nom, prix] of cat) {
    const old = byRef.get(ref);
    if (old) { old.nom = nom; old.prix = prix; continue; }
    rows.push({ id: 'p_' + ref, ref, nom, prix, stock: 0 });
  }
  CRM._plDirty = true;
  return true;
};

// Sélecteur de produit avec recherche (code ou désignation) : un champ texte + un champ caché contenant l'id
CRM._pidx = null;
CRM.prodFind = v => {
  v = String(v || '').trim();
  if (!v) return null;
  if (!CRM._pidx || CRM._plDirty || CRM._pidxN !== CRM.db.produits.length) {
    CRM._pidx = new Map();
    for (const p of CRM.db.produits) CRM._pidx.set(CRM.prodLabel(p), p);
    for (const p of CRM.db.produits) if (!CRM._pidx.has(String(p.ref))) CRM._pidx.set(String(p.ref), p);
    CRM._pidxN = CRM.db.produits.length;
  }
  return CRM._pidx.get(v) || null;
};
CRM.prodDatalist = () => {
  let dl = document.getElementById('prodlist');
  if (dl && !CRM._plDirty && dl.dataset.n === String(CRM.db.produits.length)) return;
  if (!dl) { dl = document.createElement('datalist'); dl.id = 'prodlist'; document.body.appendChild(dl); }
  dl.innerHTML = CRM.db.produits.map(p => `<option value="${CRM.esc(CRM.prodLabel(p))}"></option>`).join('');
  dl.dataset.n = String(CRM.db.produits.length);
  CRM._plDirty = false;
};
CRM.prodInput = (id, cls = '', onpick = '') => {
  CRM.prodDatalist();
  const p = id ? CRM.prodById(id) : null;
  return `<input type="text" class="prod-search" list="prodlist" required autocomplete="off" placeholder="Code ou nom du produit…" value="${CRM.esc(p ? CRM.prodLabel(p) : '')}" oninput="CRM.prodResolve(this);${onpick}"><input type="hidden" class="${cls}" value="${CRM.esc(p ? p.id : '')}">`;
};
CRM.prodResolve = inp => {
  const p = CRM.prodFind(inp.value), h = inp.nextElementSibling;
  h.value = p ? p.id : '';
  inp.setCustomValidity(inp.value.trim() && !p ? 'Choisissez un produit de la liste (code ou désignation).' : '');
};

CRM.register = p => {
  CRM.pages[p.id] = p;
  if (!p.hidden) CRM.order.push(p.id);
};

// ----- STOCKAGE (serveur local + base SQLite) -----
// Toutes les pages modifient CRM.db puis appellent CRM.persist() / CRM.save().
// persist() envoie maintenant au serveur uniquement les enregistrements modifiés.
CRM.COLLECTIONS = ['categories', 'clients', 'fournisseurs', 'produits', 'mouvements', 'ventes', 'devis', 'documents', 'factures'];
CRM.emptyDB = () => Object.fromEntries(CRM.COLLECTIONS.map(c => [c, []]));

CRM.dev = false;       // mode développeur (données de démo + bouton de réinitialisation)
CRM._rev = 0;          // révision serveur connue
CRM._snap = {};        // dernier état confirmé par le serveur : col -> { map: id->json, order: [ids] }
CRM._snapMeta = '';
CRM._ver = 0;          // nombre de modifications demandées
CRM._savedVer = 0;     // dernière modification confirmée par le serveur
CRM._conflict = false;
CRM._timer = null;
CRM._retry = null;
CRM._chain = Promise.resolve();

// Bandeau d'état (erreurs d'enregistrement)
CRM.status = (msg) => {
  let el = document.getElementById('crm-status');
  if (!msg) { if (el) el.remove(); return; }
  if (!el) {
    el = document.createElement('div');
    el.id = 'crm-status';
    el.style.cssText = 'position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:9999;padding:10px 16px;border-radius:10px;color:#fff;background:#dc2626;font:14px sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.25);max-width:90vw';
    document.body.appendChild(el);
  }
  el.textContent = msg;
};

// Calcule ce qui a changé depuis le dernier état confirmé. Renvoie null s'il n'y a rien à envoyer.
CRM._diff = () => {
  const snap = CRM._snap || {}, next = {}, cols = {};
  let any = false;
  const names = new Set([...Object.keys(snap), ...Object.keys(CRM.db || {})]);

  for (const col of names) {
    const rows = Array.isArray(CRM.db && CRM.db[col]) ? CRM.db[col] : [];
    const prev = snap[col] || { map: new Map(), order: [] };
    const map = new Map(), order = [], upsert = [];

    for (const r of rows) {
      if (!r || typeof r !== 'object' || typeof r.id !== 'string' || !r.id) {
        throw new Error('Enregistrement invalide dans « ' + col + ' » (identifiant manquant).');
      }
      if (map.has(r.id)) throw new Error('Identifiant en double dans « ' + col + ' » : ' + r.id);
      const j = JSON.stringify(r);
      map.set(r.id, j);
      order.push(r.id);
      if (prev.map.get(r.id) !== j) upsert.push(r);
    }

    next[col] = { map, order };
    const sameOrder = prev.order.length === order.length && prev.order.every((id, i) => id === order[i]);
    if (upsert.length || !sameOrder) { cols[col] = { order, upsert }; any = true; }
  }

  const meta = JSON.stringify([CRM.company || {}, +CRM.TIMBRE || 0]);
  const metaChanged = meta !== CRM._snapMeta;
  if (!any && !metaChanged) return null;

  const payload = { rev: CRM._rev, collections: cols };
  if (metaChanged) { payload.company = CRM.company || {}; payload.TIMBRE = +CRM.TIMBRE || 0; }
  return { payload, next, meta };
};

CRM._doSave = async () => {
  if (CRM._conflict) return;
  const ver = CRM._ver;
  let built;
  try {
    built = CRM._diff();
  } catch (e) {
    CRM.status('⚠️ Données invalides, enregistrement impossible : ' + e.message);
    return;
  }
  if (!built) { CRM._savedVer = Math.max(CRM._savedVer, ver); return; }

  try {
    const body = JSON.stringify(built.payload);
    const res = await fetch('/api/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: body.length < 60000   // permet d'enregistrer même si l'onglet se ferme
    });

    if (res.status === 409) {
      CRM._conflict = true;
      CRM.status('⚠️ Les données ont été modifiées dans une autre fenêtre. Rechargez la page (F5) pour continuer.');
      return;
    }
    if (!res.ok) {
      let msg = 'erreur ' + res.status;
      try { msg = (await res.json()).error || msg; } catch (_) {}
      const err = new Error(msg);
      err.noRetry = res.status >= 400 && res.status < 500;
      throw err;
    }

    const out = await res.json();
    CRM._rev = out.rev;
    CRM._snap = built.next;
    CRM._snapMeta = built.meta;
    CRM._savedVer = Math.max(CRM._savedVer, ver);
    CRM.status('');
  } catch (e) {
    if (e.noRetry) {
      CRM.status('⚠️ Enregistrement refusé : ' + e.message);
    } else {
      CRM.status('⚠️ Enregistrement impossible (' + e.message + '). Nouvelle tentative…');
      clearTimeout(CRM._retry);
      CRM._retry = setTimeout(() => CRM._flush(), 3000);
    }
  }
};

// Les enregistrements sont envoyés l'un après l'autre (jamais deux requêtes en parallèle)
CRM._flush = () => (CRM._chain = CRM._chain.then(CRM._doSave, CRM._doSave));
CRM.saveNow = () => { clearTimeout(CRM._timer); CRM._timer = null; return CRM._flush(); };

CRM.persist = () => {
  CRM._ver++;
  if (!CRM._timer) CRM._timer = setTimeout(() => { CRM._timer = null; CRM._flush(); }, 120);
};

CRM._takeSnapshot = () => {
  CRM._snap = {};
  for (const col of Object.keys(CRM.db)) {
    const map = new Map(), order = [];
    for (const r of CRM.db[col]) { map.set(r.id, JSON.stringify(r)); order.push(r.id); }
    CRM._snap[col] = { map, order };
  }
  CRM._snapMeta = JSON.stringify([CRM.company || {}, +CRM.TIMBRE || 0]);
};

CRM.load = async () => {
  const res = await fetch('/api/state', { cache: 'no-store' });
  if (!res.ok) throw new Error('le serveur répond avec une erreur (' + res.status + ')');
  const s = await res.json();

  CRM._rev = s.rev;
  CRM.dev = !!s.dev;

  if (s.initialized) {
    CRM.db = s.db || {};
    for (const c of CRM.COLLECTIONS) if (!Array.isArray(CRM.db[c])) CRM.db[c] = [];
    CRM.company = s.company || {};
    CRM.TIMBRE = s.TIMBRE ?? 0;
    CRM._takeSnapshot();
    if (CRM.ensureCatalog()) { CRM.persist(); await CRM.saveNow(); }
    return;
  }

  // Premier lancement : base vide (ou données de démonstration en mode développeur)
  CRM.company = {};
  CRM.TIMBRE = 0;
  CRM.db = CRM.dev ? CRM.seed() : CRM.emptyDB();
  for (const c of CRM.COLLECTIONS) if (!Array.isArray(CRM.db[c])) CRM.db[c] = [];
  CRM.ensureCatalog();
  CRM._snap = {};
  CRM._snapMeta = '';
  CRM.persist();
  await CRM.saveNow();
  if (CRM._savedVer < CRM._ver) throw new Error("impossible d'initialiser la base de données");
};

CRM.save = CRM.persist;

CRM.create = (col, data) => {
  if (!Array.isArray(CRM.db[col])) {
    throw new Error('Collection inconnue : ' + col);
  }

  const record = {
    ...data,
    id: data.id || CRM.uid()
  };

  CRM.db[col].push(record);
  if (col === 'produits') CRM._plDirty = true;
  CRM.persist();
};

CRM.update = (col, id, data) => {
  const rows = CRM.db[col];
  const index = rows?.findIndex(x => x.id === id);

  if (index === undefined || index < 0) {
    throw new Error('Élément introuvable.');
  }

  rows[index] = { ...rows[index], ...data, id };
  if (col === 'produits') CRM._plDirty = true;
  CRM.persist();
};

CRM.remove = (col, id) => {
  const rows = CRM.db[col];
  const index = rows?.findIndex(x => x.id === id);

  if (index === undefined || index < 0) {
    throw new Error('Élément introuvable.');
  }

  rows.splice(index, 1);
  if (col === 'produits') CRM._plDirty = true;
  CRM.persist();
};

CRM.resetDB = () => {
  CRM.company = {};
  CRM.TIMBRE = 0;
  CRM.db = CRM.seed();
  if (!Array.isArray(CRM.db.documents)) CRM.db.documents = [];
  CRM.ensureCatalog();
  CRM._plDirty = true;
  CRM.persist();
};

CRM.refresh = async () => {
  CRM.persist();
  CRM.render();
};

// Exécuter une action locale puis actualiser l'affichage
CRM.run = async f => {
  try {
    await f();
    await CRM.refresh();
    return true;
  } catch (e) {
    alert(e.message);
    return false;
  }
};

// Avertit si des modifications ne sont pas encore enregistrées à la fermeture de l'onglet
window.addEventListener('beforeunload', e => {
  if (!CRM._conflict && CRM._ver > CRM._savedVer) {
    e.preventDefault();
    e.returnValue = '';
  }
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && CRM._ver > CRM._savedVer) CRM.saveNow();
});

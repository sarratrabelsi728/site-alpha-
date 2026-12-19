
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

// ----- STOCKAGE LOCAL -----
CRM.STORAGE_KEY = 'crm0_data_v1';

CRM.persist = () => {
  localStorage.setItem(CRM.STORAGE_KEY, JSON.stringify({
    db: CRM.db,
    company: CRM.company,
    TIMBRE: CRM.TIMBRE
  }));
};

CRM.load = async () => {
  const saved = localStorage.getItem(CRM.STORAGE_KEY);

  if (saved) {
    try {
      const data = JSON.parse(saved);
      if (data.db) {
        CRM.db = data.db;
        CRM.db.documents = Array.isArray(CRM.db.documents) ? CRM.db.documents : [];
        CRM.company = data.company || {};
        CRM.TIMBRE = data.TIMBRE ?? 0;
        if (CRM.ensureCatalog()) CRM.persist();
        return;
      }
    } catch (e) {
      console.warn('Données locales invalides. Réinitialisation.', e);
    }
  }

  // Premier lancement : charger les données de démonstration
  CRM.company = {};
  CRM.TIMBRE = 0;
  CRM.db = CRM.seed();
  if (!Array.isArray(CRM.db.documents)) CRM.db.documents = [];
  CRM.ensureCatalog();
  CRM.persist();
};

CRM.save = CRM.persist;

CRM.create = (col, data) => {
  if (!Array.isArray(CRM.db[col])) {
    throw new Error('Collection inconnue : ' + col);
  }

  const record = {
    ...data,
    id: data.id || `${col}_${Date.now()}`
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

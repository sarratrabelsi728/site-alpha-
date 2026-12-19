// Logique métier ajoutée en v9 : tri alphabétique, stock d'alerte par produit, habitudes d'achat et rappels,
// coût de revient / marge, factures unifiées, nombre en lettres, signature enregistrée.
// Chargé APRÈS store.js : redéfinit quelques fonctions du noyau.

// ---------- Tri alphabétique (clients, produits, fournisseurs…) ----------
CRM.collator = new Intl.Collator('fr', { sensitivity: 'base', numeric: true });
CRM.cmp = (a, b) => CRM.collator.compare(String(a ?? ''), String(b ?? ''));
CRM.byName = (a, b) => CRM.cmp(CRM.label(a) || a.nom || '', CRM.label(b) || b.nom || '');
CRM.sorted = rows => [...(rows || [])].sort(CRM.byName);

// La liste de suggestion des produits est triée par désignation
CRM.prodDatalist = () => {
  let dl = document.getElementById('prodlist');
  if (dl && !CRM._plDirty && dl.dataset.n === String(CRM.db.produits.length)) return;
  if (!dl) { dl = document.createElement('datalist'); dl.id = 'prodlist'; document.body.appendChild(dl); }
  const rows = [...CRM.db.produits].sort((a, b) => CRM.cmp(a.nom, b.nom));
  dl.innerHTML = rows.map(p => `<option value="${CRM.esc(CRM.prodLabel(p))}"></option>`).join('');
  dl.dataset.n = String(CRM.db.produits.length);
  CRM._plDirty = false;
};

// ---------- Stock d'alerte (modifiable pour chaque produit) ----------
CRM.hasSeuil = p => p.seuil !== null && p.seuil !== undefined && p.seuil !== '' && !isNaN(+p.seuil);
CRM.seuilOf = p => CRM.hasSeuil(p) ? +p.seuil : CRM.LOW;
CRM.stockState = p =>
  +p.stock <= 0 ? 'Rupture' :
  +p.stock <= CRM.seuilOf(p) ? 'Alerte' : 'OK';

// Produits « suivis » : au moins un mouvement, du stock, ou un seuil défini (évite 9 000 fausses ruptures)
CRM.trackedIds = () => new Set((CRM.db.mouvements || []).map(m => m.produit));
CRM.alertProducts = () => {
  const moved = CRM.trackedIds();
  return CRM.db.produits
    .filter(p => (moved.has(p.id) || +p.stock > 0 || CRM.hasSeuil(p)) && CRM.stockState(p) !== 'OK')
    .sort((a, b) => ((+a.stock > 0) - (+b.stock > 0)) || CRM.cmp(a.nom, b.nom));
};
CRM.setSeuil = (id, v) => {
  const p = CRM.prodById(id); if (!p) return;
  v = String(v).trim();
  CRM.update('produits', id, { seuil: v === '' ? null : Math.max(0, +v || 0) });
  CRM.render();
};

// ---------- Coût de revient (CUMP) et marge ----------
CRM.cumpOf = p => Number(p?.cump ?? p?.prixAchat ?? 0) || 0;
CRM.margeOf = p => {
  const c = CRM.cumpOf(p), pv = +p.prix || 0;
  return c > 0 ? { m: pv - c, pct: pv > 0 ? (pv - c) / pv * 100 : 0 } : null;
};
CRM.pct = n => (n || 0).toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' %';

// Ventes : coût de revient d'une vente (enregistré à la facturation, sinon estimé avec le CUMP actuel)
CRM.venteCout = v => v.cout != null ? +v.cout : (+v.qte || 0) * CRM.cumpOf(CRM.prodById(v.produit));

// ---------- Factures unifiées (anciennes factures + nouveaux documents « Facture client ») ----------
CRM.allInvoices = () => {
  const out = (CRM.db.factures || []).map(f => ({ ...f }));
  for (const d of CRM.db.documents || []) {
    if (d.type !== 'facture' || d.status !== 'Validé') continue;
    const due = new Date(d.date + 'T00:00:00'); due.setDate(due.getDate() + 30);
    out.push({
      id: d.id, num: d.num, date: d.date, client: d.partyId, total: +d.totalTTC || 0,
      statut: d.paye ? 'Payée' : (due.toISOString().slice(0, 10) < CRM.today ? 'En retard' : 'En attente')
    });
  }
  return out;
};
CRM.markDocPaid = id => {
  const d = CRM.db.documents.find(x => x.id === id); if (!d) return;
  d.paye = true; d.payeLe = CRM.today; CRM.persist(); CRM.render();
};

// ---------- Habitudes d'achat et rappels de commande ----------
const DAY = 864e5;
const toDay = s => Math.round(Date.parse(String(s).slice(0, 10) + 'T00:00:00Z') / DAY);
const fromDay = n => new Date(n * DAY).toISOString().slice(0, 10);
const median = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
CRM.daysUntil = iso => toDay(iso) - toDay(CRM.today);

// Rythme : « Quotidien », « Tous les 3 jours », « Hebdomadaire »…
CRM.rythme = n =>
  n <= 1.5 ? 'Quotidien' :
  n >= 6 && n <= 8 ? 'Hebdomadaire' :
  n >= 13 && n <= 16 ? 'Tous les 15 jours' :
  n >= 28 && n <= 32 ? 'Mensuel' :
  'Tous les ' + Math.round(n) + ' jours';

CRM.MIN_ORDERS = 3;          // nombre minimal de commandes pour parler d'habitude
CRM.MAX_INTERVAL = 45;       // au-delà, ce n'est plus une consommation régulière

// jours distincts de commande -> { days:[...], interval, next, last }
function habitOf(dates) {
  const days = [...new Set(dates.map(toDay))].sort((a, b) => a - b);
  if (days.length < CRM.MIN_ORDERS) return null;
  const gaps = days.slice(1).map((d, i) => d - days[i]);
  const interval = Math.max(1, median(gaps));
  if (interval > CRM.MAX_INTERVAL) return null;
  const last = days[days.length - 1];
  return { n: days.length, interval, last: fromDay(last), next: fromDay(last + Math.round(interval)) };
}

// Habitudes par client et par produit (avec quantité habituelle)
CRM.habits = () => {
  const by = new Map();
  for (const v of CRM.db.ventes || []) {
    if (!(+v.qte > 0) || !v.client || !v.produit || !v.date) continue;
    const k = v.client + '|' + v.produit;
    if (!by.has(k)) by.set(k, { client: v.client, produit: v.produit, rows: [] });
    by.get(k).rows.push(v);
  }
  const out = [];
  for (const g of by.values()) {
    const h = habitOf(g.rows.map(r => r.date));
    if (!h) continue;
    const qte = g.rows.reduce((s, r) => s + (+r.qte || 0), 0) / h.n;
    const delta = CRM.daysUntil(h.next);
    // un client qui n'a pas commandé depuis très longtemps n'est plus considéré comme régulier
    if (-delta > Math.max(14, 3 * h.interval)) continue;
    out.push({ ...h, client: g.client, produit: g.produit, qte, delta });
  }
  return out.sort((a, b) => a.delta - b.delta || CRM.cmp(CRM.name('clients', a.client), CRM.name('clients', b.client)));
};

CRM.reminderState = delta =>
  delta < 0 ? { k: 'late', label: delta === -1 ? 'En retard · 1 jour' : 'En retard · ' + (-delta) + ' jours', badge: 'En retard' } :
  delta === 0 ? { k: 'today', label: "Aujourd'hui", badge: 'Alerte' } :
  delta === 1 ? { k: 'tomorrow', label: 'Demain', badge: 'Alerte' } :
  delta <= 7 ? { k: 'week', label: 'Cette semaine · dans ' + delta + ' j', badge: 'En attente' } :
  { k: 'later', label: 'Dans ' + delta + ' jours', badge: 'OK' };

CRM.reminders = (maxDays = 7) => CRM.habits().filter(h => h.delta <= maxDays);

// Top clients : clients réguliers d'abord (selon l'habitude), classés par montant des 12 derniers mois
CRM.topClients = (limit = 5) => {
  const since = fromDay(toDay(CRM.today) - 365), by = new Map();
  for (const v of CRM.db.ventes || []) {
    if (!v.client || !v.date || v.date < since) continue;
    if (!by.has(v.client)) by.set(v.client, { client: v.client, total: 0, dates: [] });
    const g = by.get(v.client); g.total += +v.total || 0; if (+v.qte > 0) g.dates.push(v.date);
  }
  const rows = [...by.values()].filter(g => g.total > 0 && CRM.db.clients.some(c => c.id === g.client)).map(g => {
    const h = habitOf(g.dates);
    return { ...g, habit: h, nb: new Set(g.dates).size };
  });
  return rows.sort((a, b) => (!!b.habit - !!a.habit) || b.total - a.total).slice(0, limit);
};

// Fiche client : ses habitudes d'achat
CRM.clientHabitHTML = cid => {
  const hs = CRM.habits().filter(h => h.client === cid);
  if (!hs.length) return '';
  const rows = hs.map(h => {
    const p = CRM.prodById(h.produit), st = CRM.reminderState(h.delta);
    return `<tr><td><b>${CRM.esc(p ? p.nom : 'Produit supprimé')}</b><br><small style="color:var(--m)">${CRM.esc(p?.ref || '')}</small></td><td>${CRM.rythme(h.interval)}</td><td>${+h.qte.toFixed(2)}</td><td>${new Date(h.last).toLocaleDateString('fr-FR')}</td><td>${new Date(h.next).toLocaleDateString('fr-FR')}</td><td>${CRM.badge(st.badge).replace('</span>', ' · ' + CRM.esc(st.label) + '</span>')}</td></tr>`;
  }).join('');
  return `<div class="card" style="margin-top:18px"><h3>Habitudes d'achat</h3><div class="table-wrap"><table><tr><th>Produit</th><th>Rythme</th><th>Qté habituelle</th><th>Dernière commande</th><th>Prochaine prévue</th><th>Rappel</th></tr>${rows}</table></div></div>`;
};

// Rappel affiché à chaque ouverture du CRM
CRM.reminderToast = () => {
  if (!CRM.db) return;
  const r = CRM.reminders(7), t = r.filter(x => x.delta <= 1), late = r.filter(x => x.delta < 0).length;
  const alerts = CRM.alertProducts().length;
  const parts = [];
  if (t.length) parts.push(`<b>${t.length}</b> commande(s) client attendue(s) aujourd'hui/demain${late ? ` (dont ${late} en retard)` : ''}`);
  if (r.length - t.length) parts.push(`<b>${r.length - t.length}</b> cette semaine`);
  if (alerts) parts.push(`<b>${alerts}</b> produit(s) sous le stock d'alerte`);
  if (!parts.length) return;
  const el = document.createElement('div');
  el.id = 'crm-remind';
  el.style.cssText = 'position:fixed;right:18px;bottom:18px;z-index:9998;max-width:360px;background:#fff;border:1px solid #f1c27a;border-left:5px solid #f59e0b;border-radius:12px;padding:14px 16px;box-shadow:0 8px 30px rgba(0,0,0,.18);font:13.5px/1.5 sans-serif;color:#1f2937';
  el.innerHTML = `<div style="font-weight:700;margin-bottom:4px">🔔 Rappels du jour</div>${parts.join('<br>')}<div style="margin-top:10px;display:flex;gap:8px"><button class="btn sm" onclick="this.closest('#crm-remind').remove();CRM.go('rappels')">Voir</button><button class="btn ghost sm" onclick="this.closest('#crm-remind').remove()">Fermer</button></div>`;
  document.body.appendChild(el);
};

// ---------- Nombre en lettres (montant en dinars) ----------
CRM.nombreEnLettres = (n) => {
  const U = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix', 'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize', 'dix-sept', 'dix-huit', 'dix-neuf'];
  const T = ['', '', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante'];
  const lt100 = (n, fin) => {
    if (n < 20) return U[n];
    const d = Math.floor(n / 10), u = n % 10;
    if (d === 7 || d === 9) {
      const base = d === 7 ? 'soixante' : 'quatre-vingt', r = 10 + u;
      return d === 7 ? base + (u === 1 ? ' et ' : '-') + U[r] : base + '-' + U[r];
    }
    if (d === 8) return u === 0 ? 'quatre-vingt' + (fin ? 's' : '') : 'quatre-vingt-' + U[u];
    return T[d] + (u === 0 ? '' : (u === 1 ? ' et ' : '-') + U[u]);
  };
  const lt1000 = (n, fin) => {
    const c = Math.floor(n / 100), r = n % 100;
    let s = '';
    if (c) s = (c === 1 ? 'cent' : U[c] + ' cent') + (r === 0 && c > 1 && fin ? 's' : '');
    if (r) s += (s ? ' ' : '') + lt100(r, fin);
    return s;
  };
  const int = n => {
    if (n === 0) return 'zéro';
    const parts = [];
    const bn = Math.floor(n / 1e9), mn = Math.floor(n % 1e9 / 1e6), th = Math.floor(n % 1e6 / 1e3), r = n % 1e3;
    if (bn) parts.push(lt1000(bn, false) + ' milliard' + (bn > 1 ? 's' : ''));
    if (mn) parts.push(lt1000(mn, false) + ' million' + (mn > 1 ? 's' : ''));
    if (th) parts.push(th === 1 ? 'mille' : lt1000(th, false) + ' mille');
    if (r) parts.push(lt1000(r, true));
    return parts.join(' ');
  };
  return int(Math.floor(n));
};
// 325,500 -> « Trois cent vingt-cinq dinars et cinq cents millimes »
CRM.montantEnLettres = (x) => {
  x = Math.round((+x || 0) * 1000);
  const d = Math.floor(x / 1000), m = x % 1000;
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  let s = cap(CRM.nombreEnLettres(d)) + (d >= 1e6 && d % 1e6 === 0 ? ' de dinars' : d > 1 ? ' dinars' : ' dinar');
  if (m) s += ' et ' + CRM.nombreEnLettres(m) + (m > 1 ? ' millimes' : ' millime');
  return s;
};

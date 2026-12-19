// Runs the REAL front-end files (store.js, seed.js, ui.js, workflows.js...) in Node
// against a REAL running server.   usage: node tests/client_vs_server.js http://127.0.0.1:48999
const vm = require('vm'), fs = require('fs'), path = require('path'), assert = require('assert');
const BASE = process.argv[2];
const STATIC = path.join(__dirname, '..', 'static');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let requests = [];

function makeClient({ fetchImpl } = {}) {
  const els = {};
  const stubEl = () => new Proxy(function () {}, {
    get: (t, k) => (k === 'style' ? {} : k === 'querySelectorAll' ? () => [] : k === Symbol.toPrimitive ? () => '' : stubEl()),
    set: () => true, apply: () => stubEl(),
  });
  const document = {
    getElementById: id => els[id] || null,
    createElement: () => { const e = { style: {}, remove() { delete els[e.id]; }, set id(v) { this._id = v; els[v] = this; }, get id() { return this._id; } }; return e; },
    body: { appendChild: e => { els[e.id] = e; }, insertAdjacentHTML() {} },
    addEventListener() {}, querySelectorAll: () => [], querySelector: () => stubEl(),
    documentElement: {}, visibilityState: 'visible',
  };
  const wrapFetch = (u, o) => { requests.push(u); return (fetchImpl || fetch)(BASE + u, o); };
  const sandbox = {
    document, console, setTimeout, clearTimeout, fetch: wrapFetch, alert: m => { sandbox.__alerts.push(m); },
    addEventListener() {}, scrollTo() {}, print() {}, matchMedia: () => ({ matches: false }),
    FormData: class {}, FileReader: class {}, Intl, Date, Math, JSON, Object, Array, Map, Set, Promise, Error, String, Number, Proxy,
    __alerts: [], confirm: () => true, location: {}, navigator: {},
  };
  sandbox.window = sandbox;                 // in a browser, window IS the global object
  const ctx = vm.createContext(sandbox);
  const load = f => vm.runInContext(fs.readFileSync(path.join(STATIC, f), 'utf8'), ctx, { filename: f });
  load('js/core/store.js');
  ctx.CRM.render = () => {};           // no DOM rendering in this test
  return { ctx, CRM: ctx.CRM, els, load, status: () => (els['crm-status'] || {}).textContent || '' };
}

const serverState = async () => (await fetch(BASE + '/api/state')).json();
const wait = async (cond, ms = 4000) => { const t = Date.now(); while (!(await cond())) { if (Date.now() - t > ms) throw new Error('timeout'); await sleep(40); } };
const clone = x => JSON.parse(JSON.stringify(x));
const same = async (CRM, label) => {
  await CRM.saveNow(); await sleep(50);
  const s = await serverState();
  for (const c of Object.keys(CRM.db)) assert.deepStrictEqual(s.db[c] || [], clone(CRM.db[c]), label + ': collection ' + c + ' differs');
  assert.deepStrictEqual(s.company, clone(CRM.company), label + ': company differs');
  assert.strictEqual(s.TIMBRE, +CRM.TIMBRE || 0);
};
const ok = m => console.log('  ✓', m);

(async () => {
  const mode = process.argv[3] || 'dev';

  if (mode === 'prod') {
    console.log('PROD first run');
    const a = makeClient(); await a.CRM.load();
    assert.strictEqual(a.CRM.dev, false);
    for (const c of a.CRM.COLLECTIONS) assert.strictEqual(a.CRM.db[c].length, 0);
    assert.strictEqual((await serverState()).initialized, true); ok('empty database, initialised on the server (no demo data)');
    a.CRM.create('clients', { nom: 'Client réel', tel: '1' }); await same(a.CRM, 'prod create'); ok('create persisted');
    const b = makeClient(); await b.CRM.load();
    assert.strictEqual(b.CRM.db.clients.length, 1); assert.strictEqual(b.CRM.db.clients[0].nom, 'Client réel'); ok('fresh page load sees the data');
    return;
  }

  console.log('DEV first run (demo data)');
  const A = makeClient(); const CRM = A.CRM;
  ['js/core/products_data.js', 'js/core/seed.js', 'js/core/icons.js', 'js/core/ui.js', 'js/core/Doc.js', 'js/core/workflows.js'].forEach(A.load);
  CRM.render = () => {};
  await CRM.load();
  assert.strictEqual(CRM.dev, true); assert.ok(CRM.db.produits.length >= 3);
  await same(CRM, 'initial'); ok('seed data written to the server and identical to client memory');

  console.log('CRUD through the real CRM.create / update / remove');
  CRM.create('clients', { nom: 'Nouveau Client', societe: 'ACME', tel: '99' });
  CRM.update('produits', 'p_35133', { prix: 555, nom: 'Imprimante révisée' });
  CRM.remove('clients', 'c2');
  await same(CRM, 'crud'); ok('create + update + delete reach the database');
  assert.ok(CRM.db.clients.every(c => c.id.startsWith('id_') || ['c1', 'c3'].includes(c.id))); ok('new records get collision-proof ids');

  console.log('Debounce');
  requests = [];
  for (let i = 0; i < 50; i++) { CRM.update('produits', 'p_35134', { stock: i }); }
  await same(CRM, 'debounce');
  assert.ok(requests.filter(u => u === '/api/save').length <= 2, 'too many requests: ' + requests.length); ok('50 rapid edits => ' + requests.filter(u => u === '/api/save').length + ' request(s)');

  console.log('Only changed records are sent');
  let sent = null; const realFetch = fetch;
  const spy = makeClient({ fetchImpl: (u, o) => { if (o && o.body) sent = JSON.parse(o.body); return realFetch(u, o); } });
  await spy.CRM.load();
  spy.CRM.update('produits', 'p_35135', { prix: 1 }); await spy.CRM.saveNow();
  const cols = Object.keys(sent.collections);
  assert.deepStrictEqual(cols, ['produits']); assert.strictEqual(sent.collections.produits.upsert.length, 1); assert.strictEqual(sent.collections.produits.upsert[0].id, 'p_35135'); ok('editing 1 product sends exactly 1 record');
  assert.ok(!('company' in sent)); ok('unchanged company info is not re-sent');
  CRM._rev = spy.CRM._rev; CRM._snap = spy.CRM._snap; CRM.db = spy.CRM.db; CRM._takeSnapshot(); // resync A after spy's write
  CRM._rev = (await serverState()).rev;

  console.log('Real business workflow (workflows.js): receive stock, deliver it, invoice it');
  CRM.docFormType = null;
  const p = CRM.db.produits.find(x => x.id === 'p_35135'); const stock0 = p.stock;
  const mk = (type, qte, pu, extra = {}) => ({ id: CRM.uid(), type, num: CRM.docSequence(type), date: CRM.today, partyId: 'c1', partyName: 'x', tva: 19,
    lignes: [{ produit: 'p_35135', desc: p.nom, qte, pu }], totalHT: qte * pu, totalHTNet: qte * pu, totalTTC: qte * pu * 1.19, status: 'Brouillon', stockApplied: false, related: '', ...extra });
  const rec1 = mk('bl_fournisseur', 10, 80); rec1.partyId = 'f1'; CRM.db.documents.push(rec1); CRM.persist(); CRM.validateDocument(rec1.id);
  assert.strictEqual(p.stock, stock0 + 10, 'stock should increase');
  const bl = mk('bl_client', 4, 120); CRM.db.documents.push(bl); CRM.persist(); CRM.validateDocument(bl.id);
  assert.strictEqual(p.stock, stock0 + 6, 'stock should decrease'); assert.deepStrictEqual(ctxAlerts(A), []);
  const fa = mk('facture', 4, 120); CRM.db.documents.push(fa); CRM.persist(); CRM.validateDocument(fa.id);
  await same(CRM, 'workflow');
  const s = await serverState();
  assert.strictEqual(s.db.produits.find(x => x.id === 'p_35135').stock, stock0 + 6);
  assert.ok(s.db.mouvements.some(m => m.documentId === rec1.id && m.type === 'Entrée'));
  assert.ok(s.db.ventes.some(v => v.documentId === fa.id));
  assert.strictEqual(s.db.documents.find(d => d.id === bl.id).status, 'Validé');
  ok('receipt/delivery/invoice: stock, movements, sales history and document status all in the database');

  console.log('Reload from the database');
  const B = makeClient(); ['js/core/products_data.js','js/core/seed.js'].forEach(B.load); await B.CRM.load();
  assert.deepStrictEqual(clone(B.CRM.db), clone(CRM.db)); assert.strictEqual(B.CRM._rev, (await serverState()).rev); ok('a brand-new page load rebuilds exactly the same data');

  console.log('Two windows (conflict)');
  B.CRM.create('clients', { nom: 'From B' }); await B.CRM.saveNow();
  CRM.create('clients', { nom: 'From A (stale)' }); await CRM.saveNow(); await sleep(50);
  assert.strictEqual(CRM._conflict, true); assert.match(A.status(), /autre fenêtre/);
  const final = await serverState(); assert.ok(final.db.clients.some(c => c.nom === 'From B') && !final.db.clients.some(c => c.nom === 'From A (stale)'));
  ok('stale window is blocked with a visible message; the other window\'s data is preserved');

  console.log('Server down then back');
  const D = makeClient(); await D.CRM.load();
  let down = true; D.CRM.dummy = 0;
  const flaky = makeClient({ fetchImpl: (u, o) => (down && u.startsWith('') && o && o.method === 'POST' ? Promise.reject(new Error('fetch failed')) : fetch(u, o)) });
  await flaky.CRM.load();
  flaky.CRM.create('clients', { nom: 'Saved after outage' }); flaky.CRM.persist();
  await sleep(500);
  assert.match(flaky.status(), /Enregistrement impossible/); assert.ok(flaky.CRM._ver > flaky.CRM._savedVer); ok('outage => red banner, change kept in memory, retrying');
  down = false;
  await wait(async () => (await serverState()).db.clients.some(c => c.nom === 'Saved after outage'), 6000);
  await sleep(100); assert.strictEqual(flaky.status(), ''); ok('server back => change saved automatically, banner cleared');

  console.log('Validation');
  const E = makeClient(); await E.CRM.load();
  E.CRM.db.clients.push({ id: 'dup', nom: 'a' }, { id: 'dup', nom: 'b' }); E.CRM.persist(); await E.CRM.saveNow();
  assert.match(E.status(), /double/); ok('duplicate ids are caught with a clear message (no crash)');

  console.log('Dev reset');
  const F = makeClient(); F.load('js/core/products_data.js'); F.load('js/core/seed.js'); await F.CRM.load();
  F.CRM.resetDB(); await same(F.CRM, 'reset'); ok('reset replaces everything, database matches');

  console.log('\nALL CLIENT/SERVER CHECKS PASSED');
})().catch(e => { console.error('\n✗ FAILED:', e.stack || e); process.exit(1); });

function ctxAlerts(c) { return c.ctx.__alerts; }


CRM.register({
  id: 'stock',
  label: 'Stock',
  icon: '📊',
  custom: true,
  search: true,

  render() {
    const db = CRM.db;
    const all = db.produits;
    const q = (CRM.query || '').trim();
    const fl = CRM.stockFilter || 'all';
    const alertList = CRM.alertProducts();
    const alertIds = new Set(alertList.map(p => p.id));
    let base = fl === 'alert' ? alertList : fl === 'instock' ? all.filter(p => +p.stock > 0) : all;
    base = [...base].sort((a, b) => CRM.cmp(a.nom, b.nom));          // ordre alphabétique
    const shown = q ? base.filter(p => (String(p.ref) + ' ' + p.nom).toLowerCase().includes(q)) : base;
    const pg = CRM.paginate(shown);

    const getCump = p => Number(p.cump ?? p.prixAchat ?? 0);
    const stockValue = p => Number(p.stock || 0) * getCump(p);
    const totalValue = all.reduce((sum, p) => sum + stockValue(p), 0);
    const totalQty = all.reduce((sum, p) => sum + Number(p.stock || 0), 0);
    const alerts = alertList.filter(p => CRM.stockState(p) === 'Alerte').length;
    const ruptures = alertList.filter(p => CRM.stockState(p) === 'Rupture').length;
    const valued = all.filter(p => getCump(p) > 0);
    const totalValuedQty = valued.reduce((sum, p) => sum + Number(p.stock || 0), 0);
    const avgCump = totalValuedQty
      ? valued.reduce((sum, p) => sum + stockValue(p), 0) / totalValuedQty
      : 0;

    const rows = pg.rows.map(p => {
      const cump = getCump(p);
      const qty = Number(p.stock || 0);
      const value = stockValue(p);
      const state = CRM.stockState(p);
      const seuil = CRM.seuilOf(p);
      const width = Math.min(100, qty / (Math.max(seuil, 1) * 3) * 100);
      const mg = CRM.margeOf(p);

      return `
        <tr class="click" onclick="CRM.show('produits','${p.id}')">
          <td><b>${CRM.esc(p.ref)}</b></td>
          <td>${CRM.esc(p.nom)}</td>
          <td>${CRM.fmt(p.prix)}</td>
          <td><b>${qty}</b></td>
          <td onclick="event.stopPropagation()"><input type="number" min="0" step="1" value="${CRM.hasSeuil(p) ? seuil : ''}" placeholder="${CRM.LOW}" title="Stock d'alerte de ce produit (vide = ${CRM.LOW})" style="width:74px;padding:6px 8px" onchange="CRM.setSeuil('${p.id}',this.value)"></td>
          <td>
            ${cump > 0 ? `<b>${CRM.fmt(cump)}</b>` : '<span class="badge o">À renseigner</span>'}
          </td>
          <td><b>${cump > 0 ? CRM.fmt(value) : '—'}</b></td>
          <td>${mg ? `<b style="color:var(--${mg.m >= 0 ? 'ok' : 'ko'})">${CRM.fmt(mg.m)}</b><br><small style="color:var(--m)">${CRM.pct(mg.pct)}</small>` : '—'}</td>
          <td><div class="bar"><i style="width:${width}%"></i></div></td>
          <td>${CRM.badge(state)}</td>
          <td class="act">
            <button class="btn ghost sm" onclick="event.stopPropagation();CRM.openForm('mouvements',null,{produit:'${p.id}',type:'Entrée'})">
              + Entrée
            </button>
            <button class="btn ghost sm" onclick="event.stopPropagation();CRM.openForm('mouvements',null,{produit:'${p.id}',type:'Sortie'})">
              − Sortie
            </button>
          </td>
        </tr>`;
    }).join('');

    const movements = [...(db.mouvements || [])]
      .filter(m => !CRM.focus || m.produit === CRM.focus)
      .sort((a, b) => String(b.date).localeCompare(String(a.date)))
      .slice(0, 20);

    const movementRows = movements.map(m => {
      const p = db.produits.find(x => x.id === m.produit);
      return `
        <tr>
          <td>${m.date || '—'}</td>
          <td>${CRM.esc(p?.ref || '—')}</td>
          <td>${CRM.esc(p?.nom || 'Produit supprimé')}</td>
          <td>${CRM.badge(m.type)}</td>
          <td>${Number(m.qte || 0)}</td>
          <td>${m.prixUnitaire > 0 ? CRM.fmt(m.prixUnitaire) : '—'}</td>
          <td>${m.cumpApres > 0 ? CRM.fmt(m.cumpApres) : '—'}</td>
          <td>${CRM.esc(m.note || '')}</td>
        </tr>`;
    }).join('');

    return `
      <div class="workflow-hero achats">
        <div>
          <small>GESTION DES STOCKS</small>
          <h2>Stock & valorisation CUMP</h2>
          <p>Suivez les quantités disponibles, les coûts moyens et la valeur de votre inventaire.</p>
        </div>
        <div class="hero-icon">📦</div>
      </div>

      <div class="grid kpis">
        ${CRM.kpi('Valeur totale du stock', CRM.fmt(totalValue), {icon:'wallet', tone:'ok'})}
        ${CRM.kpi('Quantité totale', totalQty, {icon:'box'})}
        ${CRM.kpi('CUMP moyen pondéré', CRM.fmt(avgCump), {icon:'chart', tone:'pe'})}
        ${CRM.kpi('Références en alerte', alerts + ruptures, {icon:'alert', tone:'wa'})}
      </div>

      <div class="grid kpis">
        ${CRM.kpi('Références', all.length, {icon:'produits'})}
        ${CRM.kpi('En alerte', alerts, {icon:'alert', tone:'wa'})}
        ${CRM.kpi('En rupture', ruptures, {icon:'x', tone:'ko'})}
        ${CRM.kpi('CUMP manquant', all.filter(p => +p.stock > 0 && !getCump(p)).length, {icon:'info', tone:'wa'})}
      </div>

      <div class="card" style="margin-bottom:18px">
        <div class="section-heading">
          <div>
            <h3>État du stock</h3>
            <p>Le CUMP (coût de revient) est recalculé automatiquement à chaque réception fournisseur validée. Le stock d'alerte se règle produit par produit.</p>
          </div>
          <div style="display:flex;gap:10px;align-items:center">
            <select onchange="CRM.stockFilter=this.value;CRM.pg=0;CRM.render()" style="width:auto;padding:9px 34px 9px 12px">
              <option value="all" ${fl==='all'?'selected':''}>Tous les produits</option>
              <option value="alert" ${fl==='alert'?'selected':''}>Alertes et ruptures (${alertList.length})</option>
              <option value="instock" ${fl==='instock'?'selected':''}>En stock</option>
            </select>
            <button class="btn" onclick="CRM.openForm('mouvements',null,{type:'Entrée'})">+ Nouvelle entrée</button>
          </div>
        </div>

        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Code</th><th>Produit</th><th>Prix</th>
                <th>Quantité</th><th>Stock d'alerte</th><th>CUMP unitaire</th><th>Valeur du stock</th>
                <th>Marge unitaire</th><th>Niveau</th><th>État</th><th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${rows || '<tr><td colspan="12" class="empty">Aucun produit trouvé.</td></tr>'}
            </tbody>
          </table>
        </div>
        ${pg.html}
      </div>

      <div class="card">
        <div class="section-heading">
          <div>
            <h3>Historique des mouvements</h3>
            <p>Coût d'entrée et CUMP après chaque mouvement.</p>
          </div>
          ${CRM.focus ? `<button class="btn ghost sm" onclick="CRM.focus=null;CRM.render()">Tout afficher</button>` : ''}
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Date</th><th>Code</th><th>Produit</th><th>Type</th>
                <th>Quantité</th><th>Coût unitaire</th><th>CUMP après mouvement</th><th>Note</th>
              </tr>
            </thead>
            <tbody>
              ${movementRows || '<tr><td colspan="8" class="empty">Aucun mouvement enregistré.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card cump-explanation">
        <h3>Comment le CUMP est-il calculé ?</h3>
        <p>
          <b>Nouveau CUMP =</b>
          (Valeur du stock actuel + Valeur de la nouvelle entrée)
          ÷ Quantité totale après réception.
        </p>
        <p class="muted">
          Une sortie diminue la quantité et la valeur du stock au CUMP courant,
          sans modifier le coût moyen unitaire.
        </p>
      </div>`;
  }
});

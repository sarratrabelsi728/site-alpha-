CRM.register({id:'produits',label:'Produits',icon:'📦',
 cols:['ref','nom','prix','stock'],
 fields:[['ref','Code produit'],['nom','Désignation'],['prix','Prix de vente HT','number'],['stock','Stock','number'],
  ['cump','Coût d\'achat unitaire du stock actuel — CUMP (DT)','optNumber'],
  ['seuil','Stock d\'alerte (vide = 5 par défaut)','numNull','5']],
 defaults:()=>({stock:0,seuil:null}),
 sort:(a,b)=>CRM.cmp(a.nom,b.nom),
 cellRender:{stock:(v,r)=>CRM.badge(CRM.stockState(r)).replace('</span>',` · ${v}</span>`)},

 // Le stock saisi ici est tracé dans l'historique des mouvements (stock initial / ajustement)
 beforeSave(d,editing){
  d.ref=String(d.ref||'').trim();d.nom=String(d.nom||'').trim();
  if(!d.ref||!d.nom)throw new Error('Le code et la désignation sont obligatoires.');
  if(CRM.db.produits.some(x=>x.id!==editing&&String(x.ref)===d.ref))throw new Error('Ce code produit existe déjà.');
  if(!(d.prix>=0))throw new Error('Le prix doit être positif.');
  if(!(d.stock>=0))throw new Error('Le stock ne peut pas être négatif.');
  d.cump=Math.max(0,+d.cump||0);
  const old=editing?CRM.prodById(editing):null;
  if(!editing)d.id=CRM.uid();
  const before=old?Number(old.stock||0):0,diff=d.stock-before;
  if(diff!==0){
   const cump=Number(d.cump||old?.cump||old?.prixAchat||0);
   CRM.db.mouvements.push({id:CRM.uid(),date:CRM.today,produit:editing||d.id,type:diff>0?'Entrée':'Sortie',qte:Math.abs(diff),
    prixUnitaire:cump,cumpApres:cump,valeurApres:d.stock*cump,note:editing?'Ajustement depuis la fiche produit':'Stock initial'});
  }
 },

 // ----- fiche produit : liée au stock, aux mouvements, aux documents et aux ventes -----
 detail:r=>{
  const mv=(CRM.db.mouvements||[]).filter(m=>m.produit===r.id).sort((a,b)=>String(b.date).localeCompare(String(a.date)));
  const docs=(CRM.db.documents||[]).filter(d=>(d.lignes||[]).some(l=>l.produit===r.id)).sort((a,b)=>String(b.date).localeCompare(String(a.date)));
  const vt=(CRM.db.ventes||[]).filter(v=>v.produit===r.id).sort((a,b)=>String(b.date).localeCompare(String(a.date)));
  const th=(...h)=>'<tr>'+h.map(x=>`<th>${x}</th>`).join('')+'</tr>';
  const mvRows=mv.slice(0,50).map(m=>`<tr><td>${m.date||'—'}</td><td>${CRM.badge(m.type)}</td><td>${Number(m.qte||0)}</td><td>${m.prixUnitaire>0?CRM.fmt(m.prixUnitaire):'—'}</td><td>${CRM.esc(m.note||'')}</td></tr>`).join('');
  const docRows=docs.slice(0,50).map(d=>{
   const q=(d.lignes||[]).filter(l=>l.produit===r.id).reduce((s,l)=>s+(+l.qte||0),0),m=CRM.DOC_TYPES[d.type]||{};
   return `<tr class="click" onclick="CRM.go('documents');CRM.openDocument('${d.id}')"><td><b>${CRM.esc(d.num)}</b></td><td>${CRM.esc(m.short||d.type)}</td><td>${CRM.esc(d.partyName||'')}</td><td>${d.date||'—'}</td><td>${CRM.esc(d.status||'')}</td><td>${q}</td></tr>`}).join('');
  const vtRows=vt.slice(0,50).map(v=>`<tr><td>${v.date||'—'}</td><td>${CRM.esc(CRM.name('clients',v.client))}</td><td>${v.qte}</td><td>${CRM.fmt(v.total)}</td></tr>`).join('');
  const empty='<div class="empty">Aucune donnée</div>';
  return `
  <div class="card" style="margin-bottom:18px">
   <small style="color:var(--m)">Code produit : <b>${CRM.esc(r.ref)}</b></small>
   <h3 style="margin:8px 0 4px;font-size:22px">${CRM.esc(r.nom)}</h3>
   <div class="price">${CRM.fmt(r.prix)} <small style="font-size:13px;color:var(--m)">HT</small></div>
   <table class="kv"><tr><th>Stock</th><td><b>${Number(r.stock||0)}</b> ${CRM.badge(CRM.stockState(r))}</td></tr>
    <tr><th>Stock d'alerte</th><td>${CRM.seuilOf(r)}${CRM.hasSeuil(r)?'':' <small style="color:var(--m)">(par défaut)</small>'}</td></tr>
    <tr><th>Coût de revient (CUMP)</th><td>${CRM.cumpOf(r)>0?`<b>${CRM.fmt(CRM.cumpOf(r))}</b>`:'<span style="color:var(--m)">à renseigner</span>'}</td></tr>
    <tr><th>Marge unitaire</th><td>${CRM.margeOf(r)?`<b>${CRM.fmt(CRM.margeOf(r).m)}</b> · ${CRM.pct(CRM.margeOf(r).pct)}`:'—'}</td></tr>
    <tr><th>Valeur du stock</th><td>${CRM.cumpOf(r)>0?CRM.fmt(CRM.cumpOf(r)*Number(r.stock||0)):'—'}</td></tr></table>
   <div class="toolbar" style="margin-top:18px">
    <button class="btn" onclick="CRM.go('stock','${r.id}')">${CRM.ico('stock',16)} Voir dans Stock</button>
    <button class="btn ghost" onclick="CRM.openForm('produits','${r.id}')">${CRM.ico('edit',16)} Modifier</button></div>
  </div>
  <div class="card" style="margin-bottom:18px"><h3>Mouvements de stock</h3>${mvRows?`<table>${th('Date','Type','Quantité','Coût unitaire','Note')}${mvRows}</table>`:empty}</div>
  <div class="card" style="margin-bottom:18px"><h3>Documents (achats et ventes)</h3>${docRows?`<table>${th('N°','Type','Tiers','Date','Statut','Quantité')}${docRows}</table>`:empty}</div>
  <div class="card"><h3>Historique des ventes</h3>${vtRows?`<table>${th('Date','Client','Quantité','Total')}${vtRows}</table>`:empty}</div>`;
 }});

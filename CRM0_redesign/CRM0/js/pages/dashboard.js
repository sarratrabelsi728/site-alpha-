CRM.register({id:'dashboard',label:'Tableau de bord',icon:'📊',custom:true,render(){
 const {db,fmt,sum,ico,kpi}=CRM,C=CRM.COLORS;
 const inv=CRM.allInvoices(),paid=inv.filter(f=>f.statut==='Payée'),pend=inv.filter(f=>f.statut!=='Payée');
 // stock d'alerte : produits suivis ayant atteint ou dépassé leur seuil (réglable produit par produit)
 const low=CRM.alertProducts(),out=low.filter(p=>+p.stock<=0);

 // 12 derniers mois (clé locale AAAA-MM, sans décalage de fuseau)
 const now=new Date(),key=(y,m)=>`${y}-${String(m+1).padStart(2,'0')}`;
 const months=[...Array(12)].map((_,i)=>{const d=new Date(now.getFullYear(),now.getMonth()-11+i,1);
  return{k:key(d.getFullYear(),d.getMonth()),l:d.toLocaleDateString('fr-FR',{month:'short'}).replace('.',''),t:d.toLocaleDateString('fr-FR',{month:'long',year:'numeric'})}});
 const by=(rows,k)=>sum(rows.filter(r=>(r.date||'').startsWith(k)));
 const sales=months.map(m=>by(db.ventes,m.k)),cash=months.map(m=>by(paid,m.k));
 const cur=sales[11],prev=sales[10];
 const dv=prev>0?Math.round((cur-prev)/prev*100):null;
 const totInv=sum(inv),rate=totInv?Math.round(sum(paid)/totInv*100):0;
 // coût de revient et marge du mois (HT)
 const mv=db.ventes.filter(v=>(v.date||'').startsWith(months[11].k)),coutM=mv.reduce((s,v)=>s+CRM.venteCout(v),0),marge=cur-coutM;
 const stockVal=db.produits.reduce((s,p)=>s+(+p.stock||0)*CRM.cumpOf(p),0);

 // top produits
 const agg={};db.ventes.forEach(v=>{agg[v.produit]=(agg[v.produit]||0)+(+v.total||0)});
 const dots=[['#e3efff',C.p2],['#fdebdd','#d9742b'],['#e4f6ec','#12a150'],['#ece9fd','#6d63e0'],['#e0f4fd','#1b8fc4']];
 const top=Object.entries(agg).sort((a,b)=>b[1]-a[1]).slice(0,5).map(([id,v],i)=>{
  const p=db.produits.find(x=>x.id===id);
  return `<div class="top-row"><div class="dot" style="background:${dots[i][0]};color:${dots[i][1]}">${ico('box',15)}</div><div class="nm">${p?CRM.esc(p.nom):'Produit supprimé'}<small>${p?CRM.esc(p.ref||''):''}</small></div><div class="am">${v<0?'−':'+'} ${fmt(Math.abs(v))}</div></div>`}).join('');

 // statut factures
 const st=[['Payée',C.p],['En attente',C.peach],['En retard',C.sky]];
 const cnt=st.map(([s,c])=>({label:s,color:c,value:inv.filter(f=>f.statut===s).length}));
 const recent=[...inv].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,5);

 // top clients (achats réguliers) et rappels de commande
 const tc=CRM.topClients(5).map((g,i)=>{
  const h=g.habit,st=h?CRM.reminderState(CRM.daysUntil(h.next)):null;
  return `<div class="top-row"><div class="dot" style="background:${dots[i][0]};color:${dots[i][1]}">${i+1}</div><div class="nm">${CRM.esc(CRM.name('clients',g.client))}<small>${h?`${CRM.rythme(h.interval)} · ${g.nb} commandes · prochaine : ${st.label}`:`${g.nb} commande(s) · achats occasionnels`}</small></div><div class="am">${fmt(g.total)}</div></div>`}).join('');
 const rem=CRM.reminders(7);
 const remRows=rem.slice(0,8).map(h=>{const p=CRM.prodById(h.produit),st=CRM.reminderState(h.delta);
  return `<div class="leg stk"><span style="flex-direction:column;align-items:flex-start;gap:2px"><b style="color:var(--t1)">${CRM.esc(CRM.name('clients',h.client))}</b><small style="color:var(--m)">${CRM.esc(p?p.nom:'Produit supprimé')} · ${CRM.rythme(h.interval)} · ~${+h.qte.toFixed(1)}</small></span>${CRM.badge(st.badge).replace('</span>',' · '+CRM.esc(st.label)+'</span>')}</div>`}).join('');

 const delta=dv===null?`<span class="delta nu">${cur?'Nouveau':'—'}</span>`:`<span class="delta ${dv<0?'ko':''}">${ico(dv<0?'down':'up',12)}${Math.abs(dv)} %</span>`;
 const nbCl=new Set(db.ventes.filter(v=>(v.date||'').startsWith(months[11].k)).map(v=>v.client)).size;

 return `<div class="grid kpis">
  ${kpi('CA encaissé',fmt(sum(paid)),{icon:'wallet',tone:'ok',badge:`${rate} % encaissé`,bt:'ok',sub:`${paid.length} facture(s) payée(s)`})}
  ${kpi('Factures à encaisser',fmt(sum(pend)),{icon:'clock',tone:'wa',badge:`${pend.length} en cours`,bt:'wa',sub:`${inv.filter(f=>f.statut==='En retard').length} en retard`})}
  ${kpi('Ventes du mois',fmt(cur),{icon:'ventes',badge:delta,raw:true,sub:`${nbCl} client(s) actif(s) sur ${db.clients.length}`})}
  ${kpi('Alertes stock',low.length,{icon:'alert',tone:out.length?'ko':'pe',badge:`${out.length} en rupture`,bt:out.length?'ko':'wa',sub:`${db.produits.length} références au catalogue`})}
 </div>
 <div class="grid kpis">
  ${kpi('Coût de revient du mois',fmt(coutM),{icon:'receipt',tone:'pe',sub:'CUMP des produits vendus'})}
  ${kpi('Marge brute du mois',fmt(marge),{icon:'ventes',tone:marge<0?'ko':'ok',badge:cur>0?CRM.pct(marge/cur*100):'—',bt:marge<0?'ko':'ok',sub:'Ventes HT − coût de revient'})}
  ${kpi('Valeur du stock',fmt(stockVal),{icon:'stock',tone:'pe',sub:'Quantités × CUMP'})}
  ${kpi('Commandes à prévoir',rem.filter(h=>h.delta<=1).length,{icon:'clock',tone:rem.some(h=>h.delta<0)?'ko':'wa',badge:`${rem.length} cette semaine`,bt:'wa',sub:'Demain ou en retard (habitudes clients)'})}
 </div>

 <div class="grid dash-a">
  <div class="card"><div class="card-head"><div><h3>Analyse des ventes</h3><small>Ventes facturées et montants encaissés — 6 derniers mois</small></div>
   <div class="legend"><span><i style="background:${C.peach}"></i>Ventes</span><span><i style="background:${C.p}"></i>Encaissé</span></div></div>
   ${CRM.areaChart(months.slice(6).map(m=>m.l),[{name:'Ventes',color:C.peach,values:sales.slice(6),area:true},{name:'Encaissé',color:C.p,values:cash.slice(6)}],{tips:months.slice(6).map(m=>m.t)})}</div>
  <div class="card elev"><div class="card-head"><div><h3>Statut des factures</h3><small>Répartition par état de paiement</small></div></div>
   <div class="donut-wrap">${CRM.donut(cnt,inv.length,'factures')}
    <div class="donut-leg">${cnt.map(c=>`<div class="leg"><span><i style="background:${c.color}"></i>${c.label}</span><b>${inv.length?(c.value/inv.length*100).toFixed(1).replace('.',','):'0'} %</b></div>`).join('')}</div></div></div>
 </div>

 <div class="grid dash-b">
  <div class="card"><div class="card-head"><div><h3>Total des ventes</h3><small>Évolution mensuelle sur 12 mois</small></div></div>${CRM.barChart(months.map(m=>m.l),sales,{tips:months.map(m=>m.t)})}</div>
  <div class="card"><div class="card-head"><div><h3>Top produits</h3><small>Selon le chiffre d'affaires</small></div></div>${top?`<div class="toplist">${top}</div>`:'<div class="empty">Aucune vente enregistrée</div>'}</div>
 </div>

 <div class="grid dash-b">
  <div class="card"><div class="card-head"><div><h3>Rappels de commande</h3><small>Clients qui commandent régulièrement : à relancer demain ou cette semaine</small></div><button class="btn ghost sm" onclick="CRM.go('rappels')">Tout voir</button></div>
   ${remRows||'<div class="empty">Aucun rappel : les habitudes se calculent à partir de 3 commandes</div>'}${rem.length>8?`<div class="empty">+ ${rem.length-8} autres rappels</div>`:''}</div>
  <div class="card"><div class="card-head"><div><h3>Top clients</h3><small>Selon l'habitude d'achat et le montant (12 mois)</small></div></div>${tc?`<div class="toplist">${tc}</div>`:'<div class="empty">Aucun client pour le moment</div>'}</div>
 </div>

 <div class="grid dash-b">
  <div class="card"><div class="card-head"><div><h3>Dernières factures</h3><small>Les 5 plus récentes</small></div><button class="btn ghost sm" onclick="CRM.go('documents')">Tout voir</button></div>${CRM.table('factures',recent,false)}</div>
  <div class="card"><div class="card-head"><div><h3>Stock d'alerte</h3><small>Produits ayant atteint ou dépassé leur seuil</small></div><button class="btn ghost sm" onclick="CRM.stockFilter='alert';CRM.go('stock')">Gérer</button></div>
   ${low.length?low.slice(0,8).map(p=>`<div class="leg stk"><span style="flex-direction:column;align-items:flex-start;gap:2px"><b style="color:var(--t1)">${CRM.esc(p.nom)}</b><small style="color:var(--m)">${CRM.esc(p.ref||'')} · seuil ${CRM.seuilOf(p)}</small></span>${CRM.badge(CRM.stockState(p)).replace('</span>',` · ${p.stock}</span>`)}</div>`).join('')+(low.length>8?`<div class="empty">+ ${low.length-8} autres produits</div>`:''):'<div class="empty">Tout est en ordre</div>'}</div>
 </div>`;
}});

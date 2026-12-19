// Rappels de commande : clients qui commandent régulièrement (consommation quotidienne / habituelle)
CRM.rappelFilter = 'week';
CRM.register({id:'rappels',label:'Rappels clients',icon:'🔔',custom:true,render(){
 const all=CRM.habits(),f=CRM.rappelFilter;
 const cnt={late:0,today:0,tomorrow:0,week:0,later:0};
 all.forEach(h=>cnt[CRM.reminderState(h.delta).k]++);
 const rows=all.filter(h=>{const k=CRM.reminderState(h.delta).k;
  return f==='all'||(f==='week'?k!=='later':k===f)});
 const chip=(k,l,n)=>`<button class="btn ${f===k?'':'ghost'} sm" onclick="CRM.rappelFilter='${k}';CRM.render()">${l} <b>${n}</b></button>`;
 const body=rows.map(h=>{
  const p=CRM.prodById(h.produit),c=CRM.db.clients.find(x=>x.id===h.client)||{},st=CRM.reminderState(h.delta);
  return `<tr class="click" onclick="CRM.show('clients','${h.client}')"><td><b>${CRM.esc(CRM.label(c)||'—')}</b><br><small style="color:var(--m)">${CRM.esc(c.mobile||c.fixe||'')}</small></td>
  <td>${CRM.esc(p?p.nom:'Produit supprimé')}<br><small style="color:var(--m)">${CRM.esc(p?.ref||'')}</small></td>
  <td>${CRM.rythme(h.interval)}<br><small style="color:var(--m)">${h.n} commandes</small></td><td>${+h.qte.toFixed(2)}</td>
  <td>${new Date(h.last).toLocaleDateString('fr-FR')}</td><td><b>${new Date(h.next).toLocaleDateString('fr-FR')}</b></td>
  <td>${CRM.badge(st.badge).replace('</span>',' · '+CRM.esc(st.label)+'</span>')}</td></tr>`}).join('');
 return `<div class="workflow-hero ventes"><div><small>SUIVI DES CLIENTS</small><h2>Rappels de commande</h2><p>Le CRM repère les clients qui commandent régulièrement (à partir de ${CRM.MIN_ORDERS} commandes) et prévoit leur prochaine commande selon leur rythme.</p></div><div class="hero-icon">${CRM.ico('clock',28)}</div></div>
 <div class="grid kpis">
  ${CRM.kpi('En retard',cnt.late,{icon:'alert',tone:cnt.late?'ko':'pe'})}${CRM.kpi("Aujourd'hui",cnt.today,{icon:'clock',tone:'wa'})}
  ${CRM.kpi('Demain',cnt.tomorrow,{icon:'clock',tone:'wa'})}${CRM.kpi('Cette semaine',cnt.week,{icon:'ventes',tone:'pe'})}
 </div>
 <div class="card"><div class="section-heading"><div><h3>Commandes attendues</h3><p>Cliquez sur une ligne pour ouvrir la fiche du client.</p></div>
  <div style="display:flex;gap:8px;flex-wrap:wrap">${chip('week','7 prochains jours + retards',cnt.late+cnt.today+cnt.tomorrow+cnt.week)}${chip('late','En retard',cnt.late)}${chip('today',"Aujourd'hui",cnt.today)}${chip('tomorrow','Demain',cnt.tomorrow)}${chip('all','Toutes les habitudes',all.length)}</div></div>
  <div class="table-wrap"><table><tr><th>Client</th><th>Produit</th><th>Rythme</th><th>Qté habituelle</th><th>Dernière commande</th><th>Prochaine prévue</th><th>Rappel</th></tr>
  ${body||'<tr><td colspan="7" class="empty">Aucun rappel pour cette période</td></tr>'}</table></div></div>`;
}});

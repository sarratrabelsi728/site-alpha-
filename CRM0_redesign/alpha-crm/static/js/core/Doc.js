CRM.v['core/doc.js']=5;
// Document imprimable (devis / facture), style Odoo : A4, en-tête, lignes, totaux, pied de page
CRM.docHTML=(kind,r)=>{
 const c=CRM.company,cl=CRM.db.clients.find(x=>x.id===r.client)||{};
 const f=kind==='facture',t=CRM.calc(r.lignes,r.tva,f?CRM.TIMBRE:0);
 const d=new Date(r.date),e=new Date(d);e.setDate(e.getDate()+30);
 const dt=x=>x.toLocaleDateString('fr-FR');
 const rows=(r.lignes||[]).map((l,i)=>`<tr><td>${i+1}</td><td>${CRM.esc(l.desc)}</td><td class="n">${l.qte}</td><td class="n">${CRM.fmt(l.pu)}</td><td class="n">${CRM.fmt(l.qte*l.pu)}</td></tr>`).join('');
 return `
 <div class="hd">
  <div class="co"><b>${CRM.esc(c.nom)}</b><br>${CRM.esc(c.adresse)}<br>Tél : ${CRM.esc(c.tel)}<br>${CRM.esc(c.email)}<br>MF : ${CRM.esc(c.mf)}</div>
  <div style="text-align:right"><h2>${f?'FACTURE':'DEVIS'}</h2><b>${CRM.esc(r.num)}</b><br>${CRM.badge(r.statut)}</div>
 </div>
 <div class="boxes">
  <div class="box"><small>Client</small><br><b>${CRM.esc(CRM.label(cl))}</b><br>${CRM.esc(cl.specialite)}<br>${CRM.esc(cl.adresse)}<br>${CRM.esc(cl.mobile||cl.fixe)}</div>
  <div class="box"><small>Référence</small><br><b>${CRM.esc(r.num)}</b></div>
 </div>
 <div class="meta">
  <div><small>Date</small>${dt(d)}</div>
  <div><small>${f?'Échéance':'Validité'}</small>${dt(e)}</div>
  <div><small>TVA</small>${r.tva}%</div>
 </div>
 <table><tr><th>#</th><th>Désignation</th><th class="n">Qté</th><th class="n">P.U. HT</th><th class="n">Total HT</th></tr>${rows}</table>
 <div class="tot">
  <div><span>Total HT</span><span>${CRM.fmt(t.ht)}</span></div>
  <div><span>TVA (${r.tva}%)</span><span>${CRM.fmt(t.tv)}</span></div>
  ${f?`<div><span>Timbre fiscal</span><span>${CRM.fmt(t.timbre)}</span></div>`:''}
  <div class="g"><span>Total TTC</span><span>${CRM.fmt(t.ttc)}</span></div>
 </div>
 ${f?`<p class="note"><b>Paiement :</b> virement bancaire — RIB ${CRM.esc(c.rib)}</p>`
    :`<p class="note">Devis valable 30 jours. Conditions de paiement à convenir.</p><div class="sig"><div>Le fournisseur</div><div>Bon pour accord (date, signature, cachet)</div></div>`}
 <div class="ft">${CRM.esc(c.nom)} — ${CRM.esc(c.adresse)} — MF ${CRM.esc(c.mf)}</div>`;
};
CRM.docPage=(kind,r,extra='')=>`<div class="toolbar"><button class="btn" onclick="window.print()">${CRM.ico('print',16)} Imprimer / PDF</button><button class="btn ghost" onclick="CRM.openForm('${kind==='facture'?'factures':'devis'}','${r.id}')">${CRM.ico('edit',16)} Modifier</button>${extra}</div><div class="paper">${CRM.docHTML(kind,r)}</div>`;
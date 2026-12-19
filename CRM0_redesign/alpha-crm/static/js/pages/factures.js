CRM.register({id:'factures',label:'Factures',icon:'🧾',hidden:true,
 cols:['num','date','client','total','statut'],
 fields:[['num','N° facture'],['date','Date','date'],['client','Client','ref','clients'],['tva','TVA (%)','select',[0,7,13,19]],['lignes','Lignes de la facture','lines'],['total','Total TTC','computed'],['statut','Statut','select',['En attente','Payée','En retard']]],
 defaults:()=>({num:'FAC-'+String(CRM.db.factures.length+1).padStart(3,'0'),tva:19,statut:'En attente',lignes:[{}]}),
 beforeSave(d){d.tva=+d.tva;d.total=CRM.calc(d.lignes,d.tva,CRM.TIMBRE).ttc},
 detail:r=>CRM.docPage('facture',r,r.statut!=='Payée'?`<button class="btn ghost" onclick="CRM.markPaid('${r.id}')">${CRM.ico('check',16)} Marquer payée</button>`:'')});

CRM.markPaid=id=>{CRM.db.factures.find(x=>x.id===id).statut='Payée';CRM.save();CRM.render()};
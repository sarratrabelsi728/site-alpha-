CRM.register({id:'devis',label:'Devis',icon:'📝',hidden:true,
 cols:['num','date','client','total','statut'],
 fields:[['num','N° devis'],['date','Date','date'],['client','Client','ref','clients'],['tva','TVA (%)','select',[0,7,13,19]],['lignes','Lignes du devis','lines'],['total','Total TTC','computed'],['statut','Statut','select',['Brouillon','Envoyé','Accepté','Refusé']]],
 defaults:()=>({num:'DEV-'+String(CRM.db.devis.length+1).padStart(3,'0'),tva:19,statut:'Brouillon',lignes:[{}]}),
 beforeSave(d){d.tva=+d.tva;d.total=CRM.calc(d.lignes,d.tva,0).ttc},
 detail:r=>CRM.docPage('devis',r,`<button class="btn ghost" onclick="CRM.devisToFacture('${r.id}')">Convertir en facture</button>`)});

CRM.devisToFacture=id=>{
 const d=CRM.db.devis.find(x=>x.id===id);
 CRM.db.factures.push({id:CRM.uid(),num:'FAC-'+String(CRM.db.factures.length+1).padStart(3,'0'),date:CRM.today,client:d.client,tva:d.tva,
  lignes:JSON.parse(JSON.stringify(d.lignes)),total:CRM.calc(d.lignes,d.tva,CRM.TIMBRE).ttc,statut:'En attente'});
 d.statut='Accepté';CRM.save();CRM.go('factures');
};
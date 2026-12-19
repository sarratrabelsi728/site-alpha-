CRM.register({id:'fournisseurs',label:'Fournisseurs',icon:'🏭',
 cols:['nom','contact','email','tel'],
 sort:(a,b)=>CRM.cmp(a.nom,b.nom),
 fields:[['nom','Raison sociale'],['contact','Contact'],['email','Email','email'],['tel','Téléphone'],['adresse','Adresse']]});
CRM.register({id:'categories',label:'Catégories',icon:'🏷️',hidden:true,
 cols:['nom','description','nb'],
 fields:[['nom','Nom de la catégorie'],['description','Description','opt'],['nb','Produits','computed']],
 cellRender:{nb:(v,r)=>CRM.db.produits.filter(p=>p.categorie===r.id).length},
 // clic sur une catégorie = ses produits
 detail:r=>`<div class="card"><h3>Produits de la catégorie « ${CRM.esc(r.nom)} »</h3>${CRM.table('produits',CRM.db.produits.filter(p=>p.categorie===r.id),false)}</div>`});
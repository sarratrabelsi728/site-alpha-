// Données de démonstration (produits d'exemple inspirés de gimaitaly.com ; prix et stocks fictifs)
CRM.seed=()=>{
 // Base de démonstration VIDE : aucun client, aucun fournisseur, aucun mouvement, aucun document.
 // Seul le catalogue produits (code, désignation, prix) est chargé, avec un stock à 0.
 const catalogue=(window.CRM_CATALOG&&window.CRM_CATALOG.length)?window.CRM_CATALOG:[];
 const produits=catalogue.map(([ref,nom,prix])=>({id:'p_'+ref,ref,nom,prix,stock:0}));
 return{categories:[],clients:[],fournisseurs:[],produits,mouvements:[],ventes:[],devis:[],documents:[],factures:[]};
};

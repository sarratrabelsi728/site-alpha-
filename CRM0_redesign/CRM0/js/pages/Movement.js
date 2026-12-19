
CRM.register({
  id: 'mouvements',
  label: 'Mouvement de stock',
  icon: '🔁',
  hidden: true,

  cols: ['date', 'produit', 'type', 'qte', 'prixUnitaire', 'cumpApres', 'note'],

  fields: [
    ['date', 'Date', 'date'],
    ['produit', 'Produit (code ou nom)', 'prod'],
    ['type', 'Type', 'select', ['Entrée', 'Sortie']],
    ['qte', 'Quantité', 'number'],
    ['prixUnitaire', 'Coût unitaire d’achat HT (DT)', 'optNumber'],
    ['cumpApres', 'CUMP après mouvement (DT)', 'computed'],
    ['note', 'Note', 'opt']
  ],

  beforeSave(d, editing) {
    if (editing) {
      throw new Error('Un mouvement déjà enregistré ne peut pas être modifié. Créez un mouvement correctif.');
    }

    const p = CRM.db.produits.find(x => x.id === d.produit);
    if (!p) throw new Error('Produit introuvable.');
    if (d.qte <= 0) throw new Error('La quantité doit être supérieure à zéro.');

    const stock = Number(p.stock || 0);
    const oldCump = Number(p.cump ?? p.prixAchat ?? 0);

    if (d.type === 'Entrée') {
      if (d.prixUnitaire <= 0) {
        throw new Error('Saisissez un coût d’achat unitaire valide pour cette entrée.');
      }

      const oldValue = stock * oldCump;
      const incomingValue = d.qte * d.prixUnitaire;
      const newQty = stock + d.qte;

      // Si le coût du stock initial est inconnu, on initialise le CUMP
      // au coût de cette première entrée valorisée.
      p.cump = oldCump > 0 && stock > 0
        ? (oldValue + incomingValue) / newQty
        : d.prixUnitaire;

      p.stock = newQty;
    } else {
      if (stock < d.qte) {
        throw new Error(`Stock insuffisant. Disponible : ${stock}.`);
      }

      p.stock = stock - d.qte;
      d.prixUnitaire = oldCump;
      p.cump = oldCump;
    }

    d.cumpApres = Number(p.cump || 0);
    d.valeurApres = Number(p.stock || 0) * Number(p.cump || 0);
  }
});

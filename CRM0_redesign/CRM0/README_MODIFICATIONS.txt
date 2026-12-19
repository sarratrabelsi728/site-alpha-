ALPHA CRM - VERSION REORGANISEE

Cette version ajoute les espaces Achats, Ventes et Documents au CRM existant.

FONCTIONNALITES
- Achats : bons de commande fournisseur, receptions / bons de livraison, factures fournisseur et bons d'avoir fournisseur.
- Ventes : devis, bons de commande client, bons de livraison client, factures client et bons d'avoir client.
- Documents : archive centrale des nouveaux documents et des anciens devis/factures deja presents dans le CRM.
- Calcul automatique HT, TVA et TTC, avec choix du taux de TVA.
- Creation de documents lies : une reception peut etre rattachee a un bon de commande, une facture a une commande ou livraison, et un avoir a une facture.
- Les quantites deja livrees sont deduites lors de la preparation d'une livraison partielle. Le CRM bloque une quantite livree superieure au reste a livrer lorsque le document est lie a une commande.
- Les mouvements de stock sont appliques a la validation : reception fournisseur = entree, livraison client = sortie. Les avoirs ne modifient le stock que si le retour physique est coche.
- Validation d'une facture client alimente aussi l'historique des ventes utilise par les fiches clients.
- Ajout du champ facultatif Prix d'achat HT dans les fiches produits.
- Impression des documents via la fenetre d'impression du navigateur (choisir Enregistrer au format PDF).

DEMARRAGE
1. Faites une copie de sauvegarde de votre dossier CRM0 actuel.
2. Extrayez le dossier CRM0 de cette archive dans un nouvel emplacement ou remplacez les fichiers de votre copie de travail.
3. Ouvrez PowerShell dans le dossier CRM0.
4. Lancez : npx serve .
5. Ouvrez l'adresse locale affichee par la commande (par exemple http://localhost:3000).
6. Faites Ctrl+F5 pour recharger les fichiers mis a jour.

DONNEES
- Les donnees existantes dans le stockage local du navigateur sont conservees : la nouvelle version ajoute simplement la collection documents si elle n'existe pas.
- Les anciens devis et factures restent accessibles dans Documents et leurs anciennes pages sont masquees du menu principal.
- Les donnees sont stockees dans le navigateur (localStorage), comme dans la version precedente. Elles ne sont pas synchronisees entre plusieurs ordinateurs.

REMARQUES
- Le bon de livraison fournisseur est enregistre dans le CRM comme reception interne afin de confirmer les quantites reellement entrees en stock.
- Les prix d'achat sont facultatifs et doivent etre renseignes dans les produits ou directement dans les lignes d'achat.
- Verifiez les taux de TVA, le timbre fiscal et les mentions obligatoires de vos documents avant de les utiliser officiellement.


REDESIGN VISUEL (v7)
- Nouvelle charte : bleu marine / bleu ciel / pêche, cartes blanches ombrées, barre latérale en dégradé bleu.
- Tableau de bord refait : 4 indicateurs, courbes lissées (ventes vs encaissé), anneau des statuts de factures,
  histogramme 12 mois, top produits, dernières factures, stock faible. Infobulles au survol.
- Icônes SVG (fichier js/core/icons.js) à la place des emojis, sur toutes les pages.
- Bouton « Exporter » (CSV compatible Excel) sur le tableau de bord, les listes, Stock, Achats, Ventes, Documents.
- Toutes les autres pages (clients, produits, stock, achats, ventes, documents, formulaires) reprennent la même charte.
- Données de démonstration enrichies (12 mois d'historique) : visibles après « Réinitialiser les données ».
- Aucune logique métier modifiée : vos données existantes sont conservées.
- Faites Ctrl+F5 après le remplacement des fichiers.


CATALOGUE PRODUITS GIMA 2026-2027 (v8)
- Les produits sont maintenant limités à 4 caractéristiques : Code produit, Désignation, Prix de vente HT, Stock (affichés sous forme de liste).
- 9 088 produits importés depuis le tarif Gima 2026-2027 (fichier js/core/products_data.js : [code, désignation, prix]). Le stock démarre à 0.
- Premier lancement après mise à jour : le catalogue est ajouté automatiquement aux données existantes (aucun doublon de code ; un produit existant dont le code figure dans le tarif prend le nom et le prix du tarif ; stocks, ventes et documents sont conservés). L'import ne se relance pas ensuite.
- Tout est relié aux produits par leur identifiant :
  * Achats : une réception fournisseur validée augmente le stock (+ mouvement d'entrée, CUMP). Le prix proposé est le dernier CUMP, sinon le prix du produit.
  * Ventes : une livraison client validée diminue le stock (+ mouvement de sortie) ; une facture client validée alimente l'historique des ventes.
  * Documents, Stock, Mouvements, tableau de bord, fiches clients : tous utilisent la même liste de produits.
  * La fiche produit affiche ses mouvements de stock, ses documents et ses ventes.
  * Modifier le stock depuis la fiche produit crée un mouvement (« Stock initial » ou « Ajustement »).
- Dans les documents et les mouvements, le produit se choisit par recherche (code ou désignation) au lieu d'une liste déroulante de 9 000 lignes.
- Les listes longues sont paginées (100 lignes par page) ; la recherche en haut de page fonctionne sur Produits et Stock.
- La page Catégories est masquée du menu (les produits n'ont plus de catégorie). Alerte de stock : seuil unique de 5 unités.
- Les prix du tarif sont en euros ; ils sont repris tels quels et affichés avec le symbole DT.
- produits_non_importes.csv (à la racine) liste les 701 lignes du tarif non importées : 26 « prix sur demande » et 675 sans prix (remplacées, épuisées ou indisponibles).


VERSION 9 — STOCK, CUMP, RAPPELS, DOCUMENTS MODIFIABLES SUR LA FEUILLE
STOCK / COÛT DE REVIENT
- CUMP automatique : à chaque réception fournisseur VALIDÉE, nouveau CUMP = (valeur du stock existant + valeur de la réception) ÷ quantité totale.
- Stock initial déjà existant : renseignez son coût dans la fiche produit (« Coût d'achat unitaire du stock actuel — CUMP »). S'il est inconnu, le stock existant est valorisé au premier prix d'achat.
- Frais d'approche (transport, douane) : champ sur la réception fournisseur ; répartis automatiquement au prorata de la valeur de chaque ligne et inclus dans le coût de revient.
- Chaque vente (facture client validée) enregistre son coût de revient (CUMP du moment). Le tableau de bord affiche coût de revient, marge brute et valeur du stock ; la page Stock affiche CUMP, marge unitaire et valeur par produit.
- Remarque : le stock diminue avec le BON DE LIVRAISON client (pas avec la facture).
STOCK D'ALERTE
- Réglable produit par produit (fiche produit ou directement dans la colonne « Stock d'alerte » de la page Stock). Vide = 5.
- Le tableau de bord affiche les produits qui ont atteint ou dépassé leur seuil (produits suivis : mouvement, stock ou seuil défini).
RAPPELS DE COMMANDE (nouvelle page « Rappels clients »)
- À partir de 3 commandes d'un client pour un produit, le CRM calcule son rythme (quotidien, hebdomadaire, tous les N jours) et la prochaine commande prévue : en retard / aujourd'hui / demain / cette semaine.
- Une fenêtre de rappel s'affiche à chaque ouverture du CRM ; la fiche client montre ses habitudes d'achat.
- Top clients du tableau de bord : clients réguliers d'abord, classés par montant sur 12 mois.
FACTURES ET DOCUMENTS
- Numérotation qui repart de 1 chaque année : FAC-2027-0001, BCC-2027-0001… (selon la date du document).
- Tous les textes s'écrivent directement sur la feuille (placeholders) : en-tête société, texte en haut, texte en bas, montant en lettres (calculé automatiquement, modifiable), pied de page.
- Pied de page repris en bas de chaque page imprimée ; numéro de page « Page X sur Y » (Chrome/Edge récents).
- Signature et cachet : on les ajoute une seule fois (clic sur l'emplacement), ils sont réutilisés sur tous les documents. « Retirer ici » = seulement ce document ; « Supprimer » = oubli définitif.
- Timbre fiscal réglable sur la facture ; bouton « Marquer payée » sur les factures client.
LISTES ET DONNÉES
- Clients, produits (par désignation) et fournisseurs sont triés par ordre alphabétique partout (listes, sélecteurs).
- Base de départ VIDE : aucun client, fournisseur, mouvement ni document (seul le catalogue produits est chargé). En mode développeur, supprimez le dossier dev-data pour repartir d'une base vide.

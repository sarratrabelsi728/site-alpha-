// Document « papier » : tous les textes se saisissent directement sur la feuille (placeholders),
// la signature et le cachet sont enregistrés une fois pour toutes, le pied de page est repris sur chaque page imprimée.

// ----- champ modifiable sur la feuille -----
// key : 'company.nom' | 'company.footer' | 'doc.topText' …
CRM.ed = (edit, key, value, ph, o = {}) => {
  value = value == null ? '' : String(value);
  if (!edit) return value ? `<span class="${o.cls || ''}">${CRM.esc(value)}</span>` : '';
  return `<span class="ed ${o.block ? 'ed-block' : ''} ${o.cls || ''}" contenteditable="true" spellcheck="false" data-k="${key}" data-ph="${CRM.esc(ph)}" onpaste="CRM.pastePlain(event)" onblur="CRM.paperEdit(this)">${CRM.esc(value)}</span>`;
};
CRM.pastePlain = e => {
  e.preventDefault();
  document.execCommand('insertText', false, (e.clipboardData || window.clipboardData).getData('text'));
};

// Enregistre le texte saisi sur la feuille (société = partagé par tous les documents ; doc = ce document)
CRM.paperEdit = el => {
  const [scope, field] = el.dataset.k.split('.');
  const text = (el.innerText ?? el.textContent ?? '').replace(/\u00a0/g, ' ').replace(/\n+$/, '').trim();
  if (scope === 'company') {
    CRM.company = CRM.company || {};
    if (text) CRM.company[field] = text; else delete CRM.company[field];
  } else {
    const d = CRM.db.documents.find(x => x.id === CRM.paperDocId); if (!d) return;
    if (text) d[field] = text; else delete d[field];
    // montant en lettres vidé : on revient au calcul automatique
    if (field === 'amountWords' && !text) el.textContent = CRM.montantEnLettres(d.totalTTC);
  }
  CRM.persist();
};

// ----- signature et cachet : choisis une fois, réutilisés sur tous les documents -----
CRM.sigField = k => k === 'stamp' ? 'stampImage' : 'signatureImage';
CRM.sigOf = (d, k) => d[k + 'Hidden'] ? '' : (d[CRM.sigField(k)] || (CRM.company || {})[CRM.sigField(k)] || '');

CRM.pickSig = k => {
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = 'image/png,image/jpeg,image/webp';
  inp.onchange = () => {
    const f = inp.files[0]; if (!f) return;
    const rd = new FileReader();
    rd.onload = () => {
      const im = new Image();
      im.onload = () => {
        const s = Math.min(1, 500 / Math.max(im.width, im.height)), c = document.createElement('canvas');
        c.width = Math.round(im.width * s); c.height = Math.round(im.height * s);
        c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
        CRM.company = CRM.company || {};
        CRM.company[CRM.sigField(k)] = c.toDataURL('image/png');
        // l'image enregistrée devient celle de tous les documents (on lève les retraits locaux de ce document)
        const d = CRM.db.documents.find(x => x.id === CRM.paperDocId);
        if (d) { delete d[k + 'Hidden']; delete d[CRM.sigField(k)]; }
        CRM.persist(); CRM.render();
      };
      im.src = rd.result;
    };
    rd.readAsDataURL(f);
  };
  inp.click();
};
CRM.hideSig = k => {                      // retirer uniquement de ce document
  const d = CRM.db.documents.find(x => x.id === CRM.paperDocId); if (!d) return;
  d[k + 'Hidden'] = true; CRM.persist(); CRM.render();
};
CRM.forgetSig = k => {                    // supprimer l'image enregistrée
  if (!confirm(k === 'stamp' ? 'Supprimer le cachet enregistré ? Il ne sera plus ajouté automatiquement aux documents.' : 'Supprimer la signature enregistrée ? Elle ne sera plus ajoutée automatiquement aux documents.')) return;
  delete (CRM.company || {})[CRM.sigField(k)];
  const d = CRM.db.documents.find(x => x.id === CRM.paperDocId); if (d) { delete d[CRM.sigField(k)]; delete d[k + 'Hidden']; }
  CRM.persist(); CRM.render();
};

CRM.sigSlot = (d, k, edit) => {
  const img = CRM.sigOf(d, k), label = k === 'stamp' ? 'Cachet' : 'Signature';
  if (!edit) return `<div class="slot">${img ? `<img src="${img}" alt="${label}">` : ''}<span>${label}</span></div>`;
  if (img) return `<div class="slot"><img src="${img}" alt="${label}"><span>${label}</span><div class="sig-ctl noprint"><a onclick="CRM.pickSig('${k}')">Changer</a><a onclick="CRM.hideSig('${k}')">Retirer ici</a><a onclick="CRM.forgetSig('${k}')">Supprimer</a></div></div>`;
  return `<div class="slot"><button type="button" class="sig-add noprint" onclick="CRM.pickSig('${k}')">＋ ${label}<small>${d[k + 'Hidden'] ? 'retirée de ce document — cliquez pour la remettre' : 'ajoutée une fois, réutilisée partout'}</small></button><span>${label}</span></div>`;
};

// ----- la feuille -----
CRM.paperHTML = (d, edit) => {
  const meta = CRM.DOC_TYPES[d.type] || { label: d.type, party: 'client' }, c = CRM.company || {};
  const party = CRM.db[meta.party === 'client' ? 'clients' : 'fournisseurs']?.find(x => x.id === d.partyId) || {};
  const related = d.related ? CRM.db.documents.find(x => x.id === d.related) : null;
  const timbre = d.type === 'facture' ? (d.timbre ?? CRM.TIMBRE ?? 0) : 0;
  const fmtD = x => new Date(x + 'T00:00:00').toLocaleDateString('fr-FR');
  const prodRef = l => CRM.db.produits.find(p => p.id === l.produit)?.ref || '';
  const rows = (d.lignes || []).map(l => `<tr><td>${CRM.esc(prodRef(l))}</td><td>${CRM.esc(l.desc)}</td><td>${l.qte}</td><td>${CRM.fmt(l.pu)}</td><td>${d.tva || 0}%</td><td>${CRM.fmt(l.qte * l.pu)}</td></tr>`).join('');
  const fill = Math.max(0, 100 - (d.lignes || []).length * 7);
  const line = (label, key, val, ph) => {
    if (!edit && !val) return '';
    return `<p>${label ? label + ' : ' : ''}${CRM.ed(edit, 'company.' + key, val, ph)}</p>`;
  };
  const words = d.amountWords || CRM.montantEnLettres(d.totalTTC);
  const footer = c.footer != null ? c.footer :
    [c.nom, c.adresse, c.mf && 'MF : ' + c.mf, c.tel && 'Tél : ' + c.tel, c.email, c.rib && 'RIB : ' + c.rib].filter(Boolean).join(' — ');
  const pay = meta.group === 'ventes' ? CRM.paymentHTML(d) : '';

  return `<div class="dp ${edit ? 'dp-edit' : ''}">
  ${edit ? '<div class="dp-hint noprint">✎ Cliquez directement sur la feuille pour écrire : en-tête de la société, textes, montant en lettres, pied de page. Tout est enregistré automatiquement.</div>' : ''}
  <section class="company"><div class="company-info">
    <h2>${CRM.ed(edit, 'company.nom', c.nom, 'NOM DE VOTRE ENTREPRISE')}</h2>
    ${line('', 'adresse', c.adresse, 'Adresse de la société')}
    <p>${(edit || c.mf) ? 'MF : ' + CRM.ed(edit, 'company.mf', c.mf, 'Matricule fiscal') : ''} ${(edit || c.tel) ? ' &nbsp; Tél : ' + CRM.ed(edit, 'company.tel', c.tel, 'Téléphone') : ''} ${(edit || c.email) ? ' &nbsp; Email : ' + CRM.ed(edit, 'company.email', c.email, 'Email') : ''}</p>
    ${line('', 'site', c.site, 'Site web')}
  </div></section>
  <section class="doc-head">
    <div class="refbox"><h1>${CRM.esc(meta.label.toUpperCase())}</h1><div class="refgrid"><b>Numéro</b><b>Date</b><span>${CRM.esc(d.num)}</span><span>${fmtD(d.date)}</span></div></div>
    <div class="party"><h3>${meta.party === 'client' ? 'Client' : 'Fournisseur'} : ${CRM.esc(d.partyName || CRM.label(party))}</h3><p>Adresse : ${CRM.esc(party.adresse || '')}</p><p>MF : ${CRM.esc(party.mf || party.matriculeFiscal || '')}</p><p>TEL : ${CRM.esc(party.mobile || party.fixe || party.tel || '')}</p></div>
  </section>
  <div class="free-top">${CRM.ed(edit, 'doc.topText', d.topText, 'Texte en haut du document (objet, référence, message…)', { block: true })}</div>
  ${related ? `<p class="hint">Document lié : ${CRM.esc(related.num)}</p>` : ''}
  <table class="items"><colgroup><col style="width:13%"><col style="width:39%"><col style="width:8%"><col style="width:14%"><col style="width:8%"><col style="width:18%"></colgroup><thead><tr><th>Référence</th><th>Désignation</th><th>Qté</th><th>P.U. HT</th><th>TVA</th><th>Montant HT</th></tr></thead>
   <tbody>${rows}<tr class="fill"><td style="height:${fill}mm"></td><td></td><td></td><td></td><td></td><td></td></tr></tbody></table>
  <section class="totals">
   <table class="taxes"><tr><th>TAXE</th><th>BASE</th><th>TAUX</th><th>MONTANT</th></tr><tr><td>TVA</td><td>${CRM.fmt(d.totalHTNet ?? d.totalHT)}</td><td>${d.tva}%</td><td>${CRM.fmt(d.totalTVA)}</td></tr></table>
   <table class="summary"><tr><td>Total HT</td><td>${CRM.fmt(d.totalHT)}</td></tr>${d.totalRemise ? `<tr><td>Remise</td><td>- ${CRM.fmt(d.totalRemise)}</td></tr><tr><td>HT après remise</td><td>${CRM.fmt(d.totalHTNet)}</td></tr>` : ''}<tr><td>TVA</td><td>${CRM.fmt(d.totalTVA)}</td></tr>${timbre ? `<tr><td>Timbre fiscal</td><td>${CRM.fmt(timbre)}</td></tr>` : ''}<tr><td>Net à payer</td><td>${CRM.fmt(d.totalTTC)}</td></tr></table>
  </section>
  ${pay ? `<div class="pay">${pay}</div>` : ''}
  <div class="free-bottom">${CRM.ed(edit, 'doc.bottomText', d.bottomText || d.note, 'Texte en bas du document (conditions de paiement, remarques…)', { block: true })}</div>
  <div class="amount-words">Arrêté le présent document à la somme de :<br><b>${CRM.ed(edit, 'doc.amountWords', words, 'Montant en lettres', { block: true })}</b></div>
  <section class="signatures">${CRM.sigSlot(d, 'signature', edit)}${CRM.sigSlot(d, 'stamp', edit)}</section>
  <footer class="dp-foot"><div class="foot-line">${CRM.ed(edit, 'company.footer', footer, 'Pied de page : coordonnées, RIB, mentions légales… (repris sur chaque page et sur tous les documents)', { block: true })}</div></footer>
</div>`;
};

// Impression : on place la feuille (sans zones d'édition) dans #print-root, puis on lance window.print()
CRM.printDocument = id => {
  const d = CRM.db.documents.find(x => x.id === id); if (!d) return;
  let root = document.getElementById('print-root');
  if (!root) { root = document.createElement('div'); root.id = 'print-root'; document.body.appendChild(root); }
  root.innerHTML = CRM.paperHTML(d, false);
  const done = () => { root.innerHTML = ''; window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  const t = document.title; document.title = d.num;   // nom proposé pour le PDF
  setTimeout(() => { window.print(); document.title = t; }, 50);
};

// Workflows Achats / Ventes / Documents
CRM.DOC_TYPES = {
  bc_fournisseur: {label:'Bon de commande fournisseur',short:'Bon de commande fournisseur',group:'achats',party:'fournisseur'},
  bl_fournisseur: {label:'Bon de livraison / Réception fournisseur',short:'Réception fournisseur',group:'achats',party:'fournisseur'},
  facture_fournisseur: {label:'Facture fournisseur',short:'Facture fournisseur',group:'achats',party:'fournisseur'},
  avoir_fournisseur: {label:'Bon d’avoir fournisseur',short:'Avoir fournisseur',group:'achats',party:'fournisseur'},
  devis: {label:'Devis',short:'Devis',group:'ventes',party:'client'},
  bc_client: {label:'Bon de commande client',short:'Bon de commande client',group:'ventes',party:'client'},
  bl_client: {label:'Bon de livraison client',short:'Bon de livraison client',group:'ventes',party:'client'},
  facture: {label:'Facture client',short:'Facture client',group:'ventes',party:'client'},
  avoir_client: {label:'Bon d’avoir client',short:'Avoir client',group:'ventes',party:'client'}
};

// Numérotation : le compteur de chaque type de document repart de 1 chaque année (ex. FAC-2027-0001)
CRM.docSequence = (type, date) => {
  const prefix = ({bc_fournisseur:'BCF',bl_fournisseur:'BLF',facture_fournisseur:'FF',avoir_fournisseur:'AVF',devis:'DEV',bc_client:'BCC',bl_client:'BLC',facture:'FAC',avoir_client:'AVC'})[type] || 'DOC';
  const year = String(date || CRM.today).slice(0, 4);
  let max = 0;
  for (const d of CRM.db.documents || []) {
    if (d.type !== type || String(d.date || '').slice(0, 4) !== year) continue;
    const m = /(\d+)$/.exec(d.num || '');
    if (m) max = Math.max(max, +m[1]);
  }
  return `${prefix}-${year}-${String(max + 1).padStart(4, '0')}`;
};

CRM.openDocForm = (type, sourceId='') => {
  const meta=CRM.DOC_TYPES[type]; if(!meta)return;
  const partyRows=CRM.sorted(CRM.db[meta.party==='client'?'clients':'fournisseurs']||[]);
  const partyName=x=>x.nom || CRM.label(x) || '—';
  const partyOptions=partyRows.map(x=>`<option value="${CRM.esc(x.id)}">${CRM.esc(partyName(x))}</option>`).join('');
  const source=sourceId?(CRM.db.documents||[]).find(x=>x.id===sourceId):null;
  const initialLines=source?.lignes?.length?source.lignes:[{}];
  const lineHtml=initialLines.map(l=>CRM.docLineHTML(l)).join('');
  const refOptions=(CRM.db.documents||[]).filter(d=>d.id!==sourceId && (
    type==='bl_fournisseur'?d.type==='bc_fournisseur':
    type==='facture_fournisseur'?['bc_fournisseur','bl_fournisseur'].includes(d.type):
    type==='avoir_fournisseur'?d.type==='facture_fournisseur':
    type==='bc_client'?d.type==='devis':
    type==='bl_client'?['bc_client','devis'].includes(d.type):
    type==='facture'?['bc_client','bl_client','devis'].includes(d.type):
    type==='avoir_client'?d.type==='facture':false
  )).map(d=>`<option value="${CRM.esc(d.id)}" ${source&&source.id===d.id?'selected':''}>${CRM.esc(d.num)} — ${CRM.esc(d.partyName||'')}</option>`).join('');

  CRM.docFormType=type;
  CRM.$('form').className='wide workflow-form';
  CRM.$('form').innerHTML=`
  <div class="form-head"><div><small>${meta.group==='achats'?'ACHATS':'VENTES'}</small><h3>${meta.label}</h3></div><button type="button" class="btn ghost" onclick="CRM.closeForm()">${CRM.ico('x',16)}</button></div>
  <div class="form-grid">
    <div><label>${meta.party==='client'?'Client':'Fournisseur'}</label><select name="party" required><option value="">— Choisir —</option>${partyOptions}</select></div>
    <div><label>Date</label><input type="date" name="date" value="${CRM.today}" required></div>
    <div><label>Document lié (facultatif)</label><select name="related"><option value="">— Aucun —</option>${refOptions}</select></div>
    <div><label>TVA (%)</label><div class="inline-pair"><select name="tvaChoice" onchange="CRM.onTvaChoice()">${[7,10,19].map(n=>`<option value="${n}" ${n===19?'selected':''}>${n}%</option>`).join('')}<option value="custom">Autre…</option></select><input type="number" name="tvaCustom" min="0" max="100" step="any" placeholder="Votre %" style="display:none"></div></div>
    ${type==='bl_fournisseur'?`<div><label>Frais d’approche (transport, douane…) DT</label><input type="number" name="fraisApproche" min="0" step="any" value="0" title="Répartis automatiquement sur les produits au prorata de leur valeur pour calculer le coût de revient"></div>`:''}
    ${type==='facture'?`<div><label>Timbre fiscal (DT)</label><input type="number" name="timbre" min="0" step="any" value="${+CRM.TIMBRE||0}"></div>`:''}
    ${meta.group==='ventes'?`<div><label>Remise</label><div class="inline-pair"><select name="remiseType"><option value="percent">En %</option><option value="amount">En DT</option></select><input type="number" name="remiseValue" min="0" step="any" value="0"></div></div>`:''}
  </div>
  <div class="line-section">
    <div class="section-heading"><div><h4>Articles</h4><p>Choisissez les produits, quantités et prix unitaires HT.</p></div><button type="button" class="btn ghost sm" onclick="CRM.addDocLine()">${CRM.ico('plus',14)} Ajouter une ligne</button></div>
    <div class="doc-lines-head"><span>Produit</span><span>Quantité</span><span>${meta.group==='achats'?'Prix d’achat HT':'Prix de vente HT'}</span><span></span></div>
    <div id="doc-lines">${lineHtml}</div>
  </div>
  ${['avoir_fournisseur','avoir_client'].includes(type)?'<label class="return-check"><input type="checkbox" name="physicalReturn"> Les produits sont physiquement retournés</label>':''}
  ${meta.group==='ventes'?`
  <div class="pay-section">
    <div class="section-heading"><div><h4>Mode de paiement</h4><p>Choisissez comment le client règle ce document.</p></div></div>
    <div class="pay-modes">
      <label class="pay-opt"><input type="radio" name="payMode" value="Espèces" checked><span>Espèces</span></label>
      <label class="pay-opt"><input type="radio" name="payMode" value="Chèque"><span>Chèque</span></label>
      <label class="pay-opt"><input type="radio" name="payMode" value="Facilité"><span>Facilité de paiement</span></label>
    </div>
    <div class="pay-extra" id="pay-cheque" style="display:none"><div class="form-grid"><div><label>N° du chèque</label><input name="chequeNum"></div><div><label>Banque</label><input name="chequeBanque"></div></div></div>
    <div class="pay-extra" id="pay-facilite" style="display:none"><div class="form-grid"><div><label>Acompte versé (DT)</label><input type="number" name="acompte" min="0" step="any" value="0"></div><div><label>Nombre d’échéances (mois)</label><input type="number" name="nbEcheances" min="1" step="1" value="3"></div></div><p class="pay-sum">Reste à payer <b id="pay-rest">0,000 DT</b> · <b id="pay-each">0,000 DT</b> par mois</p></div>
  </div>`:''}
  <div class="form-grid">
    <div><label>Statut initial</label><select name="status"><option value="Brouillon">Brouillon</option><option value="Validé">Validé</option></select></div>
    <div><label>Notes</label><input name="note" placeholder="Remarque (facultatif)"></div>
  </div>
  <p class="muted">Les textes du document (en-tête, texte en haut et en bas, montant en lettres, pied de page, signature, cachet) s’écrivent directement sur la feuille, à l’ouverture du document.</p>
  <div class="form-totals"><span>Total HT <b id="doc-ht">0,000 DT</b></span>${meta.group==='ventes'?'<span>Remise <b id="doc-rem">0,000 DT</b></span><span>HT après remise <b id="doc-net">0,000 DT</b></span>':''}<span>TVA <b id="doc-tva">0,000 DT</b></span><strong>Total TTC <b id="doc-ttc">0,000 DT</b></strong></div>
  <div class="row"><button type="button" class="btn ghost" onclick="CRM.closeForm()">Annuler</button><button class="btn">Enregistrer le document</button></div>`;

  CRM.$('modal').classList.add('open');
  CRM.$('form').querySelectorAll('input,select').forEach(el=>el.addEventListener('input',CRM.updateDocTotals));
  CRM.$('form').querySelector('[name=related]')?.addEventListener('change',CRM.prefillRelated);
  CRM.updateDocTotals();
};

CRM.docLineHTML = l => `<div class="doc-line">${CRM.prodInput(l.produit,'doc-product','CRM.docPickProduct(this.nextElementSibling)')}<input class="doc-qty" type="number" min="0.001" step="any" value="${l.qte??1}" oninput="CRM.updateDocTotals()"><input class="doc-price" type="number" min="0" step="any" value="${l.pu??''}" placeholder="Prix HT" oninput="CRM.updateDocTotals()"><button type="button" class="remove-line" onclick="this.closest('.doc-line').remove();CRM.updateDocTotals()">✕</button></div>`;

CRM.addDocLine=()=>{
  CRM.$('doc-lines').insertAdjacentHTML('beforeend',CRM.docLineHTML({}));
  CRM.$('doc-lines').lastElementChild.querySelectorAll('input,select').forEach(el=>el.addEventListener('input',CRM.updateDocTotals));
};

CRM.docPickProduct=s=>{
  const p=CRM.prodById(s.value);if(!p)return;
  const row=s.closest('.doc-line');
  row.querySelector('.doc-price').value=CRM.DOC_TYPES[CRM.docFormType]?.group==='achats'?(p.cump||p.prixAchat||p.prix||''):(p.prix||0);
  CRM.updateDocTotals();
};

CRM.readDocLines=()=>[...document.querySelectorAll('#doc-lines .doc-line')].map(row=>{
  const id=row.querySelector('.doc-product').value,p=CRM.db.produits.find(x=>x.id===id);
  return{produit:id,desc:p?.nom||'',qte:+row.querySelector('.doc-qty').value||0,pu:+row.querySelector('.doc-price').value||0};
}).filter(x=>x.produit&&x.qte>0);

CRM.readTva=()=>{
  const f=CRM.$('form'),sel=f.querySelector('[name=tvaChoice]');
  if(!sel)return 0;
  if(sel.value==='custom')return Math.min(100,Math.max(0,+f.querySelector('[name=tvaCustom]').value||0));
  return +sel.value||0;
};

CRM.onTvaChoice=()=>{
  const f=CRM.$('form'),sel=f.querySelector('[name=tvaChoice]'),c=f.querySelector('[name=tvaCustom]');
  c.style.display=sel.value==='custom'?'':'none';
  if(sel.value==='custom')c.focus();
  CRM.updateDocTotals();
};

CRM.setTva=v=>{
  const f=CRM.$('form'),sel=f.querySelector('[name=tvaChoice]'),c=f.querySelector('[name=tvaCustom]');
  if(!sel)return;
  v=+v;
  if([7,10,19].includes(v)){sel.value=String(v);c.style.display='none';}
  else{sel.value='custom';c.value=v;c.style.display='';}
};

CRM.calcDoc=(lignes,tva=0,remType='percent',remVal=0,timbre=0)=>{
  const ht=(lignes||[]).reduce((s,x)=>s+(+x.qte||0)*(+x.pu||0),0);
  let rem=remType==='amount'?(+remVal||0):ht*Math.min(100,Math.max(0,+remVal||0))/100;
  rem=Math.min(Math.max(rem,0),ht);
  const net=ht-rem,tv=net*tva/100;
  return{ht,rem,net,tv,timbre,ttc:net+tv+timbre};
};

CRM.readPayment=(fd,ttc)=>{
  const mode=fd.get('payMode')||'Espèces';
  if(mode==='Chèque')return{mode,numero:fd.get('chequeNum')||'',banque:fd.get('chequeBanque')||''};
  if(mode==='Facilité'){
    const acompte=Math.min(ttc,Math.max(0,+fd.get('acompte')||0));
    const nb=Math.max(1,Math.floor(+fd.get('nbEcheances')||1)),reste=ttc-acompte;
    return{mode,acompte,nbEcheances:nb,reste,echeance:reste/nb};
  }
  return{mode};
};

CRM.paymentHTML=d=>{
  const p=d.paiement;if(!p)return '';
  let extra='';
  if(p.mode==='Chèque')extra=(p.numero?' · N° '+CRM.esc(p.numero):'')+(p.banque?' · '+CRM.esc(p.banque):'');
  if(p.mode==='Facilité')extra=` · Acompte ${CRM.fmt(p.acompte)} · ${p.nbEcheances} échéance(s) de ${CRM.fmt(p.echeance)} (reste ${CRM.fmt(p.reste)})`;
  return `<p>Paiement : <b>${CRM.esc(p.mode)}</b>${extra}</p>`;
};

CRM.updateDocTotals=()=>{
  const f=CRM.$('form'),lines=CRM.readDocLines?CRM.readDocLines():[],tva=CRM.readTva();
  const rt=f.querySelector('[name=remiseType]')?.value||'percent',rv=+f.querySelector('[name=remiseValue]')?.value||0;
  const timbre=CRM.docFormType==='facture'?(+f.querySelector('[name=timbre]')?.value||0):0;
  const t=CRM.calcDoc(lines,tva,rt,rv,timbre);
  const set=(id,v)=>{const el=CRM.$(id);if(el)el.textContent=CRM.fmt(v);};
  set('doc-ht',t.ht);set('doc-rem',t.rem);set('doc-net',t.net);set('doc-tva',t.tv);set('doc-ttc',t.ttc);
  const mode=f.querySelector('[name=payMode]:checked')?.value;
  const ch=CRM.$('pay-cheque'),fa=CRM.$('pay-facilite');
  if(ch)ch.style.display=mode==='Chèque'?'':'none';
  if(fa)fa.style.display=mode==='Facilité'?'':'none';
  if(fa&&mode==='Facilité'){
    const ac=Math.min(t.ttc,Math.max(0,+f.querySelector('[name=acompte]').value||0));
    const nb=Math.max(1,Math.floor(+f.querySelector('[name=nbEcheances]').value||1)),reste=t.ttc-ac;
    set('pay-rest',reste);set('pay-each',reste/nb);
  }
};

CRM.prefillRelated=()=>{
  const id=CRM.$('form').querySelector('[name=related]')?.value,source=(CRM.db.documents||[]).find(x=>x.id===id);
  if(!source)return;
  const f=CRM.$('form'),party=f.querySelector('[name=party]');
  if(party)party.value=source.partyId||'';
  CRM.setTva(source.tva??19);
  if(f.querySelector('[name=remiseType]')){
    f.querySelector('[name=remiseType]').value=source.remiseType||'percent';
    f.querySelector('[name=remiseValue]').value=source.remiseValue||0;
  }
  const consumedTypes={bl_fournisseur:['bl_fournisseur'],bl_client:['bl_client'],facture_fournisseur:['facture_fournisseur'],facture:['facture']};
  const used={};
  (CRM.db.documents||[]).filter(x=>x.related===source.id&&x.status!=='Annulé'&&(consumedTypes[CRM.docFormType]||[]).includes(x.type)).forEach(x=>(x.lignes||[]).forEach(l=>used[l.produit]=(used[l.produit]||0)+(+l.qte||0)));
  let lines=(source.lignes||[]).map(l=>({...l,qte:Math.max(0,(+l.qte||0)-(used[l.produit]||0))})).filter(l=>l.qte>0);
  if(['avoir_client','avoir_fournisseur'].includes(CRM.docFormType))lines=(source.lignes||[]).map(l=>({...l}));
  const box=CRM.$('doc-lines');
  if(box){
    box.innerHTML=lines.map(CRM.docLineHTML).join('')||CRM.docLineHTML({});
    box.querySelectorAll('input,select').forEach(el=>el.addEventListener('input',CRM.updateDocTotals));
  }
  CRM.updateDocTotals();
};

CRM.checkLinkedQuantities=d=>{
  const quantityTypes=['bl_fournisseur','bl_client','facture_fournisseur','facture'];
  if(!quantityTypes.includes(d.type)||!d.related)return;
  const source=(CRM.db.documents||[]).find(x=>x.id===d.related);
  if(!source)return;
  const ordered={};
  (source.lignes||[]).forEach(l=>ordered[l.produit]=(ordered[l.produit]||0)+(+l.qte||0));
  const prior={};
  (CRM.db.documents||[]).filter(x=>x.id!==d.id&&x.type===d.type&&x.related===d.related&&x.status!=='Annulé').forEach(x=>(x.lignes||[]).forEach(l=>prior[l.produit]=(prior[l.produit]||0)+(+l.qte||0)));
  const current={};
  (d.lignes||[]).forEach(l=>current[l.produit]=(current[l.produit]||0)+(+l.qte||0));
  for(const [pid,q] of Object.entries(current)){
    const remaining=(ordered[pid]||0)-(prior[pid]||0);
    if(q>remaining){
      const product=CRM.db.produits.find(x=>x.id===pid);
      throw new Error(`Quantité supérieure au reste disponible pour ${product?.nom||'ce produit'}. Reste : ${remaining}.`);
    }
  }
};

CRM.fileAsDataURL=file=>new Promise(resolve=>{
  if(!file||!file.size){resolve('');return;}
  const reader=new FileReader();
  reader.onload=()=>resolve(String(reader.result||''));
  reader.onerror=()=>resolve('');
  reader.readAsDataURL(file);
});

CRM.submitDocForm=async e=>{
  e.preventDefault();
  const type=CRM.docFormType,meta=CRM.DOC_TYPES[type],fd=new FormData(e.target),partyId=fd.get('party');
  const party=(CRM.db[meta.party==='client'?'clients':'fournisseurs']||[]).find(x=>x.id===partyId),lignes=CRM.readDocLines();
  if(!party){alert('Veuillez choisir un tiers.');return;}
  if(!lignes.length){alert('Ajoutez au moins un produit avec une quantité valide.');return;}
  const tva=CRM.readTva(),isSale=meta.group==='ventes',rt=isSale?(fd.get('remiseType')||'percent'):'percent',rv=isSale?(+fd.get('remiseValue')||0):0;
  const timbre=type==='facture'?Math.max(0,+fd.get('timbre')||0):0;
  const fraisApproche=type==='bl_fournisseur'?Math.max(0,+fd.get('fraisApproche')||0):0;
  const t=CRM.calcDoc(lignes,tva,rt,rv,timbre),id=CRM.uid(),pay=isSale?CRM.readPayment(fd,t.ttc):null;
  if(type==='facture')CRM.TIMBRE=timbre;   // mémorisé comme valeur par défaut des prochaines factures
  const d={
    id,type,num:CRM.docSequence(type,fd.get('date')||CRM.today),date:fd.get('date')||CRM.today,partyId,timbre,fraisApproche,
    partyName:party.nom||CRM.label(party),tva,lignes,totalHT:t.ht,totalRemise:t.rem,
    totalHTNet:t.net,totalTVA:t.tv,totalTTC:t.ttc,remiseType:rt,remiseValue:rv,
    paiement:pay,status:fd.get('status')||'Brouillon',related:fd.get('related')||'',
    note:fd.get('note')||'',
    physicalReturn:fd.get('physicalReturn')==='on',stockApplied:false,createdAt:new Date().toISOString()
  };
  try{
    if(d.status==='Validé'){CRM.checkLinkedQuantities(d);CRM.applyDocumentStock(d);}
    CRM.db.documents.push(d);CRM.persist();CRM.closeForm();CRM.render();
  }catch(err){alert(err.message);}
};


CRM.applyDocumentStock = d => {
  if (d.stockApplied) return;

  const direction = ({
    bl_fournisseur: 1,
    avoir_client: d.physicalReturn ? 1 : 0,
    bl_client: -1,
    avoir_fournisseur: d.physicalReturn ? -1 : 0
  })[d.type] || 0;

  if (!direction) {
    if (['facture', 'avoir_client'].includes(d.type)) {
      CRM.recordSalesDocument(d);
    }
    d.stockApplied = true;
    return;
  }

  // Vérifier toutes les sorties avant de modifier le stock.
  if (direction < 0) {
    const need = {};
    for (const l of d.lignes) {
      need[l.produit] = (need[l.produit] || 0) + Number(l.qte || 0);
    }

    for (const [pid, q] of Object.entries(need)) {
      const p = CRM.db.produits.find(x => x.id === pid);
      if (p && Number(p.stock || 0) < q) {
        throw new Error(
          `Stock insuffisant pour ${p.nom}. Disponible : ${p.stock}. Quantité demandée : ${q}.`
        );
      }
    }
  }

  // Frais d'approche : répartis au prorata de la valeur de chaque ligne -> coût de revient unitaire
  const lineTotal = d.lignes.reduce((a, l) => a + Number(l.qte || 0) * Number(l.pu || 0), 0);
  const uplift = direction > 0 && lineTotal > 0 ? 1 + Number(d.fraisApproche || 0) / lineTotal : 1;

  for (const l of d.lignes) {
    const p = CRM.db.produits.find(x => x.id === l.produit);
    if (!p) continue;

    const qty = Number(l.qte || 0);
    const oldQty = Number(p.stock || 0);
    const oldCump = Number(p.cump ?? p.prixAchat ?? 0);
    const purchaseCost = Number(l.pu || 0) * uplift;

    if (direction > 0) {
      if (purchaseCost <= 0) {
        throw new Error(`Le prix d'achat de ${p.nom} doit être supérieur à zéro.`);
      }

      const oldValue = oldQty * oldCump;
      const incomingValue = qty * purchaseCost;
      const newQty = oldQty + qty;

      p.cump = oldCump > 0 && oldQty > 0
        ? (oldValue + incomingValue) / newQty
        : purchaseCost;

      p.stock = newQty;
    } else {
      p.stock = oldQty - qty;
      // Le CUMP ne change pas lors d'une sortie.
    }

    CRM.db.mouvements.push({
      id: CRM.uid(),
      date: d.date,
      produit: p.id,
      type: direction > 0 ? 'Entrée' : 'Sortie',
      qte: qty,
      prixUnitaire: direction > 0 ? purchaseCost : oldCump,
      cumpApres: Number(p.cump || 0),
      valeurApres: Number(p.stock || 0) * Number(p.cump || 0),
      note: `${CRM.DOC_TYPES[d.type].short} ${d.num}`,
      documentId: d.id
    });
  }

  if (['facture', 'avoir_client'].includes(d.type)) {
    CRM.recordSalesDocument(d);
  }

  d.stockApplied = true;
};


CRM.recordSalesDocument=d=>{
  if(!Array.isArray(CRM.db.ventes))CRM.db.ventes=[];
  const sign=d.type==='avoir_client'?-1:1,ratio=(d.totalHT>0&&d.totalHTNet!=null)?d.totalHTNet/d.totalHT:1;
  for(const l of d.lignes){
    const cump=CRM.cumpOf(CRM.prodById(l.produit));   // coût de revient au moment de la vente
    CRM.db.ventes.push({id:CRM.uid(),date:d.date,client:d.partyId,produit:l.produit,qte:sign*l.qte,total:sign*l.qte*l.pu*ratio,cout:sign*l.qte*cump,documentId:d.id});
  }
};

CRM.validateDocument=id=>{
  const d=CRM.db.documents.find(x=>x.id===id);if(!d)return;
  try{CRM.checkLinkedQuantities(d);CRM.applyDocumentStock(d);d.status='Validé';CRM.persist();CRM.render();}
  catch(e){alert(e.message);}
};

CRM.cancelDocument=id=>{
  const d=CRM.db.documents.find(x=>x.id===id);if(!d)return;
  if(d.stockApplied){alert('Ce document a déjà modifié le stock. Créez un document de retour/avoir pour corriger le mouvement.');return;}
  d.status='Annulé';CRM.persist();CRM.render();
};

CRM.openDocument=id=>{CRM.activeDocument=id;CRM.render();};
CRM.backToDocs=()=>{CRM.activeDocument=null;CRM.render();};

CRM.documentCard=d=>{
  const meta=CRM.DOC_TYPES[d.type]||{label:d.type,short:d.type};
  return `<tr class="workflow-table-row"><td><b>${CRM.esc(d.num)}</b><small class="subline">${CRM.esc(meta.short)}</small></td><td>${CRM.esc(d.partyName||'—')}</td><td>${new Date(d.date+'T00:00:00').toLocaleDateString('fr-FR')}</td><td>${CRM.badge(d.status)}</td><td><b>${CRM.fmt(d.totalTTC??d.total??0)}</b></td><td class="act"><button title="Consulter" onclick="CRM.openDocument('${d.id}')">↗</button><button title="Imprimer" onclick="CRM.printDocument('${d.id}')">🖨</button></td></tr>`;
};

CRM.workflowPage=(group)=>{
  const isBuy=group==='achats',types=Object.entries(CRM.DOC_TYPES).filter(([,m])=>m.group===group);
  const docs=(CRM.db.documents||[]).filter(d=>CRM.DOC_TYPES[d.type]?.group===group).sort((a,b)=>b.date.localeCompare(a.date));
  if(CRM.activeDocument){
    const d=CRM.db.documents.find(x=>x.id===CRM.activeDocument);
    if(d){
      const meta=CRM.DOC_TYPES[d.type];
      const related=d.related?CRM.db.documents.find(x=>x.id===d.related):null;
      CRM.paperDocId=d.id;
      return `<button class="btn ghost back" onclick="CRM.backToDocs()">${CRM.ico('back',16)} Retour à ${isBuy?'Achats':'Ventes'}</button>
      <div class="card doc-detail"><div class="doc-detail-head"><div><small>${meta.label}</small><h2>${CRM.esc(d.num)}</h2><p>${CRM.esc(d.partyName)} · ${new Date(d.date+'T00:00:00').toLocaleDateString('fr-FR')}</p></div><div>${CRM.badge(d.status)} ${d.paye?CRM.badge('Payée'):''}</div></div>
      <div class="toolbar"><button class="btn" onclick="CRM.printDocument('${d.id}')">${CRM.ico('print',16)} Imprimer / PDF</button>
      ${d.status!=='Validé'&&d.status!=='Annulé'?`<button class="btn success" onclick="CRM.validateDocument('${d.id}')">${CRM.ico('check',16)} Valider le document</button>`:''}
      ${d.type==='facture'&&d.status==='Validé'&&!d.paye?`<button class="btn ghost" onclick="CRM.markDocPaid('${d.id}')">${CRM.ico('wallet',16)} Marquer payée</button>`:''}
      ${d.status==='Brouillon'?`<button class="btn danger-soft" onclick="CRM.cancelDocument('${d.id}')">Annuler</button>`:''}</div>
      <p class="muted">${d.stockApplied?'Effets du document appliqués.':'Document non validé : aucun effet appliqué.'}${related?` · Document lié : <a class="lnk" onclick="CRM.openDocument('${related.id}')">${CRM.esc(related.num)}</a>`:''}${d.fraisApproche>0?` · Frais d'approche : ${CRM.fmt(d.fraisApproche)}`:''}</p></div>
      <div class="paper-wrap">${CRM.paperHTML(d,true)}</div>`;
    }
  }
  const total=docs.reduce((s,d)=>s+(+d.totalTTC||0),0);
  return `<div class="workflow-hero ${group}"><div><small>GESTION COMMERCIALE</small><h2>${isBuy?'Achats':'Ventes'}</h2><p>${isBuy?'Gérez les commandes fournisseurs, réceptions, factures et avoirs.':'Gérez les devis, commandes clients, livraisons, factures et avoirs.'}</p></div><div class="hero-icon">${CRM.ico(isBuy?'achats':'ventes',28)}</div></div>
  <div class="grid kpis workflow-kpis">${CRM.kpi('Documents',docs.length,{icon:'file'})}${CRM.kpi('Documents validés',docs.filter(d=>d.status==='Validé').length,{icon:'check',tone:'ok'})}${CRM.kpi(isBuy?'Total achats':'Total ventes',CRM.fmt(total),{icon:isBuy?'achats':'ventes',tone:'pe'})}</div>
  <div class="card"><div class="section-heading"><div><h3>Créer un document</h3><p>Choisissez le document à établir.</p></div></div><div class="action-grid">
  ${types.map(([type,m])=>`<button class="action-tile" onclick="CRM.openDocForm('${type}')"><span>${CRM.ico(({bc_fournisseur:'clipboard',bl_fournisseur:'box',facture_fournisseur:'receipt',avoir_fournisseur:'undo',devis:'file',bc_client:'cart',bl_client:'truckin',facture:'receipt',avoir_client:'undo'})[type],20)}</span><b>${m.short}</b><small>Créer un document</small></button>`).join('')}
  </div></div>
  <div class="card"><div class="section-heading"><div><h3>Historique ${isBuy?'des achats':'des ventes'}</h3><p>Retrouvez et consultez tous vos documents.</p></div><input class="table-search" placeholder="Rechercher…" oninput="CRM.filterWorkflow(this.value)"></div>
  <div class="table-wrap"><table><tr><th>Référence</th><th>${isBuy?'Fournisseur':'Client'}</th><th>Date</th><th>Statut</th><th>Total TTC</th><th></th></tr>${docs.length?docs.map(CRM.documentCard).join(''):'<tr><td colspan="6" class="empty">Aucun document pour le moment</td></tr>'}</table></div></div>`;
};

CRM.filterWorkflow=value=>{
  const q=value.toLowerCase();
  document.querySelectorAll('.workflow-table-row').forEach(r=>r.style.display=r.textContent.toLowerCase().includes(q)?'':'none');
};
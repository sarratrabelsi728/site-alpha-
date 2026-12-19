CRM.v['core/ui.js']=5;
// Composants partagés : tableau, badges, formulaire modal
const MONEY=['prix','prixAchat','total'];
const BADGES={Payée:'g',Actif:'g',Accepté:'g',OK:'g',Entrée:'g','En retard':'r',Refusé:'r',Inactif:'r',Rupture:'r','En attente':'o',Envoyé:'o',Prospect:'o',Alerte:'o',Sortie:'o','Client normal':'g','Client passager':'o'};
CRM.badge=s=>`<span class="badge ${BADGES[s]||''}">${CRM.esc(s)}</span>`;

CRM.cell=(p,k,v,row)=>{
 if(p.cellRender&&p.cellRender[k])return p.cellRender[k](v,row);
 const f=p.fields.find(x=>x[0]===k);
 if(f&&f[2]==='ref')return CRM.esc(CRM.name(f[3],v));
 if(f&&f[2]==='prod'){const q=CRM.prodById(v);return q?`<b>${CRM.esc(q.ref)}</b> ${CRM.esc(q.nom)}`:'—'}
 if(f&&f[2]==='image')return CRM.img(v,'thumb');
 if(MONEY.includes(k))return CRM.fmt(v);
 if(k==='statut'||(k==='type'&&BADGES[v]))return CRM.badge(v);
 return CRM.esc(v);
};

CRM.table=(id,rows,actions=true)=>{
 const p=CRM.pages[id];
 if(!rows.length)return '<div class="empty">Aucune donnée</div>';
 const head=p.cols.map(c=>`<th>${(p.fields.find(f=>f[0]===c)||[c,c])[1]}</th>`).join('');
 const body=rows.map(r=>`<tr class="${p.detail?'click':''} ${CRM.focus===r.id?'hl':''}" ${p.detail?`onclick="CRM.show('${id}','${r.id}')"`:''}>${p.cols.map(c=>`<td>${CRM.cell(p,c,r[c],r)}</td>`).join('')}${actions?
  `<td class="act"><button title="Modifier" onclick="event.stopPropagation();CRM.openForm('${id}','${r.id}')">${CRM.ico('edit',16)}</button><button class="del" title="Supprimer" onclick="event.stopPropagation();CRM.del('${id}','${r.id}')">${CRM.ico('trash',16)}</button></td>`:''}</tr>`).join('');
 return `<table><tr>${head}${actions?'<th></th>':''}</tr>${body}</table>`;
};


CRM.del = (id, rid) => {
  if (confirm('Supprimer cet élément ?')) {
    CRM.run(() => CRM.remove(id, rid));
  }
};


// filtre par catégorie (produits + stock)
CRM.catSelect=()=>`<div class="tb"><select onchange="CRM.cat=this.value;CRM.render()"><option value="">Toutes les catégories</option>${CRM.db.categories.map(c=>`<option value="${c.id}" ${c.id===CRM.cat?'selected':''}>${CRM.esc(c.nom)} (${CRM.db.produits.filter(p=>p.categorie===c.id).length})</option>`).join('')}</select></div>`;

// ----- lignes de devis / facture -----
CRM.lineRow=l=>`<div class="ln">${CRM.prodInput(l.produit,'pr','CRM.pickProd(this.nextElementSibling)')}<input class="desc" placeholder="Désignation" value="${CRM.esc(l.desc||'')}"><input class="qte" type="number" step="any" min="0" value="${l.qte??1}"><input class="pu" type="number" step="any" min="0" placeholder="P.U. HT" value="${l.pu??''}"><button type="button" title="Retirer" onclick="this.parentNode.remove()">${CRM.ico('x',16)}</button></div>`;
CRM.linesHTML=v=>`<div id="lines">${(v&&v.length?v:[{}]).map(CRM.lineRow).join('')}</div><button type="button" class="btn ghost sm" onclick="CRM.addLine()">${CRM.ico('plus',14)} Ligne</button>`;
CRM.addLine=()=>CRM.$('lines').insertAdjacentHTML('beforeend',CRM.lineRow({}));
CRM.pickProd=s=>{const p=CRM.prodById(s.value);if(!p)return;const r=s.parentNode;r.querySelector('.desc').value=p.nom;r.querySelector('.pu').value=p.prix};
CRM.readLines=()=>[...document.querySelectorAll('#lines .ln')].map(r=>({produit:r.querySelector('.pr').value,desc:r.querySelector('.desc').value,qte:+r.querySelector('.qte').value,pu:+r.querySelector('.pu').value})).filter(l=>l.desc||l.produit);

// ----- upload d'image (redimensionnée, stockée dans le champ) -----
CRM.readImg=inp=>{
 const f=inp.files[0];if(!f)return;
 const rd=new FileReader();
 rd.onload=()=>{const im=new Image();im.onload=()=>{
  const s=Math.min(1,600/Math.max(im.width,im.height)),c=document.createElement('canvas');
  c.width=im.width*s;c.height=im.height*s;c.getContext('2d').drawImage(im,0,0,c.width,c.height);
  inp.previousElementSibling.value=c.toDataURL('image/jpeg',.8)};im.src=rd.result};
 rd.readAsDataURL(f);
};

// ----- formulaire modal -----
CRM.openForm=(id,rid,preset)=>{
 CRM.docFormType=null;
 const p=CRM.pages[id];CRM.formPage=id;CRM.editing=rid||null;
 const r=rid?CRM.db[id].find(x=>x.id===rid):{...(p.defaults?p.defaults():{}),...(preset||{})};
 const inputs=p.fields.filter(f=>f[2]!=='computed').map(([k,l,t,o])=>{
  const v=r[k]??(t==='date'?CRM.today:'');
  let inp;
  if(t==='select')inp=`<select name="${k}">${o.map(x=>`<option ${String(x)===String(v)?'selected':''}>${x}</option>`).join('')}</select>`;
  else if(t==='ref')inp=`<select name="${k}" required><option value="">— choisir —</option>${CRM.sorted(CRM.db[o]).map(x=>`<option value="${x.id}" ${x.id===v?'selected':''}>${CRM.esc(CRM.label(x))}</option>`).join('')}</select>`;
  else if(t==='prod')inp=`${CRM.prodInput(v)}`.replace('<input type="hidden" class=""',`<input type="hidden" name="${k}"`);
  else if(t==='textarea')inp=`<textarea name="${k}" rows="${o||3}">${CRM.esc(v)}</textarea>`;
  else if(t==='image')inp=`<input name="${k}" value="${CRM.esc(v)}" placeholder="URL de l'image, ou choisir un fichier ↓"><input type="file" accept="image/*" onchange="CRM.readImg(this)">`;
  else if(t==='lines')inp=CRM.linesHTML(v);
  else inp=`<input name="${k}" type="${t==='opt'?'text':(['optNumber','numNull'].includes(t)?'number':(t||'text'))}" value="${CRM.esc(v)}" ${['number','optNumber','numNull'].includes(t)?'step="any"':''} ${['number','numNull'].includes(t)?'min="0"':''} ${['opt','optNumber','numNull'].includes(t)?'':'required'} ${o&&t==='numNull'?`placeholder="${CRM.esc(o)}"`:''}>`;
  return `<label>${l}</label>${inp}`;
 }).join('');
 CRM.$('form').className=p.fields.some(f=>f[2]==='lines')?'wide':'';
 CRM.$('form').innerHTML=`<h3>${rid?'Modifier':'Ajouter'} — ${p.label}</h3>${inputs}<div class="row"><button type="button" class="btn ghost" onclick="CRM.closeForm()">Annuler</button><button class="btn">Enregistrer</button></div>`;
 CRM.$('modal').classList.add('open');
};
CRM.closeForm=()=>{CRM.$('modal').classList.remove('open');CRM.docFormType=null;};


CRM.submitForm = async e => {
  e.preventDefault();

  const id = CRM.formPage;
  const p = CRM.pages[id];
  const d = Object.fromEntries(new FormData(e.target));

  p.fields.forEach(([k, , t]) => {
    if (t === 'number') d[k] = +d[k];
    if (t === 'optNumber') d[k] = d[k] === '' ? 0 : +d[k];
    if (t === 'numNull') d[k] = d[k] === '' || d[k] == null ? null : +d[k];
  });

  const lf = p.fields.find(f => f[2] === 'lines');
  if (lf) d[lf[0]] = CRM.readLines();
  if (p.beforeSave) {
    try { p.beforeSave(d, CRM.editing); }
    catch (err) { alert(err.message); return; }
  }

  const ok = await CRM.run(() =>
    CRM.editing
      ? CRM.update(id, CRM.editing, d)
      : CRM.create(id, d)
  );

  if (ok) CRM.closeForm();
};


// ----- carte KPI -----
CRM.kpi=(label,value,o={})=>`<div class="card kpi"><div class="kpi-top"><span>${label}</span><span class="kpi-ic ${o.tone||''}">${CRM.ico(o.icon||'dashboard',16)}</span></div><div class="kpi-val"><b>${value}</b>${o.badge!==undefined?(o.raw?o.badge:`<span class="delta ${o.bt==='ok'?'':o.bt||'nu'}">${o.badge}</span>`):''}</div>${o.sub?`<div class="kpi-sub">${o.sub}</div>`:''}</div>`;

// ----- infobulle des graphiques -----
(()=>{
 const tip=document.createElement('div');tip.id='tip';document.body.appendChild(tip);
 document.addEventListener('mousemove',e=>{
  const t=e.target.closest&&e.target.closest('[data-tip]');
  if(!t){tip.style.opacity=0;return}
  tip.innerHTML=t.getAttribute('data-tip');tip.style.left=e.clientX+'px';tip.style.top=e.clientY+'px';tip.style.opacity=1;
 });
 document.addEventListener('mouseleave',()=>tip.style.opacity=0);
})();

// ----- export CSV de la vue courante -----
CRM.exportCSV=()=>{
 const id=CRM.current,p=CRM.pages[id];let name=id,head,rows;
 const cell=v=>`"${String(v??'').replace(/<[^>]+>/g,'').replace(/"/g,'""')}"`;
 if(id==='dashboard'||id==='factures'){name='factures';head=['N°','Date','Client','Total TTC','Statut'];rows=CRM.allInvoices().map(f=>[f.num,f.date,CRM.name('clients',f.client),f.total,f.statut])}
 else if(id==='stock'){head=['Code','Produit','Prix de vente HT','Stock','CUMP','Valeur du stock','Stock d\'alerte','État'];rows=CRM.sorted(CRM.db.produits).map(x=>[x.ref,x.nom,x.prix,x.stock,CRM.cumpOf(x),(+x.stock||0)*CRM.cumpOf(x),CRM.seuilOf(x),CRM.stockState(x)])}
 else if(id==='rappels'){head=['Client','Produit','Rythme','Qté habituelle','Dernière commande','Prochaine commande','Rappel'];rows=CRM.habits().map(h=>[CRM.name('clients',h.client),CRM.prodById(h.produit)?.nom||'',CRM.rythme(h.interval),+h.qte.toFixed(2),h.last,h.next,CRM.reminderState(h.delta).label])}
 else if(id==='achats'||id==='ventes'||id==='documents'){const g=id;head=['Référence','Type','Tiers','Date','Statut','Total TTC'];rows=(CRM.db.documents||[]).filter(d=>g==='documents'||CRM.DOC_TYPES[d.type]?.group===g).map(d=>[d.num,CRM.DOC_TYPES[d.type]?.short||d.type,d.partyName,d.date,d.status,d.totalTTC])}
 else if(p&&p.cols){head=p.cols.map(c=>(p.fields.find(f=>f[0]===c)||[c,c])[1]);rows=CRM.db[id].map(r=>p.cols.map(c=>CRM.cell(p,c,r[c],r)))}
 else return;
 const csv='\ufeff'+[head,...rows].map(r=>r.map(cell).join(';')).join('\r\n');
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));a.download=`alpha-crm-${name}-${CRM.today}.csv`;document.body.appendChild(a);a.click();a.remove();
};

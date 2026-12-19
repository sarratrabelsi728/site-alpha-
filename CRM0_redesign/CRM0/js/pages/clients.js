// ----- période d'analyse (partagée par les fiches client) -----

CRM.v['pages/clients.js']=5;
CRM.label=CRM.label||(x=>[x.prenom,x.nom].filter(Boolean).join(' '));   // filet de sécurité
CRM.cp={preset:'12',from:'',to:''};
const isoDate=(y,m)=>`${y}-${String(m+1).padStart(2,'0')}-01`;

CRM.range=cid=>{
 const p=CRM.cp,to=CRM.today;
 if(p.preset==='custom')return{from:p.from||'0000-01-01',to:p.to||to};
 if(p.preset==='all'){const ds=CRM.db.ventes.filter(v=>v.client===cid).map(v=>v.date).sort();return{from:ds[0]||to,to}}
 const n=+p.preset,d=new Date(new Date().getFullYear(),new Date().getMonth()-(n-1),1);
 return{from:isoDate(d.getFullYear(),d.getMonth()),to};
};
CRM.setPreset=v=>{
 if(v==='custom'&&!CRM.cp.from){const r=CRM.range(CRM.detail);CRM.cp.from=r.from<'2000'?CRM.today:r.from;CRM.cp.to=r.to}
 CRM.cp.preset=v;CRM.render();
};
CRM.setRange=(k,v)=>{CRM.cp[k]=v;CRM.render()};

// total des achats par mois entre from et to
CRM.monthly=(vt,from,to)=>{
 const f=from<'2000'?(vt.map(v=>v.date).sort()[0]||to):from;
 let y=+f.slice(0,4),m=+f.slice(5,7)-1;const ey=+to.slice(0,4),em=+to.slice(5,7)-1,keys=[];
 while((y<ey||(y===ey&&m<=em))&&keys.length<240){keys.push([y,m]);m++;if(m>11){m=0;y++}}
 return keys.slice(-60).map(([y,m],i)=>{
  const k=`${y}-${String(m+1).padStart(2,'0')}`,d=new Date(y,m,1);
  return{label:d.toLocaleDateString('fr-FR',{month:'short'})+((m===0||i===0)?' '+String(y).slice(2):''),
         tip:d.toLocaleDateString('fr-FR',{month:'long',year:'numeric'}),
         v:vt.filter(x=>x.date.startsWith(k)).reduce((s,x)=>s+x.total,0)};
 });
};

CRM.register({id:'clients',label:'Clients',icon:'👥',
 cols:['nom','mobile','specialite','type'],
 fields:[
  ['nom','Nom'],['prenom','Prénom','opt'],['type','Type de client','select',['Client normal','Client passager']],
  ['fixe','Téléphone fixe','opt'],['mobile','Téléphone portable','opt'],['adresse','Adresse','opt'],['specialite','Spécialité','opt']],
 defaults:()=>({type:'Client normal'}),
 sort:CRM.byName,
 cellRender:{nom:(v,r)=>`<b>${CRM.esc(CRM.label(r))}</b>`},

 // ----- fiche client -----
 detail:r=>{
  const {from,to}=CRM.range(r.id),p=CRM.cp;
  const all=CRM.db.ventes.filter(v=>v.client===r.id);
  const vt=all.filter(v=>v.date>=from&&v.date<=to);
  const series=CRM.monthly(vt,from,to);
  const total=vt.reduce((s,v)=>s+v.total,0);
  const last=all.map(v=>v.date).sort().pop();
  const kv=(k,v)=>`<tr><th>${k}</th><td>${v?CRM.esc(v):'<span style="color:var(--m)">—</span>'}</td></tr>`;
  const initials=(CRM.label(r)||'?').split(' ').map(w=>w[0]).slice(0,2).join('').toUpperCase();

  // produits achetés (sur la période)
  const agg={};
  vt.forEach(v=>{const a=agg[v.produit]||(agg[v.produit]={id:v.produit,qte:0,total:0,n:0,last:''});a.qte+=v.qte;a.total+=v.total;a.n++;if(v.date>a.last)a.last=v.date});
  const prods=Object.values(agg).sort((a,b)=>b.total-a.total).map(a=>{
   const pr=CRM.db.produits.find(x=>x.id===a.id);
   return `<tr class="${pr?'click':''}" ${pr?`onclick="CRM.show('produits','${pr.id}')"`:''}><td><b>${pr?CRM.esc(pr.nom):'Produit supprimé'}</b><br><small style="color:var(--m)">${pr?CRM.esc(pr.ref):''}</small></td><td>${a.qte}</td><td>${a.n}</td><td>${new Date(a.last).toLocaleDateString('fr-FR')}</td><td><b>${CRM.fmt(a.total)}</b></td></tr>`}).join('');
  const opt=(v,l)=>`<option value="${v}" ${p.preset===v?'selected':''}>${l}</option>`;

  return `
  <div class="grid two" style="grid-template-columns:1fr 2fr">
   <div class="card">
    <div class="av">${CRM.esc(initials)}</div>
    <h3 style="font-size:22px;margin:12px 0 6px">${CRM.esc(CRM.label(r))}</h3>
    ${CRM.badge(r.type)}
    <table class="kv" style="margin-top:16px">
     ${kv('Nom',r.nom)}${kv('Prénom',r.prenom)}${kv('Téléphone fixe',r.fixe)}${kv('Téléphone portable',r.mobile)}${kv('Adresse',r.adresse)}${kv('Spécialité',r.specialite)}
    </table>
    <div class="toolbar" style="margin-top:18px"><button class="btn ghost" onclick="CRM.openForm('clients','${r.id}')">${CRM.ico('edit',16)} Modifier</button></div>
   </div>
   <div class="card">
    <div class="periodbar"><h3 style="margin:0;flex:1">Achats du client</h3>
     <select onchange="CRM.setPreset(this.value)">${opt('3','3 derniers mois')}${opt('6','6 derniers mois')}${opt('12','12 derniers mois')}${opt('24','24 derniers mois')}${opt('all','Depuis le début')}${opt('custom','Période personnalisée')}</select>
     ${p.preset==='custom'?`<input type="date" value="${p.from}" onchange="CRM.setRange('from',this.value)"> → <input type="date" value="${p.to}" onchange="CRM.setRange('to',this.value)">`:''}
    </div>
    <div class="stats">
     <div><small>Total acheté</small><b>${CRM.fmt(total)}</b></div>
     <div><small>Achats</small><b>${vt.length}</b></div>
     <div><small>Produits différents</small><b>${prods?Object.keys(agg).length:0}</b></div>
     <div><small>Dernier achat</small><b>${last?new Date(last).toLocaleDateString('fr-FR'):'—'}</b></div>
    </div>
    ${CRM.lineChart(series.map(s=>s.label),series.map(s=>s.v),series.map(s=>s.tip))}
   </div>
  </div>
  <div class="card"><h3>Produits achetés</h3>${prods?`<table><tr><th>Produit</th><th>Quantité</th><th>Achats</th><th>Dernier achat</th><th>Montant</th></tr>${prods}</table>`:'<div class="empty">Aucun produit acheté sur cette période</div>'}</div>${CRM.clientHabitHTML(r.id)}`;
 }});
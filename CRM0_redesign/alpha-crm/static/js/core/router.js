CRM.v['core/router.js']=5;
// Navigation + affichage (liste, page personnalisée ou fiche détail)
CRM.go=(id,focus)=>{
 CRM.current=id;CRM.detail=null;CRM.activeDocument=null;CRM.focus=focus||null;CRM.query='';CRM.pg=0;CRM.$('q').value='';
 if(id!=='produits'&&id!=='stock')CRM.cat='';
 CRM.render();
};
// pagination des longues listes (le catalogue compte plusieurs milliers de produits)
CRM.PAGE=100;CRM.pg=0;
CRM.paginate=rows=>{
 const n=rows.length,pages=Math.max(1,Math.ceil(n/CRM.PAGE));
 if(CRM.pg>=pages)CRM.pg=pages-1;if(CRM.pg<0)CRM.pg=0;
 const s=CRM.pg*CRM.PAGE,go=d=>`CRM.pg+=${d};CRM.render();window.scrollTo(0,0)`;
 return{rows:rows.slice(s,s+CRM.PAGE),html:n>CRM.PAGE?`<div class="pager"><button class="btn ghost sm" ${CRM.pg?'':'disabled'} onclick="${go(-1)}">‹ Précédent</button><span>Page ${CRM.pg+1} / ${pages} · ${n.toLocaleString('fr-FR')} éléments</span><button class="btn ghost sm" ${CRM.pg<pages-1?'':'disabled'} onclick="${go(1)}">Suivant ›</button></div>`:''};
};
CRM.show=(id,rid)=>{CRM.current=id;CRM.detail=rid;window.scrollTo(0,0);CRM.render()};
CRM.back=()=>{CRM.detail=null;CRM.render()};

// affiche l'erreur dans la page au lieu de rester vide
CRM.safe=f=>{
 try{return f()}
 catch(e){console.error(e);return `<div class="card"><h3>⚠️ Erreur d'affichage</h3><p>${CRM.esc(e.message)}</p><p style="color:var(--m);margin-top:8px">Un fichier est probablement manquant ou ancien (par ex. <b>js/core/charts.js</b> et sa ligne &lt;script&gt; dans <b>index.html</b>). Remplace-le, puis Ctrl+F5.</p></div>`}
};

CRM.render=()=>{
 const id=CRM.current,p=CRM.pages[id];
 CRM.$('nav').innerHTML='<div class="navlbl">Menu</div>'+CRM.order.map(k=>{const x=CRM.pages[k];return `<a class="${k===id?'on':''}" onclick="CRM.go('${k}')">${CRM.ico(k,19)}<span>${x.label}</span></a>`}).join('');
 CRM.$('date').textContent=new Date().toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
 const row=CRM.detail&&p.detail?CRM.db[id].find(x=>x.id===CRM.detail):null;
 if(!row)CRM.detail=null;
 CRM.$('title').textContent=row?(CRM.label(row)||row.num):p.label;
 CRM.$('add').style.display=(p.custom||row)?'none':'';
 CRM.$('searchbox').style.display=((p.custom&&!p.search)||row)?'none':'';
 CRM.$('export').style.display=(row||!(p.custom?['dashboard','stock','achats','ventes','documents','rappels'].includes(id):true))?'none':'';
 if(row){CRM.$('view').innerHTML=`<button class="btn ghost back" onclick="CRM.back()">${CRM.ico('back',16)} Retour : ${p.label}</button>${CRM.safe(()=>p.detail(row))}`;return}
 if(p.custom){CRM.$('view').innerHTML=CRM.safe(()=>p.render());return}
 CRM.$('view').innerHTML=CRM.safe(()=>{
  let rows=CRM.db[id].filter(r=>p.cols.some(c=>String(CRM.cell(p,c,r[c],r)).replace(/<[^>]+>/g,'').toLowerCase().includes(CRM.query)));
  if(p.filter)rows=p.filter(rows);
  if(p.sort)rows=[...rows].sort(p.sort);
  const pg=CRM.paginate(rows);
  return `${p.toolbar?p.toolbar():''}<div class="card">${CRM.table(id,pg.rows)}${pg.html}</div>`;
 });
};
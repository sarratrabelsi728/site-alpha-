CRM.v['core/charts.js']=6;
// Graphiques SVG sans dépendance : courbes lissées, barres, anneau
const C={p:'#0b4a9e',p2:'#1f6fd8',sky:'#7cc7f4',peach:'#f4a26b',violet:'#8b8fef',grid:'#e8eef6',txt:'#8a98ad'};
CRM.COLORS=C;

// échelle « ronde »
CRM.niceScale=(max,ticks=4)=>{
 if(!(max>0))return{top:1,step:.25};
 const rough=max/ticks,mag=10**Math.floor(Math.log10(rough)),r=rough/mag;
 const step=(r<=1?1:r<=2?2:r<=2.5?2.5:r<=5?5:10)*mag;
 return{top:step*Math.ceil(max/step),step};
};
CRM.short=v=>{const a=Math.abs(v);return a>=1e6?(v/1e6).toLocaleString('fr-FR',{maximumFractionDigits:1})+' M':a>=1000?(v/1000).toLocaleString('fr-FR',{maximumFractionDigits:1})+' k':String(Math.round(v*10)/10)};

// courbe lisse (Bézier) sans dépassement vertical
CRM.smooth=pts=>{
 if(pts.length<2)return pts.length?`M${pts[0][0]},${pts[0][1]}`:'';
 let d=`M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
 for(let i=0;i<pts.length-1;i++){
  const p0=pts[i-1]||pts[i],p1=pts[i],p2=pts[i+1],p3=pts[i+2]||p2,t=.18;
  const lo=Math.min(p1[1],p2[1]),hi=Math.max(p1[1],p2[1]);
  const c1y=Math.min(hi,Math.max(lo,p1[1]+(p2[1]-p0[1])*t)),c2y=Math.min(hi,Math.max(lo,p2[1]-(p3[1]-p1[1])*t));
  d+=` C${(p1[0]+(p2[0]-p0[0])*t).toFixed(1)},${c1y.toFixed(1)} ${(p2[0]-(p3[0]-p1[0])*t).toFixed(1)},${c2y.toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
 }
 return d;
};

// Courbe(s) lissée(s) avec aire et infobulle — séries : [{name,color,values,area}]
CRM.areaChart=(labels,series,o={})=>{
 const n=labels.length,W=720,H=270,L=50,R=16,T=16,B=34,all=series.flatMap(s=>s.values),max=Math.max(...all,0);
 if(!max||n<1)return `<div class="empty">${o.empty||'Aucune donnée sur cette période'}</div>`;
 const {top,step}=CRM.niceScale(max),uid='ac'+Math.random().toString(36).slice(2,7);
 const x=i=>n===1?L+(W-L-R)/2:L+i*(W-L-R)/(n-1),y=v=>T+(H-T-B)*(1-v/top);
 let g='';for(let v=0;v<=top+1e-9;v+=step)g+=`<line x1="${L}" x2="${W-R}" y1="${y(v)}" y2="${y(v)}" stroke="${C.grid}" ${v?'stroke-dasharray="3 5"':''}/><text x="${L-10}" y="${y(v)+4}" text-anchor="end" font-size="11" fill="${C.txt}">${CRM.short(v)}</text>`;
 const every=Math.ceil(n/10),xl=labels.map((l,i)=>i%every?'':`<text x="${x(i)}" y="${H-10}" text-anchor="middle" font-size="11" fill="${C.txt}">${CRM.esc(l)}</text>`).join('');
 const paths=series.map((s,k)=>{
  const pts=s.values.map((v,i)=>[x(i),y(v)]),line=CRM.smooth(pts);
  const area=s.area&&n>1?`<path d="${line} L${x(n-1).toFixed(1)},${y(0)} L${x(0).toFixed(1)},${y(0)} Z" fill="url(#${uid}${k})"/>`:'';
  return `<linearGradient id="${uid}${k}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${s.color}" stop-opacity=".22"/><stop offset="1" stop-color="${s.color}" stop-opacity="0"/></linearGradient>${area}<path d="${line}" fill="none" stroke="${s.color}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`;
 }).join('');
 const slot=n===1?W:(W-L-R)/(n-1);
 const cols=labels.map((l,i)=>{
  const tip=`<b>${CRM.esc((o.tips&&o.tips[i])||l)}</b>${series.map(s=>`<i style="background:${s.color}"></i>${CRM.esc(s.name)} : ${CRM.fmt(s.values[i])}<br>`).join('')}`;
  return `<g><line class="chart-hover" x1="${x(i)}" x2="${x(i)}" y1="${T}" y2="${H-B}" stroke="#b7c9e0" stroke-dasharray="4 4"/>${series.map(s=>`<circle class="chart-hover" cx="${x(i)}" cy="${y(s.values[i])}" r="5.5" fill="#fff" stroke="${s.color}" stroke-width="3"/>`).join('')}<rect class="hit" x="${x(i)-slot/2}" y="${T}" width="${slot}" height="${H-T-B}" data-tip="${CRM.esc(tip)}"/></g>`;
 }).join('');
 return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img">${g}${paths}${xl}${cols}</svg>`;
};

// Courbe simple (fiche client) — conserve l'ancienne signature
CRM.lineChart=(labels,values,tips)=>CRM.areaChart(labels,[{name:'Achats',color:C.p2,values,area:true}],{tips,empty:'Aucun achat sur cette période'});

// Histogramme arrondi
CRM.barChart=(labels,values,o={})=>{
 const n=labels.length,W=720,H=240,L=50,R=10,T=14,B=32,max=Math.max(...values,0);
 if(!max)return '<div class="empty">Aucune vente sur cette période</div>';
 const {top,step}=CRM.niceScale(max),slot=(W-L-R)/n,bw=Math.min(26,slot*.52),y=v=>T+(H-T-B)*(1-v/top);
 let g='';for(let v=0;v<=top+1e-9;v+=step)g+=`<line x1="${L}" x2="${W-R}" y1="${y(v)}" y2="${y(v)}" stroke="${C.grid}" ${v?'stroke-dasharray="3 5"':''}/><text x="${L-10}" y="${y(v)+4}" text-anchor="end" font-size="11" fill="${C.txt}">${CRM.short(v)}</text>`;
 const hi=values.indexOf(max);
 const bars=values.map((v,i)=>{
  const cx=L+slot*i+slot/2,h=Math.max(v?4:0,y(0)-y(v)),r=Math.min(7,bw/2);
  const tip=`<b>${CRM.esc((o.tips&&o.tips[i])||labels[i])}</b>${CRM.fmt(v)}`;
  return `<g><path class="bar-r" fill="${i===hi?C.p:'#2f6fc4'}" d="M${cx-bw/2},${y(0)} v${-(h-r)} a${r},${r} 0 0 1 ${r},${-r} h${bw-2*r} a${r},${r} 0 0 1 ${r},${r} v${h-r} z"/><rect class="hit" x="${cx-slot/2}" y="${T}" width="${slot}" height="${H-T-B}" data-tip="${CRM.esc(tip)}"/><text x="${cx}" y="${H-10}" text-anchor="middle" font-size="11" fill="${C.txt}">${CRM.esc(labels[i])}</text></g>`;
 }).join('');
 return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img">${g}${bars}</svg>`;
};

// Anneau avec valeur centrale
CRM.donut=(items,center,sub='')=>{
 const tot=items.reduce((s,i)=>s+i.value,0),R=70,SW=24,CIRC=2*Math.PI*R;
 if(!tot)return '<div class="empty">Aucune donnée</div>';
 let off=0;
 const seg=items.filter(i=>i.value>0).map(i=>{
  const len=i.value/tot*CIRC,gap=items.filter(k=>k.value>0).length>1?3:0;
  const s=`<circle cx="100" cy="100" r="${R}" fill="none" stroke="${i.color}" stroke-width="${SW}" stroke-linecap="butt" stroke-dasharray="${Math.max(len-gap,.5)} ${CIRC}" stroke-dashoffset="${-off}" transform="rotate(-90 100 100)" data-tip="${CRM.esc(`<b>${i.label}</b>${i.value} (${Math.round(i.value/tot*100)} %)`)}" style="cursor:pointer"/>`;
  off+=len;return s;
 }).join('');
 return `<svg viewBox="0 0 200 200" role="img"><circle cx="100" cy="100" r="${R}" fill="none" stroke="#eef3fa" stroke-width="${SW}"/>${seg}<text x="100" y="${sub?100:106}" text-anchor="middle" font-size="30" font-weight="700" fill="#10233f">${center}</text>${sub?`<text x="100" y="120" text-anchor="middle" font-size="11" fill="${C.txt}">${sub}</text>`:''}</svg>`;
};

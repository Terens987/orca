// =====================================================================
// PV DE LA SEMAINE EN PDF (remplace l'Excel du lundi) : page 1 = résumé pour la subdivision, puis le PV de chaque jour
// fenêtre prête à imprimer : « Enregistrer en PDF »
// =====================================================================
const PVH_CSS = `@page{size:A4;margin:12mm}*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
html,body{width:100%;overflow:hidden}body{font:10.5pt/1.35 Arial,"Liberation Sans",sans-serif;color:#1d2733;margin:0}
.pg{page-break-after:always;break-after:page}.pg:last-child{page-break-after:auto;break-after:auto}
.top{display:flex;justify-content:space-between;font-size:8.5pt;color:#555;border-bottom:1.5pt solid #1f3a5f;padding-bottom:5px}
h1{font-size:17pt;color:#1f3a5f;margin:12px 0 2px}.sub{color:#555;font-size:9.5pt;margin-bottom:12px}
.week{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px;margin-bottom:14px}.day{min-width:0;overflow-wrap:anywhere;border:1px solid #d5dde8;border-radius:4px;min-height:80px;padding:5px}
.day h3{margin:0 0 5px;font-size:9.5pt;color:#1f3a5f}.day h3 span{font-weight:normal;color:#777}.day.calm{background:#f6f8fb}.day.calm i{font-size:8.5pt;color:#999}
.c{display:block;font-size:8pt;line-height:1.2;border-radius:3px;padding:3px 4px;margin-bottom:3px}.c.e{background:#e3f0f5;color:#174f63}.c.m{background:#fbe4e2;color:#8e1d16;font-weight:bold}.c.t{background:#f5eedb;color:#5e4500}
.grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:12px}.card{border:1px solid #d5dde8;border-radius:5px;padding:10px 12px;break-inside:avoid}
.card h2{margin:0 0 8px;font-size:11pt;display:flex;justify-content:space-between;align-items:baseline}.card h2 small{font-size:8.5pt;font-weight:normal;color:#666}
.med{border-color:#e6b4af;background:#fdf5f4;grid-column:1/3}.med h2{color:#8e1d16}.med .row{display:flex;gap:28px;margin-bottom:6px}.med .row div{font-size:8.5pt;color:#666}.med .row b{display:block;font-size:13pt;color:#1d2733}
.ext h2{color:#174f63}.tec h2{color:#5e4500}.ext .l{display:grid;grid-template-columns:58px 1fr auto;gap:2px 8px;font-size:9.5pt}.ext .l span:last-child{color:#666;text-align:right}
.tec p{margin:0 0 6px;font-size:9.5pt}.tec p b{color:#5e4500;margin-right:4px}.none{color:#888;font-style:italic;font-size:9.5pt}
.foot{font-size:8pt;color:#777;margin-top:10px}
.kpi{display:flex;gap:8px;margin-bottom:12px}.kpi div{flex:1;min-width:0;border:1px solid #d5dde8;border-radius:4px;padding:5px 9px;font-size:8.5pt;color:#555}.kpi b{display:block;font-size:15pt;color:#1d2733}.kpi small{color:#1f6f8b}.kpi .m b{color:#b3261e}
table{width:100%;border-collapse:collapse}td{padding:5px 6px;border-bottom:1px solid #e6eaf0;vertical-align:top}td.h{width:15%;white-space:nowrap;font-weight:bold}td.h small{font-weight:normal;color:#1f6f8b;display:block}
td.k{width:13%}td.k span{font-size:8pt;font-weight:bold;padding:1px 6px;border-radius:3px;background:#eef2f7;color:#1f3a5f;white-space:nowrap}
tr.insp td.k span,tr.ext td.k span{background:#e3f0f5;color:#174f63}tr.rel td.k span{background:#fdf0e3;color:#8a4b0f}tr.med td.k span{background:#fbe4e2;color:#8e1d16}
.d{color:#555;font-size:9pt;margin-top:2px}.ob{color:#1f3a5f;font-size:9pt;margin-top:2px;font-style:italic}tr.night td{background:#1f3a5f;color:#fff;font-weight:bold;font-size:9pt;padding:4px 8px}
h4{font-size:10.5pt;color:#1f3a5f;margin:14px 0 6px}.vcs{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:8px}.vc{display:flex;gap:10px;border:1px solid #d5dde8;border-radius:5px;padding:7px 10px;break-inside:avoid}
.tri{font-weight:bold;padding:2px 7px;border-radius:3px;height:fit-content;background:#e3ecf6}.vc em{color:#b3261e;font-style:normal;font-weight:bold;font-size:8pt}`;
// mots qui signalent une panne ou un défaut dans un commentaire d'inspection
const PVH_PANNE = /\b(HS|hors service|d[ée]faut|panne|cass[ée]|endommag|fissur|ne fonctionne|[àa] changer|[àa] remplacer|FOD|ampoule|grill[ée])/i;
const PVH_J = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'], PVH_JC = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
const pvhH = m => D(m);
// lignes du PV telles qu'affichées dans l'application (mêmes lignes, même ordre), avec libellé et détail séparés
function pvhLines(dt) {
  const k = date; date = dt; let html = ''; try { html = viewPV(); } finally { date = k; }
  const box = document.createElement('div'); box.innerHTML = html;
  box.querySelectorAll('.hbtn,.xbtns,.gesel,.xpill,button').forEach(n => n.remove()); box.querySelectorAll('br').forEach(n => n.replaceWith(' · '));
  const cl = t => String(t || '').replace(/↺\s*\d+/g, '').replace(/\s+/g, ' ').trim(), out = [];
  box.querySelectorAll('.tl > .ti, .tl > .tlnight').forEach(n => {
    if (n.classList.contains('tlnight')) return out.push({ night: cl(n.textContent) });
    const tt = n.querySelector('.tt'), lb = n.querySelector('.lb'), det = n.querySelector('.det'), ob = n.querySelector('textarea.tob');
    let time = cl(tt && tt.textContent), iso = ''; { const m = time.match(/^(.+?)\s*\(iso ([^)]+)\)/); if (m) { time = m[1]; iso = m[2]; } } if (time === '—') time = '';
    let d = cl(det && det.textContent); if (/oucher/.test(d)) d = d.split('·').map(s => s.trim()).filter(s => !/oucher/.test(s)).join(' · ');
    if (/^À faire$/.test(d)) d = 'non renseignée'; if (/^À compléter/.test(d)) d = d.replace(/^À compléter :/, 'non renseigné :').split(' · ')[0];
    out.push({ time, iso, label: cl(lb && lb.textContent).replace(/ à faire$/, ' : non fait'), det: d, obs: ob ? (ob.value || ob.textContent || '').trim() : '', kind: [...n.classList].find(c => c.startsWith('k-')) || '', hasx: n.classList.contains('hasx') });
  });
  return out;
}
// ce qui intéresse la subdivision pour un jour : extensions / ouvertures anticipées, MEDEVAC, faits techniques (sans la routine)
function pvhFaits(dt) {
  const r = C(dt), d = S.days[dt] || {}, ext = [], meds = [], tec = [];
  if (!r.empty && r.mainExt && r.closeInitial > r.tdsEnd) ext.push({ dt, a: r.tdsEnd, b: r.closeInitial, vol: r.mainExt.vol || '?', what: 'Extension' });
  if (!r.empty && r.mainOuv && r.openReal < r.tdsStart) ext.push({ dt, a: r.openReal, b: r.tdsStart, vol: r.mainOuv.vol || '?', what: 'Ouverture anticipée' });
  for (const m of r.meds || []) meds.push({ dt, ind: m.ind || '?', bria: m.briaMin, tot: m.totMin, fin: m.totMin != null ? m.totMin + 15 : null, ctrl: m.ctrl || '' });
  const seen = {};
  for (const e of d.events || []) { if (!e.text || sinceRoutine(e.text) || /^\s*(appel du bria|infos? à|tot\b)/i.test(e.text)) continue;
    const k = e.time || ''; if (seen[k] && seen[k].text.length >= e.text.length) continue; seen[k] = e; }
  for (const e of Object.values(seen)) tec.push({ dt, t: e.time || '', text: e.text.trim() });
  // panne ou défaut noté seulement dans le commentaire d'une inspection de piste (ex. « FAE 11 toujours en défaut », « 1 PAPI 11 HS »)
  for (const [k, lab] of [['im', 'Inspection du matin'], ['ia', 'Inspection de l\'après-midi']]) { const i = (d.insp || {})[k], c = String((i && i.comment) || '').trim();
    if (c && PVH_PANNE.test(c)) tec.push({ dt, t: i.time || '', text: `${lab} : ${c}`, chip: c }); }
  tec.sort((a, b) => a.t.localeCompare(b.t));
  return { ext, meds, tec };
}
function pvhResume(days, num) {
  const F2 = dt => `${PVH_JC[days.indexOf(dt)]} ${+dt.slice(8)}`, all = days.map(pvhFaits);
  const ext = all.flatMap(x => x.ext), meds = all.flatMap(x => x.meds), tec = all.flatMap(x => x.tec), totExt = ext.reduce((t, x) => t + (x.b - x.a), 0);
  const cases = days.map((dt, i) => { const f = all[i], chips = [...f.tec.map(t => { const x = t.chip || t.text; return `<span class="c t">${esc(t.t ? t.t + ' ' : '')}${esc(x.slice(0, 28))}${x.length > 28 ? '…' : ''}</span>`; }),
    ...f.ext.map(x => `<span class="c e">${esc(x.what)} ${esc(x.vol)}</span>`), ...f.meds.map(m => `<span class="c m">MEDEVAC ${esc(m.ind)}</span>`)];
    return `<div class="day${chips.length ? '' : ' calm'}"><h3>${PVH_JC[i]} <span>${+dt.slice(8)}</span></h3>${chips.join('') || '<i>RAS</i>'}</div>`; }).join('');
  const medH = meds.map(m => `<div class="card med"><h2>MEDEVAC hors horaires ATS · ${esc(m.ind)} <small>${PVH_J[days.indexOf(m.dt)].toLowerCase()} ${+m.dt.slice(8)}</small></h2>
    <div class="row"><div>Appel BRIA<b>${F(m.bria)}</b></div><div>Décollage<b>${m.tot != null ? F(m.tot) : '—'}</b></div><div>Ouverture<b>${F(m.bria)} – ${m.fin != null ? F(m.fin) : 'en cours'}</b></div>${m.ctrl ? `<div>Contrôleur rappelé<b>${esc(m.ctrl)}</b></div>` : ''}</div></div>`).join('');
  return `<section class="pg"><div class="top"><b>Service de la Navigation Aérienne PF · DCA_${esc(SITE.code)}</b><span>${esc(num)} · Page 1</span></div>
    <h1>Semaine ${weekNo(days[0])}</h1><div class="sub">Du ${longDate(days[0])} au ${longDate(days[6])} · heures locales · extensions, MEDEVAC et faits techniques</div>
    <div class="week">${cases}</div>
    <div class="grid">${medH}
      <div class="card ext"><h2>Extensions horaires <small>${ext.length ? ext.length + ' · ' + pvhH(totExt) + ' au total' : ''}</small></h2>${ext.length ? `<div class="l">${ext.map(x => `<b>${F2(x.dt)}</b><span>${F(x.a)} – ${F(x.b)} · ${x.what === 'Extension' ? '' : x.what + ' · '}${esc(x.vol)}</span><span>${pvhH(x.b - x.a)}</span>`).join('')}</div>` : '<p class="none">Aucune extension cette semaine.</p>'}</div>
      <div class="card tec"><h2>Faits techniques <small>${tec.length || ''}</small></h2>${tec.length ? tec.map(t => `<p><b>${F2(t.dt)}${t.t ? ' · ' + esc(t.t) : ''}</b>${esc(t.text)}</p>`).join('') : '<p class="none">Rien à signaler.</p>'}</div>
    </div><div class="foot">Non repris : état de piste (RCC / RWYCC), bonbonnes, fermetures ATS simples. Le détail complet suit, une page par jour.</div></section>`;
}
function pvhJour(dt, i, num) {
  const r = C(dt), L = pvhLines(dt), TAG = { 'k-prise': ['srv', 'Service'], 'k-fin': ['srv', 'Service'], 'k-insp': ['insp', 'Piste'], 'k-rel': ['rel', 'Relève'], 'k-med': ['med', 'MEDEVAC'], 'k-medfin': ['med', 'MEDEVAC'], 'k-lundi': ['insp', 'Lundi'] };
  const rows = L.map(l => { if (l.night) return `<tr class="night"><td colspan="3">${esc(l.night)}</td></tr>`;
    let [c, t] = TAG[l.kind] || ['ev', 'Événement']; if (l.hasx) [c, t] = ['ext', 'Extension'];
    return `<tr class="${c}"><td class="h">${esc(l.time)}${l.iso ? `<small>iso ${esc(l.iso)}</small>` : ''}</td><td class="k"><span>${t}</span></td><td><b>${esc(l.label)}</b>${l.det ? `<div class="d">${esc(l.det)}</div>` : ''}${l.obs ? `<div class="ob">Observation : ${esc(l.obs)}</div>` : ''}</td></tr>`; }).join('');
  const kpi = r.empty ? '<p class="none">Pas de TdS saisi pour ce jour.</p>' : `<div class="kpi"><div>Ouverture ATS<b>${F(r.openReal)}</b>${r.mainOuv && r.openReal < r.tdsStart ? `<small>anticipée, prévue ${F(r.tdsStart)}</small>` : ''}</div><div>Fermeture prévue<b>${F(r.tdsEnd)}</b></div>${r.closeInitial > r.tdsEnd ? `<div>Après extension<b>${F(r.closeInitial)}</b><small>${esc((r.mainExt || {}).vol || '')}, +${r.closeInitial - r.tdsEnd} min</small></div>` : ''}${(r.medOrdered || []).length ? `<div class="m">Fermeture finale (MEDEVAC)<b>${r.medPending ? 'en cours' : F(r.closeFinal)}</b></div>` : ''}</div>`;
  const vac = (r.vac || []).map(v => `<div class="vc"><span class="tri" style="background:${color(v.tri)}">${esc(v.tri)}</span><div><b>${pvhH(v.effective)}</b> de travail effectif<div class="d">${v.work.filter(w => w.e != null).map(w => `${F(w.s)}–${F(w.e)}${w.kind === 'med' ? ' <em>MEDEVAC</em>' : ''}`).join(' · ')}</div></div></div>`).join('');
  return `<section class="pg"><div class="top"><b>Service de la Navigation Aérienne PF · DCA_${esc(SITE.code)}</b><span>${esc(num)} · Page ${i + 2}</span></div>
    <h1>${esc(longDate(dt).replace(/^./, c => c.toUpperCase()))}</h1><div class="sub">Procès-verbal journalier · aérodrome de ${esc(SITE.nom || SITE.code)} · heures locales</div>
    ${kpi}<table>${rows || '<tr><td class="none">Aucune ligne au PV ce jour.</td></tr>'}</table>${vac ? `<h4>Contrôleurs</h4><div class="vcs">${vac}</div>` : ''}</section>`;
}
function exportWeekPdf(anyDate) {
  const mon = E.addDays(anyDate, -((new Date(anyDate + 'T12:00').getDay() + 6) % 7)), days = [0, 1, 2, 3, 4, 5, 6].map(k => E.addDays(mon, k));
  const num = `PV-${mon.slice(2, 4)}-${String(weekNo(mon)).padStart(3, '0')} DCA-${SITE.code}`;
  const name = `PV-${mon.slice(2, 4)}-${String(weekNo(mon)).padStart(2, '0')}_DCA_${SITE.code}_du_${mon.slice(8, 10)}${mon.slice(5, 7)}_au_${days[6].slice(8, 10)}${days[6].slice(5, 7)}${days[6].slice(0, 4)}`;
  const w = window.open('', '_blank'); if (!w) { toast('Fenêtre bloquée : autorise les fenêtres pour ce site'); return ''; }
  w.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${esc(name)}</title><style>${PVH_CSS}</style></head><body>${pvhResume(days, num)}${days.map((dt, i) => pvhJour(dt, i, num)).join('')}<script>setTimeout(()=>print(),400)<\/script></body></html>`);
  w.document.close(); return name + '.pdf';
}
window.exportWeekPdf = exportWeekPdf;

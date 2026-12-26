function viewINS() {
  const me = S.user, canAll = isISP(me) || licAll();
  const elvs = [...new Set(Object.values(S.days || {}).flatMap(d => (d.instr || []).map(x => x.elv)))];
  const list = canAll ? elvs : elvs.filter(t => t === me);
  if (!insSel || !list.includes(insSel)) insSel = list[0] || null;
  const ss = insSel ? insSessions(insSel) : [], tot = ss.reduce((t, x) => t + (x.segs || []).reduce((u, g) => u + segMin(g), 0), 0);
  return `<div class="top"><h1>Instruction</h1></div>
  ${list.length ? `<div class="instab">${list.map(t => `<button type="button" class="${t === insSel ? 'on' : ''}" data-insel="${t}">${triTag(t)} ${esc(nameOf(t))}</button>`).join('')}</div>
  <div class="box"><div class="since-h"><h2 style="margin:0">Carnet de suivi · ${esc(nameOf(insSel))}</h2><span class="note">${ss.length} séance${ss.length > 1 ? 's' : ''} · ${D(tot)} au micro</span><button type="button" class="qk" data-inspdf="${insSel}">Exporter le carnet (PDF)</button></div>
  <div class="scroll"><table class="ltab carnet"><thead><tr><th>Date</th><th>Instructeur · horaires</th><th>Situations</th><th>Remarques</th></tr></thead><tbody>${ss.slice().reverse().map(x => `<tr data-gopv="${x.dt}"><td>${DJ[dow(x.dt)]} ${shortDate(x.dt)}/${x.dt.slice(2, 4)}</td><td>${triTag(x.ins)}<div class="note">${(x.segs || []).map(g => esc(g.s) + '–' + esc(g.e)).join('<br>')}</div></td><td>${esc(x.sit || '').replace(/\n/g, '<br>')}</td><td>${esc(x.rem || '').replace(/\n/g, '<br>')}</td></tr>`).join('')}</tbody></table></div></div>`
  : `<div class="empty">Aucune séance pour l'instant. Une séance se saisit depuis le PV du jour, bouton « Instruction ».</div>`}`;
}
document.addEventListener('click', e => {
  const s = e.target.closest('[data-insel]'); if (s) { insSel = s.dataset.insel; return render(); }
  const p = e.target.closest('[data-inspdf]'); if (!p) return;
  const elv = p.dataset.inspdf, ss = insSessions(elv); const w = window.open('', '_blank'); if (!w) return toast('Fenêtre bloquée : autorise les fenêtres pour ce site');
  const X = s => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\n/g, '<br>');
  w.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Carnet de suivi ${X(nameOf(elv))}</title><style>@page{size:A4;margin:12mm}body{font:11px Arial,sans-serif;margin:0}h1{font-size:15px;margin:0 0 4px}p{margin:0 0 10px;color:#555}table{border-collapse:collapse;width:100%}th{background:#eee;text-align:left}th,td{border:1px solid #999;padding:5px 6px;vertical-align:top}td:first-child{white-space:nowrap;width:110px}</style></head><body>
  <h1>Carnet de suivi d'instruction — ${X(nameOf(elv))} (${X(elv)})</h1><p>${X(SITE.tour)} · ${ss.length} séance(s) · édité le ${todayISO().split('-').reverse().join('/')}</p>
  <table><thead><tr><th>Instructeur · horaires</th><th>Situations</th><th>Remarques</th></tr></thead><tbody>${ss.map(x => `<tr><td><b>${X(x.ins)}</b> · ${x.dt.split('-').reverse().join('/')}<br>${(x.segs || []).map(g => X(g.s) + '–' + X(g.e)).join('<br>')}</td><td>${X(x.sit)}</td><td>${X(x.rem)}</td></tr>`).join('')}</tbody></table><script>setTimeout(()=>print(),300)<\/script></body></html>`);
  w.document.close();
});
// service hors TdS (PV uniquement) : un contrôleur vient travailler en plus, ou remplace un collègue sur une partie de la journée
function editSUP(id) {
  if (locked()) return;
  const d = day(), x = id ? (d.sup || []).find(y => y.id === id) : {};
  if (id && !x) return;
  const tris = S.roster.map(r => r.tri), inTds = ((effTds() || {}).ctrls || []).map(c => c.tri);
  modal(id ? 'Modifier le remplacement' : 'Remplacement', `<div class="fg"><div><label for="stri">Contrôleur</label><select id="stri" name="tri" required><option value="">— choisir —</option>${tris.map(t => `<option ${t === x.tri ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></div>
  <div><label for="srepl">Remplace</label><select id="srepl" name="repl"><option value="">Personne (renfort)</option>${inTds.map(t => `<option ${t === x.repl ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></div></div>
  <div class="fg">${timeField('ss', 'Début', x.s, true)}${timeField('se', 'Fin', x.e, true)}</div>
  <div><label for="swhy">Motif</label><input id="swhy" name="why" value="${esc(x.why || '')}" placeholder="ex. vol FONYY, malade…"></div>
  <p class="note">Compte uniquement dans le PV et les heures effectives, le TdS ne change pas. Si un collègue est remplacé, ses heures sur ce créneau lui sont retirées.</p>`, f => {
    if (!f.tri) return toast('Choisir le contrôleur'), false;
    if (!f.ss || !f.se || badTime(f.ss, f.se)) return toast('Heures invalides (HH:MM)'), false;
    if (f.repl && f.repl === f.tri) return toast('Un contrôleur ne peut pas se remplacer lui-même'), false;
    const n = { tri: f.tri, repl: f.repl || '', s: normT(f.ss), e: normT(f.se), why: f.why.trim() };
    d.sup ||= [];
    if (id) { log(d, 'sup', 'Remplacement modifié', JSON.stringify(x), JSON.stringify(n)); Object.assign(x, n); }
    else { n.id = 's' + Date.now().toString(36); d.sup.push(n); log(d, 'sup', 'Remplacement ajouté', '', JSON.stringify(n)); }
  }, id ? '<button type="button" class="danger" data-supdel="' + id + '">Supprimer</button>' : '');
}
document.addEventListener('click', e => { const b = e.target.closest('[data-supdel]'); if (!b) return; const d = day(); const x = (d.sup || []).find(y => y.id === b.dataset.supdel); if (!x) return; d.sup = d.sup.filter(y => y !== x); log(d, 'sup', 'Remplacement supprimé', JSON.stringify(x), ''); save(); const xb = document.querySelector('#dlg [data-x]'); if (xb) xb.click(); render(); });
function editATS(id) {
  if (locked()) return;
  const d = day(), r = C();
  if (r.empty) return toast('Saisir d\'abord le TDS du jour');
  const f = id ? (d.ats || []).find(x => x.id === id) : { type: 'ext', fact: 'deg' };
  setTimeout(() => { const pb = $('#prevbox'); if (pb) { pb.dataset.v = f.prev || ''; atsCalc(); } }, 0);
  modal(id ? 'Modifier la fiche ATS' : 'Nouvelle fiche — horaires ATS', `
  <label>Type</label><div class="seg" style="margin-bottom:10px"><label><input type="radio" name="type" value="ext" ${f.type === 'ext' ? 'checked' : ''}><span>Extension horaire</span></label><label><input type="radio" name="type" value="ouv" ${f.type === 'ouv' ? 'checked' : ''}><span>Ouverture anticipée</span></label></div>
  <div class="fg"><div><label for="vol">N° de vol</label><input id="vol" name="vol" value="${esc(f.vol)}" required autocapitalize="characters"></div></div>
  <div class="x-ext"><div class="fg"><div><label>Facteur limitant</label><div class="seg"><label><input type="radio" name="fact" value="dec" ${f.fact === 'dec' ? 'checked' : ''}><span>Décollage</span></label><label><input type="radio" name="fact" value="arr" ${f.fact === 'arr' ? 'checked' : ''}><span>Atterrissage</span></label><label><input type="radio" name="fact" value="deg" ${f.fact !== 'dec' && f.fact !== 'arr' ? 'checked' : ''}><span>Dégagement</span></label></div></div>${timeField('mvt', f.fact === 'dec' ? 'Heure du décollage' : 'Heure du posé', f.mvt)}</div>
  </div>
  <div class="x-ouv"><div class="fg">${timeField('open', 'Heure d\'ouverture ATS', f.open)}${timeField('prise', 'Prise de service (vide = 15 min avant)', f.prise)}<div><label for="motif">Motif</label><input id="motif" name="motif" value="${esc(f.motif)}"></div></div></div>
  <div id="prevbox" class="prevbox"></div>
  <div class="calc" id="atscalc"></div>`, x => {
    if (!x.vol) return toast('N° de vol requis'), false;
    if (badTime(x.mvt, x.open, x.prise)) return toast('Heure invalide (HH:MM)'), false;
    const n = x.type === 'ext' ? { type: 'ext', vol: x.vol.toUpperCase(), mvt: normT(x.mvt), fact: x.fact, by: f.by || S.user, prev: x.prev || '' } : { type: 'ouv', vol: x.vol.toUpperCase(), open: normT(x.open), prise: normT(x.prise), motif: x.motif, by: f.by || S.user, prev: x.prev || '' };
    if (n.type === 'ext' && !n.mvt) return toast('Heure du mouvement requise'), false;
    if (n.type === 'ouv' && !n.open) return toast('Heure d\'ouverture requise'), false;
    d.ats ||= [];
    const sum = o => o.type === 'ext' ? `${o.vol} ${o.fact} ${o.mvt}` : `${o.vol} ouv ${o.open} ${o.motif || ''}`;
    if (id) { log(d, 'fin', 'Fiche ATS modifiée', sum(f), sum(n)); Object.keys(f).forEach(k => k !== 'id' && delete f[k]); Object.assign(f, n); }
    else { n.id = uid(); d.ats.push(n); log(d, n.type === 'ext' ? 'fin' : 'prise', 'Fiche ATS créée', '', sum(n)); }
  }, id ? `<button type="button" data-del-ats="${id}">Supprimer</button>` : '');
  atsCalc();
}
function atsCalc() {
  const fm = $('#dlg'); if (!fm || !$('#atscalc')) return;
  { const lb = fm.querySelector('label[for=mvt]'), fc = fm.querySelector('input[name=fact]:checked'); if (lb && fc) lb.textContent = fc.value === 'dec' ? 'Heure du décollage' : fc.value === 'arr' ? 'Heure de l\'atterrissage' : 'Heure du posé'; }
  const r = C(), type = fm.type.value;
  fm.querySelectorAll('.x-ext').forEach(n => n.hidden = type !== 'ext');
  fm.querySelectorAll('.x-ouv').forEach(n => n.hidden = type !== 'ouv');
  { const pb = $('#prevbox'), tg = atsTarget(date, type), cur = (fm.querySelector('input[name=prev]:checked') || {}).value || pb.dataset.v || '';
    pb.innerHTML = tg && tg !== S.user ? `<label>${type === 'ouv' ? 'Ouverture anticipée' : 'Extension'} : ${tg} (${type === 'ouv' ? 'J1' : 'J2'}) est concerné. Prévenu ?</label><div class="seg"><label><input type="radio" name="prev" value="oui" ${cur === 'oui' ? 'checked' : ''}><span>Oui, prévenu</span></label><label><input type="radio" name="prev" value="non" ${cur !== 'oui' ? 'checked' : ''}><span>Pas encore</span></label></div>` : ''; }
  let txt = '';
  if (type === 'ext') {
    const m = P(fm.mvt.value);
    if (m == null) txt = `Fin ATS prévue au TDS : ${F(r.tdsEnd)}`;
    else { const mv = E.after(m, r.tdsStart), c = fm.fact.value === 'dec' || fm.fact.value === 'arr' ? mv + 15 : mv; txt = `Fermeture ATS = ${F(c)} (iso ${F(r.tdsEnd)}) · ${c > r.tdsEnd ? 'dépassement ' + D(c - r.tdsEnd) : 'pas de dépassement'}${fm.fact.value === 'dec' ? ' — décollage + 15 min' : fm.fact.value === 'arr' ? ' — atterrissage + 15 min' : ' — heure du posé'}`; }
  } else {
    const o = P(fm.open.value);
    txt = o == null ? `Ouverture prévue au TDS : ${F(r.tdsStart)}` : `Ouverture ATS = ${F(o)} (iso ${F(r.tdsStart)}) · ${o < r.tdsStart ? 'anticipation ' + D(r.tdsStart - o) : 'pas d\'anticipation'}`;
  }
  $('#atscalc').textContent = txt;
}
document.addEventListener('input', e => { if (e.target.closest('#dlg') && $('#atscalc')) atsCalc(); if (e.target.closest('#dlg') && $('#medcalc')) medCalc(); });
document.addEventListener('change', e => { if (e.target.closest('#dlg') && $('#atscalc')) atsCalc(); if (e.target.closest('#dlg') && $('#medcalc')) medCalc(); });
document.addEventListener('click', e => {
  const b = e.target.closest('[data-del-ats]'); if (!b) return;
  const d = day(), f = d.ats.find(x => x.id === b.dataset.delAts); log(d, f.type === 'ext' ? 'fin' : 'prise', 'Fiche ATS supprimée', f.vol, ''); d.ats = d.ats.filter(x => x !== f); save(); close(); render();
});


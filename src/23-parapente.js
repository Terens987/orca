// =====================================================================
// ACTIVITÉ PARAPENTE (PV du jour) : parapentistes (liste partagée S.para, modifiable par tous, le chef est averti des ajouts),
// nombre de voiles, début, fin ; numéros visibles sur la ligne du PV ; alerte 30 min avant le coucher du soleil si une activité est encore en cours
// Les noms et numéros sont dans la base (S.para, day().para), jamais dans le code.
// =====================================================================
S.para ||= [];
const paraNorm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const paraTel = p => (p.tels || []).join(' ou ');
// coucher du soleil (minute locale) à l'aérodrome, calcul astronomique standard
function sunsetMin(iso) {
  const lat = SITE.lat != null ? SITE.lat : -16.4444, lon = SITE.lon != null ? SITE.lon : -151.7514, d = new Date(iso + 'T12:00:00Z');
  const n = Math.round((d - Date.UTC(d.getUTCFullYear(), 0, 1)) / 864e5) + 1, g = 2 * Math.PI / 365 * (n - 1), r = Math.PI / 180;
  const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const dec = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const ha = Math.acos(Math.cos(90.833 * r) / (Math.cos(lat * r) * Math.cos(dec)) - Math.tan(lat * r) * Math.tan(dec)) / r;
  return Math.round(((720 - 4 * (lon - ha) - eq + SITE.utcOff * 60) % 1440 + 1440) % 1440);
}
const paraWho = a => (a.who || []).map(w => `${w.nom}${w.tel ? ' ' + w.tel : ''}`).join(', ');
const paraLabel = a => `${(a.who || []).map(w => w.nom).join(', ') || 'Parapente'} · ${a.voiles || '?'} voile${+a.voiles > 1 ? 's' : ''} · ${a.deb || '?'} – ${a.fin || 'en cours'}`;
// alerte : activité sans heure de fin, aujourd'hui, à partir de 30 min avant le coucher du soleil
function paraAlert() {
  if (date !== todayISO()) return '';
  const open = (day().para || []).filter(a => !a.fin); if (!open.length) return '';
  const cs = sunsetMin(date), now = P(nowHM()); if (now == null || now < cs - 30) return '';
  const fja = cs + 30;
  return open.map(a => `<div class="pvalert para" role="alert"><div class="pva-i" aria-hidden="true">!</div><div class="pva-c"><b>Parapente toujours en cours</b>
    <p>Coucher du soleil ${F(cs)}, fin du jour aéronautique ${F(fja)}${now < fja ? ` (dans ${fja - now} min)` : ' : dépassée'}. ${esc(paraWho(a))}</p>
    <div class="pva-b"><button type="button" class="pri" data-paraend="${a.id}">Noter la fin</button><button type="button" data-para="${a.id}">Ouvrir</button></div></div></div>`).join('');
}
function editPara(id) {
  if (locked()) return;
  const d = day(), a = id ? (d.para || []).find(x => x.id === id) : null;
  let sel = a ? (a.who || []).map(w => Object.assign({}, w)) : [];
  modal(a ? 'Modifier l\'activité parapente' : 'Activité parapente', `
    <div><label for="pa_q">Parapentistes</label><div class="pa-box"><span id="pa_sel"></span><input id="pa_q" autocomplete="off" placeholder="Tape un nom…" aria-describedby="pa_hint"></div>
    <div id="pa_sug" class="pa-sug" role="listbox"></div><div class="note" id="pa_hint">Tape les premières lettres : ORCA propose les parapentistes avec leur numéro.</div></div>
    <div class="fg"><div><label for="pa_v">Nombre de voiles</label><input id="pa_v" name="voiles" type="number" min="1" max="99" inputmode="numeric" value="${esc(a ? a.voiles : '1')}" required></div>
    ${timeField('deb', 'Début LT', a ? a.deb : nowHM(), true)}${timeField('fin', 'Fin LT', a ? a.fin : '', false)}</div>
    <p class="note">La fin peut se remplir plus tard. Zone de vol : celle de l'AIP, rien à saisir.</p>`, f => {
      if (!sel.length) { toast('Choisis au moins un parapentiste'); return false; }
      const o = { id: a ? a.id : uid(), who: sel, voiles: String(f.voiles || '1'), deb: f.deb || '', fin: f.fin || '', by: a ? a.by : S.user };
      (d.para ||= []); const i = d.para.findIndex(x => x.id === o.id); const before = i >= 0 ? paraLabel(d.para[i]) : '';
      if (i >= 0) d.para[i] = o; else d.para.push(o);
      log(d, 'para:' + o.id, a ? 'Modification' : 'Activité parapente', before, paraLabel(o)); save(); render();
    }, a ? `<button type="button" class="danger" data-paradel="${a.id}">Supprimer</button>` : '');
  const box = document.getElementById('pa_sel'), q = document.getElementById('pa_q'), sug = document.getElementById('pa_sug');
  const drawSel = () => { box.innerHTML = sel.map((w, k) => `<span class="pa-chip">${esc(w.nom)}${w.tel ? ` <small>${esc(w.tel)}</small>` : ''}<button type="button" aria-label="Retirer ${esc(w.nom)}" data-pax="${k}">×</button></span>`).join(''); };
  const drawSug = () => { const t = paraNorm(q.value); if (!t) { sug.innerHTML = ''; return; }
    const L = S.para.filter(p => paraNorm(p.nom).includes(t) && !sel.some(w => paraNorm(w.nom) === paraNorm(p.nom))).sort((x, y) => paraNorm(x.nom).indexOf(t) - paraNorm(y.nom).indexOf(t) || x.nom.localeCompare(y.nom)).slice(0, 6);
    const exact = S.para.some(p => paraNorm(p.nom) === t);
    sug.innerHTML = L.map(p => `<button type="button" role="option" data-pap="${esc(p.id)}"><b>${esc(p.nom)}</b><small>${esc(paraTel(p))}</small></button>`).join('')
      + (exact || (L.length && t.length < 4) ? '' : `<div class="pa-new"><span>Nouveau : <b>${esc(q.value.trim())}</b></span><input id="pa_tel" type="tel" inputmode="tel" placeholder="Numéro (facultatif)"><button type="button" data-panew>Ajouter à la liste</button></div>`); };
  drawSel(); q.addEventListener('input', drawSug);
  q.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); const b = sug.querySelector('[data-pap]'); if (b) b.click(); } });
  document.getElementById('ov').addEventListener('click', e => {
    const p = e.target.closest('[data-pap]'); if (p) { const x = S.para.find(y => y.id === p.dataset.pap); if (x) sel.push({ nom: x.nom, tel: paraTel(x) }); q.value = ''; drawSel(); drawSug(); q.focus(); return; }
    const rm = e.target.closest('[data-pax]'); if (rm) { sel.splice(+rm.dataset.pax, 1); drawSel(); drawSug(); return; }
    if (e.target.closest('[data-panew]')) { const nom = q.value.trim().replace(/\s+/g, ' ').slice(0, 40), tel = ((document.getElementById('pa_tel') || {}).value || '').trim().slice(0, 40);
      if (!nom) return; const np = { id: uid(), nom, tels: tel ? [tel] : [], by: S.user, at: stamp() }; S.para.push(np);
      if (!isChef() && typeof notify === 'function') notify('chef', `${S.user} a ajouté un parapentiste : ${nom}${tel ? ' (' + tel + ')' : ''}`, 'pv');
      sel.push({ nom, tel }); q.value = ''; save(); drawSel(); drawSug(); q.focus(); }
  });
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-a="newpara"]'); if (b) return editPara();
  const o = e.target.closest('[data-para]'); if (o) return editPara(o.dataset.para);
  const en = e.target.closest('[data-paraend]'); if (en) { const d = day(), a = (d.para || []).find(x => x.id === en.dataset.paraend); if (!a) return; const before = paraLabel(a); a.fin = nowHM(); log(d, 'para:' + a.id, 'Fin', before, paraLabel(a)); save(); render(); toast('Fin notée à ' + a.fin); return; }
  const del = e.target.closest('[data-paradel]'); if (del) return ask('Supprimer cette activité parapente ?', 'Elle disparaît du PV du jour.', 'Supprimer', () => { const d = day(), a = (d.para || []).find(x => x.id === del.dataset.paradel); d.para = (d.para || []).filter(x => x.id !== del.dataset.paradel); if (a) log(d, 'para:' + a.id, 'Suppression', paraLabel(a), ''); close(); save(); render(); });
});

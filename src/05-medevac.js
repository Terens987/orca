// =====================================================================
// MEDEVAC hors horaires ATS
// =====================================================================
function viewMED() {
  const d = day(), r = C();
  const list = (r.meds || []).slice().sort((a, b) => (a.briaMin ?? 1e9) - (b.briaMin ?? 1e9)).map(m => `<div class="card"><h3>MEDEVAC ${esc(m.ind || '?')}<button data-emed="${m.id}">Modifier</button></h3>
    <dl class="kv"><dt>Contrôleur rappelé</dt><dd>${m.ctrl ? triTag(m.ctrl) : '<span style="color:var(--warn)">à renseigner</span>'}</dd><dt>Appel BRIA</dt><dd>${F(m.briaMin)}</dd><dt>Infos transmises</dt><dd>${F(m.infoMin)}${m.infoMin != null ? ` · SSLIA niv. ${esc(m.sslia || '?')} · dern. inspection ${esc(m.lastInsp || '?')}` : ''}</dd><dt>TOT</dt><dd>${F(m.totMin)}</dd><dt>Fermeture ATS finale</dt><dd>${m.finMin == null ? 'en attente du TOT' : F(m.finMin) + (m.finMin >= 1440 ? ' (' + shortDate(E.addDays(date, 1)) + ')' : '')}</dd>
    <dt>Pause</dt><dd>${m.pause != null ? D(m.pause) + ` (${F(m.prevClose)}–${F(m.briaMin)})` : '—'}</dd><dt>Travail supplémentaire</dt><dd>${D(m.extra)}</dd></dl></div>`).join('');
  return `<div class="top"><h1>MEDEVAC hors horaires ATS</h1>${dateNav()}</div><p class="note" style="margin-top:-6px">Nuit du ${longDate(date)} au ${shortDate(E.addDays(date, 1))}. Saisie possible même si le PV est clôturé ; chaque étape est datée à sa date réelle.</p>
  ${r.empty ? '<div class="warn">Pas de TDS ce jour : la fermeture ATS initiale ne peut pas être calculée.</div>' : `<div class="kpis"><div class="kpi"><span>Fermeture ATS initiale</span><b>${F(r.closeInitial)}</b></div><div class="kpi y"><span>Fermeture ATS finale</span><b>${r.medPending ? 'en cours' : F(r.closeFinal)}</b></div></div>`}
  <div class="acts" style="margin-bottom:12px"><button class="pri" data-a="newmed">Nouveau MEDEVAC</button></div><div class="cards">${list || '<div class="empty">Aucun MEDEVAC cette nuit.</div>'}</div>`;
}
function lastInspTime() {
  const ins = (day().insp) || {}; const ts = ['ia', 'im'].map(k => ins[k] && ins[k].time).filter(Boolean);
  return ts.sort().pop() || '';
}
function editMED(id, focus) {
  const d = day(), r = C();
  if (r.empty) return toast('Saisir d\'abord le TDS du jour');
  const m = id ? (d.med || []).find(x => x.id === id) : { ind: 'RHL15', sslia: '1', ctrl: (typeof astreinte === 'function' && astreinte(date)) || '' };
  const ctrls = ((effTds() || {}).ctrls || []).map(c => c.tri).filter(Boolean);
  modal(id ? 'MEDEVAC ' + (m.ind || '') : 'Nouveau MEDEVAC', `
  <div class="fg"><div><label for="ind">Indicatif</label><input id="ind" name="ind" value="${esc(m.ind)}" placeholder="RHL15" required autocapitalize="characters"></div>
  <div><label for="ctrl">Contrôleur rappelé</label><select id="ctrl" name="ctrl" required><option value="">— choisir —</option>${ctrls.map(t => `<option ${t === m.ctrl ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></div></div>
  <div class="fg">${timeField('bria', '1. Appel du BRIA (fin de pause)', m.bria)}${timeField('info', '2. Infos transmises au pilote : dernière inspection de piste + niveau SSLIA', m.info)}</div>
  <div class="fg"><div><label for="sslia">Niveau SSLIA</label><select id="sslia" name="sslia"><option value="">—</option>${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => `<option ${String(n) === String(m.sslia) ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
  <div><label for="lastInsp">Heure dernière inspection de piste</label><input id="lastInsp" name="lastInsp" class="hm" inputmode="numeric" autocomplete="off" maxlength="5" value="${esc(m.lastInsp || lastInspTime())}" placeholder="HH:MM"></div></div>
  <div class="fg">${timeField('tot', '3. TOT (décollage réel)', m.tot)}<div><label for="stayed">Encore à la tour à l'appel du BRIA ?</label><select id="stayed" name="stayed"><option value="" ${m.stayed !== 'oui' ? 'selected' : ''}>Non : rentré puis rappelé (pause)</option><option value="oui" ${m.stayed === 'oui' ? 'selected' : ''}>Oui : resté à la tour, pas de pause</option></select></div></div>
  <div class="calc" id="medcalc"></div>`, f => {
    if (!f.ind) return toast('Indicatif requis'), false;
    if (!f.ctrl) return toast('Sélectionner le contrôleur rappelé'), false;
    if (!f.bria) return toast('Heure d\'appel du BRIA requise'), false;
    if (badTime(f.bria, f.info, f.tot, f.lastInsp)) return toast('Heure invalide (HH:MM)'), false;
    const n = { ind: f.ind.toUpperCase(), ctrl: f.ctrl, bria: normT(f.bria), info: normT(f.info), sslia: f.sslia, lastInsp: normT(f.lastInsp), tot: normT(f.tot), stayed: f.stayed || '' };
    d.med ||= [];
    if (id) { for (const k in n) log(d, 'med:' + id, k, m[k], n[k]); Object.assign(m, n); }
    else { n.id = uid(); d.med.push(n); log(d, 'med:' + n.id, 'Création', '', `${n.ind} ${n.ctrl} BRIA ${n.bria}`); }
  }, id ? `<button type="button" data-del-med="${id}">Supprimer</button>` : '');
  medCalc();
  const fx = { info: 'info', tot: 'tot', bria: 'bria' }[focus]; if (fx && $('#' + fx)) { const el = $('#' + fx); el.focus(); el.scrollIntoView({ block: 'center' }); }
}
function medCalc() {
  const fm = $('#dlg'), c = $('#medcalc'); if (!fm || !c) return;
  const r = C();
  const b = P(fm.bria.value), t = P(fm.tot.value), i = P(fm.info.value);
  if (b == null) { c.textContent = `Fermeture ATS initiale : ${F(r.closeInitial)}. Saisir l'heure d'appel du BRIA.`; return; }
  const bm = E.after(b, r.closeInitial), im = i == null ? null : E.after(i, bm), tm = t == null ? null : E.after(t, im ?? bm);
  c.textContent = tm == null ? `Reprise du travail à ${F(bm)} · fermeture finale calculée au TOT + 15 min` : `Fermeture ATS finale = ${F(tm + 15)}${tm + 15 >= 1440 ? ' (J+1)' : ''} · travail supplémentaire ${D(tm + 15 - bm)}`;
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-del-med]'); if (!b) return;
  const d = day(), m = d.med.find(x => x.id === b.dataset.delMed); log(d, 'pv', 'MEDEVAC supprimé', m.ind + ' BRIA ' + m.bria, ''); d.med = d.med.filter(x => x !== m); save(); close(); render();
});

// prendre l'heure de départ de la liste des vols comme TOT (choix du contrôleur, jamais automatique)
document.addEventListener('click', e => { const b = e.target.closest('[data-medtot]'); if (!b) return; e.stopPropagation();
  const [id, t] = b.dataset.medtot.split('|'), d = day(), m = (d.med || []).find(x => x.id === id); if (!m || !/^\d\d:\d\d$/.test(t)) return;
  log(d, 'med:' + id, 'tot', m.tot, t + ' (liste des vols)'); m.tot = t; save(); render(); toast('TOT ' + m.ind + ' : ' + t); });

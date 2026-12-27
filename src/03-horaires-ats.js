// =====================================================================
// HORAIRES ATS (extensions + ouvertures anticipées)
// =====================================================================
function viewATS() {
  const d = day(), r = C();
  const cards = (r.ext || []).concat(r.ouv || []).map(f => f.type === 'ext'
    ? `<div class="card"><h3>Extension · ${esc(f.vol)}<button data-eats="${f.id}">Modifier</button></h3><div class="big">${F(f.close)} <span class="note">(iso ${F(r.tdsEnd)})</span></div><dl class="kv"><dt>${f.fact === 'dec' ? 'Décollage' : f.fact === 'arr' ? 'Atterrissage' : 'Posé'}</dt><dd>${F(f.mvMin)}</dd><dt>Facteur limitant</dt><dd>${f.fact === 'dec' ? 'Décollage (+15 min)' : f.fact === 'arr' ? 'Atterrissage (+15 min)' : 'Dégagement'}</dd><dt>Dépassement</dt><dd>${f.depass > 0 ? '+' + D(f.depass) : '—'}</dd></dl></div>`
    : `<div class="card"><h3>Ouverture anticipée · ${esc(f.vol)}<button data-eats="${f.id}">Modifier</button></h3><div class="big">${F(f.openMin)} <span class="note">(iso ${F(r.tdsStart)})</span></div><dl class="kv"><dt>Anticipation</dt><dd>${f.antic > 0 ? D(f.antic) : '—'}</dd><dt>Motif</dt><dd>${esc(f.motif || '—')}</dd></dl></div>`).join('');
  if (!AIP_ATS[dow(todayISO())]) return `<div class="top"><h1>Horaires ATS</h1></div><div class="box"><p>${esc(SITE.ats.ref)}</p></div>`;
  const today = todayISO(), k = dow(today), [u1, u2] = AIP_ATS[k], o = utcLoc(u1), c = utcLoc(u2), rt = C(today), extT = !rt.empty && (rt.mainExt || rt.mainOuv);
  const names = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
  return `<div class="top"><h1>Horaires ATS</h1></div>
  <div class="atsday"><span>Aujourd'hui, ${names[k]} ${shortDate(today)}</span><b>${F(o)} – ${F(c)}</b><em class="prise">Prise de service à <strong>${F(o - 15)}</strong></em><em>${D(c - o)} d'ouverture · ${u1.slice(0, 2)}:${u1.slice(2)} – ${u2.slice(0, 2)}:${u2.slice(2)} UTC</em>${extT ? `<i class="xpill">${rt.mainOuv ? 'Ouverture anticipée à ' + F(rt.openReal) : ''}${rt.mainOuv && rt.mainExt ? ' · ' : ''}${rt.mainExt ? 'Extension jusqu\'à ' + F(rt.closeInitial) : ''}</i>` : ''}</div>
  ${aipBox()}`;
}
// horaires ATS en vigueur du site (SITES), UTC → heure locale
const AIP_ATS = SITE.ats.utc;
const utcLoc = h => { const m = (+h.slice(0, 2) * 60 + +h.slice(2) + SITE.utcOff * 60 + 2880) % 1440; return m; };
function aipBox() {
  const names = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'], td = dow(date);
  const rows = [1, 2, 3, 4, 5, 6, 0].filter(k => AIP_ATS[k]).map(k => { const [u1, u2] = AIP_ATS[k], o = utcLoc(u1), c = utcLoc(u2);
    return `<tr class="${k === td ? 'me' : ''}"><th>${names[k]}</th><td>${F(o - 15)}</td><td><b>${F(o)} – ${F(c)}</b></td><td>${D(c - o)}</td><td class="note">${u1.slice(0, 2)}:${u1.slice(2)} – ${u2.slice(0, 2)}:${u2.slice(2)} UTC</td></tr>`; }).join('');
  return `<div class="box" style="margin-top:16px"><h2>Semaine type</h2><p class="note" style="margin-top:-4px">${esc(SITE.ats.ref)} Heures locales (UTC${SITE.utcOff < 0 ? '−' : '+'}${Math.abs(SITE.utcOff)}).</p>
  <table class="ltab atst"><thead><tr><th>Jour</th><th>Prise de service</th><th>Ouverture – fermeture</th><th>Durée</th><th>En UTC</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}
// contrôleur concerné par une fiche ATS : J2 pour une extension, J1 pour une ouverture anticipée
const atsTarget = (dt, type) => { const t = effTds(dt); if (!t) return ''; const c = t.ctrls.find(x => x.role === (type === 'ouv' ? 'J1' : 'J2')) || t.ctrls[type === 'ouv' ? 0 : 1]; return c ? c.tri : ''; };
const needPrev = (dt, f) => { const tg = atsTarget(dt, f.type); return !!tg && tg !== f.by; };
// séance d'instruction (PV) : alimente les heures et le carnet de suivi de l'instruit
function editINS(id) {
  if (locked()) return;
  const d = day(), x = id ? (d.instr || []).find(y => y.id === id) : { ins: isISP(S.user) ? S.user : '', segs: [] };
  if (id && !x) return;
  const isp = S.roster.filter(r => r.isp).map(r => r.tri), all = S.roster.map(r => r.tri), g = i => (x.segs || [])[i] || {};
  modal(id ? 'Modifier la séance d\'instruction' : 'Séance d\'instruction', `<div class="fg"><div><label for="iins">Instructeur (ISP)</label><select id="iins" name="ins" required><option value="">— choisir —</option>${(isp.length ? isp : all).map(t => `<option ${t === x.ins ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></div>
  <div><label for="ielv">Instruit</label><select id="ielv" name="elv" required><option value="">— choisir —</option>${all.map(t => `<option ${t === x.elv ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></div></div>
  <label>Horaires au micro (instruit)</label>
  ${[0, 1, 2].map(i => `<div class="fg">${timeField('is' + i, i ? 'Puis de' : 'De', g(i).s, !i)}${timeField('ie' + i, 'à', g(i).e, !i)}</div>`).join('')}
  <div><label for="isit">Situations</label><textarea id="isit" name="sit" rows="3" placeholder="trafic, procédures, cas rencontrés…">${esc(x.sit || '')}</textarea></div>
  <div><label for="irem">Remarques et conseils</label><textarea id="irem" name="rem" rows="3">${esc(x.rem || '')}</textarea></div>
  <p class="note">L'instruit gagne ses heures au micro (heures réelles) ; pour l'instructeur, ce temps compte en heures d'instruction. La séance s'ajoute au carnet de suivi (menu Instruction).</p>`, f => {
    if (!f.ins || !f.elv) return toast('Choisir l\'instructeur et l\'instruit'), false;
    if (f.ins === f.elv) return toast('L\'instructeur et l\'instruit doivent être différents'), false;
    const segs = [0, 1, 2].map(i => ({ s: f['is' + i], e: f['ie' + i] })).filter(s => s.s || s.e);
    if (!segs.length || segs.some(s => !s.s || !s.e || badTime(s.s, s.e))) return toast('Horaires invalides (HH:MM)'), false;
    const n = { ins: f.ins, elv: f.elv, segs: segs.map(s => ({ s: normT(s.s), e: normT(s.e) })), sit: f.sit.trim(), rem: f.rem.trim() };
    d.instr ||= [];
    if (id) { log(d, 'instr', 'Séance d\'instruction modifiée', JSON.stringify(x), JSON.stringify(n)); Object.assign(x, n); }
    else { n.id = 'i' + Date.now().toString(36); d.instr.push(n); log(d, 'instr', 'Séance d\'instruction ajoutée', '', JSON.stringify(n)); }
  }, id ? '<button type="button" class="danger" data-insdel="' + id + '">Supprimer</button>' : '');
}
document.addEventListener('click', e => { const b = e.target.closest('[data-insdel]'); if (!b) return; const d = day(); const x = (d.instr || []).find(y => y.id === b.dataset.insdel); if (!x) return; d.instr = d.instr.filter(y => y !== x); log(d, 'instr', 'Séance d\'instruction supprimée', JSON.stringify(x), ''); save(); const xb = document.querySelector('#dlg [data-x]'); if (xb) xb.click(); render(); });
// carnet de suivi : toutes les séances d'un instruit
const insSessions = elv => Object.keys(S.days || {}).sort().flatMap(dt => ((S.days[dt] || {}).instr || []).filter(x => x.elv === elv).map(x => Object.assign({ dt }, x)));
const segMin = g => { const s = P(g.s), e = P(g.e); return s == null || e == null ? 0 : (e <= s ? e + 1440 : e) - s; };
let insSel = null;

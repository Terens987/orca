// =====================================================================
// RÈGLES DU TDS (NDS_DCA 2025-100 + règles locales) et contrôle des TdS
// =====================================================================
const RULES_TXT = [
  ['Organisation du service', [
    ['2 contrôleurs par jour (besoin en capacité BC = 2).', 'NDS §2.6'],
    ['Une vacation J1 le matin (AM) et une vacation J2 l\'après-midi (PM).', 'NDS §2.1'],
    ['Horaires des vacations : ceux du TdS validé.', 'TdS'],
    ['Effectif opérationnel de référence : 5 contrôleurs.', 'NDS §1.1'],
    ['Montées décalées et départs anticipés interdits.', 'NDS §2.11']]],
  ['Pauses et tenue de poste', [
    ['Pause minimale : 30 minutes.', 'NDS §2.10'],
    ['Pause déjeuner minimale : 45 minutes.', 'NDS §2.10'],
    ['Tenue de poste maximale : 6 heures d\'affilée.', 'NDS §2.10'],
    ['Pauses ≥ 13 % des vacations programmées sur la semaine (hors forfait relève).', 'NDS §2.4'],
    ['Pause ou tenue de poste non respectée : FNE et mention au cahier de marche.', 'NDS §2.10'],
    ['Repos d\'au moins 11 h après une période de service : pas de PM suivi d\'un AM le lendemain.', 'Arrêté du 08/07/2024, art. 25'],
    ['5 jours de travail consécutifs au maximum.', 'Arrêté du 08/07/2024, art. 25'],
    ['Repos hebdomadaire : 35 h consécutives sur 7 jours glissants (2 jours consécutifs sans vacation de nuit).', 'Arrêté du 08/07/2024, art. 25'],
    ['7 jours glissants : 44 h de vacations au maximum (hors forfait de relève et de prise de consigne), et 48 h de travail effectif au maximum. Les extensions horaires comptent.' + (SITE.liste ? ` ${SITE.nom} est en liste ${SITE.liste}.` : ''), 'Arrêté du 08/07/2024, art. 25 et 27'],
    ['Moyenne de 44 h de travail effectif au maximum sur 12 semaines consécutives.', 'Arrêté du 08/07/2024, art. 25'],
    ['Durée annuelle : 1 420 h de travail effectif au maximum.', 'Arrêté du 08/07/2024, art. 3'],
    ['Au plus 64 h par an au-delà de 32 h par semaine (hors briefing et forfait de relève).', 'Arrêté du 08/07/2024, art. 24'],
    ['Extension horaire acceptée jusqu\'à 10 h d\'amplitude de vacation, pauses comprises. Tenue de poste sans pause au-delà de 6 h : FNE et mention au cahier de marche.', 'Pratique locale · NDS §2.10'],
    ['Vacation de jour : 10 h maximum, 5 h minimum.', 'Arrêté du 08/07/2024, art. 25'],
    ['Au plus une période de service sur deux sur le cycle (14 vacations sur 28 jours).', 'Arrêté du 08/07/2024, art. 24']]],
  ['Effectif dégradé', [
    ['1 seul contrôleur : vacation J3 de 10 h avec 1 h 20 de pause.', 'NDS §2.9, annexe 1'],
    ['Pendant la pause J3 : services ATS fermés, NOTAM publié.', 'NDS §2.9'],
    ['Aucun contrôleur : fermeture des services ATS, NOTAM publié.', 'NDS §2.9'],
    ['Avant publication du TdS : pas plus d\'un jour sur deux sur le cycle.', 'NDS §2.9'],
    ['Après publication : maintenir le TdS avec un volontaire, dans le respect des butées fatigue.', 'NDS §2.9'],
    ['Prévenir le RPO, le gestionnaire et les usagers (NOTAM).', 'NDS §2.9']]],
  ['Cycle et publication du TdS', [
    ['Cycle de travail de 28 jours.', 'NDS §1.1, annexe 2'],
    ['Date limite de dépôt des congés : J-35.', 'NDS §2.12'],
    ['TdS établi au plus tard à J-30.', 'NDS §2.12'],
    ['TdS publié par messagerie et archivé sur le réseau du service.', 'NDS §2.12'],
    ['Préavis de grève : TdS figé à la date limite.', 'NDS §6']]],
  ['Absences et congés', [
    [`${MAX_ABS} absents maximum le même jour, tous motifs confondus (congé, stage, formation, mission, bureau, intérim).`, 'Règle locale (NDS §2.5)'],
    ['Un off demandé est un repos : il ne compte pas dans les absences.', 'Règle locale'],
    ['Premier arrivé, premier servi.', 'Règle locale'],
    ['Congés : 8 semaines par an (56 jours, J1 à J56/56).', 'NDS §3.1'],
    ['Congés posés par paires service + repos, sur le cycle.', 'NDS §3.1'],
    ['31 jours d\'absence consécutifs maximum (hors CCA).', 'NDS §3.1'],
    ['Congés de l\'année N à prendre avant le dernier dimanche des vacances de février N+1.', 'NDS §3.2'],
    ['Été : 14 jours consécutifs garantis (01/07–31/08) si demandés avant le 01/05.', 'NDS §3.4']]],
  ['Remplacements, permutations, absences inopinées', [
    ['Accord préalable du chef CA (ou chef CA par intérim, chef DCA, RPO).', 'NDS §4'],
    ['Demande transmise avant le début de la vacation.', 'NDS §4'],
    ['Toute modification donne lieu à un nouveau TdS publié.', 'NDS §4, §2.12'],
    ['Absence imprévue : renfort volontaire.', 'NDS §2.14'],
    ['Prévenir sans délai le chef CA, le chef DCA ou le RPO.', 'NDS §2.14']]],
  ['Autres', [
    ['Recyclages des détenteurs de la MU publiés au TdS.', 'NDS §2.13'],
    ['Récupérations : voir la note DSNA spécifique.', 'NDS §5, note DSNA du 05/05/2025'],
    [SITE.serviceMin ? `${SITE.nom} est soumis au service minimum.` : `${SITE.nom} n'est pas soumis au service minimum.`, 'NDS §6']]]
];
let rn = 0;
const rulesBox = () => { rn = 0; return `<details class="box rulesbox"><summary><b>Règles du tableau de service</b> <span class="note">· Note de service NDS_DCA 2025-100 du 25/11/2025 (en vigueur au 29/12/2025) et règles locales</span></summary>${RULES_TXT.map(([t, items]) => `<h3 class="rh">${esc(t)}</h3><ol class="rl" start="${rn + 1}">${items.map(([txt, ref, conf]) => { rn++; return `<li><span>${esc(txt)}${conf ? ' <span class="aconf">à confirmer</span>' : ''}</span><span class="ref">${esc(ref)}</span></li>`; }).join('')}</ol>`).join('')}</details>`; };
function auditDoc(doc) {
  const issues = [];
  for (let i = 0; i < doc.weeks.length * 7; i++) {
    const dt = E.addDays(doc.from, i);
    for (const r of checkDay(dt)) if (!r.ok && !r.info) issues.push({ dt, msg: r.msg });
    const ab = absentsOn(dt); if (ab.length > MAX_ABS) issues.push({ dt, msg: `${ab.length} absents (${ab.join(', ')}) pour ${MAX_ABS} maximum` });
  }
  for (let w = 0; w < doc.weeks.length; w++) { const mon = E.addDays(doc.from, w * 7); for (const r of S.roster) { const ratio = weekRatio(r.tri, mon); if (ratio != null && ratio < 0.13) issues.push({ dt: mon, msg: `${r.tri} : pauses = ${(ratio * 100).toFixed(1).replace('.', ',')} % des vacations sur la semaine (13 % minimum)` }); } }
  return issues;
}
function auditHTML() {
  return `<div class="box"><h2>Contrôle des TdS</h2>${TD.docs.map(doc => { const is = auditDoc(doc); return `<div class="aud"><b>${esc(doc.ref)} · ${esc(doc.version)}</b> ${is.length ? `<span class="chip" style="background:#b3261e;color:#fff">${is.length} point(s)</span><ul class="rules">${is.map(x => `<li class="ko">✗ ${shortDate(x.dt)} · ${esc(x.msg)}</li>`).join('')}</ul>` : '<span class="chip c">Toutes les règles vérifiées sont respectées</span>'}</div>`; }).join('')}<p class="note">Vérifié jour par jour : 2 contrôleurs distincts, disponibilité (congés, stages, colonne Absents), tenue de poste ≤ 6 h, pauses ≥ 30 min, 2 absents maximum ; par semaine : pauses ≥ 13 % des vacations.</p></div>`;
}


// ---- Demande de remplacement / switch directement sur le TdS
function shiftState(dt, tri) {
  const me = S.user, today = todayISO();
  if (dt < today || isPropDay(dt)) return '';
  if (!dA) return tri === me ? ' pick mine' : '';
  if (dt === dA && tri === me) return ' chosen';
  if (dB === dt && tri === dWith) return ' chosen';
  // switch : vacation d'un collègue un jour où je ne travaille pas
  if (tri !== me && !slotOf(me, dt) && dt !== dA) return ' pick';
  return '';
}

// propositions automatiques conformes aux règles (remplacement puis switch ±14 jours)
function suggestions(me, d0) {
  const today = todayISO(), out = [];
  for (const r of S.roster) { const t = r.tri; if (t === me || slotOf(t, d0)) continue; const q = { type: 'remp', by: me, with: t, dateA: d0, dateB: '' }; const ko = reqChecks(q).filter(x => !x.ok && !x.info); out.push({ q, ko, dist: 0 }); }
  for (let k = -14; k <= 14; k++) {
    const dt = E.addDays(d0, k); if (!k || dt < today || slotOf(me, dt)) continue;
    const et = effTds(dt); if (!et || isPropDay(dt)) continue;
    for (const c of et.ctrls) { if (c.tri === me || !c.tri) continue; const q = { type: 'switch', by: me, with: c.tri, dateA: d0, dateB: dt }; const ko = reqChecks(q).filter(x => !x.ok && !x.info); out.push({ q, ko, dist: Math.abs(k) }); }
  }
  return out.sort((x, y) => x.ko.length - y.ko.length || (x.q.type === 'switch' ? -1 : 1) - (y.q.type === 'switch' ? -1 : 1) || x.dist - y.dist);
}
function demandPanel() {
  const me = S.user;
  if (!dA) return `<div class="dpanel"><b>1.</b> Touche une de <b>tes vacations</b> (encadrées) à céder. <span class="note">Les jours passés et les vacations des autres ne sont pas sélectionnables à cette étape.</span></div>`;
  const others = S.roster.map(r => r.tri).filter(t => t !== me && !slotOf(t, dA));
  const sg = suggestions(me, dA), okSg = sg.filter(s => !s.ko.length);
  const sBtn = s => `<button class="sug${dWith === s.q.with && (dB || '') === (s.q.dateB || '') ? ' on' : ''}" data-sugg="${s.q.with}|${s.q.dateB}">${s.q.type === 'remp' ? `${triTag(s.q.with)} prend ta vacation` : `tu prends le ${slotOf(s.q.with, s.q.dateB)} de ${triTag(s.q.with)} le ${shortDate(s.q.dateB)}`}</button>`;
  const okSw = okSg.filter(s => s.q.type === 'switch'), okRe = okSg.filter(s => s.q.type === 'remp');
  const sgHTML = okSg.length ? `<div><b>Solutions conformes trouvées</b> <span class="note">(toutes les règles vérifiées sont respectées)</span>
    <div class="sgrp"><span class="tag">Switchs (${okSw.length})</span>${okSw.length ? `<div class="sugs">${okSw.slice(0, 10).map(sBtn).join('')}${okSw.length > 10 ? `<span class="note">+${okSw.length - 10} autres, plus éloignés</span>` : ''}</div>` : '<span class="note">aucun switch conforme à ±14 jours</span>'}</div>
    <div class="sgrp"><span class="tag">Remplacements (${okRe.length})</span>${okRe.length ? `<div class="sugs">${okRe.map(sBtn).join('')}</div>` : '<span class="note">aucun remplacement conforme</span>'}</div></div>`
    : `<div class="rbox ko"><b>Aucune solution conforme aux règles</b> parmi les remplacements et les switchs à ±14 jours.<div class="note">Principaux blocages : ${esc([...new Set(sg.flatMap(s => s.ko.map(k => k.msg.replace(/^\d\d\/\d\d [·:] /, '').replace(/ · (NDS|arrêté).*$/, ''))))].slice(0, 4).join(' ; '))}</div><div class="acts" style="margin-top:8px"><button class="pri" data-daide>Demander au chef CA de trouver une solution</button></div></div>`;
  let html = `<div class="dpanel"><div class="dsteps"><div><b>1.</b> Tu cèdes : ${triTag(me)} ${slotOf(me, dA)} du <b>${longDate(dA)}</b> <button class="ghost" data-dreset>changer</button></div>${sgHTML}
  <div><b>2.</b> Ou choisis toi-même. <b>Remplacement</b> : le collègue qui prend ta vacation <span class="chips" style="display:inline-flex">${others.map(t => `<button class="fchip${!dB && dWith === t ? ' on' : ''}" data-dwith="${t}" style="--c:${color(t)}"><span class="dot"></span>${t}</button>`).join('') || '<span class="note">aucun collègue libre ce jour</span>'}</span><br><span class="note">ou <b>switch</b> : touche dans le tableau la vacation d'un collègue (un jour où tu ne travailles pas) que tu prends en échange.</span></div></div>`;
  if (dWith) {
    const q = { type: dB ? 'switch' : 'remp', by: me, with: dWith, dateA: dA, dateB: dB || '' };
    const rs = reqChecks(q), ko = rs.filter(r => !r.ok && !r.info).length;
    html += `<div class="dprev"><div class="dh"><b>3. ${q.type === 'switch' ? 'Switch' : 'Remplacement'} avec ${triTag(dWith)}</b></div>${beforeAfter(q)}${rulesSummary(rs)}
    <div class="fg" style="margin-top:8px"><div><label for="dmotif">Motif (facultatif)</label><input id="dmotif" maxlength="200"></div></div>
    <div class="acts"><button class="pri" data-dsend>Envoyer à ${esc(dWith)}</button><button data-dreset>Recommencer</button></div><p class="note">Ensuite : ${esc(dWith)} accepte, puis le chef CA valide. Le TdS n'est modifié qu'après validation.</p></div>`;
  }
  return html + '</div>';
}
document.addEventListener('click', e => {
  if (e.target.closest('[data-dmode-go]')) { dMode = false; chefEdit = true; editKind = 'sw'; editSess = uid(); dA = dB = dWith = null; tdsMode = 'per'; location.hash = 'tds'; return render(); }
  if (e.target.closest('[data-dmode]')) { dMode = !dMode; dA = dB = dWith = null; tdsMode = 'per'; return render(); }
  const otd = e.target.closest('[data-opentds]'); if (otd) { date = otd.dataset.opentds; dMode = false; tdsMode = 'per'; location.hash = 'tds'; return render(); }
  if (e.target.closest('[data-dreset]')) { dA = dB = dWith = null; return render(); }
  const sgb = e.target.closest('[data-sugg]'); if (sgb) { const [t, d2] = sgb.dataset.sugg.split('|'); dWith = t; dB = d2 || null; return render(); }
  if (e.target.closest('[data-daide]')) {
    const q = { id: uid(), type: 'aide', by: S.user, with: '', dateA: dA, dateB: '', motif: '', status: 'chef', at: stamp(), hist: [{ at: stamp(), by: S.user, what: "Demande d'aide au chef CA (aucune solution conforme)" }] };
    S.requests.push(q); notify('chef', `${q.by} ne peut pas assurer son ${slotOf(q.by, q.dateA)} du ${shortDate(q.dateA)} : aucun remplacement ni switch conforme trouvé`, 'gestion'); save();
    toast('Demande envoyée au chef CA'); dMode = false; dA = dB = dWith = null; location.hash = 'demandes'; return render();
  }
  const w = e.target.closest('[data-dwith]'); if (w) { dWith = w.dataset.dwith; dB = null; return render(); }
  const s = e.target.closest('[data-shift]'); if (s) { e.stopPropagation(); const [dt, tri] = s.dataset.shift.split('|'); if (tri === S.user) { dA = dt; dB = dWith = null; } else { dB = dt; dWith = tri; } return render(); }
  if (e.target.closest('[data-dsend]')) {
    const q = { id: uid(), type: dB ? 'switch' : 'remp', by: S.user, with: dWith, dateA: dA, dateB: dB || '', motif: ($('#dmotif') || {}).value || '', status: 'col', at: stamp(), hist: [{ at: stamp(), by: S.user, what: 'Demande envoyée au collègue' }] };
    S.requests.push(q); notify(q.with, `${q.by} te demande : ${reqLabel(q)}`, 'demandes'); save();
    toast('Demande envoyée à ' + q.with); dMode = false; dA = dB = dWith = null; location.hash = 'demandes'; render();
  }
}, true);

// ---------- Propositions de TdS (V0, jaune) → avis des contrôleurs → validation (V1, vert)
const BASE_DOCS = TD.docs.slice();
for (const d of BASE_DOCS) d.status ||= 'val';
// couleurs du TdS Excel (mise en forme conditionnelle du fichier de BDS), demandées le 18/12
const XL_COL = { BDS: ['#CCC1DA', '#403152'], ANS: ['#D7E4BD', '#008000'], TNS: ['#FCD5B5', '#984807'], BQT: ['#FFCCFF', '#FF0000'], RPM: ['#B7DEE8', '#0070C0'], ADE: ['#FFFF99', '#FF9900'] };
{ S.mig ||= {}; if (!S.mig.xlcol) { S.mig.xlcol = 1; for (const r of S.roster) if (XL_COL[r.tri]) { r.color = XL_COL[r.tri][0]; r.txt = XL_COL[r.tri][1]; } save(); } }
// corrections de l'historique, d'après les explications du chef CA (relèves hors TdS non visibles dans les PV importés)
const HIST_FIX = (window.REF_FIX || {}).hist || {};
for (const [dt, fx] of Object.entries(HIST_FIX)) { S.mig ||= {}; const k = 'fix' + dt; if (!S.mig[k]) { S.mig[k] = 1; const d = (S.days[dt] ||= {}); d.tds = { ctrls: fx.ctrls }; log(d, 'tds', 'Correction historique : ' + fx.why, '', ''); save(); } }
// remise à zéro demandée le 18/12 : le TdS 13-2026 revient en V2 (essais de modification directe annulés)
{ S.mig ||= {}; if (!S.mig.tds13v2) { S.mig.tds13v2 = 1;
  if (S.docVer) delete S.docVer['TdS 13-2026'];
  S.mailTodo = (S.mailTodo || []).filter(x => x.ref !== 'TdS 13-2026'); S.undo = [];
  for (const [dt, d] of Object.entries(S.days || {})) { if (dt < '2026-12-18' || !d.tds) continue; const h = (d.hist || []).filter(y => y.key === 'tds').pop(); if (h && /Modification directe chef CA|Annulation/.test(h.what)) { delete d.tds; log(d, 'tds', 'Retour au TdS 13-2026 V2', '', ''); } }
  save(); } }
function syncDocs() {
  S.props ||= [];
  const vis = S.props.filter(p => p.status !== 'draft' || isChef());
  S.docVer ||= {};
  for (const b of BASE_DOCS) { const o = S.docVer[b.ref]; if (o) { b.version = o.v; b.maj = o.maj; } }
  TD.docs = BASE_DOCS.concat(vis).sort((x, y) => x.from < y.from ? -1 : 1);
}
// chaque modification d'un TdS validé = nouvelle version (V2 → V3) + mail de la nouvelle proposition d'astreinte à envoyer
// libellé lisible d'un changement : « sam. 19/12 · après-midi : BDS remplace ADE »
const DJ = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
function chgText(dt, before, after) {
  const j = `${DJ[dow(dt)]} ${shortDate(dt)}`, SL = ['AM', 'PM'];
  if (before[0] === after[1] && before[1] === after[0]) return `${j} · échange : AM ${after[0]}, PM ${after[1]}`;
  const l = []; for (const k of [0, 1]) if (before[k] !== after[k]) l.push(`${SL[k]} : ${after[k]} remplace ${before[k]}`);
  return `${j} · ${l.join(' ; ')}`;
}
// heures travaillées (TdS, pauses exclues) sur la semaine civile du jour
const weekWorked = (tri, dt) => { const d0 = dow(dt), mon = E.addDays(dt, -((d0 + 6) % 7)); let t = 0; for (let i = 0; i < 7; i++) { const c = (ctrlsWith(E.addDays(mon, i)) || []).find(x => x.tri === tri); if (c) t += worked(c); } return t; };
// contrôle d'une modification : heures hebdo avant / après et règles
function chgInfo(dt, before, after, apply) {
  const tris = [...new Set(before.concat(after))].filter(Boolean), h0 = Object.fromEntries(tris.map(t => [t, weekWorked(t, dt)]));
  apply();
  const ko = checkDay(dt).filter(r => !r.ok && !r.info).map(r => r.msg.replace(/<[^>]+>/g, ''));
  return { hours: tris.map(t => ({ tri: t, b: h0[t], a: weekWorked(t, dt) })).filter(h => h.b !== h.a), ko };
}
// options d'un créneau : chaque contrôleur avec ses heures de la semaine avant → après et la conformité aux règles (conformes en premier)
function slotOptions(dt, k, ctrls) {
  const cur = ctrls[k].tri, list = S.roster.map(r => {
    if (r.tri === cur) return { tri: r.tri, cur: 1, txt: `${r.tri} · actuel · ${DH(weekWorked(r.tri, dt))}`, ok: 1, ord: -1 };
    const prop = JSON.parse(JSON.stringify(ctrls)); prop[k].tri = r.tri; if (prop[1 - k].tri === r.tri) prop[1 - k].tri = cur;
    const plan = { [dt]: prop }, ok = !checkDay(dt, prop).some(x => !x.ok && !x.info);
    const hb = weekWorked(r.tri, dt), ha = weekWorkedPlan(r.tri, dt, plan);
    return { tri: r.tri, ok, ord: ok ? ha : 1e6 + ha, txt: `${ok ? '✓' : '✗'} ${r.tri} · ${DH(hb).replace(' h', '')} → ${DH(ha)}${prop[1 - k].tri === cur && ctrls[1 - k].tri === r.tri ? ' (échange)' : ''}` };
  }).sort((x, y) => x.ord - y.ord);
  return list.map(o => `<option value="${o.tri}" ${o.cur ? 'selected' : ''} style="color:${o.ok ? '#1f6b25' : '#b3261e'};background:#fff">${esc(o.txt)}</option>`).join('');
}
// heures hebdo avec un plan (demande de remplacement / switch) appliqué
const weekWorkedPlan = (tri, dt, plan) => { const d0 = dow(dt), mon = E.addDays(dt, -((d0 + 6) % 7)); let t = 0; for (let i = 0; i < 7; i++) { const x = E.addDays(mon, i), c = ((plan && plan[x]) || ctrlsWith(x) || []).find(y => y.tri === tri); if (c) t += worked(c); } return t; };
// contrôleur : demande de remplacement / switch depuis le TdS (même geste que le chef, mais envoyé au collègue puis au chef)
document.addEventListener('click', e => {
  const p = e.target.closest('[data-rpick]'); if (p) { const [dt, k] = p.dataset.rpick.split('|'); reqA = { dt, k: +k }; if (editKind === 'sw') return render(); document.querySelectorAll('.rsel').forEach(x => x.classList.remove('rsel')); p.classList.add('rsel'); return reqPop(p, dt); }
  if (!e.target.closest('.rqpop')) { const o = document.querySelector('.rqpop'); if (o && editKind === 'remp') { o.remove(); document.querySelectorAll('.rsel').forEach(x => x.classList.remove('rsel')); reqA = null; } }
  if (e.target.closest('[data-rreset]')) { reqA = null; return render(); }
  const s = e.target.closest('[data-rswap]'); if (s && reqA) { const o = document.querySelector('.rqpop'); if (o) o.remove(); const [dtB, w] = s.dataset.rswap.split('|'); return ctrlReqDialog(reqA.dt, w, 'switch', dtB); }
  const r = e.target.closest('[data-rremp]'); if (r && reqA) { const o = document.querySelector('.rqpop'); if (o) o.remove(); } if (r && reqA) return ctrlReqDialog(reqA.dt, r.dataset.rremp, 'remp');
});
// liste déroulante d'une vacation : remplacements (tous, avec heures et règles) et switchs compatibles uniquement
function reqPop(anchor, dt) {
  const me = S.user, today = todayISO(), old = document.querySelector('.rqpop'); if (old) old.remove();
  const remp = S.roster.filter(r => r.tri !== me).map(r => { const q = { type: 'remp', by: me, with: r.tri, dateA: dt }, plan = reqPlan(q), ok = !reqChecks(q).some(x => !x.ok && !x.info);
    return { tri: r.tri, ok, b: weekWorked(r.tri, dt), a: weekWorkedPlan(r.tri, dt, plan) }; }).sort((x, y) => (y.ok - x.ok) || (x.a - y.a));
  const sw = []; if (false) for (let k = -21; k <= 42; k++) { const x = E.addDays(dt, k); if (x < today || x === dt) continue; const cs = ctrlsWith(x) || []; if (cs.some(c => c.tri === me)) continue;
    for (const c of cs) { const q = { type: 'switch', by: me, with: c.tri, dateA: dt, dateB: x }; if (reqChecks(q).some(r => !r.ok && !r.info)) continue; const plan = reqPlan(q); sw.push({ tri: c.tri, dB: x, sl: slotOf(c.tri, x), me: [weekWorked(me, x), weekWorkedPlan(me, x, plan)] }); } }
  const pop = document.createElement('div'); pop.className = 'rqpop';
  pop.innerHTML = `<div class="rqh">Ta vacation ${slotOf(me, dt) || ''} du ${DJ[dow(dt)]} ${shortDate(dt)}</div>
    <div class="rqg">Qui prend ta vacation ?</div>${remp.map(o => `<button type="button" class="rqo ${o.ok ? 'ok' : 'ko'}" data-rremp="${o.tri}">${miniTag(o.tri)}<span>${DH(o.b).replace(' h', '')} → <b>${DH(o.a)}</b></span><i>${o.ok ? '✓' : '✗'}</i></button>`).join('')}
`;
  document.body.append(pop);
  const r = anchor.getBoundingClientRect(), w = Math.min(340, innerWidth - 16);
  pop.style.width = w + 'px'; pop.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left)) + 'px';
  const top = r.bottom + 6, h = pop.offsetHeight; pop.style.top = (top + h > innerHeight - 8 ? Math.max(8, r.top - h - 6) : top) + 'px';
}
addEventListener('scroll', () => { const o = document.querySelector('.rqpop'); if (o) o.remove(); }, true);
function ctrlReqDialog(dt, w, type0, dateB0) {
  const me = S.user, today = todayISO();
  const hisDays = []; for (let k = -21; k <= 42; k++) { const x = E.addDays(dt, k); if (x < today || x === dt) continue; const cs = ctrlsWith(x) || []; if (cs.some(c => c.tri === w) && !cs.some(c => c.tri === me)) hisDays.push(x); }
  modal(`${type0 === 'switch' ? 'Switch' : 'Remplacement'} avec ${w}`, `${type0 === 'switch' ? '' : `<p><b>${w}</b> prend ta vacation ${slotOf(me, dt) || ''} du ${DJ[dow(dt)]} ${shortDate(dt)}.</p>`}
    <div class="fg"><div ${type0 ? 'hidden' : ''}><label for="rqt">Type</label><select id="rqt" name="type"><option value="remp">Remplacement simple</option>${hisDays.length ? '<option value="switch">Switch : je prends une vacation de ' + esc(w) + ' en échange</option>' : ''}</select></div>
    <div id="rqbw" hidden data-fixed="${type0 === 'switch' ? 1 : ''}"><label for="rqb">Vacation de ${esc(w)} que je prends</label><select id="rqb" name="dateB">${hisDays.map(x => `<option value="${x}">${DJ[dow(x)]} ${shortDate(x)} · ${slotOf(w, x)}</option>`).join('')}</select></div>
    <div><label for="rqm">Motif (facultatif)</label><input id="rqm" name="motif" maxlength="120"></div></div><div id="rqp"></div>`,
    f => { const q = { id: uid(), type: f.type, by: me, with: w, dateA: dt, dateB: f.type === 'switch' ? f.dateB : '', motif: (f.motif || '').trim(), status: 'col', at: stamp(), hist: [] };
      q.hist.push({ at: q.at, by: me, what: 'Demande envoyée au collègue' }); S.requests.push(q); notify(w, `${me} te demande : ${reqLabel(q)}`, 'demandes'); toast('Demande envoyée à ' + w); reqA = null; }, '', 'Envoyer la demande à ' + w);
  const upd = () => { const ty = $('#rqt').value; $('#rqbw').hidden = ty !== 'switch' || !!$('#rqbw').dataset.fixed; const q = { type: ty, by: me, with: w, dateA: dt, dateB: ty === 'switch' ? $('#rqb').value : '' };
    const plan = reqPlan(q), rs = reqChecks(q), ko = rs.filter(r => !r.ok && !r.info);
    const hrs = [me, w].map(t => { const b = weekWorked(t, dt), a2 = weekWorkedPlan(t, dt, plan); return `<span>${triTag(t)} ${DH(b)} → <b>${DH(a2)}</b></span>`; }).join('');
    const hrsB = q.dateB && E.addDays(q.dateB, -((dow(q.dateB) + 6) % 7)) !== E.addDays(dt, -((dow(dt) + 6) % 7)) ? `<div class="hrs"><span class="note">Semaine du ${shortDate(q.dateB)} :</span>${[me, w].map(t => `<span>${triTag(t)} ${DH(weekWorked(t, q.dateB))} → <b>${DH(weekWorkedPlan(t, q.dateB, plan))}</b></span>`).join('')}</div>` : '';
    const sumL = `<div style="font-weight:700;margin-bottom:6px">${DJ[dow(dt)]} ${shortDate(dt)} ${slotOf(me, dt) || ''} : ${me} → ${w}${q.dateB ? ` · ${DJ[dow(q.dateB)]} ${shortDate(q.dateB)} ${slotOf(w, q.dateB) || ''} : ${w} → ${me}` : ''}</div>`;
    $('#rqp').innerHTML = `<div class="since" style="margin-top:10px">${sumL}<div class="chk ${ko.length ? 'ko' : 'ok'}">${ko.length ? '✗ ' + ko.length + ' règle(s) non respectée(s) : ' + esc(ko.map(r => r.msg.replace(/<[^>]+>/g, '')).join(' · ')) + ' — le chef CA refusera probablement' : '✓ Règles respectées'}</div><div class="hrs"><span class="note">Heures de la semaine :</span>${hrs}</div>${hrsB}</div>`; };
  if (type0 === 'switch' && $('#rqt').querySelector('option[value=switch]')) { $('#rqt').value = 'switch'; if (dateB0 && $('#rqb') && [...$('#rqb').options].some(o => o.value === dateB0)) $('#rqb').value = dateB0; }
  $('#rqt').addEventListener('change', upd); $('#rqb') && $('#rqb').addEventListener('change', upd); upd();
}
function bumpVer(dt, why, sess, info) {
  const t = tdsFor(dt); if (!t) return; const doc = t.doc;
  if (!/valid/i.test(doc.version)) return;
  const same = sess && (S.mailTodo || []).find(x => x.ref === doc.ref && x.sess === sess && !x.sent);
  if (same) { S.mailTodo.push({ id: uid(), ref: doc.ref, from: doc.from, v: same.v, why, at: stamp(), by: S.user, sess, info, dt }); return; }
  const n = (parseInt(String(doc.version).replace(/^V/, '')) || 1) + 1, v = `V${n} - validée`, maj = shortDate(todayISO()) + '/' + todayISO().slice(2, 4);
  const prevV = { v: doc.version, maj: doc.maj };
  doc.version = v; doc.maj = maj;
  if (!(S.props || []).includes(doc)) { S.docVer ||= {}; S.docVer[doc.ref] = { v, maj }; }
  S.mailTodo ||= [];
  S.mailTodo.push({ id: uid(), ref: doc.ref, from: doc.from, v: `V${n}`, why, at: stamp(), by: S.user, sess, info, prevV, dt });
  for (const r of S.roster) notify(r.tri, `${doc.ref} passe en V${n} : ${why}`, 'tds');
}
function astMailText(m) {
  const doc = TD.docs.find(d => d.ref === m.ref), lines = [];
  if (doc) for (let i = 0; i < doc.weeks.length * 7; i++) { const dt = E.addDays(doc.from, i); if (dt < todayISO()) continue; lines.push(`${shortDate(dt)} : ${astreinte(dt) || '—'}`); }
  const whys = (S.mailTodo || []).filter(x => x.ref === m.ref && !x.sent).map(x => '- ' + x.why);
  return { subj: `${SITE.code} – ${m.ref} ${m.v} : nouvelle proposition d'astreintes de nuit`, body: `Bonjour à tous,\n\nLe ${m.ref} passe en ${m.v}. Modification(s) :\n${whys.join('\n')}\n\nAstreintes de nuit à venir :\n${lines.join('\n')}\n\nRappel : appeler en priorité la ligne ATS ; si pas de réponse, le contrôleur d'astreinte de nuit ; en dernier recours, le chef CA.` };
}
function mailTodoHTML() {
  if (!isChef()) return '';
  const pend = (S.mailTodo || []).filter(x => !x.sent); if (!pend.length) return '';
  const last = {}; for (const m of pend) last[m.ref] = m;
  return Object.values(last).map(m => `<div class="since"><div class="since-h"><b>À envoyer : ${esc(m.ref)} ${esc(m.v)} · nouvelle proposition d'astreintes de nuit</b><span class="note">${pend.filter(x => x.ref === m.ref).length} modification(s)</span></div><ul>${pend.filter(x => x.ref === m.ref).map(x => { const i = x.info; return `<li class="chg"><div><b>${esc(x.why)}</b>${i ? `<div class="chk ${i.ko.length ? 'ko' : 'ok'}">${i.ko.length ? '✗ ' + i.ko.length + ' règle(s) non respectée(s) : ' + esc(i.ko.join(' · ')) : '✓ Règles respectées'}</div>${i.hours.length ? `<div class="hrs"><span class="note">Heures de la semaine :</span>${i.hours.map(h => `<span>${triTag(h.tri)} ${DH(h.b)} → <b>${DH(h.a)}</b></span>`).join('')}</div>` : ''}` : ''}</div><span class="sw">${esc(x.by || '')}</span></li>`; }).join('')}</ul><div class="acts" style="margin-top:8px"><button type="button" class="pri" data-amail="copy" data-ref="${esc(m.ref)}">Copier le mail</button><button type="button" data-amail="sent" data-ref="${esc(m.ref)}">Mail envoyé</button><button type="button" class="ghost" data-amail="cancel" data-ref="${esc(m.ref)}">✕ Annuler ces modifications</button></div></div>`).join('');
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-amail]'); if (!b) return;
  const pend = (S.mailTodo || []).filter(x => !x.sent && x.ref === b.dataset.ref); if (!pend.length) return;
  if (b.dataset.amail === 'copy') { const t = astMailText(pend[pend.length - 1]), txt = `Objet : ${t.subj}\n\n${t.body}`;
    const done = () => toast('Mail copié : colle-le dans ta messagerie');
    if (navigator.clipboard) navigator.clipboard.writeText(txt).then(done, () => modal('Mail à envoyer', `<textarea style="width:100%;min-height:300px">${esc(txt)}</textarea>`, null)); else modal('Mail à envoyer', `<textarea style="width:100%;min-height:300px">${esc(txt)}</textarea>`, null); return; }
  if (b.dataset.amail !== 'sent') return;
  for (const x of pend) { x.sent = stamp(); x.sentBy = S.user; } save(); toast('Marqué comme envoyé'); render();
});
const docCls = dc => dc.status === 'prop' || dc.status === 'draft' ? 'dprop' : 'dval';
const isPropDay = dt => { const t = tdsFor(dt); return !!(t && t.doc.status !== 'val'); };
// numérotation des TdS officiels : la semaine 1 est celle (lundi → dimanche) qui contient le 1er janvier
const weekNo = mon => { const j1 = mon.slice(0, 4) + '-01-01', m1 = E.addDays(j1, -((dow(j1) + 6) % 7)); return Math.floor(daysBetween(m1, mon) / 7) + 1; };
const isoWeek = dt => { const [y, m, d] = dt.split('-').map(Number); const x = new Date(Date.UTC(y, m - 1, d)); const n = x.getUTCDay() || 7; x.setUTCDate(x.getUTCDate() + 4 - n); const y0 = new Date(Date.UTC(x.getUTCFullYear(), 0, 1)); return Math.ceil(((x - y0) / 864e5 + 1) / 7); };
const AVIS = { ok: 'Valide', modif: 'Demande une modification', ko: 'Refuse' };
let propEdit = null;
function nextFrom() { const all = BASE_DOCS.concat(S.props || []); const last = all.reduce((m, d) => { const e = E.addDays(d.from, d.weeks.length * 7); return e > m ? e : m; }, '2000-01-01'); return last; }
function newProp() {
  const from = nextFrom(), cy = cycleOf(from), [n, yy] = cy.n.split('/');
  const weeks = [0, 1, 2, 3].map(w => { const mon = E.addDays(from, w * 7), sun = E.addDays(mon, 6);
    const abs = [...new Set(prevAll().filter(p => p.cat === 'conge' && p.from <= sun && p.to >= mon).map(p => p.who))];
    const ch = (S.roster.find(r => r.fn === 'chef') || {}).tri || '', it = (S.roster.find(r => r.fn === 'interim') || {}).tri || ch;
    const pres = [0, 1, 2, 3, 4, 5, 6].filter(k => !prevAll().some(x => x.who === ch && ['conge', 'mission_hors', 'interim'].includes(x.cat) && x.from <= E.addDays(mon, k) && x.to >= E.addDays(mon, k))).length;
    return { s: 'S' + weekNo(mon), days: Array.from({ length: 7 }, () => ['', '']), bureau: [], absents: abs, chef: pres >= 4 ? ch : it }; });
  const p = { id: uid(), ref: `TdS ${pad(+n)}-20${yy}`, version: 'V0 - brouillon', maj: shortDate(todayISO()) + '/' + todayISO().slice(2, 4), from, weeks, obs: [], status: 'draft', avis: {}, by: S.user };
  S.props.push(p); propEdit = p.id; save(); return p;
}
function propsBox() {
  const ps = S.props || [];
  const editor = ps.find(p => p.id === propEdit);
  const st = p => p.status === 'draft' ? '<span class="chip dprop">Brouillon · non visible des contrôleurs</span>' : p.status === 'prop' ? '<span class="chip dprop">V0 · proposition envoyée</span>' : '<span class="chip dval">Validé</span>';
  const avisSum = p => { const others = S.roster.map(r => r.tri).filter(t => t !== p.by); const n = k => others.filter(t => (p.avis[t] || {}).v === k).length; return `${n('ok')} valide · ${n('modif')} modif. · ${n('ko')} refus · ${others.filter(t => !p.avis[t]).length} sans réponse`; };
  return `<div class="box"><div class="dselh"><h2>Propositions de TdS</h2><button class="pri" data-prop="new">+ Préparer le prochain TdS</button></div>
  <p class="note">Le chef CA prépare un brouillon, puis l'envoie aux contrôleurs en V0 (en jaune). Chacun valide, refuse ou demande une modification. Le chef valide ensuite le TdS, qui passe en V1 (en vert).</p>
  ${ps.map(p => `<div class="propc"><div><b>${esc(p.ref)}</b> · ${shortDate(p.from)} → ${shortDate(E.addDays(p.from, 27))} ${st(p)}${p.status === 'prop' ? `<div class="note">${avisSum(p)}</div>` : ''}</div>
    <div class="acts"><button data-prop="edit" data-id="${p.id}">${propEdit === p.id ? 'Fermer' : 'Modifier'}</button>${p.status === 'draft' ? `<button class="pri" data-prop="send" data-id="${p.id}">Envoyer aux contrôleurs (V0)</button>` : ''}${p.status === 'prop' ? `<button class="pri" data-prop="val" data-id="${p.id}">Valider le TdS (V1)</button>` : ''}<button class="ghost" data-prop="del" data-id="${p.id}">Supprimer</button></div>
    ${p.status === 'prop' ? avisList(p) : ''}</div>`).join('') || '<div class="note">Aucune proposition en cours.</div>'}
  ${editor ? propEditor(editor) : ''}</div>`;
}
function avisList(p) {
  return `<ul class="avl">${S.roster.filter(r => r.tri !== p.by).map(r => { const a = p.avis[r.tri]; return `<li>${triTag(r.tri)} ${a ? `<b class="av-${a.v}">${AVIS[a.v]}</b>${a.req ? `<ul class="rql">${a.req.map(q => `<li>${esc(reqText(q))}${reqDone(p, r.tri, q) ? ' <em class="rqok">traitée</em>' : ''}</li>`).join('')}</ul>` : a.c ? ' · ' + esc(a.c) : ''} <span class="note">${esc(String(a.at).slice(8, 10) + '/' + String(a.at).slice(5, 7) + ' ' + String(a.at).slice(11, 16))}</span>` : '<span class="note">pas encore répondu</span>'}</li>`; }).join('')}</ul>`;
}
// créneaux visés par une demande non traitée (créneau du demandeur et, pour un échange, celui du collègue)
const rqHit = (p, dt, k) => reqsOf(p).filter(x => !x.done && ((x.r.dt === dt && x.r.k === k) || (x.r.want === 'swap' && x.r.wdt === dt && x.r.wk === k))).map(x => reqText(x.r, x.who)).join('\n');
// raisons d'absence d'un contrôleur un jour donné, pour un brouillon (prévisions d'absences + colonnes Absents / Bureau de la semaine)
function propAbs(tri, dt, w) { const r = absentOn(tri, dt).filter(x => !/colonne Absents du TdS/.test(x) && x !== 'bureau'); if (w && (w.absents || []).includes(tri)) r.push('absent (colonne Absents)'); if (w && (w.bureau || []).includes(tri)) r.push('bureau'); const u = [...new Set(r)]; return u.filter(x => !u.some(y => y !== x && y.includes(x))); }
function propEditor(p) {
  const optDay = (v, dt, w) => `<option value="">—</option>` + S.roster.map(r => { const why = propAbs(r.tri, dt, w); return why.length && r.tri !== v ? `<option value="${esc(r.tri)}" disabled style="background:#eee;color:#999">${esc(r.tri)} · ${esc(why[0])}</option>` : `<option ${r.tri === v ? 'selected' : ''} style="background:${color(r.tri)};color:#fff;font-weight:700">${esc(r.tri)}</option>`; }).join('');
  const opt = (v, empty) => `<option value="">${empty}</option>` + S.roster.map(r => `<option ${r.tri === v ? 'selected' : ''} style="background:${color(r.tri)};color:#fff;font-weight:700">${esc(r.tri)}</option>`).join('');
  const sst = v => v ? ` class="tsel" style="background-color:${color(v)};color:#fff;border-color:${color(v)}"` : ' class="tsel"';
  // sélectionnés : pastille pleine (✕ pour retirer) ; autres : petit bouton « + » discret pour ajouter
  const chips = (w, wi, key) => { const on = S.roster.filter(r => w[key].includes(r.tri)), off = S.roster.filter(r => !w[key].includes(r.tri));
    return `${on.map(r => `<button type="button" class="pin" data-pchip="${wi}|${key}|${r.tri}" style="background:${color(r.tri)}" title="Retirer ${r.tri}">${r.tri} ✕</button>`).join('') || '<span class="note">personne</span>'}<span class="padd">${off.map(r => `<button type="button" class="pplus" data-pchip="${wi}|${key}|${r.tri}" title="Ajouter ${r.tri}">+ ${r.tri}</button>`).join('')}</span>`; };
  const issues = auditDoc(p);
  return `<div class="peditor"><h3>${esc(p.ref)} · ${shortDate(p.from)} → ${shortDate(E.addDays(p.from, 27))}</h3>
  <div class="acts"><button type="button" class="pri" data-prop="gen" data-id="${p.id}">Générer automatiquement</button><button type="button" data-prop="copy" data-id="${p.id}">Copier les vacations du TdS précédent</button></div>
  ${p.genStats ? genConfHTML(p, issues) + genStatsHTML(p) : ''}
  <div class="pgrid phead"><div class="pcol"></div>${WDL.map(x => `<div class="phd">${x}</div>`).join('')}</div>
  ${p.weeks.map((w, wi) => { const mon = E.addDays(p.from, wi * 7);
    const pills = key => w[key].map(t => `<button type="button" class="tri tx" data-pchip="${wi}|${key}|${t}" style="background:${color(t)}" title="Retirer ${t}">${esc(t)}<i>✕</i></button>`).join('');
    const adder = key => { const left = S.roster.filter(r => !w[key].includes(r.tri)); return left.length ? `<select class="padd2" data-padd="${wi}|${key}" aria-label="Ajouter"><option value="">+</option>${left.map(r => `<option value="${r.tri}" style="background:${color(r.tri)};color:#fff">${r.tri}</option>`).join('')}</select>` : ''; };
    return `<div class="pgrid wkb ped" id="pw_${wi}"><div class="pcol wcol">${wHead(w, mon)}
      <div class="wk">${wLab('chef', 'Chef')}<select class="tri tsel" data-pchef="${wi}"${sst(w.chef)}>${opt(w.chef, '—')}</select></div>
      <div class="wk">${wLab('abs', 'Absents')}${pills('absents')}${adder('absents')}</div>
      <div class="wk">${wLab('bur', 'Bureau')}${pills('bureau')}${adder('bureau')}</div></div>
      ${w.days.map((pr, di) => { const dt = E.addDays(mon, di); return `<div class="pday"><span class="dn">${shortDate(dt)}</span><span class="pair">${[0, 1].map(k => `<span class="srow"><span class="sh">${k ? 'PM' : 'AM'}</span><select class="tri tsel${rqHit(p, dt, k) ? ' rqhit' : ''}${pr[k] && propAbs(pr[k], dt, w).length ? ' absbad' : ''}" data-pday="${wi}|${di}|${k}"${sst(pr[k])}${rqHit(p, dt, k) ? ` title="${esc(rqHit(p, dt, k))}"` : pr[k] && propAbs(pr[k], dt, w).length ? ` title="${esc(pr[k] + ' absent : ' + propAbs(pr[k], dt, w).join(', '))}"` : ''}>${optDay(pr[k], dt, w)}</select></span>`).join('')}</span></div>`; }).join('')}<div class="lane">${weekBanners(mon)}</div></div>`; }).join('')}
  ${(() => { const m = []; p.weeks.forEach((w, wi) => w.days.forEach((pr, di) => { const dt = E.addDays(p.from, wi * 7 + di); for (const x of pr) if (x) { const why = propAbs(x, dt, w); if (why.length) m.push(`${x} le ${shortDate(dt)} (${why.join(', ')})`); } })); return m.length ? `<div class="warn absw">⚠ <b>Contrôleur absent placé sur une vacation</b> : ${esc(m.join(' · '))}. Choisis un autre contrôleur.</div>` : ''; })()}
  <label for="pobs">Observations (une par ligne)</label><textarea id="pobs" rows="3">${esc(p.obs.join('\n'))}</textarea>
  ${(() => { const m = []; for (let i = 0; i < p.weeks.length * 7; i++) { const dt = E.addDays(p.from, i), pair = p.weeks[Math.floor(i / 7)].days[i % 7] || []; for (const t of pair) if (t && prevAll().some(x => x.cat === 'off' && x.who === t && x.from <= dt && x.to >= dt)) m.push(`${t} le ${shortDate(dt)}`); } return m.length ? `<div class="warn">Off demandé non respecté : ${esc(m.join(', '))}. Modifie la vacation ou relance la génération.</div>` : ''; })()}
  <div class="rbox ${issues.length ? 'ko' : 'ok'}"><b>${issues.length ? issues.length + ' point(s) à revoir selon les règles' : 'Toutes les règles vérifiées sont respectées'}</b>${issues.length ? `<ul class="rules">${issues.slice(0, 40).map(x => `<li class="ko">✗ ${shortDate(x.dt)} · ${esc(x.msg)}</li>`).join('')}${issues.length > 40 ? `<li class="note">+${issues.length - 40} autres</li>` : ''}</ul>` : ''}</div></div>`;
}
function avisBox(doc) {
  // on relit la proposition à jour (après une synchro, l'objet affiché peut être une ancienne copie sans le nouvel avis)
  doc = (S.props || []).find(p => p.id === doc.id) || doc;
  const me = S.user, a = (doc.avis || {})[me], head = `<div><b>${esc(doc.ref)} · V0 - proposition</b>${a && !isChef() ? ` <span class="avp av-${a.v}">${{ ok: 'Validé par toi', modif: 'Modification demandée', ko: 'Refusé par toi' }[a.v]}</span>` : ''} <span class="note">du ${shortDate(doc.from)} au ${shortDate(E.addDays(doc.from, 27))} · MAJ ${esc(doc.maj)}</span></div>`;
  if (isChef()) return `<div class="box avisb">${head}${avisList(doc)}</div>`;
  if (!me) return `<div class="box avisb">${head}<p class="note">Choisis ton trigramme pour donner ton avis.</p></div>`;
  // avis déjà donné : seulement la confirmation ; les boutons reviennent si le chef CA modifie la V0 (les avis sont alors remis à zéro)
  if (a) { const when = a.at ? ` le ${esc(String(a.at).slice(8, 10) + '/' + String(a.at).slice(5, 7))} à ${esc(String(a.at).slice(11, 16))}` : '';
    const t = { ok: 'Tu as validé cette proposition', modif: 'Tu as demandé une modification', ko: 'Tu as refusé cette proposition' }[a.v];
    return `<div class="box avisb av-done avd-${a.v}">${head}<div class="avok"><span class="ck">${a.v === 'ok' ? '✓' : a.v === 'ko' ? '✕' : '!'}</span><div><b>${t}</b><span>${when}. Le chef CA a été prévenu.${a.req ? '' : a.c ? ' Ton commentaire : « ' + esc(a.c) + ' »' : ''}</span>${a.req ? `<ul class="rql">${a.req.map(r => `<li>${esc(reqText(r))}${reqDone(doc, me, r) ? ' <em class="rqok">traitée</em>' : ''}</li>`).join('')}</ul>` : ''}</div></div>
      <div class="acts"><button type="button" data-rqopen="${doc.id}">${a.v === 'modif' ? 'Modifier ma demande' : 'Demander une modification'}</button></div>
      <p class="note">Si le chef CA modifie cette proposition, il te sera demandé de redonner ton avis.</p></div>`; }
  return `<div class="box avisb">${head}<p>Le chef CA propose ce tableau de service (horaires et astreintes de nuit). Donne ton avis :</p>
  <div class="acts" style="margin-top:8px"><button class="pri" data-avis="ok|${doc.id}">Je valide</button><button type="button" data-rqopen="${doc.id}">Demander une modification</button></div>
  <details class="avchg"><summary>Je refuse ce tableau</summary><label for="avc">Pourquoi ? (obligatoire)</label><input id="avc" maxlength="300"><div class="acts" style="margin-top:8px"><button data-avis="ko|${doc.id}">Envoyer mon refus</button></div></details></div>`;
}
// ---------- demandes de modification structurées : créneau (AM / PM, le PM fait la nuit) + souhait, plus de texte libre
const SL = ['AM', 'PM'], WANT = { off: 'ne pas assurer ce créneau', swap: 'échanger', on: 'être de service', other: 'autre' };
const pSlot = (p, dt, k) => { const i = daysBetween(p.from, dt); if (i < 0 || i >= p.weeks.length * 7) return ''; return ((p.weeks[Math.floor(i / 7)].days[i % 7]) || [])[k] || ''; };
const pDays = p => Array.from({ length: p.weeks.length * 7 }, (_, i) => E.addDays(p.from, i));
const reqText = (r, withWho) => { const s = `${SL[r.k]} du ${shortDate(r.dt)}`;
  const w = r.want === 'swap' ? `échanger avec ${r.with} (son ${SL[r.wk]} du ${shortDate(r.wdt)})` : r.want === 'off' ? `ne pas assurer${r.cur ? ' (prévu : ' + r.cur + ')' : ''}` : r.want === 'on' ? `être de service${r.cur ? ' (prévu : ' + r.cur + ')' : ''}` : 'autre';
  return (withWho ? withWho + ' · ' : '') + s + ' : ' + w + (r.note ? ', « ' + r.note + ' »' : ''); };
// une demande est traitée quand le chef CA a changé le créneau concerné
const reqDone = (p, who, r) => r.want === 'on' ? pSlot(p, r.dt, r.k) === who : r.want === 'swap' ? pSlot(p, r.dt, r.k) !== r.cur || pSlot(p, r.wdt, r.wk) !== r.wcur : r.want === 'off' ? pSlot(p, r.dt, r.k) !== r.cur : false;
const reqsOf = p => { const out = []; for (const [who, a] of Object.entries(p.avis || {})) if (a.v === 'modif') for (const r of a.req || []) out.push({ who, r, done: reqDone(p, who, r) }); return out; };
function reqModal(p) {
  const me = S.user, days = pDays(p), dopt = sel => days.map(d => `<option value="${d}" ${d === sel ? 'selected' : ''}>${new Date(d + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'short' })} ${shortDate(d)}</option>`).join('');
  const mine = days.flatMap(d => [0, 1].filter(k => pSlot(p, d, k) === me).map(k => ({ d, k })))[0] || { d: days[0], k: 0 };
  let rows = [{ dt: mine.d, k: mine.k, want: 'off', with: '', wdt: mine.d, wk: 0, note: '' }];
  const read = () => { rows = [...document.querySelectorAll('#dlg .rq')].map(el => { const g = n => (el.querySelector(`[data-f="${n}"]`) || {}).value || ''; const kk = el.querySelector('[data-f="k"]:checked'), wk = el.querySelector('[data-f="wk"]:checked');
    return { dt: g('dt'), k: kk ? +kk.value : 0, want: g('want'), with: g('with'), wdt: g('wdt'), wk: wk ? +wk.value : 0, note: g('note').trim() }; }); };
  const row = (r, i) => { const cur = pSlot(p, r.dt, r.k), wcur = r.with ? pSlot(p, r.wdt, r.wk) : '';
    return `<fieldset class="rq" data-i="${i}"><legend>Créneau ${i + 1}${i ? ` <button type="button" class="ghost" data-rqdel="${i}">Retirer</button>` : ''}</legend>
      <div class="fg"><div><label>Jour</label><select data-f="dt">${dopt(r.dt)}</select></div><div><label>Créneau</label><div class="vseg">${[0, 1].map(k => `<label><input type="radio" name="k${i}" data-f="k" value="${k}" ${r.k === k ? 'checked' : ''}><span>${SL[k]}${k ? ' (+ nuit)' : ''}</span></label>`).join('')}</div></div></div>
      <p class="note">Prévu : ${cur ? triTag(cur) : '<i>personne</i>'}</p>
      <label>Je souhaite</label><div class="vseg">${Object.entries(WANT).map(([k, l]) => `<label><input type="radio" name="w${i}" data-f="want" value="${k}" ${r.want === k ? 'checked' : ''}><span>${l[0].toUpperCase() + l.slice(1)}${k === 'swap' ? ' avec…' : ''}</span></label>`).join('')}</div>
      ${r.want === 'swap' ? `<div class="fg"><div><label>Avec</label><select data-f="with"><option value="">— choisir —</option>${S.roster.filter(x => x.tri !== me).map(x => `<option ${x.tri === r.with ? 'selected' : ''}>${x.tri}</option>`).join('')}</select></div><div><label>Son jour</label><select data-f="wdt">${dopt(r.wdt)}</select></div><div><label>Son créneau</label><div class="vseg">${[0, 1].map(k => `<label><input type="radio" name="wk${i}" data-f="wk" value="${k}" ${r.wk === k ? 'checked' : ''}><span>${SL[k]}</span></label>`).join('')}</div></div></div>${r.with ? `<p class="note">Prévu ce jour-là : ${wcur ? triTag(wcur) : '<i>personne</i>'}${wcur && wcur !== r.with ? ` (pas ${esc(r.with)} : vérifie le jour ou le créneau)` : ''}</p>` : ''}` : ''}
      <label>Précision <small>(facultatif)</small></label><input data-f="note" maxlength="200" value="${esc(r.note)}" placeholder="ex. rendez-vous médical"></fieldset>`; };
  const body = () => `<p class="note">${esc(p.ref)} · indique chaque créneau à changer. Le PM comprend l'astreinte de nuit.</p><div id="rqs">${rows.map(row).join('')}</div><button type="button" data-rqadd>+ Ajouter un autre créneau</button>`;
  // les radios « want » réutilisent le nom data-f : on lit la valeur cochée
  const fixRead = () => { read(); document.querySelectorAll('#dlg .rq').forEach((el, i) => { const w = el.querySelector('[data-f="want"]:checked'); if (w) rows[i].want = w.value; }); };
  const redraw = autoWith => { fixRead();
    // collègue choisi : on se place sur son créneau le plus proche du jour demandé
    if (autoWith) for (const r of rows) if (r.want === 'swap' && r.with && pSlot(p, r.wdt, r.wk) !== r.with) { const c = days.flatMap(d => [0, 1].filter(k => pSlot(p, d, k) === r.with).map(k => ({ d, k }))).sort((x, y) => Math.abs(daysBetween(r.dt, x.d)) - Math.abs(daysBetween(r.dt, y.d)))[0]; if (c) { r.wdt = c.d; r.wk = c.k; } }
    document.getElementById('rqs').outerHTML = `<div id="rqs">${rows.map(row).join('')}</div>`; };
  reqModal.redraw = redraw; reqModal.add = () => { fixRead(); rows.push({ dt: rows.at(-1).dt, k: 0, want: 'off', with: '', wdt: rows.at(-1).dt, wk: 0, note: '' }); document.getElementById('rqs').outerHTML = `<div id="rqs">${rows.map(row).join('')}</div>`; };
  reqModal.del = i => { fixRead(); rows.splice(i, 1); document.getElementById('rqs').outerHTML = `<div id="rqs">${rows.map(row).join('')}</div>`; };
  modal('Demander une modification', body(), () => {
    fixRead();
    for (const r of rows) { if (r.want === 'swap' && !r.with) return toast('Choisis avec qui échanger'), false; if (r.want === 'other' && !r.note) return toast('Pour « Autre », précise ta demande'), false; }
    const req = rows.map(r => Object.assign(r, { cur: pSlot(p, r.dt, r.k), wcur: r.want === 'swap' ? pSlot(p, r.wdt, r.wk) : '' }));
    const txt = req.map(r => reqText(r)).join(' ; ');
    p.avis[me] = { v: 'modif', c: txt, at: stamp(), req };
    notify('chef', `${me} · ${p.ref} : demande de modification. ${txt}`, 'gestion');
    for (const t of new Set(req.filter(r => r.want === 'swap').map(r => r.with))) notify(t, `${me} demande au chef CA d'échanger avec toi sur la V0 ${p.ref} : ${req.filter(r => r.with === t).map(r => `son ${SL[r.k]} du ${shortDate(r.dt)} contre ton ${SL[r.wk]} du ${shortDate(r.wdt)}`).join(' ; ')}`, 'tds');
    save(); toast('Demande envoyée au chef CA'); render();
  }, '', 'Envoyer la demande');
}
document.addEventListener('change', e => { if (!e.target.closest('#dlg .rq')) return; if (e.target.matches('[data-f="want"], [data-f="with"], [data-f="dt"], [data-f="k"], [data-f="wdt"], [data-f="wk"]')) reqModal.redraw && reqModal.redraw(e.target.matches('[data-f="with"]')); });
document.addEventListener('click', e => { const a = e.target.closest('[data-rqadd]'); if (a) return reqModal.add(); const d = e.target.closest('[data-rqdel]'); if (d) return reqModal.del(+d.dataset.rqdel);
  const go = e.target.closest('[data-rqgo]'); if (go) { const [id, wi] = go.dataset.rqgo.split('|'); propEdit = id; render(); setTimeout(() => { const w = document.getElementById('pw_' + wi); if (w) w.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 50); return; }
  const o = e.target.closest('[data-rqopen]'); if (o) { const p = propById(o.dataset.rqopen); if (p) reqModal(p); } });
const propById = id => (S.props || []).find(p => p.id === id);
document.addEventListener('click', e => {
  const b = e.target.closest('[data-prop]');
  if (b) { if (!isChef()) return toast('Réservé au chef CA'); let act = b.dataset.prop; const p = propById(b.dataset.id);
    if (act === 'new') { const n = newProp(); toast(`Brouillon ${n.ref} créé`); return render(); }
    if (act === 'edit') { propEdit = propEdit === p.id ? null : p.id; return render(); }
    if (act === 'regen') { const r0 = document.querySelector('input[name="gcsac"]:checked'); p.genSac = r0 && r0.value ? [r0.value] : []; act = 'gen'; }
    if (act === 'gen') { const run = () => { const t0 = Date.now(), r = generateTdsBest(p); close(); if (r) v0Changed(p); if (!r) { toast('Aucune solution trouvée : trop d\'absences pour respecter toutes les règles'); return render(); }
        toast('TdS généré'); save(); render(); setTimeout(() => { const g = document.getElementById('gconf'); if (g) g.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, 60); };
      return p.weeks.some(w => w.days.some(d => d[0] || d[1])) ? ask('Générer automatiquement', 'Les vacations déjà saisies dans ce brouillon seront remplacées par une nouvelle proposition.', 'Générer', run) : run(); }
    if (act === 'copy') { const prev = BASE_DOCS.concat(S.props).filter(d => d.from < p.from).sort((x, y) => x.from < y.from ? 1 : -1)[0]; if (!prev) return toast('Pas de TdS précédent');
      p.weeks.forEach((w, wi) => { const pw = prev.weeks[wi]; if (pw) w.days = pw.days.map(x => x.slice()); }); v0Changed(p); save(); toast(`Vacations copiées depuis ${prev.ref}`); return render(); }
    if (act === 'send') { p.status = 'prop'; p.v0At = todayISO(); p.version = 'V0 - proposition'; p.maj = shortDate(todayISO()) + '/' + todayISO().slice(2, 4); for (const r of S.roster) if (r.tri !== S.user) notify(r.tri, `Proposition ${p.ref} (V0) : donne ton avis (valider, refuser ou demander une modification)`, 'tds'); save(); toast('Proposition envoyée aux contrôleurs'); return render(); }
    if (act === 'val') { const nok = S.roster.filter(r => (p.avis[r.tri] || {}).v && p.avis[r.tri].v !== 'ok').length;
      const doVal = () => { close(); p.status = 'val'; p.version = 'V1 - validée'; p.maj = shortDate(todayISO()) + '/' + todayISO().slice(2, 4); for (const r of S.roster) notify(r.tri, `${p.ref} validé (V1)`, 'tds'); save(); toast(`${p.ref} validé en V1`); render(); };
      return nok ? ask('Valider le TdS', `${nok} contrôleur(s) n'ont pas validé cette proposition (refus ou demande de modification).`, 'Valider quand même', doVal) : doVal(); }
    if (act === 'del') return ask(`Supprimer ${p.ref}`, `${p.ref} (${p.version}) sera supprimé${p.status !== 'draft' ? ' pour tous les contrôleurs' : ''}. Cette action est définitive.`, 'Supprimer', () => { close(); S.props = S.props.filter(x => x !== p); if (propEdit === p.id) propEdit = null; save(); toast(`${p.ref} supprimé`); render(); });
  }
  const c = e.target.closest('[data-pchip]');
  if (c) { const p = propById(propEdit); if (!p) return; const [wi, key, tri] = c.dataset.pchip.split('|'); const arr = p.weeks[+wi][key]; const i = arr.indexOf(tri); i < 0 ? arr.push(tri) : arr.splice(i, 1); v0Changed(p); save(); return render(); }
  const av = e.target.closest('[data-avis]');
  if (av) { const [v, id] = av.dataset.avis.split('|'), p = propById(id), c2 = ($('#avc') || {}).value || ''; if (!p || !S.user) return;
    if (v !== 'ok' && !c2.trim()) return toast('Ajoute un commentaire pour expliquer ta demande');
    p.avis[S.user] = { v, c: c2.trim(), at: stamp() }; notify('chef', `${S.user} · ${p.ref} : ${AVIS[v]}${c2.trim() ? ' (' + c2.trim() + ')' : ''}`, 'gestion'); save(); toast('Avis envoyé au chef CA'); return render(); }
});
// V0 modifiée après envoi : le délai d'une semaine repart et chacun doit redonner son avis
function v0Changed(p) {
  if (!p || p.status !== 'prop') return;
  if (p.v0At === todayISO() && !Object.keys(p.avis || {}).length) return;
  p.v0At = todayISO(); p.avis = {}; p.v0Rev = (p.v0Rev || 0) + 1; p.maj = shortDate(todayISO()) + '/' + todayISO().slice(2, 4);
  for (const r of S.roster) if (r.tri !== S.user) notify(r.tri, `${p.ref} V0 modifiée par ${S.user} : merci de redonner ton avis (validation dans une semaine, ou dès que tout le monde est d'accord)`, 'tds');
  toast('V0 modifiée : avis remis à zéro, le délai d\'une semaine repart');
}
document.addEventListener('change', e => {
  const p = propById(propEdit); if (!p) return;
  const d = e.target.closest('[data-pday]'); if (d) { const [wi, di, k] = d.dataset.pday.split('|').map(Number); p.weeks[wi].days[di][k] = d.value; v0Changed(p); save(); return render(); }
  const ad = e.target.closest('[data-padd]'); if (ad) { if (!ad.value) return; const [wi, key] = ad.dataset.padd.split('|'); p.weeks[+wi][key].push(ad.value); v0Changed(p); save(); return render(); }
  const ch = e.target.closest('[data-pchef]'); if (ch) { p.weeks[+ch.dataset.pchef].chef = ch.value; v0Changed(p); save(); return render(); }
  if (e.target.id === 'pobs') { p.obs = e.target.value.split('\n').map(x => x.trim()).filter(Boolean); save(); }
});

// essais du lundi : liste mise à jour d'après le PV réel (ancienne liste par défaut remplacée)
S.lundi = (S.lundi || []).map(x => x === 'Test PCL' ? 'Essai PCL' : x);
if (JSON.stringify(S.lundi) === JSON.stringify(['PVS-1', 'Essais ICOM'])) { S.lundi = ['Essais ICOM, VHF secours, HF', 'Essai SI 30 min, GE1 pour la semaine', 'Essai PCL']; save(); }
// ---------- Génération automatique d'un TdS (règles d'abord, puis prévisions d'absences et spécificités de chaque agent)
function genSlots(dt) { const pt = TD.pattern[dow(dt)], w = sg => sg.reduce((t, [s, e]) => t + P(e) - P(s), 0);
  return [{ st: P(pt.j1[0][0]), en: P(pt.j1[pt.j1.length - 1][1]), wk: w(pt.j1) }, { st: P(pt.j2[0][0]), en: P(pt.j2[pt.j2.length - 1][1]), wk: w(pt.j2) }]; }
function generateTds(p, tries = 1500) {
  const days = []; for (let i = 0; i < 28; i++) days.push(E.addDays(p.from, i));
  const chef = (S.roster.find(r => r.fn === 'chef') || {}).tri;
  const tour = S.roster.filter(r => r.tri !== chef).map(r => r.tri), all = S.roster.map(r => r.tri), R0 = Object.fromEntries(S.roster.map(r => [r.tri, r]));
  // vide le brouillon pour que la disponibilité ne dépende pas d'un ancien remplissage
  p.weeks.forEach(w => { w.days = w.days.map(() => ['', '']); w.bureau = []; });
  const sac = new Set(p.genSac || []);
  // poids d'un off demandé : 400 ; off accepté comme sacrifiable : 40 (pris seulement si ça aide vraiment)
  const offWish = (t, dt) => { const xs = prevAll().filter(x => x.who === t && x.cat === 'off' && x.from <= dt && x.to >= dt); return !xs.length ? 0 : xs.every(x => sac.has(offKey(x))) ? 40 : 400; };
  const av = {}; for (const dt of days) { av[dt] = {}; for (const t of all) av[dt][t] = !absentOn(t, dt).length; }
  // off demandé : souhait respecté si possible (priorité la plus faible), pas une interdiction
  const ow = {}; for (const dt of days) { ow[dt] = {}; for (const t of all) ow[dt][t] = offWish(t, dt); }
  // jours de repos souhaités autour des congés : 3 jours en moyenne avant et après (plus si possible) pour partir plus tôt
  const cg0 = prevAll().filter(x => ['conge', 'mission_hors'].includes(x.cat) && all.includes(x.who) && x.to >= E.addDays(p.from, -10) && x.from <= E.addDays(p.from, 38)).map(x => ({ who: x.who, from: x.from, to: x.to, cat: x.cat })).sort((x, y) => x.who.localeCompare(y.who) || x.from.localeCompare(y.from));
  const cg = []; for (const x of cg0.filter(x => E.addDays(x.to, 5) >= p.from && E.addDays(x.from, -5) <= E.addDays(p.from, 27))) { const l = cg[cg.length - 1]; if (l && l.who === x.who && E.addDays(l.to, 1) >= x.from) { if (x.to > l.to) l.to = x.to; if (x.cat !== l.cat) l.cat = 'mix'; } else cg.push(Object.assign({}, x)); } // congés qui se suivent : une seule période
  const near = {}; for (const dt of days) { near[dt] = {}; for (const t of all) { let w = 0; for (const x of cg) if (x.who === t) { const before = daysBetween(dt, x.from), after = daysBetween(x.to, dt); const k = before > 0 ? before : after > 0 ? after : 0, f = before > 0 ? 1 : 0.5; if (k >= 1 && k <= 3) w = Math.max(w, (40 - (k - 1) * 4) * f); else if (k >= 4 && k <= 5) w = Math.max(w, 10 * f); } near[dt][t] = w; } }
  const SL = Object.fromEntries(days.map(d => [d, genSlots(d)]));
  // historique des 7 jours précédents (TdS validés)
  const hist = {}; for (let k = 1; k <= 7; k++) { const d = E.addDays(p.from, -k), c = ctrlsWith(d); if (c) { const sl = TD.pattern[dow(d)] ? genSlots(d) : null; c.forEach((x, i) => { if (x.tri && sl) (hist[d] ||= {})[x.tri] = Object.assign({ s: i }, sl[i]); }); } }
  const chefDay = dt => tour.filter(t => !av[dt][t]).length >= 2; // le chef CA n'entre dans le tour qu'avec 2 absents
  let best = null; const starts = [];
  for (let n = 0; n < tries; n++) {
    const asg = {}, cnt = {}; all.forEach(t => cnt[t] = 0);
    const strict = n % 2 === 0; // un essai sur deux : les 3 jours autour des congés et missions sont réservés au repos
    const at = (t, d) => (asg[d] && asg[d][t]) || (hist[d] && hist[d][t]) || null;
    const wkCount = (t, wi, upto) => { let c = 0; for (let k = wi * 7; k < Math.min(upto, wi * 7 + 7); k++) if (asg[days[k]] && asg[days[k]][t]) c++; return c; };
    let ok = true, cost = 0;
    for (let i = 0; i < 28 && ok; i++) {
      const dt = days[i], wi = Math.floor(i / 7), prev = E.addDays(dt, -1), sl = SL[dt];
      const cands = all.filter(t => av[dt][t] && (t !== chef || chefDay(dt)) && !(strict && near[dt][t] >= 30));
      const feas = (t, s) => {
        if (R0[t].only === 'AM' && s === 1) return false; if (R0[t].only === 'PM' && s === 0) return false;
        const y = at(t, prev); if (y && 1440 - y.en + sl[s].st < 660) return false; // 11 h de repos
        let run = 1; for (let k = 1; k <= 5; k++) if (at(t, E.addDays(dt, -k))) run++; else break; if (run > 5) return false;
        { let h = sl[s].en - sl[s].st, n = 1; for (let k = 1; k <= 6; k++) { const z = at(t, E.addDays(dt, -k)); if (z) { h += z.en - z.st; n++; } } if (h > MAX_VAC7 || h + 15 * n > MAX_EFF7) return false; }   // 7 jours glissants : 44 h de vacations, 48 h de travail effectif (arrêté art. 25)
        if (cnt[t] >= 14) return false;
        if (wkCount(t, wi, i) >= 5) return false;
        return true; };
      const sc = (t, s) => {
        let c = 0; const wc = wkCount(t, wi, i), pw = wi ? wkCount(t, wi - 1, wi * 7) : null, tgt = pw == null ? 3.5 : pw >= 4 ? 3 : 4;
        c += Math.max(0, wc + 1 - tgt) * 6 + (wc + 1 > 4 ? 20 : 0) - (wc < tgt ? 2 : 0);
        const y = at(t, prev); const pref = R0[t].gpref;
        if (y) { c -= pref === 'groupe' ? 4 : 1.5; if (y.s === s) c -= 1.5; } else if (pref === 'groupe') { let off = 0; for (let k = 1; k <= 3 && !at(t, E.addDays(dt, -k)); k++) off++; c += off < 2 ? 4 : 0; }
        if (pref === 'proche') c += 0.8;
        if (t === chef) c += 8;
        c += ow[dt][t];
        c += near[dt][t];
        return c + Math.random() * 3; };
      const opts = [];
      for (const a of cands) if (feas(a, 0)) for (const b of cands) if (b !== a && feas(b, 1)) opts.push([a, b, sc(a, 0) + sc(b, 1)]);
      if (!opts.length) { ok = false; break; }
      opts.sort((x, y) => x[2] - y[2]); const pick = opts[Math.floor(Math.random() * Math.min(3, opts.length))];
      asg[dt] = { [pick[0]]: Object.assign({ s: 0 }, sl[0]), [pick[1]]: Object.assign({ s: 1 }, sl[1]) }; cnt[pick[0]]++; cnt[pick[1]]++; cost += pick[2];
      // fin de semaine civile : 2 jours de repos consécutifs pour chacun
      if (i % 7 === 6) for (const t of all) { let bestRun = 0, run = 0; for (let k = i - 6; k <= i; k++) { run = asg[days[k]][t] ? 0 : run + 1; bestRun = Math.max(bestRun, run); } if (bestRun < 2) { ok = false; break; } }
    }
    if (!ok) continue;
    // équité : 7 vacations sur 14 jours, alternance 3 / 4 (4 / 4 et 2 tolérés)
    for (const t of tour) { const w = [0, 1, 2, 3].map(k => wkCount(t, k, 28)); for (let k = 1; k < 4; k++) { if (w[k] === 4 && w[k - 1] === 4) cost += 10; if (w[k] + w[k - 1] !== 7) cost += 4 * Math.abs(w[k] + w[k - 1] - 7); } }
    // repos autour des congés : moins de 3 jours, pénalité forte
    for (const x of cg) for (const [from, step] of [[x.from, -1], [x.to, 1]]) { let rest = 0, inside = 0; for (let k = 1; k <= 3; k++) { const d = E.addDays(from, step * k); if (d < p.from || d > days[27]) continue; inside++; if (!av[d][x.who]) break; if (asg[d] && asg[d][x.who]) break; rest++; } if (inside) cost += (inside - rest) * 10 + 30 * Math.max(0, Math.min(inside, 2) - rest); }
    starts.push({ asg, cost, n }); if (!best || cost < best.cost) best = { asg, cost, n };
  }
  if (!best) return null;
  // amélioration locale : on remplace un contrôleur sur une case tant que le planning complet s'améliore (règles toujours vérifiées)
  const prevW = {}, prevFull = {}; for (const t of all) { let c = 0, avl = 0; for (let k = 1; k <= 7; k++) { const d = E.addDays(p.from, -k); if (hist[d] && hist[d][t]) c++; if (!absentOn(t, d).length) avl++; } prevW[t] = c; prevFull[t] = avl >= 5; }
  const evalPlan = A => { // A[i] = [am, pm]
    const at2 = (t, i) => { if (i >= 0) { const pr = A[i]; return pr[0] === t ? Object.assign({ s: 0 }, SL[days[i]][0]) : pr[1] === t ? Object.assign({ s: 1 }, SL[days[i]][1]) : null; } const d = E.addDays(p.from, i); return (hist[d] && hist[d][t]) || null; };
    let cost = 0; const cnt2 = {}; all.forEach(t => cnt2[t] = 0);
    for (let i = 0; i < 28; i++) { const dt = days[i], [a0, b0] = A[i]; if (!a0 || !b0 || a0 === b0) return null;
      for (const [t, s] of [[a0, 0], [b0, 1]]) { if (!av[dt][t]) return null; if (t === chef && !chefDay(dt)) return null; if (R0[t].only === 'AM' && s === 1 || R0[t].only === 'PM' && s === 0) return null;
        const y = at2(t, i - 1); if (y && 1440 - y.en + SL[dt][s].st < 660) return null;
        let run = 1; for (let k = 1; k <= 5; k++) if (at2(t, i - k)) run++; else break; if (run > 5) return null; if (run === 5) cost += 100; // 5 vacations d'affilée : autorisé mais à éviter
        { let h = SL[dt][s].en - SL[dt][s].st, n = 1; for (let k = 1; k <= 6; k++) { const z = at2(t, i - k); if (z) { h += z.en - z.st; n++; } } if (h > MAX_VAC7 || h + 15 * n > MAX_EFF7) return null; }
        if (++cnt2[t] > 14) return null;
        if (t === chef) cost += 8; cost += ow[dt][t]; cost += near[dt][t];
        if (y) { if (R0[t].gpref === 'groupe') cost -= 4; if (y.s === s) cost -= 1.5; } } }
    for (let wi = 0; wi < 4; wi++) for (const t of all) { let bestRun = 0, run = 0, c = 0; for (let k = wi * 7; k < wi * 7 + 7; k++) { const w = A[k].includes(t); if (w) c++; run = w ? 0 : run + 1; bestRun = Math.max(bestRun, run); } if (bestRun < 2) return null; if (c > 5) return null; if (tour.includes(t) && av[days[wi * 7]][t] !== undefined) { const avail = days.slice(wi * 7, wi * 7 + 7).filter(d => av[d][t]).length; if (avail >= 5) { if (c > 4) cost += 25 * (c - 4); if (c < 3) cost += 15 * (3 - c); } } }
    for (const t of tour) { const w = [0, 1, 2, 3].map(k => A.slice(k * 7, k * 7 + 7).filter(x => x.includes(t)).length); const full = [0, 1, 2, 3].map(k => days.slice(k * 7, k * 7 + 7).filter(d => av[d][t]).length >= 5);
      // continuité avec la dernière semaine du TdS précédent (rythme sur 14 jours)
      if (full[0] && prevW[t] != null && prevFull[t]) { if (w[0] === 4 && prevW[t] === 4) cost += 30; cost += 25 * Math.abs(w[0] + prevW[t] - 7); }
      for (let k = 1; k < 4; k++) if (full[k] && full[k - 1]) { if (w[k] === 4 && w[k - 1] === 4) cost += 30; cost += 25 * Math.abs(w[k] + w[k - 1] - 7); } }
    for (const x of cg) for (const [from, step] of [[x.from, -1], [x.to, 1]]) { let rest = 0, inside = 0; for (let k = 1; k <= 3; k++) { const d = E.addDays(from, step * k), i = daysBetween(p.from, d); if (i < 0 || i > 27) continue; inside++; if (!av[d][x.who] || A[i].includes(x.who)) break; rest++; } if (inside) { const m = inside - rest; cost += (step < 0 ? 2 : 1) * (12 * m * m + 8 * m); const lack = Math.max(0, Math.min(inside, 2) - rest); cost += 40 * lack; } } // au moins 2 jours off avant un départ et au retour : souhaité, pas obligatoire // repos avant un départ prioritaire sur le repos au retour // pénalité croissante : on partage équitablement les jours de repos
    return cost; };
  // plusieurs départs différents, recuit simulé sur chacun, on garde le meilleur
  const toA = asg => days.map(d => { const a = asg[d], pr = ['', '']; for (const t in a) pr[a[t].s] = t; return pr; });
  const seeds = starts.sort((x, y) => x.cost - y.cost).filter((s, k, arr) => k === 0 || s.cost !== arr[k - 1].cost).slice(0, 3);
  let A = toA(best.asg), cur = evalPlan(A);
  for (const sd of seeds) { let a0 = toA(sd.asg), c0 = evalPlan(a0); if (c0 == null) continue; let bA = a0, bC = c0; const N = 35000;
    for (let it = 0; it < N; it++) { const T = 40 * Math.pow(1 - it / N, 2) + 0.05, B = a0.map(x => x.slice()), i = Math.floor(Math.random() * 28), s = Math.random() < 0.5 ? 0 : 1;
      if (Math.random() < 0.5) { const t = all[Math.floor(Math.random() * all.length)]; if (B[i][s] === t) continue; if (B[i][1 - s] === t) B[i][1 - s] = B[i][s]; B[i][s] = t; }
      else { const j = Math.floor(Math.random() * 28), t = B[i][s], u = B[j][s]; if (i === j || t === u || B[j].includes(t) || B[i].includes(u)) continue; B[i][s] = u; B[j][s] = t; }
      const c = evalPlan(B); if (c == null) continue;
      if (c <= c0 || Math.random() < Math.exp((c0 - c) / T)) { a0 = B; c0 = c; if (c < bC) { bC = c; bA = B; } } }
    if (cur == null || bC < cur) { A = bA; cur = bC; } }
  days.forEach((d, i) => { best.asg[d] = { [A[i][0]]: Object.assign({ s: 0 }, SL[d][0]), [A[i][1]]: Object.assign({ s: 1 }, SL[d][1]) }; });
  p.weeks.forEach((w, wi) => { w.days = w.days.map((_, di) => { const a = best.asg[days[wi * 7 + di]]; const pair = ['', '']; for (const t in a) pair[a[t].s] = t; return pair; });
    const used = w.days.some(d => d.includes(chef)); w.bureau = chef && !used && days.slice(wi * 7, wi * 7 + 7).some(d => av[d][chef]) ? [chef] : [];
    // stages et missions hors Bora : colonne Bureau (comme sur les TdS officiels) ; congés : colonne Absents
    const wd = days.slice(wi * 7, wi * 7 + 7); for (const t of all) if (!w.absents.includes(t) && !w.bureau.includes(t) && prevAll().some(x => x.who === t && x.cat === 'mission_hors' && x.from <= wd[6] && x.to >= wd[0])) w.bureau.push(t);
    w.chef = chef && days.slice(wi * 7, wi * 7 + 7).filter(d => av[d][chef]).length >= 4 ? chef : ((S.roster.find(r => r.fn === 'interim') || {}).tri || chef); });
  const miss = []; for (const dt of days) for (const t of all) if (ow[dt][t] && best.asg[dt][t]) miss.push(`${t} le ${shortDate(dt)}`);
  const around = cg.map(x => { const cnt = (from, step) => { let n = 0; for (let k = 1; k <= 7; k++) { const d = E.addDays(from, step * k); const inP = d >= p.from && d <= days[27]; const w = inP ? !!(best.asg[d] && best.asg[d][x.who]) : !!(ctrlsWith(d) || []).some(c => c.tri === x.who); if (w || absentOn(x.who, d).length) break; n++; } return n; };
    const pre = x.from > p.from && !absentOn(x.who, E.addDays(x.from, -1)).length, post = x.to < days[27] && !absentOn(x.who, E.addDays(x.to, 1)).length; return `${x.who} (${x.cat === 'conge' ? 'congé' : x.cat === 'mission_hors' ? 'mission' : 'absence'} du ${shortDate(x.from)} au ${shortDate(x.to)}) : ${pre ? cnt(x.from, -1) + ' j de repos avant' : ''}${pre && post ? ', ' : ''}${post ? cnt(x.to, 1) + ' j de repos après' : ''}`; }).filter(s => /j /.test(s));
  p.genStats = { at: stamp(), v: window.ORCA_V || 0, sac: (p.genSac || []).slice(), tries, cost: Math.round(best.cost), offMiss: miss, around, offAsked: days.reduce((n, dt) => n + all.filter(t => ow[dt][t]).length, 0) };
  return { tries };
}
// demandes d'off de la période (une par demande, doublons retirés)
const offKey = x => `${x.who}|${x.from}|${x.to}`;
function propOffs(p) {
  const end = E.addDays(p.from, p.weeks.length * 7 - 1), seen = new Set(), out = [];
  for (const x of prevAll()) if (x.cat === 'off' && x.to >= p.from && x.from <= end && !seen.has(offKey(x))) { seen.add(offKey(x)); out.push(x); }
  return out.sort((a, b) => a.from < b.from ? -1 : a.from > b.from ? 1 : a.who < b.who ? -1 : 1);
}
function offTags(x) {
  const tags = [], n = daysBetween(x.from, x.to) + 1, all = prevAll().filter(y => y.who === x.who && offKey(y) !== offKey(x));
  if (n > 1) tags.push(`${n} offs collés`);
  if (/\b(vol|vols|avion|voyage|billet|bateau|ferry)\b|\bNT[A-Z]{2}\b/i.test(x.note || '')) tags.push('voyage');
  const lab = { conge: 'congé', mission_hors: 'mission', mission_bora: 'mission' };
  for (const y of all) { if (y.from === E.addDays(x.to, 1)) tags.push(y.cat === 'off' ? 'collé à un autre off' : lab[y.cat] ? `juste avant ${lab[y.cat] === 'congé' ? 'son congé' : 'sa mission'} du ${shortDate(y.from)}` : '');
    if (y.to === E.addDays(x.from, -1)) tags.push(y.cat === 'off' ? 'collé à un autre off' : lab[y.cat] ? `juste après ${lab[y.cat] === 'congé' ? 'son congé' : 'sa mission'}` : ''); }
  return [...new Set(tags.filter(Boolean))];
}
const WDN = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const dayN = dt => `${WDN[new Date(dt + 'T12:00:00').getDay()]} ${shortDate(dt)}`;
// plusieurs générations complètes si un off n'est pas donné : on garde celle qui en manque le moins (les règles restent obligatoires)
function generateTdsBest(p) {
  const offMissed = () => { const m = (p.genStats && p.genStats.offMiss) || []; return m.filter(x => !(p.genSac || []).some(k => k.startsWith(String(x).split(' ')[0] + '|'))).length; };
  let best = null, tries = 0;
  for (let k = 0; k < 6; k++) { const r = generateTds(p); if (!r) { if (!best) return null; break; } tries += r.tries; const n = offMissed();
    if (!best || n < best.n) best = { n, weeks: JSON.parse(JSON.stringify(p.weeks)), stats: JSON.parse(JSON.stringify(p.genStats)) };
    if (n === 0) break; }
  p.weeks = best.weeks; p.genStats = best.stats; return { tries };
}
function genConfHTML(p, issues) {
  const g = p.genStats, [gd, gt] = String(g.at || '').split(' '), today = gd === String(stamp()).split(' ')[0];
  const pairOf = dt => { const i = daysBetween(p.from, dt); return (p.weeks[Math.floor(i / 7)] || { days: [] }).days[i % 7] || []; };
  const offs = propOffs(p).map(x => { const ds = []; for (let d = x.from; d <= x.to; d = E.addDays(d, 1)) if (d >= p.from && daysBetween(p.from, d) < p.weeks.length * 7) ds.push(d); return { x, ds, miss: ds.filter(d => pairOf(d).includes(x.who)) }; });
  const nDays = offs.reduce((n, o) => n + o.ds.length, 0), nMiss = offs.reduce((n, o) => n + o.miss.length, 0);
  const sac = new Set(p.genSac || []), ok = !issues.length;
  const rules = ok ? `<div class="gc-l">Toutes les règles sont respectées (durées, repos, 44 h et 48 h sur 7 jours glissants, 2 jours de repos par semaine).</div>`
    : `<div class="gc-l gc-w"><b>${issues.length} point${issues.length > 1 ? 's' : ''} à revoir</b> dans les règles : voir « Points à revoir » plus bas.</div>`;
  const missTxt = offs.filter(o => o.miss.length).map(o => `${o.x.who} travaille le ${o.miss.map(dayN).join(' et le ')}`).join(', ');
  const offL = !nDays ? `<div class="gc-l">Aucun off demandé sur la période.</div>`
    : !nMiss ? `<div class="gc-l">${nDays > 1 ? `Les ${nDays} jours d'off demandés sont respectés.` : `Le jour d'off demandé est respecté.`}</div>`
    : `<div class="gc-l gc-w"><b>${nDays - nMiss} jour${nDays - nMiss > 1 ? 's' : ''} d'off sur ${nDays} respecté${nDays - nMiss > 1 ? 's' : ''}.</b> ${!ok ? 'Non respecté' : offs.every(o => !o.miss.length || sac.has(offKey(o.x))) ? 'Off sacrifié comme choisi' : 'Les règles ne permettent pas de tous les donner'} : ${esc(missTxt)}.</div>`;
  const chosen = offs.find(o => sac.has(offKey(o.x)));
  const row = o => { const k = offKey(o.x), tags = offTags(o.x), lost = o.miss.length > 0, d = o.x.from === o.x.to ? dayN(o.x.from) : o.ds.length === 2 && daysBetween(o.x.from, o.x.to) === 1 ? `${dayN(o.x.from)} et ${dayN(o.x.to)}` : `${dayN(o.x.from)} → ${dayN(o.x.to)}`;
    return `<label class="gc-o${lost ? ' lost' : ''}"><input type="radio" name="gcsac" value="${esc(k)}" ${(chosen ? sac.has(k) : lost) ? 'checked' : ''}><span>${triTag(o.x.who)} <b>${esc(d)}</b>${lost ? ' <span class="note">(sacrifié dans cette proposition)</span>' : ''}<br><span class="gc-why">${o.x.note ? '« ' + esc(o.x.note) + ' »' : 'Pas de raison notée'}</span>${tags.map(t => `<span class="gc-tag">${esc(t)}</span>`).join('')}</span></label>`; };
  const pick = (nMiss || chosen) && offs.length ? `<div class="gc-pick"><b>Choisir l'off qu'on peut sacrifier</b><div class="note">Le générateur garde tous les autres offs et respecte toujours les règles.</div>
    ${offs.map(row).join('')}<label class="gc-o"><input type="radio" name="gcsac" value="" ${chosen || nMiss ? '' : 'checked'}><span><b>Aucun</b> : garder tous les offs si possible</span></label>
    <button type="button" class="pri" data-prop="regen" data-id="${p.id}">Régénérer avec ce choix</button></div>` : '';
  return `<div class="box gconf${ok && !nMiss ? '' : ' warn'}" id="gconf"><div class="gc-h">${ok ? '✓' : '⚠'} TdS généré ${today ? '' : 'le ' + esc(shortDate(gd)) + ' '}à ${esc(gt || '')}</div>${rules}${offL}${pick}</div>`;
}
function genStatsHTML(p) {
  const g = p.genStats, [gd, gt] = String(g.at || '').split(' ');
  const rows = S.roster.map(r => { const w = [0, 1, 2, 3].map(k => p.weeks[k].days.filter(d => d.includes(r.tri)).length); const am = p.weeks.reduce((t, x) => t + x.days.filter(d => d[0] === r.tri).length, 0), pm = p.weeks.reduce((t, x) => t + x.days.filter(d => d[1] === r.tri).length, 0);
    return `<tr><th>${triTag(r.tri)}</th>${w.map(n => `<td class="${n > 4 ? 'ko' : n ? '' : 'nil'}" ${n ? '' : 'title="Absent cette semaine"'}>${n || '—'}</td>`).join('')}<td class="tot">${am + pm}</td><td>${am}</td><td>${pm}</td></tr>`; }).join('');
  // recalculé en direct : un off posé après la génération est aussi vérifié
  const miss = [], seen = new Set(); let asked = 0;
  for (let i = 0; i < p.weeks.length * 7; i++) { const dt = E.addDays(p.from, i), pair = p.weeks[Math.floor(i / 7)].days[i % 7] || [];
    for (const x of prevAll()) if (x.cat === 'off' && x.from <= dt && x.to >= dt && !seen.has(x.who + dt)) { seen.add(x.who + dt); asked++; if (pair.includes(x.who)) miss.push(`${x.who} le ${shortDate(dt)}`); } }
  const offL = asked ? `<li class="${miss.length ? 'w' : 'ok'}"><b>Offs demandés</b><span>${asked - miss.length} sur ${asked} respectés</span></li>${miss.map(s => { const m = String(s).match(/^(\w+) le (.+)$/); return `<li class="w">${m ? triTag(m[1]) : ''}<span>Off non respecté le ${esc(m ? m[2] : s)} : ${esc(m ? m[1] : '')} travaille ce jour-là</span></li>`; }).join('')}` : `<li class="ok"><b>Offs demandés</b><span>aucun sur la période</span></li>`;
  const arL = (g.around || []).map(s => { const m = String(s).match(/^(\w+) \((.+?)\) : (\d+) j de repos (avant|après)/); if (!m) return `<li><span>${esc(s)}</span></li>`; const n = +m[3], ok = n >= 2;
    return `<li class="${ok ? 'ok' : 'w'}">${triTag(m[1])}<span>${n} jour${n > 1 ? 's' : ''} de repos ${m[4]} · ${esc(m[2])}</span></li>`; }).join('');
  const wk = [0, 1, 2, 3].map(k => `<th>S${weekNo(E.addDays(p.from, k * 7))}</th>`).join('');
  return `<div class="box gstat"><div class="gs-h"><b>Proposition générée</b><span class="note">le ${esc(gd ? shortDate(gd) : '')} à ${esc(gt || '')}</span></div>
    <ul class="gs-l">${offL}</ul>
    ${arL ? `<div class="gs-t">Repos autour des congés et missions <span class="note">(souhaité : 2 jours ou plus)</span></div><ul class="gs-l">${arL}</ul>` : ''}
    <div class="gs-t">Vacations par contrôleur <span class="note">(objectif : 3 ou 4 par semaine)</span></div>
    <table class="ltab gs-tab"><thead><tr><th></th>${wk}<th>Total</th><th>Matins</th><th>Après-midi</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}


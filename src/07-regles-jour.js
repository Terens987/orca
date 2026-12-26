// =====================================================================
// RÈGLES (NDS_DCA 2025-100) — contrôle d'un jour de TDS
// =====================================================================
const docMods = dc => { let n = 0; for (let i = 0; i < dc.weeks.length * 7; i++) { const x = S.days[E.addDays(dc.from, i)]; if (x && x.tds) n++; } return n; };
function absentOn(tri, dt) {
  const why = [];
  // prévisions des absences (congés, off, stages hors site, bureau, intérim) : source commune avec le calendrier
  if (typeof prevAll === 'function') for (const p of prevAll()) if (p.who === tri && p.from <= dt && p.to >= dt && ['conge', 'mission_hors', 'bureau', 'interim'].includes(p.cat)) why.push(`${PCAT[p.cat].l}${p.note && p.cat !== 'conge' ? ' (' + p.note + ')' : ''}${p.status === 'valide' ? '' : ' · ' + (PST[p.status] || '').toLowerCase()}`);
  for (const ev of TD.events || []) if (ev.who.includes(tri) && ev.from <= dt && ev.to >= dt && !ev.onsite) why.push(ev.label);
  const t = tdsFor(dt);
  if (t && t.week.absents.includes(tri) && !why.length) why.push('absent (colonne Absents du TdS)');
  if (t && t.week.bureau.includes(tri)) why.push('bureau');
  return [...new Set(why)];
}
const ctrlsWith = (dt, map) => { const et = effTds(dt); if (!et) return null; return et.ctrls.map(c => Object.assign({}, c, { tri: map && map[c.tri] ? map[c.tri] : c.tri })); };
// tds : liste de contrôleurs proposée pour dt (sinon TDS en vigueur)
const MIN_REPOS = 11 * 60, MAX_CONSEC = 5, MAX_VAC7 = 44 * 60, MAX_EFF7 = 48 * 60; // arrêté du 08/07/2024, art. 25
// sur 7 jours glissants : durée des vacations (prise à fin, pauses comprises, hors forfait relève) ≤ 44 h ; travail effectif (pauses et forfait relève compris) ≤ 48 h
const worked = c => c.segs.reduce((t, s) => t + P(s.e) - P(s.s), 0);   // heures tenues au TDS, pauses exclues (affichage des semaines)
const vacLen = c => { const ss = c.segs.map(s => [P(s.s), P(s.e)]); return Math.max(...ss.map(s => s[1])) - Math.min(...ss.map(s => s[0])); };
function checkDay(dt, ctrls, plan) {
  const out = [], add = (ok, msg, info) => out.push({ ok, msg, info });
  const look = d => (plan && plan[d]) || ctrlsWith(d);
  ctrls = ctrls || look(dt);
  if (!ctrls) return [{ ok: false, msg: 'Aucun TDS pour ce jour' }];
  const tris = ctrls.map(c => c.tri).filter(Boolean);
  add(tris.length >= 2 && new Set(tris).size === tris.length, `Besoin en capacité : 2 contrôleurs distincts (${tris.join(' / ') || '—'}) · NDS §2.6`);
  for (const tri of new Set(tris)) { const w = absentOn(tri, dt); add(!w.length, w.length ? `${tri} n'est pas disponible : ${w.join(', ')}` : `${tri} disponible ce jour`);
    for (const ev of TD.events || []) if (ev.onsite && ev.who.includes(tri) && ev.from <= dt && ev.to >= dt) add(true, `${tri} : ${ev.label} (formation sur place, compatible avec la vacation)`, true); }
  for (const c of ctrls) {
    const segs = c.segs.map(s => [P(s.s), P(s.e)]).sort((x, y) => x[0] - y[0]);
    const maxT = Math.max(...segs.map(s => s[1] - s[0]));
    add(maxT <= 360, `${c.tri} : tenue de poste maximale ${D(maxT)} (≤ 6 h) · NDS §2.10`);
    for (let i = 1; i < segs.length; i++) { const p = segs[i][0] - segs[i - 1][1]; add(p >= 30, `${c.tri} : pause de ${D(p)} (≥ 30 min) · NDS §2.10`); }
  }
  // butées fatigue : repos entre deux vacations et nombre de vacations consécutives
  const span = c => [Math.min(...c.segs.map(s => P(s.s))), Math.max(...c.segs.map(s => P(s.e)))];
  for (const c of ctrls) {
    if (!c.tri) continue;
    const [st, en] = span(c);
    const pv = (look(E.addDays(dt, -1)) || []).find(x => x.tri === c.tri), nx = (look(E.addDays(dt, 1)) || []).find(x => x.tri === c.tri);
    if (pv) { const r = 1440 - span(pv)[1] + st; add(r >= MIN_REPOS, `${c.tri} : repos de ${D(r)} depuis la vacation de la veille (11 h minimum${r < MIN_REPOS ? ', PM puis AM le lendemain' : ''}) · arrêté 08/07/2024 art. 25`); }
    if (nx) { const r = 1440 - en + span(nx)[0]; add(r >= MIN_REPOS, `${c.tri} : repos de ${D(r)} avant la vacation du lendemain (11 h minimum${r < MIN_REPOS ? ', PM puis AM le lendemain' : ''}) · arrêté 08/07/2024 art. 25`); }
    let n = 1; for (let k = 1; k < 10 && (look(E.addDays(dt, -k)) || []).some(x => x.tri === c.tri); k++) n++; for (let k = 1; k < 10 && (look(E.addDays(dt, k)) || []).some(x => x.tri === c.tri); k++) n++;
    add(n <= MAX_CONSEC, `${c.tri} : ${n} jour(s) de travail consécutif(s) (${MAX_CONSEC} maximum) · arrêté 08/07/2024 art. 25`);
    // 7 jours glissants : 44 h de vacations, 48 h de travail effectif (forfait relève de 15 min en début et en fin de journée)
    let wv = 0, we = 0;
    for (let s = -6; s <= 0; s++) { let tv = 0, te = 0; for (let k = s; k < s + 7; k++) { const x = (k === 0 ? ctrls : (look(E.addDays(dt, k)) || [])).find(y => y.tri === c.tri); if (x) { const l = vacLen(x); tv += l; te += l + 15; } } wv = Math.max(wv, tv); we = Math.max(we, te); }
    add(wv <= MAX_VAC7, `${c.tri} : ${D(wv)} de vacations sur 7 jours glissants (44 h maximum) · arrêté 08/07/2024 art. 25`);
    add(we <= MAX_EFF7, `${c.tri} : ${D(we)} de travail effectif sur 7 jours glissants, relève comprise (48 h maximum) · arrêté 08/07/2024 art. 25`);
    // repos hebdomadaire : 2 jours consécutifs sans vacation dans la semaine civile (pas de vacation de nuit)
    { const mon = mondayOf(dt); let best = 0, run = 0; for (let k = 0; k < 7; k++) { const d2 = E.addDays(mon, k); const w = (d2 === dt ? ctrls : (look(d2) || [])).some(y => y.tri === c.tri); run = w ? 0 : run + 1; best = Math.max(best, run); }
      add(best >= 2, `${c.tri} : ${best >= 2 ? 'au moins 2 jours de repos consécutifs' : 'pas de 2 jours de repos consécutifs'} dans la semaine du ${shortDate(mon)} · arrêté 08/07/2024 art. 25`); }
    // au plus une période de service sur deux sur le cycle de 28 jours
    const cy = cycleOf(dt); let nv = 0; for (let k = 0; k < 28; k++) { const d2 = E.addDays(cy.start, k); if ((d2 === dt ? ctrls : (look(d2) || [])).some(y => y.tri === c.tri)) nv++; }
    add(nv <= 14, `${c.tri} : ${nv} vacations sur le cycle ${cy.n} (14 maximum, une période sur deux) · arrêté 08/07/2024 art. 24`);
  }
  return out;
}
// ratio de pause hebdomadaire ≥ 13 % (hors forfait relève) pour un contrôleur, avec des jours modifiés
function weekRatio(tri, dt, override) {
  const mon = mondayOf(dt); let vac = 0, pau = 0;
  for (let i = 0; i < 7; i++) {
    const d0 = E.addDays(mon, i), cs = (override && override[d0]) || ctrlsWith(d0);
    const c = cs && cs.find(x => x.tri === tri); if (!c) continue;
    const segs = c.segs.map(s => [P(s.s), P(s.e)]);
    const span = Math.max(...segs.map(s => s[1])) - Math.min(...segs.map(s => s[0]));
    vac += span; pau += span - segs.reduce((t, s) => t + s[1] - s[0], 0);
  }
  return vac ? pau / vac : null;
}
const ruleList = rs => `<ul class="rules">${rs.map(r => `<li class="${r.info ? 'i' : r.ok ? 'ok' : 'ko'}">${r.info ? 'ℹ' : r.ok ? '✓' : '✗'} ${esc(r.msg)}</li>`).join('')}</ul>`;


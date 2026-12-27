// =====================================================================
// HEURES EFFECTIVES (calculées depuis le PV : TDS + extensions + MEDEVAC)
// =====================================================================
S.hours ||= {};
let hMonth = null, hSel = null, hTab = 'grid', envOpen = null;
// historique des PV Excel (S31 à S50) : chargé pour les jours encore vides dans le site
if (window.PVHIST) for (const [dt, d] of Object.entries(window.PVHIST)) { const x = S.days[dt]; if (!x || !(x.imported || x.tds || (x.events || []).length || (x.ats || []).length || (x.med || []).length)) S.days[dt] = Object.assign(JSON.parse(JSON.stringify(d)), x && x.hist ? { hist: x.hist } : {}); }
// ---------- Extensions effectives (dérogations) : lignes générées depuis le PV ----------
const amp = v => { const ws = v.work.filter(w => w.e != null); return ws.length ? Math.max(...ws.map(w => w.e)) - Math.min(...ws.map(w => w.s)) : 0; };
const monOf = dt => E.addDays(dt, -((dow(dt) + 6) % 7));
function weekAmp(tri, dt) { const m = monOf(dt); let t = 0; for (let k = 0; k < 7; k++) { const r = C(E.addDays(m, k)); if (r.empty) continue; const v = r.vac.find(x => x.tri === tri); if (v) t += amp(v); } return t; }
function restBefore(tri, dt, endMin) { const n = E.addDays(dt, 1), r = C(n); if (r.empty) return null; const v = r.vac.find(x => x.tri === tri); if (!v) return null; const s = Math.min(...v.work.map(w => w.s)); return s + 1440 - endMin; }
const hh = m => (Math.round(m / 60 * 100) / 100).toString().replace('.', ',') + 'h';
function derogs(from, to) {
  const out = [];
  for (let dt = from; dt <= to; dt = E.addDays(dt, 1)) {
    const d = S.days[dt]; if (!d) continue; const r = C(dt); if (r.empty) continue;
    const ecarts = (tri, endMin, opt = {}) => { const v = r.vac.find(x => x.tri === tri), l = [];
      if (opt.sep) { // contrôleur rappelé alors qu'il avait terminé sa vacation (ex. J1) : on contrôle les repos autour du déclenchement
        const wa = weekAmp(tri, dt); if (wa > 36 * 60) l.push(`Dépassement amplitude hebdomadaire (${hh(wa)} iso 36h)`);
        if (opt.before != null && opt.before < 660) l.push(`Repos insuffisant entre la vac du ${opt.role} ${dt.slice(8)}/${dt.slice(5, 7)} et le déclenchement (${hh(opt.before)} iso 11h)`);
        const rb = restBefore(tri, dt, endMin); if (rb != null && rb < 660) { const n = E.addDays(dt, 1); l.push(`Repos insuffisant entre le déclenchement et la vac ${(C(n).vac.find(x => x.tri === tri) || {}).role || ''} ${n.slice(8)}/${n.slice(5, 7)} (${hh(rb)} iso 11h)`); }
        return l; }
      if (v && amp(v) > 600) l.push(`Dépassement amplitude journalière (${hh(amp(v))} iso 10h)`);
      if (v && opt.pause6) { const ws = v.work.filter(w => w.e != null).sort((p, q) => p.s - q.s); let s0 = null, e0 = null, mx = 0; for (const w of ws) { if (e0 != null && w.s <= e0 + 15) e0 = Math.max(e0, w.e); else { s0 = w.s; e0 = w.e; } mx = Math.max(mx, e0 - s0); } if (mx > 360) l.push(`Tenue de poste > 6h sans pause (${hh(mx)})`); }
      const wa = weekAmp(tri, dt); if (wa > 36 * 60) l.push(`Dépassement amplitude hebdomadaire (${hh(wa)} iso 36h)`);
      const rb = endMin != null ? restBefore(tri, dt, endMin) : null; if (rb != null && rb < 660) l.push(`Repos insuffisant entre deux vacations (${hh(rb)} iso 11h)`);
      return l; };
    for (const f of (r.ext || []).filter(e => e.close != null && e.close > r.tdsEnd)) {
      const tri = atsTarget(dt, 'ext'), l = []; // comme dans le tableau : écarts relevés seulement sur les MEDEVAC
      out.push({ dt, immat: f.vol || '', motif: 'COM', eta: (f.fact === 'dec' ? 'TOT ' : f.fact === 'arr' ? 'ETA ' : 'ALTN ') + F(f.mvMin), aff: 'J2', tri, type: 'Fermeture retardée', deb: r.tdsEnd, fin: f.close, ecart: l.length ? 'oui' : 'non', rem: l.map(x => '* ' + x + '.').join('\n'), rep: l.length ? 1 : 0, vfy: f.vfy || (f.vol === '?'), note: f.note || '' });
    }
    for (const o of (r.ouv || []).filter(o => o.openMin != null && o.openMin < r.tdsStart)) {
      const tri = atsTarget(dt, 'ouv'), l = [];
      out.push({ dt, immat: o.vol || '', motif: 'COM', eta: 'ETA ' + F(o.openMin), aff: 'J1', tri, type: 'Ouverture anticipée', deb: o.openMin, fin: r.tdsStart, ecart: l.length ? 'oui' : 'non', rem: l.map(x => '* ' + x + '.').join('\n'), rep: l.length ? 1 : 0, vfy: o.vol === '?' });
    }
    for (const m of r.meds || []) {
      if (m.finMin == null) { out.push({ dt, immat: m.ind || '', motif: 'EVAH', eta: '', aff: 'Nuit', tri: m.ctrl || '', type: 'Astreinte de nuit', deb: r.tdsEnd, fin: null, ecart: '', rem: 'MEDEVAC à compléter dans le PV (TOT manquant).', rep: 1, vfy: 1 }); continue; }
      const vm = r.vac.find(x => x.tri === m.ctrl), astr = atsTarget(dt, 'ext'), role = vm ? vm.role : '';
      const sep = !!vm && role !== 'J2', dayEnd = vm ? Math.max(...vm.work.filter(w => w.kind !== 'med' && w.e != null).map(w => w.e)) : null;
      const dur = m.finMin - r.tdsEnd, pz = m.pause || 0, l = sep ? ecarts(m.ctrl, m.finMin, { sep: 1, role, before: m.briaMin - dayEnd }) : ecarts(m.ctrl, m.finMin, { pause6: m.briaMin <= r.closeInitial + 15 });
      const totTxt = m.totMin != null ? `${m.ind} décolle de ${SITE.court} à ${F(m.totMin)} LT.` : '';
      if (m.briaMin <= r.closeInitial + 15) { // appel du BRIA pendant les heures d'ouverture : la fermeture est simplement retardée
        out.push({ dt, immat: m.ind || '', motif: 'EVAH', eta: m.totMin != null ? 'TOT ' + F(m.totMin) : '', aff: 'J2', tri: m.ctrl || '', type: 'Fermeture retardée', deb: r.tdsEnd, fin: m.finMin, ecart: l.length ? 'oui' : 'non',
          rem: `${dur}' de dérogation. Appel du BRIA pendant les heures d'ouverture ATS pour ${m.ind} MEDEVAC. ${totTxt}` + (l.length ? '\n' + l.map(x => '* ' + x + '.').join('\n') : ''), rep: 1, med: { ind: m.ind, bria: null, tot: m.totMin, ecl: l, open: true } });
        continue;
      }
      out.push({ dt, immat: m.ind || '', motif: 'EVAH', eta: m.totMin != null ? 'TOT ' + F(m.totMin) : '', aff: 'Nuit', tri: m.ctrl || '', type: 'Astreinte de nuit', deb: r.tdsEnd, fin: m.finMin, ecart: l.length ? 'oui' : 'non',
        rem: `${dur}' de dérogation dont ${pz}' de pause. Appel du BRIA à ${F(m.briaMin)} pour ${m.ind} MEDEVAC. ${totTxt}` + (l.length ? '\n' + l.map(x => '* ' + x + '.').join('\n') : ''), rep: 1, pdeb: m.prevClose, pfin: m.briaMin, med: { ind: m.ind, bria: m.briaMin, tot: m.totMin, ecl: l, role, astr: astr !== m.ctrl ? astr : '' } });
    }
  }
  return out;
}
window.CABB_derogs = derogs;
// ---------- Report DCA (mensuel) : texte du mail + récap des EVAH ----------
const hH = m => F(m).replace(':', 'h');
// le récap EVAHs joint est toujours à jour à la veille (il couvre toute l'année, pas seulement le mois du report)
const recapTo = y => { const t = E.addDays(todayISO(), -1); return t < y + '-12-31' ? t : y + '-12-31'; };
function dcaMail(from, to) {
  const list = derogs(from, to).filter(x => x.rep), JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
  const head = `Ia ora na,\nConformément à la NDS 2023-080 du SNAPF, ci-joint le récap des EVAHs ${SITE.code} ${to.slice(0, 4)}, à jour au ${recapTo(to.slice(0, 4)).split('-').reverse().join('/')} inclus.\n`;
  if (!list.length) return head + '\nAucun déclenchement sur la période.';
  return head + list.map((x, i) => {
    const n = i === 0 ? '1er' : (i + 1) + 'ième', dd = `${JOURS[dow(x.dt)]} ${x.dt.slice(8)}/${x.dt.slice(5, 7)}`;
    const md = x.med || {}, who = md.astr ? `${md.astr} est d'astreinte le ${x.dt.slice(8)}/${x.dt.slice(5, 7)} soir, mais le BRIA n'arrive pas à le joindre, donc ${x.tri} monte à sa place pour assurer le vol MEDEVAC.${md.role ? ` ${x.tri} est ${md.role} le ${x.dt.slice(8)}/${x.dt.slice(5, 7)}.` : ''}` : x.type === 'Astreinte de nuit' ? `${x.tri} J2 et d'astreinte de nuit.` : `${x.tri} ${x.aff}.`;
    const m = x.med, l2 = m ? (m.bria != null ? `Appel du BRIA à ${hH(m.bria)} pour ${m.ind} MEDEVAC.` : `Appel du BRIA pendant les heures d'ouverture ATS pour ${m.ind} MEDEVAC.`) + (m.tot != null ? ` ${m.ind} décolle de Bora à ${hH(m.tot)} LT.` : '') : x.rem.split('\n')[0];
    const ec = m ? (m.ecl.length ? m.ecl.map(e => '* ' + e + '.').join('\n') : '* Aucun écart à la réglementation.') : x.rem.split('\n').slice(1).join('\n');
    return `\n${n} déclenchement :\nS${weekNo(monOf(x.dt))}, ${dd}, ${who}\n${l2}\n${ec}`;
  }).join('\n');
}
function dcaPrint(year, to) {
  const list = derogs(year + '-01-01', to).filter(x => x.rep);
  const w = window.open('', '_blank'); if (!w) return toast('Fenêtre bloquée : autorise les fenêtres pour ce site');
  w.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Récap EVAHs ${SITE.code} ${year}</title><style>@page{size:A4 landscape;margin:10mm}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}body{font:11px Arial,sans-serif;margin:0}h1{font-size:15px;margin:0 0 8px}table{border-collapse:collapse;width:100%}th{background:#eee;font-size:10px;text-align:left}th,td{border:1px solid #9aa;padding:3px 5px;vertical-align:top}td.n{background:#ffc7ce;color:#9c0006}td.f{background:#daeef3;color:#31849b}td.o{background:#fde9d9;color:#e26b0a}td.p{background:#ebf1de;color:#00b050}.rem{white-space:pre-wrap;width:38%}th{border-bottom:2px solid #8064a2}tr:nth-child(even) td{background-color:#e4dfec}tr td.n{background:#ffc7ce}tr td.f{background:#daeef3}tr td.o{background:#fde9d9}tr td.p{background:#ebf1de}</style></head><body>
    <h1>Récap EVAHs ${SITE.code} ${year} — à jour au ${to.split('-').reverse().join('/')}</h1><table><thead><tr><th>Mois</th><th>Sem.</th><th>Jour</th><th>Début 1</th><th>Fin 1</th><th>Immat</th><th>Motif</th><th>ETA / ETD</th><th>CTL affecté</th><th>Trig.</th><th>Type dérog</th><th>Début dérog</th><th>Fin dérog</th><th>Durée</th><th>Écart</th><th>Remarques</th></tr></thead><tbody>
    ${list.map(x => { const r = C(x.dt), d = new Date(x.dt + 'T12:00'); return `<tr><td>${d.toLocaleDateString('fr-FR', { month: 'long' })}</td><td>S.${weekNo(monOf(x.dt))}</td><td>${d.toLocaleDateString('fr-FR', { weekday: 'short' })} ${x.dt.slice(8)}/${x.dt.slice(5, 7)}</td><td>${F(r.tdsStart)}</td><td>${F(r.tdsEnd)}</td><td>${esc(x.immat)}</td><td>${x.motif}</td><td>${esc(x.eta)}</td><td class="${x.aff === 'Nuit' ? 'n' : ''}">${x.aff}</td><td>${x.tri}</td><td class="${/Astreinte/.test(x.type) ? 'n' : x.type === 'Fermeture retardée' ? 'f' : x.type === 'Ouverture anticipée' ? 'o' : x.type === 'Pause écourtée' ? 'p' : ''}">${x.type}</td><td>${F(x.deb)}</td><td>${x.fin != null ? F(x.fin) : ''}</td><td>${x.fin != null ? (x.fin - x.deb) + "'" : ''}</td><td class="${x.ecart === 'oui' ? 'n' : ''}">${x.ecart}</td><td class="rem">${esc(x.rem)}</td></tr>`; }).join('')}
    </tbody></table><script>setTimeout(()=>print(),300)<\/script></body></html>`);
  w.document.close();
}
// heures de nuit (21:00–06:00, comme la colonne « HdN » du classeur des heures effectives)
// comme le classeur : toute l'amplitude de la journée (début → fin, attente comprise) qui tombe entre 21:00 et 06:00
const nightOf = v => { const ws = (v.work || []).filter(w => w.e != null); if (!ws.length) return 0; const s = Math.min(...ws.map(w => w.s)), e = Math.max(...ws.map(w => w.e)); const ov = (a1, b1) => Math.max(0, Math.min(e, b1) - Math.max(s, a1)); return ov(0, 360) + ov(1260, 1800) + ov(2700, 3240); };
// cumul d'un contrôleur sur une période (heures retenues : corrigées par le contrôleur sinon calculées depuis le PV)
const HH = window.HHIST || {}, HH_CUT = '2026-11-30'; // jusqu'au 29/11 (dernière mise à jour du classeur, instruction comprise) : classeur Excel ; après : PV du site
// jours vérifiés avec le chef CA où le PV fait foi plutôt que le classeur
const PV_WINS = (window.REF_FIX || {}).pvwins || {};
const dayVal = (tri, dt) => { if (dt < HH_CUT && !(PV_WINS[tri] || []).includes(dt)) { const x = (HH[tri] || {})[dt]; return x ? { min: x[0], night: x[1] } : null; } const v = hoursOf(tri, dt); if (!v) return null; const h = hRec(dt, tri); return { min: h.val != null && h.val !== '' ? Math.round(+h.val * 60) : v.effective, night: nightOf(v) }; };
function sumHours(tri, from, to) { let min = 0, night = 0, n = 0; for (let dt = from; dt <= to; dt = E.addDays(dt, 1)) { const d = dayVal(tri, dt); if (d) { min += d.min; night += d.night; n++; } } return { min, night, n }; }
const dataStart = () => { const k = Object.values(HH).flatMap(o => Object.keys(o)).sort()[0]; if (k) return k; const ks = Object.keys(S.days || {}).filter(k => S.days[k] && (S.days[k].ats || S.days[k].events || S.days[k].med || S.days[k].insp)).sort(); return ks[0] || '2026-07-27'; };
// saisie OLAFATCO : tout ce qui a plus de 40 jours est réputé saisi par tous les contrôleurs
const toSaisir = (tri, ym) => { const t = todayISO(), out = []; for (let dt = (ym || t.slice(0, 7)) + '-01'; dt < t && dt.slice(0, 7) === (ym || t.slice(0, 7)); dt = E.addDays(dt, 1)) if (hoursOf(tri, dt) && !hRec(dt, tri).ok) out.push(dt); return out; };
const hRec = (dt, tri) => { const h = (S.hours[dt] || {})[tri] || {}; return (dt <= E.addDays(todayISO(), -40) || dt <= ((S.saisiTo || {})[tri] || '')) && !h.ok ? Object.assign({}, h, { ok: true, auto: true }) : h; };
function hoursOf(tri, dt) { const r = C(dt); if (r.empty) return null; const v = r.vac.find(x => x.tri === tri); return v ? v : null; }
VIEWS.heures = () => viewHRS();
function viewHRS() {
  const today = todayISO(), base = hMonth || today.slice(0, 7), [y, m] = base.split('-').map(Number), nd = new Date(y, m, 0).getDate();
  const days = Array.from({ length: nd }, (_, i) => `${base}-${pad(i + 1)}`);
  const people = licAll() ? S.roster.map(r => r.tri) : (S.user ? [S.user] : []); // chef CA et chef CA intérimaire seulement
  const mname = new Date(y, m - 1, 1).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  // prévu : le tableau de service seul (sans extension, ouverture anticipée, MEDEVAC ni relève modifiée)
  const planC = {}, planOf = (tri, dt) => { const r = planC[dt] ||= compute({ tds: effTds(dt) }, dt); if (!r || r.empty) return 0; const x = (r.vac || []).find(q => q.tri === tri); return x ? x.effective / 60 : 0; };
  const rows = people.map(tri => {
    let tot = 0, nOk = 0, nW = 0, plan = 0; for (const dt of days) plan += planOf(tri, dt);
    const cells = days.map(dt => {
      const v = hoursOf(tri, dt), h = hRec(dt, tri);
      if (!v) return `<td class="${dt < today ? '' : 'fut'}"></td>`;
      nW++; const val = h.val != null && h.val !== '' ? +h.val : v.effective / 60; tot += val; if (h.ok) nOk++;
      return `<td class="hv${h.ok ? ' ok' : ''}${h.val != null && h.val !== '' ? ' mod' : ''}${dt > today ? ' fut' : ''}" data-hh="${tri}|${dt}" title="${esc(shortDate(dt))} · effectif ${D(v.effective)} (${DH(v.effective)})${v.pauseTotal ? ' · pauses ' + D(v.pauseTotal) : ''}${h.note ? ' · ' + esc(h.note) : ''}">${val.toFixed(2).replace('.', ',').replace(',00', '')}</td>`;
    }).join('');
    return `<tr><th class="pn">${triTag(tri)}</th>${cells}<td class="tot"><b>${tot.toFixed(2).replace('.', ',')} h</b><span class="note">prévu ${plan.toFixed(2).replace('.', ',')} h${Math.abs(tot - plan) >= .01 ? ` <em class="${tot > plan ? 'hplus' : 'hmoins'}">${tot > plan ? '+' : '−'}${Math.abs(tot - plan).toFixed(2).replace('.', ',')}</em>` : ''}</span><span class="note">${nOk}/${nW} saisis</span></td></tr>`;
  }).join('');
  const dg = licAll() ? derogs(days[0], days[days.length - 1]) : [];
  const dgHTML = !licAll() ? '' : `<div class="box" style="margin-top:22px"><div class="since-h"><h2 style="margin:0">Extensions effectives · ${mname}</h2><span class="note">${dg.length} ligne${dg.length > 1 ? 's' : ''} générée${dg.length > 1 ? 's' : ''} depuis le PV</span><button type="button" class="qk" data-dgx="${days[0]}|${days[days.length - 1]}">⤓ Lignes à coller dans le tableau (Excel)</button></div>
    ${dg.length ? `<div class="scroll"><table class="dgt"><thead><tr><th>Jour</th><th>Immat</th><th>Motif</th><th>ETA / ETD</th><th>CTL</th><th>Type</th><th>Début</th><th>Fin</th><th>Durée</th><th>Écart</th><th>Remarques</th><th>DCA</th></tr></thead><tbody>${dg.map(x => `<tr class="${x.vfy ? 'vfy' : ''}" data-gopv="${x.dt}"><td>${shortDate(x.dt)}</td><td>${esc(x.immat)}${x.vfy ? ' <span class="tag">à vérifier</span>' : ''}</td><td>${x.motif}</td><td>${esc(x.eta)}</td><td>${x.aff} ${triTag(x.tri)}</td><td>${x.type}</td><td>${F(x.deb)}</td><td>${x.fin != null ? F(x.fin) : '—'}</td><td>${x.fin != null ? (x.fin - x.deb) + "'" : ''}</td><td>${x.ecart}</td><td class="rem">${esc(x.rem).replace(/\n/g, '<br>')}${x.note ? `<br><i>${esc(x.note)}</i>` : ''}</td><td>${x.rep ? 'oui' : ''}</td></tr>`).join('')}</tbody></table></div><p class="note">Touche une ligne pour ouvrir le PV du jour et corriger (vol, facteur limitant, heures). Les lignes « à vérifier » viennent de l'import des anciens PV : le n° de vol n'y figurait pas.</p>` : '<div class="empty">Aucune extension ce mois-ci.</div>'}</div>`;
  const lastDay = days[days.length - 1];
  const hdnRows = S.roster.map(r => { let c = 0; for (const dt of days) { if (dt >= today) continue; const x = dayVal(r.tri, dt); if (x && x.night) c += Math.round(x.night / 60 * 100) / 100; } return { tri: r.tri, mat: r.mat || '', nom: (r.last || '').toUpperCase(), pre: r.first || '', tot: Math.round(c * 100) / 100 }; });
  const monthDone = E.addDays(base + '-' + pad(nd), 1) <= today;
  const yr = base.slice(0, 4), MS = ['Janv', 'Févr', 'Mars', 'Avr', 'Mai', 'Juin', 'Juil', 'Août', 'Sept', 'Oct', 'Nov', 'Déc'], dsY = dataStart();
  const hd2 = v => v ? (Math.round(v / 60 * 100) / 100).toFixed(2).replace('.', ',').replace(/,00$/, '').replace(/(,\d)0$/, '$1') : '—';
  const annRows = S.roster.map(r => { const ms = MS.map((_, i) => { const f = `${yr}-${pad(i + 1)}-01`, l = E.addDays(i === 11 ? `${+yr + 1}-01-01` : `${yr}-${pad(i + 2)}-01`, -1); if (f > today) return null; return sumHours(r.tri, f < dsY ? dsY : f, l < today ? l : today); }); const tot = ms.filter(Boolean).reduce((t, s) => ({ min: t.min + s.min, night: t.night + s.night }), { min: 0, night: 0 }); return { r, ms, tot }; });
  const annHTML = !licAll() ? '' : `
    <div class="scroll"><table class="ltab ann"><thead><tr><th>Matricule</th><th>Contrôleur</th>${MS.map(m => `<th>${m}</th>`).join('')}<th>Total</th><th>dont nuit</th><th>Plafond annuel</th></tr></thead><tbody>${annRows.map(x => `<tr><td>${x.r.mat ? esc(x.r.mat) : '<span style="color:var(--warn)">—</span>'}</td><td>${triTag(x.r.tri)} ${esc(((x.r.last || '').toUpperCase() + ' ' + (x.r.first || '')).trim())}</td>${x.ms.map(s => `<td>${s ? hd2(s.min) : ''}</td>`).join('')}<td><b>${hd2(x.tot.min)}</b></td><td>${hd2(x.tot.night)}</td>${capCell(x.tot.min)}</tr>`).join('')}</tbody></table></div>
    <p class="note">Plafond annuel : 1 420 h de travail effectif (arrêté du 08/07/2024, art. 3). Orange à moins de 40 h du plafond, rouge au-delà. Le total ne compte que les heures connues d'ORCA${dsY > yr + '-01-01' ? ` (depuis le ${shortDate(dsY)})` : ''}.</p><p class="note">Année civile ${yr}, jusqu'à aujourd'hui. Données à partir du ${shortDate(dsY)}/${dsY.slice(2, 4)} : classeur jusqu'au 29/11/26, PV ensuite. Change d'année avec les flèches du mois.</p>`;
  const hdnHTML = !licAll() ? '' : `
    ${monthDone ? '' : `<p class="note" style="color:var(--warn)">Mois pas terminé : totaux provisoires.</p>`}
    <table class="ltab"><thead><tr><th>Matricule</th><th>Nom</th><th>Prénom</th><th>Total</th></tr></thead><tbody>${hdnRows.map(x => `<tr><td>${x.mat ? esc(x.mat) : '<span style="color:var(--warn)">à saisir</span>'}</td><td>${esc(x.nom)}</td><td>${esc(x.pre)}</td><td><b>${String(x.tot).replace('.', ',')}</b></td></tr>`).join('')}</tbody></table>
    <p class="note">Somme des heures de nuit (21:00–06:00) de chaque jour, arrondies au centième comme dans le classeur. Matricules : Réglages.</p>
    <button type="button" class="btn" data-hdn="${base}">⬇ Télécharger le relevé (Word)</button>`;
  const dcaHTML = !licAll() ? '' : `<div class="box" style="margin-top:16px"><div class="since-h"><h2 style="margin:0">Report DCA · ${mname}</h2><span class="note">mail mensuel au chef DCA (NDS 2023-080) : EVAH et dérogations exceptionnelles</span></div>
    <textarea id="dcatxt" class="dcatxt" readonly>${esc(dcaMail(days[0], lastDay))}</textarea>
    <div class="xbtns"><button type="button" class="qk" data-dca="copy">Copier le texte du mail</button><button type="button" class="qk" data-dca="pdf|${base.slice(0, 4)}|${recapTo(base.slice(0, 4))}">Récap EVAHs ${base.slice(0, 4)} (PDF)</button></div><p class="note">Le PDF s'ouvre prêt à imprimer : choisis « Enregistrer au format PDF », puis joins-le au mail.</p></div>`;
  // cartes par contrôleur + détail du contrôleur choisi (le reste reste accessible, replié)
  if (!people.includes(hSel)) hSel = people.includes(S.user) ? S.user : people[0];
  const stat = tri => { let tot = 0, nOk = 0, nW = 0; const list = []; for (const dt of days) { const v = hoursOf(tri, dt); if (!v) continue; const h = hRec(dt, tri); const val = h.val != null && h.val !== '' ? +h.val : v.effective / 60; nW++; if (dt <= today) tot += val; if (h.ok) nOk++; list.push({ dt, v, h, val }); }
    const ex = dg.filter(x => x.tri === tri), exMin = ex.filter(x => x.fin != null && x.motif !== 'EVAH').reduce((t, x) => t + x.fin - x.deb, 0), ev = ex.filter(x => x.motif === 'EVAH');
    let plan = 0, planTD = 0; for (const dt of days) { const p = planOf(tri, dt); plan += p; if (dt <= today) planTD += p; }
    return { tri, tot, nOk, nW, list, ex, exMin, ev, plan, planTD }; };
  const stats = people.map(stat), cur = stats.find(s => s.tri === hSel);
  // carte simple : heures effectives à ce jour sur heures prévues à ce jour, puis extensions et EVAH du mois ; jours à saisir en petit
  const cards = stats.map(s => { const nx = s.ex.filter(x => x.motif !== 'EVAH').length, ts = toSaisir(s.tri, base), pct = s.planTD ? Math.min(100, Math.round(100 * s.tot / s.planTD)) : 0;
    return `<button type="button" class="hcard hc2${s.tri === hSel ? ' on' : ''}" data-hsel="${s.tri}"><div class="hc-h">${triTag(s.tri)}<span>${esc((nameOf(s.tri) || '').split(' ')[0] || '')}</span></div>
    <b class="hc2-big">${s.tot.toFixed(2).replace('.', ',')} h</b><span class="hc2-l">effectives à ce jour sur <b>${s.planTD.toFixed(2).replace('.', ',')} h</b> prévues</span>
    <div class="hc2-c"><span class="${nx ? 'on' : ''}">${nx} ext.</span><span class="${s.ev.length ? 'on ev' : ''}">${s.ev.length} EVAH</span></div>
    ${ts.length ? `<span class="hc2-todo">${ts.length} jour(s) à saisir${isChef() && s.tri !== S.user ? ` · <span class="hc-relance" role="button" tabindex="0" data-hrel="${s.tri}|${base}">relancer</span>` : ''}</span>` : ''}</button>`; }).join('');
  const cpt = !cur ? '' : (() => { const t = cur.tri, d0 = dow(today), mon = E.addDays(today, -((d0 + 6) % 7)), ds = dataStart(), q = ((S.lic || {})[t] || {}).mu ? S.lic[t].mu.anniv : null;
    const fmt = s => `<b>${DH(s.min)}</b><span class="nt">☾ ${DH(s.night)} de nuit</span>`;
    const yrs = []; if (q) { let a0 = q; while (a0 <= today) { const a1 = E.addDays((+a0.slice(0, 4) + 1) + a0.slice(4), -1); if (a0 >= ds) yrs.push([a0, a1 < today ? a1 : today]); a0 = (+a0.slice(0, 4) + 1) + a0.slice(4); } }
    const tot = sumHours(t, q && q > ds ? q : ds, today);
    return `<div class="box hcpt"><h3>${triTag(t)} Compteur d'heures effectives</h3><div class="hk">
      <div><span class="l">Cette semaine</span>${fmt(sumHours(t, mon, today))}</div>
      <div><span class="l">${base === today.slice(0, 7) ? 'Ce mois' : mname.charAt(0).toUpperCase() + mname.slice(1)}</span>${fmt(sumHours(t, base + '-01', base === today.slice(0, 7) ? today : base + '-' + pad(nd)))}</div>
      <div><span class="l">${today.slice(0, 4)}</span>${fmt(sumHours(t, today.slice(0, 4) + '-01-01', today))}</div>
      ${yrs.length ? (() => { const a0 = yrs[yrs.length - 1][0], s = sumHours(t, a0 > ds ? a0 : ds, today); return `<div class="mu"><span class="l">Total MU année en cours</span><b>${(s.min / 60).toFixed(2).replace('.', ',')} h</b><span class="nt">☾ ${DH(s.night)} de nuit</span><span>depuis le ${shortDate(a0)}/${a0.slice(2, 4)}</span></div>`; })() : ''}</div>
      ${yrs.length ? `<table class="ltab hy"><thead><tr><th>Année de qualification</th><th>Heures</th><th>dont nuit</th></tr></thead><tbody>${yrs.map(([a0, a1]) => { const s = sumHours(t, a0 > ds ? a0 : ds, a1); return `<tr><td>${shortDate(a0)}/${a0.slice(2, 4)} → ${shortDate(a1)}/${a1.slice(2, 4)}</td><td><b>${DH(s.min)}</b></td><td>${DH(s.night)}</td></tr>`; }).join('')}</tbody></table>` : ''}
      <p class="note">Heures de nuit : 21:00–06:00. Jusqu'au 29/11/26 : heures reprises du classeur des heures effectives (instruction comprise) ; depuis le 30/11/26 : calculées depuis les PV. Rien n'est compté avant le ${shortDate(ds)}/${ds.slice(2, 4)}.</p></div>`; })();
  const detail = !cur ? '' : cpt + `<div class="hdet"><div class="box"><h3>${triTag(cur.tri)} Heures jour par jour</h3><ul class="hlist">${cur.list.map(o => `<li class="${o.h.ok ? 'ok' : ''}${o.dt > today ? ' fut' : ''}" data-hh="${cur.tri}|${o.dt}"><span class="d">${DJ[dow(o.dt)]} ${shortDate(o.dt)}</span><span class="w">${o.v.work.filter(w => w.e != null).map(w => `<span>${F(w.s)}–${F(w.e)}</span>`).join(' ')}</span><b>${o.val.toFixed(2).replace('.', ',')} h${nightOf(o.v) ? `<small class="nt"> · nuit ${DH(nightOf(o.v))}</small>` : ''}</b><span class="st">${o.dt > today ? 'prévu' : o.dt === today && !o.h.ok ? 'en cours' : o.h.ok ? '✓ saisi' : o.h.val != null && o.h.val !== '' ? 'corrigé' : 'à saisir'}</span></li>`).join('') || '<li class="note">Aucune vacation ce mois-ci.</li>'}</ul><p class="note">Touche un jour pour confirmer ou corriger.</p></div>
    ${licAll() ? `<div class="box"><h3>Extensions et dérogations</h3>${cur.ex.length ? `<ul class="xlist">${cur.ex.map(x => `<li class="${x.motif === 'EVAH' ? 'ev' : ''}" data-gopv="${x.dt}"><span class="d">${DJ[dow(x.dt)]} ${shortDate(x.dt)}</span><span><b>${esc(x.immat || '?')}</b> · ${x.type}${x.eta ? ' · ' + esc(x.eta) : ''}</span><b>${x.fin != null ? (x.fin - x.deb) + "'" : '—'}</b>${x.ecart === 'oui' ? '<span class="tag">écart</span>' : ''}${x.vfy ? '<span class="tag">à vérifier</span>' : ''}</li>`).join('')}</ul>` : '<p class="note">Aucune ce mois-ci.</p>'}</div>` : ''}</div>`;
  // envois mensuels du chef : mois choisi s'il est terminé, sinon le mois précédent
  const curYm = today.slice(0, 7), pm = new Date(+curYm.slice(0, 4), +curYm.slice(5) - 2, 1), sendYm = base < curYm ? base : pm.getFullYear() + '-' + pad(pm.getMonth() + 1);
  const sy = +sendYm.slice(0, 4), sm = +sendYm.slice(5), sLast = `${sendYm}-${pad(new Date(sy, sm, 0).getDate())}`, sName = new Date(sy, sm - 1, 1).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  const sent = (S.sent || {})[sendYm] || {};
  const ENV = [
    { k: 'dca', t: 'Report DCA', d: 'Mail au chef DCA + récap EVAHs en pièce jointe', ic: '✉', act: `<button type="button" class="qk" data-dcam="${sendYm}-01|${sLast}">Copier le mail</button><button type="button" class="qk" data-dca="pdf|${sendYm.slice(0, 4)}|${recapTo(sendYm.slice(0, 4))}">Récap EVAHs (PDF)</button>` },
    { k: 'ext', t: 'Extensions effectives', d: 'Fichier Excel à coller dans le tableau', ic: '▦', act: `<button type="button" class="qk" data-dgx="${sendYm}-01|${sLast}">Télécharger (Excel)</button>` },
    { k: 'hdn', t: 'Relevé des heures de nuit', d: 'Document Word à signer', ic: '☾', act: `<button type="button" class="qk" data-hdn="${sendYm}">Télécharger (Word)</button>` }];
  const nTodo = ENV.filter(x => !sent[x.k]).length;
  const envHTML = !licAll() ? '' : `<section class="envm ${nTodo ? 'todo' : 'done'}"><div class="envh"><h2>Envois mensuels · ${sName.charAt(0).toUpperCase() + sName.slice(1)}</h2><span class="envc">${nTodo ? nTodo + ' à envoyer' : '✓ Tout est envoyé'}</span></div>
    <div class="envg">${ENV.map(x => `<div class="envi ${sent[x.k] ? 'ok' : ''}"><div class="envt"><span class="envic">${x.ic}</span><div><b>${x.t}</b><span>${x.d}</span></div></div>
      <div class="enva">${x.act}<button type="button" class="qk envd${envOpen === x.k && base === sendYm ? ' on' : ''}" data-envd="${x.k}|${sendYm}">${envOpen === x.k && base === sendYm ? 'Masquer le détail' : 'Voir le détail'}</button></div><div class="envf">${sent[x.k] ? `<button type="button" class="envs ok" data-envs="${sendYm}|${x.k}">✓ Envoyé le ${shortDate(sent[x.k])}</button>` : `<button type="button" class="envs" data-envs="${sendYm}|${x.k}">Marquer envoyé</button>`}</div></div>`).join('')}</div>${envOpen && base === sendYm ? `<div class="envp">${envOpen === 'dca' ? dcaHTML : envOpen === 'ext' ? dgHTML : hdnHTML}</div>` : ''}</section>`;
  return `<div class="top"><h1>Heures effectives</h1><div class="datenav"><button data-hm="-1" aria-label="Mois précédent">◀</button><b class="cap" style="min-width:150px;text-align:center">${mname}</b><button data-hm="1" aria-label="Mois suivant">▶</button></div></div>
  ${licAll() ? `<p class="note" style="margin:-4px 0 12px">Rapports mensuels (Récap EVAH, extensions, heures de nuit, statistiques) : dans <a href="#exports">Envois aux subdivisions</a>.</p>` : ''}
  ${people.length ? `<div class="hcards">${cards}</div>${detail}
  ${licAll() ? `<div class="box htabs"><div class="tabbar"><button type="button" class="${hTab === 'grid' ? 'on' : ''}" data-htab="grid">Grille du mois</button><button type="button" class="${hTab === 'ann' ? 'on' : ''}" data-htab="ann">Bilan annuel ${base.slice(0, 4)}</button></div>${hTab === 'ann' ? annHTML : `<div class="scroll" data-defil="hrs${base}"><table class="prevt hrs"><thead><tr><th class="pn"></th>${days.map(dt => `<th class="${[0, 6].includes(dow(dt)) ? 'we' : ''}${dt === today ? ' td' : ''}"><span>${['D', 'L', 'M', 'M', 'J', 'V', 'S'][dow(dt)]}</span>${+dt.slice(8)}</th>`).join('')}<th class="tot">Total</th></tr></thead><tbody>${rows}</tbody></table></div>
  <div class="pleg"><span><i class="hl-ok"></i>Saisi</span><span><i class="hl-mod"></i>Corrigé</span><span><i class="hl-fut"></i>À venir</span></div>`}</div>` : ''}` : '<div class="empty">Choisis ton trigramme (Connecté).</div>'}`;
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-hm]'); if (b) { const base = hMonth || todayISO().slice(0, 7); const [y, m] = base.split('-').map(Number); const d0 = new Date(y, m - 1 + +b.dataset.hm, 1); hMonth = d0.getFullYear() + '-' + pad(d0.getMonth() + 1); return render(); }
  const ht = e.target.closest('[data-htab]'); if (ht) { hTab = ht.dataset.htab; return render(); }
  const ed = e.target.closest('[data-envd]'); if (ed) { const [k, ym] = ed.dataset.envd.split('|'); const same = envOpen === k && (hMonth || todayISO().slice(0, 7)) === ym; hMonth = ym; envOpen = same ? null : k; return render(); }
  const hr = e.target.closest('[data-hrel]'); if (hr) { e.stopPropagation(); const [tri, ym] = hr.dataset.hrel.split('|'), ts = toSaisir(tri, ym); if (!ts.length) return;
    notify(tri, `Heures à saisir dans OLAFATCO : ${ts.length} jour(s) (${ts.map(shortDate).join(', ')}). Coche-les dans Heures effectives une fois saisis.`, 'heures'); save(); return toast('Relance envoyée à ' + tri); }
  const es = e.target.closest('[data-envs]'); if (es) { const [ym, k] = es.dataset.envs.split('|'); S.sent ||= {}; S.sent[ym] ||= {}; if (S.sent[ym][k]) delete S.sent[ym][k]; else S.sent[ym][k] = todayISO(); save(); return render(); }
  const dm = e.target.closest('[data-dcam]'); if (dm) { const [f0, t0] = dm.dataset.dcam.split('|'), txt = dcaMail(f0, t0); const ok = () => toast('Texte du mail copié'); try { if (navigator.clipboard) navigator.clipboard.writeText(txt).then(ok, () => { const ta = document.createElement('textarea'); ta.value = txt; document.body.append(ta); ta.select(); document.execCommand('copy'); ta.remove(); ok(); }); else { const ta = document.createElement('textarea'); ta.value = txt; document.body.append(ta); ta.select(); document.execCommand('copy'); ta.remove(); ok(); } } catch (err) { toast('Copie impossible'); } return; }
  const hd = e.target.closest('[data-hdn]'); if (hd) { if (typeof exportHDN !== 'function') return toast('Export indisponible'); const ym = hd.dataset.hdn, [yy, mm] = ym.split('-').map(Number), nd2 = new Date(yy, mm, 0).getDate(), td = todayISO();
    const rows = S.roster.map(r => { let c = 0; for (let i = 1; i <= nd2; i++) { const dt = ym + '-' + pad(i); if (dt >= td) continue; const x = dayVal(r.tri, dt); if (x && x.night) c += Math.round(x.night / 60 * 100) / 100; } return { mat: r.mat || '', nom: (r.last || '').toUpperCase(), pre: r.first || '', tot: String(Math.round(c * 100) / 100) }; });
    const nx = new Date(yy, mm, 1), date = '01/' + pad(nx.getMonth() + 1) + '/' + nx.getFullYear();
    const mois = new Date(yy, mm - 1, 1).toLocaleDateString('fr-FR', { month: 'long' }).toUpperCase() + ' ' + yy;
    return toast('Téléchargé : ' + exportHDN(rows, mois, date)); }
  const hs = e.target.closest('[data-hsel]'); if (hs) { hSel = hs.dataset.hsel; return render(); }
  const c = e.target.closest('[data-hh]'); if (!c) return;
  const [tri, dt] = c.dataset.hh.split('|');
  if (tri !== S.user && !isChef()) return toast('Tu ne peux cocher que tes heures');
  const v = hoursOf(tri, dt), h = hRec(dt, tri);
  modal(`Heures du ${shortDate(dt)} · ${tri}`, `<dl class="kv"><dt>Vacations</dt><dd>${v.work.map(w => F(w.s) + '–' + (w.e == null ? '…' : F(w.e))).join(', ')}</dd><dt>Pauses</dt><dd>${v.pause.map(p => F(p.s) + '–' + F(p.e)).join(', ') || '—'}</dd><dt>Travail effectif (PV)</dt><dd>${D(v.effective)}</dd></dl>
  <div class="fg" style="margin-top:10px"><div><label for="hval">Heures retenues (décimal)</label><input id="hval" name="val" inputmode="decimal" value="${esc(h.val != null && h.val !== '' ? String(h.val).replace('.', ',') : '')}" placeholder="${(v.effective / 60).toFixed(2).replace('.', ',')}"></div><div><label for="hnote">Commentaire</label><input id="hnote" name="note" value="${esc(h.note || '')}"></div></div>
  ${dt >= todayISO() ? `<p class="note">Journée en cours : à saisir sur OLAFATCO à partir de demain (un MEDEVAC de nuit peut encore la modifier).</p>` : `<label class="seg"><input type="checkbox" name="ok" ${h.ok ? 'checked' : ''}><span>Saisi sur OLAFATCO</span></label>`}`, f => {
    const val = f.val.trim() === '' ? '' : parseFloat(f.val.replace(',', '.'));
    if (val !== '' && (isNaN(val) || val < 0 || val > 24)) return toast('Valeur invalide'), false;
    S.hours[dt] ||= {}; const before = JSON.stringify(h);
    S.hours[dt][tri] = { val, note: f.note.trim(), ok: dt >= todayISO() ? false : f.ok, by: S.user, at: stamp() };
    log(day(dt), 'heures', `Heures ${tri}`, before, JSON.stringify(S.hours[dt][tri]));
  });
});



// plafond annuel de travail effectif (arrêté du 08/07/2024, art. 3)
const capCell = min => { const hd2 = v => (Math.round(v / 60 * 100) / 100).toFixed(2).replace('.', ',').replace(/,00$/, '').replace(/(,\d)0$/, '$1') + ' h', cap = 1420 * 60, r = cap - min, c = r < 0 ? 'r' : r < 40 * 60 ? 'o' : ''; return `<td class="cap ${c}"><span class="capb"><i style="width:${Math.min(100, Math.round(min / cap * 100))}%"></i></span>${r < 0 ? '⚠ +' + hd2(-r) : 'reste ' + hd2(r)}</td>`; };

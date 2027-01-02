
// =====================================================================
// VOLS DU JOUR (remplace STATADS) : saisie des mouvements, programme des compagnies, liste, bilan mensuel
// =====================================================================
// Un mouvement = { id, d (date UTC), sens, hd, ha (heures UTC HH:MM), reg, cs, comp, typ, mtow, from, to, fr (I/V/Y/Z), com, tag, prev }
// Rangement : S.vols['YYYY-MM-DD'] (date UTC, comme STATADS) ; les mois anciens sont archivés en lecture seule (ref:volsarch:YYYY-MM).
S.vols ||= {}; S.avions ||= {}; S.usagers ||= {};
const VSENS = { D: 'Départ', A: 'Arrivée', L: 'Local', S: 'Départ hors AD', R: 'Arrivée hors AD', T: 'Transit', V: 'Vol hors AD' };
const VSC = { D: '#1e4fa3', A: '#2e7d32', L: '#7b3fa0', S: '#5b6675', R: '#5b6675', T: '#a16207', V: '#5b6675' };
let vSort = { k: 'd', asc: true }, vPage = 0, vMode = 'esc', vDate = null, vTab = 'jour', vShow = 'all', vFzPoste = true, vMonth = null, vFilt = { sens: '', com: '', q: '' };
const OACI = SITE.code === 'DEMO' ? 'NTTB' : SITE.code;
const vNowUTC = () => { const d = new Date(); return { d: d.toISOString().slice(0, 10), t: d.toISOString().slice(11, 16) }; };
// code OACI : « AA » → « NTAA » (deux lettres = terrain de Polynésie, préfixe NT)
const vAD = x => { x = (x || '').toUpperCase().trim(); return /^[A-Z]{2}$/.test(x) ? 'NT' + x : x; };
const vMin = t => t ? +t.slice(0, 2) * 60 + +t.slice(3, 5) : null;
// heure UTC → heure locale du terrain
const vLoc = (d, t) => { if (!t) return ''; let m = vMin(t) + SITE.utcOff * 60; return F(((m % 1440) + 1440) % 1440); };
const vKey = v => v.sens === 'A' || v.sens === 'R' ? v.ha || v.hd : v.hd || v.ha;   // heure qui compte pour le terrain
// journée locale → mouvements dont l'heure UTC tombe dans cette journée (ex. UTC−10 : 10:00 UTC → 10:00 UTC le lendemain)
function volsOfDay(dLoc) {
  const d1 = E.addDays(dLoc, 1), out = [];
  for (const d of [dLoc, d1]) for (const v of S.vols[d] || []) { const m = vMin(vKey(v)); const ok = m == null ? (v.jour ? v.jour === dLoc : d === dLoc) : vJour(v) === dLoc; if (ok) out.push(v); }
  return out.sort((a, b) => ((a.d + (vKey(a) || '')) > (b.d + (vKey(b) || '')) ? 1 : -1));
}
// tous les mouvements d'un mois (UTC), archives comprises
function volsOfMonth(ym) {
  const arch = (window.VOLS_ARCH || {})[ym], out = [];
  if (arch) for (const r of arch) out.push({ d: r[0], hd: r[1], reg: r[2], cs: r[3], comp: r[4], typ: r[5], mtow: r[6], from: vAD(r[7]), to: vAD(r[8]), ha: r[9], fr: r[10], com: r[11], tag: r[12] === 999 ? 0 : r[12], prev: r[12] === 999 ? 1 : 0, sens: r[13], arch: 1 });
  for (const d in S.vols) if (d.slice(0, 7) === ym) out.push(...S.vols[d]);
  return out.sort((a, b) => (a.d + (vKey(a) || '')).localeCompare(b.d + (vKey(b) || '')));
}
const vMonths = () => [...new Set([...Object.keys(window.VOLS_ARCH || {}), ...Object.keys(S.vols).map(d => d.slice(0, 7))])].sort().reverse();
const usagerNom = c => S.usagers[c] || c || '—';
// parc aérien : ce qu'on sait de chaque immatriculation (renseigné par l'import et par chaque saisie)
const avion = reg => S.avions[(reg || '').toUpperCase()] || null;
// fiche avion affichée dans le formulaire : type et masse viennent du parc, pas du vol
const vMasse = m => { m = String(m || '').replace(',', '.'); return m && !isNaN(+m) ? String(+(+m).toFixed(1)).replace('.', ',') + ' t' : ''; };
const vFiche = a => a ? [a.typ, vMasse(a.mtow), S.usagers[a.comp] || a.comp].filter(Boolean).join(', ') : '';
// champs demandés selon le type de vol
// vol en cours : premier horaire fait (décollage, entrée dans l'espace, départ hors AD), il reste le second à valider
const vRd = v => !!(v.prev && v.rd);
// réellement parti : un vol dont le départ est encore à venir n'est pas « en vol »
const vEnVol = v => vRd(v) && !!v.hd && Date.parse(v.d + 'T' + v.hd + ':00Z') <= Date.now() + 10 * 60000;
const vHors = v => v.sens === 'S' || v.sens === 'R' || v.sens === 'V';
// vol hors AD pas encore parti : le premier appui enregistre le départ, le second l'arrivée
const vHorsDep = v => vHors(v) && !vEnVol(v) && (v.sens !== 'R' || !!(v.hd && !v.ha));
// lieu d'arrivée choisi dans le tableau, gardé si la page se redessine avant la validation
const vDest = {};
function vDestOpts(v) { const L = vLieux(), cur = vDest[v.id] ?? vAD(v.to), n = {};
  for (const d in S.vols) for (const x of S.vols[d]) for (const c of [vAD(x.from), vAD(x.to)]) if (/^NT[A-Z]{2}$/.test(c) && c !== OACI && !L[c]) n[c] = (n[c] || 0) + 1;
  const ad = Object.keys(n).sort((a, b) => n[b] - n[a]).slice(0, 12); if (cur && !L[cur] && !ad.includes(cur)) ad.unshift(cur);
  const o = (c, t) => `<option value="${esc(c)}"${c === cur ? ' selected' : ''}>${esc(t)}</option>`;
  return `<option value="">Choisir le lieu…</option><optgroup label="Hors aérodrome">${Object.keys(L).map(c => o(c, c + (L[c].n ? ' · ' + L[c].n : ''))).join('')}</optgroup>${ad.length ? `<optgroup label="Aérodromes">${ad.map(c => o(c, c)).join('')}</optgroup>` : ''}<option value="*">Autre lieu…</option>`; }
document.addEventListener('change', e => { const i = e.target.closest && e.target.closest('[data-vdest]'); if (!i) return; const id = i.dataset.vdest; i.classList.remove('manque');
  if (i.value === '*') { delete vDest[id]; const v = Object.values(S.vols).flat().find(x => x.id === id); i.value = ''; if (v) volEdit(v); return; } vDest[id] = i.value; });
const vSpec = s => ({
  A: { x: 'Provenance', h: 'Heure d\'arrivée' }, D: { x: 'Destination', h: 'Heure de départ' },
  // hors AD : un lieu de la CTR autre que l'aéroport (hélistation, hélisurface…)
  S: { x: 'Lieu de départ dans la CTR', xs: 1, y: 'Destination hors CTR', h: 'Heure de départ' },
  R: { x: 'Provenance hors CTR', y: 'Lieu d\'arrivée dans la CTR', ys: 1, h: 'Heure d\'arrivée' },
  L: { h: 'Heure de décollage', h2: 'Heure d\'atterrissage' },
  T: { x: 'Provenance', y: 'Destination', h: 'Heure d\'entrée (1er contact)', h2: 'Heure de sortie (dernier contact)' },
  V: { x: 'Lieu de départ dans la CTR', xs: 1, y: 'Lieu d\'arrivée dans la CTR', ys: 1, h: 'Heure de début', h2: 'Heure de fin' },
  H: { x: 'Départ · lieu', xs: 1, y: 'Arrivée · lieu', ys: 1, h: 'Heure de départ', h2: 'Heure d\'arrivée' } })[s] || { x: 'Destination', h: 'Heure de départ' };
// journée locale d'un mouvement : avant 10:00 UTC (minuit local), il appartient à la journée de la veille
const vCut = () => F(((-SITE.utcOff * 60) % 1440 + 1440) % 1440);
// jour ATS d'un mouvement : jour local ; mais un mouvement juste après minuit pendant un MEDEVAC commencé la veille (TOT après minuit) reste sur la veille
const vJour = v => { const t = vKey(v); if (!t) return v.d; const j = t < vCut() ? E.addDays(v.d, -1) : v.d;
  const x = ((vMin(t) + SITE.utcOff * 60) % 1440 + 1440) % 1440; if (x > 360) return j;
  const pv = E.addDays(j, -1), meds = ((S.days || {})[pv] || {}).med || [];
  return meds.some(m => { const b = vMin(m.bria), e = vMin(m.tot); return b != null && e != null && e < b && x <= e + 30; }) ? pv : j; };
const vUTCDate = (jour, t) => t && t < vCut() ? E.addDays(jour, 1) : jour;
const vResume = (comp, fr, com, tag) => [S.usagers[comp] || comp, { I: 'IFR', V: 'VFR' }[fr] || fr, +com ? 'commercial' : 'non commercial', +tag ? tag + ' tour(s) de piste' : ''].filter(Boolean).join(', ');
// libellé du bouton d'enregistrement selon le type de vol
const vSaveLabel = s => { const b = document.querySelector('#ov .pri, #dlg .pri'); if (b && document.getElementById('vf_main')) b.textContent = s === 'A' ? 'Enregistrer l\'arrivée' : s === 'D' ? 'Enregistrer le départ' : s === 'L' ? 'Enregistrer le vol local' : s === 'T' ? 'Enregistrer le transit' : 'Enregistrer'; };
function learnAvion(v) { if (!v.reg) return; const a = S.avions[v.reg] ||= {}; for (const k of ['comp', 'typ', 'mtow', 'fr']) if (v[k]) a[k] = v[k]; if (vForceI(a.typ, a.comp)) a.fr = 'I'; a.com = v.com ? 1 : 0; }
const vJ = v => { if (v && vForceI(v.typ, v.comp)) v.fr = 'I'; return v; };

function viewVOLS() {
  const today = todayISO(); if (!/^\d{4}-\d\d-\d\d$/.test(vDate || '') || isNaN(Date.parse(vDate))) vDate = today; vMonth ||= today.slice(0, 7);
  // « Bilan du mois » retiré (v157) : les statistiques mensuelles sont dans la page Statistiques
  if (vTab === 'bilan') vTab = 'jour';
  const tabs = [['jour', 'Journée'], ['liste', 'Historique'], ['parc', 'Avions et exploitants']];
  const nav = `<nav class="vtabs" role="tablist">${tabs.map(([k, l]) => `<button role="tab" aria-selected="${vTab === k}" data-vtab="${k}">${l}</button>`).join('')}</nav>`;
  if (vTab !== 'jour') return `<div class="top"><h1>Vols</h1></div>${nav}` + (vTab === 'liste' ? volsListe() : vTab === 'bilan' ? volsBilan() : volsParc());
  volsCleanAuto();
  const L = volsOfDay(vDate), isToday = vDate === today, now = Date.now();
  const abs = (v, t) => Date.parse(v.d + 'T' + (t || vKey(v) || '00:00') + ':00Z');
  const isA = v => v.sens === 'A' || v.sens === 'R', kind = v => v.sens === 'A' ? 'arr' : v.sens === 'D' ? 'dep' : 'oth';   // vert = arrivée, rouge = départ, orange = tout le reste (local, transit, hors aérodrome)
  const late = v => isToday && v.prev && !vEnVol(v) && vKey(v) && abs(v) < now - 15 * 60000;
  const todo = L.filter(v => v.prev), done = L.filter(v => !v.prev);
  const next = isToday ? todo.filter(v => vKey(v) && !vEnVol(v)).sort((x, y) => abs(x) - abs(y))[0] : null;
  const turn = x => L.find(y => (y.sens === 'D' || y.sens === 'S') && y.reg && y.reg === x.reg && abs(y) >= abs(x));
  const ecart = v => { if (!v.hp || v.prev) return ''; let m = vMin(vKey(v)) - vMin(v.hp); if (m > 720) m -= 1440; if (m < -720) m += 1440; return m ? `<em class="${m > 0 ? 'lt' : 'ad'}">${m > 0 ? '+' : ''}${m} min</em>` : '<em>à l\'heure</em>'; };
  const verb = v => vHors(v) ? (vHorsDep(v) ? 'Décollé' : 'Arrivé') : isA(v) ? 'Atterri' : v.sens === 'D' || v.sens === 'S' ? 'Décollé' : v.sens === 'L' ? (v.rd ? 'Atterri' : 'Décollé') : v.sens === 'T' ? (v.rd ? 'Sorti' : 'Entré') : 'Terminé';
  const nowLab = v => vEnVol(v) ? verb(v) + ' maintenant' : 'Maintenant';
  // arrivée / départ : la couleur dit déjà le sens, pas de flèche ; les autres vols gardent provenance → destination
  const dirAD = v => v.sens === 'A' ? (vAD(v.from) || '?') : v.sens === 'D' ? (vAD(v.to) || '?') : v.sens === 'L' ? 'local' : (vAD(v.from) || '?') + ' → ' + (vAD(v.to) || '?');
  // trajet : l'heure collée au terrain concerné (NTTB pour une arrivée ou un départ, les deux terrains sinon) ; heure réelle si faite, sinon prévue
  // trajet sur une grille fixe (départ, heure de départ, flèche, arrivée, heure d'arrivée) : tout est aligné d'une ligne à l'autre
  const trajet = v => { const ad = x => `<span class="tj-ad${x === OACI ? ' me' : ''}">${esc(x || '?')}</span>`, h = x => `<span class="tj-t">${x || ''}</span>`, ar = '<span class="tj-ar">→</span>';
    const g = (f, hd, t, ha) => `<span class="tjg">${h(hd)}${ad(f)}${ar}${ad(t)}${h(ha)}</span>`;
    if (v.sens === 'A') return g(vAD(v.from), '', OACI, v.ha);
    if (v.sens === 'D') return g(OACI, v.hd, vAD(v.to), '');
    if (v.sens === 'L') return g(OACI, v.hd, OACI, vRd(v) ? 'en vol' : v.ha);
    return g(vAD(v.from), v.hd, vAD(v.to), vRd(v) ? '' : v.ha); };
  const row = v => { const a = avion(v.reg), t = vKey(v), hp = v.prev ? t : v.hp, k = kind(v);
    const typ = v.typ || (a && a.typ) || '';
    const ck = vSel && vSel.has(v.id);
    return `<tr class="${k} ${v.prev ? 'todo' : 'done'}${late(v) ? ' late' : ''}${v === next ? ' next' : ''}${ck ? ' sel' : ''}" id="vr_${v.id}" data-vedit="${v.d}|${v.id}">
      <td class="dt mut c-dt">${vSel ? `<span class="vck${ck ? ' on' : ''}" aria-hidden="true">${ck ? '✓' : ''}</span>` : ''}${v.d.slice(8, 10)}/${v.d.slice(5, 7)}</td>
      <td class="c-ty"><span class="vk ${k}">${isA(v) ? 'Arrivée' : v.sens === 'D' ? 'Départ' : esc(VSENS[v.sens] || v.sens)}</span></td>
      <td class="c-vol"><b>${esc(v.cs || v.reg || '—')}</b>${v.cs && v.reg && v.cs !== v.reg ? ` <span class="vreg">(${esc(v.reg)})</span>` : ''} <span class="vtyp">${esc(typ)}</span>${v.ponct ? ' <span class="mut">ponctuel</span>' : ''}${v.src === 'copie' && v.prev ? '<span class="vrec">recopié</span>' : ''}${v.note && v.prev ? `<span class="vrec" title="${esc(v.note)}">${esc(v.note)}</span>` : ''}</td>
      <td class="c-tr">${trajet(v)}</td>
      <td class="c-real">${v.prev
        ? `<form class="fc-real${vEnVol(v) ? ' air' : ''}" data-vreal="${v.d}|${v.id}">${vHors(v) && vEnVol(v) ? `<label class="vdl-l" for="ad_${v.id}">Arrivée</label><select id="ad_${v.id}" class="vdest" data-vdest="${v.id}">${vDestOpts(v)}</select>` : ''}<label class="sr" for="r_${v.id}">Heure réelle UTC</label><input id="r_${v.id}" inputmode="numeric" autocomplete="off" placeholder="${vEnVol(v) ? 'Heure' : 'hh:mm'}" maxlength="5" data-now="${nowLab(v)}" data-verb="${verb(v)}"><button type="submit" title="${verb(v)} : sans heure tapée, c'est l'heure actuelle UTC">${nowLab(v)}</button></form>${vEnVol(v) ? `<span class="air-t">${v.sens === 'T' ? "Dans l'espace" : 'En vol'} depuis ${v.hd}</span>` : late(v) ? '<span class="late-t">en retard</span>' : ''}`
        : `<span class="fc-ok">✓ ${isA(v) || v.sens === 'L' ? 'atterri' : v.sens === 'T' ? 'sorti' : v.sens === 'D' ? 'décollé' : 'fait'} ${ecart(v)}</span>`}</td>
      <td class="c-pz">${vSurPlateforme(v) && posteOf(v) ? `<b>${esc(posteOf(v))}</b>` : ''}</td></tr>`; };
  // à venir en haut (les vols en cours, puis le prochain), puis réalisés (le plus récent d'abord)
  // vols sans heure (vols locaux / départ préparés) : juste après le dernier mouvement horodaté du même avion, vols locaux avant le départ
  const lastOf = {}; for (const v of L) if (vKey(v) && v.reg) lastOf[v.reg] = Math.max(lastOf[v.reg] || 0, abs(v));
  const upK = v => vKey(v) ? abs(v) : (lastOf[v.reg] || 8.64e15) + (v.sens === 'D' ? 2 : 1);
  const up = todo.slice().sort((x, y) => vEnVol(y) - vEnVol(x) || upK(x) - upK(y) || L.indexOf(x) - L.indexOf(y)), past = done.slice().sort((x, y) => abs(y) - abs(x));
  // liste « À venir » courte : en cours, en retard ou dans l'heure (3 vols au moins) ; le reste s'ouvre avec le bouton
  const proche = v => vEnVol(v) || late(v) || (vKey(v) && abs(v) <= now + 3600000), court = isToday && !vSel && !vTout && up.length > 4;
  const vus = court ? up.filter((v, i) => i < 3 || proche(v)) : up, reste = up.length - vus.length, derT = up.filter(v => vKey(v)).map(v => abs(v)).sort((a, b) => b - a)[0];
  const plus = !isToday || vSel || (!reste && !vTout) || up.length <= 4 ? '' : `<button type="button" class="vplus" data-vtout aria-expanded="${!!vTout}">${reste ? `Voir ${reste > 1 ? `les ${reste} autres` : 'l\'autre'}${derT ? ', jusqu\'à ' + new Date(derT).toISOString().slice(11, 16) : ''}` : 'Réduire la liste'}</button>`;
  if (vSel && vSelDay !== vDate) vSel = null;
  const head = '<thead><tr><th>Date</th><th>Type</th><th>Vol</th><th>Trajet</th><th>Heure réelle</th><th class="c-pz">Poste</th></tr></thead>';
  const nRec = L.filter(v => v.src === 'copie' && v.prev).length, nPrev = L.filter(v => v.prev).length;
  const selBar = !L.length ? '' : vSel ? `<div class="vselt"><span class="chip" data-vsall="all">Tout cocher</span>${nRec ? `<span class="chip" data-vsall="rec">Vols recopiés (${nRec})</span>` : ''}${nPrev ? `<span class="chip" data-vsall="prev">Vols prévus sans heure réelle (${nPrev})</span>` : ''}<span class="chip" data-vsall="none">Aucun</span><button type="button" data-vstrips class="chip">✎ Strips des vols cochés</button></div>`
    : `<div class="vselt"><button type="button" data-vstrips class="vsel-btn">✎ Préparer les strips</button><button type="button" data-vson class="vsel-btn">☑ Sélectionner des vols</button></div>`;
  const selBot = !L.length || !vSel ? '' : `<div class="vselb"><b>${vSel.size} vol${vSel.size > 1 ? 's' : ''} sélectionné${vSel.size > 1 ? 's' : ''}</b><span class="sp"></span><button type="button" data-vsoff>Annuler</button><button type="button" class="danger" data-vsdel${vSel.size ? '' : ' disabled'}>Supprimer${vSel.size ? ' les ' + vSel.size + ' vol' + (vSel.size > 1 ? 's' : '') : ''}</button></div>`;
  const table = (title, list, n = list.length, fin = '') => list.length ? `<h2 class="vsec">${title} <span>${n}</span></h2><div class="vtbl"><table class="vft">${head}<tbody>${list.map(row).join('')}</tbody></table>${fin}</div>` : '';
  // frise de la journée : ouverture ATS (élargie aux vols hors horaires), une piste arrivées, une piste départs
  // frise : une pastille par avion. Arrivée + départ du même avion = une barre (temps au sol), point vert à gauche, rouge à droite.
  // Arrivée sans départ ce jour = barre qui file vers la droite (reste au sol). Départ d'un avion arrivé avant = barre qui vient de la gauche.
  // Local, transit, hors aérodrome = barre orange (temps en vol / dans l'espace), ou simple point s'il n'y a qu'une heure.
  const frise = (() => { if (!L.length) return '';
    const ats = SITE.ats && SITE.ats.utc && SITE.ats.utc[dow(vDate)], at = h => { const d = h >= '1000' ? vDate : E.addDays(vDate, 1); return Date.parse(d + 'T' + h.slice(0, 2) + ':' + h.slice(2) + ':00Z'); };
    const ab = x => vKey(x) ? abs(x) : NaN;   // vol sans heure : pas de position (et pas 00:00)
    const ts = L.map(x => ab(x)).filter(x => !isNaN(x)); let t0 = Math.min(...ts), t1 = Math.max(...ts);
    if (ats) { t0 = Math.min(t0, at(ats[0])); t1 = Math.max(t1, at(ats[1])); }
    t0 = Math.floor(t0 / 3600000 - .3) * 3600000; t1 = Math.ceil(t1 / 3600000 + .3) * 3600000; if (t1 - t0 < 3 * 3600000) t1 = t0 + 3 * 3600000;
    const X = t => Math.max(0, Math.min(100, (t - t0) / (t1 - t0) * 100)), tm = (x, h) => h ? Date.parse(x.d + 'T' + h + ':00Z') : NaN;
    // temps au sol d'après la règle : au moins N h après l'arrivée, puis la barre suit l'heure actuelle tant que l'avion n'est pas reparti
    const solEnd = a => { const rg = vRegle(a.reg, a.comp, a.typ); if (!rg || !(rg.sol > 0)) return null; const b = ab(a) + rg.sol * 3600000; return isToday && now > b ? now : b; };
    const items = [], byAc = {};
    const ak = x => { const t = ab(x); return isNaN(t) ? Infinity : t; };   // vol sans heure (départ prévu pas encore saisi) : après les vols horodatés, donc après l'arrivée du même avion
    for (const x of L.slice().sort((p, q) => (ak(p) - ak(q)) || ((p.sens === 'D') - (q.sens === 'D')))) {
      if (x.sens === 'A' || x.sens === 'D') { const k = x.reg || x.cs || x.id; (byAc[k] ||= []).push(x); continue; }
      const s = tm(x, x.hd), e = vRd(x) ? (now > s ? now : NaN) : tm(x, x.ha); items.push({ kind: 'oth', x, s: isNaN(s) ? e : s, e: isNaN(e) || isNaN(s) ? null : e, lab: x.cs || x.reg, title: `${x.cs || x.reg} · ${VSENS[x.sens] || x.sens} ${x.hd || ''}${x.ha ? '–' + x.ha : ''}` }); }
    for (const k in byAc) { const l = byAc[k]; let pend = null;
      for (const x of l) { if (x.sens === 'A') { if (pend) items.push({ kind: 'rot', a: pend, s: ab(pend), e: null }); pend = x; }
        else { if (pend) { let e = ab(x), est = 0; if (isNaN(e) && !isNaN(ab(pend))) { const se = solEnd(pend); if (se) { e = se; est = 1; } } items.push({ kind: 'rot', a: pend, d: x, s: ab(pend), e: isNaN(e) ? null : e, est }); pend = null; } else if (!isNaN(ab(x))) items.push({ kind: 'rot', d: x, s: null, e: ab(x) }); } }
      if (pend) { const se = isNaN(ab(pend)) ? null : solEnd(pend); items.push({ kind: 'rot', a: pend, s: ab(pend), e: se, est: se ? 1 : 0 }); } }
    for (let i = items.length - 1; i >= 0; i--) { const it = items[i]; if (it.kind === 'oth' && (it.s == null || isNaN(it.s))) { items.splice(i, 1); continue; } if (it.kind !== 'rot') continue; if (isNaN(it.s)) it.s = null; if (isNaN(it.e)) it.e = null; if (it.s == null && it.e == null) items.splice(i, 1); }
    // vols locaux faits pendant le temps au sol d'un avion (ULM…) : dessinés dans sa barre, sur la même ligne
    for (const it of items.filter(x => x.kind === 'rot' && x.a && x.s != null)) { const rg = it.a.reg; if (!rg) continue;
      const end = it.e == null ? Infinity : it.e;
      it.locs = items.filter(o => o.kind === 'oth' && o.x.sens === 'L' && o.x.reg === rg && o.s != null && o.s >= it.s && o.s <= end).sort((p, q) => p.s - q.s); }
    { const used = new Set(items.flatMap(x => x.locs || [])); for (let i = items.length - 1; i >= 0; i--) if (used.has(items[i])) items.splice(i, 1); }
    // placement en pistes sans chevauchement (largeur mini pour lire l'indicatif)
    // la barre a sa vraie longueur (elle suit les heures réelles) ; si elle est trop courte, l'indicatif s'écrit juste à droite
    const MIN = 2.6, LAB = 7.5;
    // groupe de chaque pastille : son poste (A à G) si on trie par poste, sinon tout ensemble
    const hasP = items.some(it => it.kind === 'rot' && posteOf(it.a || it.d)), byP = vFzPoste && hasP;
    const grp = it => !byP ? '' : it.kind === 'oth' ? (it.x.sens === 'L' ? (posteOf(it.x) || 'Sans poste') : it.x.sens === 'T' ? 'Transit' : 'Hors plateforme') : (posteOf(it.a || it.d) || 'Sans poste');
    const order = g => /^[A-G]$/.test(g) ? g.charCodeAt(0) : g === 'Sans poste' ? 200 : g === 'Transit' ? 201 : 202;
    const groups = [...new Set(items.map(grp))].sort((a, b) => order(a) - order(b)); let lane0 = 0; const glab = [];
    for (const g of groups) { const lanes = [];
      for (const it of items.filter(x => grp(x) === g).sort((p, q) => (p.s ?? t0) - (q.s ?? t0))) {
        it.l = it.s == null ? 0 : X(it.s); it.r = it.e == null ? (it.kind === 'rot' ? 100 : it.l) : X(it.e); if (it.r - it.l < MIN) it.r = Math.min(100, it.l + MIN), it.l = Math.min(it.l, 100 - MIN);
        it.out = it.r - it.l < LAB || !!(it.locs && it.locs.length && it.r < 75); it.lin = !!(it.locs && it.locs.length && !it.out); const end = it.out ? it.r + (it.locs && it.locs.length ? LAB * 2.2 : LAB) : it.r;
        let i = lanes.findIndex(e => e <= it.l); if (i < 0) { i = lanes.length; lanes.push(0); } lanes[i] = end + .6; it.lane = lane0 + i; }
      glab.push({ g, from: lane0, n: Math.max(1, lanes.length) }); lane0 += Math.max(1, lanes.length); }
    const lanes = { length: lane0 };
    const LH = 30, H = lanes.length * LH + 30;
    let hrs = ''; for (let t = t0; t <= t1; t += 3600000) hrs += `<span class="fz-h" style="left:${X(t)}%"><i>${new Date(t).toISOString().slice(11, 13)}</i></span>`;
    const atsBand = ats ? `<span class="fz-ats" style="left:${X(at(ats[0]))}%;width:${X(at(ats[1])) - X(at(ats[0]))}%"></span>` : '';
    const nowL = now > t0 && now < t1 ? `<span class="fz-now" style="left:${X(now)}%"><b>${new Date(now).toISOString().slice(11, 16)}</b></span>` : '';
    const dot = (x, c) => x ? `<i class="fz-d ${c}${x.prev ? '' : ' ok'}${late(x) ? ' late' : ''}" data-vgo="${x.id}" title="${esc((x.cs || x.reg) + ' ' + (x.sens === 'A' ? 'arrivée' : 'départ') + ' ' + (vKey(x) || ''))}"></i>` : '';
    const pill = it => { const st = `left:${it.l}%;width:${it.r - it.l}%;top:${24 + it.lane * LH}px`;
      if (it.kind === 'oth') { const x = it.x; return `<button type="button" class="fz-p oth${x.prev ? '' : ' ok'}${it.e == null ? ' pt' : ''}${it.out ? ' out' : ''}" style="${st}" data-vgo="${x.id}" title="${esc(it.title)}"><span class="fz-l">${esc(it.lab)}</span></button>`; }
      const a = it.a, d = it.d, nl = (it.locs || []).length, lab = ([...new Set([a && a.cs, d && d.cs].filter(Boolean))].join(' / ') || (a || d).reg) + (nl ? ` · ${nl} vol${nl > 1 ? 's' : ''} loca${nl > 1 ? 'ux' : 'l'}` : '');
      const w = it.r - it.l, locs = (it.locs || []).map((o, k) => { const L = Math.max(0, (X(o.s) - it.l) / w * 100), R = Math.min(100, ((o.e == null ? X(o.s) + MIN : X(o.e)) - it.l) / w * 100);
        return `<button type="button" class="fz-loc${o.x.prev ? '' : ' ok'}" style="left:${L}%;width:${Math.max(R - L, 3)}%" data-vgo="${o.x.id}" title="${esc(o.title)}">L${k + 1}</button>`; }).join('');
      const cls = (a ? '' : ' fromL') + (d ? '' : ' toR') + ((a ? !a.prev : true) && (d ? !d.prev : true) ? ' ok' : '');
      return `<span class="fz-p rot${cls}${it.out ? ' out' : ''}" style="${st}" data-vctx="${a && a.prev ? a.id : d ? d.id : (a || d).id}" title="${esc(((a || d).reg || '') + ' · ' + (a ? 'arr. ' + (vKey(a) || '') : 'déjà au sol') + ' → ' + (d ? 'dép. ' + (vKey(d) || '') : 'reste au sol'))}">${dot(a, 'arr')}${locs}<span class="fz-l${it.lin ? ' fz-lr' : ''}" data-vgo="${(a || d).id}">${esc(lab)}</span>${dot(d, 'dep')}</span>`; };
    return `<section class="frise" aria-label="Frise de la journée" data-t0="${t0}" data-t1="${t1}"><div class="fz-leg"><span><i class="fz-d arr ok"></i>Arrivée</span><span><i class="fz-d dep ok"></i>Départ</span><span><i class="lg-rot"></i>Au sol</span><span><i class="lg-toR"></i>Reste au sol / déjà là</span><span><i class="lg-oth"></i>Local, transit, hors AD</span><span class="mut">Point plein : réalisé, point creux : à venir. Touche un vol pour aller à sa ligne.</span></div>
      ${hasP ? `<div class="vchips fz-sw"><button type="button" class="vchip" aria-pressed="${byP}" data-vfzp="1">Par poste</button><button type="button" class="vchip" aria-pressed="${!byP}" data-vfzp="0">Compact</button></div>` : ''}
      <div class="fz-wrap">${byP ? `<div class="fz-lab" style="height:${H}px">${glab.map(x => `<span style="top:${24 + x.from * LH}px;height:${x.n * LH}px"><b>${esc(x.g.length === 1 ? 'Poste ' + x.g : x.g)}</b></span>`).join('')}</div>` : ''}
      <div class="fz-scroll"><div class="fz" style="height:${H}px">${byP ? glab.map(x => `<i class="fz-gl" style="top:${22 + x.from * LH}px"></i>`).join('') : ''}${atsBand}${hrs}${items.map(pill).join('')}${nowL}</div></div></div></section>`; })();
  const pct = L.length ? Math.round(100 * done.length / L.length) : 0;
  const dl = new Date(vDate + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  return `<div class="vhead"><div><h1>Vols</h1><p class="vdate">${dl} ${vRelBadge(vDate)} <span class="vrange">${volsAtsUTC(vDate)}</span></p></div>
    <div class="vnav vdnav"><button data-vd="-1" aria-label="Jour précédent">‹</button><div class="vdays">${[-1, 0, 1].map(k => { const d = E.addDays(vDate, k), dt = new Date(d + 'T12:00:00'); return `<button type="button" data-vgoday="${d}" class="${d === today ? 'vtd' : ''}${k === 0 ? ' vsel' : ''}"${k === 0 ? ' aria-current="date"' : ''}>${dt.toLocaleDateString('fr-FR', { weekday: 'short' })} ${dt.getDate()}</button>`; }).join('')}</div><button data-vd="1" aria-label="Jour suivant">›</button><span class="vcal"><button type="button" data-vcalp aria-label="Choisir une date dans le calendrier" title="Calendrier">📅</button><input type="date" id="vpick" value="${vDate}" aria-label="Choisir le jour" tabindex="-1"></span><button data-vd="0" class="vtoday"${[-1, 0, 1].some(k => E.addDays(vDate, k) === today) ? ' disabled title="Aujourd\'hui est déjà visible"' : ''}>Aujourd'hui</button></div></div>
  ${nav}
  <section class="vsum">
    <div class="vs-l"><p><b>${done.length}</b> mouvement${done.length > 1 ? 's' : ''} réalisé${done.length > 1 ? 's' : ''} sur <b>${L.length}</b> prévu${L.length > 1 ? 's' : ''} ce jour${todo.length ? ` · <b>${todo.length}</b> encore à venir` : ''}</p><div class="vbar" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><span style="width:${pct}%"></span></div>
      <div class="vcnt">${[['arr', 'Arrivées'], ['dep', 'Départs'], ['oth', 'Autres']].map(([k, l]) => { const all = L.filter(x => kind(x) === k); return k === 'oth' && !all.length ? '' : `<span><i class="d-${k}"></i>${l} <b>${all.filter(x => !x.prev).length}</b> / ${all.length}</span>`; }).join('')}</div></div>
    <div class="vs-r"><button type="button" class="pri big" data-vnew="">+ Ajouter un vol</button><button type="button" data-vprog title="Programme des vols, planning des postes, fichier STATADS ou vols non réguliers du BRIA (PDF, CSV ou Excel)">Importer un document</button><button type="button" data-vcopy title="Recopie comme prévus les vols Air Tahiti et Air Moana du même jour la semaine dernière (montre la liste avant)">Recopier les vols de J-7</button></div>
  </section>
  ${!L.length ? `<div class="vempty"><p><b>Aucun vol prévu ce jour.</b></p><p>Importe le programme des compagnies, ou ajoute un vol.</p></div>` : frise + selBar + table('À venir', vus, up.length, plus) + table('Réalisés', past) + selBot}
  ${(() => { const n = vCorbDay(vDate).length; return n ? `<p class="vcorbl"><button type="button" class="qk" data-vcorb>🗑 Vols supprimés ce jour (${n}) · restaurer</button></p>` : ''; })()}
  <p class="vfoot">Heures en UTC. Case vide : le bouton enregistre l'heure UTC actuelle. Pour une autre heure, tape-la (1803 ou 18:03) puis appuie sur le bouton. Touche une ligne pour tout modifier.</p>`;
}
// horaires ATS du jour, en UTC (semaine type du NOTAM, corrigée par une ouverture anticipée ou une extension saisie)
function volsAtsUTC(dLoc) {
  const ats = SITE.ats && SITE.ats.utc && SITE.ats.utc[dow(dLoc)]; if (!ats) return '';
  const u = h => h.slice(0, 2) + ':' + h.slice(2), toU = m => F(((m - SITE.utcOff * 60) % 1440 + 1440) % 1440);
  let o = u(ats[0]), c = u(ats[1]), x = '';
  try { const r = C(dLoc); if (r && !r.empty) { if (r.mainOuv && r.openReal != null) { o = toU(r.openReal); x = ' (ouverture anticipée)'; } if (r.mainExt && r.closeInitial != null) { c = toU(r.closeInitial); x += ' (extension)'; } } } catch (e) {}
  return `Tour ouverte de ${o} à ${c} UTC${x}`;
}
// le pré-remplissage automatique (vols de J-7 recopiés) est abandonné : on retire les vols ainsi créés et pas encore réalisés
function volsCleanAuto() {
  let n = 0;
  for (const d in S.vols) { const k = S.vols[d].filter(x => !(x.src === 'J-7' && x.prev)); n += S.vols[d].length - k.length; if (k.length !== S.vols[d].length) { if (k.length) S.vols[d] = k; else delete S.vols[d]; } }
  delete S.vprefill; if (n) setTimeout(save);
}
// heure réelle tapée par le contrôleur : « 1803 », « 18:03 », « 18h03 », vide = maintenant
function volsSetReal(dk, id, raw, dest) {
  const v = (S.vols[dk] || []).find(x => x.id === id); if (!v) return;
  let t; const s = (raw || '').replace(/\D/g, '');
  if (!s) t = vNowUTC().t; else { const p = s.padStart(4, '0'); if (s.length < 3 || +p.slice(0, 2) > 23 || +p.slice(2) > 59) return toast('Heure à taper comme 1803 ou 18:03'); t = p.slice(0, 2) + ':' + p.slice(2); }
  // vol hors AD en cours : on enregistre l'arrivée (lieu et heure), jamais le départ une seconde fois
  if (vHors(v) && vEnVol(v)) {
    const to = vAD(dest ?? vDest[id] ?? v.to); if (!to || to === '*') { const i = document.getElementById('ad_' + id); if (i) { i.classList.add('manque'); i.focus(); } return toast('Choisis d\'abord le lieu d\'arrivée'); }
    if (to === OACI) return toast(`Arrivée à ${OACI} : ouvre le vol et choisis « Arrivée »`);
    const da = s ? (t < v.hd ? E.addDays(v.d, 1) : v.d) : vNowUTC().d, mn = Math.max(0, Math.round((Date.parse(da + 'T' + t + ':00Z') - Date.parse(v.d + 'T' + v.hd + ':00Z')) / 60000));
    if (mn > 360 && !volsSetReal.ok) return ask(`${t} UTC pour ${v.cs || v.reg} ?`, `Ça fait ${Math.floor(mn / 60)} h ${String(mn % 60).padStart(2, '0')} de vol (départ à ${v.hd} UTC). Vérifie qu'il s'agit bien de l'heure UTC.`, 'Confirmer', () => { volsSetReal.ok = 1; close(); volsSetReal(dk, id, s || t, to); volsSetReal.ok = 0; });
    if (to !== vAD(v.to)) { delete v.shipA; if (v.ship != null) { if (v.ship) v.shipD = 1; delete v.ship; } }
    v.to = to; v.sens = vHorsType(vAD(v.from), to, { d: !!(v.shipD ?? v.ship), a: !!(v.shipA ?? v.ship) }) || v.sens; v.ha = t; if (da !== v.d) v.da = da; else delete v.da;
    delete v.prev; delete v.rd; delete vDest[id]; v.by = S.user; v.at = stamp(); save(); render(); return toast(`${v.cs || v.reg} : arrivé à ${to} à ${t} UTC`); }
  // vol local : 1er appui = décollage (le vol reste en cours), 2e appui = atterrissage
  if ((v.sens === 'L' || v.sens === 'T') && v.rd) { v.ha = t; if (v.hd && t < v.hd) v.da = E.addDays(v.d, 1); else delete v.da; delete v.prev; delete v.rd; v.by = S.user; v.at = stamp(); save(); render(); return toast(`${v.cs || v.reg} : ${v.sens === 'T' ? 'sorti' : 'atterri'} à ${t} UTC`); }
  const plan = vKey(v) ? Date.parse(v.d + 'T' + vKey(v) + ':00Z') : Date.parse((v.jour ? vUTCDate(v.jour, t) : v.d) + 'T' + t + ':00Z');   // vol sans heure : sa journée locale décide du jour UTC
  // jour UTC le plus proche de l'heure prévue (vol qui passe minuit UTC)
  const d = !s ? vNowUTC().d : [E.addDays(v.d, -1), v.d, E.addDays(v.d, 1)].sort((x, y) => Math.abs(Date.parse(x + 'T' + t + ':00Z') - plan) - Math.abs(Date.parse(y + 'T' + t + ':00Z') - plan))[0];
  const gap = Math.round(Math.abs(Date.parse(d + 'T' + t + ':00Z') - plan) / 60000);
  if (gap > 180 && !volsSetReal.ok) return ask(`${t} UTC pour ${v.cs || v.reg} ?`, `C'est ${Math.floor(gap / 60)} h ${String(gap % 60).padStart(2, '0')} d'écart avec l'heure prévue (${vKey(v)} UTC). Vérifie qu'il s'agit bien de l'heure UTC.`, 'Confirmer', () => { volsSetReal.ok = 1; close(); volsSetReal(dk, id, raw); volsSetReal.ok = 0; });
  const hDep = vHorsDep(v); v.hp ||= vKey(v); if (v.sens === 'A' || (v.sens === 'R' && !hDep)) v.ha = t; else v.hd = t; if (v.sens === 'L' || v.sens === 'T' || hDep) { v.rd = 1; v.ha = ''; delete v.da; } else { delete v.prev; delete v.rd; } v.by = S.user; v.at = stamp();
  if (d !== dk) { S.vols[dk] = S.vols[dk].filter(x => x !== v); v.d = d; (S.vols[d] ||= []).push(v); }
  learnAvion(v); save(); render(); toast(`${v.cs || v.reg} : ${v.sens === 'A' || (v.sens === 'R' && !hDep) ? 'atterri' : 'décollé'} à ${t} UTC`);
}
// le bouton dit ce qu'il va enregistrer : « Atterri maintenant » ou « Atterri à 18:03 »
document.addEventListener('input', e => { const i = e.target.closest('[data-verb]'); if (!i) return; const s = i.value.replace(/\D/g, ''), b = i.form.querySelector('[type=submit]');
  b.textContent = s.length >= 3 ? '✓ ' + s.padStart(4, '0').replace(/(\d\d)(\d\d)/, '$1:$2') : s ? '✓' : i.dataset.now || 'Maintenant'; });
// heures : les deux points s'ajoutent tout seuls (1803 → 18:03)
document.addEventListener('input', e => { const i = e.target; if (!i.matches || !i.matches('#vf_h, #vf_h2, .fc-real input')) return;
  const s = i.value.replace(/\D/g, '').slice(0, 4), f = s.length > 2 ? s.slice(0, 2) + ':' + s.slice(2) : s; if (i.value !== f) i.value = f; }, true);
// la date saisie est la date UTC ; on indique sous l'heure dans quelle journée locale le vol sera rangé (J = J de 10:00 à 23:59 UTC, puis J+1 de 00:00 à 09:59 UTC)
function vUtcHint() { const o = document.getElementById('vf_utc'), d = document.getElementById('vf_d'), h = document.getElementById('vf_h'); if (!o || !d || !h) return;
  const t = /^\d\d:\d\d$/.test(h.value) ? h.value : ''; if (!d.value || !t) return o.textContent = '';
  const j = t < vCut() ? E.addDays(d.value, -1) : d.value; o.textContent = `Rangé dans la journée locale du ${new Date(j + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}` + (j !== vDate ? ' (autre page que celle affichée)' : ''); }
// la date UTC suit l'heure tapée, pour rester dans la journée locale affichée (l'après-midi à Tahiti, c'est déjà le lendemain en UTC) — sauf si la date a été changée à la main
document.addEventListener('input', e => { if (!e.target.matches) return; if (e.target.matches('#vf_d')) e.target.dataset.touched = 1;
  if (e.target.matches('#vf_h')) { const d = document.getElementById('vf_d'), t = e.target.value; if (d && !d.dataset.touched && vDate && /^\d\d:\d\d$/.test(t) && document.querySelector('#dlg h2') && /^(Ajouter un vol|Départ de|Vol local de)/.test(document.querySelector('#dlg h2').textContent.trim())) { const nd = vUTCDate(vDate, t); if (d.value !== nd) { d.value = nd; d.dispatchEvent(new Event('change', { bubbles: true })); } } }
  if (e.target.matches('#vf_h, #vf_d')) vUtcHint(); });
document.addEventListener('change', e => { if (e.target.matches && e.target.matches('#vf_d')) vUtcHint(); });
document.addEventListener('click', e => { if (e.target.closest('[data-vnow="vf_h"]')) setTimeout(vUtcHint); });
// résumé de « Plus de détails » mis à jour pendant la saisie
// (les cases se remplissent aussi toutes seules d'après l'avion : on relit la fiche après chaque action, pas seulement quand on touche aux détails)
const vResMaj = () => { const r = document.getElementById('vf_res'), f = r && r.closest('form'); if (f && f.fr) r.textContent = vResume(f.comp.value.toUpperCase().trim(), f.fr.value, f.com.value, f.tag.value); };
for (const ev of ['input', 'change', 'click', 'focusout']) document.addEventListener(ev, () => { if (document.getElementById('vf_res')) { setTimeout(vResMaj); setTimeout(vResMaj, 60); } });
document.addEventListener('submit', e => { const f = e.target.closest('[data-vreal]'); if (!f) return; e.preventDefault(); const [d, id] = f.dataset.vreal.split('|'), val = f.querySelector('input').value;
  // « Maintenant » (sans heure tapée) sur un vol prévu un autre jour qu'aujourd'hui : on demande confirmation
  const v = (S.vols[d] || []).find(x => x.id === id), jour = v && vJour(v);
  if (!val.trim() && v && jour !== todayISO()) return vNowAsk(v, jour, () => { volsSetReal.ok = true; try { volsSetReal(d, id, ''); } finally { volsSetReal.ok = false; } });
  volsSetReal(d, id, val); });
function volsListe() {
  const ms = vMonths(); if (!ms.includes(vMonth)) vMonth = ms[0] || todayISO().slice(0, 7);
  const all = volsOfMonth(vMonth), q = vFilt.q.trim().toUpperCase();
  const L0 = all.filter(v => (!vFilt.sens || v.sens === vFilt.sens) && (vFilt.com === '' || String(v.com ? 1 : 0) === vFilt.com) && (!q || [v.reg, v.cs, v.comp, v.typ, v.from, v.to].some(x => (x || '').toUpperCase().includes(q))));
  const key = v => vSort.k === 'd' ? v.d + (vKey(v) || '') : String(v[vSort.k] ?? ''), L = L0.slice().sort((a, b) => (key(a) > key(b) ? 1 : key(a) < key(b) ? -1 : 0) * (vSort.asc ? 1 : -1));
  const PG = 200, np = Math.max(1, Math.ceil(L.length / PG)); if (vPage >= np) vPage = 0;
  const th = (k, l) => `<th data-vsort="${k}" class="srt">${l}${vSort.k === k ? (vSort.asc ? ' ▲' : ' ▼') : ''}</th>`;
  return `<div class="box"><div class="vfilt"><select id="vmonth">${ms.map(m => `<option value="${m}" ${m === vMonth ? 'selected' : ''}>${new Date(m + '-15').toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}</option>`).join('')}</select>
    <select id="vfs"><option value="">Tous les sens</option>${Object.entries(VSENS).map(([k, l]) => `<option value="${k}" ${vFilt.sens === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
    <select id="vfc"><option value="">Commerciaux et non commerciaux</option><option value="1" ${vFilt.com === '1' ? 'selected' : ''}>Commerciaux</option><option value="0" ${vFilt.com === '0' ? 'selected' : ''}>Non commerciaux</option></select>
    <input id="vfq" placeholder="Immat, n° de vol, usager, type, terrain…" value="${esc(vFilt.q)}">
    <button type="button" data-vexp>Exporter (CSV STATADS)</button></div>
    <div class="vpg"><span class="note">${L.length} mouvement(s) · dates et heures UTC · toucher un titre de colonne pour trier</span>${np > 1 ? `<span><button type="button" data-vpg="-1" ${vPage ? '' : 'disabled'}>◀</button> page ${vPage + 1} / ${np} <button type="button" data-vpg="1" ${vPage < np - 1 ? '' : 'disabled'}>▶</button></span>` : ''}</div>
    <div class="scroll"><table class="ltab vtab"><thead><tr>${th('d', 'Date')}${th('sens', 'Sens')}${th('reg', 'Immat')}${th('cs', 'N° vol')}${th('comp', 'Usager')}${th('typ', 'Type')}${th('from', 'Origine')}${th('hd', 'H. dép')}${th('to', 'Destination')}${th('ha', 'H. arr')}${th('fr', 'I/V')}${th('com', 'Com.')}${th('tag', 'TdP')}</tr></thead>
    <tbody>${L.slice(vPage * PG, vPage * PG + PG).map(v => `<tr class="${v.prev ? 'prev' : ''}" ${v.arch ? '' : `data-vedit="${v.d}|${v.id}"`}><td>${v.d.split('-').reverse().join('/')}</td><td>${esc(v.sens)}</td><td>${esc(v.reg)}</td><td>${esc(v.cs)}</td><td>${esc(v.comp)}</td><td>${esc(v.typ || '')}</td><td>${esc(vAD(v.from) || '')}</td><td>${esc(v.hd || '')}</td><td>${esc(vAD(v.to) || '')}</td><td>${esc(v.ha || '')}</td><td>${esc(v.fr || '')}</td><td>${v.com ? '✓' : ''}</td><td>${v.tag || ''}</td></tr>`).join('')}</tbody></table></div></div>`;
}
// ---------- bilan mensuel (format STATADS : mouvements sur l'aérodrome par usager, IFR / VFR)
// règle de comptage : départ = 1, arrivée = 1, vol local = 2 (décollage + atterrissage) + 2 par tour de piste ; transit et vols hors AD non comptés
const VCOUNT = v => v.prev ? 0 : v.sens === 'D' || v.sens === 'A' ? 1 : v.sens === 'L' ? 2 + 2 * (+v.tag || 0) : 0;
function bilanOf(ym) {
  const L = volsOfMonth(ym), g = { 1: {}, 0: {} }, bySens = {};
  for (const v of L) { const n = VCOUNT(v); bySens[v.sens] = (bySens[v.sens] || 0) + (v.prev ? 0 : 1); if (!n) continue; const c = v.com ? 1 : 0, u = usagerNom(v.comp); g[c][u] ||= { I: 0, V: 0 }; g[c][u][v.fr === 'V' ? 'V' : 'I'] += n; }
  const tot = c => Object.values(g[c]).reduce((t, x) => ({ I: t.I + x.I, V: t.V + x.V }), { I: 0, V: 0 });
  return { g, tc: tot(1), tn: tot(0), bySens, n: L.length, prev: L.filter(v => v.prev).length };
}
function volsBilan() {
  const ms = vMonths(); if (!ms.includes(vMonth)) vMonth = ms[0] || todayISO().slice(0, 7);
  const b = bilanOf(vMonth), mn = new Date(vMonth + '-15').toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  const tbl = (c, t) => `<table class="ltab vbil"><thead><tr><th>${c ? 'Commerciaux' : 'Non commerciaux'} sur A/D</th><th>IFR</th><th>VFR</th></tr></thead><tbody>${Object.entries(b.g[c]).sort((x, y) => (y[1].I + y[1].V) - (x[1].I + x[1].V)).map(([u, x]) => `<tr><td>${esc(u)}</td><td>${x.I}</td><td>${x.V}</td></tr>`).join('')}<tr class="tot"><td>Total</td><td>${t.I}</td><td>${t.V}</td></tr><tr class="tot"><td>Total ${c ? 'commerciaux' : 'non commerciaux'} sur A/D</td><td colspan="2">${t.I + t.V}</td></tr></tbody></table>`;
  const sent = ((S.sent || {})[vMonth] || {}).stat;
  return `<div class="box"><div class="vfilt"><select id="vmonth">${ms.map(m => `<option value="${m}" ${m === vMonth ? 'selected' : ''}>${new Date(m + '-15').toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}</option>`).join('')}</select>
    <button type="button" data-vbprint>Imprimer / PDF</button><button type="button" data-vbcsv>Exporter le mois (CSV STATADS)</button><button type="button" data-vbmail>Copier le mail</button>
    ${isChef() ? `<button type="button" class="${sent ? 'ghost' : 'pri'}" data-vbsent>${sent ? '✓ Envoyé le ' + shortDate(sent) + ' (annuler)' : 'Marquer envoyé'}</button>` : ''}</div>
    <h2>Bilan statistique · ${esc(SITE.nom)} · ${mn}</h2>${volsCharts(vMonth, b)}
    <div class="vbils">${tbl(1, b.tc)}${tbl(0, b.tn)}</div>
    <p class="vgt">Total général des mouvements : <b>${b.tc.I + b.tc.V + b.tn.I + b.tn.V}</b></p>
    <p class="note">Comptage : départ et arrivée = 1 mouvement, vol local = 2 (+ 2 par tour de piste), transit et vols hors AD non comptés. ${b.prev ? `<b class="hc-todo">${b.prev} vol(s) encore « prévu(s) » non comptés.</b> ` : ''}Détail des lignes du mois : ${Object.entries(b.bySens).map(([s, n]) => `${VSENS[s] || s} ${n}`).join(' · ')}. À comparer une première fois avec un bilan de STATADS.</p></div>`;
}
let vParc = 'av', vRgTri = 'ex';
let vParcOpen = new Set(), vParcAll = new Set();
function volsParc() {
  const nA = Object.keys(S.avions).length, nU = Object.keys(S.usagers).length, arch = Object.keys(window.VOLS_ARCH || {}).sort();
  const used = new Set(); for (const a of Object.values(S.avions)) if (a.comp) used.add(a.comp); for (const d in S.vols) for (const x of S.vols[d]) if (x.comp) used.add(x.comp);
  const miss = [...used].filter(c => !S.usagers[c]).sort();
  const seg = `<div class="vchips vparc-seg"><button type="button" class="vchip" aria-pressed="${vParc === 'av'}" data-vparc="av">Avions <span>${nA}</span></button><button type="button" class="vchip" aria-pressed="${vParc === 'us'}" data-vparc="us">Exploitants <span>${nU}</span></button><button type="button" class="vchip" aria-pressed="${vParc === 'rg'}" data-vparc="rg">Terrains par défaut <span>${(S.vregles || []).length}</span></button></div>`;
  const warn = miss.length && vParc !== 'av' ? `<p class="vwarn"><b>${miss.length} exploitant(s) sans nom</b> : ${miss.map(c => `<button type="button" class="vlink" data-vusg="${esc(c)}">${esc(c)}</button>`).join(' ')}. Touche un code pour lui donner son nom.</p>` : '';
  let body;
  if (vParc === 'rg') {
    const R = (S.vregles || []).map((r, i) => Object.assign({ i }, r)), ad = c => c ? `<span class="vrad">${esc(c)}</span>` : '<span class="note">—</span>', ed = isChef();
    const nom = r => r.k === 'reg' ? (avion(r.who.replace(/[^A-Z0-9]/g, '')) || {}).comp || r.who : r.who;
    R.sort((x, y) => nom(x).localeCompare(nom(y)) || (x.k === 'reg') - (y.k === 'reg') || x.who.localeCompare(y.who));
    const row = r => `<tr${ed ? ` data-vrg="${r.i}"` : ''}><td><b>${esc(r.who)}</b> <span class="note">${r.k === 'reg' ? 'cet avion' : esc(S.usagers[r.who] || '')}</span></td><td>${r.k === 'reg' ? esc(r.who) : r.jet ? 'Jets' : 'Tous'}</td>`;
    const tri = `<div class="vchips"><button type="button" class="vchip" aria-pressed="${vRgTri !== 'mv'}" data-vrgtri="ex">Par exploitant</button><button type="button" class="vchip" aria-pressed="${vRgTri === 'mv'}" data-vrgtri="mv">Par mouvement</button></div>`;
    let tab;
    if (vRgTri === 'mv') {
      const MV = [['Arrivées : vient de', r => r.a ? ad(r.a) : ''], ['Départs : repart vers', r => r.d ? ad(r.d) : ''], ['Transits : de / vers', r => r.ti || r.to ? ad(r.ti) + ' / ' + ad(r.to) : ''], ['Temps au sol au moins', r => r.sol ? esc(String(r.sol).replace('.', ',')) + ' h' : ''], ['Après une arrivée', r => r.apres === 'L' ? 'Vol local' : '']];
      tab = MV.map(([t, f]) => { const l = R.filter(f); return `<h3 class="vrgh">${t} <span class="note">${l.length}</span></h3><div class="vplist"><table class="vptab"><thead><tr><th>Pour</th><th>Avions</th><th>Règle</th></tr></thead><tbody>${l.map(r => row(r) + `<td>${f(r)}</td></tr>`).join('') || '<tr><td colspan="3" class="note">Aucune règle.</td></tr>'}</tbody></table></div>`; }).join('');
    } else tab = `<div class="vplist"><table class="vptab"><thead><tr><th>Pour</th><th>Avions</th><th>Arrivée : vient de</th><th>Départ : repart vers</th><th>Transit : de / vers</th><th>Au sol au moins</th><th>Après une arrivée</th></tr></thead><tbody>${R.map(r => row(r) + `<td>${ad(r.a)}</td><td>${ad(r.d)}</td><td>${r.ti || r.to ? ad(r.ti) + ' / ' + ad(r.to) : ad('')}</td><td>${r.sol ? esc(String(r.sol).replace('.', ',')) + ' h' : '<span class="note">—</span>'}</td><td>${r.apres === 'L' ? 'Vol local' : '<span class="note">Départ</span>'}</td></tr>`).join('') || '<tr><td colspan="7" class="note">Aucune règle pour l\'instant.</td></tr>'}</tbody></table></div>`;
    body = `<p class="vcount">Pré-remplissent la provenance et la destination quand on ajoute un vol, toujours modifiables dans le vol. « Au sol au moins » : sur la frise, tant que le départ n'a pas d'heure, la barre dure au moins ce temps après l'arrivée, puis suit l'heure actuelle jusqu'au départ. Une règle sur un avion passe avant une règle d'exploitant. Sans règle, un départ reprend la provenance de l'arrivée du même avion ; sinon la case reste vide, marquée « à renseigner ».${ed ? '' : ' <b>Modifiable par le chef CA, l\'intérim et l\'administrateur.</b>'}</p>
    <div class="vptool">${tri}${ed ? '<button type="button" class="pri" data-vrg="new">+ Ajouter une règle</button><button type="button" data-vrgjet>Types d\'avion comptés comme jets</button>' : ''}</div>${tab}`;
  } else if (vParc === 'av') {
    // avions regroupés par exploitant : une carte par exploitant (types, nature, nombre d'avions), qu'on ouvre pour voir ses avions
    const pq = (vFilt.pq || '').trim().toUpperCase(), pk = vFilt.pk || 'tous', MIL = ['FNY', 'FAF'];
    const kind = (c, L) => MIL.includes(c) ? 'mil' : L.some(([, a]) => +a.com) ? 'com' : 'nc';
    const G = {}; for (const [r, a] of Object.entries(S.avions)) (G[a.comp || '—'] ||= []).push([r, a]);
    let grps = Object.entries(G).map(([c, L]) => ({ c, L: L.sort((x, y) => x[0].localeCompare(y[0])), k: kind(c, L), nom: S.usagers[c] || '' }));
    const nMiss = grps.filter(g => g.c !== '—' && !g.nom).length;
    if (pk !== 'tous') grps = grps.filter(g => pk === 'miss' ? g.c !== '—' && !g.nom : g.k === pk);
    if (pq) grps = grps.map(g => (g.c.includes(pq) || g.nom.toUpperCase().includes(pq)) ? g : Object.assign({}, g, { L: g.L.filter(([r, a]) => r.includes(pq) || (a.typ || '').includes(pq)) })).filter(g => g.L.length);
    grps.sort((x, y) => y.L.length - x.L.length || x.c.localeCompare(y.c));
    const nAv = grps.reduce((t, g) => t + g.L.length, 0), open = c => pq || vParcOpen.has(c);
    const KT = { com: ['com', 'Commercial'], nc: ['nc', 'Non commercial'], mil: ['mil', 'Militaire'] };
    const chip = (k, t, n, cl = '') => `<button type="button" class="vchip ${cl}" aria-pressed="${pk === k}" data-vpk="${k}">${t}${n != null ? ` <span>${n}</span>` : ''}</button>`;
    const card = g => { const T = {}; for (const [, a] of g.L) if (a.typ) T[a.typ] = (T[a.typ] || 0) + 1;
      const ts = Object.entries(T).sort((x, y) => y[1] - x[1]).slice(0, 4).map(([t, n]) => n > 1 ? `${t} ×${n}` : t).join(' · '), o = open(g.c), lim = vParcAll.has(g.c) ? 1e4 : 12;
      return `<section class="vpg${o ? ' open' : ''}"><button type="button" class="vpgh" data-vpgo="${esc(g.c)}" aria-expanded="${o}"><span class="vpgc">${esc(g.c)}</span><span class="vpgn"><b>${esc(g.nom || (g.c === '—' ? 'Sans exploitant' : g.c))}</b><small>${esc(ts)}</small></span><span class="vpgt ${KT[g.k][0]}">${KT[g.k][1]}</span>${g.c !== '—' && !g.nom ? '<span class="vpgt miss">Nom à compléter</span>' : ''}<span class="vpgk">${g.L.length} <small>avion${g.L.length > 1 ? 's' : ''}</small></span><span class="vpgv" aria-hidden="true">${o ? '▾' : '▸'}</span></button>
        ${o ? `<div class="vpga">${g.c !== '—' ? `<button type="button" class="vlink vpgu" data-vusg="${esc(g.c)}">${g.nom ? 'Modifier le nom de l\'exploitant' : 'Donner un nom à ' + esc(g.c)}</button>` : ''}<div class="vpgl">${g.L.slice(0, lim).map(([r, a]) => `<button type="button" class="vpav" data-vav="${esc(r)}"><b>${esc(r)}</b><span>${esc(a.typ || '—')}</span><span class="mut">${esc(vMasse(a.mtow) || '')}</span>${a.fr === 'V' || a.fr === 'I' ? `<i>${a.fr === 'V' ? 'VFR' : 'IFR'}</i>` : ''}</button>`).join('')}</div>${g.L.length > lim ? `<button type="button" class="vlink" data-vpgall="${esc(g.c)}">+ ${g.L.length - lim} autres</button>` : ''}</div>` : ''}</section>`; };
    body = `<div class="vptool"><input id="vpq" type="search" placeholder="Rechercher un avion, un type ou un exploitant" value="${esc(vFilt.pq || '')}"><button type="button" class="pri" data-vavnew>+ Ajouter un avion</button></div>
    <div class="vchips vpk">${chip('tous', 'Tous', nA)}${chip('com', 'Commerciaux')}${chip('nc', 'Non commerciaux')}${chip('mil', 'Militaires')}${nMiss ? chip('miss', 'À compléter', nMiss, 'warn') : ''}</div>
    <p class="vcount">${nAv} avion(s) chez ${grps.length} exploitant(s)${pq ? ' trouvé(s)' : ''}. Touche un exploitant pour voir ses avions, puis un avion pour le modifier : type, masse et exploitant sont repris automatiquement dans les vols.</p>
    ${grps.map(card).join('') || '<p class="empty">Aucun avion trouvé.</p>'}`;
  } else {
    const uq = (vFilt.uq || '').trim().toUpperCase(), cnt = {}; for (const a of Object.values(S.avions)) if (a.comp) cnt[a.comp] = (cnt[a.comp] || 0) + 1;
    const us = Object.entries(S.usagers).filter(([c, n]) => !uq || c.includes(uq) || String(n).toUpperCase().includes(uq)).sort((a, b) => (cnt[b[0]] || 0) - (cnt[a[0]] || 0) || a[0].localeCompare(b[0]));
    body = `<div class="vptool"><input id="vuq" type="search" placeholder="Rechercher : code ou nom" value="${esc(vFilt.uq || '')}"><button type="button" class="pri" data-vusgnew>+ Ajouter un exploitant</button></div>
    <p class="vcount">${us.length} exploitant(s), les plus présents d'abord. Touche une ligne pour corriger le nom.</p>
    <div class="vplist"><table class="vptab"><thead><tr><th>Code</th><th>Nom</th><th>Début du n° de vol</th><th class="r">Avions</th></tr></thead><tbody>${us.slice(0, 300).map(([c, n]) => `<tr data-vusg="${esc(c)}"><td><b>${esc(c)}</b></td><td>${esc(n)}</td><td>${vPrefix(c) ? `<b>${esc(vPrefix(c))}</b><span class="mut">…</span>` : '<span class="mut">immatriculation</span>'}</td><td class="r">${cnt[c] || '<span class="mut">0</span>'}</td></tr>`).join('')}</tbody></table></div>`;
  }
  const imp = isChef() ? `<details class="vimp"><summary>Reprendre les données de STATADS</summary><p class="note">Fichiers du dossier C:\\Statad : <b>vols_${esc(OACI)}.csv</b> (tous les mouvements), <b>Usagers.csv</b> (exploitants), <b>Avions.csv</b> (avions). Refaire l'import ne crée pas de doublon : les mois déjà repris sont remplacés.</p>
    <div class="acts"><label class="btnlike"><input type="file" accept=".csv,.txt" hidden id="vimpcsv">Importer vols_${esc(OACI)}.csv</label><label class="btnlike"><input type="file" accept=".csv,.txt" hidden id="vimpusg">Importer Usagers.csv</label><label class="btnlike"><input type="file" accept=".csv,.txt" hidden id="vimpav">Importer Avions.csv</label></div>
    <p class="note">Déjà repris : ${arch.length ? arch.length + ' mois d\'archives (' + arch[0] + ' à ' + arch.at(-1) + ')' : 'aucune archive'}, ${Object.keys(S.vols).length} jour(s) récents.</p></details>` : '';
  return seg + warn + body + imp;
}
const VPAL = ['#1e4fa3', '#2e7d32', '#e39a00', '#7b3fa0', '#c2185b', '#0f766e', '#9aa3ad'];
function volsCharts(ym, b) {
  // répartition des mouvements par usager (tous types), 6 premiers + autres
  const tot = {}; for (const c of [1, 0]) for (const [u, x] of Object.entries(b.g[c])) tot[u] = (tot[u] || 0) + x.I + x.V;
  const ent = Object.entries(tot).sort((a, b) => b[1] - a[1]), all = ent.reduce((t, x) => t + x[1], 0);
  if (!all) return '';
  const top = ent.slice(0, 6), rest = ent.slice(6).reduce((t, x) => t + x[1], 0); if (rest) top.push(['Autres', rest]);
  let a0 = -Math.PI / 2; const R = 70, cx = 80, cy = 80;
  const arcs = top.map(([u, n], i) => { const a1 = a0 + 2 * Math.PI * n / all, big = a1 - a0 > Math.PI ? 1 : 0, p = top.length === 1 ? `<circle cx="${cx}" cy="${cy}" r="${R}" fill="${VPAL[i]}"/>` : `<path d="M${cx},${cy} L${cx + R * Math.cos(a0)},${cy + R * Math.sin(a0)} A${R},${R} 0 ${big} 1 ${cx + R * Math.cos(a1)},${cy + R * Math.sin(a1)} Z" fill="${VPAL[i % VPAL.length]}" stroke="#fff" stroke-width="1.5"/>`; a0 = a1; return p; }).join('');
  const leg = top.map(([u, n], i) => `<div><i style="background:${VPAL[i % VPAL.length]}"></i>${esc(u)} <b>${n}</b> <span class="note">${Math.round(n / all * 100)} %</span></div>`).join('');
  // évolution : total des mouvements des 12 derniers mois disponibles
  const ms = vMonths().filter(m => m <= ym).slice(0, 12).reverse(), vals = ms.map(m => { const x = bilanOf(m); return x.tc.I + x.tc.V + x.tn.I + x.tn.V; }), mx = Math.max(...vals, 1);
  const W = 30, H = 120, bars = ms.map((m, i) => { const h = Math.round(vals[i] / mx * H); return `<g><rect x="${i * (W + 8)}" y="${H - h + 16}" width="${W}" height="${h}" rx="3" fill="${m === ym ? '#1e4fa3' : '#b9c6dc'}"/><text x="${i * (W + 8) + W / 2}" y="${H - h + 11}" text-anchor="middle" font-size="10" fill="#33465c">${vals[i]}</text><text x="${i * (W + 8) + W / 2}" y="${H + 30}" text-anchor="middle" font-size="10" fill="#5b6675">${new Date(m + '-15').toLocaleDateString('fr-FR', { month: 'short' }).replace('.', '')}</text></g>`; }).join('');
  return `<div class="vcharts"><div class="vchart"><h3>Répartition par usager</h3><div class="vpie"><svg viewBox="0 0 160 160" width="160" height="160" role="img" aria-label="Répartition des mouvements par usager">${arcs}</svg><div class="vleg">${leg}</div></div></div>
    <div class="vchart"><h3>Mouvements par mois</h3><svg viewBox="0 0 ${ms.length * (W + 8)} ${H + 36}" width="100%" height="${H + 36}" role="img" aria-label="Total des mouvements par mois">${bars}</svg></div></div>`;
}
// ---------- saisie d'un mouvement
function volEdit(v, sens, tpl) {
  const isNew = !v, nu = vNowUTC();
  if (tpl && tpl.ctxNew) { const t = tpl; tpl = null; v = null; var ctxT = t; }   // clic droit sur la frise : nouveau vol à l'heure cliquée
  v ||= (typeof ctxT !== 'undefined' && ctxT ? Object.assign({ comp: '', typ: '', mtow: '', fr: 'I', com: 1 }, ctxT, { ctxNew: undefined }) : null) || tpl || { id: uid(), d: vDate || nu.d, sens: sens || 'A', hd: '', ha: '', reg: '', cs: '', comp: '', typ: '', mtow: '', from: '', to: '', fr: 'I', com: 1, tag: 0 };
  const isA = s => s === 'A' || s === 'R';
  if (isNew && !tpl && !ctxT && vDate === todayISO()) { if (isA(v.sens)) v.ha = nu.t; else v.hd = nu.t; }
  const nMv = vRegCount(), regs = Object.keys(S.avions).sort((a, b) => (nMv[b] || 0) - (nMv[a] || 0) || a.localeCompare(b)), oth = isNew ? '' : (isA(v.sens) ? v.from : v.to);
  modal(tpl ? `${tpl.apL ? 'Vol local de' : 'Départ de'} ${esc(tpl.reg || tpl.cs)}` : isNew ? 'Ajouter un vol' : `${v.cs || v.reg}`, `<datalist id="vregs">${regs.map(r => `<option value="${esc(r)}">${esc((S.usagers[S.avions[r].comp] || S.avions[r].comp || '') + ' ' + (S.avions[r].typ || ''))}</option>`).join('')}</datalist>
  ${tpl && tpl.apL ? '<p class="vinfo">Vol local préparé après l\'arrivée (règle de cet avion). S\'il repart directement, ferme cette fenêtre et ajoute son départ.</p>' : tpl ? '<p class="vinfo">Départ préparé à partir de l\'arrivée : vérifie et enregistre. Il reste « prévu » jusqu\'à ce que tu valides l\'heure réelle dans le tableau. Si l\'avion repart un autre jour, ferme simplement cette fenêtre.</p>' : ''}
  <div class="vseg" role="radiogroup" aria-label="Type de vol">${[['A', 'Arrivée'], ['D', 'Départ'], ['L', 'Local'], ['T', 'Transit'], ['H', 'Hors AD']].map(([k, l]) => `<label><input type="radio" name="sens" value="${k}" ${v.sens === k || (k === 'H' && 'SRV'.includes(v.sens)) ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>

  <div class="vmain s-${'SRV'.includes(v.sens) ? 'H' : v.sens}" id="vf_main"><datalist id="vlieux">${Object.entries(vLieux()).map(([c, x]) => `<option value="${esc(c)}">${esc(x.n)}${x.ctr === 1 ? ' · dans la CTR' : x.ctr === 0 ? ' · hors CTR' : ''}</option>`).join('')}</datalist>
    <div class="vrow"><div class="f-reg"><label for="vf_r">Immatriculation</label><input id="vf_r" name="reg" list="vregs" value="${esc(v.reg)}" placeholder="FORVX, ou juste VX" autocomplete="off"><span class="vhint" id="vf_un">${avion(v.reg) ? esc(vFiche(avion(v.reg))) : v.reg ? 'Avion inconnu : indique son type et sa masse' : 'Les 2 dernières lettres suffisent'}</span></div>
    <div class="f-cs"><label for="vf_c">N° de vol</label><input id="vf_c" name="cs" value="${esc(v.cs)}"></div></div>
    <p class="vtk">Trajet <small>(heures UTC)</small></p>
    <div class="vtrk">
    <div class="vend vme"><b class="vme-ad">${esc(OACI)}</b><b class="vend-t t-L">🛫 Décollage · ${esc(OACI)}</b><b class="vend-t t-T">↘ Entrée dans l'espace</b><b class="vend-t t-H">Départ</b><div class="f-d"><label for="vf_d">Date <small>UTC</small></label><input type="date" id="vf_d" name="d" value="${esc(tpl ? tpl.d : isNew ? (vDate === todayISO() ? nu.d : vDate) : v.d)}"></div>
    <div><label for="vf_h" id="vf_hl">${vSpec(v.sens).h} <small>UTC</small></label><div class="vtime"><input id="vf_h" name="h" value="${esc('SRV'.includes(v.sens) ? v.hd : isA(v.sens) ? v.ha : v.hd)}" placeholder="HH:MM" inputmode="numeric"><button type="button" data-vnow="vf_h">Maintenant</button></div></div></div>
    <span class="varr" aria-hidden="true">→</span>
    <div class="vend vfar" id="vf_xw"${vSpec(v.sens).x ? '' : ' hidden'}><label for="vf_x" id="vf_xl">${vSpec(v.sens).x || ''}</label><input id="vf_x" name="ad" value="${esc(v.sens === 'D' ? v.to : v.from)}" placeholder="à renseigner" list="${'SRV'.includes(v.sens) ? 'vlieux' : ''}" autocomplete="off"></div>
    <div id="vf_yw"${vSpec(v.sens).y ? '' : ' hidden'}><label for="vf_y" id="vf_yl">${vSpec(v.sens).y || ''}</label><input id="vf_y" name="ad2" value="${esc('TVSR'.includes(v.sens) ? v.to : '')}" placeholder="à renseigner" list="${'SRV'.includes(v.sens) ? 'vlieux' : ''}" autocomplete="off"></div>
    <div id="vf_h2w"${vSpec(v.sens).h2 ? '' : ' hidden'}><b class="vend-t t-L">🛬 Atterrissage · ${esc(OACI)}</b><b class="vend-t t-T">↗ Sortie de l'espace</b><b class="vend-t t-H">Arrivée</b><div class="f-d2"><label for="vf_d2">Date <small>UTC</small></label><input type="date" id="vf_d2" name="d2" value="${esc(v.da || v.d || '')}"></div><label for="vf_h2" id="vf_h2l">${vSpec(v.sens).h2 || ''} <small>UTC</small></label><div class="vtime"><input id="vf_h2" name="h2" value="${esc('SRV'.includes(v.sens) ? v.ha : isA(v.sens) ? v.hd : v.ha)}" placeholder="HH:MM" inputmode="numeric"><button type="button" data-vnow="vf_h2">Maintenant</button></div></div>
    </div><div class="vdur" id="vf_dur"></div><input type="hidden" name="shipd" id="vf_shipd_v" value="${(v.shipD ?? v.ship) ? 1 : 0}"><input type="hidden" name="shipa" id="vf_shipa_v" value="${(v.shipA ?? v.ship) ? 1 : 0}"><div class="vdet" id="vf_det" hidden></div><span class="vhint" id="vf_utc"></span>
  </div>
  <div class="fg vform vnew" id="vf_new"${v.reg && !avion(v.reg) ? '' : ' hidden'}><p class="vnew-h">Nouvel avion</p><div><label for="vf_t">Type d'avion</label><input id="vf_t" name="typ" value="${esc(v.typ)}" list="vtypes" autocomplete="off" style="text-transform:uppercase" placeholder="ex. AT76"><datalist id="vtypes">${Object.entries(vTypes()).map(([t, x]) => `<option value="${esc(t)}">${x.m ? esc(x.m) + ' t · ' : ''}${x.n} avion${x.n > 1 ? 's' : ''} du parc</option>`).join('')}</datalist></div><div><label for="vf_m">Masse (tonnes)</label><input id="vf_m" name="mtow" value="${esc(v.mtow)}" inputmode="decimal"><p class="note" id="vf_mh"></p></div></div>
  ${isNew && !tpl ? `<label class="fchk vlocopt" id="vf_locw"${v.sens === 'A' ? '' : ' hidden'}><input type="checkbox" name="locs" id="vf_loc"> ✈ Il fera des vols locaux <small>· tu choisis combien après « Enregistrer »</small></label>` : ''}
  <details class="vmore"><summary>Plus de détails <span class="vres" id="vf_res">${esc(vResume(v.comp, v.fr, v.com, v.tag))}</span></summary><div class="fg vform">
    <div><label for="vf_u">Usager</label><input id="vf_u" name="comp" value="${esc(v.comp)}"></div>
    <div><label for="vf_f">Règles</label><select id="vf_f" name="fr">${[['I', 'IFR'], ['V', 'VFR'], ['Y', 'Y'], ['Z', 'Z']].map(([k, l]) => `<option value="${k}" ${v.fr === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    <div><label for="vf_k">Vol</label><select id="vf_k" name="com"><option value="1" ${v.com ? 'selected' : ''}>Commercial</option><option value="0" ${v.com ? '' : 'selected'}>Non commercial</option></select></div>
    <div><label for="vf_g">Tours de piste</label><input id="vf_g" name="tag" type="number" min="0" value="${esc(v.tag || 0)}"></div>
  </div>${v.prev ? '<label class="fchk"><input type="checkbox" name="prev" checked> Encore prévu (pas réalisé)</label>' : ''}</details>`, fd => {
    const T = s => { s = (s || '').trim().replace(/[h.]/, ':'); if (!s) return ''; if (/^\d{3,4}$/.test(s)) s = s.padStart(4, '0').replace(/(\d\d)(\d\d)/, '$1:$2'); return /^([01]\d|2[0-3]):[0-5]\d$/.test(s) ? s : null; };
    let sens = fd.sens || 'A'; h = T(fd.h), h2 = T(fd.h2); if (h === null || h2 === null) return toast('Heure au format HH:MM, par exemple 18:05'), false;
    const reg = (fd.reg || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); if (!reg && !fd.cs.trim()) return toast('Indique l\'immatriculation ou le n° de vol'), false;
    if (sens === 'H') { const dep = (fd.ad || '').toUpperCase().trim(), arr = (fd.ad2 || '').toUpperCase().trim(); if (!dep && !arr) return toast('Indique au moins le lieu de départ ou d\'arrivée'), false;
      const t = vHorsType(dep, arr, { d: fd.shipd === '1', a: fd.shipa === '1' }); if (!t) return toast('Aucun des deux lieux n\'est dans la CTR : vérifie les lieux (c\'est peut-être un transit)'), false; sens = t; fd._hors = 1; }
    const sp = vSpec(sens), ad = sp.xs ? (fd.ad || '').toUpperCase().trim() : vAD(fd.ad), ad2 = sp.ys ? (fd.ad2 || '').toUpperCase().trim() : vAD(fd.ad2), A = sens === 'A' || sens === 'R';
    const n = Object.assign({}, v, { d: fd.d || v.d, sens, reg, cs: (fd.cs || reg).toUpperCase().trim(), comp: (fd.comp || '').toUpperCase().trim(), typ: (avion(reg) || {}).typ || (fd.typ || '').toUpperCase().trim(), mtow: (avion(reg) || {}).mtow || (fd.mtow || '').trim().replace('.', ','),
      fr: vForceI(fd.typ, fd.comp) ? 'I' : fd.fr, com: fd.com === '1' ? 1 : 0, tag: Math.max(0, parseInt(fd.tag) || 0), by: S.user, at: stamp(),
      hd: fd._hors ? h : A ? h2 : h, ha: fd._hors ? h2 : A ? h : h2, from: sens === 'D' || sens === 'L' ? OACI : ad, to: sens === 'A' || sens === 'L' ? OACI : sens === 'D' ? ad : ad2 });   // local = décolle et atterrit sur le terrain ; transit = traverse l'espace sans se poser
    if (!fd.prev) delete n.prev; delete n.apL;
    if (fd._hors) { n.from = (fd.ad || '').toUpperCase().trim(); n.to = (fd.ad2 || '').toUpperCase().trim(); delete n.ship; delete n.shipD; delete n.shipA; if (fd.shipd === '1' && vAD(n.from) === 'SHIP') n.shipD = 1; if (fd.shipa === '1' && vAD(n.to) === 'SHIP') n.shipA = 1; }
    if (sens === 'L' || sens === 'T' || fd._hors) { if (fd.d2 && fd.d2 !== n.d) n.da = fd.d2; else delete n.da; if (h && !h2) { n.prev = 1; n.rd = 1; } else if (h && h2) { delete n.rd; if (vRd(v)) delete n.prev; } }   // arrivée remplie dans la fiche d'un vol en cours : il est réalisé
    else { delete n.da; delete n.rd; }
    // arrivée prévue retardée dans le formulaire : comme au clic droit, le départ prévu du même passage au sol recule d'autant (jamais un départ réel, jamais si l'arrivée avance)
    let spD = null, dmn = 0;
    if (!isNew && v.prev && v.sens === 'A' && n.sens === 'A' && vKey(v) && vKey(n)) { dmn = Math.round((Date.parse(n.d + 'T' + vKey(n) + ':00Z') - Date.parse(v.d + 'T' + vKey(v) + ':00Z')) / 60000);
      if (dmn > 0 && dmn < 1440) { const pr = vPair(v); if (pr && pr.prev && vKey(pr)) spD = pr; } }
    if (!isNew) S.vols[v.d] = (S.vols[v.d] || []).filter(x => x.id !== v.id);
    if (isNew) n.ponct = 1; (S.vols[n.d] ||= []).push(n); if (spD) vShift(spD, dmn); learnAvion(n); save(); render(); toast(fd._hors ? `Enregistré comme ${VSENS[sens].charAt(0).toLowerCase() + VSENS[sens].slice(1)}` : tpl && tpl.apL ? 'Vol local enregistré' : tpl ? 'Départ prévu enregistré' : isNew ? 'Vol enregistré' : spD ? `Vol modifié · départ ${spD.cs || ''} décalé de ${dmn} min, prévu à ${vKey(spD)} UTC` : 'Vol modifié');
    // arrivée ponctuelle : on propose tout de suite son départ, pré-rempli
    if (isNew && !tpl && sens === 'A' && fd.locs) setTimeout(() => vLocCount(n), 350);
    else if (isNew && !tpl && sens === 'A') setTimeout(() => volEdit(null, 'D', { id: uid(), d: n.d, jour: vJour(n), sens: 'D', hd: '', ha: '', reg: n.reg, cs: n.cs, comp: n.comp, typ: n.typ, mtow: n.mtow, from: OACI, to: n.from, fr: n.fr, com: n.com, tag: 0, prev: 1 }), 350);
  }, isNew ? '' : `<button type="button" class="danger" data-vdel="${v.d}|${v.id}">Supprimer</button>`, 'Enregistrer');
  vUtcHint(); vSaveLabel(v.sens); vLocalCalc(); vHorsCalc();
  { const x = document.getElementById('vf_x'); if (x && tpl && x.value) { x.dataset.auto = 1; x.dataset.why = 'Repris de l\'arrivée (venait de ' + x.value + ') · modifiable'; } vTerrainAuto(); }
  // modification d'un vol : curseur sur l'heure du mouvement, tout sélectionné pour la retaper d'un coup
  if (!isNew) setTimeout(() => { const i = document.getElementById(vHors(v) && vEnVol(v) ? (v.to ? 'vf_h2' : 'vf_y') : (v.sens === 'L' || v.sens === 'T') && v.rd ? 'vf_h2' : 'vf_h'); if (i) { i.focus(); i.select(); } }, 30);
  // nouveau vol : le curseur est déjà dans l'immatriculation (sauf vol préparé à partir d'une arrivée : immat déjà remplie, on va à l'heure)
  else setTimeout(() => { const i = document.getElementById(tpl ? 'vf_h' : 'vf_r'); if (i) { i.focus(); if (i.select) i.select(); } }, 30);
}
// vol local : date d'atterrissage automatique (lendemain si l'heure est plus petite) et durée du vol
function vLocalCalc(e) { const mn = document.getElementById('vf_main'); if (!mn || !(mn.classList.contains('s-L') || mn.classList.contains('s-T') || mn.classList.contains('s-H'))) { const du = document.getElementById('vf_dur'); if (du) du.textContent = ''; return; }
  const d = document.getElementById('vf_d'), d2 = document.getElementById('vf_d2'), h = document.getElementById('vf_h'), h2 = document.getElementById('vf_h2'), du = document.getElementById('vf_dur'); if (!d || !d2) return;
  const ok = x => /^([01]\d|2[0-3]):[0-5]\d$/.test(x.value);
  if (e && e.target === d2) d2.dataset.man = 1;
  if (!d2.dataset.man && d.value) d2.value = ok(h) && ok(h2) && h2.value < h.value ? E.addDays(d.value, 1) : d.value;
  if (du) { if (ok(h) && ok(h2) && d.value && d2.value) { const m = Math.round((Date.parse(d2.value + 'T' + h2.value + ':00Z') - Date.parse(d.value + 'T' + h.value + ':00Z')) / 60000); const lab = mn.classList.contains('s-T') ? 'Temps dans l\'espace' : 'Durée du vol'; if (mn.classList.contains('s-H') && !(ok(h) && ok(h2))) { du.innerHTML = ''; return; } du.innerHTML = m >= 0 ? `<span>${lab}</span><b>${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}</b>` : `<span>${lab}</span><b class="late-t">fin avant le début ?</b>`; } else du.innerHTML = mn.classList.contains('s-H') ? (ok(h) && !h2.value ? '<span>Arrivée vide : le vol reste en vol, tout en haut de « À venir »</span>' : '') : `<span>${mn.classList.contains('s-T') ? 'Temps dans l\'espace' : 'Durée du vol'}</span><b>— (${mn.classList.contains('s-T') ? 'sortie' : 'atterrissage'} pas encore saisi${mn.classList.contains('s-T') ? 'e' : ''})</b>`; } }
function vHorsCalc() { const mn = document.getElementById('vf_main'), det = document.getElementById('vf_det'), sw = document.getElementById('vf_shipw'); if (!mn || !det) return;
  vShipQ(mn.classList.contains('s-H')); if (!mn.classList.contains('s-H')) { det.hidden = true; return; }
  const dep = (document.getElementById('vf_x').value || '').toUpperCase().trim(), arr = (document.getElementById('vf_y').value || '').toUpperCase().trim(), L = vLieux(), ship = document.getElementById('vf_ship');
  const t = vHorsType(dep, arr, { d: (document.getElementById('vf_shipd_v') || {}).value === '1', a: (document.getElementById('vf_shipa_v') || {}).value === '1' }), nm = c => c ? `${c}${L[c] ? ' (' + L[c].n + (L[c].ctr === 1 ? ', dans la CTR' : L[c].ctr === 0 ? ', hors CTR' : '') + ')' : ''}` : '—';
  det.hidden = !dep && !arr; det.className = 'vdet' + (t ? '' : ' warn');
  det.innerHTML = t ? `Type détecté : <b>${VSENS[t]}</b> <span>${esc(nm(dep))} → ${esc(nm(arr))}</span>` : `<b>À vérifier</b> <span>aucun des deux lieux n'est dans la CTR</span>`;
  const b = document.querySelector('#dlg .pri'); if (b) b.textContent = t ? 'Enregistrer le ' + VSENS[t].charAt(0).toLowerCase() + VSENS[t].slice(1) : 'Enregistrer'; }
document.addEventListener('input', e => { if (e.target.closest && e.target.closest('#vf_main')) vHorsCalc(); });
document.addEventListener('change', e => { if (e.target.closest && e.target.closest('#dlg')) setTimeout(vHorsCalc, 0); });
document.addEventListener('input', e => { if (e.target.closest && e.target.closest('#vf_main')) vLocalCalc(e); });
document.addEventListener('change', e => { if (e.target.closest && e.target.closest('#dlg')) setTimeout(() => vLocalCalc(e), 0); });
// le sens change les libellés du formulaire
document.addEventListener('change', e => {
  if (!e.target.closest('#dlg') || (e.target.name !== 'sens' && e.target.name !== 'sensx')) return;
  const f = e.target.form, s = (f.querySelector('[name="sens"]:checked') || {}).value, A = s === 'A' || s === 'R';
  ['vf_x', 'vf_y'].forEach(id => { const i = document.getElementById(id); if (i) i.setAttribute('list', s === 'H' ? 'vlieux' : ''); });
  const mn = document.getElementById('vf_main'); if (mn) mn.className = 'vmain s-' + s; vSaveLabel(s);
  const sp = vSpec(s), show = (id, lab, lid) => { const w = document.getElementById(id), l = document.getElementById(lid); if (w) w.hidden = !lab; if (l && lab) l.innerHTML = lab + (lid.startsWith('vf_h') ? ' <small>UTC</small>' : ''); };
  show('vf_xw', sp.x, 'vf_xl'); show('vf_yw', sp.y, 'vf_yl'); show('vf_h2w', sp.h2, 'vf_h2l');
  const hl = document.getElementById('vf_hl'); if (hl) hl.innerHTML = sp.h + ' <small>UTC</small>';
});
// étiquette du jour affiché par rapport à aujourd'hui
function vRelBadge(d) { const n = Math.round((Date.parse(d + 'T12:00:00Z') - Date.parse(todayISO() + 'T12:00:00Z')) / 86400000);
  const [c, t] = n === 0 ? ['td', 'Aujourd\'hui'] : n === 1 ? ['tm', 'Demain'] : n === -1 ? ['yd', 'Hier'] : n > 1 ? ['tm', 'Dans ' + n + ' jours'] : ['yd', 'Il y a ' + -n + ' jours']; return `<span class="vrel vrel-${c}">${t}</span>`; }
// lieux des vols hors aérodrome (hélisurfaces…) : dans la CTR ou non ; liste par aérodrome, réglable dans Réglages (S.lieux)
const LIEUX0 = { NTTB: 'NTHB;DZ de Pago;oui\nNTBR;Saint-Régis;oui\nNTBF;Four Seasons;oui\nNTBP;Pearl Beach Bora Bora;oui\nNTBH;Conrad;oui\nNTBM;Westin;oui\nNTBI;Thalasso;oui\nPOTI;DZ mont Popoti;oui\nNTTU;Tupai;oui\nNTBT;Le Taha\'a Pearl Beach;non\nNTBV;Vahine Island Taha\'a;non\nNTHA;Autre hélisurface de Taha\'a;non\nNTTN;Motu Nao Nao Raiatea;non\nNTBS;Stade de Maupiti;non\nSHIP;Navire avec hélisurface;?' };
function vLieux() { const txt = S.lieux != null ? S.lieux : (LIEUX0[OACI] || ''), m = {};
  for (const l of txt.split('\n')) { const [c, n, k] = l.split(';').map(x => (x || '').trim()); if (c) m[c.toUpperCase()] = { n: n || '', ctr: /^o/i.test(k || '') ? 1 : /^n/i.test(k || '') ? 0 : null }; } return m; }
// type d'un vol hors AD d'après ses lieux : S départ hors AD, R arrivée hors AD, V vol hors AD ; null = à vérifier
function vHorsType(dep, arr, ship) { const L = vLieux(), inC = c => { if (!c) return false; const x = L[c]; if (!x) return c === OACI ? false : false; return x.ctr == null ? !!ship : !!x.ctr; };
  if (ship && typeof ship === 'object') { const sd = ship.d, sa = ship.a; ship = sd; const a0 = inC(dep); ship = sa; const b0 = inC(arr); return a0 && b0 ? 'V' : a0 ? 'S' : b0 ? 'R' : null; }
  const a = inC(dep), b = inC(arr); return a && b ? 'V' : a ? 'S' : b ? 'R' : null; }
// début du n° de vol par exploitant (paramétrable dans Avions et exploitants) ; vide = l'immatriculation sert de n° de vol
const VPREF0 = { VTA: 'VT', NTR: 'NTR', TOA: 'TOA', RHL: 'RHL' };
const vPrefix = c => { const m = Object.assign({}, VPREF0, S.vprefix || {}); return (c && m[c]) || ''; };
// types d'avion connus du parc, avec la masse la plus courante pour ce type
function vTypes() { const T = {}; for (const a of Object.values(S.avions || {})) { const t = (a.typ || '').toUpperCase().trim(); if (!t) continue; const x = T[t] ||= { n: 0, ms: {} }; x.n++; if (a.mtow) x.ms[a.mtow] = (x.ms[a.mtow] || 0) + 1; }
  for (const x of Object.values(T)) x.m = Object.entries(x.ms).sort((a, b) => b[1] - a[1])[0]?.[0] || ''; return Object.keys(T).sort().reduce((o, t) => (o[t] = T[t], o), {}); }
document.addEventListener('input', e => { if (e.target.id !== 'vf_t') return; const m = document.getElementById('vf_m'), h = document.getElementById('vf_mh'), x = vTypes()[e.target.value.toUpperCase().trim()];
  if (!m) return; if (x && x.m && (!m.value || m.dataset.auto)) { m.value = x.m; m.dataset.auto = 1; if (h) h.textContent = `Masse habituelle des ${e.target.value.toUpperCase().trim()} du parc, modifiable`; }
  else if (m.dataset.auto && !x) { m.value = ''; delete m.dataset.auto; if (h) h.textContent = ''; } });
document.addEventListener('input', e => { if (e.target.id === 'vf_m') { delete e.target.dataset.auto; const h = document.getElementById('vf_mh'); if (h) h.textContent = ''; } });
// immatriculation saisie (ou 2 dernières lettres) → complète le reste comme STATADS
document.addEventListener('input', e => { if (e.target.id !== 'vf_r') return; const r = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''), nw = document.getElementById('vf_new'); if (nw && r.length >= 5) nw.hidden = !!avion(r); else if (nw && !r) nw.hidden = true; });
document.addEventListener('change', e => {
  if (e.target.id !== 'vf_r') return; const f = e.target.form; let r = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (r.length <= 3 && r) { const n = vRegCount(), m = Object.keys(S.avions).filter(x => x.endsWith(r) || x.slice(3).includes(r)).sort((a, b) => (b.endsWith(r) - a.endsWith(r)) || (n[b] || 0) - (n[a] || 0)); if (m.length) r = m[0]; }   // plusieurs avions possibles : celui qui a le plus de mouvements ici
  e.target.value = r; const a = avion(r), nw = document.getElementById('vf_new'), un0 = document.getElementById('vf_un');
  if (nw) nw.hidden = !!a || !r; if (!a) { const c0 = f.querySelector('[name="cs"]'); if (c0 && !c0.value && r.length >= 5) c0.value = r; if (un0) un0.textContent = r ? 'Avion inconnu : indique son type et sa masse' : 'Les 2 dernières lettres suffisent'; return; }
  const set = (n, val) => { const i = f.querySelector(`[name="${n}"]`); if (i && val != null && val !== '') i.value = val; };
  set('comp', a.comp); set('fr', a.fr); set('com', a.com ? '1' : '0');
  const cs = f.querySelector('[name="cs"]'); if (cs && !cs.value) cs.value = vPrefix(a.comp) || r;
  if (un0) un0.textContent = vFiche(a);
});
document.addEventListener('change', e => {
  if (e.target.id === 'vmonth') { vMonth = e.target.value; vPage = 0; return render(); }
  if (e.target.id === 'vfs') { vFilt.sens = e.target.value; return render(); }
  if (e.target.id === 'vfc') { vFilt.com = e.target.value; return render(); }
  if (e.target.id === 'vfq') { vFilt.q = e.target.value; vPage = 0; return render(); }
  if (e.target.id === 'vpq') { vFilt.pq = e.target.value; return render(); }
  if (e.target.id === 'vuq') { vFilt.uq = e.target.value; return render(); }
  if (e.target.id === 'vpick' && /^\d{4}-\d\d-\d\d$/.test(e.target.value)) { vDate = e.target.value; return render(); }
  if (e.target.id === 'vprogf') return volsImportDocs([...e.target.files]);
  if (e.target.id === 'vimpcsv' && e.target.files[0]) return volsImportDocs([...e.target.files]);
  if (e.target.id === 'vimpav' && e.target.files[0]) return e.target.files[0].arrayBuffer().then(b => { const t = new TextDecoder('windows-1252').decode(b); let n = 0;
    for (const l of t.split(/\r?\n/)) { const c = l.split(';').map(x => x.trim()); if (c.length < 5 || !c[0]) continue; const a = S.avions[c[0].toUpperCase()] ||= {}; if (c[1]) a.comp = c[1]; if (c[2]) a.typ = c[2]; if (c[3]) a.mtow = c[3].includes('.') ? String(parseFloat(c[3])).replace('.', ',') : c[3]; a.com = c[4] === '1' ? 1 : 0; n++; }
    save(); render(); toast(n + ' aéronefs importés'); });
  if (e.target.id === 'vimpusg' && e.target.files[0]) return e.target.files[0].arrayBuffer().then(b => { const t = new TextDecoder('windows-1252').decode(b); let n = 0;
    for (const l of t.split(/\r?\n/)) { const [c, ...nm] = l.split(';'); if (c && c.trim() && nm.join(';').trim()) { S.usagers[c.trim()] = nm.join(';').trim(); n++; } } save(); render(); toast(n + ' usagers importés'); });
});
let vTout = false;   // liste « À venir » étendue
document.addEventListener('click', e => { if (e.target.closest('[data-vtout]')) { vTout = !vTout; render(); } });
document.addEventListener('click', e => {
  const go = e.target.closest('[data-vgo]'); if (go) { if (!document.getElementById('vr_' + go.dataset.vgo) && !vTout) { vTout = true; render(); } const r = document.getElementById('vr_' + go.dataset.vgo); if (r) { r.scrollIntoView({ block: 'center', behavior: 'smooth' }); r.classList.add('flash'); setTimeout(() => r.classList.remove('flash'), 1600); } return; }
  // Maintenant : enregistre directement l'heure UTC actuelle comme heure réelle
  const fl = e.target.closest('[data-vfill]'); if (fl) { const f = fl.closest('[data-vreal]'); if (f) { const [d, id] = f.dataset.vreal.split('|'); volsSetReal(d, id, ''); } return; }
  if (e.target.closest('.fc-real')) return;
  const fp = e.target.closest('[data-vfzp]'); if (fp) { vFzPoste = fp.dataset.vfzp === '1'; return render(); }
  const sh = e.target.closest('[data-vshow]'); if (sh) { vShow = sh.dataset.vshow; return render(); }
  const t = e.target.closest('[data-vtab]'); if (t) { vTab = t.dataset.vtab; return render(); }
  const so = e.target.closest('[data-vsort]'); if (so) { const k = so.dataset.vsort; vSort = { k, asc: vSort.k === k ? !vSort.asc : true }; vPage = 0; return render(); }
  const pg = e.target.closest('[data-vpg]'); if (pg) { vPage = Math.max(0, vPage + +pg.dataset.vpg); return render(); }
  const vm = e.target.closest('[data-vmode]'); if (vm) { vMode = vm.dataset.vmode; return render(); }
  const gd = e.target.closest('[data-vgoday]'); if (gd) { vDate = gd.dataset.vgoday; return render(); }
  if (e.target.closest('[data-vcalp]')) { const p = document.getElementById('vpick'); if (p) { try { p.showPicker(); } catch (err) { p.focus(); p.click(); } } return; }
  const nd = e.target.closest('[data-vd]'); if (nd) { vDate = nd.dataset.vd === '0' ? todayISO() : E.addDays(vDate, +nd.dataset.vd); return render(); }
  const nw = e.target.closest('[data-vnew]'); if (nw) return volEdit(null, nw.dataset.vnew || 'A');
  const ok = e.target.closest('[data-vok]'); if (ok) { e.stopPropagation(); const [d, id] = ok.dataset.vok.split('|'), v = (S.vols[d] || []).find(x => x.id === id); if (!v) return; const nu = vNowUTC();
    if (v.sens === 'A' || v.sens === 'R') v.ha = nu.t; else v.hd = nu.t; delete v.prev; v.by = S.user; v.at = stamp();
    if (nu.d !== d) { S.vols[d] = S.vols[d].filter(x => x !== v); v.d = nu.d; (S.vols[nu.d] ||= []).push(v); }
    learnAvion(v); save(); render(); return toast(`${v.cs || v.reg} : ${v.sens === 'A' ? 'arrivé' : 'parti'} à ${nu.t} UTC`); }
  const ed = e.target.closest('[data-vedit]'); if (ed) { const [d, id] = ed.dataset.vedit.split('|'), v = (S.vols[d] || []).find(x => x.id === id); if (v) volEdit(v); return; }
  const dl = e.target.closest('[data-vdel]'); if (dl) { const [d, id] = dl.dataset.vdel.split('|'); return ask('Supprimer ce mouvement ?', 'Il disparaît aussi des statistiques.', 'Supprimer', () => { const v = (S.vols[d] || []).find(x => x.id === id); S.vols[d] = (S.vols[d] || []).filter(x => x.id !== id); if (!S.vols[d].length) delete S.vols[d]; const lot = v ? vTrash([v]) : null; save(); close(); render(); if (lot) vUndoToast(`${v.cs || v.reg} supprimé`, lot); }); }
  const vn = e.target.closest('[data-vnow]'); if (vn) { const i = document.getElementById(vn.dataset.vnow); if (i) i.value = vNowUTC().t; return; }
  if (e.target.closest('[data-vprog]')) { let i = document.getElementById('vprogf'); if (!i) { i = document.createElement('input'); i.type = 'file'; i.id = 'vprogf'; i.accept = '.pdf,.csv,.xlsx,.doc,.docx,.htm,.html,.mht,.mhtml'; i.multiple = true; i.hidden = true; document.body.append(i); } i.value = ''; return i.click(); }
  if (e.target.closest('[data-vcopy]')) return vCopyModal();
  if (e.target.closest('[data-vexp]')) { const q = vFilt.q.trim().toUpperCase(), L = volsOfMonth(vMonth).filter(v => (!vFilt.sens || v.sens === vFilt.sens) && (vFilt.com === '' || String(v.com ? 1 : 0) === vFilt.com) && (!q || [v.reg, v.cs, v.comp, v.typ, v.from, v.to].some(x => (x || '').toUpperCase().includes(q)))); return volsDownload(L, `vols_${OACI}_${vMonth}.csv`); }
  if (e.target.closest('[data-vbcsv]')) return volsDownload(volsOfMonth(vMonth), `vols_${OACI}_${vMonth}.csv`);
  if (e.target.closest('[data-vbprint]')) return volsBilanPrint(vMonth);
  if (e.target.closest('[data-vbmail]')) { const b = bilanOf(vMonth), mn = new Date(vMonth + '-15').toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
    const txt = `Bonjour,\n\nVeuillez trouver ci-joint le bilan statistique des mouvements de l'aérodrome de ${SITE.nom} (${OACI}) pour ${mn}.\n\nCommerciaux sur A/D : ${b.tc.I} IFR, ${b.tc.V} VFR (total ${b.tc.I + b.tc.V}).\nNon commerciaux sur A/D : ${b.tn.I} IFR, ${b.tn.V} VFR (total ${b.tn.I + b.tn.V}).\nTotal général des mouvements : ${b.tc.I + b.tc.V + b.tn.I + b.tn.V}.\n`;
    const done = () => toast('Texte du mail copié'); try { navigator.clipboard.writeText(txt).then(done, () => modal('Mail', `<textarea style="width:100%;min-height:220px">${esc(txt)}</textarea>`, null)); } catch (err) { modal('Mail', `<textarea style="width:100%;min-height:220px">${esc(txt)}</textarea>`, null); } return; }
  if (e.target.closest('[data-vbsent]')) { S.sent ||= {}; S.sent[vMonth] ||= {}; if (S.sent[vMonth].stat) delete S.sent[vMonth].stat; else S.sent[vMonth].stat = todayISO(); save(); return render(); }
  const pgo = e.target.closest('[data-vpgo]'); if (pgo) { const c = pgo.dataset.vpgo; vParcOpen.has(c) ? vParcOpen.delete(c) : vParcOpen.add(c); return render(); }
  const ga = e.target.closest('[data-vpgall]'); if (ga) { vParcAll.add(ga.dataset.vpgall); return render(); }
  const vpk = e.target.closest('[data-vpk]'); if (vpk) { vFilt.pk = vpk.dataset.vpk; return render(); }
  const av = e.target.closest('[data-vav]'); if (av) { const r = av.dataset.vav, a = S.avions[r] || {};
    return modal('Avion ' + r, `<datalist id="vusgs">${Object.entries(S.usagers).map(([c, n]) => `<option value="${esc(c)}">${esc(n)}</option>`).join('')}</datalist><div class="fg"><div><label for="va_u">Exploitant (code)</label><input id="va_u" name="comp" list="vusgs" value="${esc(a.comp || '')}" autocomplete="off"></div><div><label for="va_t">Type</label><input id="va_t" name="typ" value="${esc(a.typ || '')}"></div><div><label for="va_m">Masse maximale (tonnes)</label><input id="va_m" name="mtow" value="${esc(a.mtow || '')}"></div><div><label for="va_f">Règles de vol habituelles</label><select id="va_f" name="fr">${[['I', 'IFR'], ['V', 'VFR']].map(([k, l]) => `<option value="${k}" ${a.fr === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div><div><label for="va_c">Vols commerciaux</label><select id="va_c" name="com"><option value="1" ${a.com ? 'selected' : ''}>Oui</option><option value="0" ${a.com ? '' : 'selected'}>Non</option></select></div></div>`,
      fd => { S.avions[r] = { comp: fd.comp.toUpperCase().trim(), typ: fd.typ.toUpperCase().trim(), mtow: fd.mtow.trim(), fr: fd.fr, com: fd.com === '1' ? 1 : 0 }; save(); render(); }, `<button type="button" class="danger" data-vavdel="${esc(r)}">Retirer l'avion</button>`); }
  const pp = e.target.closest('[data-vparc]'); if (pp) { vParc = pp.dataset.vparc; return render(); }
  if (e.target.closest('[data-vusgnew]')) return modal('Nouvel exploitant', `<div class="fg"><div><label for="vu_c">Code (3 lettres)</label><input id="vu_c" name="c" maxlength="4" style="text-transform:uppercase"></div><div><label for="vu_nn">Nom</label><input id="vu_nn" name="n"></div></div>`, fd => { const c = (fd.c || '').toUpperCase().trim(); if (!c || !fd.n.trim()) return toast('Indique le code et le nom'), false; S.usagers[c] = fd.n.trim(); save(); render(); toast('Exploitant ' + c + ' ajouté'); }, '', 'Ajouter');
  const us = e.target.closest('[data-vusg]'); if (us) { const c = us.dataset.vusg; return modal('Exploitant ' + c, `<div class="fg"><div><label for="vu_n">Nom de l'exploitant</label><input id="vu_n" name="n" value="${esc(S.usagers[c] || '')}"></div><div><label for="vu_p">Début du n° de vol</label><input id="vu_p" name="p" value="${esc(vPrefix(c))}" placeholder="vide = immatriculation" style="text-transform:uppercase"><p class="note">Ex. VT pour Air Tahiti : le n° de vol est pré-rempli « VT » et tu complètes. Vide : l'immatriculation sert de n° de vol.</p></div></div>`, fd => { if (fd.n.trim()) S.usagers[c] = fd.n.trim().toUpperCase(); else delete S.usagers[c]; S.vprefix = Object.assign({}, VPREF0, S.vprefix || {}); S.vprefix[c] = (fd.p || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); save(); render(); }); }
  if (e.target.closest('[data-vavnew]')) return modal('Nouvel aéronef', `<div><label for="vn_r">Immatriculation</label><input id="vn_r" name="r" style="text-transform:uppercase"></div>`, fd => { const r = fd.r.toUpperCase().replace(/[^A-Z0-9]/g, ''); if (!r) return toast('Immatriculation requise'), false; S.avions[r] ||= { com: 0 }; vFilt.pq = r; save(); render(); });
  const avd = e.target.closest('[data-vavdel]'); if (avd) { delete S.avions[avd.dataset.vavdel]; save(); close(); return render(); }
});
// ---------- recopie J-7 : Air Tahiti et/ou Air Moana (les deux cochées par défaut), liste colorée avant d'ajouter
const VCIES = [['VTA', 'Air Tahiti', /^VT\d/], ['NTR', 'Air Moana', /^NTR\d/]];
const vCie = v => (VCIES.find(([c, , re]) => re.test(v.cs || '')) || VCIES.find(([c]) => c === v.comp) || [])[0];
let vCopyOn = null;
function vCopyCands() { const from = E.addDays(vDate, -7), have = volsOfDay(vDate);
  return volsOfDay(from).filter(v => 'AD'.includes(v.sens) && vCie(v) && !have.some(h => h.cs === v.cs && h.sens === v.sens)).sort((x, y) => vAt(x) - vAt(y)); }
function vCopyModal() {
  vCopyOn ||= new Set(VCIES.map(c => c[0])); const from = E.addDays(vDate, -7), all = vCopyCands(), L = all.filter(v => vCopyOn.has(vCie(v)));
  const jl = d => new Date(d + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  const chips = VCIES.map(([c, n]) => { const k = all.filter(v => vCie(v) === c).length; return `<button type="button" class="vcie${vCopyOn.has(c) && k ? ' on' : ''}" data-vcie="${c}"${k ? '' : ' disabled'}>${vCopyOn.has(c) && k ? '✓ ' : ''}${n} <span>${k}</span></button>`; }).join('');
  modal('Recopier les vols de J-7', `<p>Vols du <b>${jl(from)}</b> recopiés comme <b>prévus</b> pour le <b>${jl(vDate)}</b>, aux mêmes heures. Les vols déjà présents ce jour sont ignorés.</p>
    <p class="vcl">Compagnies à compléter <span class="note">(touche pour retirer)</span></p><div class="vcies">${chips}</div>
    ${L.length ? `<div class="scroll" style="max-height:300px"><table class="vft vcopyt"><tbody>${L.map(v => { const k = v.sens === 'A' ? 'arr' : 'dep'; return `<tr class="${k} todo"><td class="c-ty"><span class="vk ${k}">${v.sens === 'A' ? 'Arrivée' : 'Départ'}</span></td><td class="c-vol"><b>${esc(v.cs)}</b></td><td class="c-av">${esc(v.reg)}</td><td class="c-tr"><span class="tjg"><span class="tj-t">${v.sens === 'D' ? v.hp || v.hd : ''}</span><span class="tj-ad${v.sens === 'D' ? ' me' : ''}">${esc(v.sens === 'A' ? vAD(v.from) : OACI)}</span><span class="tj-ar">→</span><span class="tj-ad${v.sens === 'A' ? ' me' : ''}">${esc(v.sens === 'A' ? OACI : vAD(v.to))}</span><span class="tj-t">${v.sens === 'A' ? v.hp || v.ha : ''}</span></span></td></tr>`; }).join('')}</tbody></table></div>` : `<p class="note">${all.length ? 'Aucune compagnie choisie.' : 'Aucun vol Air Tahiti ou Air Moana à recopier depuis ce jour-là.'}</p>`}
    <p class="note">À utiliser seulement si tu n'as pas reçu le programme de la compagnie.</p>`, L.length ? () => {
      for (const v of L) { const d = E.addDays(v.d, 7), c = Object.assign({}, v, { id: uid(), d, prev: 1, hp: v.hp || vKey(v), src: 'copie', by: S.user, at: stamp() }); if (v.hp) { if (v.sens === 'A') c.ha = v.hp; else c.hd = v.hp; } (S.vols[d] ||= []).push(c); }
      save(); render(); toast(L.length + ' vol(s) prévus recopiés'); } : null, '', L.length ? `Recopier ${L.length} vol${L.length > 1 ? 's' : ''}` : 'Fermer');
}
document.addEventListener('click', e => { const b = e.target.closest('[data-vcie]'); if (!b) return; e.stopPropagation(); const c = b.dataset.vcie; vCopyOn.has(c) ? vCopyOn.delete(c) : vCopyOn.add(c); vCopyModal(); }, true);
// ---------- strips papier : tout ce qu'il faut recopier, du plus récent au plus ancien (arrivées : bande verte, départs : bande rouge)
let vStripF = 'all';
const vRegFmt = r => (r || '').replace(/^([A-Z])(?=[A-Z]{4}$)/, '$1-');
const vDmy = d => d ? d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(2, 4) : '';
function vStripsHTML() {
  const at = v => Date.parse(v.d + 'T' + ((v.prev ? vKey(v) : v.hp || vKey(v)) || '00:00') + ':00Z'), tm = v => v.prev ? vKey(v) : (v.hp || vKey(v));
  let L = volsOfDay(vDate).filter(v => v.sens === 'A' || v.sens === 'D');
  if (vStripF === 'sel' && vSel) L = L.filter(v => vSel.has(v.id)); else if (vStripF === 'VTA' || vStripF === 'NTR') L = L.filter(v => vCie(v) === vStripF);
  const arr = L.filter(v => v.sens === 'A').sort((a, b) => at(b) - at(a)), dep = L.filter(v => v.sens === 'D').sort((a, b) => at(b) - at(a));
  // arrivée de cet avion juste avant le départ (même rotation)
  const prevArr = v => volsOfDay(vDate).filter(x => x.sens === 'A' && x.reg && x.reg === v.reg && at(x) <= at(v)).sort((a, b) => at(b) - at(a))[0];
  // cases du strip comme sur le papier : arrivée = 2 cases doubles, la case de l'heure, puis des cases doubles ; départ = une grande case double, la case de l'heure, puis des cases doubles
  const strip = (v, A) => { const pa = A ? null : prevArr(v), date = A || !pa || pa.d !== v.d ? vDmy(v.d) : '', dbl = '<div class="sp-c sp-2"><i></i><i></i></div>';
    const id = `<div class="sp-id"><span class="sp-r">${esc(vRegFmt(v.reg))}</span><span class="sp-cs">${esc(v.cs || v.reg)}</span><span class="sp-ad">${esc(vAD(A ? v.from : v.to))}</span></div>`;
    const cells = A ? `${dbl}${dbl}<div class="sp-c sp-2 sp-tw"><i class="sp-t">${tm(v) || ''}</i><i></i></div>${dbl}${dbl}` : `<div class="sp-c sp-2 sp-w"><i></i><i></i></div><div class="sp-c sp-1"><i class="sp-t">${tm(v) || ''}</i></div><div class="sp-c sp-2 sp-w"><i></i><i></i></div>${dbl}`;
    return `<div class="sp ${A ? 'sp-a' : 'sp-d'}"><div class="sp-b">${date ? date.split('/').map(x => `<span>${x}</span>`).join('') : ''}</div>${id}${cells}</div>`; };
  const chip = (k, l, n) => `<button type="button" class="chip${vStripF === k ? ' on' : ''}" data-vstripf="${k}">${l}${n != null ? ' (' + n + ')' : ''}</button>`;
  const all = volsOfDay(vDate).filter(v => v.sens === 'A' || v.sens === 'D');
  return `<div class="sp-f">${chip('all', 'Tous les vols de la journée', all.length)}${vSel && vSel.size ? chip('sel', 'Vols cochés', vSel.size) : ''}${chip('VTA', 'Air Tahiti')}${chip('NTR', 'Air Moana')}</div>
    <div class="sp-pairs"><div class="sp-ph"><p class="sp-h"><i class="sp-dot a"></i>Recto · arrivée</p><p class="sp-h"><i class="sp-dot d"></i>Verso · départ</p></div>${vStripPairs(arr, dep, prevArr, at).map(([a, d]) => `<div class="sp-pair">${a ? strip(a, 1) : '<div class="sp sp-none">pas d\'arrivée ce jour</div>'}${d ? strip(d, 0) : '<div class="sp sp-none">pas de départ ce jour</div>'}</div>`).join('') || '<p class="note">Aucun vol</p>'}</div>
    <p class="note">Une ligne par strip recto verso : l'arrivée et le départ du même avion côte à côte, du plus récent au plus ancien. Heures prévues en UTC. Sur le départ, la date n'est écrite que si elle diffère de l'arrivée.</p>`;
}
// strips recto verso : chaque arrivée avec le départ suivant du même avion
function vStripPairs(arr, dep, prevArr, at) { const used = new Set(), out = [];
  for (const a of arr) { const d = dep.filter(x => !used.has(x) && x.reg && x.reg === a.reg && at(x) >= at(a)).sort((x, y) => at(x) - at(y))[0]; if (d) used.add(d); out.push([a, d || null, at(a)]); }
  for (const d of dep) if (!used.has(d)) out.push([null, d, at(d)]);
  return out.sort((x, y) => y[2] - x[2]); }
const STRIP_CSS_OLD = `.sp-f{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 12px}.sp-cols{display:grid;grid-template-columns:1fr 1fr;gap:18px}.sp-h{font-weight:800;margin:0 0 8px;display:flex;gap:8px;align-items:center}.sp-dot{width:12px;height:12px;border-radius:3px;display:inline-block}.sp-dot.a{background:#2f7d55}.sp-dot.d{background:#b0442f}
.sp{display:grid;grid-template-columns:30px 84px 1fr 64px;background:#fbd9bd;border-radius:4px;margin-bottom:7px;min-height:56px;overflow:hidden;break-inside:avoid;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.sp-b{display:flex;flex-direction:column;justify-content:space-between;align-items:center;color:#fff;font-weight:800;font-size:12px;padding:3px 0}.sp-a .sp-b{background:#2f7d55}.sp-d .sp-b{background:#b0442f}
.sp-r{font-weight:700;font-size:13px;padding:5px 6px;color:#1f2a6b}.sp-m{display:flex;flex-direction:column;justify-content:center;padding:0 8px}.sp-cs{font-size:20px;font-weight:800;color:#1f2a6b}.sp-ad{font-weight:700;color:#1f2a6b;align-self:flex-end;font-size:14px}
.sp-t{display:flex;align-items:center;justify-content:center;font-size:18px;font-weight:800;color:#1f2a6b;border-left:1px solid rgba(0,0,0,.15);font-variant-numeric:tabular-nums}`;
const STRIP_CSS = `.sp-f{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 12px}.sp-cols{display:grid;grid-template-columns:1fr;gap:14px}.sp-h{font-weight:800;margin:0 0 8px;display:flex;gap:8px;align-items:center}.sp-dot{width:12px;height:12px;border-radius:3px;display:inline-block}.sp-dot.a{background:#2f7d55}.sp-dot.d{background:#b0442f}
.sp{display:flex;background:#fbd9bd;border-radius:3px;margin-bottom:7px;height:64px;overflow:hidden;break-inside:avoid;-webkit-print-color-adjust:exact;print-color-adjust:exact;--l:#2f7d55}.sp-d{--l:#b0442f}
.sp-b{flex:0 0 26px;display:flex;flex-direction:column;justify-content:space-between;align-items:center;color:#fff;font-weight:800;font-size:11px;padding:3px 0;background:var(--l)}
.sp-id{flex:0 0 190px;position:relative;border-right:1px solid var(--l)}.sp-r{position:absolute;left:6px;top:3px;font-weight:700;font-size:12px;color:#1f2a6b}.sp-cs{position:absolute;left:34px;top:20px;font-size:20px;font-weight:800;color:#1f2a6b}.sp-ad{position:absolute;right:6px;bottom:3px;font-weight:700;font-size:13px;color:#1f2a6b}
.sp-c{display:flex;flex-direction:column;border-right:1px solid var(--l);flex:0 0 70px}.sp-c i{flex:1;font-style:normal;display:flex;align-items:center;justify-content:center}.sp-2 i:first-child{border-bottom:1px solid var(--l)}.sp-w{flex-basis:150px}.sp-tw{flex-basis:130px}.sp-1{flex-basis:120px}
.sp-t{font-size:17px;font-weight:800;color:#1f2a6b;font-variant-numeric:tabular-nums}.sp-c:last-child{flex:1;border-right:0}
.sp-ph,.sp-pair{display:grid;grid-template-columns:1fr 1fr;gap:12px}.sp-pair{margin-bottom:2px}.sp-none{align-items:center;justify-content:center;color:#a07a62;font-size:12px;background:#f6eadf}
.sp-pair .sp-id{flex-basis:150px}.sp-pair .sp-c{flex-basis:46px}.sp-pair .sp-w{flex-basis:96px}.sp-pair .sp-tw{flex-basis:80px}.sp-pair .sp-1{flex-basis:80px}.sp-pair .sp-cs{font-size:18px;left:24px}`;
function vStripsOpen() { if (!document.getElementById('spcss')) document.head.insertAdjacentHTML('beforeend', `<style id="spcss">${STRIP_CSS}#dlg.dlg-wide{max-width:980px;width:96vw}</style>`);
  const dl = new Date(vDate + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  modal('Strips du ' + dl, `<div id="spbox">${vStripsHTML()}</div>`, null, '', 'Fermer'); const d = document.getElementById('dlg'); if (d) d.classList.add('dlg-wide'); }
document.addEventListener('click', e => {
  if (e.target.closest('[data-vstrips]')) { e.stopPropagation(); if (e.target.closest('.vselt .chip') && vSel && vSel.size) vStripF = 'sel'; else if (vStripF === 'sel') vStripF = 'all'; return vStripsOpen(); }
  const f = e.target.closest('[data-vstripf]'); if (f) { e.stopPropagation(); vStripF = f.dataset.vstripf; const b = document.getElementById('spbox'); if (b) b.innerHTML = vStripsHTML(); return; }
  if (e.target.closest('[data-vstripp]')) { const w = window.open('', '_blank'); if (!w) return toast('Fenêtre bloquée : autorise les fenêtres pour ce site');
    const dl = new Date(vDate + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    w.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Strips ${OACI} ${vDate}</title><style>body{font:13px Arial,sans-serif;margin:12mm}h1{font-size:16px;margin:0 0 8px}.sp-f,.chip{display:none}.note{color:#555;font-size:11px}${STRIP_CSS}</style></head><body><h1>Strips ${esc(OACI)} · ${esc(dl)}</h1>${document.getElementById('spbox').innerHTML}<script>setTimeout(()=>print(),300)<\/script></body></html>`); w.document.close(); }
}, true);
// ---------- sélection de plusieurs vols (pour les supprimer d'un coup)
let vSel = null, vSelDay = null;
document.addEventListener('click', e => {
  if (e.target.closest('[data-vson]')) { if (vSel) vSel = null; else { vSel = new Set(); vSelDay = vDate; } return render(); }
  if (e.target.closest('[data-vsoff]')) { vSel = null; return render(); }
  if (!vSel) return;
  const all = e.target.closest('[data-vsall]'); if (all) { const L = volsOfDay(vDate), k = all.dataset.vsall;
    if (k === 'none') vSel.clear(); else L.filter(v => k === 'all' || (k === 'rec' ? v.src === 'copie' && v.prev : v.prev)).forEach(v => vSel.add(v.id)); return render(); }
  if (e.target.closest('[data-vsdel]')) { e.stopPropagation(); const D = volsOfDay(vDate).filter(v => vSel.has(v.id)); if (!D.length) return;
    return modal(`Supprimer ${D.length} vol${D.length > 1 ? 's' : ''} ?`, `<ul class="vdl">${D.map(v => `<li><b>${esc(v.cs || v.reg)}</b> <span>${v.sens === 'A' ? 'Arrivée' : v.sens === 'D' ? 'Départ' : esc(VSENS[v.sens] || v.sens)}</span> <span class="mut">${vKey(v) || ''} UTC</span></li>`).join('')}</ul><p class="note">Ils disparaissent aussi des statistiques.</p>`, () => {
      for (const v of D) { S.vols[v.d] = (S.vols[v.d] || []).filter(x => x.id !== v.id); if (!S.vols[v.d].length) delete S.vols[v.d]; }
      const lot = vTrash(D); vSel = null; save(); close(); render(); vUndoToast(`${D.length} vol${D.length > 1 ? 's' : ''} supprimé${D.length > 1 ? 's' : ''}`, lot); return false; }, '', 'Supprimer'); }
  const tr = e.target.closest('tr[data-vedit]'); if (tr && !e.target.closest('.fc-real')) { e.stopImmediatePropagation(); e.preventDefault();
    const id = tr.id.slice(3); vSel.has(id) ? vSel.delete(id) : vSel.add(id); render(); }
}, true);
function volsDownload(L, name) {
  const blob = new Blob([L.map(v => VolsProg.toStatadsLine(v)).join('\r\n') + '\r\n'], { type: 'text/csv' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); toast(L.length + ' mouvement(s) exportés');
}
function volsBilanPrint(ym) {
  const b = bilanOf(ym), mn = new Date(ym + '-15').toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }), w = window.open('', '_blank'); if (!w) return toast('Fenêtre bloquée : autorise les fenêtres pour ce site');
  const tbl = (c, t) => `<table><tr><th>${c ? 'Commerciaux' : 'Non commerciaux'} sur A/D</th><th>IFR</th><th>VFR</th></tr>${Object.entries(b.g[c]).map(([u, x]) => `<tr><td>${esc(u)}</td><td>${x.I}</td><td>${x.V}</td></tr>`).join('')}<tr><td><b>Total</b></td><td><b>${t.I}</b></td><td><b>${t.V}</b></td></tr><tr><td>Total ${c ? 'commerciaux' : 'non commerciaux'} sur A/D</td><td colspan="2" style="text-align:center"><b>${t.I + t.V}</b></td></tr></table>`;
  w.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Bilan ${OACI} ${ym}</title><style>body{font:12px Arial,sans-serif;margin:20mm;text-align:center}table{border-collapse:collapse;margin:14px auto;min-width:60%}th,td{border:1px solid #888;padding:4px 10px}th{background:#eee}td:not(:first-child){text-align:center}td:first-child{text-align:left}</style></head><body>
  <h2>Aérodrome de ${esc(SITE.nom)} (${OACI})</h2><h3>Bilan statistique pour ${mn}</h3>${tbl(1, b.tc)}${tbl(0, b.tn)}<p><b>Total général des mouvements : ${b.tc.I + b.tc.V + b.tn.I + b.tn.V}</b></p><script>setTimeout(()=>print(),300)<\/script></body></html>`); w.document.close();
}
// ---------- programme du BRIA (PDF) ou CSV de programme → vols prévus
let pdfReady = null;
// pdf.js 4 (version corrigée de la faille CVE-2024-4367), chargé seulement quand un PDF est ouvert
const loadPdfJs = () => pdfReady ||= import('./lib/pdf.min.mjs?v=' + (window.ORCA_V || 0)).then(m => { m.GlobalWorkerOptions.workerSrc = 'lib/pdf.worker.min.mjs?v=' + (window.ORCA_V || 0); return m; }).catch(e => { pdfReady = null; throw new Error('pdf'); });
// poste de stationnement d'un vol, d'après le dernier planning d'affectation importé (facultatif, ne crée aucun vol)
function posteOf(v) { if (v.poste) return v.poste; const m = (S.postes || {})[vJour(v)]; if (!m) return '';
  const num = (v.cs || '').replace(/^[A-Z]+/, '').replace(/^0+/, ''); return m[v.reg] || m[num] || m[v.cs] || ''; }
// transit et hors aérodrome ne vont pas sur la plateforme
const vSurPlateforme = v => 'ADL'.includes(v.sens);
// ---------- « Importer un document » : un seul bouton, ORCA reconnaît le type de chaque fichier et montre ce qui sera intégré avant de le faire
const vSameMap = (a, b) => JSON.stringify(Object.entries(a || {}).sort()) === JSON.stringify(Object.entries(b || {}).sort());
const vDm = d => d.slice(8, 10) + '/' + d.slice(5, 7);
const vAllD = d => S.vols[d] || [], vAt = x => Date.parse(x.d + 'T' + (vKey(x) || '00:00') + ':00Z');
// même vol = même n° et même sens à moins de 3 h d'écart, en comparant date ET heure
const vNear = (x, v) => x.cs === v.cs && x.sens === v.sens && Math.abs(vAt(x) - vAt(v)) < 3 * 3600000;
const vAround = v => vAllD(v.d).concat(vAllD(E.addDays(v.d, -1)), vAllD(E.addDays(v.d, 1)));
async function vAnalyse(f) {
  const r = { f, name: f.name, kind: null };
  try {
    if (/\.xlsx$/i.test(f.name) && window.readXlsxRich) { const bk = await readXlsxRich(await f.arrayBuffer()); if (vnrIs(bk)) return vVnrRes(r, bk); return r; }
    if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') {
      const lib = await loadPdfJs(), doc = await lib.getDocument({ data: new Uint8Array(await f.arrayBuffer()), isEvalSupported: false }).promise; let items = [], lines = [];
      for (let p = 1; p <= doc.numPages; p++) { const pg = await doc.getPage(p), H = pg.getViewport({ scale: 1 }).height, tc = await pg.getTextContent();
        lines = lines.concat(VolsProg.linesFromItems(tc.items)); items = items.concat(tc.items.filter(i => i.str.trim()).map(i => ({ x: i.transform[4], top: H - i.transform[5] + (p - 1) * 10000, s: i.str }))); }
      const p = VolsProg.parseProgramme(lines, OACI, SITE.utcOff); if (!p.err && p.vols.length) return vProgRes(r, p);
      const q = VolsProg.parsePostes(items); if (!q.err && Object.keys(q.postes).length) return vPostesRes(r, q);
      if (!p.err && p.cie) return vProgRes(r, p);
    } else {
      const txt = new TextDecoder('windows-1252').decode(await f.arrayBuffer()), rows = VolsProg.parseStatads(txt);
      // fichier STATADS anormal (trop de mouvements sur un jour, ou beaucoup de lignes illisibles) : refusé, rien n'est proposé
      if (rows.length) { const perDay = {}; for (const v of rows) perDay[v.d] = (perDay[v.d] || 0) + 1; const maxD = Object.entries(perDay).sort((a, b) => b[1] - a[1])[0];
        if (maxD[1] > 300 || rows.bad > Math.max(20, rows.length / 10)) return Object.assign(r, { readErr: true, why: maxD[1] > 300 ? `${maxD[1]} mouvements le ${vDm(maxD[0])} : nombre anormal, le fichier n'est pas un export STATADS valide.` : `${rows.bad} lignes illisibles sur ${rows.length + rows.bad} : le fichier semble abîmé.` }); }
      if (rows.length) { const ms = [...new Set(rows.map(x => x.d.slice(0, 7)))].sort(); return Object.assign(r, vStatCmp(rows), { kind: 'stat', label: `Fichier des vols STATADS · ${rows.length} mouvements (${vDm(rows.map(x => x.d).sort()[0])}/${ms[0].slice(2, 4)} → ${vDm(rows.map(x => x.d).sort().at(-1))}/${ms.at(-1).slice(2, 4)})`, chef: isChef(), rows }); }
      const q = VolsProg.parseVolsCsv(txt, OACI, SITE.utcOff); if (!q.err) return vProgRes(r, q);
      const p = VolsProg.parseProgramme(txt.split(/\r?\n/).map(l => l.replace(/[;,\t]+/g, ' ')), OACI, SITE.utcOff); if (!p.err && p.vols.length) return vProgRes(r, p);
    }
  } catch (e) { r.readErr = true; }
  return r;
}
function vProgRes(r, p) {
  const found = p.vols.map(v => Object.assign(v, { src: p.cie || r.name })), fresh = [], upd = [], same = [];
  for (const v of found) { const x = vAround(v).find(x => vNear(x, v));
    if (!x) fresh.push(v); else if (x.prev && (x.hd !== v.hd || x.ha !== v.ha || (v.reg && x.reg !== v.reg))) upd.push(Object.assign(v, { _old: { hd: x.hd, ha: x.ha, reg: x.reg } })); else same.push(v); }
  return Object.assign(r, { kind: 'prog', label: `Programme des vols${p.cie ? ' ' + p.cie : ''} du ${vDm(p.date)}`, found, fresh, upd, same });
}
function vPostesRes(r, q) {
  const lim = E.addDays(todayISO(), -60), ds = Object.keys(q.postes).filter(d => d >= lim).sort(), fresh = [], upd = [], same = [];
  for (const d of ds) (!(S.postes || {})[d] ? fresh : vSameMap(S.postes[d], q.postes[d]) ? same : upd).push(d);
  return Object.assign(r, { kind: 'postes', label: `Planning d'affectation des postes · ${vDm(q.days[0])} → ${vDm(q.days.at(-1))}`, postes: q.postes, fresh, upd, same });
}
function vProgApply(r) {
  let n = 0, nu = 0;
  for (const v of r.found) { const x = vAround(v).find(x => vNear(x, v));
    if (!x) { const a = avion(v.reg) || {}; (S.vols[v.d] ||= []).push(vJ({ id: uid(), d: v.d, sens: v.sens, hd: v.hd, ha: v.ha, reg: v.reg, cs: v.cs, comp: v.comp || a.comp || '', typ: v.typ || a.typ || '', mtow: a.mtow || v.mtow || '', note: v.note || '', from: vAD(v.from), to: vAD(v.to), fr: a.fr || 'I', com: a.com == null ? 1 : a.com, tag: 0, prev: 1, hp: v.sens === 'A' ? v.ha : v.hd, src: 'prog', by: S.user, at: stamp() })); n++; }
    else if (x.prev && (x.hd !== v.hd || x.ha !== v.ha || (v.reg && x.reg !== v.reg))) { Object.assign(x, { hd: v.hd, ha: v.ha, hp: v.sens === 'A' ? v.ha : v.hd, src: 'prog' }); if (v.reg) x.reg = v.reg; nu++; } }
  return [n, nu];
}
let vImpRes = [];
// vol prévu correspondant à un vol réel : même n° (VT64 = VT064), même sens, le plus proche à moins de 6 h ; chaque vol prévu ne sert qu'une fois
const vCsN = s => String(s || '').toUpperCase().replace(/\s/g, '').replace(/^([A-Z]+)0+(?=\d)/, '$1');
function vPrevDe(v, pris) { const cs = vCsN(v.cs), t = vAt(v); if (!cs) return null;
  const e = x => Math.abs(vAt(x) - t), x = vAround(v).filter(x => x.prev && !x.rd && x.sens === v.sens && vCsN(x.cs) === cs && e(x) < 6 * 3600000 && !pris.has(x.id)).sort((a, b) => e(a) - e(b))[0];
  if (x) pris.add(x.id); return x || null; }
// fichier STATADS : comparaison avec ORCA, mouvement par mouvement (même jour UTC, même sens, même avion, heure à 15 min près)
function vStatCmp(rows) {
  const byM = {}; for (const v of rows) (byM[v.d.slice(0, 7)] ||= []).push(v);
  const fresh = [], upd = [], dup = [], extra = [], ok = [], months = {}, pris = new Set();
  const k = v => v.d + '|' + v.sens + '|' + String(v.reg || v.cs || '').toUpperCase();
  for (const m of Object.keys(byM).sort()) {
    const pool = {}; for (const v of volsOfMonth(m)) if (!v.prev) (pool[k(v)] ||= []).push(v);
    const near = (x, t) => { const u = vMin(vKey(x)); return t == null || u == null ? true : Math.abs(u - t) <= 15; };
    let add = 0; const left = [];
    for (const v of byM[m]) { if (v.tag === 999) continue; const L = pool[k(v)] || [], t = vMin(vKey(v)), i = L.findIndex(x => near(x, t));
      if (i >= 0) { v._x = L.splice(i, 1)[0].id; ok.push(v); } else left.push(v); }
    // second passage : même vol avec un autre avion (immatriculation changée) → même jour, même sens, même indicatif, même heure
    for (const v of left) { const t = vMin(vKey(v)), cs = String(v.cs || '').toUpperCase(); let hit = null;
      for (const key in pool) { if (!key.startsWith(v.d + '|' + v.sens + '|')) continue; const L = pool[key], i = L.findIndex(x => cs && String(x.cs || '').toUpperCase() === cs && near(x, t)); if (i >= 0) { hit = L.splice(i, 1)[0]; break; } }
      if (hit) { v._x = hit.id; ok.push(v); } else { const p = vPrevDe(v, pris); if (p) { v._old = { hd: p.hd, ha: p.ha, reg: p.reg }; upd.push(v); } else fresh.push(v); add++; } }
    const rest = Object.values(pool).flat(); extra.push(...rest);
    months[m] = { add, extra: rest.length, n: byM[m].length };
  }
  // vols déjà enregistrés dont le vol prévu est resté à côté (en double)
  for (const v of ok) { const p = vPrevDe(v, pris); if (p) { v._old = { hd: p.hd, ha: p.ha, reg: p.reg }; dup.push(v); } }
  return { fresh, upd, dup, same: ok, extra, months };
}
// liste compacte des mouvements d'un programme, pour vérifier avant d'intégrer (date et heures UTC)
function vImpList(r) {
  const L = r.fresh.map(v => ({ v, k: 'n' })).concat(r.upd.map(v => ({ v, k: 'u' }))).concat((r.dup || []).map(v => ({ v, k: 'x' }))).sort((a, b) => (a.v.d + (vKey(a.v) || '')).localeCompare(b.v.d + (vKey(b.v) || '')));
  if (!L.length) return '';
  const row = ({ v, k }) => { const arr = v.sens === 'A' || v.sens === 'R', o = v._old || {}, ok = arr ? o.ha : o.hd;
    return `<tr class="${k}"><td>${esc(vDm(v.d))}</td><td class="t">${k !== 'n' && ok && ok !== vKey(v) ? `<s>${esc(ok)}</s> → ` : ''}<b>${esc(vKey(v) || '')}</b></td><td class="${arr ? 'a' : 'd'}">${arr ? '↓ Arrivée' : '↑ Départ'}</td><td><b>${esc(v.cs || v.reg || '')}</b>${k === 'u' && v.reg && o.reg && o.reg !== v.reg ? ` <span class="note">${esc(o.reg)} → ${esc(v.reg)}</span>` : ''}</td><td>${esc(arr ? (v.from ? 'de ' + vAD(v.from) : '') : (v.to ? 'vers ' + vAD(v.to) : ''))}</td><td class="k">${k === 'x' ? 'double retiré' : k === 'u' ? (r.kind === 'stat' ? 'prévu → réel' : 'mis à jour') : 'nouveau'}</td></tr>`; };
  const head = L.slice(0, 12), rest = L.slice(12);
  return `<table class="imv"><tbody>${head.map(row).join('')}</tbody></table>${rest.length ? `<details class="imvm"><summary>Voir les ${rest.length} autres mouvements</summary><table class="imv"><tbody>${rest.map(row).join('')}</tbody></table></details>` : ''}<p class="note">Dates et heures UTC.</p>`;
}
const vStatN = r => r.fresh.length + r.upd.length + r.dup.length;
const vPl = (n, s, p) => n + ' ' + (n > 1 ? p || s + 's' : s);
function vImpCard(r, i) {
  if (!r.kind) return `<div class="imf ko"><div class="imh"><span class="imb">Non reconnu</span><b>${esc(r.name)}</b></div>
    <p class="imt">${r.readErr ? (r.why ? esc(r.why) : 'Fichier illisible.') : 'Ce type de document n\'est pas encore connu d\'ORCA.'} Rien ne sera intégré.</p>
    <button type="button" class="imsend" data-imsend="${i}">Envoyer le document à l'administrateur</button><p class="note">Il le reçoit en notification, avec le fichier, pour l'ajouter aux documents reconnus.</p></div>`;
  let L = [];
  if (r.kind === 'prog') L = [[r.fresh.length, 'n', vPl(r.fresh.length, 'mouvement nouveau', 'mouvements nouveaux') + ', ajouté' + (r.fresh.length > 1 ? 's' : '') + ' comme prévu' + (r.fresh.length > 1 ? 's' : '')], [r.upd.length, 'u', vPl(r.upd.length, 'mouvement prévu', 'mouvements prévus') + ' mis à jour (heure ou avion changé)'], [r.same.length, 's', vPl(r.same.length, 'mouvement déjà dans ORCA', 'mouvements déjà dans ORCA') + ', ignoré' + (r.same.length > 1 ? 's' : '')]];
  if (r.kind === 'postes') L = [[r.fresh.length, 'n', 'postes de ' + vPl(r.fresh.length, 'jour') + ' pas encore importé' + (r.fresh.length > 1 ? 's' : '') + ` (${r.fresh.map(vDm).join(', ')})`], [r.upd.length, 'u', vPl(r.upd.length, 'jour') + ' où les postes ont changé, mis à jour' + ` (${r.upd.map(vDm).join(', ')})`], [r.same.length, 's', vPl(r.same.length, 'jour') + ' identique' + (r.same.length > 1 ? 's' : '') + ', ignoré' + (r.same.length > 1 ? 's' : '')]];
  if (r.kind === 'stat') { const ms = Object.entries(r.months), up = ms.filter(([, x]) => !x.add && !x.extra).map(([m]) => m), miss = ms.filter(([, x]) => x.add).map(([m]) => m), ex = ms.filter(([, x]) => x.extra).map(([m]) => m), mn = m => ST_MOIS[+m.slice(5) - 1] + ' ' + m.slice(2, 4);
    L = [[up.length, 's', `${vPl(up.length, 'mois', 'mois')} identique${up.length > 1 ? 's' : ''} dans ORCA (${up.map(mn).join(', ')})`], [r.fresh.length, 'n', `${vPl(r.fresh.length, 'mouvement manquant', 'mouvements manquants')} dans ORCA, à ajouter (${miss.map(mn).join(', ')})`],
      [r.upd.length, 'u', `${vPl(r.upd.length, 'vol prévu remplacé', 'vols prévus remplacés')} par le vol réel (heure et avion du fichier)`],
      [r.dup.length, 'u', `${vPl(r.dup.length, 'vol prévu en double', 'vols prévus en double')} avec un vol déjà enregistré : retiré${r.dup.length > 1 ? 's' : ''}`],
      [r.extra.length, 'u', `${vPl(r.extra.length, 'mouvement')} dans ORCA absent${r.extra.length > 1 ? 's' : ''} du fichier (${ex.map(mn).join(', ')}) : gardé${r.extra.length > 1 ? 's' : ''} tel${r.extra.length > 1 ? 's' : ''} quel${r.extra.length > 1 ? 's' : ''}`]];
    if (!r.chef && vStatN(r)) L.push([1, 's', 'réservé au chef CA : rien ne sera intégré']); }
  const sh = L.filter(x => x[0]), nothing = !r.fresh.length && !r.upd.length && !(r.dup || []).length;
  return `<div class="imf ok"><div class="imh"><span class="imb">Reconnu</span><b>${esc(r.name)}</b></div><p class="imt">${esc(r.label)}</p>
    ${(r.warns || []).length ? `<ul class="iml">${r.warns.map(w => `<li class="u">⚠ ${esc(w)}</li>`).join('')}</ul>` : ''}${r.kind === 'prog' && !r.found.length ? `<p class="note">Aucun mouvement pour ${OACI} dans ce programme.</p>` : `<ul class="iml">${sh.map(x => `<li class="${x[1]}">${esc(x[2])}</li>`).join('')}</ul>${r.kind === 'prog' || (r.kind === 'stat' && r.chef) ? vImpList(r) : ''}`}${nothing && (r.kind !== 'prog' || r.found.length) ? '<p class="note">Tout est déjà dans ORCA : rien à intégrer.</p>' : ''}</div>`;
}
async function volsImportDocs(files) {
  if (!files || !files.length) return; toast('Lecture du document…');
  files = await extIntercept(files); if (!files.length) return;   // notifications d'extension d'horaires : page dédiée
  vImpRes = []; for (const f of files) vImpRes.push(await vAnalyse(f));
  const R = vImpRes, nv = R.filter(r => r.kind === 'prog').reduce((s, r) => s + r.fresh.length + r.upd.length, 0), np = R.filter(r => r.kind === 'postes').reduce((s, r) => s + r.fresh.length + r.upd.length, 0), st = R.filter(r => r.kind === 'stat' && r.chef && vStatN(r));
  const what = [nv && vPl(nv, 'mouvement'), np && 'postes de ' + vPl(np, 'jour'), st.length && vPl(st.reduce((t, r) => t + vStatN(r), 0), 'mouvement')].filter(Boolean);
  modal(R.length > 1 ? 'Vérification des documents' : 'Vérification du document', `<div class="imw">${R.map(vImpCard).join('')}</div><p class="note">Seules les informations qui ne sont pas encore dans ORCA sont intégrées. Rien n'est fait avant « Intégrer ».</p>`,
    what.length ? () => { let n = 0, nu = 0, nd = 0;
      for (const r of R) { if (r.kind === 'prog') { const [a, b] = vProgApply(r); n += a; nu += b; }
        if (r.kind === 'postes') { S.postes ||= {}; for (const d of r.fresh.concat(r.upd)) { S.postes[d] = r.postes[d]; nd++; } } }
      const lim = E.addDays(todayISO(), -60); for (const d in S.postes || {}) if (d < lim) delete S.postes[d];
      save(); render(); const msg = [n && vPl(n, 'vol prévu', 'vols prévus') + ' ajouté' + (n > 1 ? 's' : ''), nu && nu + ' mis à jour', nd && 'postes de ' + vPl(nd, 'jour')].filter(Boolean).join(', ');
      if (msg) toast('Intégré : ' + msg); if (st.length) volsStatAdd(st);
    } : null, '', what.length ? 'Intégrer (' + what.join(', ') + ')' : 'Fermer');
}
document.addEventListener('click', async e => { const b = e.target.closest('[data-imsend]'); if (!b) return; const r = vImpRes[+b.dataset.imsend]; if (!r || b.disabled) return;
  if (!window.ORCA || !ORCA.sendFile || !ORCA.online()) return toast('Il faut être connecté à internet pour envoyer le document');
  b.disabled = true; b.textContent = 'Envoi en cours…';
  try { const path = await ORCA.sendFile(r.f); notify('chef', `Document non reconnu à l'import des vols : « ${r.name} ». À ajouter aux documents reconnus.`, 'notifs'); Object.assign(S.notifs.at(-1), { file: path, fname: r.name }); save();
    b.textContent = '✓ Envoyé à l\'administrateur'; b.classList.add('sent'); }
  catch (err) { b.disabled = false; b.textContent = 'Envoyer le document à l\'administrateur'; toast('Envoi impossible (' + (err.message === 'net' ? 'pas de réseau' : err.message) + ')'); } });
// fichier STATADS : ajoute les mouvements absents d'ORCA ; un vol prévu devient le vol réel, un prévu resté en double est retiré (les vols déjà enregistrés ne changent pas)
async function volsStatAdd(st) {
  if (!isChef()) return toast('Réservé au chef CA');
  const t = todayISO(), p = new Date(+t.slice(0, 4), +t.slice(5, 7) - 2, 1), live = p.getFullYear() + '-' + pad(p.getMonth() + 1);
  const add = st.flatMap(r => r.fresh), byM = {}; for (const v of add) (byM[v.d.slice(0, 7)] ||= []).push(v);
  let n = 0, nu = 0, nx = 0; const pris = new Set(), ote = p => { const L = S.vols[p.d], i = L ? L.indexOf(p) : -1; if (i >= 0) L.splice(i, 1); };
  // recherché à nouveau au moment d'intégrer : un collègue a pu valider le vol entre-temps
  for (const v of st.flatMap(r => r.upd)) { const { _old, _x, ...w } = v, p = vPrevDe(v, pris);
    if (vAround(v).some(x => !x.prev && x.sens === v.sens && vCsN(x.cs) === vCsN(v.cs) && Math.abs(vAt(x) - vAt(v)) <= 15 * 60000)) { if (p) { ote(p); nx++; } continue; }
    const x = vJ(Object.assign({ id: uid() }, p || {}, w, { from: vAD(v.from), to: vAD(v.to) }, p ? { hp: p.hp || vKey(p), by: S.user, at: stamp() } : {})); delete x.prev; delete x.rd; if (p) ote(p); (S.vols[x.d] ||= []).push(x); nu++; }
  for (const v of st.flatMap(r => r.dup)) { const x = vAround(v).find(x => x.id === v._x), p = x && !x.prev ? vPrevDe(v, pris) : null; if (!p) continue; x.hp ||= p.hp || vKey(p); if (!x.poste && p.poste) x.poste = p.poste; ote(p); nx++; }
  for (const m of Object.keys(byM).sort()) {
    if (m < live && (window.VOLS_ARCH || {})[m]) {
      if (!window.ORCA || !ORCA.putRef || !ORCA.online()) { toast('Il faut être connecté à internet pour compléter les mois archivés'); continue; }
      try { await ORCA.putRef('ref:volsarch:' + m, window.VOLS_ARCH[m].concat(byM[m].map(v => [v.d, v.hd, v.reg, v.cs, v.comp, v.typ, v.mtow, v.from, v.to, v.ha, vForceI(v.typ, v.comp) ? 'I' : v.fr, v.com, v.tag, v.sens]))); n += byM[m].length; }
      catch (err) { toast('Archives non complétées : il faut un compte chef CA et du réseau'); }
    } else for (const v of byM[m]) { const x = vJ(Object.assign({ id: uid() }, v, { from: vAD(v.from), to: vAD(v.to) })); (S.vols[x.d] ||= []).push(x); n++; }
  }
  for (const v of add) if (v.reg) learnAvion(v);
  save(); render(); toast('Fichier STATADS : ' + ([n && vPl(n, 'mouvement ajouté', 'mouvements ajoutés'), nu && vPl(nu, 'vol prévu remplacé', 'vols prévus remplacés'), nx && vPl(nx, 'double retiré', 'doubles retirés')].filter(Boolean).join(', ') || 'rien à changer'));
}
// à faire : bilan des vols du mois précédent
function volsTodo() { const t = todayISO(), p = new Date(+t.slice(0, 4), +t.slice(5, 7) - 2, 1), ym = p.getFullYear() + '-' + pad(p.getMonth() + 1); return vMonths().includes(ym) && !((S.sent || {})[ym] || {}).stat ? ym : null; }

// ---------- dans le PV : résumé des vols et alerte si un mouvement tombe hors des horaires ATS
function volsPvHint(dt, r) {
  if (dt > todayISO()) return '';
  const L = volsOfDay(dt).filter(v => !v.prev && (v.sens === 'A' || v.sens === 'D') && vKey(v)), P = volsOfDay(dt).filter(v => v.prev).length;
  if (!L.length && !P) return '';
  // minute locale ; un mouvement du lendemain après minuit (MEDEVAC de nuit) compte après 24:00
  const lm = v => { const t = Date.parse(v.d + 'T' + vKey(v) + ':00Z') + SITE.utcOff * 3600000, z = new Date(t).toISOString(); return vMin(z.slice(11, 16)) + (z.slice(0, 10) > dt ? 1440 : 0); };
  const sorted = L.slice().sort((a, b) => lm(a) - lm(b)), first = sorted[0], last = sorted.at(-1), warn = [];
  if (last && r && r.closeInitial != null && lm(last) > r.closeInitial && !r.mainExt && !(r.closeFinal != null && (r.medOrdered || []).length && lm(last) <= r.closeFinal)) warn.push(`${esc(last.cs || last.reg)} ${last.sens === 'A' ? 'arrivé' : 'parti'} à ${F(lm(last))} LT, après la fermeture prévue (${F(r.closeInitial)}) : extension à saisir ?`);
  if (first && r && r.tdsStart != null && lm(first) < r.tdsStart && !r.mainOuv) warn.push(`${esc(first.cs || first.reg)} ${first.sens === 'A' ? 'arrivé' : 'parti'} à ${F(lm(first))} LT, avant l'ouverture prévue (${F(r.tdsStart)}) : ouverture anticipée à saisir ?`);
  return `<div class="pvvols${warn.length ? ' warn' : ''}"><a href="#vols" data-vgo="${dt}">✈ <b>${L.filter(v => v.sens === 'A').length}</b> arrivée(s) · <b>${L.filter(v => v.sens === 'D').length}</b> départ(s)${last ? ` · dernier mouvement ${F(lm(last))} LT` : ''}${P ? ` · <span class="hc-todo">${P} encore prévu(s)</span>` : ''}</a>${warn.map(w => `<div class="pvvw">⚠ ${w} <button type="button" data-a="newext">Saisir</button></div>`).join('')}</div>`;
}
// lien vers une journée (data-vgo = date) ; sur la frise, data-vgo porte l'identifiant d'un vol : on ne touche pas à la date
document.addEventListener('click', e => { const g = e.target.closest('[data-vgo]'); if (g && /^\d{4}-\d\d-\d\d$/.test(g.dataset.vgo)) { vDate = g.dataset.vgo; vTab = 'jour'; } });

// ---------- terrains par défaut : règles par exploitant (option jets) ou par avion, modifiables par le chef CA / intérim / admin (S.vregles)
const VJETS0 = 'GA5C GA6C GA7C GA8C GLAX GL8T C500 C501 C510 C525 C25A C25B C25C C25M C550 C551 C560 C56X C650 C680 C68A C700 C750 E50P E55P E545 E550 E35L E135 FA10 FA20 FA50 FA7X FA8X F900 F2TH GLEX GL5T GL7T GLF4 GLF5 GLF6 G150 G280 LJ35 LJ45 LJ60 LJ75 CL30 CL35 CL60 H25B BE40 PRM1 PC24 HDJT SF50 B737 BBJ A319 A320';
const vIsJet = t => !!t && (S.vjets != null ? S.vjets : VJETS0).toUpperCase().split(/[\s,;]+/).includes(t.toUpperCase().trim());
// IFR obligatoire pour les jets, sauf militaires (Marine nationale FNY, armée de l'air FAF), qui peuvent voler VFR
const VMIL = ['FNY', 'FAF'], vForceI = (typ, comp) => !VMIL.includes(String(comp || '').toUpperCase()) && vIsJet(typ);
function vRegle(reg, comp, typ) { const R = S.vregles || []; reg = (reg || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); comp = (comp || '').toUpperCase().trim();
  return (reg && R.find(r => r.k === 'reg' && r.who.replace(/[^A-Z0-9]/g, '') === reg)) || (comp && R.find(r => r.k !== 'reg' && r.who === comp && (!r.jet || vIsJet(typ)))) || null; }
// remplit la provenance / destination vide d'après la règle ; une case vide est marquée « à renseigner »
function vTerrainAuto() { const mn = document.getElementById('vf_main'), f = mn && mn.closest('form'); if (!f) return;
  const s = (f.querySelector('[name="sens"]:checked') || {}).value || 'A', reg = (document.getElementById('vf_r') || {}).value || '', a = avion(reg.toUpperCase().replace(/[^A-Z0-9]/g, '')) || {};
  const comp = ((document.getElementById('vf_u') || {}).value || a.comp || '').toUpperCase(), typ = a.typ || ((document.getElementById('vf_t') || {}).value || ''), r = vRegle(reg, comp, typ);
  const why = r ? (r.k === 'reg' ? 'Pré-rempli : règle de ' + r.who : 'Pré-rempli : ' + r.who + (r.jet ? ' jet' : '')) + ' · modifiable' : '';
  const put = (id, val) => { const i = document.getElementById(id); if (!i) return; let h = document.getElementById(id + 'h'); if (!h) { i.insertAdjacentHTML('afterend', `<span class="vhint vadh" id="${id}h"></span>`); h = document.getElementById(id + 'h'); }
    if (s === 'H' || s === 'L') { i.classList.remove('vpre', 'vtodo'); h.textContent = ''; return; }
    if (val && (!i.value || i.dataset.auto)) { i.value = val; i.dataset.auto = 1; i.dataset.why = why; }
    else if (i.dataset.auto && !val && !i.dataset.why?.startsWith('Repris')) { i.value = ''; delete i.dataset.auto; delete i.dataset.why; }
    const pre = !!(i.value && i.dataset.auto), todo = !i.value.trim();
    i.classList.toggle('vpre', pre); i.classList.toggle('vtodo', todo); h.className = 'vhint vadh' + (todo ? ' o' : pre ? ' g' : ''); h.textContent = todo ? 'À renseigner : code OACI du terrain' : pre ? (i.dataset.why || '') : ''; };
  put('vf_x', !r ? '' : s === 'A' ? r.a : s === 'D' ? r.d : s === 'T' ? r.ti : ''); put('vf_y', !r || s !== 'T' ? '' : r.to);
  // « Souvent » : les 2 terrains les plus fréquents de cet exploitant (ou de cet avion) dans les vols passés, un clic pour remplir
  const chips = (id, fld) => { const i = document.getElementById(id), h = document.getElementById(id + 'h'); if (!i || !h) return; let c = document.getElementById(id + 's'); if (!c) { h.insertAdjacentHTML('afterend', `<div class="vsouv" id="${id}s"></div>`); c = document.getElementById(id + 's'); }
    if (!fld || s === 'H' || s === 'L') { c.innerHTML = ''; return; } const top = vSouvent(comp, reg, s, fld);
    c.innerHTML = top.length ? '<span>Souvent :</span>' + top.map(t => `<button type="button" data-vsouv="${id}|${esc(t)}" aria-pressed="${i.value.toUpperCase().trim() === t}">${esc(t)}</button>`).join('') : ''; };
  chips('vf_x', s === 'A' || s === 'T' ? 'from' : s === 'D' ? 'to' : ''); chips('vf_y', s === 'T' ? 'to' : '');
  const lw = document.getElementById('vf_locw'), lc = document.getElementById('vf_loc'); if (lw) { lw.hidden = s !== 'A'; if (lc && !lc.dataset.touched) lc.checked = !!(r && r.apres === 'L'); } }
function vSouvent(comp, reg, sens, fld) { const n = {}, rg = (reg || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  for (const d in S.vols) for (const x of S.vols[d]) { if (x.sens !== sens || !(comp ? x.comp === comp : rg && x.reg === rg)) continue; const t = vAD(x[fld]); if (t && t !== OACI) n[t] = (n[t] || 0) + 1; }
  return Object.entries(n).sort((a, b) => b[1] - a[1]).slice(0, 2).map(e => e[0]); }
document.addEventListener('click', e => { const b = e.target.closest('[data-vsouv]'); if (!b) return; const [id, t] = b.dataset.vsouv.split('|'), i = document.getElementById(id); if (!i) return; i.value = t; delete i.dataset.auto; delete i.dataset.why; vTerrainAuto(); vHorsCalc(); });
document.addEventListener('input', e => { if (e.target.id === 'vf_x' || e.target.id === 'vf_y') { delete e.target.dataset.auto; delete e.target.dataset.why; vTerrainAuto(); } else if (e.target.id === 'vf_u' || e.target.id === 'vf_t') vTerrainAuto(); });
document.addEventListener('change', e => { if (e.target.closest && e.target.closest('#dlg') && (e.target.id === 'vf_r' || e.target.name === 'sens')) setTimeout(vTerrainAuto, 0); });
document.addEventListener('click', e => {
  const j = e.target.closest('[data-vrgjet]'); if (j) { if (!isChef()) return toast('Réservé au chef CA, à l\'intérim et à l\'administrateur');
    return modal('Types d\'avion comptés comme jets', `<p class="note">Codes OACI de type, séparés par des espaces. Sert aux règles « jets ».</p><textarea name="j" rows="6" style="width:100%">${esc(S.vjets != null ? S.vjets : VJETS0)}</textarea>`, fd => { S.vjets = (fd.j || '').toUpperCase().replace(/[^A-Z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim(); save(); render(); toast('Liste des jets enregistrée'); }, '', 'Enregistrer'); }
  const t = e.target.closest('[data-vrg]'); if (!t || !document.querySelector('.vparc-seg')) return; if (!isChef()) return toast('Réservé au chef CA, à l\'intérim et à l\'administrateur');
  const i = t.dataset.vrg === 'new' ? -1 : +t.dataset.vrg, r = i >= 0 ? S.vregles[i] : { k: 'comp', who: '', jet: 0, a: '', d: '', ti: '', to: '' };
  const fld = (n, l, v) => `<div><label for="vr_${n}">${l}</label><input id="vr_${n}" name="${n}" value="${esc(v || '')}" style="text-transform:uppercase" autocomplete="off"></div>`;
  modal(i >= 0 ? 'Règle ' + r.who : 'Nouvelle règle', `<div class="fg"><div><label for="vr_k">La règle porte sur</label><select id="vr_k" name="k"><option value="comp"${r.k !== 'reg' ? ' selected' : ''}>Un exploitant (code)</option><option value="reg"${r.k === 'reg' ? ' selected' : ''}>Un avion (immatriculation)</option></select></div>${fld('who', 'Code exploitant ou immatriculation', r.who)}</div>
    <label class="fchk"><input type="checkbox" name="jet"${r.jet ? ' checked' : ''}> Seulement ses jets (pour une règle d'exploitant)</label>
    <p class="note">Laisse une case vide quand il n'y a pas de règle pour ce mouvement.</p><div class="fg" style="grid-template-columns:1fr 1fr">${fld('a', 'Arrivée : vient de', r.a)}${fld('d', 'Départ : repart vers', r.d)}${fld('ti', 'Transit : entre depuis', r.ti)}${fld('to', 'Transit : sort vers', r.to)}<div><label for="vr_sol">Reste au sol au moins (heures)</label><input id="vr_sol" name="sol" inputmode="decimal" value="${esc(r.sol ? String(r.sol).replace('.', ',') : '')}"></div></div><p class="note">Durée au sol : sert seulement à la frise. Au-delà, la barre suit l'heure actuelle tant que l'avion n'est pas reparti.</p><div class="fg"><div><label for="vr_ap">Après une arrivée, proposer</label><select id="vr_ap" name="apres"><option value="">Le départ</option><option value="L"${r.apres === 'L' ? ' selected' : ''}>Un vol local</option></select></div></div>`, fd => {
      const who = (fd.who || '').toUpperCase().trim(); if (!who) return toast('Indique le code de l\'exploitant ou l\'immatriculation'), false;
      const n = { k: fd.k === 'reg' ? 'reg' : 'comp', who: fd.k === 'reg' ? who.replace(/[^A-Z0-9-]/g, '') : who, jet: fd.k !== 'reg' && fd.jet ? 1 : 0, a: vAD(fd.a), d: vAD(fd.d), ti: vAD(fd.ti), to: vAD(fd.to) }, sol = parseFloat(String(fd.sol || '').replace(',', '.')); if (sol > 0 && sol <= 48) n.sol = Math.round(sol * 4) / 4; if (fd.apres === 'L') n.apres = 'L';
      if (!n.a && !n.d && !n.ti && !n.to && !n.sol && !n.apres) return toast('Indique au moins un terrain, une durée au sol ou ce qui suit une arrivée'), false;
      S.vregles = (S.vregles || []).slice(); if (i >= 0) S.vregles[i] = n; else S.vregles.push(n); save(); render(); toast('Règle enregistrée'); },
    i >= 0 ? `<button type="button" class="danger" data-vrgdel="${i}">Supprimer la règle</button>` : '', 'Enregistrer');
});
document.addEventListener('click', e => { const d = e.target.closest('[data-vrgdel]'); if (!d || !isChef()) return; S.vregles = (S.vregles || []).filter((_, k) => k !== +d.dataset.vrgdel); save(); close(); render(); toast("Règle supprimée"); });

document.addEventListener('click', e => { const t = e.target.closest('[data-vrgtri]'); if (!t) return; vRgTri = t.dataset.vrgtri; render(); });

document.addEventListener('change', e => { if (e.target.id === 'vf_loc') e.target.dataset.touched = 1; });
// après une arrivée « avec vols locaux » : combien ? on prépare d'un coup les vols locaux (prévus, sans heure) et le départ
function vLocCount(a) {
  const rg = vRegle(a.reg, a.comp, a.typ) || {}, dest = rg.d || a.from || '';
  const prev = n => `<b>Sera préparé dans la liste :</b>${Array.from({ length: n }, (_, k) => `<br>· Vol local L${k + 1} · prévu`).join('')}<br>· Départ${dest ? ' vers ' + esc(vAD(dest)) : ''} · prévu`;
  modal(`${esc(a.reg || a.cs)} est arrivé${a.ha ? ' à ' + esc(a.ha) : ''}`, `<p style="font-size:16px;margin:4px 0 12px">Combien de vols locaux a-t-il prévus ?</p>
    <div class="vchips vlocn">${[0, 1, 2, 3, 4, 5].map(k => `<label class="vchip"><input type="radio" name="n" value="${k}"${k === 1 ? ' checked' : ''} hidden><span>${k}</span></label>`).join('')}</div>
    <div class="vlocp" id="vlocp">${prev(1)}</div><p class="note">Ensuite, touche « Maintenant » sur chaque vol local au décollage puis à l'atterrissage, et sur le départ quand il part.</p>`, fd => {
      const n = Math.max(0, Math.min(9, +fd.n || 0)), base = { d: a.d, reg: a.reg, cs: a.cs, comp: a.comp, typ: a.typ, mtow: a.mtow, fr: vForceI(a.typ, a.comp) ? 'I' : a.fr, com: a.com, tag: 0, prev: 1, hd: '', ha: '', by: S.user, at: stamp() };
      const L = S.vols[a.d] ||= [];
      for (let k = 0; k < n; k++) L.push(Object.assign({}, base, { id: uid(), sens: 'L', jour: vJour(a), from: OACI, to: OACI }));
      L.push(Object.assign({}, base, { id: uid(), sens: 'D', jour: vJour(a), from: OACI, to: vAD(dest) || '' }));
      save(); render(); toast(n ? `${n} vol${n > 1 ? 's' : ''} loca${n > 1 ? 'ux' : 'l'} et le départ préparés` : 'Départ préparé'); }, '', 'Préparer les vols');
  document.querySelectorAll('.vlocn input').forEach(i => i.addEventListener('change', () => { document.getElementById('vlocp').innerHTML = prev(+i.value); }));
}

// ---------- corbeille des vols supprimés (7 jours, partagée) + « Annuler » juste après une suppression
function vTrash(list) { const lot = uid(), t = Date.now(), lim = t - 7 * 864e5;
  S.vcorb = (S.vcorb || []).filter(x => x.t > lim).concat(list.map(v => ({ id: uid(), lot, t, at: stamp(), by: S.user, v: JSON.parse(JSON.stringify(v)) }))); return lot; }
function vRestore(pred) { const back = (S.vcorb || []).filter(pred); let n = 0;
  for (const x of back) { const L = S.vols[x.v.d] ||= []; if (!L.some(y => y.id === x.v.id)) { L.push(x.v); n++; } }
  S.vcorb = (S.vcorb || []).filter(x => !pred(x)); save(); render(); return n; }
function vCorbDay(dLoc) { const off = -SITE.utcOff * 60, d1 = E.addDays(dLoc, 1);
  return (S.vcorb || []).filter(x => { const v = x.v, m = vMin(vKey(v)); return m == null ? (v.jour ? v.jour === dLoc : v.d === dLoc) : v.d === dLoc ? m >= off : v.d === d1 && m < off; }); }
function vUndoToast(msg, lot) { document.querySelectorAll('.toast.undo').forEach(t => t.remove());
  const t = document.createElement('div'); t.className = 'toast undo'; t.innerHTML = `<span>${esc(msg)}</span><button type="button">Annuler</button>`; document.body.append(t);
  t.querySelector('button').onclick = () => { const n = vRestore(x => x.lot === lot); t.remove(); toast(n ? `${n} vol${n > 1 ? 's' : ''} restauré${n > 1 ? 's' : ''}` : 'Déjà restauré'); };
  setTimeout(() => t.remove(), 15000); addEventListener('hashchange', () => t.remove(), { once: true }); }   // on quitte la page : le message s'en va (les vols supprimés restent récupérables dans « Vols supprimés »)
document.addEventListener('click', e => {
  if (e.target.closest('[data-vcorb]')) { const C = vCorbDay(vDate).sort((a, b) => b.t - a.t);
    return modal('Vols supprimés ce jour', `<p class="note">Gardés 7 jours après leur suppression, pour tous les postes. Restaurer remet le vol exactement comme il était.</p><ul class="vdl vcorbt">${C.map(x => { const v = x.v; return `<li><b>${esc(v.cs || v.reg)}</b> <span>${esc(VSENS[v.sens] || v.sens)}</span> <span class="mut">${vKey(v) ? vKey(v) + ' UTC' : 'sans heure'}${v.prev ? ' · prévu' : ''}</span> <span class="mut">supprimé par ${esc(x.by || '?')} le ${esc(x.at || '')}</span> <button type="button" class="qk" data-vrest="${x.id}">Restaurer</button></li>`; }).join('')}</ul>`, null, C.length > 1 ? `<button type="button" data-vrestall>Tout restaurer (${C.length})</button>` : '', ''); }
  const r = e.target.closest('[data-vrest]'); if (r) { const n = vRestore(x => x.id === r.dataset.vrest); toast(n ? 'Vol restauré' : 'Ce vol est déjà dans la journée'); const li = r.closest('li'); if (li) li.remove(); if (!document.querySelector('.vcorbt li')) close(); return; }
  if (e.target.closest('[data-vrestall]')) { const ids = new Set(vCorbDay(vDate).map(x => x.id)); const n = vRestore(x => ids.has(x.id)); close(); toast(`${n} vol${n > 1 ? 's' : ''} restauré${n > 1 ? 's' : ''}`); }
});

// ---------- clic droit (ou appui long) sur un vol de la frise / de la liste, ou sur une zone vide de la frise
function vFind(id) { for (const d in S.vols) { const v = S.vols[d].find(x => x.id === id); if (v) return v; } return null; }
function vShift(v, mn) { const sh = h => { if (!h) return h; let m = vMin(h) + mn; return String(Math.floor(((m % 1440) + 1440) % 1440 / 60)).padStart(2, '0') + ':' + String(((m % 60) + 60) % 60).padStart(2, '0'); };
  const k0 = vMin(vKey(v)); v.hd = sh(v.hd); v.ha = sh(v.ha); const k1 = k0 + mn; if (k1 >= 1440 || k1 < 0) { const dk = v.d, nd = E.addDays(v.d, k1 >= 1440 ? 1 : -1); S.vols[dk] = S.vols[dk].filter(x => x !== v); v.d = nd; (S.vols[nd] ||= []).push(v); }
  v.by = S.user; v.at = stamp(); }
function vCtxClose() { document.querySelectorAll('.vctx').forEach(m => m.remove()); }
function vCtxOpen(x, y, html) { vCtxClose(); vCtxT = Date.now(); const m = document.createElement('div'); m.className = 'vctx'; m.innerHTML = html; document.body.append(m);
  const r = m.getBoundingClientRect(); m.style.left = Math.max(8, Math.min(x, innerWidth - r.width - 8)) + 'px'; m.style.top = Math.max(8, Math.min(y, innerHeight - r.height - 8)) + 'px'; }
function vCtxFlight(v, x, y) {
  const nowVerb = vHors(v) ? (vHorsDep(v) ? 'Décollé' : 'Arrivé') : v.sens === 'A' || v.sens === 'R' ? 'Atterri' : v.sens === 'L' ? (v.rd ? 'Atterri' : 'Décollé') : v.sens === 'T' ? (v.rd ? 'Sorti' : 'Entré') : 'Parti';
  const todo = v.prev, it = (a, l, c = '') => `<button type="button" class="${c}" data-vca="${a}">${l}</button>`;
  vCtxOpen(x, y, `<p class="vctx-h">${esc(v.cs || v.reg)}${v.reg && v.cs !== v.reg ? ' · ' + esc(v.reg) : ''} · ${esc((VSENS[v.sens] || v.sens).toLowerCase())}${vKey(v) ? ' ' + esc(vKey(v)) + ' UTC' : ''}${vEnVol(v) ? ' (en cours)' : v.prev ? ' (prévu)' : ''}</p>
    ${todo ? it('now', `✓ ${nowVerb} maintenant`, 'go ' + (v.sens === 'A' || v.sens === 'R' ? 'go-a' : v.sens === 'D' || v.sens === 'S' ? 'go-d' : 'go-o')) + it('at', `🕐 ${nowVerb} à une autre heure…`) + '<hr>' : ''}
    ${v.prev && !vEnVol(v) ? `<div class="vctx-r"><span>⏱ Heure prévue</span>${[-30, -15, 15, 30, 60].map(n => `<button type="button" data-vca="${n > 0 ? '+' : ''}${n}">${n > 0 ? '+' : '−'}${Math.abs(n)}</button>`).join('')}</div>` : ''}
    ${vSurPlateforme(v) ? `<div class="vctx-r"><span>🅿 Poste</span>${['A', 'B', 'C', 'D'].map(p => `<button type="button" data-vca="p${p}"${posteOf(v) === p ? ' aria-pressed="true"' : ''}>${p}</button>`).join('')}</div>` : ''}
    <hr>${it('edit', '✎ Modifier le vol…')}${it('strip', '📄 Strip de ce vol')}<hr>${it('del', '🗑 Supprimer (annulable)', 'danger')}`);
  document.querySelector('.vctx').dataset.id = v.id;
}
document.addEventListener('contextmenu', e => {
  if (!document.querySelector('.vhead')) return;
  const f = e.target.closest('.frise [data-vgo], .frise [data-vctx], .vft tr[data-vedit]');
  if (f) { const id = f.dataset.vgo || f.dataset.vctx || f.dataset.vedit.split('|')[1], v = vFind(id); if (!v) return; e.preventDefault(); return vCtxFlight(v, e.clientX, e.clientY); }
  const fz = e.target.closest('.frise'); if (!fz || !fz.dataset.t0) return;
  const tr = fz.querySelector('.fz-h') && fz.querySelector('.fz-h').parentElement; if (!tr) return; const b = tr.getBoundingClientRect(); if (e.clientX < b.left || e.clientX > b.right) return;
  e.preventDefault(); const t = +fz.dataset.t0 + (e.clientX - b.left) / b.width * (+fz.dataset.t1 - +fz.dataset.t0), r = Math.round(t / 300000) * 300000, iso = new Date(r).toISOString(), hh = iso.slice(11, 16);
  vCtxOpen(e.clientX, e.clientY, `<p class="vctx-h">Frise · vers ${hh} UTC</p><button type="button" data-vca="newA" data-t="${iso}">+ Ajouter une arrivée à ${hh} UTC…</button><button type="button" data-vca="newD" data-t="${iso}">+ Ajouter un départ à ${hh} UTC…</button><button type="button" data-vca="newL" data-t="${iso}">+ Ajouter un vol local à ${hh} UTC…</button>`);
});
let vLong = null; document.addEventListener('touchstart', e => { const f = e.target.closest('.frise [data-vgo], .frise [data-vctx], .vft tr[data-vedit]'); if (!f) return; const t = e.touches[0];
  vLong = setTimeout(() => { const id = f.dataset.vgo || f.dataset.vctx || f.dataset.vedit.split('|')[1], v = vFind(id); if (v) { vCtxFlight(v, t.clientX, t.clientY); vLong = 'open'; } }, 550); }, { passive: true });
document.addEventListener('touchend', e => { if (vLong === 'open') { e.preventDefault(); } else clearTimeout(vLong); vLong = null; });
document.addEventListener('keydown', e => { if (e.key === 'Escape') vCtxClose(); });
let vCtxT = 0; document.addEventListener('scroll', () => { if (Date.now() - vCtxT > 400) vCtxClose(); }, true);
document.addEventListener('click', e => {
  const m = e.target.closest('.vctx'); if (!m) { if (document.querySelector('.vctx')) { vCtxClose(); } return; }
  const b = e.target.closest('[data-vca]'); if (!b) return; e.stopPropagation(); const a = b.dataset.vca;
  if (a.startsWith('new')) { vCtxClose(); const iso = b.dataset.t, d = iso.slice(0, 10), h = iso.slice(11, 16), sens = a.slice(3);
    return volEdit(null, sens, { id: uid(), d, sens, hd: sens === 'A' ? '' : h, ha: sens === 'A' ? h : '', reg: '', cs: '', from: sens === 'A' ? '' : OACI, to: sens === 'D' ? '' : OACI, tag: 0, prev: 1, ctxNew: 1 }); }
  const v = vFind(m.dataset.id); vCtxClose(); if (!v) return;
  if (a === 'now') return volsSetReal(v.d, v.id, '');
  if (a === 'at') return modal(`${esc(v.cs || v.reg)} · heure réelle`, `<label for="vca_h">Heure UTC</label><input id="vca_h" name="h" inputmode="numeric" placeholder="1803 ou 18:03" autofocus>`, fd => { close(); volsSetReal(v.d, v.id, fd.h || ''); }, '', 'Enregistrer');
  if (/^[+-]\d+$/.test(a)) { const n = +a;
    // arrivée retardée : le départ prévu du même passage au sol est décalé d'autant (temps d'escale conservé) ; jamais un départ déjà réel, jamais quand l'arrivée est avancée
    const pr = n > 0 && v.sens === 'A' ? vPair(v) : null, sp = pr && pr.prev && vKey(pr) ? pr : null;
    vShift(v, n); if (sp) vShift(sp, n); save(); render();
    return toast(`${v.cs || v.reg} : ${v.sens === 'A' ? 'arrivée' : v.sens === 'D' ? 'départ' : 'vol'} ${n > 0 ? 'retardé' : 'avancé'}${v.sens === 'A' ? 'e' : ''} de ${Math.abs(n)} min, prévu${v.sens === 'A' ? 'e' : ''} à ${vKey(v)} UTC${sp ? ` · départ ${sp.cs || ''} décalé à ${vKey(sp)} UTC` : ''}`); }
  if (a[0] === 'p') { const pr = vPair(v); for (const x of [v, pr].filter(Boolean)) { x.poste = a.slice(1); x.by = S.user; x.at = stamp(); } save(); render(); return toast(`${v.reg || v.cs} : poste ${v.poste}`); }
  if (a === 'edit') return volEdit(v);
  if (a === 'strip') { const pr = vPair(v); vSel = new Set([v.id].concat(pr ? [pr.id] : [])); vStripF = 'sel'; vStripsOpen(); return; }
  if (a === 'del') { S.vols[v.d] = (S.vols[v.d] || []).filter(x => x.id !== v.id); if (!S.vols[v.d].length) delete S.vols[v.d]; const lot = vTrash([v]); save(); render(); return vUndoToast(`${v.cs || v.reg} supprimé`, lot); }
}, true);

// mouvement associé au même passage au sol : arrivée -> départ suivant du même avion, départ -> arrivée précédente
function vPair(v) { if (!v || !v.reg || (v.sens !== 'A' && v.sens !== 'D')) return null; const T = x => vKey(x) ? Date.parse(x.d + 'T' + vKey(x) + ':00Z') : NaN, t = T(v);
  const all = Object.values(S.vols).flat().filter(x => x !== v && x.reg === v.reg && x.sens === (v.sens === 'A' ? 'D' : 'A'));
  if (v.sens === 'A') return all.filter(x => isNaN(t) || isNaN(T(x)) ? x.d === v.d : T(x) > t && T(x) - t < 20 * 3600000).sort((p, q) => (T(p) || 9e15) - (T(q) || 9e15))[0] || null;
  return all.filter(x => isNaN(t) || isNaN(T(x)) ? x.d === v.d : T(x) < t && t - T(x) < 20 * 3600000).sort((p, q) => T(q) - T(p))[0] || null; }

// nombre de mouvements par immatriculation sur la plateforme (pour proposer d'abord les avions les plus fréquents)
let vRegN = null, vRegNk = '';
function vRegCount() { const k = Object.keys(S.vols).length + ':' + Object.values(S.vols).reduce((n, l) => n + l.length, 0); if (vRegN && vRegNk === k) return vRegN; const n = {}; for (const d in S.vols) for (const v of S.vols[d]) if (v.reg) n[v.reg] = (n[v.reg] || 0) + 1; vRegNk = k; return vRegN = n; }

// après le choix du type de vol : le curseur revient dans l'immatriculation si elle est vide, sinon dans l'heure
document.addEventListener('change', e => { if (e.target.name !== 'sens' || !e.target.closest('#dlg')) return; setTimeout(() => { const r = document.getElementById('vf_r'), h = document.getElementById('vf_h'); const i = r && !r.value ? r : h; if (i) { i.focus(); if (i.select) i.select(); } }, 30); });

document.addEventListener('change', e => { if (e.target.name !== 'shipq') return; const c = document.getElementById('vf_ship'); if (c) { c.checked = e.target.value === '1'; c.dispatchEvent(new Event('change', { bubbles: true })); } vHorsCalc(); });

// SHIP : une question « dans la CTR ? » juste sous le lieu concerné (départ et arrivée peuvent être deux navires différents)
function vShipQ(on) { for (const [inp, k, lab] of [['vf_x', 'd', 'départ'], ['vf_y', 'a', 'arrivée']]) { const i = document.getElementById(inp), hv = document.getElementById('vf_ship' + k + '_v'); if (!i || !hv) continue;
  let q = document.getElementById('vf_shipq' + k); const show = on && vAD(i.value) === 'SHIP';
  if (!q) { q = document.createElement('div'); q.id = 'vf_shipq' + k; q.className = 'vship';
    q.innerHTML = `<b>🚢 Ce navire est-il dans la CTR ?</b><label><input type="radio" name="sq${k}" value="1"> Oui</label><label><input type="radio" name="sq${k}" value="0"> Non</label>`;
    i.insertAdjacentElement('afterend', q); q.addEventListener('change', e => { hv.value = e.target.value; vHorsCalc(); }); }
  q.hidden = !show; q.querySelectorAll('input').forEach(r => { r.checked = r.value === hv.value; }); } }
// n° de vol rempli tout seul avec l'immatriculation : un clic dans la case le sélectionne en entier, pour pouvoir taper le vrai numéro directement
document.addEventListener('click', e => { const i = e.target; if (i.id !== 'vf_c') return; const r = document.getElementById('vf_r'); if (r && i.value && i.value.replace(/[^A-Z0-9]/gi, '').toUpperCase() === r.value.replace(/[^A-Z0-9]/gi, '').toUpperCase()) i.select(); });

// ---------- MEDEVAC : écart entre l'heure de décollage (TOT) de la fiche et le départ EVA/EVAH de la liste des vols
// renvoie null si tout colle ou si les vols ne disent rien ; sinon { vol: 'HH:MM' (départ dans les vols), ldg: vrai si l'heure de la fiche est celle d'une arrivée }
function medVolGap(dLoc, tot) {
  const t = vMin(tot); if (t == null || typeof volsOfDay !== 'function') return null;
  const lm = v => ((vMin(vKey(v)) + SITE.utcOff * 60) % 1440 + 1440) % 1440;
  const L = volsOfDay(dLoc).filter(v => !v.prev && vKey(v) && /^EVA/i.test(v.cs || ''));
  const near = (arr) => arr.map(lm).sort((a, b) => Math.abs(a - t) - Math.abs(b - t))[0];
  const dep = near(L.filter(v => v.sens === 'D')); if (dep == null || Math.abs(dep - t) <= 5) return null;
  const arr = near(L.filter(v => v.sens === 'A'));
  return { vol: F(dep), ldg: arr != null && Math.abs(arr - t) <= 2 };
}
const medGapTxt = (tot, g) => `TOT ${tot} sur le PV, départ ${g.vol} dans la liste des vols${g.ldg ? ` (${tot} y est l'heure d'atterrissage)` : ''} : à vérifier`;

// ---------- « Vols non réguliers » du BRIA (Excel, onglet Data) → vols prévus de la plateforme
// une ligne = un avion ; la case remarque porte « NTTB 27 dec 17h40 / 02 jan 8h30 » (arrivée / départ, heure locale) ; texte barré = annulé, ignoré
// provenance : NTAA si la colonne « ETD NTAA » a une heure, sinon la colonne « From » ; destination : NTAA si « ETA NTAA » a une heure, sinon « To »
const VNR_MOIS = { jan: 1, fev: 2, fév: 2, mar: 3, avr: 4, mai: 5, jun: 6, juin: 6, jui: 7, juil: 7, aou: 8, aoû: 8, aout: 8, août: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12, déc: 12 };
const vnrIs = book => { const d = book && book.Data; return !!d && /USAGER/i.test(String((d.A2 || {}).v || '')) && /IMMAT/i.test(String((d.B2 || {}).v || '')); };
function vnrParse(book) {
  const D = book.Data, out = [], warns = [], cell = (c, r) => D[c + r] || {}, txt = (c, r) => String(cell(c, r).v == null ? '' : cell(c, r).v).trim();
  const lines = s => s.split(/\n/).map(x => x.trim()).filter(Boolean), serial = n => typeof n === 'number' && n > 30000 ? new Date(Math.round((n - 25569) * 86400000)) : null;
  const rows = [...new Set(Object.keys(D).map(k => +k.replace(/^[A-Z]+/, '')))].filter(r => r >= 3).sort((a, b) => a - b);
  for (const r of rows) {
    const B = lines(txt('B', r)); if (!B.length) continue;
    const rem = txt('H', r).replace(/\s+/g, ' '), code = OACI, i = rem.toUpperCase().indexOf(code); if (i < 0) continue;
    const reg = B[0].replace(/[\s-]/g, '').toUpperCase(), cs2 = (B[1] || '').replace(/\s/g, '').toUpperCase(), cs = /^[A-Z]{2,3}\d{1,4}[A-Z]?$/.test(cs2) ? cs2 : reg;
    const nm = reg + (cs !== reg ? ' / ' + cs : '');
    if (/ANNUL|REPORT/i.test(rem)) { warns.push(`${nm} : vol annulé ou reporté d'après le BRIA, ignoré`); continue; }
    const m = new RegExp(code + '\\s*:?\\s*(\\d{1,2})\\s*([a-zéûô]+)\\.?\\s*(\\d{1,2})\\s*[h:]\\s*(\\d{2})(?:\\s*[\\/-]\\s*(?:(\\d{1,2})\\s*([a-zéûô]+)\\.?\\s*)?(\\d{1,2})\\s*[h:]\\s*(\\d{2}))?', 'i').exec(rem.slice(i));
    if (!m) { warns.push(`${nm} : passage à ${code} sans date ni heure lisible (« ${rem.slice(i, i + 50)} »), à saisir à la main`); continue; }
    const ref = serial(cell('D', r).v) || serial(cell('J', r).v) || new Date(), ry = ref.getUTCFullYear(), rm = ref.getUTCMonth() + 1;
    const when = (dd, mo, h, mi) => { const M = VNR_MOIS[String(mo || '').toLowerCase()] || VNR_MOIS[String(mo || '').toLowerCase().slice(0, 3)]; if (!M) return null;
      const y = M < rm - 6 ? ry + 1 : M > rm + 6 ? ry - 1 : ry, t = Date.UTC(y, M - 1, +dd, +h, +mi) - SITE.utcOff * 3600000, z = new Date(t).toISOString();
      return { d: z.slice(0, 10), hm: z.slice(11, 16), t }; };
    const arr = when(m[1], m[2], m[3], m[4]), dep = m[7] ? when(m[5] || m[1], m[6] || m[2], m[7], m[8]) : null;
    if (!arr) { warns.push(`${nm} : mois illisible dans « ${rem.slice(i, i + 40)} »`); continue; }
    const C = lines(txt('C', r)), F = lines(txt('F', r)), L = lines(txt('L', r)), a = avion(reg) || {};
    const typB = (C[0] || '').toUpperCase(), typ = a.typ || typB.replace(/\s/g, ''), mtow = a.mtow || (C[1] || '').replace(',', '.').replace(/[^\d.]/g, '');
    const from = txt('G', r) ? 'NTAA' : (F[0] || '').toUpperCase(), to = txt('I', r) ? 'NTAA' : (L[0] || '').toUpperCase();
    const col = cell('A', r).col || cell('B', r).col, extra = lines(txt('H', r)).filter(x => !x.toUpperCase().includes(code) && !/^(DCT|\d)/i.test(x));
    const note = [col === 'rouge' ? '⚠ point bloquant (BRIA)' : '', ...extra].filter(Boolean).join(' · ');
    if (!a.typ && typB) warns.push(`${nm} : avion inconnu d'ORCA, type « ${typB} » repris du BRIA, à vérifier`);
    if (col === 'rouge') warns.push(`${nm} : en rouge dans le fichier du BRIA (point bloquant, à vérifier)`);
    const base = { reg, cs, typ, mtow, comp: a.comp || '', note, usager: txt('A', r) };
    out.push(Object.assign({ sens: 'A', d: arr.d, ha: arr.hm, hd: '', from, to: OACI, _t: arr.t }, base));
    if (dep) out.push(Object.assign({ sens: 'D', d: dep.d, hd: dep.hm, ha: '', from: OACI, to, _t: dep.t }, base));
  }
  return { out, warns };
}
function vVnrRes(r, book) {
  const { out, warns } = vnrParse(book), now = Date.now(), same = x => v => (x.reg && v.reg && x.reg.toUpperCase() === v.reg.toUpperCase() || x.cs === v.cs) && x.sens === v.sens && Math.abs(vAt(x) - v._t) < 3 * 3600000;
  const fut = [], past = [];
  for (const v of out) (v._t >= now - 3600000 ? fut : past).push(v);
  for (const v of past) if (!vAround(v).some(x => same(x)(v))) warns.push(`${v.cs} : ${v.sens === 'A' ? 'arrivée' : 'départ'} du ${vDm(v.d)} déjà passé et absent d'ORCA (rien n'est ajouté)`);
  // un vol déjà enregistré ou prévu (même avion, même sens, à 3 h près) n'est pas recréé
  const p = { vols: fut.filter(v => !vAround(v).some(x => !x.prev && same(x)(v))), cie: 'vols non réguliers (BRIA)', date: todayISO() };
  const res = vProgRes(r, p); res.label = `Vols non réguliers du BRIA · ${vPl(out.length / 1 | 0, 'mouvement')} pour ${OACI}, dont ${fut.length} à venir`; res.warns = warns; res.same = res.same.concat(fut.filter(v => !p.vols.includes(v)));
  return res;
}

// « Maintenant » sur un vol d'un autre jour que celui d'aujourd'hui : confirmation avant d'enregistrer l'heure actuelle
function vNowAsk(v, jour, go) {
  const what = (v.sens === 'A' || v.sens === 'R') ? 'l\'arrivée' : v.sens === 'D' ? 'le départ' : 'le mouvement';
  ask('Ce vol n\'est pas prévu aujourd\'hui', `${v.cs || v.reg || 'Ce vol'} est prévu le ${longDate(jour)}, pas aujourd'hui. Enregistrer quand même ${what} maintenant, à ${vNowUTC().t} UTC ?`, 'Oui, enregistrer maintenant', () => { close(); go(); });
}

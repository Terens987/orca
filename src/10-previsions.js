// =====================================================================
// PRÉVISIONS DES ABSENCES (préparation des prochains TdS)
// =====================================================================
const PCAT = {
  conge: { l: 'Congés', s: 'Congés', c: '#FFF3A3', b: '#E3B800', t: '#4a3d00' }, off: { l: 'Off demandé', s: 'Off', c: '#EBD3C0', b: '#8B4513', t: '#3f1d06' },
  mission_hors: { l: 'Mission ' + horsSite, s: 'Mission', c: '#D6F3FF', b: '#1E9BD7', t: '#0b3a52' }, mission_bora: { l: 'Mission ' + surSite, s: 'Mission ' + SITE.court, c: '#DDF2D1', b: '#4E9A2A', t: '#1f3d10' },
  bureau: { l: 'Bureau', c: '#E6EAF0', b: '#5B6B80', t: '#2b3442' }, interim: { l: 'Intérim chef CA', c: '#FBE3F0', b: '#C42A7A', t: '#5c1238' },
  ferie: { l: 'Jour férié', s: 'Férié', c: '#FDE3E1', b: '#D93A2B', t: '#6b1a12' }, pas_conge: { l: 'Pas de congés', c: '#F2F2F2', b: '#999', t: '#333' },
  evt: { l: 'Événement', c: '#ffffff', b: '#2e7d32', t: '#1f6b25' }
};
S.prevAdds ||= []; S.prevSt ||= {};
// statuts : prevu (intention posée) → a_revoir (le chef demande de retirer/modifier) | officielle (demande faite sur le site interne) → valide (chef CA)
const PST = { prevu: 'Intention posée', a_revoir: 'À revoir (chef CA)', officielle: 'Demande officielle faite', valide: 'Validé', annule: 'Retiré' };
const prevAll = () => (TD.prev || []).map((p, i) => Object.assign({ id: 'x' + i, status: /valid/i.test(p.note) || (tdsFor(p.from) && tdsFor(p.to)) ? 'valide' : 'prevu', src: 'xlsx', at: '' }, p, S.prevSt['x' + i] || {}))
  .concat(S.prevAdds.map(p => Object.assign({}, p, S.prevSt[p.id] || {}))).filter(p => !formLinked().has(p.id)).concat(formPrev()).filter(p => p.status !== 'annule');
const setPrev = (id, patch) => { S.prevSt[id] = Object.assign({}, S.prevSt[id] || {}, patch, { hist: ((S.prevSt[id] || {}).hist || []).concat([{ at: stamp(), by: S.user, what: patch.status }]) }); save(); };
const prevOn = (tri, dt) => prevAll().filter(p => p.who === tri && p.from <= dt && p.to >= dt);
// cycles de 28 jours (NDS annexe 2) : 1/27 commence le 28/12/2026
function cycleOf(dt) { const n = Math.floor(daysBetween('2026-12-28', dt) / 28); const start = E.addDays('2026-12-28', n * 28); const lab = n >= 0 ? `${(n % 13) + 1}/${27 + Math.floor(n / 13)}` : `${14 + n}/26`; return { n: lab, start, end: E.addDays(start, 27), dl: E.addDays(start, -35), pub: E.addDays(start, -30) }; }
let pMonth = null;
let reqPrefill = null;
let pTab = 'cal', cMode = 'planning', cRef = null, selA = null, selB = null, selWho = null;
const STEPS = ['prevu', 'officielle', 'valide'];
function viewPREV() {
  const chef = isChef();
  const tabs = [['cal', 'Calendrier'], ['mes', 'Mes congés'], chef ? ['file', "File d'attente"] : null, chef ? ['grille', 'Grille'] : null].filter(Boolean);
  if (!tabs.some(t => t[0] === pTab)) pTab = 'cal';
  const nFile = prevAll().filter(p => (p.cat === 'conge' || p.cat === 'off') && (p.status === 'officielle' || (p.status === 'prevu' && p.at))).length;
  const head = `<div class="top"><h1>Prévisions des absences</h1></div>
  <div class="tdsbar"><div class="tabs" role="tablist">${tabs.map(([k, l]) => `<button role="tab" aria-selected="${pTab === k}" data-ptab="${k}">${l}${k === 'file' && nFile ? ` <span class="tag">${nFile}</span>` : ''}</button>`).join('')}</div><span class="note">${MAX_ABS} absents maximum par jour, tous motifs confondus · premier arrivé, premier servi</span></div>`;
  let body = '';
  if (pTab === 'cal') body = calView();
  else if (pTab === 'mes') body = mesView();
  else if (pTab === 'file') body = fileView();
  else body = cyclesHTML() + prevGrid();
  return head + body;
}
function cyclesHTML() {
  const today = todayISO(), cy = cycleOf(today), nx = [1, 2, 3].map(k => cycleOf(E.addDays(cy.start, 28 * k)));
  return `<div class="cycles">${nx.map(c => { const late = today > c.dl; return `<div class="cyc${late ? ' late' : ''}"><b>Cycle ${c.n}</b> · ${shortDate(c.start)} → ${shortDate(c.end)}<br><span>Dépôt avant le <b>${shortDate(c.dl)}</b> (J-35)${late ? ' · délai dépassé' : ''}</span><br><span class="note">TdS publié le ${shortDate(c.pub)} (J-30)</span></div>`; }).join('')}</div>`;
}



// ---- Bilan de la période affichée (année, mois, semaine)
function congeIn(tri, from, to) { const s = new Set(); for (const p of prevAll()) if (p.who === tri && p.cat === 'conge' && p.status !== 'refuse' && p.from <= to && p.to >= from) for (let dt = p.from < from ? from : p.from; dt <= (p.to > to ? to : p.to); dt = E.addDays(dt, 1)) s.add(dt); return s.size; }
function bilan(from, to, label) {
  const today = todayISO(), y = +from.slice(0, 4);
  let f2 = 0, f1 = 0, f0 = 0, fx = 0, lk = 0;
  for (let dt = from < today ? today : from; dt <= to; dt = E.addDays(dt, 1)) { if (tdsFor(dt)) { lk++; continue; } const f = MAX_ABS - absentsOn(dt).length; if (f >= 2) f2++; else if (f === 1) f1++; else if (f === 0) f0++; else fx++; }
  const rows = S.roster.filter(r => inF(r.tri)).map(r => {
    const inP = congeIn(r.tri, from, to), yr = congeDays(r.tri, y), cw = parseFloat(r.cw), tot = cw > 0 ? Math.round(cw * 7) + (parseInt(r.rel) || 0) : null;
    return `<tr class="${r.tri === S.user ? 'me' : ''}"><td>${triTag(r.tri)}</td><td class="n">${inP} / ${daysBetween(from, to) + 1} j</td><td><div class="hbar"><i style="width:${tot ? Math.min(100, yr / tot * 100).toFixed(1) : 0}%;background:${color(r.tri)}"></i></div></td><td class="n">${yr}${tot ? ' / ' + tot : ''} j</td><td class="n ${tot && yr > tot ? 'ko' : ''}">${tot ? (yr > tot ? '+' + (yr - tot) + ' j' : (tot - yr) + ' j') : 'à renseigner'}</td></tr>`;
  }).join('');
  const nd = f2 + f1 + f0 + fx;
  return `<div class="box bilan"><h2>Bilan · ${esc(label)}</h2>
  ${nd || lk ? `<div class="bsum">${nd ? `<span><i class="f2"></i><b>${f2}</b> j à 2 places</span><span><i class="f1"></i><b>${f1}</b> j à 1 place</span><span><i class="f0g"></i><b>${f0}</b> j complets</span>${fx ? `<span><i class="fxr"></i><b>${fx}</b> j en dépassement</span>` : ''}` : ''}${lk ? `<span><i class="lk"></i><b>${lk}</b> j déjà au TdS validé</span>` : ''}<span class="note">(jours à venir de la période)</span></div>` : ''}
  <div class="scroll"><table class="btab"><thead><tr><th></th><th>Congés posés / jours de la période</th><th colspan="2">Congés ${y} posés / droits</th><th>Reste à poser</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
}

// ---- Planning : une ligne par contrôleur + ligne « places libres » (vue par défaut)
function planning(ym, today) {
  const [y, m] = ym.split('-').map(Number), nd = new Date(y, m, 0).getDate(), first = `${ym}-01`, last = `${ym}-${pad(nd)}`;
  const days = Array.from({ length: nd }, (_, i) => `${ym}-${pad(i + 1)}`);
  const lo = selA && selB ? (selA < selB ? selA : selB) : selA, hi = selA && selB ? (selA < selB ? selB : selA) : selA;
  const cols = `grid-template-columns:var(--plab,120px) repeat(${nd},minmax(24px,1fr))`;
  const head = `<div class="plrow plhead" style="${cols}"><div></div>${days.map(dt => { const wd = dow(dt); return `<div class="plh${[0, 6].includes(wd) ? ' we' : ''}${dt === today ? ' td' : ''}${dt < today ? ' past' : ''}"><span>${'DLMMJVS'[wd]}</span>${+dt.slice(8)}</div>`; }).join('')}</div>`;
  const free = `<div class="plrow plfree" style="${cols}"><div class="pllab"><b>Places libres</b><span class="note">${MAX_ABS} absents max.</span></div>${days.map(dt => {
    const n = absentsOn(dt).length, f = MAX_ABS - n, past = dt < today, locked = !!tdsFor(dt);
    const cls = past ? 'past' : locked ? 'lock' : f < 0 ? 'fx' : f === 0 ? 'f0' : f === 1 ? 'f1' : 'f2';
    const tip = past ? 'Passé' : locked ? 'TdS validé : passer par un remplacement ou un switch' : `${n} absent(s)${n ? ' : ' + absentsOn(dt).join(', ') : ''} · ${Math.max(0, f)} place(s) libre(s)`;
    return `<div class="plf ${cls}${lo && dt >= lo && dt <= hi ? ' insel' : ''}" title="${esc(tip)}">${past || locked ? '' : f < 0 ? '!' : f === 0 ? '–' : f}</div>`; }).join('')}</div>`;
  const order = S.user ? [S.user].concat(S.roster.map(r => r.tri).filter(t => t !== S.user)) : S.roster.map(r => r.tri);
  const rows = order.filter(inF).map(tri => {
    const mine = tri === S.user;
    const bars = prevAll().filter(p => p.who === tri && p.to >= first && p.from <= last && p.cat !== 'pas_conge').map(p => {
      const s = Math.max(1, +(p.from < first ? 1 : +p.from.slice(8))), e = p.to > last ? nd : +p.to.slice(8);
      const lbl = p.cat === 'conge' || p.cat === 'off' ? PCAT[p.cat].s : (p.note || PCAT[p.cat].s || PCAT[p.cat].l);
      return `<div class="plbar${p.to < today ? ' past' : ''}${p.status !== 'valide' && p.cat === 'conge' ? ' dem' : ''}${p.status === 'a_revoir' ? ' rev' : ''}" data-pbar="${p.id}" role="button" style="grid-column:${s + 1}/${e + 2};${chipStyle(p)}" title="${esc(evLabel(p))} · ${shortDate(p.from)} → ${shortDate(p.to)} · ${esc(PST[p.status] || '')}">${esc(lbl)}</div>`;
    }).join('');
    const cells = days.map((dt, i) => `<div class="plc${[0, 6].includes(dow(dt)) ? ' we' : ''}${dt < today ? ' past' : ''}${tri === (selWho || S.user) && lo && dt >= lo && dt <= hi ? ' insel' : ''}" style="grid-column:${i + 2}" ${(mine || isChef()) && dt >= today ? `data-sel="${dt}" data-who="${tri}"` : ''}></div>`).join('');
    return `<div class="plrow plp${mine ? ' me' : ''}" style="${cols}"><div class="pllab">${triTag(tri)}<span class="note">${mine ? 'Moi' : esc(nameOf(tri).split(' ')[0] || '')}</span></div>${cells}${bars}</div>`;
  }).join('');
  return `<div class="scroll" data-defil="abs${ym}"><div class="plan">${head}${free}${rows}</div></div>
  <div class="pleg2" style="margin:8px 0"><span><i class="f2"></i>2 places libres</span><span><i class="f1"></i>1 place</span><span><i class="f0g"></i>complet</span><span><i class="lk"></i>TdS validé (switch)</span>${S.user ? '<span class="note">Touche ta ligne pour poser : 1er jour puis dernier jour.</span>' : ''}</div>`;
}

// ---- Calendrier façon iPhone : vues Année / Mois / Semaine
const pTri = t => `<b class="ptri" style="background:${color(t)}">${esc(t)}</b>`;
const evLabel = p => `${p.who} · ${PCAT[p.cat] ? PCAT[p.cat].l : p.cat}${p.note && p.cat !== 'conge' ? ' · ' + p.note : ''}`;
const chipStyle = p => { const k = PCAT[p.cat] || PCAT.pas_conge; return p.cat === 'evt' ? 'background-color:#fff;color:#1f6b25;box-shadow:inset 0 0 0 1.5px #2e7d32' : `background-color:${k.c};color:${k.t};box-shadow:inset 3px 0 0 ${k.b}`; };
const visible = p => inF(p.who);
function calView() {
  const today = todayISO(); cRef ||= today; if (!['planning', 'annee'].includes(cMode)) cMode = 'planning';
  const modes = `<div class="tabs">${[['planning', 'Planning'], ['annee', 'Année']].map(([k, l]) => `<button aria-selected="${cMode === k}" data-cmode="${k}">${l}</button>`).join('')}</div>`;
  const [y, m] = cRef.split('-').map(Number);
  const title = cMode === 'annee' ? y : (cMode === 'mois' || cMode === 'planning') ? new Date(y, m - 1, 1).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }) : `Semaine du ${shortDate(mondayOf(cRef))} au ${shortDate(E.addDays(mondayOf(cRef), 6))}`;
  const nav = `<div class="calnav"><button data-cnav="-1" aria-label="Précédent">◀</button><b class="${cMode === 'mois' || cMode === 'planning' ? 'cap' : ''}">${title}</b><button data-cnav="1" aria-label="Suivant">▶</button><button data-cnav="0">Aujourd'hui</button></div>`;
  const focus = `<div class="chips">${S.roster.map(r => `<button class="fchip${tdsFocus.includes(r.tri) ? ' on' : ''}" data-focus="${esc(r.tri)}" style="--c:${esc(r.color || color(r.tri))}"><span class="dot"></span>${esc(r.tri)}</button>`).join('')}${tdsFocus.length ? '<button class="fchip" data-focus="">Tous</button>' : ''}</div>`;
  let body = cMode === 'planning' ? planning(cRef.slice(0, 7), today) : cMode === 'annee' ? yearCal(y, today) : cMode === 'mois' ? monthBig(cRef.slice(0, 7), today) : weekCal(mondayOf(cRef), today);
  const leg = `<div class="pleg">${Object.entries(PCAT).filter(([k]) => k !== 'pas_conge' && prevAll().some(p => p.cat === k && visible(p) && p.from <= cRef.slice(0, 7) + '-31' && p.to >= cRef.slice(0, 7) + '-01')).map(([k, v]) => `<span><i style="${chipStyle({ cat: k })}"></i>${v.l}</span>`).join('')}<span><i class="hat"></i>Intention non validée</span></div>`;
  let bar = '';
  if (selA) {
    const lo = selB ? (selA < selB ? selA : selB) : selA, hi = selB ? (selA < selB ? selB : selA) : selA, n = daysBetween(lo, hi) + 1;
    const ov = S.user ? overDays({ who: selWho || S.user, from: lo, to: hi }) : [];
    bar = `<div class="selbar"><div><b>${shortDate(lo)}${hi !== lo ? ' → ' + shortDate(hi) : ''}</b> · ${n} jour${n > 1 ? 's' : ''}${selB ? '' : ' <span class="note">· touche une 2e date pour une période</span>'}${ov.length ? `<div class="warn" style="margin:6px 0 0">Déjà ${MAX_ABS} absents ${ov.length} jour(s) : ${ov.slice(0, 4).map(shortDate).join(', ')}${ov.length > 4 ? '…' : ''}</div>` : ''}</div><div class="acts"><button data-pose="conge" class="pri">Intention de congés</button><button data-pose="off">Off demandé</button><button data-pose="x">Annuler</button></div></div>`;
  }
  const [py, pm] = cRef.split('-').map(Number);
  const per = cMode === 'annee' ? [`${py}-01-01`, `${py}-12-31`, `année ${py}`] : cMode === 'semaine' ? [mondayOf(cRef), E.addDays(mondayOf(cRef), 6), `semaine du ${shortDate(mondayOf(cRef))} au ${shortDate(E.addDays(mondayOf(cRef), 6))}`] : [`${cRef.slice(0, 7)}-01`, `${cRef.slice(0, 7)}-${pad(new Date(py, pm, 0).getDate())}`, new Date(py, pm - 1, 1).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })];
  return `<div class="tdsbar">${modes}${nav}</div><div style="margin-bottom:10px">${focus}</div><div class="box plcard">${body}${cMode === 'planning' ? leg : ''}</div>${bar}${bilan(per[0], per[1], per[2])}`;
}
function freeDot(dt) { const n = absentsOn(dt).length, f = MAX_ABS - n; return `<span class="fdot ${f < 0 ? 'fx' : f === 0 ? 'f0' : f === 1 ? 'f1' : 'f2'}" title="${f < 0 ? 'Dépassement : ' : ''}${n} absent(s)${n ? ' : ' + esc(absentsOn(dt).join(', ')) : ''} · ${Math.max(0, f)} place(s) libre(s)">${f < 0 ? '!' : f === 0 ? 'complet' : f}</span>`; }
function monthBig(ym, today) {
  const [y, m] = ym.split('-').map(Number), nd = new Date(y, m, 0).getDate(), off = (dow(ym + '-01') + 6) % 7;
  const lo = selA && selB ? (selA < selB ? selA : selB) : selA, hi = selA && selB ? (selA < selB ? selB : selA) : selA;
  let cells = '';
  for (let i = 0; i < off; i++) cells += '<div class="mc out"></div>';
  for (let d = 1; d <= nd; d++) {
    const dt = `${ym}-${pad(d)}`, evs = prevAll().filter(p => p.from <= dt && p.to >= dt && visible(p) && p.cat !== 'pas_conge');
    const past = dt < today, insel = lo && dt >= lo && dt <= hi, we = [0, 6].includes(dow(dt));
    cells += `<div class="mc${past ? ' past' : ''}${insel ? ' insel' : ''}${dt === today ? ' today' : ''}${we ? ' we' : ''}" ${past ? '' : `data-sel="${dt}"`} role="button" tabindex="${past ? -1 : 0}"><div class="mch"><span class="dn2">${d}</span>${past ? '' : freeDot(dt)}</div>${evs.slice(0, 4).map(p => `<span class="chip2${p.status !== 'valide' && p.cat === 'conge' ? ' dem' : ''}" style="${chipStyle(p)}" title="${esc(evLabel(p))}">${pTri(p.who)}${esc(p.cat === 'evt' || p.cat === 'mission_hors' || p.cat === 'mission_bora' ? (p.note || PCAT[p.cat].s || PCAT[p.cat].l) : (PCAT[p.cat].s || PCAT[p.cat].l))}</span>`).join('')}${evs.length > 4 ? `<span class="more">+${evs.length - 4}</span>` : ''}</div>`;
  }
  return `<div class="mbig">${['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'].map(x => `<span class="wd">${x}</span>`).join('')}${cells}</div>`;
}
function weekCal(mon, today) {
  const days = [0, 1, 2, 3, 4, 5, 6].map(i => E.addDays(mon, i)), sun = days[6];
  const evs = prevAll().filter(p => p.from <= sun && p.to >= mon && visible(p) && p.cat !== 'pas_conge').sort((x, z) => x.from.localeCompare(z.from) || x.who.localeCompare(z.who));
  const lo = selA && selB ? (selA < selB ? selA : selB) : selA, hi = selA && selB ? (selA < selB ? selB : selA) : selA;
  const headr = days.map((dt, i) => `<div class="wh${dt === today ? ' today' : ''}${dt < today ? ' past' : ''}${lo && dt >= lo && dt <= hi ? ' insel' : ''}" ${dt < today ? '' : `data-sel="${dt}"`} role="button"><span>${['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'][i]}</span><b>${+dt.slice(8)}</b>${dt < today ? '' : freeDot(dt)}</div>`).join('');
  const bars = evs.map(p => { const s = Math.max(0, daysBetween(mon, p.from)), e = Math.min(6, daysBetween(mon, p.to)); return `<div class="wbar${p.status !== 'valide' && p.cat === 'conge' ? ' dem' : ''}" style="grid-column:${s + 1}/${e + 2};${chipStyle(p)}" title="${esc(evLabel(p))} · ${shortDate(p.from)} → ${shortDate(p.to)}">${pTri(p.who)}${esc(p.note && p.cat !== 'conge' ? p.note : PCAT[p.cat].l)}</div>`; }).join('');
  // TDS de la semaine (AM / PM), si disponible
  const tds = days.map(dt => { const et = effTds(dt); return `<div class="wt">${et ? et.ctrls.map((c, k) => `<span class="srow"><span class="sh">${shift(c, k)}</span>${triTag(c.tri)}</span>`).join('') : '<span class="note">pas de TdS</span>'}</div>`; }).join('');
  return `<div class="wcal"><div class="wgrid">${headr}</div><div class="wgrid wbars">${bars || '<div class="note" style="grid-column:1/-1;padding:10px">Aucune absence ni événement cette semaine.</div>'}</div><div class="wgrid wtds">${tds}</div></div>`;
}
function yearCal(y, today) {
  return `<div class="ygrid">${Array.from({ length: 12 }, (_, i) => { const ym = `${y}-${pad(i + 1)}`, nd = new Date(y, i + 1, 0).getDate(), off = (dow(ym + '-01') + 6) % 7; let c = ''; for (let k = 0; k < off; k++) c += '<i></i>'; for (let d = 1; d <= nd; d++) { const dt = `${ym}-${pad(d)}`, ab = absentsOn(dt).filter(inF), n = ab.length; c += `<i class="yd a${Math.min(n, 3)}${dt === today ? ' today' : ''}${dt < today ? ' past' : ''}" title="${dt}${n ? ' · ' + esc(ab.join(', ')) : ''}">${d}</i>`; } return `<button class="ym" data-gom="${ym}"><b>${new Date(y, i, 1).toLocaleDateString('fr-FR', { month: 'long' })}</b><div class="ymg">${['L', 'M', 'M', 'J', 'V', 'S', 'D'].map(x => `<span>${x}</span>`).join('')}${c}</div></button>`; }).join('')}</div>
  <div class="pleg2" style="margin:8px 0"><span><i class="ya1"></i>1 absent</span><span><i class="ya2"></i>2 absents</span><span><i class="ya3"></i>plus de 2</span>${tdsFocus.length ? `<span class="note">Absences de ${esc(tdsFocus.join(', '))} uniquement</span>` : ''}</div>`;
}
document.addEventListener('click', e => {
  const m = e.target.closest('[data-cmode]'); if (m) { cMode = m.dataset.cmode; return render(); }
  const n = e.target.closest('[data-cnav]'); if (n) { const k = +n.dataset.cnav; cRef ||= todayISO(); if (!k) cRef = todayISO(); else if (cMode === 'annee') cRef = (+cRef.slice(0, 4) + k) + cRef.slice(4); else if (cMode === 'mois' || cMode === 'planning') { const [y, mm] = cRef.split('-').map(Number); const d0 = new Date(y, mm - 1 + k, 1); cRef = d0.getFullYear() + '-' + pad(d0.getMonth() + 1) + '-01'; } else cRef = E.addDays(cRef, 7 * k); return render(); }
  const g = e.target.closest('[data-gom]'); if (g) { cMode = 'planning'; cRef = g.dataset.gom + '-01'; return render(); }
});

// ---- 1. Places libres : calendrier de disponibilité
function monthCal(ym, today) {
  const [y, m] = ym.split('-').map(Number), nd = new Date(y, m, 0).getDate(), first = `${ym}-01`, off = (dow(first) + 6) % 7;
  const lo = selA && selB ? (selA < selB ? selA : selB) : selA, hi = selA && selB ? (selA < selB ? selB : selA) : selA;
  let cells = '';
  for (let i = 0; i < off; i++) cells += '<div></div>';
  for (let d = 1; d <= nd; d++) {
    const dt = `${ym}-${pad(d)}`, ab = absentsOn(dt), free = MAX_ABS - ab.length, mine = S.user && ab.includes(S.user);
    const past = dt < today, insel = lo && dt >= lo && dt <= hi;
    const cls = ['pl', past ? 'past' : '', free <= 0 ? 'f0' : free === 1 ? 'f1' : 'f2', mine ? 'mine' : '', insel ? 'insel' : '', dt === today ? 'today' : ''].join(' ');
    cells += `<button class="${cls}" ${past ? 'disabled' : `data-sel="${dt}"`} title="${ab.length ? esc('Absents : ' + ab.join(', ')) : 'Aucun absent'}"><span class="d">${d}</span><span class="fr">${past ? '' : free <= 0 ? 'complet' : free + (free === 1 ? ' place' : ' places')}</span><span class="who">${ab.map(t => `<i style="background:${color(t)}" title="${esc(t)}"></i>`).join('')}</span></button>`;
  }
  const name = new Date(y, m - 1, 1).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  return `<div class="mcal"><h3>${name}</h3><div class="mgrid">${['L', 'M', 'M', 'J', 'V', 'S', 'D'].map(x => `<span class="wd">${x}</span>`).join('')}${cells}</div></div>`;
}
function placesView() {
  const today = todayISO(), base = pMonth || today.slice(0, 7);
  const [y, m] = base.split('-').map(Number), next = new Date(y, m, 1), ym2 = next.getFullYear() + '-' + pad(next.getMonth() + 1);
  let bar = '';
  if (selA) {
    const lo = selB ? (selA < selB ? selA : selB) : selA, hi = selB ? (selA < selB ? selB : selA) : selA, n = daysBetween(lo, hi) + 1;
    const ov = S.user ? overDays({ who: selWho || S.user, from: lo, to: hi }) : [];
    bar = `<div class="selbar"><div><b>${shortDate(lo)}${hi !== lo ? ' → ' + shortDate(hi) : ''}</b> · ${n} jour${n > 1 ? 's' : ''}${selB ? '' : ' <span class="note">· touche une 2e date pour une période</span>'}${ov.length ? `<div class="warn" style="margin:6px 0 0">Complet ${ov.length} jour(s) : ${ov.slice(0, 4).map(shortDate).join(', ')}${ov.length > 4 ? '…' : ''}</div>` : ''}</div><div class="acts"><button data-pose="conge" class="pri">Poser une intention de congés</button><button data-pose="off">Off demandé</button><button data-pose="x">Annuler</button></div></div>`;
  }
  return `${S.user ? '' : '<div class="warn">Choisis ton trigramme (Connecté) pour poser une intention.</div>'}
  <div class="datenav" style="justify-content:space-between;margin-bottom:10px"><button data-pm="-1" aria-label="Mois précédent">◀</button><span class="pleg2"><span><i class="f2"></i>2 places</span><span><i class="f1"></i>1 place</span><span><i class="f0"></i>complet</span><span><i class="mi"></i>tu es déjà absent</span></span><button data-pm="1" aria-label="Mois suivant">▶</button></div>
  <div class="mcals">${monthCal(base, today)}${monthCal(ym2, today)}</div>${bar}`;
}
// ---- 2. Mes congés
function mesView() {
  const me = S.user; if (!me) return '<div class="empty">Choisis ton trigramme (Connecté).</div>';
  const today = todayISO(), y = +(pMonth || today).slice(0, 4), r = S.roster.find(x => x.tri === me) || {}, cw = parseFloat(r.cw), tot = cw > 0 ? Math.round(cw * 7) + (parseInt(r.rel) || 0) : null, n = congeDays(me, y);
  const items = prevAll().filter(p => p.who === me && (p.cat === 'conge' || p.cat === 'off') && p.to >= `${y}-01-01` && p.from <= `${y + 1}-02-28`).sort((a2, b2) => a2.from.localeCompare(b2.from));
  const months = Array.from({ length: 12 }, (_, i) => { const ym = `${y}-${pad(i + 1)}`, nd = new Date(y, i + 1, 0).getDate(); return `<div class="yrow"><span>${new Date(y, i, 1).toLocaleDateString('fr-FR', { month: 'short' })}</span><div class="ytrk">${Array.from({ length: nd }, (_, d) => { const dt = `${ym}-${pad(d + 1)}`, p = prevOn(me, dt)[0], we = [0, 6].includes(dow(dt)); return `<i class="${we ? 'we' : ''}${p && p.status !== 'valide' && p.cat !== 'off' ? ' dem' : ''}${dt < today ? ' past' : ''}" style="${p ? 'background:' + (PCAT[p.cat] ? PCAT[p.cat].c : '#ccc') : ''}" title="${dt}${p ? ' · ' + esc(PCAT[p.cat].l) : ''}"></i>`; }).join('')}</div></div>`; }).join('');
  const step = p => `<div class="steps">${[['prevu', 'Intention posée'], ['officielle', 'Demande officielle'], ['valide', 'Validé']].map(([k, l], i) => { const cur = STEPS.indexOf(p.status === 'a_revoir' ? 'prevu' : p.status); return `<span class="${i < cur ? 'done' : i === cur ? 'cur' : ''}${p.status === 'a_revoir' && i === 0 ? ' rev' : ''}">${l}</span>`; }).join('')}</div>`;
  return `<div class="mesgrid"><div class="box bigc"><span class="note">Congés ${y}</span><div class="big2">${n}<small>${tot ? ' / ' + tot + ' j' : ' j'}</small></div>${tot ? `<div class="hbar"><i style="width:${Math.min(100, n / tot * 100).toFixed(1)}%;background:${color(me)}"></i></div><div class="note">${n > tot ? 'Dépassement de ' + (n - tot) + ' j' : 'Il reste ' + (tot - n) + ' j à poser'}</div>` : '<div class="note">Droits à renseigner dans Réglages</div>'}</div>
  <div class="box"><h2>Mon année ${y}</h2><div class="year">${months}</div></div></div>
  <h2>Mes intentions</h2><div class="cards">${items.map(p => `<div class="card${p.status === 'a_revoir' ? ' revc' : ''}"><h3><span>${esc(PCAT[p.cat].l)} · ${shortDate(p.from)}${p.to !== p.from ? ' → ' + shortDate(p.to) : ''}</span><span class="note">${daysBetween(p.from, p.to) + 1} j</span></h3>${p.cat === 'off' ? '<div class="note">Off demandé : pris en compte lors de la préparation du TdS</div>' : step(p)}${p.note ? `<div class="note">${esc(p.note)}</div>` : ''}${p.status === 'a_revoir' && p.chefNote ? `<div class="warn">Chef CA : ${esc(p.chefNote)}</div>` : ''}<div class="acts" style="margin-top:6px">${p.cat !== 'off' && (p.status === 'prevu' || p.status === 'a_revoir') ? `<button class="pri" data-pv="off" data-id="${p.id}">J'ai fait la demande officielle</button>` : ''}${p.status !== 'valide' || p.cat === 'off' ? `<button data-pv="ann" data-id="${p.id}">Retirer</button>` : ''}</div></div>`).join('') || '<div class="empty">Aucune intention. Va dans « Places libres » pour en poser une.</div>'}</div>`;
}
// ---- 3. File d'attente du chef (premier arrivé, premier servi)
function fileView() {
  const all = prevAll().filter(p => p.cat === 'conge');
  const order = (p) => p.at || '0000 ' + p.from; // import initial : avant toute nouvelle intention
  const sorted = all.slice().sort((a2, b2) => order(a2).localeCompare(order(b2)));
  // conflit : jours où cette intention ferait dépasser 2 absents en ne comptant que les absences arrivées avant elle
  const rank = new Map(sorted.map((p, i) => [p.id, i]));
  const others = prevAll().filter(p => ABS_CATS.includes(p.cat));
  const conflict = p => { const r = []; for (let dt = p.from; dt <= p.to; dt = E.addDays(dt, 1)) { const s = new Set(others.filter(o => o.id !== p.id && o.who !== p.who && o.from <= dt && o.to >= dt && (!rank.has(o.id) || rank.get(o.id) < rank.get(p.id))).map(o => o.who)); if (s.size >= MAX_ABS) r.push([dt, [...s]]); } return r; };
  const off = sorted.filter(p => p.status === 'officielle'), pend = sorted.filter(p => (p.status === 'prevu' || p.status === 'a_revoir') && p.to >= todayISO());
  const card = (p, i) => { const c = conflict(p); return `<div class="qrow${c.length ? ' cf' : ''}"><span class="qn">${p.at ? esc(p.at.slice(8, 10) + '/' + p.at.slice(5, 7) + ' ' + p.at.slice(11)) : 'import'}</span>${triTag(p.who)}<div><b>${esc(PCAT[p.cat].l)} · ${shortDate(p.from)}${p.to !== p.from ? ' → ' + shortDate(p.to) : ''}</b> <span class="note">${daysBetween(p.from, p.to) + 1} j · cycle ${cycleOf(p.from).n} · ${esc(PST[p.status])}</span>${c.length ? `<div class="cfm">Conflit ${c.length} j : déjà ${esc(c[0][1].join(' + '))} absents le ${shortDate(c[0][0])}${c.length > 1 ? '…' : ''}</div>` : ''}${p.status === 'a_revoir' && p.chefNote ? `<div class="note">Message envoyé : ${esc(p.chefNote)}</div>` : ''}</div><div class="acts">${p.status !== 'a_revoir' ? `<button data-pv="rev" data-id="${p.id}">À revoir</button>` : ''}<button class="${p.status === 'officielle' ? 'pri' : ''}" data-pv="ok" data-id="${p.id}">Valider</button></div></div>`; };
  return `${cyclesHTML()}<h2>Demandes officielles faites, à valider (${off.length})</h2><div class="queue">${off.map(card).join('') || '<div class="empty">Rien à valider.</div>'}</div>
  <h2 style="margin-top:16px">Intentions en cours, par ordre d'arrivée (${pend.length})</h2><p class="note" style="margin-top:-6px">Les conflits sont calculés en ne comptant que les absences arrivées avant : la première arrivée est servie.</p><div class="queue">${pend.map(card).join('') || '<div class="empty">Aucune intention en cours.</div>'}</div>`;
}
document.addEventListener('click', e => {
  const gr = e.target.closest('[data-goreq]'); if (gr) { e.preventDefault(); const d0 = gr.dataset.goreq; selA = selB = null; close(); date = d0; tdsMode = 'per'; dMode = false; chefEdit = true; editKind = 'sw'; editSess = uid(); dB = dWith = null; dA = slotOf(S.user, d0) ? d0 : null; location.hash = 'tds'; render(); return; }
  const t = e.target.closest('[data-ptab]'); if (t) { pTab = t.dataset.ptab; return render(); }
  const s = e.target.closest('[data-sel]'); if (s) { const dt = s.dataset.sel, who = s.dataset.who || S.user; if (!selA || selB || who !== (selWho || S.user)) { selA = dt; selB = null; selWho = who; } else selB = dt; return render(); }
  const p = e.target.closest('[data-pose]'); if (p) {
    if (p.dataset.pose === 'x') { selA = selB = selWho = null; return render(); }
    if (!S.user) return toast('Choisis ton trigramme (Connecté)');
    const lo = selB ? (selA < selB ? selA : selB) : selA, hi = selB ? (selA < selB ? selB : selA) : selA, cat = p.dataset.pose;
    if (cat === 'conge' && daysBetween(lo, hi) + 1 > 31) return toast('Plus de 31 jours consécutifs : non autorisé');
    const who = selWho || S.user, forOther = who !== S.user;
    const rs = intentRules(who, cat, lo, hi), hard = rs.filter(r => !r.ok && r.hard), soft = rs.filter(r => !r.ok && !r.hard);
    modal(`Poser une intention · ${PCAT[cat].l}${forOther ? ' · ' + who : ''}`, `${forOther ? `<p class="note">Posée par ${S.user} (chef CA) pour ${who}.</p>` : ''}<p><b>${shortDate(lo)}${hi !== lo ? ' → ' + shortDate(hi) : ''}</b> · ${daysBetween(lo, hi) + 1} jour(s)</p>
    <div class="rbox ${hard.length ? 'ko' : soft.length ? 'mid' : 'ok'}"><b>${hard.length ? 'Intention impossible' : soft.length ? 'Possible, mais une ou plusieurs règles ne sont pas respectées' : 'Toutes les règles sont respectées'}</b>${rulesHTML(rs)}${!hard.length && soft.length ? '<div class="note">Ton intention sera posée et signalée au chef CA, qui décidera (premier arrivé, premier servi).</div>' : ''}</div>
    ${hard.length ? '' : '<div><label for="pnote">Précision (facultatif)</label><input id="pnote" name="note" maxlength="120"></div>'}`, hard.length ? null : f => {
      const it = { id: uid(), who, cat, from: lo, to: hi, note: (f.note || '').trim(), status: 'prevu', at: stamp(), by: S.user, flags: soft.map(r => r.msg.replace(/<[^>]+>/g, '')) };
      S.prevAdds.push(it);
      if (forOther) notify(who, `${S.user} (chef CA) a posé pour toi : ${PCAT[cat].l.toLowerCase()} du ${shortDate(lo)} au ${shortDate(hi)}`, 'absences');
      else notify('chef', `${S.user} a posé une intention de ${PCAT[cat].l.toLowerCase()} du ${shortDate(lo)} au ${shortDate(hi)}${soft.length ? ' · ' + soft.length + ' règle(s) non respectée(s)' : ''}`, 'absences');
      selA = selB = selWho = null; toast(soft.length ? 'Intention envoyée au chef CA, qui décidera' : 'Intention posée');
    }, hard.some(r => /TdS/.test(r.msg) && !r.ok) && cat ? `<button type="button" data-goreq="${lo}">Ouvrir le TdS pour demander un remplacement ou un switch</button>` : '', soft.length ? 'Envoyer quand même au chef CA' : 'Poser l\'intention');
  }
});
function prevGrid() {
  const base = pMonth || date.slice(0, 7);
  const [y, m] = base.split('-').map(Number), nd = new Date(y, m, 0).getDate();
  const days = Array.from({ length: nd }, (_, i) => `${base}-${pad(i + 1)}`), today = todayISO();
  const people = S.roster.map(r => r.tri);
  const mname = new Date(y, m - 1, 1).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  const cy = cycleOf(today) , nx = [1, 2, 3].map(k => cycleOf(E.addDays(cy.start, 28 * k)));
  const cyc = `<div class="cycles">${nx.map(c => { const late = today > c.dl; return `<div class="cyc${late ? ' late' : ''}"><b>Cycle ${c.n}</b> · ${shortDate(c.start)} → ${shortDate(c.end)}<br><span>Dépôt des absences avant le <b>${shortDate(c.dl)}</b> (J-35)${late ? ' · délai dépassé' : ''}</span><br><span class="note">TdS publié le ${shortDate(c.pub)} (J-30)</span></div>`; }).join('')}</div>`;
  const head = `<tr><th class="pn"></th>${days.map(dt => { const wd = dow(dt), we = wd === 0 || wd === 6; return `<th class="${we ? 'we' : ''}${dt === today ? ' td' : ''}${dt < today ? ' past' : ''}${absentsOn(dt).length > MAX_ABS ? ' ovr' : ''}"><span>${['D', 'L', 'M', 'M', 'J', 'V', 'S'][wd]}</span>${+dt.slice(8)}</th>`; }).join('')}</tr>`;
  const rows = people.map(tri => `<tr><th class="pn">${triTag(tri)}</th>${days.map(dt => {
    const ps = prevOn(tri, dt), p = ps[0], wd = dow(dt), we = wd === 0 || wd === 6;
    const st = p ? (p.cat === 'evt' ? `background:#fff;box-shadow:inset 0 0 0 2px #2e7d32` : `background:${PCAT[p.cat] ? PCAT[p.cat].c : '#ddd'};box-shadow:inset 0 -3px 0 ${PCAT[p.cat] ? PCAT[p.cat].b : '#999'}`) : '';
    const cls = [we ? 'we' : '', dt === today ? 'td' : '', dt < today ? 'past' : '', p && p.status !== 'valide' && p.cat !== 'evt' && p.cat !== 'ferie' && p.cat !== 'off' ? 'dem' : '', p && p.status === 'a_revoir' ? 'rev' : '', tri === S.user ? 'mine' : ''].join(' ');
    const tip = ps.map(x => `${PCAT[x.cat] ? PCAT[x.cat].l : x.cat}${x.note ? ' · ' + x.note : ''} (${PST[x.status] || x.status})`).join(' / ');
    return `<td class="${cls}" style="${st}" data-pc="${tri}|${dt}" ${tip ? `title="${esc(tip)}"` : ''}>${p && p.from === dt && p.note ? '<i></i>' : ''}</td>`;
  }).join('')}</tr>`).join('') + `<tr class="absrow"><th class="pn">Absents</th>${days.map(dt => { const n = absentsOn(dt).length; return `<td class="${n > MAX_ABS ? 'over' : n === MAX_ABS ? 'full' : ''}" title="${esc(absentsOn(dt).join(', '))}">${n || ''}</td>`; }).join('')}</tr>`;
  const all = prevAll().filter(p => p.cat === 'conge');
  const mine = all.filter(p => p.who === S.user && p.status !== 'valide' && p.to >= today).sort((x, z) => x.from.localeCompare(z.from));
  const toVal = all.filter(p => p.status === 'officielle'), toCheck = all.filter(p => p.status === 'prevu' && p.to >= today).sort((x, z) => x.from.localeCompare(z.from));
  return `<div class="datenav" style="justify-content:center;margin-bottom:8px"><button data-pm="-1" aria-label="Mois précédent">◀</button><b style="min-width:150px;text-align:center;text-transform:capitalize">${mname}</b><button data-pm="1" aria-label="Mois suivant">▶</button></div>
  <div class="scroll pvt"><table class="prevt"><thead>${head}</thead><tbody>${rows}</tbody></table></div>
  <div class="pleg">${Object.entries(PCAT).map(([k, v]) => `<span><i style="background:${v.c};${k === 'evt' ? 'box-shadow:inset 0 0 0 2px #2e7d32' : ''}"></i>${v.l}</span>`).join('')}<span><i class="hat"></i>Intention, pas encore validée</span><span><i class="revi"></i>À revoir</span></div>`;
}
// 2 absences maximum par jour, tous motifs confondus (congé, off, stage, formation, mission, bureau, intérim)
const MAX_ABS = SITE.maxAbs, ABS_CATS = ['conge', 'mission_hors', 'mission_bora', 'bureau', 'interim']; // l'off n'est pas une absence : c'est un repos
const absentsOn = (dt, extra) => { const s = new Set(prevAll().filter(p => ABS_CATS.includes(p.cat) && p.from <= dt && p.to >= dt).map(p => p.who)); if (extra && extra.from <= dt && extra.to >= dt) s.add(extra.who); return [...s]; };
const overDays = q => { const r = []; for (let dt = q.from; dt <= q.to; dt = E.addDays(dt, 1)) if (absentsOn(dt, q).length > MAX_ABS) r.push(dt); return r; };

// 8 semaines de congés par an = 56 jours (numérotation J1 à J56/56)
const CONGE_AN = SITE.congeAn;
// année de droits : les congés de l'année N se prennent jusqu'à fin février N+1 (NDS §3.2).
// Un congé de janvier/février numéroté au-delà de J1 (ex. « J29 à 35/56 ») est imputé sur l'année précédente.
function droitYear(p) {
  const y = +p.from.slice(0, 4), m = +p.from.slice(5, 7), j = /J\s*0?(\d+)/i.exec(p.note || '');
  if (m <= 2 && j && +j[1] > 1) return y - 1;
  if (p.droit) return +p.droit;
  return y;
}
function congeDays(tri, year) {
  const set = new Set();
  for (const p of prevAll()) if (p.who === tri && p.cat === 'conge' && p.status !== 'refuse' && droitYear(p) === +year) {
    for (let dt = p.from; dt <= p.to; dt = E.addDays(dt, 1)) set.add(dt);
  }
  return set.size;
}
function congeCounter(year) {
  return `<div class="box ccount"><h2>Congés ${year} <span class="note">· droits = semaines par an × 7 + reliquat (8 semaines = 56 j par défaut)</span></h2>${S.roster.map(r => {
    const n = congeDays(r.tri, year), cw = parseFloat(r.cw), rel = parseInt(r.rel) || 0;
    if (!(cw > 0)) return `<div class="hrow cc"><span class="tri" style="background:${color(r.tri)}">${esc(r.tri)}</span><div class="hbar"></div><b>${n} j posés</b><span class="note">droits à renseigner</span></div>`;
    const tot = Math.round(cw * 7) + rel, pct = Math.min(100, n / tot * 100);
    return `<div class="hrow cc"><span class="tri" style="background:${color(r.tri)}">${esc(r.tri)}</span><div class="hbar"><i style="width:${pct.toFixed(1)}%;background:${color(r.tri)}"></i></div><b>${n} / ${tot} j</b><span class="note">${n > tot ? 'dépassement' : `reste ${tot - n} j`}${rel ? ` · dont reliquat ${rel} j` : ''}</span></div>`;
  }).join('')}<p class="note">Jours calendaires de congés posés ou en intention, imputés sur les droits ${year}. Les congés de janvier-février numérotés à la suite de l'année précédente (ex. « J29 à 35/56 ») comptent sur l'année précédente. Droits et reliquats se règlent dans Réglages, profil de chaque contrôleur.</p></div>`;
}
function prevCard(p, acts) {
  const st = PST[p.status] || p.status;
  const c = cycleOf(p.from), ov = [];
  for (let dt = p.from; dt <= p.to; dt = E.addDays(dt, 1)) if (absentsOn(dt).length > MAX_ABS) ov.push(dt);
  return `<div class="card">${ov.length ? `<div class="warn">Plus de ${MAX_ABS} absents : ${ov.length} jour(s), dont le ${shortDate(ov[0])} (${esc(absentsOn(ov[0]).join(', '))})</div>` : ''}<h3><span>${triTag(p.who)} ${esc(PCAT[p.cat].l)}</span><span class="chip ${p.status === 'valide' ? 'c' : ''}">${st}</span></h3><div>${shortDate(p.from)}${p.to !== p.from ? ' → ' + shortDate(p.to) : ''} · ${daysBetween(p.from, p.to) + 1} j · cycle ${c.n}</div>${p.note ? `<div class="note">${esc(p.note)}</div>` : ''}${p.at > E.addDays(c.dl, 0) + ' 99' ? '' : ''}${p.at && p.at.slice(0, 10) > c.dl ? `<div class="warn">Posée après la date limite du cycle (${shortDate(c.dl)})</div>` : ''}${p.status === 'a_revoir' && p.chefNote ? `<div class="warn">Chef CA : ${esc(p.chefNote)}</div>` : p.chefNote ? `<div class="note">Chef CA : ${esc(p.chefNote)}</div>` : ''}<div class="acts" style="margin-top:6px">${acts}</div></div>`;
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-pm]'); if (b) { const base = pMonth || date.slice(0, 7); const [y, m] = base.split('-').map(Number); const d0 = new Date(y, m - 1 + +b.dataset.pm, 1); pMonth = d0.getFullYear() + '-' + pad(d0.getMonth() + 1); return render(); }
  const c = e.target.closest('[data-pc]'); if (c) {
    const [tri, dt] = c.dataset.pc.split('|');
    if (!S.user) return toast('Choisis ton trigramme (Connecté)');
    if (tri !== S.user && !isChef()) return toast('Tu ne peux poser une demande que sur ta ligne');
    const ex = prevOn(tri, dt);
    modal(`Intention d'absence · ${tri}`, `${ex.length ? `<div class="warn">Déjà prévu ce jour : ${ex.map(x => esc(PCAT[x.cat].l + (x.note ? ' · ' + x.note : ''))).join(', ')}</div>` : ''}
    <label>Type</label><div class="seg" style="margin-bottom:10px"><label><input type="radio" name="cat" value="off" checked><span>Off demandé</span></label><label><input type="radio" name="cat" value="conge"><span>Congés</span></label></div>
    <div class="fg"><div><label for="pf">Du</label><input id="pf" name="from" type="date" value="${dt}"></div><div><label for="pt">Au</label><input id="pt" name="to" type="date" value="${dt}"></div></div>
    <div><label for="pnote">Précision (facultatif)</label><input id="pnote" name="note" placeholder="ex. J1 à 7/56" maxlength="120"></div>
    <p class="note">${MAX_ABS} absents maximum par jour, tous motifs confondus. Date limite de dépôt pour ce cycle (${cycleOf(dt).n}) : ${shortDate(cycleOf(dt).dl)}. Congés : 31 jours consécutifs au maximum.</p>`, f => {
      if (!f.from || !f.to || f.to < f.from) return toast('Dates invalides'), false;
      const ov = overDays({ who: tri, from: f.from, to: f.to }); if (ov.length) toast(`Attention : plus de ${MAX_ABS} absents le ${ov.slice(0, 3).map(shortDate).join(', ')}${ov.length > 3 ? '…' : ''}`);
      if (f.cat === 'conge' && daysBetween(f.from, f.to) + 1 > 31) return toast('Plus de 31 jours consécutifs : non autorisé'), false;
      if (f.cat === 'conge') { const r = S.roster.find(x => x.tri === tri) || {}, cw = parseFloat(r.cw); if (cw > 0) { const yr = f.from.slice(0, 4), tot = Math.round(cw * 7) + (parseInt(r.rel) || 0), n = congeDays(tri, yr) + daysBetween(f.from, f.to) + 1; if (n > tot) toast(`Attention : ${n} jours de congés en ${yr} pour ${tot} jours de droits`); } }
      S.prevAdds.push({ id: uid(), who: tri, cat: f.cat, from: f.from, to: f.to, note: f.note.trim(), status: 'prevu', at: stamp(), by: S.user });
    });
    return;
  }
  const pb = e.target.closest('[data-pbar]'); if (pb) {
    const it = prevAll().find(x => x.id === pb.dataset.pbar); if (!it) return;
    const fo = formOfPrev(it); if (fo) { if (!formCan(fo)) return modal('Formation', `<p><b>${esc(fo.titre || FTYPE[fo.type])}</b><br>${fDates(fo)} · ${fo.who.map(esc).join(', ')}</p>`, null); return formEdit(fo); }
    const can = S.user && (it.who === S.user || isChef());
    const info = `<p><b>${esc(it.who)} · ${PCAT[it.cat] ? PCAT[it.cat].l : it.cat}</b><br>${shortDate(it.from)} → ${shortDate(it.to)}${it.cat === 'off' ? '' : ' · ' + esc(PST[it.status] || '')}${it.by ? ' · posé par ' + esc(it.by) : ''}</p>`;
    if (!can) return modal('Absence', info, null);
    modal(`Modifier · ${it.who}`, info + `<div class="row" style="gap:8px"><div><label for="pf">Du</label><input type="date" id="pf" name="from" value="${it.from}"></div><div><label for="pt">Au</label><input type="date" id="pt" name="to" value="${it.to}"></div></div>
      <div><label for="pn">Précision</label><input id="pn" name="note" maxlength="120" value="${esc(it.note || '')}"></div>`, f => {
      if (!f.from || !f.to || f.to < f.from) return toast('Dates incorrectes'), false;
      if (f.from === it.from && f.to === it.to && (f.note || '').trim() === (it.note || '')) return;
      setPrev(it.id, { from: f.from, to: f.to, note: (f.note || '').trim(), status: it.status === 'valide' && !isChef() ? 'prevu' : it.status });
      if (it.who !== S.user) notify(it.who, `${S.user} (chef CA) a modifié ton ${PCAT[it.cat].l.toLowerCase()} : ${shortDate(f.from)} → ${shortDate(f.to)}`, 'absences');
      toast('Modifié');
    }, `<button type="button" class="danger" data-pbdel="${it.id}">✕ Supprimer</button>`);
    return;
  }
  const pd = e.target.closest('[data-pbdel]'); if (pd) {
    const it = prevAll().find(x => x.id === pd.dataset.pbdel); if (!it) return;
    const fo = formOfPrev(it); if (fo) return formDrop(fo, it.who);
    ask('Supprimer cette absence ?', `${it.who} · ${PCAT[it.cat].l} du ${shortDate(it.from)} au ${shortDate(it.to)}`, 'Supprimer', () => {
      setPrev(it.id, { status: 'annule' });
      if (it.who !== S.user) notify(it.who, `${S.user} (chef CA) a supprimé ton ${PCAT[it.cat].l.toLowerCase()} du ${shortDate(it.from)} au ${shortDate(it.to)}`, 'absences');
      close(); render(); toast('Supprimé');
    });
    return;
  }
  const p = e.target.closest('[data-pv]'); if (!p) return;
  const id = p.dataset.id, act = p.dataset.pv;
  { const fo = formOfPrev(prevAll().find(x => x.id === id) || {}); if (fo) { if (!formCan(fo)) return toast('Réservé au chef CA');
    if (act === 'ann') return formDrop(fo, prevAll().find(x => x.id === id).who);
    if (act === 'ok' || act === 'off') { const a0 = formSnap(fo); fo.status = act === 'ok' ? 'confirmee' : 'demandee'; formNotify(a0, fo); save(); toast(act === 'ok' ? 'Formation confirmée' : 'Formation demandée'); return render(); }
    return formEdit(fo); } }
  if (act === 'ann') { setPrev(id, { status: 'annule' }); return render(); }
  const itp = prevAll().find(x => x.id === id);
  if (act === 'off') { setPrev(id, { status: 'officielle', offAt: stamp() }); notify('chef', `${itp.who} a fait la demande officielle : ${PCAT[itp.cat].l} du ${shortDate(itp.from)} au ${shortDate(itp.to)}`, 'absences'); toast('Signalé au chef CA'); return render(); }
  if (!isChef()) return toast('Réservé au chef CA');
  if (act === 'ok') { setPrev(id, { status: 'valide', chefBy: S.user, chefNote: '' }); notify(itp.who, `Ton ${PCAT[itp.cat].l.toLowerCase()} du ${shortDate(itp.from)} au ${shortDate(itp.to)} est validé`, 'absences'); toast('Validé'); return render(); }
  if (act === 'rev') modal('Demander de revoir', `<div><label for="cn">Message au contrôleur (obligatoire)</label><input id="cn" name="cn" placeholder="ex. déjà 2 absents cette semaine, merci de décaler"></div>`, f => { if (!f.cn.trim()) return toast('Message obligatoire'), false; setPrev(id, { status: 'a_revoir', chefNote: f.cn.trim(), chefBy: S.user }); notify(itp.who, `À revoir : ${PCAT[itp.cat].l} du ${shortDate(itp.from)} au ${shortDate(itp.to)} · ${f.cn.trim()}`, 'absences'); });
});


// contrôle des règles pour une intention d'absence (retour immédiat au contrôleur)
function intentRules(who, cat, lo, hi) {
  const out = [], add = (ok, msg, hard) => out.push({ ok, msg, hard });
  const n = daysBetween(lo, hi) + 1, today = todayISO();
  const tdsDays = []; for (let dt = lo; dt <= hi; dt = E.addDays(dt, 1)) if (tdsFor(dt)) tdsDays.push(dt);
  const docs = [...new Set(tdsDays.map(dt => tdsFor(dt).doc))];
  add(!tdsDays.length, tdsDays.length ? `${tdsDays.length > 1 ? tdsDays.length + ' jours déjà inclus' : shortDate(tdsDays[0]) + ' déjà inclus'} dans ${docs.map(dc => `le <b>${esc(dc.ref)}</b> (${esc(dc.version)}, ${shortDate(dc.from)} → ${shortDate(E.addDays(dc.from, dc.weeks.length * 7 - 1))})`).join(' et ')} : passe par un remplacement ou un switch` : 'Période non couverte par un TdS validé', true);
  const mine = prevAll().filter(p => p.who === who && (ABS_CATS.includes(p.cat) || p.cat === 'off') && p.from <= hi && p.to >= lo);
  add(!mine.length, mine.length ? `Tu es déjà absent sur cette période (${esc(PCAT[mine[0].cat].l)} ${shortDate(mine[0].from)} → ${shortDate(mine[0].to)})` : 'Pas de chevauchement avec tes absences', true);
  if (cat === 'conge') add(n <= 31, `Congés : ${n} jour(s) consécutifs (31 maximum)`, true);
  const ov = cat === 'off' ? [] : overDays({ who, from: lo, to: hi });
  if (cat === 'off') add(true, `Un off est un repos, il ne compte pas dans les ${MAX_ABS} absents maximum`); else add(!ov.length, ov.length ? `Déjà ${MAX_ABS} absents ${ov.length} jour(s) : ${ov.slice(0, 3).map(d => shortDate(d) + ' (' + absentsOn(d).filter(t => t !== who).join(', ') + ')').join(', ')}${ov.length > 3 ? '…' : ''}` : `${MAX_ABS} absents maximum par jour : respecté`);
  const cys = [...new Set(Array.from({ length: n }, (_, i) => cycleOf(E.addDays(lo, i)).n))].map(k => Array.from({ length: n }, (_, i) => cycleOf(E.addDays(lo, i))).find(c => c.n === k));
  for (const c of cys) {
    if (cat === 'conge') add(today <= c.dl, today <= c.dl ? `Cycle ${c.n} : congés déposés dans les délais (avant le ${shortDate(c.dl)}, J-35 · NDS §2.12)` : `Cycle ${c.n} : date limite de dépôt des congés dépassée (${shortDate(c.dl)}, J-35 · NDS §2.12)`);
    else add(today <= c.pub, today <= c.pub ? `Cycle ${c.n} : TdS pas encore établi (avant le ${shortDate(c.pub)}), ton off pourra être pris en compte` : `Cycle ${c.n} : TdS déjà établi (${shortDate(c.pub)}), ton off ne pourra être pris en compte que par un switch`);
  }
  if (cat === 'conge') { const r = S.roster.find(x => x.tri === who) || {}, cw = parseFloat(r.cw); if (cw > 0) { const yr = lo.slice(0, 4), tot = Math.round(cw * 7) + (parseInt(r.rel) || 0), used = congeDays(who, yr); add(used + n <= tot, `Droits ${yr} : ${used} + ${n} = ${used + n} j sur ${tot} j`); } }
  return out;
}
const rulesHTML = rs => `<ul class="rules">${rs.map(r => `<li class="${r.ok ? 'ok' : 'ko'}">${r.ok ? '✓' : r.hard ? '⛔' : '⚠'} ${r.msg}</li>`).join('')}</ul>`;


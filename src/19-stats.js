// =====================================================================
// STATISTIQUES DE TRAFIC et RAPPORTS MENSUELS
// Décompte identique au classeur « Vols NTTB … avec stats » de la subdivision contrôle :
//  - mois en heure locale (journée du terrain), mouvements prévus non comptés
//  - IFR = régimes I, Y, Z ; VFR = V
//  - colonnes : arrivées (A), départs (D), transits (S+R+T+V), vols locaux (L), tours de piste (TAG)
//  - mouvements équivalents du mois : A + D + transits + 2 × L + TAG
//  - total Meq cumulé = IFR cumulés + VFR cumulés × min(0,5 ; IFR cumulés / 100 000)
//  - EVA : évacuation sanitaire (indicatif EVA…) pendant les horaires ATS ; EVAH : en dehors (ou notée EVAH, ou fiche MEDEVAC du PV)
// Années sans vols dans ORCA : totaux mensuels repris des classeurs (ref:statshist).
// =====================================================================
const ST_COL = { A: 0, D: 1, S: 2, R: 2, T: 2, V: 2, L: 3 };
const ST_MOIS = ['janv', 'févr', 'mars', 'avr', 'mai', 'juin', 'juil', 'août', 'sept', 'oct', 'nov', 'déc'];
const ST_MOISL = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const stZ = () => ({ I: [0, 0, 0, 0, 0], V: [0, 0, 0, 0, 0], IC: 0, VC: 0, ops: {}, ea: { I: [0, 0, 0, 0, 0], V: [0, 0, 0, 0, 0] }, eh: { I: [0, 0, 0, 0, 0], V: [0, 0, 0, 0, 0] }, em: 0, ehm: 0, src: 'orca' });
const stAdd = (ym, k) => { const [y, m] = ym.split('-').map(Number), d = new Date(y, m - 1 + k, 1); return d.getFullYear() + '-' + pad(d.getMonth() + 1); };
const stLast = ym => { const [y, m] = ym.split('-').map(Number); return ym + '-' + pad(new Date(y, m, 0).getDate()); };
const stMeq = a => a[0] + a[1] + a[2] + 2 * a[3] + a[4];   // mouvements équivalents d'une ligne IFR ou VFR
const stBrut = a => a[0] + a[1] + a[2] + a[3] + a[4];
const stCum = (ci, cv) => ci + cv * Math.min(0.5, ci / 100000);
const stName = ym => ST_MOISL[+ym.slice(5) - 1] + ' ' + ym.slice(0, 4);
function stAtsWin(dt) { const p = (TD.pattern || {})[dow(dt)]; if (!p) return null; const all = [...(p.j1 || []), ...(p.j2 || [])]; if (!all.length) return null; return [Math.min(...all.map(x => P(x[0]))), Math.max(...all.map(x => P(x[1])))]; }
// évacuation sanitaire : 'ea' (EVA) ou 'eh' (EVAH), sinon null
function stEva(v, jour) {
  const cs = String(v.cs || '').toUpperCase().trim(), reg = String(v.reg || '').toUpperCase().trim();
  const med = ((S.days[jour] || {}).med || []).some(m => { const i = String(m.ind || '').toUpperCase().replace(/\s/g, ''); return i && (i === cs || i === reg); });
  if (med || cs.startsWith('EVAH')) return 'eh';
  if (!cs.startsWith('EVA')) return null;
  const w = stAtsWin(jour), t = vLoc(v.d, vKey(v)); if (!w || !t) return 'ea'; const m = P(t);
  return m < w[0] || m > w[1] ? 'eh' : 'ea';
}
const stHasVols = ym => !!((window.VOLS_ARCH || {})[ym] || Object.keys(S.vols || {}).some(d => d.startsWith(ym)));
let stCache = {};
function stMonth(ym) {
  if (stCache[ym] !== undefined) return stCache[ym];
  const H = (window.STATS_HIST || {})[ym.slice(0, 4)], hm = H && H[+ym.slice(5) - 1];
  if (!stHasVols(ym)) return stCache[ym] = hm ? Object.assign(stZ(), JSON.parse(JSON.stringify(hm)), { src: 'hist' }) : null;
  const m = stZ(), L = volsOfMonth(ym).concat(volsOfMonth(stAdd(ym, 1)));
  for (const v of L) {
    if (v.prev || !vKey(v)) continue; const jour = vJour(v); if (jour.slice(0, 7) !== ym) continue;   // sans heure : pas de journée locale, non compté (comme le classeur)
    const r = ['I', 'Y', 'Z'].includes(v.fr) ? 'I' : v.fr === 'V' ? 'V' : null; if (!r) continue;
    const c = ST_COL[v.sens], tag = Math.max(0, parseInt(v.tag) || 0), brut = (c != null ? 1 : 0) + tag;
    if (c != null) m[r][c]++; m[r][4] += tag; if (+v.com) m[r + 'C'] += brut;
    const op = String(v.comp || '?').toUpperCase(); m.ops[op] = (m.ops[op] || 0) + brut;
    const e = stEva(v, jour); if (e) { if (c != null) m[e][r][c]++; m[e][r][4] += tag; }
  }
  // missions : EVA = arrivées et départs appariés ; EVAH = fiches MEDEVAC du PV (sinon appariement des mouvements)
  m.em = Math.min(m.ea.I[0] + m.ea.V[0], m.ea.I[1] + m.ea.V[1]);
  const nd = typeof derogs === 'function' ? derogs(ym + '-01', stLast(ym)).filter(x => x.motif === 'EVAH').length : 0;
  m.ehm = nd || Math.min(m.eh.I[0] + m.eh.V[0], m.eh.I[1] + m.eh.V[1]);
  return stCache[ym] = m;
}
// les 12 mois d'une année (null si aucune donnée), cumul Meq au dernier jour de chaque mois
function stYear(y, upto) {
  const out = []; let ci = 0, cv = 0;
  for (let k = 1; k <= 12; k++) { const ym = y + '-' + pad(k), m = upto && ym > upto ? null : stMonth(ym);
    if (m) { ci += stMeq(m.I); cv += stMeq(m.V); } out.push(m ? Object.assign({ ym, cum: stCum(ci, cv), mi: stMeq(m.I), mv: stMeq(m.V) }, m) : null); }
  return out;
}
const stFmt = (n, d = 0) => (n == null || isNaN(n)) ? '—' : Number(n).toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
const stEvo = (a, b) => b ? (a - b) / b : null;
const stPct = x => x == null ? '—' : (x > 0 ? '+' : '') + (x * 100).toFixed(1).replace('.', ',') + ' %';

// ---------- graphiques (SVG, sans bibliothèque)
const ST_PAL = ['#1f3a5f', '#8a94a3', '#c9d1dc'];
function stLine(series, labels, h = 190) {
  const W = 560, pl = 46, pb = 22, pt = 8, all = series.flatMap(s => s.v.filter(x => x != null)), mx = Math.max(1, ...all) * 1.06;
  const X = i => pl + i * (W - pl - 10) / (labels.length - 1), Y = v => pt + (h - pt - pb) * (1 - v / mx);
  const ticks = [0, .25, .5, .75, 1].map(f => mx * f);
  return `<svg viewBox="0 0 ${W} ${h}" class="stg" role="img">${ticks.map(t => `<line x1="${pl}" x2="${W - 10}" y1="${Y(t)}" y2="${Y(t)}" class="gr"/><text x="${pl - 6}" y="${Y(t) + 3}" text-anchor="end">${stFmt(t)}</text>`).join('')}
    ${labels.map((l, i) => `<text x="${X(i)}" y="${h - 6}" text-anchor="middle">${l}</text>`).join('')}
    ${series.map((s, k) => { const pts = s.v.map((v, i) => v == null ? null : [X(i), Y(v)]); let d = '', on = false; pts.forEach(p => { if (!p) { on = false; return; } d += (on ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1); on = true; });
      return `<path d="${d}" fill="none" stroke="${s.c}" stroke-width="${k ? 1.6 : 2.6}" ${k ? 'stroke-dasharray="4 3"' : ''}/>${k ? '' : pts.filter(Boolean).map(p => `<circle cx="${p[0]}" cy="${p[1]}" r="2.6" fill="${s.c}"/>`).join('')}`; }).join('')}</svg>`;
}
function stBars(groups, labels, h = 190) {
  const W = 560, pl = 40, pb = 22, pt = 8, n = labels.length, gw = (W - pl - 10) / n, k = groups.length, bw = Math.min(14, (gw - 6) / k);
  const mx = Math.max(1, ...groups.flatMap(g => g.v.filter(x => x != null))) * 1.08, Y = v => pt + (h - pt - pb) * (1 - v / mx);
  const ticks = [0, .5, 1].map(f => mx * f);
  return `<svg viewBox="0 0 ${W} ${h}" class="stg" role="img">${ticks.map(t => `<line x1="${pl}" x2="${W - 10}" y1="${Y(t)}" y2="${Y(t)}" class="gr"/><text x="${pl - 6}" y="${Y(t) + 3}" text-anchor="end">${stFmt(t)}</text>`).join('')}
    ${labels.map((l, i) => { const x0 = pl + i * gw + (gw - bw * k) / 2; return groups.map((g, j) => g.v[i] == null ? '' : `<rect x="${(x0 + j * bw).toFixed(1)}" y="${Y(g.v[i]).toFixed(1)}" width="${(bw - 1.5).toFixed(1)}" height="${(Y(0) - Y(g.v[i])).toFixed(1)}" fill="${g.c}" rx="1.5"><title>${esc(g.n)} · ${l} : ${stFmt(g.v[i])}</title></rect>`).join('') + `<text x="${(pl + i * gw + gw / 2).toFixed(1)}" y="${h - 6}" text-anchor="middle">${l}</text>`; }).join('')}</svg>`;
}
const ST_PIE = ['#1f3a5f', '#3f6e9e', '#6fa0c8', '#a9c6e0', '#d6b25e', '#b5793c', '#8a94a3'];
function stPie(parts, size = 150) {
  const tot = parts.reduce((t, p) => t + p.v, 0); if (!tot) return '';
  let a = -Math.PI / 2; const r = 1;
  const arcs = parts.map((p, i) => { const b = a + 2 * Math.PI * p.v / tot, l = b - a > Math.PI ? 1 : 0, s = parts.length === 1 ? `<circle r="1" fill="${p.c}"/>` : `<path d="M0 0L${Math.cos(a).toFixed(4)} ${Math.sin(a).toFixed(4)}A1 1 0 ${l} 1 ${Math.cos(b).toFixed(4)} ${Math.sin(b).toFixed(4)}Z" fill="${p.c}" stroke="#fff" stroke-width=".015"><title>${esc(p.n)} : ${stFmt(p.v)}</title></path>`; a = b; return s; }).join('');
  return `<svg viewBox="-1.02 -1.02 2.04 2.04" width="${size}" height="${size}">${arcs}<circle r=".56" fill="#fff"/><text x="0" y=".08" text-anchor="middle" font-size=".26" font-weight="700" fill="#1d2330">${stFmt(tot)}</text></svg>`;
}
function stOps(m, max = 6) {
  const e = Object.entries(m.ops || {}).sort((a, b) => b[1] - a[1]), top = e.slice(0, max), rest = e.slice(max).reduce((t, x) => t + x[1], 0);
  const L = top.map(([k, v], i) => ({ n: (S.usagers || {})[k] ? `${k} · ${S.usagers[k]}` : k, v, c: ST_PIE[i] })); if (rest) L.push({ n: 'Autres', v: rest, c: '#c9d1dc' }); return L;
}

// ---------- page Statistiques
let stSel = null, stMode = 'mois';   // stMode : 'mois' ou 'an' (vue de l'année entière)
// somme de plusieurs mois (vue à l'année)
function stSum(L) { const z = stZ(), M = L.filter(Boolean); if (!M.length) return null;
  for (const m of M) { ['I', 'V'].forEach(r => m[r].forEach((x, k) => z[r][k] += x)); z.IC += m.IC; z.VC += m.VC; z.em += m.em || 0; z.ehm += m.ehm || 0; for (const o in m.ops || {}) z.ops[o] = (z.ops[o] || 0) + m.ops[o]; }
  z.cum = M.at(-1).cum; z.src = M.some(m => m.src === 'hist') ? 'hist' : 'orca'; return z; }
VIEWS.stats = () => viewSTATS();
function viewSTATS() {
  stCache = {};
  const today = todayISO(), cur = today.slice(0, 7); stSel ||= cur;
  const an = stMode === 'an', y = +stSel.slice(0, 4), cy = +cur.slice(0, 4), mi = +stSel.slice(5) - 1, Y0 = stYear(y), Y1 = stYear(y - 1), Y2 = stYear(y - 2);
  // vue à l'année : de janvier jusqu'au mois en cours (année en cours) ou décembre, comparée à la même période de l'année d'avant
  const lastI = y === cy ? +cur.slice(5) - 1 : 11, m = an ? stSum(Y0.slice(0, lastI + 1)) : Y0[mi], p = an ? stSum(Y1.slice(0, lastI + 1)) : Y1[mi];
  const enCours = an ? y === cy : stSel === cur, nom = an ? 'Année ' + y : stName(stSel), avant = an ? String(y - 1) + (y === cy ? ' (même période)' : '') : stName(stAdd(stSel, -12)).replace(/^\S+ /, '');
  const prevOk = an ? Y1.some(Boolean) : !!(stMonth(stAdd(stSel, -1)) || stMonth(stAdd(stSel, -12))), nextOk = an ? y < cy : stSel < cur;
  const modes = `<div class="vchips stmode"><button type="button" class="vchip" aria-pressed="${!an}" data-stmode="mois">Mois</button><button type="button" class="vchip" aria-pressed="${an}" data-stmode="an">Année</button></div>`;
  const nav = `<div class="datenav">${modes}<button data-stm="-1" aria-label="${an ? 'Année précédente' : 'Mois précédent'}" ${prevOk ? '' : 'disabled'}>◀</button><b class="cap" style="min-width:160px;text-align:center">${nom}</b><button data-stm="1" aria-label="${an ? 'Année suivante' : 'Mois suivant'}" ${nextOk ? '' : 'disabled'}>▶</button></div>`;
  if (!m) return `<div class="top"><h1>Statistiques</h1>${nav}</div><div class="empty">Pas de données de vols pour ${an ? 'l\'année ' + y : stName(stSel)}.</div>`;
  const ib = stBrut(m.I), vb = stBrut(m.V), pib = p ? stBrut(p.I) : null, pvb = p ? stBrut(p.V) : null;
  const part = enCours ? `<span class="note">${an ? 'année' : 'mois'} en cours, à jour au ${shortDate(today)}</span>` : m.src === 'hist' ? '<span class="note">totaux repris du classeur de l\'année</span>' : '';
  const kpi = (lab, v, sub, cls = '') => `<div class="stk ${cls}"><span>${lab}</span><b>${v}</b><em>${sub}</em></div>`;
  const ev = (a, b) => { if (enCours && !an) return 'mois en cours'; const e = stEvo(a, b); return e == null ? 'pas de comparaison' : `<i class="${e >= 0 ? 'up' : 'dn'}">${stPct(e)}</i> vs ${avant}`; };
  const labels = ST_MOIS.map(x => x.charAt(0).toUpperCase() + x.slice(1, 3));
  const ops = stOps(m);
  const evaM = Y0.map(x => x ? x.em : null), evahM = Y0.map(x => x ? x.ehm : null);
  return `<div class="top"><h1>Statistiques</h1>${nav}</div>
  <div class="stkpi">${kpi('Mouvements IFR', stFmt(ib), ev(ib, pib))}${kpi('Mouvements VFR', stFmt(vb), ev(vb, pvb))}${kpi(`Meq cumulés ${y}`, stFmt(m.cum), enCours ? `au ${shortDate(today)}` : ev(m.cum, p && p.cum))}${kpi('Missions EVA · EVAH', `${m.em} · ${m.ehm}`, 'pendant · hors horaires ATS', 'ev')}</div>
  ${part && !enCours ? `<p style="margin:-4px 0 10px">${part}</p>` : ''}
  <div class="stgrid">
    <div class="box"><h3>Mouvements équivalents cumulés</h3>${stLine([{ v: Y0.map(x => x && x.cum), c: ST_PAL[0] }, { v: Y1.map(x => x && x.cum), c: ST_PAL[1] }, { v: Y2.map(x => x && x.cum), c: ST_PAL[2] }], labels)}
      <div class="stlg"><span><i style="background:${ST_PAL[0]}"></i>${y}</span><span><i style="background:${ST_PAL[1]}"></i>${y - 1}</span><span><i style="background:${ST_PAL[2]}"></i>${y - 2}</span></div></div>
    <div class="box"><h3>Mouvements par mois (IFR + VFR)</h3>${stBars([{ n: String(y), v: Y0.map(x => x && stBrut(x.I) + stBrut(x.V)), c: ST_PAL[0] }, { n: String(y - 1), v: Y1.map(x => x && stBrut(x.I) + stBrut(x.V)), c: ST_PAL[2] }], labels)}
      <div class="stlg"><span><i style="background:${ST_PAL[0]}"></i>${y}</span><span><i style="background:${ST_PAL[2]}"></i>${y - 1}</span></div></div>
    <div class="box"><h3>Répartition par exploitant · ${nom}</h3><div class="stpie">${stPie(ops)}<ul>${ops.map(o => `<li><i style="background:${o.c}"></i>${esc(o.n)}<b>${stFmt(o.v)}</b></li>`).join('')}</ul></div></div>
    <div class="box"><h3>Missions EVA et EVAH par mois</h3>${stBars([{ n: 'EVA', v: evaM, c: '#3f6e9e' }, { n: 'EVAH', v: evahM, c: '#b3261e' }], labels)}
      <div class="stlg"><span><i style="background:#3f6e9e"></i>EVA (pendant les horaires ATS)</span><span><i style="background:#b3261e"></i>EVAH (hors horaires ATS)</span></div></div>
  </div>
  <div class="box"><h3>Détail ${an ? 'de l\'année ' + y + (y === cy ? ' (jusqu\'à ' + stName(cur) + ')' : '') : 'de ' + stName(stSel)}</h3><div class="scroll"><table class="ltab sttab"><thead><tr><th></th><th>Arrivées</th><th>Départs</th><th>Transits</th><th>Vols locaux</th><th>Tours de piste</th><th>Total brut</th><th>Dont commerciaux</th><th>Meq</th></tr></thead><tbody>
    ${['I', 'V'].map(r => `<tr><th>${r === 'I' ? 'IFR' : 'VFR'}</th>${m[r].map(x => `<td>${stFmt(x)}</td>`).join('')}<td><b>${stFmt(stBrut(m[r]))}</b></td><td>${stFmt(m[r + 'C'])}</td><td><b>${stFmt(stMeq(m[r]))}</b></td></tr>`).join('')}</tbody></table></div>
    <p class="note">Règles de calcul : mois en heure locale ; vol local compté double en mouvements équivalents (Meq) ; Meq cumulés = IFR cumulés + VFR cumulés × min(0,5 ; IFR cumulés ÷ 100 000). Les jets sont comptés IFR, sauf les militaires (Marine nationale, armée de l'air).</p></div>
  ${!an && licAll() && stSel < cur ? rapportsHTML(stSel, true) : ''}`;
}
document.addEventListener('click', e => {
  const md = e.target.closest('[data-stmode]'); if (md) { stMode = md.dataset.stmode; render(); return; }
  const b = e.target.closest('[data-stm]'); if (b) { const cur = todayISO().slice(0, 7); stSel = stAdd(stSel || cur, +b.dataset.stm * (stMode === 'an' ? 12 : 1)); if (stSel > cur) stSel = cur; render(); }
});

// ---------- rapports mensuels (page Envois aux subdivisions, et rappel dans Statistiques)
const RAP = [
  { k: 'dca', t: 'Récap EVAH', d: 'EVAH de l\'année jusqu\'à la fin du mois, avec le texte du mail', to: 'Chef DCA, Chef subdivision contrôle' },
  { k: 'ext', t: 'Extensions effectives', d: 'Toutes les extensions du mois', to: 'Chef DCA, Chef subdivision contrôle, RSMI' },
  { k: 'hdn', t: 'Relevé des heures de nuit', d: 'Document à faire signer', to: 'Secrétariat SNA' },
  { k: 'stats', t: 'Statistiques du mois', d: 'Décompte des mouvements et comparaison avec l\'année précédente', to: 'Chef DCA, Chef subdivision contrôle, RSMI' },
  { k: 'eva', t: 'Décompte EVA et EVAH', d: 'Mouvements et missions des évacuations sanitaires', to: 'Chef DCA, Chef subdivision contrôle, RSMI' }];
const rapTo = k => ((S.rapDest || {})[k] != null ? S.rapDest[k] : (RAP.find(x => x.k === k) || {}).to || '');
const rapSendYm = () => { const t = todayISO().slice(0, 7); return stAdd(t, -1); };
function rapportsHTML(ym, compact) {
  ym ||= rapSendYm(); const sent = (S.sent || {})[ym] || {}, n = RAP.filter(x => !sent[x.k]).length, chef = isChef(), last = stLast(ym), y = ym.slice(0, 4);
  const act = k => ({
    dca: `<button type="button" class="qk" data-rap="dca|${ym}">Ouvrir le PDF</button><button type="button" class="qk" data-dcam="${ym}-01|${last}">Copier le mail</button>`,
    ext: `<button type="button" class="qk" data-rap="ext|${ym}">Ouvrir le PDF</button><button type="button" class="qk" data-dgx="${ym}-01|${last}">Excel</button>`,
    hdn: `<button type="button" class="qk" data-hdn="${ym}">Télécharger (Word)</button>`,
    stats: `<button type="button" class="qk" data-rap="stats|${ym}">Ouvrir le PDF</button>`,
    eva: `<button type="button" class="qk" data-rap="eva|${ym}">Ouvrir le PDF</button>` })[k];
  if (compact) return `<div class="box"><h3>Documents de ${stName(ym)}</h3><div class="rapdocs">${RAP.map(x => `<div><b>${x.t}</b>${act(x.k)}</div>`).join('')}</div><p class="note">Pour les envoyer : <a href="#exports">Envois aux subdivisions</a>.</p></div>`;
  return `<section class="envm ${n ? 'todo' : 'done'}"><div class="envh"><h2>Rapports mensuels · ${stName(ym).charAt(0).toUpperCase() + stName(ym).slice(1)}</h2><span class="envc">${n ? n + ' à envoyer' : '✓ Tout est envoyé'}</span></div>
    ${compact ? '' : '<p class="note" style="margin:-4px 0 10px">Les documents s\'ouvrent prêts à imprimer : choisir « Enregistrer en PDF ». Les adresses mail sont à mettre par le contrôleur.</p>'}
    <div class="envg rapg">${RAP.map(x => `<div class="envi ${sent[x.k] ? 'ok' : ''}"><div class="envt"><div><b>${x.t}</b><span>${x.d}</span></div></div>
      <div class="rapto"><span>À :</span> ${rapTo(x.k).split(',').map(s => s.trim()).filter(Boolean).map(s => `<em>${esc(s)}</em>`).join('')}${chef ? `<button type="button" class="qk" data-rapto="${x.k}">Modifier</button>` : ''}</div>
      <div class="enva">${act(x.k)}</div><div class="envf">${sent[x.k] ? `<button type="button" class="envs ok" data-envs="${ym}|${x.k}">✓ Envoyé le ${shortDate(sent[x.k])}</button>` : `<button type="button" class="envs" data-envs="${ym}|${x.k}">Marquer envoyé</button>`}</div></div>`).join('')}</div></section>`;
}
document.addEventListener('click', e => {
  const t = e.target.closest('[data-rapto]'); if (t) { if (!isChef()) return toast('Réservé au chef CA'); const k = t.dataset.rapto, x = RAP.find(r => r.k === k);
    return modal('Destinataires · ' + x.t, `<p class="note">Séparés par des virgules. Ce sont des noms ou des fonctions : les adresses restent à mettre dans le mail.</p><input name="to" style="width:100%" value="${esc(rapTo(k))}">`, fd => { (S.rapDest ||= {})[k] = fd.to.trim(); save(); render(); toast('Destinataires enregistrés'); }); }
  const r = e.target.closest('[data-rap]'); if (r) { const [k, ym] = r.dataset.rap.split('|'); stCache = {}; try { ({ dca: () => rapCards(ym, true), ext: () => rapCards(ym, false), stats: () => rapStats(ym), eva: () => rapEva(ym) })[k](); } catch (err) { console.error(err); toast('Document impossible à préparer'); } }
});

// ---------- documents (fenêtre prête à imprimer en PDF)
const RAP_CSS = `@page{size:A4 landscape;margin:10mm}*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{font:11px/1.4 Arial,"Liberation Sans",sans-serif;color:#1d2330;margin:0;padding:14px}
.top{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2.5px solid #1f3a5f;padding-bottom:8px}.top h1{font-size:19px;margin:0;color:#1f3a5f}.top .s{color:#566;font-size:11px;margin-top:3px}.top .r{text-align:right;font-size:11px;color:#566}
.foot{margin-top:10px;font-size:9px;color:#667;display:flex;justify-content:space-between}h2{font-size:12.5px;color:#1f3a5f;margin:14px 0 6px;padding-bottom:3px;border-bottom:1px solid #c9d3e0}h2 span{color:#778;font-weight:normal;font-size:10px}
.sum{display:grid;grid-template-columns:auto 1fr 1fr;gap:26px;align-items:center;margin:12px 0 6px;padding-bottom:10px;border-bottom:1px solid #dde2ea}
.kpi{display:flex;gap:24px}.kpi div{font-size:10.5px;color:#566}.kpi b{display:block;font-size:20px;color:#1d2330}.kpi .w b{color:#b3261e}
.pie{display:flex;gap:10px;align-items:center}.pie h4{margin:0 0 4px;font-size:10px;color:#566}.lg{font-size:9.5px;line-height:1.55}.lg span{display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:4px}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}.card{border:1px solid #dde2ea;border-radius:6px;padding:9px 12px 9px 0;display:grid;grid-template-columns:52px 1fr;break-inside:avoid}.card.ev{border-left:3px solid #b3261e}
.dt{text-align:center;border-right:1px solid #eef1f5;margin-right:10px}.dt b{display:block;font-size:22px;line-height:1.1}.dt span{font-size:10px;color:#667;text-transform:uppercase}
.l1{display:flex;gap:6px;align-items:center;flex-wrap:wrap}.imm{font-weight:bold;font-size:14px}.mot{font-size:10px;font-weight:bold;padding:1px 5px;border-radius:3px;background:#eef2f7;color:#1f3a5f}.mot.EVAH{background:#fbe9e7;color:#b3261e}
.typ{font-weight:bold;font-size:11.5px}.typ.ast{color:#7a2a8a}.typ.fer{color:#1f6f8b}.dur{margin-left:auto;white-space:nowrap}.dur b{font-size:15px}.dur span{color:#778;font-size:10px}
.fs{display:grid;grid-template-columns:repeat(4,1fr);gap:6px 12px;margin-top:8px}.f span{display:block;font-size:9px;color:#7a8494;text-transform:uppercase;letter-spacing:.3px}.f b{font-size:12px}.f b span{display:inline-block;text-transform:none;letter-spacing:0;font-size:10.5px;color:#1d2330}.f b span.chip{color:#1f3a5f}.f b span.chip.Nuit{color:#fff}
.chip{display:inline-block;font-size:10.5px;padding:1px 5px;border-radius:3px;background:#dfe7f2;color:#1f3a5f;font-weight:bold}.chip.Nuit{background:#1f3a5f;color:#fff}.tri{display:inline-block;font-size:10.5px;padding:1px 5px;border-radius:3px;font-weight:bold}
.ko{color:#b3261e}.rem{margin-top:8px;padding-top:6px;border-top:1px dashed #dde2ea;font-size:10.5px}.rem ul{margin:2px 0 0;padding-left:13px;color:#8a2a1e}
table.t{border-collapse:collapse;width:100%;margin-bottom:14px}table.t th,table.t td{border:1px solid #fff;padding:3px 5px;text-align:center;font-size:10.5px}table.t th{font-size:9.5px;font-weight:bold}
.r1{background:#8e2f3b;color:#fff}.r2{background:#ebc6cb;color:#8e2f3b}.r3{background:#f6e3e5}.b1{background:#24507a;color:#fff}.b2{background:#c4d6ea;color:#24507a}.b3{background:#e3ecf6}.g1{background:#3d6b2a;color:#fff}.g2{background:#cbe0b8;color:#3d6b2a}.g3{background:#e6f0dc}.y1{background:#7a6a12;color:#fff}.y2{background:#efe5a6;color:#7a6a12}.y3{background:#faf5d7}
table.t td.m{text-align:left;font-weight:bold;background:#fff}table.t tr.tot td{font-weight:bold;border-top:2px solid #334455}table.t td.b{font-weight:bold}.up{color:#2e7d4f}.dn{color:#b3261e}
.rules{margin-top:6px;font-size:10px;color:#334455}.rules b{color:#1f3a5f}.rules p{margin:2px 0}`;
function rapWin(title, body) {
  const w = window.open('', '_blank'); if (!w) return toast('Fenêtre bloquée : autorise les fenêtres pour ce site');
  w.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${RAP_CSS}</style></head><body>${body}<div class="foot"><span>Généré par ORCA · ${esc(SITE.code)}</span><span>${esc(stamp())}</span></div><script>setTimeout(()=>print(),400)<\/script></body></html>`); w.document.close();
}
const rapHead = (t, s, r) => `<div class="top"><div><h1>${t}</h1><div class="s">${s}</div></div><div class="r">${r}<br>Aérodrome de ${esc(SITE.name || SITE.code)}</div></div>`;
const rapHm = m => `${Math.floor(m / 60)}h${pad(m % 60)}`;
const RAP_CTL = ['#e8a87c', '#a99bc9', '#7fb77e', '#e98fc4', '#6fb3d2', '#e3c74f', '#c9a27e', '#9fb5c9'];
function rapPieSvg(parts) { const tot = parts.reduce((t, p) => t + p[1], 0); if (!tot) return ''; let a = -Math.PI / 2;
  return `<svg width="92" height="92" viewBox="-1 -1 2 2">${parts.map(([, v, c]) => { const b = a + 2 * Math.PI * v / tot, s = v === tot ? `<circle r="1" fill="${c}"/>` : `<path d="M0 0L${Math.cos(a).toFixed(4)} ${Math.sin(a).toFixed(4)}A1 1 0 ${b - a > Math.PI ? 1 : 0} 1 ${Math.cos(b).toFixed(4)} ${Math.sin(b).toFixed(4)}Z" fill="${c}" stroke="#fff" stroke-width=".02"/>`; a = b; return s; }).join('')}<circle r=".55" fill="#fff"/></svg>`; }
// Récap EVAH (année jusqu'à la fin du mois) et extensions effectives (mois) : même présentation, mêmes informations que le tableau
function rapCards(ym, evah) {
  const y = ym.slice(0, 4), last = stLast(ym), list = evah ? derogs(y + '-01-01', last).filter(x => x.rep) : derogs(ym + '-01', last);
  const JS = ['dim', 'lun', 'mar', 'mer', 'jeu', 'ven', 'sam'], dur = l => l.fin != null ? l.fin - l.deb : 0, tot = list.reduce((t, l) => t + dur(l), 0), ec = list.filter(l => l.ecart === 'oui').length;
  const tris = [...new Set(list.map(l => l.tri))], col = t => RAP_CTL[tris.indexOf(t) % RAP_CTL.length];
  const by = f => { const o = {}; list.forEach(l => { o[f(l)] = (o[f(l)] || 0) + dur(l); }); return Object.entries(o).sort((a, b) => b[1] - a[1]); };
  const TC = { 'Fermeture retardée': '#1f6f8b', 'Astreinte de nuit': '#7a2a8a', 'Ouverture anticipée': '#7fb0c4' };
  const pc = by(l => l.tri).map(([k, v]) => [k, v, col(k)]), pt = by(l => l.type).map(([k, v]) => [k, v, TC[k] || '#999']);
  const lg = P0 => `<div class="lg">${P0.map(([k, v, c]) => `<div><span style="background:${c}"></span>${esc(k)} · ${rapHm(v)}</div>`).join('')}</div>`;
  let h = rapHead(evah ? `Récap des EVAH · ${esc(SITE.code)} ${y}` : `Extensions effectives · ${esc(SITE.code)} · ${stName(ym)}`, evah ? 'Évacuations sanitaires hors horaires ATS · dérogations reportées à la DCA (NDS 2023-080)' : 'Toutes les extensions du mois, générées depuis le PV',
    evah ? `À jour au <b>${shortDate(last)}/${y}</b>` : `Du <b>01/${ym.slice(5)}</b> au <b>${shortDate(last)}/${y}</b>`);
  h += `<div class="sum"><div class="kpi"><div><b>${list.length}</b>${evah ? 'EVAH sur l\'année' : 'extensions sur le mois'}</div><div><b>${rapHm(tot)}</b>de dérogation</div><div class="w"><b>${ec}</b>avec écart à la<br>réglementation</div></div>
    <div class="pie">${rapPieSvg(pc)}<div><h4>Répartition par contrôleur</h4>${lg(pc)}</div></div><div class="pie">${rapPieSvg(pt)}<div><h4>Répartition par type</h4>${lg(pt)}</div></div></div>`;
  if (!list.length) h += '<p>Aucune ligne sur la période.</p>';
  let cur = null;
  for (const l of list) {
    const r0 = C(l.dt), mo = l.dt.slice(0, 7);
    if (mo !== cur) { if (cur) h += '</div>'; cur = mo; const g = list.filter(x => x.dt.slice(0, 7) === mo); h += `<h2>${stName(mo).charAt(0).toUpperCase() + stName(mo).slice(1)} <span>· ${g.length} ligne${g.length > 1 ? 's' : ''} · ${rapHm(g.reduce((t, x) => t + dur(x), 0))}</span></h2><div class="grid">`; }
    const rem = String(l.rem || '').split('\n'), p = rem[0] || '', li = rem.slice(1).map(x => x.replace(/^\*\s*/, '')).filter(x => x.trim());
    const F2 = (k, v, c = '') => `<div class="f"><span>${k}</span><b class="${c}">${v}</b></div>`, d = dur(l), typ = /Astreinte/.test(l.type) ? 'ast' : 'fer';
    h += `<div class="card ${l.motif === 'EVAH' ? 'ev' : ''}"><div class="dt"><b>${+l.dt.slice(8)}</b><span>${JS[dow(l.dt)]}</span></div><div>
      <div class="l1"><span class="imm">${esc(l.immat || '')}</span><span class="mot ${esc(l.motif || '')}">${esc(l.motif || '')}</span><span class="typ ${typ}">${esc(l.type || '')}</span><span class="dur"><b>${rapHm(d)}</b> <span>${d}'</span></span></div>
      <div class="fs">${F2('Vacation', r0.empty ? '—' : `${F(r0.tdsStart)} – ${F(r0.tdsEnd)}`)}${F2('Dérogation', `${F(l.deb)} – ${l.fin != null ? F(l.fin) : ''}`)}${F2('Pause', l.pdeb != null ? `${F(l.pdeb)} – ${l.pfin != null ? F(l.pfin) : ''}` : '—')}${F2('ETA / ETD', esc(l.eta || ''))}
      ${F2('Contrôleur', `<span class="chip ${esc(l.aff || '')}">${esc(l.aff || '')}</span> <span class="tri" style="background:${col(l.tri)}">${esc(l.tri || '')}</span>`)}${F2('Écart', esc(l.ecart || ''), l.ecart === 'oui' ? 'ko' : '')}${F2('Comptabilisée', 'oui')}${F2('Report DCA', l.rep ? 'oui' : 'non')}</div>
      ${l.vfy ? '<div class="rem ko">À vérifier</div>' : ''}${p ? `<div class="rem">${esc(p)}${li.length ? `<ul>${li.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}</div>` : ''}</div></div>`;
  }
  if (cur) h += '</div>';
  rapWin(evah ? `Récap EVAHs ${SITE.code} ${y}` : `Extensions effectives ${SITE.code} ${ym}`, h);
}
// tableau coloré du décompte (rouge IFR, bleu VFR, vert cumul, jaune dernière colonne)
function rapTable(title, rows, lastLab, lastVal, totalVal) {
  const sub = ['Ext. → NTTB (A)', 'NTTB → Ext. (D)', 'Transit (T+R+S+V)', 'Vol local (L)', 'TdP (TAG)', 'Total Meq'];
  let h = `<h2>${title}</h2><table class="t"><tr><th></th><th class="r1" colspan="6">Mouvements équivalents IFR</th><th class="b1" colspan="6">Mouvements équivalents VFR</th><th class="g1">Cumul</th><th class="y1">${lastLab[0]}</th></tr>
    <tr><th>Mois</th>${sub.map(s => `<th class="r2">${s}</th>`).join('')}${sub.map(s => `<th class="b2">${s}</th>`).join('')}<th class="g2">Total Meq cumulé</th><th class="y2">${lastLab[1]}</th></tr>`;
  const T = { I: [0, 0, 0, 0, 0], V: [0, 0, 0, 0, 0] }; let lastCum = 0, lsum = 0;
  rows.forEach((m, i) => { const z = m || { I: [0, 0, 0, 0, 0], V: [0, 0, 0, 0, 0] }; ['I', 'V'].forEach(r => z[r].forEach((x, k) => T[r][k] += x)); if (m) lastCum = m.cum; const lv = lastVal(m, i); if (typeof lv === 'number') lsum += lv;
    h += `<tr><td class="m">${ST_MOIS[i].charAt(0).toUpperCase() + ST_MOIS[i].slice(1)}</td>${z.I.map(x => `<td class="r3">${m ? stFmt(x) : ''}</td>`).join('')}<td class="r3 b">${m ? stFmt(stMeq(z.I)) : ''}</td>${z.V.map(x => `<td class="b3">${m ? stFmt(x) : ''}</td>`).join('')}<td class="b3 b">${m ? stFmt(stMeq(z.V)) : ''}</td><td class="g3 b">${m ? stFmt(m.cum) : ''}</td><td class="y3">${lv == null ? '' : stFmt(lv)}</td></tr>`; });
  h += `<tr class="tot"><td class="m">Total</td>${T.I.map(x => `<td class="r3">${stFmt(x)}</td>`).join('')}<td class="r3">${stFmt(stMeq(T.I))}</td>${T.V.map(x => `<td class="b3">${stFmt(x)}</td>`).join('')}<td class="b3">${stFmt(stMeq(T.V))}</td><td class="g3">${stFmt(lastCum)}</td><td class="y3">${stFmt(totalVal != null ? totalVal : lsum)}</td></tr></table>`;
  return h;
}
const RAP_RULES = `<div class="rules"><b>Règles de calcul des mouvements équivalents (Meq)</b>
  <p>• Chaque arrivée (A), départ (D), transit (T+R+S+V) et tour de piste (TAG) compte pour 1 ; un vol local (L) compte pour 2, en IFR comme en VFR.</p>
  <p>• Total Meq cumulé depuis le 1er janvier = IFR cumulés + VFR cumulés × min(0,5 ; IFR cumulés ÷ 100 000).</p>
  <p>• Mois comptés en heure locale. IFR : régimes I, Y et Z ; les jets sont comptés IFR, sauf les militaires. EVA : évacuation sanitaire pendant les horaires ATS ; EVAH : en dehors.</p></div>`;
function rapStats(ym) {
  const y = +ym.slice(0, 4), Y0 = stYear(y, ym), Y1 = stYear(y - 1), mi = +ym.slice(5) - 1, m = Y0[mi], p = Y1[mi];
  if (!m) return toast('Pas de données de vols pour ce mois');
  const ib = stBrut(m.I), vb = stBrut(m.V);
  let h = rapHead(`Statistiques des mouvements · CTR ${esc(SITE.code)} · ${stName(ym)}`, `Cumul de l'année au ${shortDate(stLast(ym))}/${y} · comparaison avec ${y - 1}`, `Mois de <b>${stName(ym)}</b>`);
  h += `<div class="sum" style="grid-template-columns:auto"><div class="kpi"><div><b>${stFmt(ib)}</b>mouvements IFR${p ? ` <span class="${ib >= stBrut(p.I) ? 'up' : 'dn'}">${stPct(stEvo(ib, stBrut(p.I)))}</span>` : ''}</div><div><b>${stFmt(vb)}</b>mouvements VFR${p ? ` <span class="${vb >= stBrut(p.V) ? 'up' : 'dn'}">${stPct(stEvo(vb, stBrut(p.V)))}</span>` : ''}</div><div><b>${stFmt(m.cum)}</b>Meq cumulés ${y}${p ? ` <span class="${m.cum >= p.cum ? 'up' : 'dn'}">${stPct(stEvo(m.cum, p.cum))}</span>` : ''}</div></div></div>`;
  h += rapTable(`Décompte des mouvements CTR ${esc(SITE.code)} ${y}`, Y0, ['', `Meq ${y - 1} (n-1)`], (x, i) => Y1[i] ? Math.round(Y1[i].cum) : null, Y1.filter(Boolean).length ? Math.round(Y1.filter(Boolean).at(-1).cum) : null);
  h += `<h2>Comparatif mensuel avec ${y - 1}</h2><table class="t"><tr><th></th><th class="r1" colspan="3">IFR</th><th class="r1" colspan="3">dont IFR commerciaux</th><th class="b1" colspan="3">VFR</th><th class="g1" colspan="3">Total Meq (cumul)</th></tr><tr><th>Mois</th>${['r2', 'r2', 'b2', 'g2'].map(c => [y, y - 1, 'Évol.'].map(t => `<th class="${c}">${t}</th>`).join('')).join('')}</tr>`;
  const S3 = (a, b, c) => `<td class="${c}">${a == null ? '' : stFmt(a)}</td><td class="${c}">${b == null ? '' : stFmt(b)}</td><td class="${c} ${a != null && b ? (a >= b ? 'up' : 'dn') : ''}">${a != null && b ? stPct(stEvo(a, b)) : ''}</td>`;
  const tot = [0, 0, 0, 0, 0, 0]; Y0.forEach((a, i) => { const b = Y1[i]; if (a) { tot[0] += stBrut(a.I); tot[2] += a.IC; tot[4] += stBrut(a.V); } if (b && a) { tot[1] += stBrut(b.I); tot[3] += b.IC; tot[5] += stBrut(b.V); }
    h += `<tr><td class="m">${ST_MOIS[i].charAt(0).toUpperCase() + ST_MOIS[i].slice(1)}</td>${S3(a && stBrut(a.I), b && stBrut(b.I), 'r3')}${S3(a && a.IC, b && b.IC, 'r3')}${S3(a && stBrut(a.V), b && stBrut(b.V), 'b3')}${S3(a && Math.round(a.cum), b && Math.round(b.cum), 'g3')}</tr>`; });
  h += `<tr class="tot"><td class="m">Total</td>${S3(tot[0], tot[1], 'r3')}${S3(tot[2], tot[3], 'r3')}${S3(tot[4], tot[5], 'b3')}${S3(Math.round(m.cum), p && Math.round(p.cum), 'g3')}</tr></table>${RAP_RULES}`;
  rapWin(`Statistiques ${SITE.code} ${ym}`, h);
}
function rapEva(ym) {
  const y = +ym.slice(0, 4), Y0 = stYear(y, ym);
  const sub = k => { let ci = 0, cv = 0; return Y0.map(m => { if (!m) return null; ci += stMeq(m[k].I); cv += stMeq(m[k].V); return Object.assign({ I: m[k].I, V: m[k].V, cum: stCum(ci, cv) }, { n: k === 'ea' ? m.em : m.ehm }); }); };
  const A = sub('ea'), B = sub('eh'), na = A.reduce((t, x) => t + (x ? x.n : 0), 0), nb = B.reduce((t, x) => t + (x ? x.n : 0), 0), last = r => (r.filter(Boolean).at(-1) || { cum: 0 }).cum;
  let h = rapHead(`Décompte des missions EVA et EVAH · CTR ${esc(SITE.code)} ${y}`, `À jour au ${shortDate(stLast(ym))}/${y} · EVA : évacuation sanitaire pendant les horaires ATS · EVAH : en dehors`, `Mois de <b>${stName(ym)}</b>`);
  h += `<div class="sum" style="grid-template-columns:auto"><div class="kpi"><div><b>${na}</b>missions EVA · ${stFmt(last(A))} Meq</div><div class="w"><b>${nb}</b>missions EVAH · ${stFmt(last(B))} Meq</div></div></div>`;
  h += rapTable('EVA · évacuations sanitaires pendant les horaires ATS', A, ['', 'Missions EVA du mois'], x => x ? x.n : null);
  h += rapTable('EVAH · évacuations sanitaires hors horaires ATS', B, ['', 'Missions EVAH du mois'], x => x ? x.n : null) + RAP_RULES;
  rapWin(`EVA EVAH ${SITE.code} ${ym}`, h);
}

// ---------- classeur « Récap heures de service effectives » déposé : comparaison avec ORCA (rien n'est modifié)
// ORCA calcule les extensions depuis le PV : une différence se corrige dans la fiche du PV, pas en recopiant le classeur.
const xlDate = v => { if (typeof v !== 'number') return null; const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 864e5); return d.toISOString().slice(0, 10); };
const xlHm = v => { if (typeof v === 'number' && v >= 0 && v < 1) { const m = Math.round(v * 1440) % 1440; return pad(Math.floor(m / 60)) + ':' + pad(m % 60); } const s = String(v || '').match(/^(\d{1,2}):(\d{2})/); return s ? pad(+s[1]) + ':' + s[2] : ''; };
async function hrsIntercept(files) {
  const rest = [];
  for (const f of files) {
    let book = null; try { if (window.readXlsxBook) book = await readXlsxBook(await f.arrayBuffer()); } catch (e) { }
    if (book && book['Extensions effectives'] && book['Volume horaire effectif']) { if (!licAll()) { toast('Comparaison des heures réservée au chef CA'); continue; } hrsCompare(f.name, book); }
    else rest.push(f);
  }
  return rest;
}
function hrsCompare(name, book) {
  const E0 = book['Extensions effectives'], col = (r, c) => E0[c + r];
  const rows = []; for (let r = 4; r < 3000; r++) { const dt = xlDate(col(r, 'C')); if (!dt) { if (r > 10 && !col(r, 'C') && !col(r + 1, 'C')) break; continue; }
    rows.push({ dt, immat: col(r, 'F') || '', tri: String(col(r, 'J') || '').trim(), type: String(col(r, 'K') || '').trim(), deb: xlHm(col(r, 'L')), fin: xlHm(col(r, 'M')), dur: +col(r, 'N') || 0 }); }
  const m = name.match(/(\d{2})(\d{2})(20\d{2})/), upto = m ? `${m[3]}-${m[2]}-${m[1]}` : rows.map(x => x.dt).sort().at(-1);
  const O = derogs('2000-01-01', upto).map(l => ({ dt: l.dt, immat: l.immat, tri: l.tri, type: l.type, deb: F(l.deb), fin: l.fin != null ? F(l.fin) : '', dur: l.fin != null ? l.fin - l.deb : 0 }));
  const from = O.length ? O.map(x => x.dt).sort()[0] : upto, X = rows.filter(x => x.dt >= from && x.dt <= upto);
  const mn = t => t ? P(t) : null, close = (a, b) => a == null || b == null ? a === b : Math.min(Math.abs(a - b), 1440 - Math.abs(a - b)) <= 5;
  const same = [], round = [], diff = [], onlyO = [], left = O.slice();
  for (const x of X) { const i = left.findIndex(o => o.dt === x.dt && o.type === x.type); if (i < 0) continue; const o = left.splice(i, 1)[0]; x.o = o;
    if (o.deb === x.deb && o.fin === x.fin && o.tri === x.tri) same.push(x); else if (o.tri === x.tri && close(mn(o.deb), mn(x.deb)) && close(mn(o.fin), mn(x.fin))) round.push(x); else diff.push(x); }
  // même soirée, même contrôleur, mêmes heures mais classée autrement (astreinte / fermeture retardée)
  for (const x of X) { if (x.o) continue; const i = left.findIndex(o => o.dt === x.dt && o.tri === x.tri && close(mn(o.deb), mn(x.deb)) && close(mn(o.fin), mn(x.fin))); if (i >= 0) { x.o = left.splice(i, 1)[0]; diff.push(x); } }
  const onlyX = X.filter(x => !x.o); onlyO.push(...left);
  // volume hors horaires ATS par contrôleur et par mois
  const V = book['Volume service hors ATS'] || {}, MC = ['B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M'], vol = [];
  for (let r = 3; r < 20; r++) { const t = String(V['A' + r] || '').trim(); if (!/^[A-Z]{3}$/.test(t)) continue;
    MC.forEach((c, k) => { const ym = upto.slice(0, 4) + '-' + pad(k + 1); if (ym + '-01' < from || ym > upto.slice(0, 7)) return; const fx = +V[c + r] || 0, fo = O.filter(o => o.tri === t && o.dt.slice(0, 7) === ym).reduce((s, o) => s + o.dur, 0); if (fx !== fo) vol.push({ t, ym, fx, fo }); }); }
  const d = s => shortDate(s), L = (x, o) => `${esc(x.tri)} ${esc(x.deb)}–${esc(x.fin)} (${x.dur}')`;
  const li = (arr, f) => arr.length ? `<ul class="hcl">${arr.map(f).join('')}</ul>` : '';
  const go = dt => `<button type="button" class="qk" data-gopv="${dt}">PV</button>`;
  modal('Comparaison avec le récap des heures', `<p class="note">${esc(name)} · comparé du ${d(from)} au ${d(upto)}/${upto.slice(0, 4)} inclus (date de mise à jour du fichier). Avant le ${d(from)}, ORCA n'a pas de PV : rien à comparer. Rien n'est modifié : une différence se corrige dans la fiche du PV.</p>
    <ul class="iml">
      <li class="s">${vPl(same.length, 'extension identique', 'extensions identiques')}</li>
      ${round.length ? `<li class="s">${vPl(round.length, 'extension identique', 'extensions identiques')} à l'arrondi près (le fichier arrondit aux 5 minutes)</li>` : ''}
      ${diff.length ? `<li class="u">${vPl(diff.length, 'extension', 'extensions')} avec des heures ou un type différents</li>` : ''}
      ${onlyO.length ? `<li class="n">${vPl(onlyO.length, 'extension', 'extensions')} dans ORCA absente${onlyO.length > 1 ? 's' : ''} du fichier</li>` : ''}
      ${onlyX.length ? `<li class="u">${vPl(onlyX.length, 'extension', 'extensions')} du fichier absente${onlyX.length > 1 ? 's' : ''} d'ORCA</li>` : ''}
      ${!diff.length && !onlyO.length && !onlyX.length ? '<li class="s">Tout est identique.</li>' : ''}</ul>
    ${diff.length ? `<h4>Heures ou type différents</h4>${li(diff, x => `<li><b>${d(x.dt)}</b> · ${x.o.type === x.type ? esc(x.type) : `fichier : ${esc(x.type)}, ORCA : ${esc(x.o.type)}`} · fichier ${L(x)} · ORCA ${L(x.o)} ${go(x.dt)}</li>`)}` : ''}
    ${onlyO.length ? `<h4>Dans ORCA, pas dans le fichier</h4>${li(onlyO, o => `<li><b>${d(o.dt)}</b> · ${esc(o.type)} · ${L(o)} ${go(o.dt)}</li>`)}` : ''}
    ${onlyX.length ? `<h4>Dans le fichier, pas dans ORCA</h4>${li(onlyX, x => `<li><b>${d(x.dt)}</b> · ${esc(x.type)} · ${L(x)} ${go(x.dt)}</li>`)}` : ''}
    ${vol.length ? `<h4>Volume hors horaires ATS (minutes)</h4><table class="ltab"><thead><tr><th>Mois</th><th>Contrôleur</th><th>Fichier</th><th>ORCA</th></tr></thead><tbody>${vol.map(v => `<tr><td>${stName(v.ym)}</td><td>${esc(v.t)}</td><td>${v.fx}</td><td>${v.fo}</td></tr>`).join('')}</tbody></table>` : ''}`, null, '', 'Fermer');
}

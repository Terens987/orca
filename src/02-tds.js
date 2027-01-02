// =====================================================================
// TDS
// =====================================================================
// ---------- TDS : vue moderne (semaine en frise horaire, période en grille régulière)
const forceEd = () => editKind === 'chef' && isChef();
let reqA = null;
let tdsMode = 'per', tdsFocus = [], chefEdit = false, editSess = null, editKind = 'req';
let dMode = false, dA = null, dB = null, dWith = null; // demande de remplacement / switch depuis le TdS
const inF = t => !tdsFocus.length || tdsFocus.includes(t);
const WDL = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
const mondayOf = dt => E.addDays(dt, -((dow(dt) + 6) % 7));
const LO = 6 * 60 + 30, HI = 21 * 60 + 15; // échelle 06:30 → 21:15
const pctT = m => ((m - LO) / (HI - LO) * 100).toFixed(2) + '%';
const dim = tri => inF(tri) ? '' : ' dimmed';

function dayTrack(dt, labels) {
  const et = effTds(dt); if (!et) return '<div class="lanes"><div class="trk"></div></div>';
  // une ligne par contrôleur (J1 en haut, J2 en bas) : pas de chevauchement
  return `<div class="lanes">${et.ctrls.map(c => `<div class="trk${dim(c.tri)}">${c.segs.map(s => { const a = P(s.s), b = P(s.e); return a == null || b == null ? '' : `<i class="sg" style="left:${pctT(a)};width:${((b - a) / (HI - LO) * 100).toFixed(2)}%;background:${color(c.tri)}" title="${esc(c.tri)} ${F(a)}–${F(b)}">${labels && b - a >= 110 ? F(a) + '–' + F(b) : ''}</i>`; }).join('')}</div>`).join('')}</div>`;
}

// bandeaux d'une semaine (lundi = mon) : stages/événements en vert, congés en gris
function weekBanners(mon) {
  const sun = E.addDays(mon, 6);
  return tdsEvents().filter(ev => ev.from <= sun && ev.to >= mon && ev.who.some(inF))
    .sort((x, y) => (x.kind === 'stage' ? 0 : 1) - (y.kind === 'stage' ? 0 : 1) || x.from.localeCompare(y.from))
    .map(ev => {
      const s = Math.max(0, daysBetween(mon, ev.from)), e = Math.min(6, daysBetween(mon, ev.to));
      return `<div class="ban ${ev.kind}" style="--a:${s + 2};--b:${e + 3};--ma:${s + 1};--mb:${e + 2}" title="${esc(ev.label)} · ${shortDate(ev.from)} → ${shortDate(ev.to)}"><span>${ev.who.map(esc).join(', ')}</span> ${e - s >= 1 ? `<em>${shortDate(ev.from)} → ${shortDate(ev.to)}</em>` : ''}${esc(ev.label)}</div>`;
    }).join('');
}

// AM = J1 (matin), PM = J2 (après-midi)
const shift = (c, k) => c.role === 'J2' || (!c.role && k === 1) ? 'PM' : 'AM';

// événements partagés TDS + prévisions (stages, formations, événements) sans doublon
function tdsEvents() {
  const base = (TD.events || []).filter(ev => ev.kind !== 'conge');
  const extra = (typeof prevAll === 'function' ? prevAll() : []).filter(p => ['mission_hors', 'mission_bora', 'evt'].includes(p.cat))
    .filter(p => !base.some(ev => ev.who.includes(p.who) && ev.from <= p.to && ev.to >= p.from))
    .map(p => ({ from: p.from, to: p.to, who: [p.who], kind: 'stage', label: p.note || PCAT[p.cat].l, short: p.note || PCAT[p.cat].s, onsite: p.cat !== 'mission_hors', src: 'prev' }));
  // regrouper les mêmes libellés et dates
  const out = [];
  for (const e of extra) { const m = out.find(o => o.label === e.label && o.from === e.from && o.to === e.to); if (m) m.who.push(...e.who); else out.push(e); }
  return base.concat(out);
}
// stages / formations / événements d'un jour
const dayEvents = dt => tdsEvents().filter(ev => ev.from <= dt && ev.to >= dt && ev.who.some(inF));

// absents de la semaine : colonne « Absents » du TdS + congés connus
function weekOff(mon, w) {
  const sun = E.addDays(mon, 6), s = new Set(w ? w.absents : []);
  if (!w) for (const ev of TD.events || []) if (ev.kind === 'conge' && ev.from <= sun && ev.to >= mon) ev.who.forEach(x => s.add(x));
  // colonne Absents = congés uniquement ; un contrôleur au Bureau n'est jamais compté absent
  // TdS publié : sa colonne Absents fait foi ; sinon, congés des prévisions
  if (!w && typeof prevAll === 'function') for (const p of prevAll()) if (p.cat === 'conge' && p.from <= sun && p.to >= mon) s.add(p.who);
  return [...s].filter(x => !(w && w.bureau || []).includes(x));
}
const miniTag = tri => `<span class="tri${dim(tri)}" style="background:${color(tri)}">${esc(tri)}</span>`;
const WIC = { chef: '<path d="m12 3 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.4 6.8 19.1l1-5.8L3.5 9.2l5.9-.9z"/>', abs: '<path d="M8 2v4M16 2v4"/><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M3 10h18M10 14l4 4M14 14l-4 4"/>', bur: '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2M2 13h20"/>' };
const wLab = (k, l) => `<span class="lb2"><svg viewBox="0 0 24 24" aria-hidden="true">${WIC[k]}</svg>${l}</span>`;
const wHead = (w, mon) => `<div class="wn"><b>${esc(w.s)}</b><span>${shortDate(mon)} → ${shortDate(E.addDays(mon, 6))}</span></div>`;
// bilan des heures de la semaine (TdS, pauses exclues) : officiel → actuel si modifié
function weekSum(mon) {
  const rows = S.roster.map(r => { let o = 0, n = 0; for (let i = 0; i < 7; i++) { const dt = E.addDays(mon, i), t = tdsFor(dt), co = t && t.tds.ctrls.find(c => c.tri === r.tri), cn = (ctrlsWith(dt) || []).find(c => c.tri === r.tri); if (co) o += worked(co); if (cn) n += worked(cn); } return { tri: r.tri, o, n }; });
  return `<div class="wsum">${rows.map(x => `<div class="${x.o !== x.n ? 'chg' : ''}${!x.o && !x.n ? ' z' : ''}">${miniTag(x.tri)}<span>${x.o !== x.n ? `<s>${DH(x.o).replace(' h', '')}</s> → ` : ''}<b>${DH(x.n)}</b></span><i class="wsb"><i style="width:${Math.min(100, x.n / 16.8).toFixed(0)}%;background:${color(x.tri)}"></i></i></div>`).join('')}</div>`;
}
function weekCol(mon, w) {
  const off = weekOff(mon, w);
  return `<div class="pcol wcol">${wHead(w, mon)}<div class="wk">${wLab('chef', 'Chef')}${miniTag(w.chef)}</div>${off.length ? `<div class="wk">${wLab('abs', 'Absents')}${off.map(miniTag).join('')}</div>` : ''}${w.bureau.length ? `<div class="wk">${wLab('bur', 'Bureau')}${w.bureau.map(miniTag).join('')}</div>` : ''}</div>`;
}

// astreinte de nuit = contrôleur de l'après-midi (J2) du jour, TdS effectif (modifs comprises)
const astOv = dt => (S.astOv || {})[dt] || '';
const astDefault = dt => { const et2 = effTds(dt); if (!et2) return ''; const c = et2.ctrls.find(x => x.role === 'J2') || et2.ctrls[1]; return c ? c.tri : ''; };
const astreinte = dt => { if (astOv(dt)) return astOv(dt); const et2 = effTds(dt); if (!et2) return ''; const c = et2.ctrls.find(x => x.role === 'J2') || et2.ctrls[1]; return c ? c.tri : ''; };
function viewTDS() {
  const t = tdsFor(date), d = day(), can = isChef(), et = effTds();
  const mon = mondayOf(date), wk = [0, 1, 2, 3, 4, 5, 6].map(i => E.addDays(mon, i));
  const tw = tdsFor(mon) || t;
  const today = todayISO();
  const focusBar = `<div class="chips">${S.roster.map(r => `<button class="fchip${tdsFocus.includes(r.tri) ? ' on' : ''}" data-focus="${esc(r.tri)}" style="--c:${esc(r.color || color(r.tri))}"><span class="dot"></span>${esc(r.tri)}</button>`).join('')}${tdsFocus.length ? '<button class="fchip" data-focus="">Tous</button>' : ''}</div>`;
  const modes = `<div class="tabs" role="tablist"><button role="tab" aria-selected="${tdsMode === 'per'}" data-mode="per">Mois</button><button role="tab" aria-selected="${tdsMode === 'sem'}" data-mode="sem">Semaine</button><button role="tab" aria-selected="${tdsMode === 'ast'}" data-mode="ast">Astreintes de nuit</button></div>`;

  let body = '';
  if (tdsMode === 'ast') {
    const doc = t ? t.doc : null;
    const docTabs = `<div class="tabs doctabs" role="tablist">${tdsTabDocs(doc).map(dc => `<button role="tab" class="${docCls(dc)}" aria-selected="${doc === dc}" data-doc="${esc(dc.from)}">${esc(dc.ref)} · <b>${esc(dc.version.split(' ')[0])}</b>${docMods(dc) ? ` <span class="tag">+${docMods(dc)} modif.</span>` : ''}<span class="note"> · ${shortDate(dc.from)} → ${shortDate(E.addDays(dc.from, dc.weeks.length * 7 - 1))}</span></button>`).join('')}${tdsArchBtn()}</div>`;
    if (doc) {
      const cnt = {};
      const grid = doc.weeks.map((w, wi) => `<div class="pgrid wkb">${weekCol(E.addDays(doc.from, wi * 7), w)}${w.days.map((p, di) => {
        const dt = E.addDays(doc.from, wi * 7 + di), a2 = astreinte(dt), ov = S.days[dt] && S.days[dt].tds;
        if (a2) cnt[a2] = (cnt[a2] || 0) + 1;
        return `<button class="pday ast${dt === date ? ' sel' : ''}${dt === today ? ' today' : ''}${dt < today ? ' past' : ''}${a2 && dim(a2) ? ' dimd' : ''}" data-pick="${dt}" style="--c:${a2 ? color(a2) : 'transparent'}"><span class="dn">${shortDate(dt)}${dt === today ? '<em class="auj">Aujourd\'hui</em>' : ''}${ov ? '<i class="modf" title="Modifié">modifié</i>' : ''}${astOv(dt) ? ' · désigné' : ''}</span><span class="astn">${a2 ? `<span class="tri" style="background:${color(a2)}">${esc(a2)}</span>` : '—'}</span></button>`;
      }).join('')}</div>`).join('');
      body = docTabs + `<div class="asthead"><div><b>Astreintes de nuit · ${esc(doc.ref)}</b> <span class="chip">${esc(doc.version.split(' ')[0])} - proposition</span></div><div class="note">De la fermeture ATS du jour J jusqu'à l'ouverture ATS du jour J+1. Le contrôleur d'astreinte est celui de l'après-midi (J2) : un switch ou un remplacement du PM déplace aussi l'astreinte.</div></div>
      <div class="pgrid phead"><div class="pcol"></div>${WDL.map(x => `<div class="phd">${x}</div>`).join('')}</div>${grid}
      <div class="astsum"><span class="lbl">Nuits d'astreinte sur ce TdS</span>${Object.keys(cnt).sort((x, y) => cnt[y] - cnt[x]).map(k => `<span class="srow">${triTag(k)} <b>${cnt[k]}</b></span>`).join('')}</div>
      <div class="obs"><b>Observations</b><ul><li>Appeler en priorité la ligne ATS. Si pas de réponse, appeler le contrôleur d'astreinte de nuit. En dernier recours, contacter le chef CA.</li>${doc.obs.map(o => `<li>${esc(o)}</li>`).join('')}</ul></div>`;
    } else body = docTabs + '<div class="empty">Pas de TDS intégré pour cette date.</div>';
  } else if (tdsMode === 'sem') {
    const hours = [7, 9, 11, 13, 15, 17, 19, 21];
    const head = `<div class="grow ghead"><div></div><div></div><div class="scale">${hours.map(h => `<span style="left:${pctT(h * 60)}">${pad(h)}h</span>`).join('')}</div></div>`;
    const rows = wk.map((dt, i) => {
      const et2 = effTds(dt), ov = S.days[dt] && S.days[dt].tds;
      const pair = et2 ? et2.ctrls.map((c, k) => `<span class="srow${dim(c.tri)}"><span class="sh">${shift(c, k)}</span><span class="tri" style="background:${color(c.tri)}">${esc(c.tri)}</span></span>`).join('') : '<span class="note">—</span>';
      return `<button class="grow gday${dt === date ? ' sel' : ''}${dt === today ? ' today' : ''}${dt < today ? ' past' : ''}" data-pick="${dt}"><div class="glab"><b>${WDL[i]}</b> ${shortDate(dt)}${ov ? ' <span class="tag">modifié</span>' : ''}</div><div class="gpair">${pair}</div>${dayTrack(dt, true)}</button>`;
    }).join('');
    // heures décomptées de la semaine par contrôleur
    const tot = {};
    for (const dt of wk) { const r = C(dt); if (!r.empty) for (const v of r.vac) tot[v.tri] = (tot[v.tri] || 0) + v.counted; }
    const mx = Math.max(60, ...Object.values(tot));
    const hrs = Object.keys(tot).sort((a, b) => tot[b] - tot[a]).map(k => `<div class="hrow${dim(k)}"><span class="tri" style="background:${color(k)}">${esc(k)}</span><div class="hbar"><i style="width:${(tot[k] / mx * 100).toFixed(1)}%;background:${color(k)}"></i></div><b>${(tot[k] / 60).toFixed(2).replace('.', ',')} h</b></div>`).join('');
    const w = tw && tw.week;
    const side = w ? `<div class="wside">
      <div class="wcard"><span class="lbl">Chef CA</span><div>${triTag(w.chef)} <span class="note">${esc(nameOf(w.chef))}</span></div></div>
      ${weekOff(mon, w).length ? `<div class="wcard"><span class="lbl">Absents · congés</span><div>${weekOff(mon, w).map(triTag).join(' ')}</div>${prevAll().filter(p => p.cat === 'conge' && p.from <= wk[6] && p.to >= mon).map(p => `<div class="note">${esc(p.who)} : ${esc(PCAT[p.cat].l)} du ${shortDate(p.from)} au ${shortDate(p.to)}${p.status === 'valide' ? '' : ' (' + esc(PST[p.status].toLowerCase()) + ')'}</div>`).join('')}</div>` : ''}
      ${w.bureau.length ? `<div class="wcard"><span class="lbl">Bureau</span><div>${w.bureau.map(triTag).join(' ')}</div></div>` : ''}
      ${w.note ? `<div class="wcard"><span class="lbl">Note</span><div class="note">${esc(w.note)}</div></div>` : ''}
      <div class="wcard"><span class="lbl">Heures de vacation · semaine</span>${hrs || '<span class="note">—</span>'}</div></div>` : '';
    body = `<div class="wkhead"><button data-wk="-7" aria-label="Semaine précédente">◀</button><div><b>${tw ? esc(tw.week.s) + ' · ' : ''}${shortDate(mon)} → ${shortDate(wk[6])}</b>${tw ? `<div class="note">${esc(tw.doc.ref)} · ${esc(tw.doc.version)}</div>` : ''}</div><button data-wk="7" aria-label="Semaine suivante">▶</button></div>
    <div class="wkgrid"><div><div class="pgrid wkban">${weekBanners(mon)}</div><div class="gantt">${head}${rows}</div></div>${side}</div>`;
  } else {
    const doc = t ? t.doc : null;
    const docTabs = `<div class="tabs doctabs" role="tablist">${tdsTabDocs(doc).map(dc => `<button role="tab" class="${docCls(dc)}" aria-selected="${doc === dc}" data-doc="${esc(dc.from)}">${esc(dc.ref)} · <b>${esc(dc.version.split(' ')[0])}</b>${docMods(dc) ? ` <span class="tag">+${docMods(dc)} modif.</span>` : ''}<span class="note"> · ${shortDate(dc.from)} → ${shortDate(E.addDays(dc.from, dc.weeks.length * 7 - 1))}</span></button>`).join('')}${tdsArchBtn()}</div>`;
    if (doc) {
      body = docTabs + `<div class="note" style="margin:-4px 0 10px">${esc(doc.version)} · MAJ ${esc(doc.maj)}</div><div class="pgrid phead withsum"><div class="pcol"></div>${WDL.map(x => `<div class="phd">${x}</div>`).join('')}<div class="phd wsh">Heures</div></div>${doc.weeks.map((w, wi) => `<div class="pgrid wkb withsum">${weekCol(E.addDays(doc.from, wi * 7), w)}${weekSum(E.addDays(doc.from, wi * 7))}${w.days.map((p, di) => {
        const dt = E.addDays(doc.from, wi * 7 + di), ov = S.days[dt] && S.days[dt].tds, et2 = effTds(dt);
        const pair = et2.ctrls.map((c, k) => { const st = dMode ? shiftState(dt, c.tri) : ''; return `<span class="srow${dim(c.tri)}${st}" ${dMode && st.includes('pick') ? `data-shift="${dt}|${c.tri}"` : ''}><span class="sh">${shift(c, k)}</span><span class="tri" style="background:${color(c.tri)}">${esc(c.tri)}</span></span>`; }).join('');
        if (chefEdit && S.user && !forceEd()) { // demande : étape 1 ta vacation, étape 2 le collègue
          const me = S.user, iWork = et2.ctrls.some(c => c.tri === me), fut = dt >= today;
          const cells = et2.ctrls.map((c, k) => { const mine = c.tri === me, sel = reqA && reqA.dt === dt && reqA.k === k;
            const swc = editKind === 'sw' && reqA && fut && !iWork && c.tri !== me && !reqChecks({ type: 'switch', by: me, with: c.tri, dateA: reqA.dt, dateB: dt }).some(x => !x.ok && !x.info);
            const can = editKind === 'sw' && reqA ? swc : fut && mine;
            return `<span class="srow${can || sel ? ' can' : ' dimx'}${sel ? ' rsel' : ''}" ${can ? (swc ? `data-rswap="${dt}|${c.tri}"` : `data-rpick="${dt}|${k}"`) : ''}><span class="sh">${shift(c, k)}</span><span class="tri" style="background:${color(c.tri)}">${esc(c.tri)}</span></span>`; }).join('');
          return `<div class="pday rq${dt === today ? ' today' : ''}${fut ? '' : ' past'}"><span class="dn">${shortDate(dt)}${dt === today ? '<em class="auj">Aujourd\'hui</em>' : ''}</span><span class="pair">${cells}</span></div>`;
        }
        if (chefEdit && S.user && dt >= today && (forceEd() || et2.ctrls.some(c => c.tri === S.user))) return `<div class="pday cedit${ov ? ' mod' : ''}${forceEd() ? '' : ' mine'}"><span class="dn">${shortDate(dt)}${dt === today ? '<em class="auj">Aujourd\'hui</em>' : ''}${ov ? '<i class="modf" title="Modifié">modifié</i>' : ''}</span><span class="pair">${et2.ctrls.map((c, k) => !forceEd() && c.tri !== S.user ? `<span class="srow"><span class="sh">${shift(c, k)}</span><span class="tri" style="background:${color(c.tri)}">${esc(c.tri)}</span></span>` : `<span class="srow"><span class="sh">${shift(c, k)}</span><span class="selwrap"><span class="tri" style="background:${color(c.tri)}">${esc(c.tri)} <i>▾</i></span><select data-cset="${dt}|${k}" aria-label="${shift(c, k)} du ${shortDate(dt)}">${slotOptions(dt, k, et2.ctrls)}</select></span></span>`).join('')}</span></div>`;
        return `<button class="pday${dt === date ? ' sel' : ''}${dt === today ? ' today' : ''}${dt < today ? ' past' : ''}" data-pick="${dt}"><span class="dn">${shortDate(dt)}${dt === today ? '<em class="auj">Aujourd\'hui</em>' : ''}${ov ? '<i class="modf" title="Modifié">modifié</i>' : ''}</span><span class="pair">${pair}</span></button>`;
      }).join('')}<div class="lane">${weekBanners(E.addDays(doc.from, wi * 7))}</div></div>`).join('')}
      <div class="legend"><span class="ban stage">Stage, formation, événement</span><span class="lgm"><i class="modf"></i>Jour modifié</span><span class="lgm lgap">Haut : AM · bas : PM</span></div>
      <div class="obs"><b>Observations</b><ul>${doc.obs.map(o => `<li>${esc(o)}</li>`).join('')}</ul></div>`;
    } else body = docTabs + '<div class="empty">Pas de TDS intégré pour cette date. Choisis un TdS ci-dessus.</div>';
  }

  // jour sélectionné
  let dayBox = `<div class="box dsel"><div class="dselh"><h2>${longDate(date)}${d.tds ? ' <span class="chip">modifié</span>' : ''}</h2><div class="acts"><a href="#demandes"><button type="button">Demander un remplacement ou un switch</button></a>${isChef() ? '<a href="#gestion"><button type="button">Gérer ce jour</button></a>' : ''}<a href="#pv"><button class="pri" type="button">Ouvrir le PV</button></a></div></div>`;
  const offToday = S.roster.map(r => [r.tri, prevOn(r.tri, date).filter(p => p.cat !== 'pas_conge')]).filter(x => x[1].length);
  const offHTML = `<div class="dcol"><span class="lbl">Absents et événements</span>${offToday.length ? offToday.map(([t, ps]) => `<div class="drow"><span class="av" style="background:${color(t)}">${esc(t)}</span><span class="dnm">${esc((nameOf(t) || t).split(' ')[0])}</span><span class="abc">${ps.map(p => `<span class="chip2" style="${chipStyle(p)}">${esc(PCAT[p.cat].s || PCAT[p.cat].l)}${p.note && p.cat !== 'conge' ? ' · ' + esc(p.note) : ''}</span>`).join('')}</span></div>`).join('') : '<p class="note">Personne</p>'}</div>`;
  if (!et) dayBox += `<p class="note">Aucun TDS pour ce jour.</p>`;
  else if (true) dayBox += `<div class="dgrid"><div class="dcol"><span class="lbl">En service</span>${et.ctrls.map(c => `<div class="drow"><span class="dsl">${c.role === 'J2' ? 'PM' : 'AM'}</span><span class="av" style="background:${color(c.tri)}">${esc(c.tri)}</span><span class="dnm">${esc((nameOf(c.tri) || c.tri).split(' ')[0])}</span><span class="dhr">${c.segs.map(s => `<span>${s.s}–${s.e}</span>`).join('')}</span></div>`).join('')}</div>`;
  else dayBox += `<div class="vacs">${et.ctrls.map((c, i) => `<div class="card"><div class="fg" style="margin:0"><div><label for="tri${i}">Contrôleur ${esc(c.role || '')}</label><select id="tri${i}" data-tri="${i}" ${can ? '' : 'disabled'}><option value="">—</option>${S.roster.map(x => `<option ${x.tri === c.tri ? 'selected' : ''}>${esc(x.tri)}</option>`).join('')}</select></div>
    <div style="grid-column:span 2"><label for="seg${i}">Plages (ex. 07:00-12:30, 14:00-15:15)</label><input id="seg${i}" data-seg="${i}" value="${esc((c.segs || []).map(s => s.s + '-' + s.e).join(', '))}" ${can ? '' : 'disabled'}></div></div>
    ${can ? `<button class="ghost" data-delctrl="${i}" style="margin-top:6px">Retirer</button>` : ''}</div>`).join('')}</div>`;
  { const a2 = astreinte(date), ov2 = astOv(date); if (a2) dayBox += (`<div class="dcol"><span class="lbl">Astreinte de nuit</span><div class="drow dast">${isChef() ? `<span class="selwrap av-w"><span class="av" style="background:${color(a2)}">${esc(a2)}</span><select data-astov="${date}" aria-label="Changer l'astreinte de nuit"><option value="">${esc(astDefault(date))} · contrôleur de l'après-midi (par défaut)</option>${S.roster.map(r => `<option value="${esc(r.tri)}" ${ov2 === r.tri ? 'selected' : ''}>${esc(r.tri)}${r.first ? ' · ' + esc(r.first) : ''}</option>`).join('')}</select></span>` : `<span class="av" style="background:${color(a2)}">${esc(a2)}</span>`}<span class="dnm">${esc((nameOf(a2) || a2).split(' ')[0])}</span></div><p class="note">De la fermeture ATS à l'ouverture du lendemain · ${ov2 ? 'désigné par le chef CA' : 'contrôleur de l\'après-midi'}${isChef() ? '. Touche le trigramme pour changer.' : ''}</p></div>`); }
  if (et) dayBox += offHTML + '</div>'; else dayBox += offHTML;
  if (can && false) dayBox += `<div class="acts" style="margin-top:10px">${et && !d.tds ? '<button data-a="override">Modifier ce jour (échange, remplacement)</button>' : ''}${d.tds ? '<button data-a="addctrl">+ Contrôleur</button>' : ''}${d.tds && t ? '<button data-a="official">Revenir au TDS officiel</button>' : ''}${!t ? '<button data-a="copytds">Copier le TDS de la veille</button><button data-a="ref">Charger le scénario de test</button>' : ''}</div>`;
  dayBox += '</div>';

  if (dMode) dMode = false;
  const stepBar = chefEdit && !forceEd() ? `<div class="rqstep">${editKind === 'remp' ? '<b>Remplacement</b> · touche <b>ta vacation</b>, puis choisis le collègue qui la prend.' : !reqA ? '<b>Switch</b> · 1. Touche <b>ta vacation</b> à échanger.' : `<b>Switch</b> · 2. Ta vacation ${slotOf(S.user, reqA.dt) || ''} du ${DJ[dow(reqA.dt)]} ${shortDate(reqA.dt)} : touche la <b>vacation du collègue</b> que tu prends en échange (seules les vacations compatibles sont en couleur). <button type="button" class="ghost" data-rreset>↺ Changer</button>`}</div>` : '';
  const dBtn = chefEdit ? `${forceEd() && (S.undo || []).length ? '<button data-undo>↺ Annuler la dernière modification</button>' : ''}<button class="pri" data-chefedit>${forceEd() ? '✓ Terminer les modifications' : '✓ Terminer'}</button>`
    : S.user ? `<span class="modm"><button type="button" data-modmenu>✎ Modifier ▾</button><span class="modlist" hidden><button type="button" data-chefedit="sw"><b>⇄ Switch</b></button><button type="button" data-chefedit="remp"><b>→ Remplacement</b></button>${isChef() ? `<button type="button" data-chefedit="chef"><b>✎ Modification imposée</b><small>chef CA · appliquée tout de suite</small></button>` : ''}</span></span>` : '';
  return `<div class="top"><h1>Tableau de service</h1>${dateNav()}</div>
  ${mailTodoHTML()}<div class="tdsbar">${modes}${dBtn}${focusBar}</div>${stepBar}${dMode ? demandPanel() : ''}${tdsMode !== 'sem' && t && t.doc.status === 'prop' ? avisBox(t.doc) : ''}${body}${dMode ? '' : dayBox}${rulesBox()}`;
}
const setVer = (ref, ver) => { const doc = TD.docs.find(x => x.ref === ref); if (!doc || !ver) return; doc.version = ver.v; doc.maj = ver.maj; if (!(S.props || []).includes(doc)) { S.docVer ||= {}; S.docVer[ref] = { v: ver.v, maj: ver.maj }; } };
document.addEventListener('click', e => {
  const u = e.target.closest('[data-undo]'); if (u) { const s = (S.undo || []).pop(); if (!s) return; const d = day(s.dt); if (s.prev) d.tds = s.prev; else delete d.tds; log(d, 'tds', 'Annulation de la dernière modification', '', ''); S.mailTodo = s.mail; setVer(s.ref, s.ver); save(); toast('Dernière modification annulée'); return render(); }
  const ca = e.target.closest('[data-amail="cancel"]'); if (ca) { const ref = ca.dataset.ref, pend = (S.mailTodo || []).filter(x => x.ref === ref && !x.sent);
    return ask('Annuler ces modifications ?', `Les ${pend.length} modification(s) du ${ref} non envoyées seront annulées : les jours reviennent au TdS d'origine et la version d'avant est rétablie.`, 'Tout annuler', () => {
      for (const x of pend) { const m = String(x.why).match(/(\d{2})\/(\d{2})/); const dt0 = x.dt || (m && [...TD.docs.find(y => y.ref === ref) ? [0] : []].length ? (() => { const doc = TD.docs.find(y => y.ref === ref); for (let i = 0; i < doc.weeks.length * 7; i++) { const z = E.addDays(doc.from, i); if (z.slice(5) === m[2] + '-' + m[1]) return z; } return null; })() : null);
        if (dt0 && S.days[dt0] && S.days[dt0].tds) { const h = (S.days[dt0].hist || []).filter(y => y.key === 'tds').pop(); if (!h || /chef CA|Annulation/.test(h.what)) { delete S.days[dt0].tds; log(S.days[dt0], 'tds', 'Modification annulée (retour au TdS d\'origine)', '', ''); } } }
      const first = pend.find(x => x.prevV); const n = parseInt(String(pend[0].v).replace(/^V/, '')) || 2;
      setVer(ref, first ? first.prevV : { v: `V${n - 1} - validée`, maj: '' });
      S.mailTodo = S.mailTodo.filter(x => !pend.includes(x)); S.undo = (S.undo || []).filter(s => s.ref !== ref);
      close(); save(); toast('Modifications annulées'); render(); });
  }
});
document.addEventListener('click', e => { const mm = e.target.closest('[data-modmenu]'); const l = document.querySelector('.modlist'); if (mm) { if (l) l.hidden = !l.hidden; return; } if (l && !l.hidden && !e.target.closest('.modlist')) l.hidden = true; });
document.addEventListener('click', e => { const b = e.target.closest('[data-chefedit]'); if (!b) return; if (!chefEdit) editKind = b.dataset.chefedit === 'chef' && isChef() ? 'chef' : b.dataset.chefedit === 'remp' ? 'remp' : 'sw'; chefEdit = !chefEdit; reqA = null; editSess = chefEdit ? uid() : null; render(); });
// modification directe par le chef : on remplace le trigramme, tout est recalculé (règles, heures, astreinte) et le TdS passe à la version suivante
document.addEventListener('change', e => {
  const s = e.target.closest('[data-cset]'); if (!s) return;
  if (!forceEd()) { const [dt0] = s.dataset.cset.split('|'), w0 = s.value; s.value = S.user; return ctrlReqDialog(dt0, w0); }
  const [dt, k] = s.dataset.cset.split('|'), et = effTds(dt), prop = JSON.parse(JSON.stringify(et.ctrls)), was = et.ctrls.map(c => c.tri).join('/');
  const old = prop[+k].tri; prop[+k].tri = s.value;
  if (prop[0].tri === prop[1].tri) { const o = prop[1 - k]; o.tri = old; } // même contrôleur matin et après-midi : on échange les deux
  const now = prop.map(c => c.tri).join('/'); if (now === was) return render();
  const d = day(dt), off0 = tdsFor(dt), snap = { dt, prev: d.tds ? JSON.parse(JSON.stringify(d.tds)) : null, ref: off0 && off0.doc.ref, ver: off0 && { v: off0.doc.version, maj: off0.doc.maj }, mail: JSON.parse(JSON.stringify(S.mailTodo || [])) };
  (S.undo ||= []).push(snap); if (S.undo.length > 30) S.undo.shift();
  log(d, 'tds', 'Modification directe chef CA', was, now);
  const off = tdsFor(dt), offT = off ? off.tds.ctrls.map(c => c.tri).join('/') : '';
  if (now === offT) { // retour au TdS d'origine : plus de modification pour ce jour
    delete d.tds;
    const t = off.doc, mine = (S.mailTodo || []).filter(x => x.ref === t.ref && x.dt === dt && !x.sent && x.sess === editSess);
    const first = mine.find(x => x.prevV);
    S.mailTodo = (S.mailTodo || []).filter(x => !mine.includes(x));
    if (first) { const rest = S.mailTodo.filter(x => x.ref === t.ref && x.sess === editSess && !x.sent); if (rest.length) rest[0].prevV = first.prevV; else { t.version = first.prevV.v; t.maj = first.prevV.maj; if (S.docVer && S.docVer[t.ref]) { if (/^V2? ?-|^V1 /.test(first.prevV.v) && false) {} S.docVer[t.ref] = { v: first.prevV.v, maj: first.prevV.maj }; } } }
    for (const tt of new Set(was.split('/').concat(now.split('/')))) if (tt !== S.user) notify(tt, `TdS du ${shortDate(dt)} : retour à l'original (${now})`, 'tds');
    save(); toast('Retour au TdS d\'origine pour ce jour'); return render();
  }
  const info = chgInfo(dt, was.split('/'), now.split('/'), () => { d.tds = { ctrls: prop }; });
  S.pubs.push({ at: stamp(), by: S.user, note: `${shortDate(dt)} : ${was} → ${now}` });
  for (const t of new Set(was.split('/').concat(now.split('/')))) if (t !== S.user) notify(t, `TdS modifié par ${S.user} (chef CA) : ${chgText(dt, was.split('/'), now.split('/'))}`, 'tds');
  bumpVer(dt, chgText(dt, was.split('/'), now.split('/')), editSess, info);
  save(); toast(info.ko.length ? `Modifié · ${info.ko.length} règle(s) non respectée(s)` : 'TdS modifié · règles respectées'); render();
});
document.addEventListener('change', e => {
  const s = e.target.closest('[data-astov]'); if (!s) return;
  if (!isChef()) return toast('Réservé au chef CA');
  const dt = s.dataset.astov; S.astOv = S.astOv || {};
  const was = astreinte(dt);
  if (s.value) { S.astOv[dt] = s.value; notify(s.value, `Tu es désigné d'astreinte de nuit le ${shortDate(dt)} (fermeture ATS → ouverture du lendemain)`, 'tds'); }
  else delete S.astOv[dt];
  if (astreinte(dt) !== was) bumpVer(dt, `${DJ[dow(dt)]} ${shortDate(dt)} · astreinte de nuit : ${astreinte(dt)} remplace ${was}`);
  save(); toast('Astreinte de nuit mise à jour'); render();
});
document.addEventListener('click', e => {
  const m = e.target.closest('[data-mode]'); if (m) { tdsMode = m.dataset.mode; return render(); }
  const f = e.target.closest('[data-focus]'); if (f) { const t = f.dataset.focus; tdsFocus = !t ? [] : tdsFocus.includes(t) ? tdsFocus.filter(x => x !== t) : tdsFocus.concat(t); return render(); }
  const dc = e.target.closest('[data-doc]'); if (dc) { const d0 = dc.dataset.doc, today = todayISO(); const doc = TD.docs.find(x => x.from === d0); const end = E.addDays(d0, doc.weeks.length * 7 - 1); date = today >= d0 && today <= end ? today : d0; return render(); }
  const p = e.target.closest('[data-pick]'); if (p) { date = p.dataset.pick; return render(); }
  const w = e.target.closest('[data-wk]'); if (w) { date = E.addDays(date, +w.dataset.wk); return render(); }
});
document.addEventListener('change', e => {
  const t = e.target, d = day();
  if (t.dataset.tri != null) { const c = d.tds.ctrls[+t.dataset.tri]; log(d, 'tds', 'Contrôleur', c.tri, t.value); c.tri = t.value; save(); render(); }
  if (t.dataset.seg != null) {
    const c = d.tds.ctrls[+t.dataset.seg];
    const segs = t.value.split(/[,;]+/).map(x => x.trim()).filter(Boolean).map(x => x.split(/\s*[-–]\s*/)).map(([a, b]) => ({ s: normT(a), e: normT(b) }));
    if (segs.some(s => !s.s || !s.e)) { toast('Format attendu : 07:00-12:30, 14:00-15:15'); return; }
    log(d, 'tds', 'Plages ' + c.tri, (c.segs || []).map(s => s.s + '-' + s.e).join(', '), segs.map(s => s.s + '-' + s.e).join(', '));
    c.segs = segs; save(); render();
  }
});
document.addEventListener('click', e => {
  const b = e.target.closest('[data-delctrl]'); if (!b) return;
  const d = day(), c = d.tds.ctrls[+b.dataset.delctrl]; log(d, 'tds', 'Contrôleur retiré', c.tri, ''); d.tds.ctrls.splice(+b.dataset.delctrl, 1); save(); render();
});
function copyTDS() {
  const prev = effTds(E.addDays(date, -1));
  if (!prev) return toast('Pas de TDS la veille');
  const d = day(); d.tds = JSON.parse(JSON.stringify(prev)); log(d, 'tds', 'Copie du TDS de la veille', '', ''); save(); render();
}
function loadRef() {
  const d = day();
  if ((d.tds && d.tds.ctrls.length) || (d.ats || []).length || (d.med || []).length) {
    modal('Remplacer les données du jour ?', '<p>Le TDS, les horaires ATS et les MEDEVAC de ce jour seront remplacés par le scénario de test.</p>', () => { applyRef(); });
    return;
  }
  applyRef(); save(); render();
}
function applyRef() {
  for (const t of ['BQT', 'TNS']) if (!S.roster.some(r => r.tri === t)) S.roster.push({ tri: t, name: '' });
  const d = day();
  d.tds = { ctrls: [{ tri: 'BQT', segs: [{ s: '07:00', e: '12:30' }, { s: '14:00', e: '15:15' }] }, { tri: 'TNS', segs: [{ s: '12:30', e: '14:00' }, { s: '15:15', e: '20:45' }] }] };
  d.ats = [{ id: uid(), type: 'ext', vol: 'VT923', route: 'NTAT 1920 2100 NTAA', mvt: '21:00', fact: 'deg' }];
  d.med = [{ id: uid(), ind: 'RHL15', ctrl: 'TNS', bria: '21:36', info: '22:10', sslia: '1', lastInsp: '', tot: '23:41' }];
  log(d, 'pv', 'Chargement du scénario de test', '', '');
}


// ---------- tous les tableaux de service : en cours, à venir, passés ; un clic ouvre le TdS à son premier jour
// débuts des TdS enregistrés (officiels et V0 en discussion), triés : pour passer d'un TdS à l'autre avec les flèches
function tdsStarts() { return [...new Set((TD.docs || []).map(d => d.from).concat((S.props || []).filter(p => p.status === 'prop').map(p => p.from)))].filter(Boolean).sort(); }
VIEWS.tdslist = () => {
  const today = todayISO(), endOf = d => E.addDays(d.from, d.weeks.length * 7 - 1);
  const docs = (TD.docs || []).map(d => ({ d, v0: false })).concat((S.props || []).filter(p => p.status === 'prop' && !(TD.docs || []).some(x => x.ref === p.ref)).map(d => ({ d, v0: true })));
  const card = ({ d, v0 }) => { const e = endOf(d), now = d.from <= today && e >= today, ver = String(d.version || '').split(' ')[0];
    return `<button type="button" class="tdl${now ? ' tdl-now' : ''}${e < today ? ' tdl-past' : ''}" data-tdlgo="${d.from}"><span class="tdl-r">${esc(d.ref)}</span><span class="tdl-v">${esc(v0 ? 'V0 en discussion' : ver)}</span><span class="tdl-d">${shortDate(d.from)} → ${shortDate(e)}</span>${now ? '<span class="tdl-p">En cours</span>' : ''}<span class="tdl-w">${d.weeks.length} semaines</span></button>`; };
  const cur = docs.filter(x => x.d.from <= today && endOf(x.d) >= today), fut = docs.filter(x => x.d.from > today).sort((a, b) => a.d.from.localeCompare(b.d.from)), past = docs.filter(x => endOf(x.d) < today).sort((a, b) => b.d.from.localeCompare(a.d.from));
  const sec = (t, l) => l.length ? `<h2 class="vsec">${t} <span>${l.length}</span></h2><div class="tdlg">${l.map(card).join('')}</div>` : '';
  return `<div class="vhead"><div><h1>Tous les tableaux de service</h1><p class="vdate">Touche un TdS pour l'ouvrir à son premier jour.</p></div><div class="vnav"><a class="btnlike" href="#tds">← Retour au TdS</a></div></div>
    ${sec('En cours', cur)}${sec('À venir', fut)}${sec('Passés', past)}${docs.length ? '' : '<p class="vempty">Aucun tableau de service enregistré.</p>'}`;
};
document.addEventListener('click', e => { const b = e.target.closest('[data-tdlgo]'); if (!b) return; date = b.dataset.tdlgo; location.hash = '#tds'; });

// TdS terminés : rangés dans « Archives » (rien n'est effacé ; un TdS archivé reste consultable)
let tdsShowArch = false;
const tdsEnd = dc => E.addDays(dc.from, dc.weeks.length * 7 - 1);
const tdsArchived = () => TD.docs.filter(dc => tdsEnd(dc) < todayISO());
function tdsTabDocs(cur) { return TD.docs.filter(dc => tdsShowArch || dc === cur || tdsEnd(dc) >= todayISO()); }
function tdsArchBtn() { const n = tdsArchived().length; return n ? `<button class="tdsarch" data-tdsarch="1" aria-pressed="${tdsShowArch}">${tdsShowArch ? 'Masquer les archives' : 'Archives · ' + n}</button>` : ''; }
document.addEventListener('click', e => { if (!e.target.closest('[data-tdsarch]')) return; tdsShowArch = !tdsShowArch; if (typeof render === 'function') render(); });

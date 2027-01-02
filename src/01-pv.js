// =====================================================================
// PV JOURNALIER
// =====================================================================
// propositions d'événements (communes à tous) et ajouts rapides (propres à chaque contrôleur)
const EV_OLD = ['Panne : ', 'Visite : ', 'Arrêt station ADS-B (maintenance)', 'Matériel à commander : ', 'Coupure électrique, passage sur groupe électrogène', 'Balisage lumineux : ', 'Péril animalier sur piste', 'Intervention SSLIA : ', 'Travaux sur l\'aire de mouvement : ', 'Fréquence brouillée / perturbée', 'Panne radio : ', 'Météo : ', 'Information transmise au BRIA : ', 'Appel téléphonique : '];
const EV_DEFAULT = ['Bonbonnes à commander : ', 'Bonbonnes reçues : ', 'Balisage HS', 'Panne Internet', 'FNE : '];
S.evCat ||= [];
if (JSON.stringify(S.evCat) === JSON.stringify(EV_OLD)) S.evCat = [];  // ancienne liste d'exemples retirée
S.evCat = S.evCat.filter(q => q !== 'Bon de commande : ' && q !== 'Bon reçu : ');  // mauvaise transcription corrigée (bonbonnes)
for (const k in S.quickBy) S.quickBy[k] = S.quickBy[k].filter(q => q !== 'Bon de commande : ' && q !== 'Bon reçu : ');
for (const q of EV_DEFAULT) if (!S.evCat.includes(q)) S.evCat.push(q);
for (const k in S.quickBy) if (JSON.stringify(S.quickBy[k]) === JSON.stringify(['Panne : ', 'Visite : '])) delete S.quickBy[k];
S.quickBy ||= {};
const myQuick = () => S.quickBy[S.user || '?'] || [];
const setMyQuick = l => { S.quickBy[S.user || '?'] = l; save(); };
function viewPV() {
  const d = day(), r = C();
  const head = `<div class="top"><div><h1 class="cap1" title="PV du ${longDate(date)}">${longDate(date).replace(/ \d{4}$/, '')} ${typeof vRelBadge === 'function' && date !== todayISO() ? vRelBadge(date) : ''}</h1><div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap;align-items:center">${srcTds()}${S.user ? `<span class="note">Saisie en tant que ${triTag(S.user)}</span>` : '<span class="note" style="color:var(--warn)">Choisis ton trigramme (menu « Connecté ») pour signer les saisies.</span>'}</div></div>${pvNav()}</div>` + pvPast();
  if (r.empty) return head + `<div class="empty">Aucun tableau de service pour ce jour (TDS intégrés : du 30/11/2026 au 21/02/2027).<br><br><a href="#tds"><button class="pri" type="button">Voir les tableaux de service</button></a></div>`;

  const ext = r.mainExt;
  // bandeau de la journée : frise horaire + équipe
  const allW = r.vac.flatMap(v => v.work.concat(v.pause)).filter(w => w.e != null);
  const lo = Math.min(r.openReal, ...allW.map(w => w.s)) - 20, hi = Math.max(r.closeFinal || r.closeInitial, ...allW.map(w => w.e)) + 20, sp = hi - lo;
  const pc = m => ((m - lo) / sp * 100).toFixed(2) + '%';
  const nowM = date === todayISO() ? (() => { const n = new Date(); return n.getHours() * 60 + n.getMinutes(); })() : null;
  // repères : heures de prise, de relève et de fin (on saute celles qui se toucheraient)
  const bornes = [...new Set(allW.filter(w => w.k !== 'pause').flatMap(w => [w.s, w.e]))].sort((a, b) => a - b), ticks = []; let der = -1e9;
  bornes.forEach((m, i) => { const fin = i === bornes.length - 1; if (fin && (m - der) / sp < .064) ticks.pop(); if (fin || (m - der) / sp >= .064) { ticks.push(`<span class="tk" style="left:${pc(m)}">${F(m)}</span>`); der = m; } });
  // frise : une ligne par contrôleur, la durée dans chaque période, un ruban d'une ligne à l'autre à chaque relève
  const LH = 46, LG = 14, segs = r.vac.flatMap((v, i) => v.work.filter(w => w.e != null).map(w => ({ i, tri: v.tri, s: w.s, e: w.e, med: w.kind === 'med' })));
  const suite = a => segs.find(b => b.i !== a.i && Math.abs(b.s - a.e) <= 1), avant = b => segs.find(a => a.i !== b.i && Math.abs(b.s - a.e) <= 1);
  const rubans = segs.map((a, k) => { const b = suite(a); if (!b) return ''; const y0 = Math.min(a.i, b.i) * (LH + LG), h = (Math.abs(b.i - a.i) + 1) * LH + Math.abs(b.i - a.i) * LG, ya = a.i * (LH + LG) - y0, yb = b.i * (LH + LG) - y0;
    return `<svg class="fv-r" style="left:${pc(a.e)};top:${y0}px;height:${h}px" viewBox="0 0 18 ${h}" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="fvg${k}"><stop offset=".15" stop-color="${color(a.tri)}"/><stop offset=".85" stop-color="${color(b.tri)}"/></linearGradient></defs><path fill="url(#fvg${k})" d="M0 ${ya}C11 ${ya} 7 ${yb} 18 ${yb}V${yb + LH}C7 ${yb + LH} 11 ${ya + LH} 0 ${ya + LH}Z"/></svg>`; }).join('');
  const lanes = `<div class="fv-l">${r.vac.map(v => `<div>${triTag(v.tri)}</div>`).join('')}</div><div class="fv-s"><div class="fv" style="height:${r.vac.length * (LH + LG) - LG}px">${r.vac.flatMap((v, i) => v.pause.filter(w => w.e != null).map(w => `<i class="fv-p" style="left:${pc(w.s)};width:${((w.e - w.s) / sp * 100).toFixed(2)}%;top:${i * (LH + LG)}px" title="Pause ${F(w.s)}–${F(w.e)} (${D(w.e - w.s)})"></i>`)).join('')}${rubans}${segs.map(g => { const p = (g.e - g.s) / sp * 100, a = avant(g), b = suite(g); return `<div class="fv-b${g.med ? ' med' : ''}${a ? ' a' : ''}${b ? ' b' : ''}" style="left:${pc(g.s)};width:${p.toFixed(2)}%;top:${g.i * (LH + LG)}px;--c:${color(g.tri)}" title="${esc(g.tri)} ${F(g.s)}–${F(g.e)} (${D(g.e - g.s)})"><span style="background:${color(g.tri)}">${p >= 5.5 ? D(g.e - g.s) : ''}</span></div>`; }).join('')}`;
  const marks = r.rows.filter(x => x.kind === 'insp' && x.insp.time || x.kind === 'rel').map(x => `<b class="mk ${x.kind}" style="left:${pc(x.min)}" title="${x.kind === 'rel' ? 'Relève' : 'Inspection'} ${F(x.min)}"></b>`).join('');
  const hero = `<div class="pvhero">
    <div class="pvh-ats"><div><span>Ouverture ATS</span><b class="${r.mainOuv ? 'xt' : ''}">${F(r.openReal)}${r.mainOuv ? `<em>iso ${F(r.tdsStart)}</em>` : ''}</b>${r.mainOuv ? `<i class="xpill">Ouverture anticipée −${D(r.tdsStart - r.openReal)}</i>` : ''}</div><div class="arr">→</div>
      <div><span>Fermeture ATS${r.medOrdered.length ? ' initiale' : ''}</span><b class="${ext ? 'xt' : ''}">${F(r.closeInitial)}${ext ? `<em>iso ${F(r.tdsEnd)}</em>` : ''}</b>${ext && r.closeInitial > r.tdsEnd ? `<i class="xpill">Extension +${D(r.closeInitial - r.tdsEnd)} · ${esc(ext.vol || '')}</i>` : ''}</div>
      ${r.medOrdered.length ? `<div><span>Fermeture finale (MEDEVAC)</span><b>${r.medPending ? 'en cours' : F(r.closeFinal)}</b></div>` : ''}
      <div class="tot"><span>ATS réel / prévu</span><b>${D(r.atsReal)}<em>/ ${D(r.atsPlanned)}</em></b></div></div>
    <div class="pvh-line">${lanes}${r.mainOuv && r.openReal < r.tdsStart ? `<div class="xseg" style="left:${pc(r.openReal)};width:${((r.tdsStart - r.openReal) / sp * 100).toFixed(2)}%"></div>` : ''}${ext && r.closeInitial > r.tdsEnd ? `<div class="xseg" style="left:${pc(r.tdsEnd)};width:${((r.closeInitial - r.tdsEnd) / sp * 100).toFixed(2)}%"></div>` : ''}<div class="mks">${marks}</div>${nowM != null && nowM > lo && nowM < hi ? `<div class="now" style="left:${pc(nowM)}"><em>${F(nowM)}</em></div>` : ''}<div class="tks">${ticks.join('')}</div></div></div></div>
    <div class="pvh-leg"><span><i class="m-i"></i>Inspection de piste</span><span><i class="pz"></i>Pause</span>${(ext && r.closeInitial > r.tdsEnd) || r.mainOuv ? '<span><i class="m-x"></i>Hors horaires TdS (extension, ouverture anticipée)</span>' : ''}</div></div>`;
  const team = `<div class="pvh-team">${r.vac.map(v => { const ws = v.work.filter(w => w.e != null), amp = ws.length ? Math.max(...ws.map(w => w.e)) - Math.min(...ws.map(w => w.s)) : 0;
      return `<div class="tm tm2"><div class="tm-h">${triTag(v.tri)}<b>${esc(nameOf(v.tri) || v.tri)}</b>${v.role ? `<span class="tm-r">${esc(v.role)}</span>` : ''}</div>
      ${ws.length ? `<div class="tm-eff"><b>${DH(v.effective)}</b><span>${D(v.effective)}</span><small>de travail effectif</small></div>` : ''}
      <div class="tm-hrs">${ws.map(w => `<span>${F(w.s)}–${F(w.e)}</span>`).join('')}</div>
      ${ws.length ? `<div class="tm-k">Service ${D(amp)}<br>Pause ${D(Math.max(0, amp - v.effective))}</div>` : ''}</div>`; }).join('')}</div>`;
  const over10 = r.vac.filter(v => v.effective > 600).map(v => `${v.tri} : ${D(v.effective)} de travail effectif sur la journée, au-delà du plafond de 10 h.`);
  const medMiss = (r.meds || []).map(m => { const l = []; if (m.infoMin == null) l.push('heure des infos transmises'); if (!m.sslia) l.push('niveau SSLIA'); if (!m.lastInsp) l.push('dernière inspection de piste'); if (m.totMin == null) l.push('TOT'); return l.length ? `MEDEVAC ${m.ind || '?'} à compléter : ${l.join(', ')}. Touche la ligne dans le PV pour renseigner.` : ''; }).filter(Boolean);
  const prevMiss = (day().ats || []).filter(f => needPrev(date, f) && f.prev !== 'oui').map(f => `${f.type === 'ouv' ? 'Ouverture anticipée' : 'Extension'} (vol ${f.vol}) : ${atsTarget(date, f.type)} n'a pas encore été prévenu.`);
  const tmw = E.addDays(date, 1), tOuv = ((S.days[tmw] || {}).ats || []).filter(f => f.type === 'ouv');
  const eve = tOuv.map(f => `Demain ${shortDate(tmw)} : ouverture anticipée à ${f.open} (vol ${f.vol}${f.motif ? ', ' + f.motif : ''}). ${atsTarget(tmw, 'ouv') ? (f.prev === 'oui' ? atsTarget(tmw, 'ouv') + ' (J1) est déjà prévenu.' : 'Prévenir ' + atsTarget(tmw, 'ouv') + ' (J1) ce soir.') : ''}`);
  const warns = r.warn.concat(over10, medMiss, prevMiss, eve).map(w => `<div class="warn">${esc(w)}</div>`).join('');
  const QUICK = ['Panne : ', 'Visite : '];
 // les essais sont dans la liste du lundi
  const vols = typeof volsPvHint === 'function' ? volsPvHint(date, r) : '', acts = `<div class="box pvadd"><h2>Ajouter</h2><div class="pvacts"><button class="pri i-ev" data-a="addev">Événement</button><button class="i-rwy" data-a="rwycc">RWYCC${rwyNow() ? ' <b>' + esc(rwyNow().v) + '</b>' : ''}</button><button class="i-ats" data-a="newext" title="Extension ou ouverture anticipée">Horaires ATS</button><button class="i-med" data-a="newmed">MEDEVAC</button><button class="i-para" data-a="newpara">Parapente</button><button class="i-sup" data-a="newsup">Remplacement</button>${isISP(S.user) || isChef() ? '<button class="i-ins" data-a="newins">Instruction</button>' : ''}</div>${(day().instr || []).length ? `<div class="suplist">${day().instr.map(x => `<button type="button" class="supi ins" data-ins="${x.id}">🎓 ${triTag(x.ins)} → ${triTag(x.elv)} ${(x.segs || []).map(g => esc(g.s) + '–' + esc(g.e)).join(', ')}</button>`).join('')}</div>` : ''}${(day().sup || []).length ? `<div class="suplist">${day().sup.map(x => `<button type="button" class="supi" data-sup="${x.id}">${triTag(x.tri)} ${esc(x.s)}–${esc(x.e)}${x.repl ? ` · remplace ${triTag(x.repl)}` : ' · renfort'}${x.why ? ` · <i>${esc(x.why)}</i>` : ''}</button>`).join('')}</div>` : ''}
    <div class="quick"><span class="note">Ajout rapide :</span>${myQuick().map(q => `<button type="button" class="qk" data-quick="${esc(q)}">${esc(q.replace(/ : $/, ''))}</button>`).join('')}<span class="note" style="margin-left:4px">${myQuick().length ? '' : 'vide · '}ajoute les tiens avec ☆ dans « + Événement »</span></div></div>`;
  let nightShown = false;
  const lunF = (keep) => !r.monday ? '' : S.lundi.map((l, i) => !keep(l) ? '' : (() => { const x = (d.lundiDone || {})[l] || {}; const ge = x.ge || d.lundiGE || 'GE1', isGE = /GE1/.test(l), lab = isGE ? l.replace('GE1', ge) : l; return x.time
    ? `<div class="ti k-lundi"><div class="tt">${esc(x.time)}</div><div class="td"></div><div class="tc"><div class="tcm" data-lundi="${i}"><span class="lb">${esc(lab)} ${esc(x.res || 'RAS')}</span><div class="det">toucher pour modifier</div></div><div><button type="button" class="qk" data-lundidel="${i}">↺ Annuler</button></div></div></div>`
    : `<div class="ti k-lundi todo"><div class="tt">—</div><div class="td"></div><div class="tc lclick" data-lundiok="${i}" title="Toucher quand l'essai est fait (RAS)"><span class="lb">${esc(lab)} à faire</span>${isGE ? `<div class="gesel">Groupe électrogène de la semaine : ${['GE1', 'GE2'].map(g => `<button type="button" class="qk${g === ge ? ' on' : ''}" data-ge="${g}">${g}</button>`).join('')}</div>` : ''}<div class="det todo">Toucher quand c'est fait : RAS, avec l'heure</div></div></div>`; })()).join('');
  const isEnd = l => /PCL/i.test(l);
  const prevMon = E.addDays(date, -7), pvNum = `PV-${prevMon.slice(2, 4)}-${String(weekNo(prevMon)).padStart(3, '0')}`;
  const sent = d.pvSent, pvCard = !r.monday ? '' : sent
    ? `<div class="ti k-lundi"><div class="tt">${esc(sent.time)}</div><div class="td"></div><div class="tc"><div class="tcm"><span class="lb">${pvNum} (S-1) envoyé à la subdivision</span><div class="det">fichier ${esc(sent.file || '')}</div></div><div class="xbtns"><button type="button" class="qk" data-pvs="again">⤓ Retélécharger le fichier</button><button type="button" class="qk" data-pvs="undo">↺ Annuler</button></div></div></div>`
    : `<div class="ti k-lundi todo"><div class="tt">—</div><div class="td"></div><div class="tc lclick" data-pvs="go"><span class="lb">Envoyer le ${pvNum} (semaine dernière) à la subdivision</span><div class="det todo">Toucher : le fichier Excel de la semaine dernière se télécharge, puis envoie-le par mail à la subdivision</div></div></div>`;
  const lun = pvCard + lunF(l => !isEnd(l)), lunEnd = lunF(isEnd);
  const items = r.rows.map((x, k) => {
    let pre = '';
    if (k === 1 && lun) pre = lun;
    if (x.kind === 'fin' && lunEnd) pre += lunEnd;
    if ((x.kind === 'med' || x.kind === 'medfin') && !nightShown) { nightShown = true; pre = `<div class="tlnight">Hors horaires ATS · nuit du ${shortDate(date)} au ${shortDate(E.addDays(date, 1))}</div>`; }
    return pre + rowHTML(x, d, r);
  }).join('');
  const medAl = ((S.days[date] || {}).med || []).map(m => ({ m, g: m.tot && typeof medVolGap === 'function' ? medVolGap(date, m.tot) : null })).filter(o => o.g)
    .map(({ m, g }) => `<div class="pvalert" role="alert"><div class="pva-i" aria-hidden="true">!</div><div class="pva-c"><b>Attention : heure de décollage à vérifier</b>
      <p>MEDEVAC ${esc(m.ind || '')} : TOT <b>${esc(m.tot)}</b> sur le PV, mais départ <b>${g.vol}</b> dans la liste des vols${g.ldg ? ` (${esc(m.tot)} y est l'heure d'atterrissage)` : ''}. La fermeture ATS et les heures dépendent de cette heure.</p>
      <div class="pva-b"><button type="button" class="pri" data-medtot="${m.id}|${g.vol}">Prendre ${g.vol}</button><button type="button" data-emed="${m.id}">Ouvrir la fiche</button></div></div></div>`).join('');
  return head + medAl + (typeof paraAlert === 'function' ? paraAlert() : '') + sinceBox() + hero + warns + vols + `<div class="pvcols"><div class="box pvj"><h2>Journal</h2><div class="tl">${items}</div></div><div class="pvc2">${acts}${team}</div></div>`;
}

function srcTds() {
  if (day().tds) return '<span class="chip">TDS modifié pour ce jour</span>';
  const t = tdsFor(date); return t ? `<span class="note">${esc(t.doc.ref)} · ${esc(t.doc.version)}</span>` : '';
}

// pastille « contrôleur prévenu » sur les cartes extension / ouverture anticipée
function prevChip(f) {
  const tg = atsTarget(date, f.type); if (!tg || tg === (f.by || S.user)) return '';
  return f.prev === 'oui' ? `<button type="button" class="qk pv-ok" data-xprev="${f.id}" title="Toucher pour annuler">✓ ${esc(tg)} prévenu</button>` : `<button type="button" class="qk pv-no" data-xprev="${f.id}">⚠ Prévenir ${esc(tg)} · toucher quand c'est fait</button>`;
}
// événements de routine non repris dans « Depuis ta dernière vacation » (ils restent dans le PV du jour) :
// bonbonnes commandées ou reçues, état de piste (RCC / RWYCC), fermeture ATS simple (une extension ou un retard reste affiché)
const sinceRoutine = t => { t = String(t || ''); return /bonbonne/i.test(t) || /\b(RWYCC|RCC)\b/i.test(t) || (/^\s*fermeture\s+(de\s+l[ae']\s*)?(ATS|tour|terrain)\b/i.test(t) && !/retard|extension|prolong|d[ée]rog/i.test(t)); };
// « Depuis ta dernière vacation » : faits marquants (événements, MEDEVAC, observations) survenus pendant ton absence
function sinceBox() {
  const me = S.user, t = effTds(date); if (!me || !t || !t.ctrls.some(c => c.tri === me)) return '';
  let last = null; for (let k = 1; k <= 45; k++) { const dt = E.addDays(date, -k), tt = effTds(dt); if (tt && tt.ctrls.some(c => c.tri === me)) { last = dt; break; } }
  if (!last) return '';
  const items = [];
  // jours entre ta dernière vacation et aujourd'hui (pas aujourd'hui : le PV du jour est déjà sous tes yeux)
  for (let dt = E.addDays(last, 1); dt < date; dt = E.addDays(dt, 1)) {
    const d = S.days[dt] || {};
    for (const ev of d.events || []) if (!sinceRoutine(ev.text)) items.push({ dt, t: ev.time, txt: ev.text, who: ev.author });
    for (const m of d.med || []) items.push({ dt, t: m.bria, txt: `MEDEVAC ${m.ind || ''}${m.tot ? ' · TOT ' + m.tot : ''}`, who: m.ctrl, med: 1 });
    for (const [k, o] of Object.entries(d.obs || {})) if (o && !/^\s*RAS\.?\s*$/i.test(o)) items.push({ dt, t: '', txt: o, who: '', obs: 1 });
  }
  // la veille de ta dernière vacation, ce qui s'est passé après ta fin de service
  const dl = S.days[last] || {}, rl = C(last), mine = rl.vac && rl.vac.find(v => v.tri === me);
  if (mine) { const end = Math.max(...mine.work.filter(w => w.e != null).map(w => w.e)); for (const ev of dl.events || []) { const m = P(ev.time); if (m != null && m > end && !sinceRoutine(ev.text)) items.push({ dt: last, t: ev.time, txt: ev.text, who: ev.author }); } }
  if (!items.length) return '';
  const seen = (S.seenSince || {})[me];
  const key = date + ':' + items.length;
  if (seen === key) return `<div class="since min"><button type="button" class="qk" data-since="open">Depuis ta dernière vacation (${shortDate(last)}) : ${items.length} fait${items.length > 1 ? 's' : ''} marquant${items.length > 1 ? 's' : ''}</button></div>`;
  items.sort((p, q) => (p.dt + (p.t || '')).localeCompare(q.dt + (q.t || '')));
  return `<div class="since"><div class="since-h"><b>Depuis ta dernière vacation</b><span class="note">le ${longDate(last)}</span><button type="button" class="qk" data-since="ok">Lu</button></div><ul>${items.map(i => `<li class="${i.med ? 'm' : ''}"><span class="sd">${shortDate(i.dt)}${i.t ? ' ' + esc(i.t) : ''}</span><span>${esc(i.txt)}</span><span class="sw">${esc(i.who || '')}</span><button type="button" class="qk" data-gopv="${i.dt}">Voir le PV</button></li>`).join('')}</ul></div>`;
}
function histBtn(d, key) { const n = (d.hist || []).filter(h => h.key === key).length; return n ? `<button class="hbtn" data-hist="${esc(key)}" title="Historique des modifications">↺ ${n}</button>` : ''; }

function rowHTML(x, d, r) {
  const obs = (d.obs || {})[x.key] || '';
  const night = x.min >= 1440 ? `<span class="tag">J+1</span>` : '';
  let t = x.noTime ? '—' : F(x.min) + night, lb = esc(x.label), det = '', xb = '', cls = 'ev', hk = x.key;
  if (x.kind === 'prise') {
    const p = x.prise;
    if (x.ouv) { cls += ' hasx'; lb += ` <span class="xpill">Ouverture anticipée −${D(x.ouv.antic)}</span>`; t = F(x.min) + `<small>(iso ${F(r.svcStart)})</small>`; det += `<div class="det">Ouverture anticipée de <b>${D(x.ouv.antic)}</b> · Vol <b>${esc(x.ouv.vol)}</b>${x.ouv.motif ? ' · ' + esc(x.ouv.motif) : ''}</div>`; xb = `<div class="xbtns">${prevChip(x.ouv)}<button type="button" class="qk" data-xdel="${x.ouv.id}">✕ Annuler l'ouverture anticipée</button></div>`; }
    if (!x.ouv) t = F(x.min) + `<small class="oa">– ${F(r.openReal)}</small>`;
    det = `<div class="det ouvl">Ouverture ATS à <b>${F(r.openReal)}</b>${x.ouv ? ` <span class="note">(iso ${F(r.tdsStart)})</span>` : ''}</div>` + det;
    det += `<div class="det">Contrôle quotidien : <b>${esc(p.controle || 'RAS')}</b> · Situation opérationnelle : <b>${esc(p.situation || 'RAS')}</b></div>`;
  } else if (x.kind === 'rel') {
    lb = `Relève ${triTag(x.rel.from)} → ${triTag(x.rel.to)}`;
    if (x.rel.modified) det = `<div class="det">Horaire modifié · prévue au TDS à ${F(x.rel.planned)}</div>`;
  } else if (x.kind === 'insp') {
    const i = x.insp;
    if (i.time) {
      const parts = [];
      if (i.rwycc) parts.push(`RWYCC <b>${esc(i.rwycc)}</b>`);
      const veg = ['Piste', 'TWY', 'PKG'].filter(k => i['veg' + k]); if (veg.length) parts.push('Végétation dense : <b>' + veg.join(', ') + '</b>');
      if (i.avi) parts.push('Présence aviaire : <b>' + esc(i.avi) + '</b>');
      (i.comps || []).forEach(c => parts.push('<b>' + esc(c) + '</b>'));
      det = `<div class="det">${parts.join(' · ')}${i.comment ? '<br>' + esc(i.comment) : ''}</div>`;
    } else det = `<div class="det todo">À faire</div><span class="rens">Renseigner</span>`;
  } else if (x.kind === 'para') {
    const a = x.para; lb = `Parapente · ${esc((a.who || []).map(w => w.nom).join(', '))}`; cls = 'para';
    det = `<div class="det${a.fin ? '' : ' todo'}">${esc(a.voiles || '?')} voile${+a.voiles > 1 ? 's' : ''} · ${esc(a.deb || '?')} – ${a.fin ? esc(a.fin) : 'en cours'}${(a.who || []).some(w => w.tel) ? ' · ' + (a.who || []).filter(w => w.tel).map(w => `${esc(w.nom)} <a href="tel:${esc(String(w.tel).split(' ou ')[0].replace(/\s/g, ''))}">${esc(w.tel)}</a>`).join(' · ') : ''}</div>`;
  } else if (x.kind === 'ev') {
    det = ''; lb = esc(x.ev.text);
  } else if (x.kind === 'fin') {
    cls += ' fin';
    if (x.ext) {
      t = F(x.min) + `<small>(iso ${F(x.planned)})</small>`;
      const e = x.ext;
      cls += ' hasx'; lb += ` <span class="xpill">Extension +${D(e.depass)}</span>`; det = `<div class="det">Extension horaire · Vol <b>${esc(e.vol)}</b><br>${e.fact === 'dec' ? 'Décollage' : e.fact === 'arr' ? 'Atterrissage' : 'Posé'} à <b>${F(e.mvMin)}</b>${e.mvtPlan ? ` <small>(prévu ${esc(e.mvtPlan)}, retard repris de la liste des vols)</small>` : ''} · Dépassement <b>+${D(e.depass)}</b></div>`; xb = `<div class="xbtns">${prevChip(e)}<button type="button" class="qk" data-xdel="${e.id}">✕ Annuler l'extension</button></div>`;
    }
  } else if (x.kind === 'med' || x.kind === 'medfin') {
    cls += ' med'; hk = 'med:' + x.med.id;
    const dd = x.realDate !== date ? ` <span class="tag">${shortDate(x.realDate)}</span>` : '';
    t = x.pending ? '—' : F(x.min) + dd;
    if (x.step === 'bria') det = `<div class="det">Contrôleur rappelé : ${x.med.ctrl ? triTag(x.med.ctrl) : '<b style="color:var(--warn)">à renseigner</b>'}${x.med.pause ? ` · fin de pause (${D(x.med.pause)})` : ''}</div>`;
    if (x.pending && x.step === 'info') det = `<div class="det todo">À compléter : heure des infos transmises${x.med.sslia ? '' : ', niveau SSLIA'}${x.med.lastInsp ? '' : ', dernière inspection de piste'} · toucher pour renseigner</div>`;
    if (x.pending && x.step === 'tot') det = `<div class="det todo">À compléter : heure du décollage (TOT) · la fermeture ATS finale sera calculée à TOT + 15 min</div>`;
    if (!x.pending && x.step === 'info' && (!x.med.sslia || !x.med.lastInsp)) det = `<div class="det todo">À compléter :${x.med.sslia ? '' : ' niveau SSLIA'}${!x.med.sslia && !x.med.lastInsp ? ',' : ''}${x.med.lastInsp ? '' : ' dernière inspection de piste'}</div>`;
    if (!x.pending && x.step === 'tot' && x.med.tot && typeof medVolGap === 'function') { const g = medVolGap(date, x.med.tot); if (g) det = `<div class="det todo">⚠ ${esc(medGapTxt(x.med.tot, g))} <button type="button" class="qk" data-medtot="${x.med.id}|${g.vol}">Prendre ${g.vol}</button></div>`; }
    if (x.step === 'fin') det = `<div class="det">TOT ${F(x.med.totMin)} + 15 min · travail supplémentaire <b>${D(x.med.extra)}</b></div>`;
  }
  const todo = (x.kind === 'insp' && !x.insp.time) || !!x.pending, dot = x.kind === 'rel' ? `style="background:${color(x.rel.to)}"` : '';
  return `<div class="ti k-${x.kind}${todo ? ' todo' : ''} ${cls.replace('ev', '').trim()}"><div class="tt">${t}</div><div class="td" ${dot}></div><div class="tc"><div class="tcm" data-row="${esc(x.key)}"><span class="lb">${lb}</span>${histBtn(d, hk)}${det}</div>${obs ? '' : `<button type="button" class="obsb" data-obsopen title="Ajouter une observation" aria-label="Ajouter une observation"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><path d="M12 7v6M9 10h6"/></svg></button>`}<textarea rows="1" class="tob${obs ? '' : ' hid'}" data-obs="${esc(x.key)}" aria-label="Observations" placeholder="Observation">${esc(obs)}</textarea>${xb}</div></div>`;
}

function vacHTML(r) {
  if (!r.vac.length) return '<div class="empty">Aucun contrôleur au TDS.</div>';
  const all = r.vac.flatMap(v => v.work.concat(v.pause)).filter(w => w.e != null);
  const lo = Math.min(...all.map(w => w.s)), hi = Math.max(...all.map(w => w.e), lo + 60), span = hi - lo;
  const pct = m => ((m - lo) / span * 100).toFixed(2) + '%';
  return `<div class="vacs">${r.vac.map(v => {
    const items = v.work.map(w => ({ ...w, t: w.kind === 'med' ? 'Reprise' : 'Travail' })).concat(v.pause.map(p => ({ ...p, t: 'Pause' }))).sort((a, b) => a.s - b.s);
    const bar = items.filter(w => w.e != null).map(w => `<i class="${w.t === 'Pause' ? 'p' : ''}" style="left:${pct(w.s)};width:${((w.e - w.s) / span * 100).toFixed(2)}%;${w.t === 'Pause' ? '' : 'background:' + color(v.tri)}"></i>`).join('');
    return `<div class="vac"><header>${triTag(v.tri)}<span class="nm">${v.role ? v.role + ' · ' : ''}${esc(nameOf(v.tri))}</span></header><div class="bar">${bar}</div><ul>${items.map(w => `<li class="${w.t === 'Pause' ? 'p' : w.t === 'Reprise' ? 'm' : ''}"><span>${w.t}${w.t === 'Reprise' ? ' MEDEVAC' : ''}</span><b>${F(w.s)}–${w.e == null ? 'en cours' : F(w.e)}</b></li>`).join('')}</ul>
    <div class="tot"><span>Travail effectif</span><span>${D(v.effective)}${v.pending ? ' +' : ''} <em style="font-style:normal;color:var(--mut);font-weight:600">(${DH(v.effective)})</em></span></div>${v.bonus ? `<ul><li class="p"><span>Pause prévue au TDS</span><b>${D(v.bonus)}</b></li><li><span><b>Durée de vacation</b></span><b>${D(v.counted)}</b></li></ul>` : ''}${v.pauseTotal ? `<div class="note">Pauses déduites : ${D(v.pauseTotal)}</div>` : ''}</div>`;
  }).join('')}</div>`;
}

function lundiHTML(d) {
  const L = d.lundiDone || {};
  return `<div class="box" style="margin-top:14px"><h2>Essais du lundi</h2><div class="cards">${S.lundi.map((l, i) => {
    const x = L[l] || {};
    return `<div class="card"><h3>${esc(l)}<span class="chip ${x.time ? 'c' : ''}">${x.time ? 'Fait ' + esc(x.time) : 'À faire'}</span></h3>${x.time ? `<div class="note">${esc(x.res || '')}</div>` : ''}<button data-lundi="${i}" style="margin-top:6px">${x.time ? 'Modifier' : 'Renseigner'}</button></div>`;
  }).join('')}</div></div>`;
}

// observations (indépendantes de l'événement)
document.addEventListener('change', e => {
  const k = e.target.dataset && e.target.dataset.obs; if (k == null) return;
  const d = day(); d.obs ||= {}; log(d, k, 'Observation', d.obs[k], e.target.value); d.obs[k] = e.target.value; save();
});

// clics sur le PV
document.addEventListener('click', e => {
  const h = e.target.closest('[data-hist]'); if (h) { e.stopPropagation(); return showHist(h.dataset.hist); }
  const sp = e.target.closest('[data-sup]'); if (sp) return editSUP(sp.dataset.sup);
  const si = e.target.closest('[data-ins]'); if (si) return editINS(si.dataset.ins);
  const a = e.target.closest('[data-a]');
  if (a) {
    const act = a.dataset.a;
    if (act === 'addev') return editEvent();
    if (act === 'rwycc') return editRwycc();
    if (act === 'newext') return editATS();
    if (act === 'newmed') return editMED();
    if (act === 'newsup') return editSUP();
    if (act === 'newins') return editINS();
    if (act === 'xport') { if (typeof exportWeekPdf !== 'function') return toast('Export indisponible'); try { const n = exportWeekPdf(date); if (n) toast('PV de la semaine ouvert : « Enregistrer en PDF » sous ' + n); } catch (err) { console.error(err); toast('Export impossible : ' + err.message); } return; }
    if (act === 'close') { const d = day(); if (d.closed && !isChef()) return toast('Réouverture réservée au chef CA'); log(d, 'pv', d.closed ? 'Réouverture du PV' : 'Clôture du PV', '', S.user); d.closed = !d.closed; save(); return render(); }
    if (act === 'ref') return loadRef();
    if (act === 'copytds') return copyTDS();
    if (act === 'override') { const d = day(); d.tds = JSON.parse(JSON.stringify(effTds())); log(d, 'tds', 'TDS du jour modifié localement', '', ''); save(); return render(); }
    if (act === 'official') { const d = day(); log(d, 'tds', 'Retour au TDS officiel', '', ''); delete d.tds; save(); return render(); }
    if (act === 'addctrl') { const d = day(); d.tds ||= { ctrls: [] }; d.tds.ctrls.push({ tri: '', segs: [] }); save(); return render(); }
  }
  const g = e.target.closest('[data-go]'); if (g) { date = g.dataset.go; location.hash = 'pv'; return render(); }
  const gb = e.target.closest('[data-ge]'); if (gb) { if (locked()) return; const d = day(); log(d, 'lundi', 'Groupe électrogène', d.lundiGE || 'GE1', gb.dataset.ge); d.lundiGE = gb.dataset.ge; save(); return render(); }
  const ld = e.target.closest('[data-lundidel]'); if (ld) { if (locked()) return; const l3 = S.lundi[+ld.dataset.lundidel], d = day(); if (d.lundiDone) delete d.lundiDone[l3]; log(d, 'lundi', l3, 'RAS', 'annulé'); save(); return render(); }
  const lo = e.target.closest('[data-lundiok]'); if (lo) { if (locked()) return; const l2 = S.lundi[+lo.dataset.lundiok], d = day(); d.lundiDone ||= {}; d.lundiDone[l2] = { time: nowHM(), res: 'RAS', by: S.user, ...(/GE1/.test(l2) ? { ge: d.lundiGE || 'GE1' } : {}) }; log(d, 'lundi', l2, '', nowHM() + ' RAS'); save(); return render(); }
  const l = e.target.closest('[data-lundi]'); if (l) return editLundi(+l.dataset.lundi);
  const ps = e.target.closest('[data-pvs]'); if (ps) { if (locked()) return; const d = day(), act = ps.dataset.pvs;
    if (act === 'undo') { log(d, 'lundi', 'PV S-1 envoyé', 'oui', 'annulé'); delete d.pvSent; save(); return render(); }
    if (typeof exportWeekPdf !== 'function') return toast('Export indisponible');
    let file = ''; try { file = exportWeekPdf(E.addDays(date, -7)); } catch (err) { console.error(err); return toast('Export impossible : ' + err.message); }
    if (act === 'go') { d.pvSent = { time: nowHM(), by: S.user, file }; log(d, 'lundi', 'PV S-1 envoyé', '', file); save(); render(); }
    toast('PV de la semaine ouvert : « Enregistrer en PDF » sous ' + file + ', puis le joindre au mail pour la subdivision'); return; }
  const dc = e.target.closest('[data-dca]'); if (dc) { const [k, y, t] = dc.dataset.dca.split('|'); if (k === 'copy') { const ta = $('#dcatxt'); ta.select(); try { navigator.clipboard ? navigator.clipboard.writeText(ta.value).then(() => toast('Texte copié'), () => { document.execCommand('copy'); toast('Texte copié'); }) : (document.execCommand('copy'), toast('Texte copié')); } catch (err) { toast('Sélectionne le texte et fais Ctrl+C'); } return; } return dcaPrint(y, t); }
  const dx = e.target.closest('[data-dgx]'); if (dx) { const [f0, t0] = dx.dataset.dgx.split('|'); if (typeof exportDerogXlsx !== 'function') return toast('Export indisponible'); try { toast('Fichier prêt : ' + exportDerogXlsx(derogs(f0, t0), f0, t0)); } catch (err) { toast('Export impossible : ' + err.message); } return; }
  const gp = e.target.closest('[data-gopv]'); if (gp) { if (gp.closest('#ov')) close(); date = gp.dataset.gopv; if (view() !== 'pv') location.hash = 'pv'; render(); window.scrollTo(0, 0); return; }
  const sc = e.target.closest('[data-since]'); if (sc) { S.seenSince ||= {}; if (sc.dataset.since === 'ok') { const n = document.querySelectorAll('.since li').length; S.seenSince[S.user] = date + ':' + n; } else delete S.seenSince[S.user]; save(); return render(); }
  const xp = e.target.closest('[data-xprev]'); if (xp) { if (locked()) return; const d = day(), f = (d.ats || []).find(z => z.id === xp.dataset.xprev); if (!f) return; const nv = f.prev === 'oui' ? 'non' : 'oui'; log(d, f.type === 'ext' ? 'fin' : 'prise', 'Contrôleur prévenu', f.prev || 'non', nv); f.prev = nv; save(); return render(); }
  const xd = e.target.closest('[data-xdel]'); if (xd) { if (locked()) return; const d = day(), f = (d.ats || []).find(z => z.id === xd.dataset.xdel); if (!f) return; return ask(f.type === 'ext' ? 'Annuler l\'extension' : 'Annuler l\'ouverture anticipée', `Supprimer la fiche du vol ${f.vol} ? Les horaires ATS reviennent à ceux du TdS.`, 'Oui, annuler', () => { log(d, f.type === 'ext' ? 'fin' : 'prise', 'Fiche ATS supprimée', f.vol, ''); d.ats = d.ats.filter(z => z !== f); save(); close(); render(); toast(f.type === 'ext' ? 'Extension annulée' : 'Ouverture anticipée annulée'); }); }
  const ea = e.target.closest('[data-eats]'); if (ea) return editATS(ea.dataset.eats);
  const em = e.target.closest('[data-emed]'); if (em) return editMED(em.dataset.emed);
  const qk = e.target.closest('[data-quick]'); if (qk) return editEvent(null, qk.dataset.quick);
  const sg = e.target.closest('[data-sug]'); if (sg) { const t = $('#text'); t.value = S.evCat[+sg.dataset.sug]; t.focus(); t.setSelectionRange(t.value.length, t.value.length); t.dispatchEvent(new Event('input', { bubbles: true })); return; }
  const sd = e.target.closest('[data-sugdel]'); if (sd) { if (!isChef()) return; const q = S.evCat[+sd.dataset.sugdel]; S.evCat = S.evCat.filter(x => x !== q); save(); sd.closest('.sug').remove(); const t = $('#text') && $('#text').value; close(); editEvent(null, t); toast('Proposition retirée'); return; }
  const st = e.target.closest('[data-star]'); if (st) { const q = S.evCat[+st.dataset.star], l = myQuick(), on = l.includes(q); setMyQuick(on ? l.filter(x => x !== q) : l.concat(q)); const w = st.closest('.sug'); w.classList.toggle('on', !on); st.textContent = on ? '☆' : '★'; const bar = $('.quick'); if (bar) { const tmp = document.createElement('div'); tmp.innerHTML = viewPV(); const nb = tmp.querySelector('.quick'); if (nb) bar.replaceWith(nb); } return; }
  const row = e.target.closest('[data-row]'); if (!row) return;
  const k = row.dataset.row;
  if (k === 'prise') return editPrise();
  if (k === 'fin') { const m = C().mainExt; return editATS(m ? m.id : undefined); }
  if (k.startsWith('rel:')) return editRel(k.slice(4));
  if (k.startsWith('insp:')) return editInsp(k.slice(5));
  if (k.startsWith('ev:')) return editEvent(k.slice(3));
  if (k.startsWith('para:')) { if (e.target.closest('a[href^="tel:"]')) return; return editPara(k.slice(5)); }
  if (k.startsWith('med:')) return editMED(k.split(':')[1], k.split(':')[2]);
});

function showHist(key) {
  const h = (day().hist || []).filter(x => x.key === key).slice().reverse();
  modal('Historique des modifications', `<div class="hist">${h.map(x => `<div><b>${esc(x.at)}</b>${key.startsWith('med:') ? ' · ' + esc(x.by) : ''} · ${esc(x.what)}<br><span class="note">${esc(x.from || '∅')} → ${esc(x.to || '∅')}</span></div>`).join('') || 'Aucune modification.'}</div>`, null);
}

function editPrise() {
  if (locked()) return;
  const p = day().prise || {};
  modal('Prise de service', `<div class="fg"><div><label for="controle">Contrôle quotidien</label><input id="controle" name="controle" value="${esc(p.controle || 'RAS')}"></div></div><div><label for="situation">Situation opérationnelle</label><textarea id="situation" name="situation" rows="3">${esc(p.situation || 'RAS')}</textarea></div><p class="note">L'heure provient du TDS (ou de l'ouverture anticipée saisie dans Horaires ATS).</p>`, f => {
    const d = day(); d.prise ||= {};
    log(d, 'prise', 'Contrôle quotidien', d.prise.controle, f.controle); log(d, 'prise', 'Situation opérationnelle', d.prise.situation, f.situation);
    d.prise.controle = f.controle; d.prise.situation = f.situation;
  });
}

function editRel(key) {
  if (locked()) return;
  const d = day(), o = (d.rel || {})[key] || {}, planned = key.split('|')[0];
  modal('Relève ' + key.split('|').slice(1).join(' → '), `<div class="fg">${timeField('time', 'Heure LT de la relève', o.time || planned, true)}</div><p class="note">Prévue au TDS à ${esc(planned)}. La relève est considérée comme réalisée ; modifier l'heure recalcule les vacations des deux contrôleurs.</p>`, f => {
    if (badTime(f.time)) return toast('Heure invalide (HH:MM)'), false;
    d.rel ||= {}; const t = normT(f.time) || planned;
    log(d, 'rel:' + key, 'Heure de relève', o.time || planned, t);
    d.rel[key] = Object.assign({}, o, { time: t === planned ? '' : t });
  });
}

function editInsp(id) {
  if (locked()) return;
  const d = day(), i = Object.assign({}, E.DEFAULT_INSP.find(x => x.id === id), (d.insp || {})[id] || {});
  // 1er clic : heure LT courante ; ensuite l'heure enregistrée est conservée
  const t = i.time || nowHM();
  const rw = (i.rwycc || '6/6/6').split('/');
  const tier = (n, v) => `<div><label>Tiers ${n}</label><div class="seg">${['6', '5', '3'].map(c => `<label><input type="radio" name="rw${n}" value="${c}" ${v === c ? 'checked' : ''}><span>${c}</span></label>`).join('')}</div></div>`;
  const chk = (name, lab, on) => `<label><input type="checkbox" name="${name}" ${on ? 'checked' : ''}><span>${lab}</span></label>`;
  modal(i.label, `<div class="fg">${timeField('time', 'Heure LT', t, true)}</div>
  <label>RWYCC</label><div class="fg">${tier(1, rw[0])}${tier(2, rw[1])}${tier(3, rw[2])}</div>
  <label>Végétation dense</label><div class="seg" style="margin-bottom:10px">${chk('vegPiste', 'Piste', i.vegPiste)}${chk('vegTWY', 'TWY', i.vegTWY)}${chk('vegPKG', 'PKG', i.vegPKG)}</div>
  <label>Présence aviaire</label><div class="seg" style="margin-bottom:10px">${['Oui', 'Non'].map(v => `<label><input type="radio" name="avi" value="${v}" ${i.avi === v ? 'checked' : ''}><span>${v}</span></label>`).join('')}</div>
  ${S.comps.length ? `<label>Compléments</label><div class="seg" style="margin-bottom:10px">${S.comps.map((c, k) => chk('comp' + k, esc(c), (i.comps || []).includes(c))).join('')}</div>` : ''}
  <div><label for="comment">Commentaire</label><textarea id="comment" name="comment" rows="2">${esc(i.comment)}</textarea></div>`, f => {
    if (badTime(f.time)) return toast('Heure invalide (HH:MM)'), false;
    const n = { time: normT(f.time), rwycc: [f.rw1 || '6', f.rw2 || '6', f.rw3 || '6'].join('/'), vegPiste: f.vegPiste, vegTWY: f.vegTWY, vegPKG: f.vegPKG, avi: f.avi || '', comps: S.comps.filter((c, k) => f['comp' + k]), comment: f.comment, by: i.by || S.user };
    const sum = x => [x.time, 'RWYCC ' + (x.rwycc || ''), 'veg ' + ['Piste', 'TWY', 'PKG'].filter(k => x['veg' + k]).join(','), 'avi ' + (x.avi || ''), (x.comps || []).join(','), x.comment || ''].join(' | ');
    log(d, 'insp:' + id, i.time ? 'Inspection modifiée' : 'Inspection saisie', i.time ? sum(i) : '', sum(n));
    d.insp ||= {}; d.insp[id] = n;
  });
}

// ---------- transition : import des PV Excel par glisser-déposer
const pvDropHTML = () => window.parsePVxlsx ? `<label class="pvdrop" id="pvdrop"><input type="file" accept=".xlsx" multiple hidden id="pvfile"><span>📥 <b>PV Excel</b> : glisse le fichier ici (ou clique) pour l'intégrer au PV</span></label>` : '';
async function pvImportFiles(files) {
  const xs = [...files].filter(f => /\.xlsx$/i.test(f.name));
  if (!xs.length) return toast('Dépose un fichier .xlsx de PV');
  let list = [];
  try { for (const f of xs) list.push(...await window.parsePVxlsx(await f.arrayBuffer())); } catch (e) { return toast('PV illisible : ' + e.message); }
  if (!list.length) return toast('Aucun PV reconnu dans ce fichier (il faut des feuilles LUN à DIM) : rien n\'est intégré');
  const today = todayISO(), plan = [];
  for (const r of list.sort((x, y) => x.iso.localeCompare(y.iso))) {
    const x = S.days[r.iso] || {}, skip = r.iso > today ? 'jour à venir, ignoré' : !r.filled ? 'feuille vide, ignorée' : '';
    plan.push(Object.assign({ r, skip }, skip ? { ops: [], kept: [] } : pvOps(x, r.day, r.iso)));
  }
  const todo = plan.filter(p => p.ops.length), nb = todo.reduce((n, p) => n + p.ops.length, 0);
  const line = (p, i, o, k) => `<li><label><input type="checkbox" data-pvop="${i}|${k}" ${o.sim || o.off ? '' : 'checked'}><span>${esc(o.txt)}${o.sim ? `<small>Ressemble à une ligne déjà dans ORCA : « ${esc(o.sim)} »</small>` : ''}${o.warn ? `<small class="pvwarn">⚠ ${esc(o.warn)}</small>` : ''}</span></label></li>`;
  modal('Intégrer le PV Excel', `<div class="pvx">${plan.map((p, i) => `<section class="${p.ops.length ? '' : 'off'}"><div class="pvxh"><b>${DJ[dow(p.r.iso)]} ${shortDate(p.r.iso)}</b><span>${p.r.ctrls.map(t => triTag(t)).join(' ')}</span><em>${p.skip || (p.ops.length ? p.ops.length + (p.ops.length > 1 ? ' ajouts' : ' ajout') : 'rien à ajouter')}</em></div>
      ${p.ops.length ? `<ul>${p.ops.map((o, k) => line(p, i, o, k)).join('')}</ul>` : ''}${p.kept.length ? `<details><summary>${p.kept.length > 1 ? p.kept.length + ' différences' : '1 différence'} avec l'Excel, ORCA est gardé</summary><ul>${p.kept.map(t => `<li>${esc(t)}</li>`).join('')}</ul></details>` : ''}</section>`).join('')}</div>
    <p class="note">${nb ? 'Décoche ce que tu ne veux pas reprendre. Ce qui est déjà saisi dans ORCA n\'est jamais modifié.' : 'Tout est déjà dans ORCA : rien à intégrer.'}</p>`, nb ? () => {
      const on = new Set([...document.querySelectorAll('[data-pvop]:checked')].map(i => i.dataset.pvop)); let n = 0, nj = 0;
      plan.forEach((p, i) => { const ops = p.ops.filter((o, k) => on.has(i + '|' + k)); if (!ops.length) return;
        const x = S.days[p.r.iso] ||= {}; x.imported = 1; for (const o of ops) o.run(x);
        log(x, 'import', 'PV Excel intégré', '', xs.map(f => f.name).join(', ') + ' : ' + ops.map(o => o.txt).join(' ; ')); n += ops.length; nj++; });
      if (!n) return toast('Rien de coché : rien n\'a été intégré');
      save(); render(); toast(`${n} ajout${n > 1 ? 's' : ''} sur ${nj} jour${nj > 1 ? 's' : ''}`);
    } : null, '', nb ? 'Intégrer' : 'Fermer');
}
// ce que le PV Excel apporterait à une journée, ligne par ligne : ce qui est saisi dans ORCA prime, le PV Excel complète
function pvOps(x, d, iso) {
  const ops = [], kept = [], add = (txt, run, sim, warn) => ops.push({ txt, run, sim, warn }), INSP = { im: 'Inspection du matin', ia: 'Inspection de l\'après-midi' };
  const tm = v => { const m = /^(\d\d):(\d\d)$/.exec(v || ''); return m ? +m[1] * 60 + +m[2] : null; }, gap = (a, b) => { a = tm(a); b = tm(b); return a == null || b == null ? null : Math.abs(a - b); };
  const norm = t => (t || '').trim().toLowerCase().replace(/\s+/g, ' '), court = t => { t = (t || '').replace(/\s+/g, ' ').trim(); return t.length > 90 ? t.slice(0, 88) + '…' : t; };
  // le TdS du PV Excel ne remplace jamais le TdS officiel d'ORCA (sinon l'ISO, l'extension et le MEDEVAC sont faussés)
  if (!x.tds && d.tds && !tdsFor(iso)) add('Vacations : ' + d.tds.ctrls.map(c => c.tri + ' ' + c.segs.map(s => s.s + '-' + s.e).join(' et ')).join(', '), y => { y.tds = d.tds; });
  const P = d.prise || {}, pt = [P.controle && 'contrôle quotidien ' + P.controle, P.situation && 'situation opérationnelle ' + P.situation].filter(Boolean);
  if (pt.length && !(x.prise && (x.prise.controle || x.prise.situation))) add('Prise de service : ' + pt.join(', '), y => { y.prise = d.prise; });
  else if (pt.length) for (const [k, l] of [['controle', 'Contrôle quotidien'], ['situation', 'Situation opérationnelle']]) if (P[k] && norm(P[k]) !== norm(x.prise[k])) kept.push(`${l} : « ${court(x.prise[k] || 'vide')} » dans ORCA, « ${court(P[k])} » dans l'Excel`);
  for (const k in d.insp || {}) { const o = (x.insp || {})[k], n = d.insp[k];
    if (!o || !o.time) add(`${INSP[k] || 'Inspection'} : ${[n.time, n.comment].filter(Boolean).join(', ')}`, y => { (y.insp ||= {})[k] = n; });
    else if (n.time && n.time !== o.time) kept.push(`${INSP[k] || 'Inspection'} : ${o.time} dans ORCA, ${n.time} dans l'Excel`); }
  const E0 = x.events || [], have = new Set(E0.map(e => norm(e.text)));
  // « RCC 6/6/6 » (anciens imports) = RWYCC 6/6/6
  const rwOf = e => { if (e.rwycc) return e.rwycc; const m = /^\s*(?:RCC|RWYCC)\b\s*:?\s*(\d)(?:\s*\/\s*(\d)\s*\/\s*(\d))?/i.exec(e.text || ''); return m ? (m[2] ? [m[1], m[2], m[3]] : [m[1], m[1], m[1]]).join('/') : ''; };
  const rw = [...E0.map(e => ({ v: rwOf(e), t: e.time })), ...Object.values(x.insp || {}).filter(Boolean).map(i => ({ v: i.rwycc, t: i.time }))].filter(r => r.v);
  // MEDEVAC écrit en lignes libres dans le PV Excel (« Appel du BRIA pour RHL15 », « Infos à RHL15 : niveau 1 SSLIA… », « TOT RHL15 ») → fiche MEDEVAC
  const medUsed = new Set();
  for (const b of (d.events || []).filter(e => e.time && /appel\s+du\s+bria\b/i.test(e.text || ''))) {
    const ind = ((/bria\s+(?:pour|:)?\s*([A-Z]{2,4}\s?\d{1,4})/i.exec(b.text) || [])[1] || '').replace(/\s/g, '').toUpperCase(); if (!ind) continue;
    if ((x.med || []).some(m => String(m.ind || '').toUpperCase() === ind && (m.bria === b.time || !m.bria))) continue;
    const mine = (d.events || []).filter(e => e !== b && e.time && new RegExp('\\b' + ind + '\\b', 'i').test(e.text || '') && (tm(e.time) - tm(b.time) + 1440) % 1440 < 360);
    const inf = mine.find(e => /^\s*infos?\b/i.test(e.text)), tot = mine.find(e => /^\s*(TOT|d[ée]collage)\b/i.test(e.text));
    const ctrl = ((/contr[ôo]leur\s+rappel[ée]\s*:?\s*([A-Z]{3})\b/i.exec(b.text) || [])[1] || '').toUpperCase();
    const sslia = ((/niveau\s*(\d{1,2})\s*SSLIA|SSLIA\s*(?:niveau)?\s*:?\s*(\d{1,2})/i.exec((inf || {}).text || '') || []).slice(1).find(Boolean)) || '';
    const insp = Object.values(Object.assign({}, x.insp, d.insp)).map(i => i && i.time).filter(t => t && t <= b.time).sort().at(-1) || '';
    const m = { id: uid(), ind, ctrl, bria: b.time, info: inf ? inf.time : '', sslia, lastInsp: insp, tot: tot ? tot.time : '', stayed: '' };
    [b, inf, tot].filter(Boolean).forEach(e => medUsed.add(e));
    const g = m.tot && typeof medVolGap === 'function' ? medVolGap(iso, m.tot) : null;
    add(`Fiche MEDEVAC ${ind} : appel du BRIA ${m.bria}${m.info ? ', infos ' + m.info : ''}${sslia ? ', SSLIA ' + sslia : ''}${m.tot ? ', TOT ' + m.tot : ''}${ctrl ? ', ' + ctrl + ' rappelé' : ' · contrôleur rappelé à renseigner'}`,
      y => { (y.med ||= []).push(m); log(y, 'med:' + m.id, 'Création', '', `${ind} ${ctrl} BRIA ${m.bria} (PV Excel)`); }, '', g ? medGapTxt(m.tot, g) : '');
    if (g) ops.push({ txt: `Prendre plutôt le départ des vols comme TOT : ${g.vol}`, run: y => { const f = (y.med || []).find(v => v.id === m.id); if (f) f.tot = g.vol; }, off: 1 });
  }
  for (const e of d.events || []) {
    if (medUsed.has(e)) continue;
    if (have.has(norm(e.text))) continue;
    if ((x.med || []).some(m => m.ind && e.text.toUpperCase().includes(String(m.ind).toUpperCase()) && [m.bria, m.info, m.tot, m.ldg, m.alert].includes(e.time))) continue;
    if (e.rwycc && rw.some(r => { const g = gap(r.t, e.time); return r.v === e.rwycc && (e.notime || g == null || g <= 60); })) continue;
    // même moment qu'un événement saisi à la main : sans doute le même, décoché d'office
    const s = e.rwycc ? null : E0.find(o => o.at !== 'import' && !o.rwycc && gap(o.time, e.time) != null && gap(o.time, e.time) <= 5);
    add(`${e.time ? e.time + ' ' : ''}${court(e.text)}`, y => { y.events ||= []; y.events.push(y.events.some(o => o.id === e.id) ? Object.assign({}, e, { id: uid() }) : e); }, s ? s.time + ' ' + court(s.text) : ''); }
  if (d.ats && !(x.ats || []).length) add('Fiche ATS : ' + d.ats.map(f => [f.vol, f.fact === 'dec' ? 'décollage' : 'dégagement', f.mvt].filter(Boolean).join(' ')).join(', '), y => { y.ats = d.ats; });
  for (const k in d.lundiDone || {}) if (!(x.lundiDone || {})[k]) add(`${k} : ${d.lundiDone[k].res || 'fait'}`, y => { (y.lundiDone ||= {})[k] = d.lundiDone[k]; });
  if (d.pvSent && !x.pvSent) add('PV noté comme envoyé', y => { y.pvSent = d.pvSent; });
  return { ops, kept };
}
document.addEventListener('change', e => { if (e.target.id === 'pvfile') { pvImportFiles(e.target.files); e.target.value = ''; } });
['dragenter', 'dragover'].forEach(ev => document.addEventListener(ev, e => { const z = e.target.closest && e.target.closest('#pvdrop'); if (!z) return; e.preventDefault(); z.classList.add('on'); }));
document.addEventListener('dragleave', e => { const z = e.target.closest && e.target.closest('#pvdrop'); if (z) z.classList.remove('on'); });
document.addEventListener('drop', e => { const z = e.target.closest && e.target.closest('#pvdrop'); if (!z) return; e.preventDefault(); z.classList.remove('on'); pvImportFiles(e.dataTransfer.files); });

// RWYCC en vigueur : la dernière valeur du jour, inspection de piste ou mise à jour en cours de journée
function rwyNow() { const d = day(), l = [];
  for (const k in d.insp || {}) { const i = d.insp[k]; if (i && i.time && i.rwycc) l.push({ t: i.time, v: i.rwycc }); }
  for (const e of d.events || []) if (e.rwycc) l.push({ t: e.time, v: e.rwycc });
  return l.sort((a, b) => a.t.localeCompare(b.t)).at(-1) || null; }
// mise à jour du RWYCC en dehors des inspections : enregistrée comme un événement du PV (heure LT, 3 tiers 6/5/3 comme l'inspection de piste, motif)
function editRwycc(id) {
  if (locked()) return;
  const d = day(), ev = id ? (d.events || []).find(e => e.id === id) : null, cur = ev ? ev.rwycc : (rwyNow() || {}).v || '6/6/6', rw = cur.split('/');
  const tier = (n, val) => `<div><label>Tiers ${n}</label><div class="seg">${['6', '5', '3'].map(c => `<label><input type="radio" name="rw${n}" value="${c}" ${val === c ? 'checked' : ''}><span>${c}</span></label>`).join('')}</div></div>`;
  modal(ev ? 'Modifier la mise à jour RWYCC' : 'Mettre à jour le RWYCC', `${rwyNow() && !ev ? `<p class="note">En vigueur : <b>${esc(rwyNow().v)}</b> depuis ${esc(rwyNow().t)} LT</p>` : ''}<div class="fg">${timeField('time', 'Heure LT', ev ? ev.time : nowHM(), true)}</div>
  ${tier(1, rw[0])}${tier(2, rw[1])}${tier(3, rw[2])}
  <div><label for="rwc">Motif <small>(facultatif)</small></label><input id="rwc" name="note" maxlength="200" value="${esc(ev ? ev.note || '' : '')}" placeholder="ex. averse, piste mouillée"></div>`, f => {
    if (badTime(f.time) || !f.time) return toast('Heure invalide (HH:MM)'), false;
    const val = [f.rw1 || '6', f.rw2 || '6', f.rw3 || '6'].join('/'), note = (f.note || '').trim(), text = `RWYCC ${val}${note ? ' : ' + note : ''}`;
    d.events ||= [];
    if (ev) { log(d, 'ev:' + ev.id, 'RWYCC', ev.rwycc, val); Object.assign(ev, { time: normT(f.time), rwycc: val, note, text }); }
    else { const n = { id: uid(), time: normT(f.time), text, rwycc: val, note, author: S.user || '?', at: stamp() }; d.events.push(n); log(d, 'ev:' + n.id, 'Création', '', n.time + ' ' + text); }
    toast('RWYCC ' + val + ' enregistré');
  }, ev ? '<button type="button" data-del-ev="' + ev.id + '">Supprimer</button>' : '');
}
function editEvent(id, pre) {
  if (locked()) return;
  const d = day(), ev = id ? (d.events || []).find(e => e.id === id) : null;
  if (ev && ev.rwycc) return editRwycc(id);
  modal(ev ? 'Modifier l\'événement' : 'Ajouter un événement', `<div class="fg">${timeField('time', 'Heure LT', ev ? ev.time : nowHM(), true)}</div>
  ${ev ? '' : `<div class="sugs"><label>Propositions <span class="note">· touche pour remplir · ☆ = l'ajouter à tes ajouts rapides</span></label><div class="sugl">${S.evCat.length ? '' : `<span class="note">${isChef() ? 'Aucune proposition pour l\'instant : écris l\'événement, puis coche « Ajouter aux propositions » pour qu\'il apparaisse ici.' : 'Aucune proposition pour l\'instant. Le chef CA peut en ajouter.'}</span>`}${S.evCat.map((q, i) => { const on = myQuick().includes(q); return `<span class="sug${on ? ' on' : ''}"><button type="button" class="sgt" data-sug="${i}">${esc(q.replace(/ : $/, ''))}</button><button type="button" class="sgs" data-star="${i}" title="${on ? 'Retirer de' : 'Ajouter à'} mes ajouts rapides">${on ? '★' : '☆'}</button>${isChef() ? `<button type="button" class="sgs sgx" data-sugdel="${i}" title="Retirer des propositions (chef CA)">✕</button>` : ''}</span>`; }).join('')}</div></div>`}
  <div><label for="text">Événement</label><textarea id="text" name="text" rows="4" maxlength="500" required>${esc(ev ? ev.text : (pre || ''))}</textarea><div class="note" id="cnt">${(ev ? ev.text.length : 0)}/500</div></div>
  ${ev ? '' : `${isChef() ? '<label class="chk"><input type="checkbox" name="addcat"> Ajouter ce texte aux propositions (pour tous)</label>' : ''}<label class="chk"><input type="checkbox" name="addquick"> Ajouter à mes ajouts rapides</label>`}`, f => {
    const text = (f.text || '').trim().slice(0, 500);
    if (!text) return toast('Texte requis'), false;
    if (badTime(f.time) || !f.time) return toast('Heure invalide (HH:MM)'), false;
    d.events ||= [];
    if (ev) { log(d, 'ev:' + ev.id, 'Heure', ev.time, normT(f.time)); log(d, 'ev:' + ev.id, 'Texte', ev.text, text); ev.time = normT(f.time); ev.text = text; }
    else {
      const base = (text.match(/^[^:]*:\s*/) || [text])[0].replace(/\s+$/, ' ').replace(/: $/, ': ');
      if (f.addcat && isChef() && !S.evCat.includes(base)) S.evCat.push(base);
      if (f.addquick && !myQuick().includes(base)) setMyQuick(myQuick().concat(base));
      const n = { id: uid(), time: normT(f.time), text, author: S.user || '?', at: stamp() }; d.events.push(n); log(d, 'ev:' + n.id, 'Création', '', n.time + ' ' + text); }
  }, ev ? '<button type="button" data-del-ev="' + ev.id + '">Supprimer</button>' : '');
}
document.addEventListener('input', e => { if (e.target.id === 'text' && $('#cnt')) $('#cnt').textContent = e.target.value.length + '/500'; });
document.addEventListener('click', e => {
  const b = e.target.closest('[data-del-ev]'); if (!b) return;
  const d = day(), ev = d.events.find(x => x.id === b.dataset.delEv);
  log(d, 'pv', 'Événement supprimé', ev.time + ' ' + ev.text, ''); d.events = d.events.filter(x => x !== ev); save(); close(); render();
});

function editLundi(i) {
  if (locked()) return;
  const l = S.lundi[i], d = day(), x = (d.lundiDone || {})[l] || {};
  modal('Essai du lundi — ' + l, `<div class="fg">${timeField('time', 'Heure LT', x.time || nowHM(), true)}<div><label for="res">Résultat</label><input id="res" name="res" value="${esc(x.res || 'RAS')}"></div></div>${/GE1/.test(l) ? `<label for="ge">Groupe électrogène</label><select id="ge" name="ge">${['GE1', 'GE2'].map(g => `<option ${g === (x.ge || d.lundiGE || 'GE1') ? 'selected' : ''}>${g}</option>`).join('')}</select>` : ''}`, f => {
    if (badTime(f.time)) return toast('Heure invalide'), false;
    d.lundiDone ||= {}; log(d, 'lundi', l, x.time ? x.time + ' ' + (x.res || '') : '', normT(f.time) + ' ' + f.res);
    d.lundiDone[l] = { time: normT(f.time), res: f.res, by: x.by || S.user, ...(f.ge ? { ge: f.ge } : {}) };
  });
}


// ---------- tous les PV : les 12 mois de l'année en mini-calendriers ; vert = PV renseigné, gris = rien de saisi
let pvYear = null;
VIEWS.pvlist = () => {
  const y = pvYear || +todayISO().slice(0, 4), t = todayISO();
  const has = dt => { const x = S.days[dt]; return x && ((x.events || []).length || (x.ats || []).length || (x.med || []).length || Object.values(x.insp || {}).some(i => i && i.time)); };
  const month = mo => { const m = `${y}-${pad(mo)}`, nd = new Date(y, mo, 0).getDate(), lead = (new Date(y, mo - 1, 1).getDay() + 6) % 7; let n = 0, cells = '<span></span>'.repeat(lead);
    for (let i = 1; i <= nd; i++) { const dt = `${m}-${pad(i)}`, h = has(dt); if (h) n++; cells += `<button type="button" class="pvd${h ? ' on' : ''}${dt === t ? ' tdy' : ''}${dt > t ? ' fut' : ''}" data-pvlgo="${dt}" title="${shortDate(dt)}${h ? ' · PV renseigné' : ''}">${i}</button>`; }
    return `<section class="pvm"><h3>${new Date(y, mo - 1, 1).toLocaleDateString('fr-FR', { month: 'long' })} <span>${n ? n + ' PV' : ''}</span></h3><div class="pvmg">${['L', 'M', 'M', 'J', 'V', 'S', 'D'].map(x => `<span class="dw">${x}</span>`).join('')}${cells}</div></section>`; };
  return `<div class="vhead"><div><h1>Tous les PV ${y}</h1><p class="vdate">Vert : PV renseigné. Touche un jour pour l'ouvrir.</p></div><div class="vnav"><button type="button" data-pvly="${y - 1}" aria-label="Année précédente">‹ ${y - 1}</button><button type="button" data-pvly="${y + 1}" aria-label="Année suivante">${y + 1} ›</button><a class="btnlike" href="#pv">← Retour au PV</a></div></div>
    <div class="pvyr">${Array.from({ length: 12 }, (_, i) => month(i + 1)).join('')}</div>`;
};
document.addEventListener('click', e => { const g = e.target.closest('[data-pvlgo]'); if (g) { date = g.dataset.pvlgo; location.hash = '#pv'; return; } const yb = e.target.closest('[data-pvly]'); if (yb) { pvYear = +yb.dataset.pvly; render(); } });

// navigation entre les jours du PV : même présentation que la page Vols (veille · jour · lendemain, calendrier, aujourd'hui)
function pvNav() { const today = todayISO();
  return `<div class="vnav vdnav pvnav"><button data-d="-1" aria-label="Jour précédent">‹</button><div class="vdays">${[-1, 0, 1].map(k => { const d = E.addDays(date, k), dt = new Date(d + 'T12:00:00');
    return `<button type="button" data-pvday="${d}" class="${d === today ? 'vtd' : ''}${k === 0 ? ' vsel' : ''}"${k === 0 ? ' aria-current="date"' : ''}>${dt.toLocaleDateString('fr-FR', { weekday: 'short' })} ${dt.getDate()}</button>`; }).join('')}</div><button data-d="1" aria-label="Jour suivant">›</button>
    <button type="button" data-pvcal aria-label="Choisir une date" title="Choisir une date">📅</button><input type="date" id="dpick" value="${date}" aria-label="Date" tabindex="-1" class="pvdpick"><button data-d="0" ${date === today ? 'disabled' : ''}>Aujourd'hui</button><a class="btnlike" href="#pvlist">Tous les PV</a></div>`; }
// bandeau quand le PV affiché n'est pas celui d'aujourd'hui
function pvPast() { const t = todayISO(); if (date === t) return '';
  const passe = date < t; return `<div class="pvpast ${passe ? 'old' : 'fut'}" role="status"><b>${passe ? 'PV d\'un jour passé' : 'PV d\'un jour à venir'}</b><span>${esc(longDate(date))}</span><button type="button" data-d="0">Revenir au PV d'aujourd'hui</button></div>`; }
document.addEventListener('click', e => {
  const d = e.target.closest('[data-pvday]'); if (d) { date = d.dataset.pvday; render(); return; }
  if (e.target.closest('[data-pvcal]')) { const p = document.getElementById('dpick'); if (p) { try { p.showPicker(); } catch (err) { p.focus(); p.click(); } } }
});

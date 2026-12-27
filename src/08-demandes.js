// =====================================================================
// DEMANDES : remplacement et switch (contrôleur → collègue → chef CA)
// =====================================================================
const RSTAT = { col: 'En attente du collègue', chef: 'En attente du chef CA', ok: 'Validée', ko: 'Refusée par le chef CA', kocol: 'Refusée par le collègue', ann: 'Annulée', rev: 'Annulée par le chef CA · TdS rétabli' };
S.requests ||= [];
S.pubs ||= [];
const slotOf = (tri, dt) => { const cs = ctrlsWith(dt); const c = cs && cs.find(x => x.tri === tri); return c ? (c.role === 'J2' ? 'PM' : 'AM') : null; };
const workDays = (tri, from, n) => { const r = []; for (let i = 0; i < n; i++) { const d0 = E.addDays(from, i); if (slotOf(tri, d0)) r.push(d0); } return r; };
// jours modifiés par une demande : { date: ctrls }
function reqPlan(q) {
  const plan = {};
  if (q.type === 'aide') { plan[q.dateA] = ctrlsWith(q.dateA); return plan; }
  plan[q.dateA] = ctrlsWith(q.dateA, { [q.by]: q.with });
  if (q.type === 'switch' && q.dateB) plan[q.dateB] = ctrlsWith(q.dateB, { [q.with]: q.by });
  return plan;
}
function reqChecks(q) {
  const plan = reqPlan(q), out = [];
  const [y, m, d] = q.dateA.split('-').map(Number);
  for (const dt in plan) {
    const cs = plan[dt]; if (!cs) { out.push({ ok: false, msg: `${shortDate(dt)} : pas de TDS` }); continue; }
    const st = Math.min(...cs.flatMap(c => c.segs.map(s => P(s.s))));
    const [yy, mm, dd] = dt.split('-').map(Number); const startAt = new Date(yy, mm - 1, dd, Math.floor(st / 60), st % 60);
    out.push({ ok: new Date() < startAt, msg: `${shortDate(dt)} : demande transmise avant le début de la vacation · NDS §4` });
    for (const r of checkDay(dt, cs, plan)) out.push(Object.assign({}, r, { msg: shortDate(dt) + ' · ' + r.msg }));
  }
  for (const tri of [q.by, q.with]) for (const dt of Object.keys(plan)) { const ratio = weekRatio(tri, dt, plan); if (ratio != null) out.push({ ok: ratio >= 0.13, msg: `${tri} · semaine du ${shortDate(mondayOf(dt))} : pauses = ${(ratio * 100).toFixed(1).replace('.', ',')} % des vacations (≥ 13 %) · NDS §2.4` }); }
  // dédoublonner
  const seen = new Set(); return out.filter(r => !seen.has(r.msg) && seen.add(r.msg));
}
const reqLabel = q => q.type === 'aide' ? `Aide : ${q.by} ne peut pas assurer son ${slotOf(q.by, q.dateA) || ''} du ${shortDate(q.dateA)} (aucune solution conforme trouvée)` : q.type === 'switch'
  ? `Switch : ${q.by} donne son ${slotOf(q.by, q.dateA) || ''} du ${shortDate(q.dateA)} à ${q.with}, et prend le ${slotOf(q.with, q.dateB) || ''} de ${q.with} le ${shortDate(q.dateB)}`
  : `Remplacement : ${q.with} remplace ${q.by} le ${shortDate(q.dateA)} (${slotOf(q.by, q.dateA) || '—'})`;
function beforeAfter(q) {
  // seuls les créneaux qui changent : date · AM/PM · avant → après
  const plan = reqPlan(q), rows = [];
  for (const dt of Object.keys(plan)) { const b = ctrlsWith(dt) || [], a2 = plan[dt] || [];
    for (let k = 0; k < Math.max(b.length, a2.length); k++) { const x = b[k], y = a2[k]; if ((x && x.tri) !== (y && y.tri)) rows.push(`<div class="bar2"><span class="bd">${WDL[(dow(dt) + 6) % 7]} ${shortDate(dt)}</span><span class="bs">${shift(y || x, k)}</span>${x && x.tri ? triTag(x.tri) : '<span class="note">—</span>'}<span class="ar">→</span>${y && y.tri ? triTag(y.tri) : '<span class="note">—</span>'}</div>`); } }
  return `<div class="bawrap"><div class="ba2">${rows.join('') || '<span class="note">Aucun changement</span>'}</div>${miniTds(q, plan)}</div>`;
}
// TdS compact : semaine(s) concernée(s), avant puis après la demande
function miniTds(q, plan) {
  const ds = Object.keys(plan).sort(); if (!ds.length) return '';
  const blocks = [...new Set(ds.map(mondayOf))].sort();
  const me = q.by, oth = q.with;
  const slot = (list, k) => list.find((x, i) => shift(x, i) === (k ? 'PM' : 'AM'));
  const tbl = (days, after) => `<table>${after ? '' : `<tr><th></th>${days.map(d => `<th class="${plan[d] ? 'hl' : ''}${d < todayISO() ? ' past' : ''}">${WDL[(dow(d) + 6) % 7]}<br>${d.slice(8, 10)}</th>`).join('')}</tr>`}
    ${[0, 1].map(k => `<tr><th>${k ? 'PM' : 'AM'}</th>${days.map(d => { const bef = ctrlsWith(d) || [], aft = plan[d] || bef, c = slot(after ? aft : bef, k), cb = slot(bef, k), ca = slot(aft, k);
      const ch = plan[d] && (cb && cb.tri) !== (ca && ca.tri), dim = c && c.tri !== me && c.tri !== oth;
      return `<td class="${ch ? (after ? 'chg' : 'chgb') : ''}">${c && c.tri ? (dim ? `<span class="tri oth">${esc(c.tri)}</span>` : `<span class="tri" style="background:${color(c.tri)}">${esc(c.tri)}</span>`) : ''}</td>`; }).join('')}</tr>`).join('')}</table>`;
  return `<div class="mtds">${blocks.map(m => { const days = []; for (let k = 0; k < 7; k++) days.push(E.addDays(m, k)); const td0 = tdsFor(m);
    return `<div class="mwk"><b>Semaine du ${shortDate(m)} au ${shortDate(days[6])}</b>${td0 ? ' · ' + esc(td0.doc.ref) : ''}<button type="button" class="ghost mopen" data-opentds="${ds.find(d => mondayOf(d) === m)}">Voir le TdS complet</button></div>
      <div class="mlab">Avant</div>${tbl(days, false)}<div class="mlab aft">Après validation</div>${tbl(days, true)}`; }).join('<hr class="msep">')}
    <div class="mleg"><span><i class="lchgb"></i>vacation cédée (avant)</span><span><i class="lchg"></i>nouvelle affectation (après)</span><span><span class="tri oth">ABC</span> autres contrôleurs</span></div></div>`;
}
const rulesSummary = rs => { const ko = rs.filter(r => !r.ok && !r.info);
  return ko.length ? `<div class="rbox ko"><b>${ko.length} règle(s) non respectée(s) : le chef CA refusera probablement</b>${ruleList(ko)}<details><summary class="note">Voir toutes les règles vérifiées (${rs.length})</summary>${ruleList(rs)}</details></div>`
    : `<details class="rok"><summary><b>✓ Conforme</b> <span class="note">${rs.filter(r => !r.info).length} règles vérifiées · voir le détail</span></summary>${ruleList(rs)}</details>`; };
function reqCard(q, actions) {
  const rs = q.status === 'chef' && q.type !== 'aide' ? reqChecks(q) : null;
  const ko = rs ? rs.filter(r => !r.ok && !r.info).length : 0;
  return `<div class="card req ${q.status}"><h3><span>${esc(reqLabel(q))}</span><span class="chip ${q.status === 'ok' ? 'c' : ''}">${RSTAT[q.status]}</span></h3>
  <div class="note">Déposée le ${esc(/^\d{4}-\d\d-\d\d \d\d:\d\d/.test(q.at || '') ? shortDate(q.at.slice(0, 10)) + ' à ' + q.at.slice(11, 16) : q.at)} par ${esc(q.by)}${q.motif ? ' · motif : ' + esc(q.motif) : ''}</div>${['col', 'chef'].includes(q.status) ? beforeAfter(q) : ''}
  ${rs ? (ko ? `<div class="rbox ko"><b>${ko} règle(s) non respectée(s)</b>${ruleList(rs.filter(r => !r.ok && !r.info))}<details><summary class="note">Voir toutes les règles vérifiées (${rs.length})</summary>${ruleList(rs)}</details></div>` : `<details class="rok"><summary><b>✓ Toutes les règles vérifiées sont respectées</b> <span class="note">voir le détail</span></summary>${ruleList(rs)}</details>`) : ''}
  ${q.chefNote ? `<div class="note">Chef CA (${esc(q.chefBy || '')}) : ${esc(q.chefNote)}</div>` : ''}
  <div class="acts" style="margin-top:8px">${actions || ''}</div></div>`;
}
function viewDEM() {
  const me = S.user;
  if (!me) return `<div class="top"><h1>Mes demandes</h1></div><div class="empty">Choisis ton trigramme dans « Connecté » pour faire une demande.</div>`;
  const mine = S.requests.filter(q => q.by === me).slice().reverse();
  const toMe = S.requests.filter(q => q.with === me && q.status === 'col');
  const other = S.roster.filter(r => r.tri !== me);
  const days = workDays(me, todayISO(), 70);
  const pre = reqPrefill; reqPrefill = null;
  return `<div class="top"><h1>Mes demandes</h1><span class="note">Connecté : ${triTag(me)}</span></div>
  ${toMe.length ? `<h2>À traiter : demandes de collègues</h2><div class="cards">${toMe.map(q => reqCard(q, `<button class="pri" data-rq="acc" data-id="${q.id}">Accepter</button><button data-rq="refcol" data-id="${q.id}">Refuser</button>`)).join('')}</div>` : ''}
  <div class="box" style="margin-top:14px"><h2>Nouvelle demande</h2><p>Les demandes se font directement sur le tableau de service : tu touches ta vacation, puis le collègue ou sa vacation.</p><div class="acts"><button class="pri" data-dmode-go>Ouvrir le tableau de service en mode demande</button></div></div>
  <h2 style="margin-top:14px">Mes demandes</h2><div class="cards">${mine.map(q => reqCard(q, q.status === 'col' || q.status === 'chef' ? `<button data-rq="ann" data-id="${q.id}">Annuler</button>` : '')).join('') || '<div class="empty">Aucune demande.</div>'}</div>`;
}
function newReqPreview() {
  const f = $('#newreq'); if (!f) return;
  const type = f.type.value, w = f.with.value;
  $('#rqbw').hidden = type !== 'switch';
  if (type === 'switch') {
    const cur = f.dateB.value, opts = w ? workDays(w, todayISO(), 70).filter(dd => !slotOf(S.user, dd) || dd === f.dateA.value) : [];
    f.dateB.innerHTML = opts.map(dd => `<option value="${dd}" ${dd === cur ? 'selected' : ''}>${shortDate(dd)} · ${WDL[(dow(dd) + 6) % 7]} · ${slotOf(w, dd)}</option>`).join('') || '<option value="">—</option>';
  }
  const q = { type, by: S.user, with: w, dateA: f.dateA.value, dateB: f.dateB.value };
  if (!w || !q.dateA || (type === 'switch' && !q.dateB)) { $('#rqprev').innerHTML = ''; return; }
  const rs = reqChecks(q), ko = rs.filter(r => !r.ok && !r.info).length;
  $('#rqprev').innerHTML = `<b>Aperçu avant / après</b>${beforeAfter(q)}<div class="rbox ${ko ? 'ko' : 'ok'}"><b>${ko ? `${ko} règle(s) de la note de service non respectée(s) : le chef CA refusera probablement` : 'Toutes les règles vérifiées sont respectées'}</b>${ruleList(rs)}</div>`;
}
document.addEventListener('change', e => { if (e.target.closest('#newreq')) newReqPreview(); });
document.addEventListener('submit', e => {
  if (e.target.id !== 'newreq') return; e.preventDefault();
  const f = e.target, q = { id: uid(), type: f.type.value, by: S.user, with: f.with.value, dateA: f.dateA.value, dateB: f.type.value === 'switch' ? f.dateB.value : '', motif: f.motif.value.trim(), status: 'col', at: stamp(), hist: [] };
  if (!q.with) return toast('Choisis un collègue');
  if (!q.dateA || (q.type === 'switch' && !q.dateB)) return toast('Choisis les vacations');
  q.hist.push({ at: q.at, by: S.user, what: 'Demande envoyée au collègue' });
  S.requests.push(q); notify(q.with, `${q.by} te demande : ${reqLabel(q)}`, 'demandes'); save(); toast('Demande envoyée à ' + q.with); render();
});
function applyReq(q) {
  const plan = reqPlan(q);
  q.prev = {};
  for (const dt in plan) { const d = day(dt); q.prev[dt] = d.tds ? JSON.parse(JSON.stringify(d.tds)) : null; log(d, 'tds', `${reqLabel(q)} (validée)`, (ctrlsWith(dt) || []).map(c => c.tri).join('/'), plan[dt].map(c => c.tri).join('/')); d.tds = { ctrls: JSON.parse(JSON.stringify(plan[dt])) }; }
  S.pubs.push({ at: stamp(), by: S.user, note: reqLabel(q) });
  const ds = Object.keys(plan).sort(); if (ds.length) bumpVer(ds[0], reqLabel(q));
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-rq]'); if (!b) return;
  const q = S.requests.find(x => x.id === b.dataset.id); if (!q) return;
  const act = b.dataset.rq;
  if (act === 'rev') { if (!isChef()) return toast('Réservé au chef CA');
    modal('Annuler la modification', `<p>${esc(reqLabel(q))}</p><p class="note">Le TdS de ces jours revient à son état d'avant la validation. Les deux contrôleurs sont prévenus.</p><div><label for="cn">Motif (facultatif)</label><input id="cn" name="cn"></div>`, f => {
      const dates = q.prev ? Object.keys(q.prev) : [q.dateA, q.dateB].filter(Boolean);
      for (const dt of dates) { const d = day(dt), was = q.prev ? q.prev[dt] : null; log(d, 'tds', `Annulation : ${reqLabel(q)}`, (ctrlsWith(dt) || []).map(c => c.tri).join('/'), was ? was.ctrls.map(c => c.tri).join('/') : 'TdS officiel'); if (was) d.tds = was; else delete d.tds; }
      q.status = 'rev'; q.hist.push({ at: stamp(), by: S.user, what: 'Annulée par le chef CA, TdS rétabli' + (f.cn.trim() ? ' : ' + f.cn.trim() : '') });
      S.pubs.push({ at: stamp(), by: S.user, note: 'Annulation : ' + reqLabel(q) });
      for (const t of [q.by, q.with]) if (t) notify(t, `Annulée par le chef CA, TdS rétabli : ${reqLabel(q)}${f.cn.trim() ? ' · ' + f.cn.trim() : ''}`, 'demandes');
      save(); toast('TdS rétabli'); render();
    }, '', 'Rétablir le TdS'); return; }
  if (act === 'acc') { q.status = 'chef'; q.hist.push({ at: stamp(), by: S.user, what: 'Acceptée par le collègue' }); notify('chef', `À valider : ${reqLabel(q)} (accepté par ${q.with})`, 'gestion'); notify(q.by, `${q.with} a accepté ta demande, elle part au chef CA`, 'demandes'); save(); toast('Transmise au chef CA'); return render(); }
  if (act === 'refcol') { notify(q.by, `${q.with} a refusé ta demande : ${reqLabel(q)}`, 'demandes'); q.status = 'kocol'; q.hist.push({ at: stamp(), by: S.user, what: 'Refusée par le collègue' }); save(); return render(); }
  if (act === 'ann') { q.status = 'ann'; q.hist.push({ at: stamp(), by: S.user, what: 'Annulée' }); save(); return render(); }
  if (!isChef()) return toast('Réservé au chef CA');
  if (act === 'aide') { date = q.dateA; render(); const f = document.getElementById('gesday'); if (f) f.scrollIntoView({ behavior: 'smooth' }); return; }
  if (act === 'clos') { q.status = 'ok'; q.chefBy = S.user; q.hist.push({ at: stamp(), by: S.user, what: 'Traitée par le chef CA' }); notify(q.by, `Le chef CA a traité ta demande du ${shortDate(q.dateA)}`, 'tds'); save(); return render(); }
  if (act === 'val') {
    const ko = reqChecks(q).filter(r => !r.ok && !r.info);
    modal('Valider la demande', `<p>${esc(reqLabel(q))}</p>${beforeAfter(q)}${ko.length ? `<div class="warn">${ko.length} règle(s) non respectée(s). Tu peux quand même valider en le justifiant.</div>${ruleList(ko)}` : ''}<div><label for="cn">Commentaire${ko.length ? ' (obligatoire)' : ' (facultatif)'}</label><input id="cn" name="cn"></div>`, f => {
      if (ko.length && !f.cn.trim()) return toast('Justification obligatoire'), false;
      q.status = 'ok'; q.chefNote = f.cn.trim(); q.chefBy = S.user; q.hist.push({ at: stamp(), by: S.user, what: 'Validée par le chef CA' }); applyReq(q);
      for (const t of [q.by, q.with]) notify(t, `Validée par le chef CA : ${reqLabel(q)}. Le TDS est mis à jour.`, 'tds');
    }, '', 'Valider');
  }
  if (act === 'ref') modal('Refuser la demande', `<p>${esc(reqLabel(q))}</p><div><label for="cn">Motif du refus (obligatoire)</label><input id="cn" name="cn" required></div>`, f => {
    if (!f.cn.trim()) return toast('Motif obligatoire'), false;
    q.status = 'ko'; q.chefNote = f.cn.trim(); q.chefBy = S.user; q.hist.push({ at: stamp(), by: S.user, what: 'Refusée par le chef CA' });
    for (const t of [q.by, q.with]) notify(t, `Refusée par le chef CA : ${reqLabel(q)} · ${f.cn.trim()}`, 'demandes');
  });
});


// =====================================================================
// GESTION DU TDS (chef CA)
// =====================================================================
function viewGES() {
  if (!isChef()) return `<div class="top"><h1>Gestion du TDS</h1></div><div class="empty">Réservé au chef CA et au chef CA par intérim.</div>`;
  const pend = S.requests.filter(q => q.status === 'chef'), waitCol = S.requests.filter(q => q.status === 'col');
  const done = S.requests.filter(q => q.status === 'ok' || q.status === 'ko' || q.status === 'rev').slice(-6).reverse();
  const props = S.props || [], prep = props.filter(p => p.status !== 'val').length;
  const mailRefs = [...new Set((S.mailTodo || []).filter(x => !x.sent).map(x => x.ref))];
  const kpi = (n, l, warn) => `<div class="kpi${n && warn ? ' y' : ''}"><b>${n}</b><span>${l}</span></div>`;
  const al = v0Alerts();
  const todo = al.map(x => `<div class="warn${x.left < 0 && x.val !== 'ok' ? ' ko' : ''}">${x.val === 'ok' ? '✓' : '⏰'} ${esc(v0Msg(x))}${x.missing ? ' <button type="button" class="qk" data-prop="new">Préparer le TdS</button>' : ''}</div>`).join('') + (pend.length ? `<div class="cards">${pend.map(q => reqCard(q, q.type === 'aide' ? `<button class="pri" data-rq="aide" data-id="${q.id}">Modifier le TDS de ce jour</button><button data-rq="clos" data-id="${q.id}">Clore</button>` : `<button class="pri" data-rq="val" data-id="${q.id}">Valider</button><button data-rq="ref" data-id="${q.id}">Refuser</button>`)).join('')}</div>` : '') + mailTodoHTML();
  const hist = (S.pubs.length || done.length) ? `<details class="box ghist"><summary><b>Historique</b> <span class="note">${done.length} décision(s) récente(s) · ${S.pubs.length} modification(s) publiée(s)</span></summary>
    ${done.length ? `<h3>Dernières décisions</h3><div class="cards">${done.map(q => reqCard(q, q.status === 'ok' && q.type !== 'aide' ? `<button data-rq="rev" data-id="${q.id}">Annuler ce ${q.type === 'switch' ? 'switch' : 'remplacement'} et rétablir le TdS</button>` : '')).join('')}</div>` : ''}
    ${S.pubs.length ? `<h3>Modifications publiées</h3><div class="hist">${S.pubs.slice().reverse().map(p => `<div><b>${esc(p.at)}</b> · ${esc(p.by)} · ${esc(p.note)}</div>`).join('')}</div>` : ''}</details>` : '';
  return `<div class="top"><h1>Gestion du TdS</h1><span class="chip">${esc(roleLabel(S.user))}</span></div>
  <div class="kpis">${kpi(pend.length, 'demande(s) à valider', 1)}${kpi(prep, 'TdS en préparation', v0Alerts().length)}${kpi(mailRefs.length, 'mail(s) à envoyer', 1)}</div>
  ${todo ? `<h2>À traiter</h2>${todo}` : ''}${waitCol.length ? `<p class="note">${waitCol.length} demande(s) en attente de réponse d'un collègue.</p>` : ''}
  <h2>Tableaux de service</h2>${tdsCards()}
  ${hist}`;
}
// envoi à l'équipe : nouvelle version à envoyer, TdS validé pas encore envoyé, ou envoyé (date)
// échéances : TdS validé (V1) au moins 1 mois avant son début ; V0 envoyée à l'équipe 2 semaines avant cette date
const valDue = from => { const [y, m, d] = from.split('-').map(Number); const t = new Date(y, m - 2, d); return t.getFullYear() + '-' + pad(t.getMonth() + 1) + '-' + pad(t.getDate()); };
const v0Due = from => E.addDays(valDue(from), -14);
function v0Alerts() {
  const today = todayISO(), out = [];
  for (const p of S.props || []) if (p.status === 'draft') { const due = v0Due(p.from), left = daysBetween(today, due); if (left <= 14) out.push({ ref: p.ref, from: p.from, due, left, id: p.id }); }
  for (const p of S.props || []) if (p.status === 'prop') { const others = S.roster.map(r => r.tri).filter(t => t !== p.by), allOk = others.length && others.every(t => (p.avis[t] || {}).v === 'ok'); const d7 = E.addDays(p.v0At || today, 7), dm = valDue(p.from), due = d7 < dm ? d7 : dm, left = daysBetween(today, due);
    if (allOk) out.push({ ref: p.ref, from: p.from, due, left, val: 'ok' }); else if (left <= 2) out.push({ ref: p.ref, from: p.from, due, left, val: 'due' }); }
  const nf = nextFrom(), due = v0Due(nf), left = daysBetween(today, due);
  if (left <= 30) out.push({ ref: 'Prochain TdS', from: nf, due, left, missing: true });
  return out;
}
const v0Msg = a => a.val === 'ok' ? `${a.ref} : tout le monde a répondu favorablement, tu peux valider le TdS (V1).` : a.val ? `${a.ref} : à valider ${a.left < 0 ? `depuis le ${shortDate(a.due)} (en retard de ${-a.left} jour(s))` : a.left === 0 ? `aujourd'hui` : `avant le ${shortDate(a.due)}, dans ${a.left} jour(s)`} (1 semaine après l'envoi de la V0, au plus tard 1 mois avant le début le ${shortDate(valDue(a.from))}).` : `${a.missing ? `Le TdS qui commence le ${shortDate(a.from)} n'est pas encore préparé` : `${a.ref} (début ${shortDate(a.from)}) : V0 pas encore envoyée à l'équipe`} · ${a.left < 0 ? `échéance dépassée de ${-a.left} jour(s) (${shortDate(a.due)})` : a.left === 0 ? `échéance aujourd'hui` : `à envoyer avant le ${shortDate(a.due)}, dans ${a.left} jour(s)`} (2 semaines avant la validation, elle-même 1 mois avant le début).`;
// étapes : brouillon → envoyé à l'équipe (V0) → validé (V1) → envoyé (V1 diffusé)
function stepper(doc, isProp, st) {
  const pend = (S.mailTodo || []).some(x => x.ref === doc.ref && !x.sent);
  const k = !isProp ? (pend ? 4 : 5) : st === 'draft' ? 1 : st === 'prop' ? 2 : doc.sentAt ? 5 : 4;
  const L = ['Brouillon', 'V0 envoyée', 'Validé', 'Diffusé'];
  return `<div class="tstep">${L.map((l, i) => `<span class="${i + 1 < k ? 'd' : i + 1 === k ? 'c' : ''}">${i + 1 < k ? '✓ ' : ''}${l}</span>`).join('<i></i>')}</div>`;
}
function sentLine(doc, isProp, st) {
  const pend = (S.mailTodo || []).filter(x => x.ref === doc.ref && !x.sent), last = (S.mailTodo || []).filter(x => x.ref === doc.ref && x.sent).map(x => x.sent).sort().pop();
  if (pend.length) return `<div class="tc-s todo">✉ ${esc(pend[pend.length - 1].v)} pas encore envoyée à l'équipe · voir « À traiter »</div>`;
  
  if (isProp && st === 'val' && !doc.sentAt) return `<div class="tc-s todo">✉ Validé, à diffuser à l'équipe <button type="button" class="qk" data-docsent="${doc.id}">Marquer envoyé</button></div>`;
  return '';
}
document.addEventListener('click', e => { const b = e.target.closest('[data-docsent]'); if (!b) return; const p = (S.props || []).find(x => x.id === b.dataset.docsent); if (p) { p.sentAt = stamp(); save(); toast('Marqué comme envoyé'); render(); } });
// une carte par TdS : dates, version, état, règles, actions
function tdsCards() {
  const docs = TD.docs.slice().sort((x, y) => x.from < y.from ? -1 : 1), today = todayISO();
  const AV = p => { const others = S.roster.map(r => r.tri).filter(t => t !== p.by); const n = k => others.filter(t => (p.avis[t] || {}).v === k).length; return `${n('ok')} ✓ · ${n('modif')} modif. · ${n('ko')} ✗ · ${others.filter(t => !p.avis[t]).length} sans réponse`; };
  const cards = docs.map(doc => {
    const isProp = (S.props || []).includes(doc), st = isProp ? doc.status : 'val', end = E.addDays(doc.from, doc.weeks.length * 7 - 1);
    const pill = st === 'draft' ? '<span class="tpill dr">Brouillon</span>' : st === 'prop' ? '<span class="tpill pr">Envoyé aux contrôleurs</span>' : '<span class="tpill ok">Validé</span>';
    const now = doc.from <= today && end >= today ? '<span class="tpill tnow">En cours</span>' : end < today ? '<span class="tpill past">Terminé</span>' : '';
    const is = auditDoc(doc), v = String(doc.version || '').split(' ')[0];
    const acts = isProp ? `<button data-prop="edit" data-id="${doc.id}">${propEdit === doc.id ? 'Fermer' : 'Ouvrir'}</button>${st === 'draft' ? `<button class="pri" data-prop="send" data-id="${doc.id}">Envoyer en V0</button>` : ''}${st === 'prop' ? `<button class="pri" data-prop="val" data-id="${doc.id}">Valider (V1)</button>` : ''}<button class="ghost" data-prop="del" data-id="${doc.id}" aria-label="Supprimer">✕</button>`
      : `<button data-godoc="${doc.from}">Voir</button>`;
    return `<div class="tcard st-${st}${propEdit === doc.id ? ' open' : ''}"><div class="tc-h"><b>${esc(doc.ref)}</b><span class="tv">${esc(v)}</span>${now}</div>
      <div class="tc-d">${shortDate(doc.from)} → ${shortDate(end)}${doc.maj ? ` · MAJ ${esc(doc.maj)}` : ''}</div>
      ${stepper(doc, isProp, st)}${isProp && st === 'draft' ? (() => { const due = v0Due(doc.from), l = daysBetween(todayISO(), due); return `<div class="tc-s ${l <= 14 ? 'todo' : ''}">⏰ V0 à envoyer avant le ${shortDate(due)}${l < 0 ? ' · en retard' : ` · dans ${l} j`}</div>`; })() : ''}${isProp && st === 'prop' ? (() => { const d7 = E.addDays(doc.v0At || todayISO(), 7), dm = valDue(doc.from), due = d7 < dm ? d7 : dm, l = daysBetween(todayISO(), due); return `<div class="tc-s ${l <= 2 ? 'todo' : ''}">⏰ À valider avant le ${shortDate(due)}${l < 0 ? ' · en retard' : ` · dans ${l} j`} (ou dès que tout le monde est d'accord)${doc.v0Rev ? ` · V0 modifiée ${doc.v0Rev} fois` : ''}</div>`; })() : ''}
      ${is.length ? auditBox(is) : '<div class="tc-r ok">✓ Règles respectées</div>'}
      ${isProp && st === 'prop' ? `<div class="tc-a">Avis : ${AV(doc)}</div>` : ''}${isProp && st === 'prop' ? (() => { const rq = reqsOf(doc), open = rq.filter(x => !x.done); return rq.length ? `<div class="tc-rq"><b>${open.length ? open.length + ' demande(s) de modification' : 'Demandes de modification traitées'}</b>${rq.map(x => `<div class="${x.done ? 'done' : ''}">${triTag(x.who)} ${esc(reqText(x.r))}${x.done ? ' <em class="rqok">traitée</em>' : ''}</div>`).join('')}${open.length ? `<button type="button" data-rqgo="${doc.id}|${Math.floor(daysBetween(doc.from, open[0].r.dt) / 7)}">Voir sur le TdS</button>` : ''}</div>` : ''; })() : ''}${sentLine(doc, isProp, st)}
      <div class="acts">${acts}</div></div>`;
  }).join('');
  const editor = (S.props || []).find(p => p.id === propEdit);
  return `<div class="tcards">${cards}<button type="button" class="tcard tnew" data-prop="new"><span>+</span>Préparer le prochain TdS</button></div>
    ${editor ? `${editor.status === 'prop' ? `<div class="box"><h3>Avis des contrôleurs</h3>${avisList(editor)}</div>` : ''}${propEditor(editor)}` : ''}`;
}
document.addEventListener('click', e => { const g = e.target.closest('[data-godoc]'); if (!g) return; date = g.dataset.godoc; tdsMode = 'per'; location.hash = 'tds'; render(); });
function gesPreview() {
  const f = $('#gesday'); if (!f) return;
  const et = effTds(), map = {};
  const prop = et.ctrls.map((c, k) => Object.assign({}, c, { tri: f['g' + k].value }));
  const q = { type: 'direct', by: '', with: '', dateA: date };
  const before = et.ctrls, changed = prop.some((c, k) => c.tri !== before[k].tri);
  if (!changed) { $('#gesprev').innerHTML = ''; return; }
  const rs = checkDay(date, prop), ko = rs.filter(r => !r.ok && !r.info).length;
  $('#gesprev').innerHTML = `<b>Avant / après</b><div class="ba"><div class="barow"><b>${shortDate(date)}</b><div><span class="note">Avant</span>${before.map((c, k) => `<span class="srow"><span class="sh">${shift(c, k)}</span>${triTag(c.tri)}</span>`).join('')}</div><div>→</div><div><span class="note">Après</span>${prop.map((c, k) => `<span class="srow"><span class="sh">${shift(c, k)}</span>${triTag(c.tri)}</span>`).join('')}</div></div></div>${ruleList(rs)}${ko ? '<div class="warn">Règle(s) non respectée(s) : motif obligatoire pour appliquer.</div>' : ''}`;
}
document.addEventListener('change', e => { if (e.target.closest('#gesday')) gesPreview(); });
document.addEventListener('submit', e => {
  if (e.target.id !== 'gesday') return; e.preventDefault();
  const f = e.target, et = effTds(), prop = et.ctrls.map((c, k) => Object.assign({}, c, { tri: f['g' + k].value }));
  if (!prop.some((c, k) => c.tri !== et.ctrls[k].tri)) return toast('Aucun changement');
  const ko = checkDay(date, prop).filter(r => !r.ok && !r.info);
  if (ko.length && !f.gm.value.trim()) return toast('Motif obligatoire : règle(s) non respectée(s)');
  const d = day(); log(d, 'tds', 'Modification chef CA' + (f.gm.value ? ' : ' + f.gm.value : ''), et.ctrls.map(c => c.tri).join('/'), prop.map(c => c.tri).join('/'));
  const info = chgInfo(date, et.ctrls.map(c => c.tri), prop.map(c => c.tri), () => { d.tds = { ctrls: JSON.parse(JSON.stringify(prop)) }; });
  S.pubs.push({ at: stamp(), by: S.user, note: `${shortDate(date)} : ${et.ctrls.map(c => c.tri).join('/')} → ${prop.map(c => c.tri).join('/')}${f.gm.value ? ' (' + f.gm.value + ')' : ''}` });
  bumpVer(date, chgText(date, et.ctrls.map(c => c.tri), prop.map(c => c.tri)) + (f.gm.value ? ' (' + f.gm.value + ')' : ''), null, info);
  save(); toast('TDS modifié'); render();
});



// ---------- points à revoir d'un TdS : regroupés par règle, une ligne par contrôleur, avec les périodes exactes
const WDF = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const dList = ds => { const g = {}; for (const d of ds) (g[d.slice(5, 7)] ||= []).push(d.slice(8)); const parts = Object.entries(g).map(([m, xs]) => xs.join(', ') + '/' + m); return parts.length > 1 ? parts.slice(0, -1).join(', ') + ' et ' + parts.at(-1) : parts[0]; };
const dLong = dt => WDF[dow(dt)] + ' ' + shortDate(dt);
function win7(tri, dt, eff) { // périodes de 7 jours contenant dt où la limite est dépassée
  const out = [];
  for (let s = -6; s <= 0; s++) { const a = E.addDays(dt, s); let tot = 0; const vs = [];
    for (let k = 0; k < 7; k++) { const d = E.addDays(a, k), c = (ctrlsWith(d) || []).find(y => y.tri === tri); if (c) { const l = vacLen(c); tot += eff ? l + 15 : l; vs.push(d); } }
    if (tot > (eff ? MAX_EFF7 : MAX_VAC7)) out.push({ a, b: E.addDays(a, 6), tot, vs }); }
  return out;
}
function auditGroups(issues) {
  const G = new Map(), add = (key, x) => (G.get(key) || G.set(key, { key, items: [] }).get(key)).items.push(x);
  for (const x of issues) { let m = /^([A-Z]{2,4}) : .*? de vacations sur 7 jours glissants/.exec(x.msg);
    if (m) { add('vac7', Object.assign({ tri: m[1] }, x)); continue; }
    m = /^([A-Z]{2,4}) : .*? de travail effectif sur 7 jours glissants/.exec(x.msg); if (m) { add('eff7', Object.assign({ tri: m[1] }, x)); continue; }
    const tri = (/^([A-Z]{2,4}) : /.exec(x.msg) || [])[1] || '';
    add('o:' + x.msg.replace(/^[A-Z]{2,4} : /, '').replace(/\d+([,.]\d+)?( h \d+)?/g, '#'), Object.assign({ tri }, x)); }
  return [...G.values()];
}
function auditBox(is) {
  const gs = auditGroups(is), conf = '<span class="aconf">à confirmer</span>';
  const card = g => {
    if (g.key === 'vac7' || g.key === 'eff7') { const eff = g.key === 'eff7', lim = eff ? MAX_EFF7 : MAX_VAC7, byT = {};
      for (const x of g.items) for (const w of win7(x.tri, x.dt, eff)) (byT[x.tri] ||= new Map()).set(w.a, w);
      const rows = Object.entries(byT).map(([tri, m]) => { const ws = [...m.values()].sort((p, q) => p.a < q.a ? -1 : 1), worst = Math.max(...ws.map(w => w.tot));
        return `<div class="arow" data-godoc="${ws[0].a}"><div class="al">${triTag(tri)} <b>${D(worst)}</b> <span class="ax">+${D(worst - lim)}</span></div>${ws.slice(0, 3).map(w => `<div class="ad">du ${dLong(w.a)} au ${dLong(w.b)} · ${w.vs.length} vacation${w.vs.length > 1 ? 's' : ''} : ${dList(w.vs)}${ws.length > 1 ? ' · ' + D(w.tot) : ''}</div>`).join('')}${ws.length > 3 ? `<div class="ad">et ${ws.length - 3} autre${ws.length > 4 ? 's' : ''} période${ws.length > 4 ? 's' : ''}</div>` : ''}</div>`; }).join('');
      return `<div class="arule"><div class="at">${eff ? 'Travail effectif sur 7 jours glissants : 48 h maximum' : 'Vacations sur 7 jours glissants : 44 h maximum'} ${conf}</div><div class="as">Arrêté du 08/07/2024, art. 25${eff ? ' · pauses et relève comprises' : ' · hors forfait de relève'}</div>${rows}</div>`; }
    const f = g.items[0], parts = f.msg.replace(/^[A-Z]{2,4} : /, '').split(' · '), byT = {};
    for (const x of g.items) (byT[x.tri || '—'] ||= []).push(x);
    return `<div class="arule"><div class="at">${esc(cap(parts[0].replace(/\d+([,.]\d+)?( h \d+)?/g, '…')))}</div>${parts[1] ? `<div class="as">${esc(cap(parts.slice(1).join(' · ')))}</div>` : ''}${Object.entries(byT).map(([tri, xs]) => `<div class="arow" data-godoc="${xs[0].dt}"><div class="al">${tri !== '—' ? triTag(tri) : ''}</div>${xs.slice(0, 4).map(x => `<div class="ad">${esc(dLong(x.dt))} · ${esc(x.msg.replace(/^[A-Z]{2,4} : /, '').split(' · ')[0])}</div>`).join('')}${xs.length > 4 ? `<div class="ad">et ${xs.length - 4} autre${xs.length > 5 ? 's' : ''} jour${xs.length > 5 ? 's' : ''}</div>` : ''}</div>`).join('')}</div>`;
  };
  return `<details class="tc-r ko tc-rd"><summary>✗ ${gs.length} règle${gs.length > 1 ? 's' : ''} non respectée${gs.length > 1 ? 's' : ''} <span class="note">· voir le détail</span></summary>${gs.map(card).join('')}<p class="note">Touche une ligne pour ouvrir le TdS à ce jour-là.</p></details>`;
}

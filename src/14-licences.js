// ---------- Licences et compétences (formules du tableau de suivi NTTB)
// Visibilité : chaque contrôleur ne voit que ses données ; chef CA et chef CA intérimaire voient tout.
const LIC = window.LIC;
if (!S.lic && window.LIC_DATA) { S.lic = JSON.parse(JSON.stringify(window.LIC_DATA)); save(); }
S.agents ||= [];
const isISP = tri => !!((S.roster.find(r => r.tri === tri) || {}).isp);
const licAll = () => !!S.user && ['chef', 'interim'].includes(fnOf(S.user));
const licPeople = () => { const ctrl = S.roster.filter(r => S.lic && S.lic[r.tri]).map(r => ({ id: r.tri, name: [r.first, r.last].filter(Boolean).join(' '), ctrl: true }));
  const oth = (S.agents || []).filter(x => S.lic && S.lic[x.id]).map(x => ({ id: x.id, name: x.first + ' ' + x.last, ctrl: false, fn: x.fn }));
  return licAll() ? ctrl.concat(oth) : ctrl.filter(p => p.id === S.user); };
const licItems = id => S.lic && S.lic[id] ? LIC.compute(S.lic[id], todayISO()) : [];
const licTodo = () => licPeople().flatMap(p => licItems(p.id).filter(i => i.st === 'urg' || i.st === 'prog').map(i => Object.assign({ who: p }, i)));
const LST = { ok: 'À jour', prog: 'À programmer', urg: 'Urgent', na: 'Non détenue' };
const LCOLS = [['med', 'VM3'], ['mu', 'Mention d\'unité'], ['pcu', 'PCU'], ['ml', 'Mention ling.'], ['pifa', 'PIFA'], ['isp', 'ISP'], ['exa', 'EXA'], ['he', 'Hab. élec.'], ['tra', 'TRA-MAN']];
const worst = arr => arr.find(i => i.st === 'urg') || arr.find(i => i.st === 'prog') || arr.find(i => i.st === 'ok') || arr[0];
let licSel = null;
const licCan = id => licAll() || id === S.user;   // le contrôleur met à jour sa propre fiche
const LSHORT = { med: 'VM3', mu: 'Mention d\'unité', pps1: 'PPS-SAU 1/3', pps2: 'PPS-SAU 2/3', pps3: 'PPS-SAU 3/3', fh: 'FH', ml: 'Mention ling.', pifa: 'PIFA', isp: 'ISP', exa: 'EXA', he: 'Hab. élec.', tra: 'TRA-MAN' };
const LORD = { urg: 0, prog: 1, ok: 2, na: 3 };
const licDone = it => it.group === 'PCU' && it.st === 'ok' && /suivie en temps/.test(it.act);   // session PCU déjà faite
const inTime = iso => { if (!iso) return ''; const d = Math.round((Date.parse(iso) - Date.parse(todayISO())) / 864e5); if (d < 0) return `dépassée de ${-d} j`; if (d === 0) return 'aujourd\'hui'; if (d < 45) return `dans ${d} j`; const m = Math.round(d / 30.4); return m < 24 ? `dans ${m} mois` : `dans ${Math.round(m / 12)} ans`; };
const licSorted = id => licItems(id).slice().sort((x, y) => LORD[x.st] - LORD[y.st] || (licDone(x) - licDone(y)) || (x.exp || '9').localeCompare(y.exp || '9'));
// fenêtres de recyclage (date anniversaire conservée si fait dans la fenêtre)
const licWin = (key, exp) => key === 'med' ? [LIC.add(exp, -45), LIC.add(exp, -15)] : ['mu', 'ml'].includes(key) ? [LIC.add(exp, -90), LIC.add(exp, -15)] : ['he', 'tra'].includes(key) ? [LIC.add(exp, -45), exp] : [null, null];
const ANNIV = ['med', 'mu', 'ml', 'he', 'tra'];

function viewLIC() {
  if (!S.user) return `<div class="top"><h1>Licences et compétences</h1></div><div class="empty">Choisis ton trigramme pour voir tes licences.</div>`;
  const ppl = licPeople(), all = licAll();
  if (!ppl.length) return `<div class="top"><h1>Licences et compétences</h1></div><div class="empty">Aucune donnée de compétences pour ${esc(S.user)}.</div>`;
  if (!all) licSel = S.user; else if (licSel && !ppl.find(p => p.id === licSel)) licSel = null;
  const tabs = all ? `<div class="lictabs"><button type="button" class="${!licSel ? 'on' : ''}" data-licsel="">Tous les agents</button>${ppl.map(p => { const its = licItems(p.id), w = worst(its); return `<button type="button" class="${licSel === p.id ? 'on' : ''}" data-licsel="${esc(p.id)}"><span class="ld lst-${w ? w.st : ''}" style="margin:0"></span>${p.ctrl ? triTag(p.id) : esc(p.id)}</button>`; }).join('')}</div>` : '';
  return `<div class="top"><h1>Licences et compétences</h1><span class="note">${all ? 'Vue chef CA' : 'Ta fiche'}</span></div>${tabs}${licSel ? licDetail(licSel) : licOverview(ppl)}`;
}
function licOverview(ppl) {
  const todo = licTodo().sort((x, y) => LORD[x.st] - LORD[y.st] || (x.exp || '9').localeCompare(y.exp || '9'));
  const todoBox = `<div class="box"><h2>${todo.length ? `À faire (${todo.length})` : 'Tout est à jour'}</h2>${todo.length ? `<ul class="ltodo2">${todo.map(i => `<li class="${i.st}" data-licsel="${esc(i.who.id)}"><span class="lpill ${i.st}">${i.st === 'urg' ? 'Urgent' : 'À programmer'}</span><b>${esc(i.who.id)}</b><span>${esc(LSHORT[i.key] || i.label)}</span><span class="note">${esc(i.act)}</span><span class="ldate">${i.exp ? LIC.fr(i.exp) + ' · ' + inTime(i.exp) : ''}</span></li>`).join('')}</ul>` : '<p class="note">Aucune échéance à programmer pour le moment.</p>'}</div>`;
  const cards = `<div class="lagents">${ppl.map(p => { const its = licSorted(p.id), nU = its.filter(i => i.st === 'urg').length, nP = its.filter(i => i.st === 'prog').length, nxt = its.filter(i => i.st !== 'na' && i.exp && !licDone(i)).sort((x, y) => x.exp.localeCompare(y.exp)).slice(0, 3);
    return `<button type="button" class="lagent ${nU ? 'urg' : nP ? 'prog' : 'ok'}" data-licsel="${esc(p.id)}"><div class="lah">${p.ctrl ? triTag(p.id) : `<b>${esc(p.id)}</b>`}<span>${esc(p.name)}</span></div>
      <div class="las">${nU ? `<span class="lpill urg">${nU} urgent${nU > 1 ? 's' : ''}</span>` : ''}${nP ? `<span class="lpill prog">${nP} à programmer</span>` : ''}${!nU && !nP ? '<span class="lpill ok">À jour</span>' : ''}</div>
      <ul>${nxt.map(i => `<li class="${i.st}"><span class="ld"></span>${esc(LSHORT[i.key] || i.label)}<span>${LIC.fr(i.exp)}</span></li>`).join('')}</ul><span class="note">Prochaines échéances · voir la fiche →</span></button>`; }).join('')}</div>`;
  // tableau complet, compact (dates mm/aa)
  const sh = iso => iso ? iso.slice(5, 7) + '/' + iso.slice(2, 4) : '—';
  const cell = (its, key) => { if (key === 'pcu') { const g = its.filter(i => i.group === 'PCU'); if (!g.length) return '<td>—</td>'; const w = worst(g); const nx = g.filter(i => i.exp >= todayISO()).sort((x, y) => x.exp.localeCompare(y.exp))[0]; return `<td class="${w.st}" title="${esc(g.map(i => i.label + ' : ' + i.act).join('\n'))}"><span class="ld"></span>${nx ? sh(nx.exp) : 'OK'}</td>`; }
    const it = its.find(i => i.key === key); if (!it) return '<td>—</td>'; if (it.st === 'na') return '<td class="na">—</td>';
    return `<td class="${it.st}" title="${esc(it.label + ' : ' + it.act)}"><span class="ld"></span>${key === 'pifa' ? it.done + '/' + it.volume + ' h' : sh(it.exp)}</td>`; };
  const table = `<details class="box lfull"><summary><b>Tableau complet</b> <span class="note">toutes les échéances (mois/année)</span></summary><div class="ltw"><table class="ltab lmini"><thead><tr><th></th>${LCOLS.map(c => `<th>${c[1]}</th>`).join('')}</tr></thead><tbody>${ppl.map(p => { const its = licItems(p.id); return `<tr data-licsel="${esc(p.id)}"><th>${p.ctrl ? triTag(p.id) : esc(p.id)}</th>${LCOLS.map(c => cell(its, c[0])).join('')}</tr>`; }).join('')}</tbody></table></div>
    <div class="lleg"><span class="ok"><span class="ld"></span>À jour</span><span class="prog"><span class="ld"></span>À programmer</span><span class="urg"><span class="ld"></span>Urgent ou non valide</span><span class="na"><span class="ld"></span>Non détenue</span></div></details>`;
  return todoBox + cards + table;
}
function licDetail(id) {
  const a = S.lic[id], its = licSorted(id), can = licCan(id), p = licPeople().find(x => x.id === id) || { name: id };
  const nU = its.filter(i => i.st === 'urg').length, nP = its.filter(i => i.st === 'prog').length;
  const card = it => {
    const btn = (act, lab, cls = '') => can ? `<button type="button" class="${cls}" data-lact="${act}|${esc(id)}|${it.key}">${lab}</button>` : '';
    let acts = '', extra = '';
    if (ANNIV.includes(it.key)) { const m = a[it.key] || {}; if (m.sched) extra = `<div class="note">Programmé le <b>${LIC.fr(m.sched)}</b></div>`; acts = btn('sched', m.sched ? 'Changer la date prévue' : 'Programmer') + btn('done', 'Recyclage effectué', 'pri') + btn('edit', 'Modifier les dates', 'ghost'); }
    else if (it.group === 'PCU') acts = btn('pcu', 'Session programmée / suivie', 'pri');
    else if (it.key === 'isp' || it.key === 'exa') { if (it.st !== 'na') { const m = a[it.key] || {}; if (m.sched) extra = `<div class="note">Programmé le <b>${LIC.fr(m.sched)}</b></div>`; } acts = (it.st !== 'na' ? btn('sched', 'Programmer / suivie le', 'pri') : '') + btn('edit', it.st === 'na' ? 'Ajouter la mention' : 'Modifier les dates', 'ghost'); }
    else if (it.key === 'pifa') { const r = it.volume ? Math.min(100, Math.round(it.done / it.volume * 100)) : 0; extra = `<div class="lbar"><i style="width:${r}%"></i></div><ul class="lses">${(a.pifa.ses || []).slice().reverse().slice(0, 6).map((s, k) => `<li>${LIC.fr(s[0])} · ${esc(s[1])} · <b>${s[2]} h</b>${can ? ` <button type="button" class="ghost" data-lpdel="${esc(id)}|${a.pifa.ses.length - 1 - k}" title="Supprimer">✕</button>` : ''}</li>`).join('')}</ul>`; acts = btn('pifa', 'Ajouter une séance', 'pri') + btn('vol', 'Volume requis', 'ghost'); }
    const fl = formsFor(id, it.key).sort((x, y) => (x.from || '').localeCompare(y.from || '')), fNext = fl.filter(f => f.status !== 'effectuee'), fLast = fl.filter(f => f.status === 'effectuee').at(-1);
    if (fNext.length || fLast) extra += `<div class="lform">${fNext.map(f => `🎓 Formation prévue : <b>${esc(f.titre || FTYPE[f.type])}</b> · ${fDates(f)} <span class="note">(${FST[f.status][0].toLowerCase()})</span>`).join('<br>')}${fNext.length && fLast ? '<br>' : ''}${fLast ? `✓ Dernière formation : ${esc(fLast.titre || FTYPE[fLast.type])} · ${fDates(fLast)}` : ''} <button type="button" class="ghost" data-go2f>Voir</button></div>`;
    return `<div class="lcard2 ${it.st}"><div class="lch"><b>${esc(it.label)}</b><span class="lpill ${it.st}">${LST[it.st]}</span></div>
      ${licDone(it) ? `<div class="ldue">✓ Suivie${(it.key === 'fh' ? (a.fh || {}).sched : (a.pps || [])[+it.key.slice(3) - 1]) ? ' le <b>' + LIC.fr(it.key === 'fh' ? a.fh.sched : a.pps[+it.key.slice(3) - 1]) + '</b>' : ''}</div>` : it.exp && it.st !== 'na' ? `<div class="ldue">${it.key === 'pifa' ? `${it.done} h sur ${it.volume} h · ` : ''}Échéance <b>${LIC.fr(it.exp)}</b> <span class="note">${inTime(it.exp)}</span></div>` : ''}
      <div class="lact">${esc(it.act === 'RAS' ? 'Rien à faire pour le moment.' : it.act)}</div>${extra}${acts ? `<div class="acts">${acts}</div>` : ''}</div>`;
  };
  return `<div class="box"><div class="dselh"><h2>${esc(p.name)} ${S.roster.find(r => r.tri === id) ? triTag(id) : ''}</h2><span class="note">${nU ? nU + ' urgent(s) · ' : ''}${nP ? nP + ' à programmer · ' : ''}${!nU && !nP ? 'Tout est à jour · ' : ''}${can ? 'tu peux mettre à jour cette fiche' : 'lecture seule'}</span></div>
    <div class="lcards2">${its.map(card).join('')}</div></div>`;
}
const setPath = (o, path, v) => { const ks = path.split('.'); let x = o; while (ks.length > 1) { const k = ks.shift(); x = x[k] ||= {}; } x[ks[0]] = v; };
function licAction(act, id, key) {
  if (!licCan(id)) return toast('Fiche en lecture seule');
  const a = S.lic[id], it = licItems(id).find(i => i.key === key) || { label: key }, lab = it.label;
  const dateF = (n, l, v) => `<div><label for="lf_${n}">${l}</label><input type="date" id="lf_${n}" name="${n}" value="${esc(v || '')}"></div>`;
  if (act === 'sched') { const m = a[key] ||= {}; return modal(lab + ' · programmer', `<div class="fg">${dateF('d', 'Date prévue', m.sched)}</div><p class="note">Laisse vide pour retirer la date prévue.</p>`, f => { m.sched = f.d || null; save(); render(); }); }
  if (act === 'done') return modal(lab + ' · recyclage effectué', `<div class="fg">${dateF('d', 'Date du recyclage / de la visite', todayISO())}</div><p class="note">S'il est fait dans la période de renouvellement, la date anniversaire est conservée ; sinon elle devient cette date.</p>`, f => {
    if (!f.d) return toast('Date requise'), false; const w = licWin(key, it.exp); const inWin = LIC.recordDone(a[key], f.d, w[0], w[1]); save(); render(); toast(inWin ? 'Enregistré dans la période : date anniversaire inchangée' : 'Enregistré hors période : nouvelle date anniversaire'); });
  if (act === 'edit') { const m = a[key] ||= {}; const lastLab = key === 'isp' ? 'Dernier stage FH validant' : key === 'exa' ? 'Dernier e-learning' : 'Dernier recyclage / dernière visite';
    return modal(lab + ' · dates', `<div class="fg">${dateF('anniv', 'Date anniversaire', m.anniv)}${dateF('last', lastLab, m.last)}</div>${key === 'ml' ? `<div><label for="lf_lv">Niveau</label><select id="lf_lv" name="level">${[4, 5, 6].map(n => `<option ${+m.level === n ? 'selected' : ''}>${n}</option>`).join('')}</select></div>` : ''}${key === 'med' && licAll() ? dateF('birth', 'Date de naissance (chef uniquement, règle 1 an / 2 ans)', a.birth) : ''}`, f => {
      m.anniv = f.anniv || null; m.last = f.last || null; if (key === 'ml') m.level = +f.level || null; if (key === 'med' && licAll() && f.birth) a.birth = f.birth; save(); render(); }); }
  if (act === 'pcu') { const i = key === 'fh' ? null : +key.slice(3) - 1, v = key === 'fh' ? (a.fh || {}).sched : (a.pps || [])[i];
    return modal(lab, `<div class="fg">${dateF('d', 'Session programmée ou suivie le', v)}</div><p class="note">Laisse vide pour retirer la date.</p>`, f => { if (key === 'fh') (a.fh ||= {}).sched = f.d || null; else { a.pps ||= [null, null, null]; a.pps[i] = f.d || null; } save(); render(); }); }
  if (act === 'pifa') return modal('PIFA · ajouter une séance', `<div class="fg">${dateF('d', 'Date', todayISO())}<div><label for="lf_n">Nature</label><input id="lf_n" name="n" placeholder="ex. ENG PRO, cours, e-learning"></div><div><label for="lf_h">Heures</label><input id="lf_h" name="h" type="number" min="0.5" step="0.5"></div></div>`, f => {
    if (!f.d || !f.n.trim() || !(+f.h > 0)) return toast('Date, nature et heures requises'), false; (a.pifa ||= { volume: 0, ses: [] }).ses.push([f.d, f.n.trim(), +f.h]); a.pifa.ses.sort((x, y) => x[0].localeCompare(y[0])); save(); render(); });
  if (act === 'vol') return modal('PIFA · volume requis', `<div><label for="lf_v">Heures à effectuer sur la durée de la mention linguistique</label><input id="lf_v" name="v" type="number" min="0" step="1" value="${esc((a.pifa || {}).volume || '')}"></div>`, f => { (a.pifa ||= { ses: [] }).volume = +f.v || 0; save(); render(); });
}
document.addEventListener('click', e => {
  const s = e.target.closest('[data-licsel]'); if (s && view() === 'licences') { licSel = s.dataset.licsel || null; return render(); }
  const b = e.target.closest('[data-lact]'); if (b) { const [act, id, key] = b.dataset.lact.split('|'); return licAction(act, id, key); }
  const d = e.target.closest('[data-lpdel]'); if (d) { const [id, k] = d.dataset.lpdel.split('|'); if (!licCan(id)) return; const ses = S.lic[id].pifa.ses, x = ses[+k];
    return ask('Supprimer la séance PIFA ?', `${LIC.fr(x[0])} · ${x[1]} · ${x[2]} h`, 'Supprimer', () => { ses.splice(+k, 1); save(); render(); }); }
});
// alertes : une notification par échéance qui passe « à programmer » ou « urgent »
function licNotify() {
  if (!S.lic) return; S.licSeen ||= {}; let n = 0;
  for (const id of Object.keys(S.lic)) for (const it of LIC.compute(S.lic[id], todayISO())) { if (it.st !== 'prog' && it.st !== 'urg') continue; const k = `${id}|${it.key}|${it.st}|${it.exp}`; if (S.licSeen[k]) continue; S.licSeen[k] = 1; n++;
    const msg = `${it.label} : ${it.act}${it.exp ? ' (échéance ' + LIC.fr(it.exp) + ')' : ''}`; if (S.roster.find(r => r.tri === id)) notify(id, msg, 'licences'); notify('chef', `${id} · ${msg}`, 'licences'); }
  if (n) save();
}
licNotify();


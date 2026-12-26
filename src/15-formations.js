// =====================================================================
// FORMATIONS (V0) : planifier stages et sessions, lien avec licences et absences
// =====================================================================
S.forms ||= [];
const FTYPE = { pcu: 'PCU (PPS-SAU / FH)', isp: 'Stage FH / ISP', exa: 'E-learning EXA', he: 'Habilitation électrique', ml: 'Langue (PIFA / test)', instr: 'Instruction', autre: 'Autre' };
const FST = { envisagee: ['Envisagée', '#eef0f3', '#4a5563'], demandee: ['Demandée', '#ffe9c2', '#7a5200'], confirmee: ['Confirmée', '#dff3d8', '#1f6b25'], effectuee: ['Effectuée', '#dbeafe', '#1e4fa3'], annulee: ['Annulée', '#f2f2f2', '#888'] };
const FLIC = { pps1: 'pcu', pps2: 'pcu', pps3: 'pcu', fh: 'pcu', isp: 'isp', exa: 'exa', he: 'he', ml: 'ml', pifa: 'ml' };
let fTab = null;
// une formation sur le site (NTTB) ne compte pas comme absence par défaut ; hors Bora, si. Réglable formation par formation.
// licence concernée par une formation
const FLAB = { pps: 'PCU · session PPS-SAU (FPPS / FSAU)', ml: 'Mention linguistique (test)', pifa: 'PIFA (heures de formation)', isp: 'Mention ISP (stage FH)', exa: 'Mention EXA (e-learning)', he: 'Habilitation électrique', tra: 'Autorisation TRA-MAN', mu: "Mention d'unité NTTB", pps1: 'PPS - SAU 1 / 3', pps2: 'PPS - SAU 2 / 3', pps3: 'PPS - SAU 3 / 3', fh: 'Facteurs humains (PCU)' };
const fLicGuess = (l, t) => /fsau|fpps|\bpps\b|\bsau\b/i.test(l) ? 'pps' : /\becl\b|\btest\b/i.test(l) ? 'ml' : /angl|\boto\b|immersion|pifa/i.test(l) ? 'pifa' : /\bfh\b|facteurs humains/i.test(l) ? 'fh' : t === 'he' ? 'he' : t === 'exa' ? 'exa' : '';
const ppsNext = tri => { const p = ((S.lic || {})[tri] || {}).pps || []; const i = [0, 1, 2].find(k => !p[k]); return i == null ? 'pps3' : 'pps' + (i + 1); };
const formsFor = (tri, key) => (S.forms || []).filter(f => (f.lic === key || (f.lic === 'pps' && key === ppsNext(tri))) && f.status !== 'annulee' && f.who.includes(tri));
const formOfPrev = p => p && p.src === 'form' ? (S.forms || []).find(f => p.id === 'f' + f.id + p.who) : null;
// retirer quelqu'un d'une formation depuis les prévisions (seul participant : la formation est annulée)
function formDrop(f, who) {
  if (!formCan()) return toast('Réservé au chef CA');
  ask('Retirer de la formation ?', `${who} · ${f.titre || FTYPE[f.type]} · ${fDates(f)}`, 'Retirer', () => {
    const a = formSnap(f); if (f.who.length > 1) f.who = f.who.filter(w => w !== who); else f.status = 'annulee'; formNotify(a, f);
    save(); close(); render(); toast(f.status === 'annulee' ? 'Formation annulée' : who + ' retiré de la formation'); });
}
const fAbs = f => f.abs != null ? !!f.abs : f.lieu === 'hors';
S.formIgn ||= [];
function formLinked() { const s = new Set(); for (const f of S.forms || []) for (const id of f.pids || []) s.add(id); return s; }
const fGuess = l => /angl|oto\b|ecl\b|immersion|pifa|langu/i.test(l) ? 'ml' : /\bFH\b|facteurs humains|fsau|fpps|\bpps\b|\bsau\b/i.test(l) ? 'pcu' : /habilitation|électrique/i.test(l) ? 'he' : /exa\b|e-learning/i.test(l) ? 'exa' : 'autre';
// formations déjà présentes dans le TdS (stages) et les prévisions (missions, événements), pas encore reliées
// reliement automatique : ce qui est clairement une formation devient une fiche formation (id stable : pas de doublon entre postes)
const F_AUTO = /fsau|fpps|\bpps\b|\bsau\b|stage|enac|angl|\boto\b|\bfh\b|\becl\b|immersion|formation|pifa|habilitation|e-learning|\bexa\b|recyclage|icna|soutenance/i, F_NOT = /forum|spectacle|\bvm/i;
const fHash = s => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return 'a' + (h >>> 0).toString(36); };
function formAuto() {
  if (!isChef()) return 0;   // seul le compte chef crée les fiches automatiques
  let n = 0; const today = todayISO();
  for (const c of formCands()) { if (!F_AUTO.test(c.label) || F_NOT.test(c.label)) continue; const id = fHash(c.key); if (S.forms.some(f => f.id === id)) continue;
    S.forms.push({ id, who: c.who, from: c.from, to: c.to, titre: c.label, lieu: c.lieu, type: fGuess(c.label), lic: fLicGuess(c.label, fGuess(c.label)), status: c.to < today ? 'effectuee' : c.st === 'valide' ? 'confirmee' : 'envisagee', note: '', cand: c.key, pids: c.pids, auto: 1, by: S.user || '', at: stamp() }); n++; }
  for (const f of S.forms) if (f.auto && f.lic === undefined) { f.lic = fLicGuess(f.titre || '', f.type); n++; }
  // FH = session du PCU (pas le stage ISP) : correction des liens posés automatiquement
  for (const f of S.forms) if (f.auto && f.lic === 'isp' && /\bfh\b/i.test(f.titre || '')) { f.lic = 'fh'; f.type = 'pcu'; n++; }
  const seen = new Set(); S.forms = S.forms.filter(f => seen.has(f.id) ? false : seen.add(f.id));
  if (n) save(); return n;
}
function formCands() {
  const linkedK = new Set((S.forms || []).filter(f => f.cand).map(f => f.cand)), out = [];
  for (const ev of TD.events || []) if (ev.kind !== 'conge') out.push({ key: 'e:' + ev.from + '|' + ev.label, who: ev.who.slice(), from: ev.from, to: ev.to, label: ev.label, lieu: ev.onsite ? 'bora' : 'hors', st: 'valide', pids: [] });
  const ps = prevAll().filter(p => p.src !== 'form' && ['mission_hors', 'mission_bora', 'evt'].includes(p.cat));
  for (const p of ps) {
    const ev = out.find(c => c.key.startsWith('e:') && c.who.includes(p.who) && c.from <= p.to && c.to >= p.from); if (ev) { ev.pids.push(p.id); continue; }
    const k = 'p:' + p.from + '|' + p.to + '|' + (p.note || '') + '|' + p.cat, g = out.find(c => c.key === k);
    if (g) { g.who.push(p.who); g.pids.push(p.id); if (p.status !== 'valide') g.st = p.status; }
    else out.push({ key: k, who: [p.who], from: p.from, to: p.to, label: p.note || PCAT[p.cat].l, lieu: p.cat === 'mission_hors' ? 'hors' : 'bora', st: p.status, pids: [p.id] });
  }
  return out.filter(c => !linkedK.has(c.key) && !S.formIgn.includes(c.key)).sort((x, y) => x.from.localeCompare(y.from));
}
// formations gérées par le chef CA seulement ; chaque participant est averti dans ORCA (sauf celui qui fait la modification)
const formCan = () => isChef();
const formTxt = f => `${f.titre || FTYPE[f.type]}, ${f.from ? fDates(f) : 'dates à définir'}`;
const formTell = (who, txt) => { for (const w of new Set(who)) if (w && w !== S.user) notify(w, txt, 'formations'); };
// compare la fiche avant / après et prévient qui de droit ; a = null pour une nouvelle formation
function formNotify(a, f) {
  if (f.status === 'effectuee') return;
  const was = a ? a.who : [], conf = f.status === 'confirmee', cancel = f.status === 'annulee';
  formTell(was.filter(w => !f.who.includes(w)), `Tu es retiré de la formation par le chef CA : ${formTxt(a || f)}`);
  formTell(f.who.filter(w => !was.includes(w)), `Formation ${conf ? 'confirmée' : 'planifiée'} par le chef CA : ${formTxt(f)}`);
  const kept = f.who.filter(w => was.includes(w)); if (!kept.length) return;
  const moved = a.from !== f.from || a.to !== f.to, prev = moved ? ` (avant : ${a.from ? fDates(a) : 'dates à définir'})` : '';
  if (cancel) { if (a.status !== 'annulee') formTell(kept, `Formation annulée par le chef CA : ${formTxt(f)}`); }
  else if (conf && a.status !== 'confirmee') formTell(kept, `Formation confirmée par le chef CA : ${formTxt(f)}${prev}`);
  else if (moved) formTell(kept, `Dates modifiées par le chef CA : ${formTxt(f)}${prev}`);
}
const formSnap = f => ({ titre: f.titre, type: f.type, from: f.from, to: f.to, status: f.status, who: f.who.slice() });
// une formation = une absence par participant (hors Bora : mission hors ; sur Bora : mission sur Bora)
function formPrev() { return (S.forms || []).filter(f => f.status !== 'annulee' && f.from && f.to).flatMap(f => f.who.map(w => ({ id: 'f' + f.id + w, who: w, from: f.from, to: f.to,
  cat: fAbs(f) ? (f.lieu === 'hors' ? 'mission_hors' : 'mission_bora') : 'evt', note: f.titre || FTYPE[f.type], status: ['confirmee', 'effectuee'].includes(f.status) ? 'valide' : 'prevu', src: 'form', at: f.at || '' }))); }
// besoins venant des licences : échéances « à programmer » ou « urgentes » qui demandent une formation
function formNeeds() {
  const out = [];
  for (const r of S.roster || []) { if (!S.lic || !S.lic[r.tri]) continue;
    for (const it of licItems(r.tri)) { if (!FLIC[it.key] || !['prog', 'urg'].includes(it.st) || licDone(it)) continue;
      if ((S.forms || []).some(f => f.status !== 'annulee' && f.status !== 'effectuee' && f.lic === it.key && f.who.includes(r.tri))) continue;
      out.push({ tri: r.tri, key: it.key, label: it.label, st: it.st, exp: it.exp, act: it.act }); } }
  return out.sort((x, y) => (x.st === 'urg' ? 0 : 1) - (y.st === 'urg' ? 0 : 1) || (x.exp || '9').localeCompare(y.exp || '9'));
}
const fDates = f => !f.from ? 'Dates à définir' : f.from === f.to ? longDate(f.from) : `du ${shortDate(f.from)} au ${shortDate(f.to)}`;
function formCard(f) {
  const st = FST[f.status] || FST.envisagee, over = f.from && f.to && fAbs(f) && f.status !== 'annulee' && f.status !== 'effectuee' ? f.who.flatMap(w => overDays({ who: w, from: f.from, to: f.to }).filter(dt => absentsOn(dt).length > MAX_ABS)) : [];
  const can = formCan(f), btn = (k, l, c = '') => can ? `<button type="button" class="${c}" data-fact="${k}|${f.id}">${l}</button>` : '';
  return `<div class="fcard" style="border-left-color:${st[2]}"><div class="lch"><b>${esc(f.titre || FTYPE[f.type])}</b><span class="chip" style="background:${st[1]};color:${st[2]}">${st[0]}</span></div>
    <div class="note">${esc(FTYPE[f.type] || '')} · ${f.lieu === 'hors' ? cap(horsSite) : cap(surSite)} · ${fAbs(f) ? 'compte comme absence' : 'ne compte pas comme absence'}${f.auto ? ' · reprise du TdS / des prévisions' : ''}</div>
    <div><b>${fDates(f)}</b></div>${f.lic ? `<div class="flic">Licence : <b>${esc(FLAB[f.lic] || f.lic)}</b></div>` : ''}<div class="ftags">${f.who.map(triTag).join(' ')}</div>
    ${f.note ? `<div class="note">${esc(f.note)}</div>` : ''}
    ${over.length ? `<div class="fwarn">⚠ Plus de 2 absents le ${[...new Set(over)].map(shortDate).join(', ')}</div>` : ''}
    ${can && f.status !== 'annulee' ? `<div class="acts">${f.status !== 'effectuee' ? btn('done', 'Marquer effectuée', 'pri') : ''}${btn('edit', 'Modifier')}${f.status !== 'effectuee' ? btn('cancel', 'Annuler') : ''}</div>` : ''}</div>`;
}
function viewFORM() {
  formAuto();
  const today = todayISO(), all = (S.forms || []).slice().sort((x, y) => (x.from || '9').localeCompare(y.from || '9'));
  const up = all.filter(f => !['effectuee', 'annulee'].includes(f.status) && (!f.to || f.to >= today)), past = all.filter(f => !up.includes(f)).reverse(), needs = formNeeds(), cands = formCands();
  if (!fTab) fTab = 'avenir';
  const tabs = [['avenir', `À venir${up.length ? ` <span class="tag">${up.length}</span>` : ''}`], ['besoins', `À programmer${needs.length ? ` <span class="tag">${needs.length}</span>` : ''}`], ['prev', `À relier${cands.length ? ` <span class="tag">${cands.length}</span>` : ''}`], ['passees', 'Historique']];
  let body = '';
  if (fTab === 'besoins') body = needs.length ? `<div class="box"><h2>Formations à programmer</h2><p class="note">Échéances de licences qui demandent une session ou un stage, et pour lesquelles aucune formation n'est encore prévue.</p>
    <div class="fneeds">${needs.map(n => `<div class="fneed ${n.st}">${triTag(n.tri)}<div><b>${esc(n.label)}</b><div class="note">${n.exp ? 'Échéance ' + shortDate(n.exp) + ' · ' : ''}${isChef() ? esc(n.act) : 'planifiée par le chef CA'}</div></div>${isChef() ? `<button type="button" data-fnew="${n.tri}|${n.key}">Planifier</button>` : ''}</div>`).join('')}</div></div>`
    : `<div class="box"><p>Rien à programmer : aucune échéance de licence ne demande de formation pour l'instant.</p></div>`;
  else if (fTab === 'prev') body = cands.length ? `<div class="box"><h2>Repérées dans le TdS et les prévisions</h2><p class="note">Stages, missions et événements déjà posés. « Relier » en fait une formation (elle remplace l'entrée des prévisions, sans compter l'absence deux fois) ; « Pas une formation » la retire de cette liste.</p>
    <div class="fneeds">${cands.map(c => `<div class="fneed" style="border-left-color:#2f7de1">${c.who.map(triTag).join(' ')}<div><b>${esc(c.label)}</b><div class="note">${c.from === c.to ? longDate(c.from) : 'du ' + shortDate(c.from) + ' au ' + shortDate(c.to)} · ${c.lieu === 'hors' ? cap(horsSite) : cap(surSite)}${c.to < today ? ' · passée' : ''}</div></div>${isChef() ? `<button type="button" class="pri" data-flink="${esc(c.key)}">Relier</button><button type="button" data-fign="${esc(c.key)}">Pas une formation</button>` : ''}</div>`).join('')}</div></div>`
    : `<div class="box"><p>Tout ce qui est posé dans le TdS et les prévisions est déjà relié ou écarté.</p>${S.formIgn.length && isChef() ? `<p><button type="button" data-fign="*">Revoir les ${S.formIgn.length} entrée(s) écartée(s)</button></p>` : ''}</div>`;
  else { const L = fTab === 'passees' ? past : up; body = L.length ? `<div class="fcards">${L.map(formCard).join('')}</div>` : `<div class="box"><p>${fTab === 'passees' ? 'Aucune formation passée.' : 'Aucune formation prévue pour l\'instant.'}</p>${isChef() && fTab !== 'passees' && cands.length ? `<p>${cands.length} stage(s) et mission(s) déjà posés dans le TdS et les prévisions attendent d\'être reliés : <button type="button" class="pri" data-ftab="prev">Voir les formations à relier</button></p>` : ''}</div>`; }
  return `<div class="top"><h1>Formations</h1>${isChef() ? '<button type="button" class="pri" data-fnew="">+ Ajouter une formation</button>' : ''}</div>
  <div class="tdsbar"><div class="tabs" role="tablist">${tabs.map(([k, l]) => `<button role="tab" aria-selected="${fTab === k}" data-ftab="${k}">${l}</button>`).join('')}</div><span class="note">${cap(horsSite)} : compte comme absence (${MAX_ABS} maximum par jour) · ${surSite} : affichée au TdS sans compter comme absence</span></div>${body}`;
}
// aperçu des absences autour d'une formation (mis à jour pendant la saisie)
let fpvId = null;
function fPrevGrid(fid, from, to, who, abs) {
  if (!from) return '<p class="note">Choisis des dates pour voir les absences de l\'équipe sur la période.</p>';
  to = to && to >= from ? to : from;
  const d0 = E.addDays(from, -3), n = Math.min(daysBetween(d0, E.addDays(to, 3)) + 1, 45), days = Array.from({ length: n }, (_, i) => E.addDays(d0, i));
  const others = prevAll().filter(p => !String(p.id).startsWith('f' + fid) && p.to >= d0 && p.from <= days.at(-1));
  const ppl = (S.roster || []).filter(r => r.tri);
  const cell = (tri, dt) => { const inF = who.includes(tri) && dt >= from && dt <= to, p = others.find(x => x.who === tri && x.from <= dt && x.to >= dt);
    if (inF) return `<td class="fpv-f${p && ABS_CATS.includes(p.cat) ? ' fpv-x' : ''}" title="Formation${p ? ' + ' + esc(PCAT[p.cat] ? PCAT[p.cat].l : p.cat) : ''}">F</td>`;
    if (p && PCAT[p.cat]) return `<td style="background:${PCAT[p.cat].c}" title="${esc(PCAT[p.cat].l + (p.note ? ' · ' + p.note : ''))}">${esc((PCAT[p.cat].s || PCAT[p.cat].l).slice(0, 1))}</td>`;
    return '<td></td>'; };
  const cnt = dt => { const s = new Set(others.filter(p => ABS_CATS.includes(p.cat) && p.from <= dt && p.to >= dt).map(p => p.who)); if (abs && dt >= from && dt <= to) who.forEach(w => s.add(w)); return s.size; };
  return `<div class="scroll"><table class="fpv"><thead><tr><th></th>${days.map(dt => `<th class="${dt >= from && dt <= to ? 'fpv-on' : ''}">${['D', 'L', 'M', 'M', 'J', 'V', 'S'][dow(dt)]}<br>${dt.slice(8)}</th>`).join('')}</tr></thead>
    <tbody>${ppl.map(r => `<tr><th>${esc(r.tri)}</th>${days.map(dt => cell(r.tri, dt)).join('')}</tr>`).join('')}
    <tr class="fpv-n"><th>Absents</th>${days.map(dt => { const c = cnt(dt); return `<td class="${c > MAX_ABS ? 'fpv-bad' : ''}">${c}</td>`; }).join('')}</tr></tbody></table></div>
    <p class="note">F bleu = la formation · F rouge = la personne a déjà une absence ce jour-là · couleurs = absences posées (survole une case pour le détail) · total en rouge = plus de ${MAX_ABS} absents.</p>`;
}
function fPrevRefresh() {
  const g = document.getElementById('fpv'), dlg = document.getElementById('dlg'); if (!g || !dlg) return;
  const fd = new FormData(dlg), who = [...dlg.querySelectorAll('input[type=checkbox][name^="w_"]')].filter(c => c.checked).map(c => c.name.slice(2));
  const abs = (dlg.querySelector('input[name="abs"]') || {}).checked;
  g.innerHTML = fPrevGrid(fpvId, fd.get('from'), fd.get('to') || fd.get('from'), who.length ? who : [S.user], abs);
}
document.addEventListener('input', e => { if (e.target.closest('#dlg') && document.getElementById('fpv')) fPrevRefresh(); });
document.addEventListener('change', e => { if (e.target.closest('#dlg') && document.getElementById('fpv')) { if (e.target.name === 'lieu') { const c = document.querySelector('#dlg input[name="abs"]'); if (c) c.checked = e.target.value === 'hors'; } fPrevRefresh(); } });
function formEdit(f, pre) {
  if (!formCan()) return toast('Réservé au chef CA');
  const isNew = !f; if (isNew && pre && pre.to && pre.to < todayISO() && !pre.status) pre.status = 'effectuee'; f ||= Object.assign({ id: uid(), who: [S.user], type: 'autre', lieu: 'hors', status: 'envisagee', from: '', to: '', titre: '', note: '' }, pre || {});
  const ppl = (S.roster || []).filter(r => isChef() || r.tri === S.user);
  fpvId = f.id;
  modal(isNew ? 'Nouvelle formation' : 'Modifier la formation', `<div class="fg">
    <div><label for="ff_t">Type</label><select id="ff_t" name="type">${Object.entries(FTYPE).map(([k, l]) => `<option value="${k}" ${f.type === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    <div><label for="ff_n">Intitulé</label><input id="ff_n" name="titre" value="${esc(f.titre)}" placeholder="ex. Stage FH à Faa'a"></div>
    <div><label for="ff_a">Du</label><input type="date" id="ff_a" name="from" value="${esc(f.from)}"></div><div><label for="ff_b">Au</label><input type="date" id="ff_b" name="to" value="${esc(f.to)}"></div>
    <div><label for="ff_l">Lieu</label><select id="ff_l" name="lieu"><option value="hors" ${f.lieu === 'hors' ? 'selected' : ''}>${cap(horsSite)}</option><option value="bora" ${f.lieu === 'bora' ? 'selected' : ''}>${cap(surSite)}</option></select></div>
    <div><label for="ff_s">Statut</label><select id="ff_s" name="status">${['envisagee', 'demandee', 'confirmee', 'effectuee'].map(k => `<option value="${k}" ${f.status === k ? 'selected' : ''}>${FST[k][0]}</option>`).join('')}</select></div></div>
    <fieldset class="fwho"><legend>Participants</legend>${ppl.map(r => `<label><input type="checkbox" name="w_${r.tri}" ${f.who.includes(r.tri) ? 'checked' : ''} ${!isChef() ? 'disabled' : ''}> ${esc(r.tri)}</label>`).join('')}</fieldset>
    <div><label for="ff_lic">Licence concernée</label><select id="ff_lic" name="lic"><option value="">Aucune</option>${Object.entries(FLAB).map(([k, l]) => `<option value="${k}" ${f.lic === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    <label class="fchk"><input type="checkbox" name="abs" ${fAbs(f) ? 'checked' : ''}> Compte comme absence au TdS (règle des ${MAX_ABS} absents par jour)</label>
    <p class="note" style="margin-top:0">Par défaut : oui ${horsSite}, non pour une formation ${surSite}.</p>
    <div><label for="ff_o">Remarque</label><input id="ff_o" name="note" value="${esc(f.note)}"></div>
    <h3 class="fpv-h">Absences de l'équipe sur la période</h3><div id="fpv"></div>`, fd => {
    const who = isChef() ? ppl.map(r => r.tri).filter(t => fd['w_' + t]) : [S.user];
    if (!who.length) return toast('Choisis au moins un participant'), false;
    if (fd.from && fd.to && fd.to < fd.from) return toast('La date de fin est avant la date de début'), false;
    const a = isNew ? null : formSnap(f);
    Object.assign(f, { type: fd.type, titre: fd.titre.trim(), from: fd.from || '', to: fd.to || fd.from || '', lieu: fd.lieu, abs: !!fd.abs, lic: fd.lic || '', status: fd.status, note: fd.note.trim(), who, by: f.by || S.user, at: f.at || stamp() });
    if (isNew) S.forms.push(f);
    formNotify(a, f);
    const over = f.from && fAbs(f) ? f.who.flatMap(w => overDays({ who: w, from: f.from, to: f.to })) : [];
    save(); render(); toast(over.length ? `Enregistré · attention : plus de 2 absents le ${[...new Set(over)].map(shortDate).join(', ')}` : 'Formation enregistrée');
  });
  fPrevRefresh();
}
// formation effectuée : mise à jour de la licence quand elle y est liée
function formDone(f) {
  const lk = f.lic, hrs = lk === 'pifa';
  modal('Formation effectuée', `<div class="fg"><div><label for="fd_d">Effectuée le (dernier jour)</label><input type="date" id="fd_d" name="d" value="${esc(f.to && f.to <= todayISO() ? f.to : todayISO())}"></div>${hrs ? `<div><label for="fd_h">Heures PIFA par participant</label><input type="number" id="fd_h" name="h" min="0.5" step="0.5"></div>` : ''}</div>
    ${lk ? `<p class="note">${esc(FLAB[lk] || lk)} : la fiche licence de ${f.who.join(', ')} sera mise à jour${lk === 'pifa' ? ' avec ces heures' : ' avec cette date'}.</p>` : '<p class="note">Pas de licence liée : seule la formation passe en « Effectuée ».</p>'}`, fd => {
    if (!fd.d) return toast('Date requise'), false;
    if (lk === 'pifa' && !(+fd.h > 0)) return toast('Indique les heures PIFA'), false;
    f.status = 'effectuee'; f.done = fd.d; let upd = 0;
    if (lk) for (const w of f.who) { const a = S.lic && S.lic[w]; if (!a || !licCan(w)) continue;
      if (lk === 'fh') (a.fh ||= {}).sched = fd.d; else if (lk === 'pps') { a.pps ||= [null, null, null]; const i = [0, 1, 2].find(k => !a.pps[k]); if (i == null) continue; a.pps[i] = fd.d; } else if (/^pps\d$/.test(lk)) { a.pps ||= [null, null, null]; a.pps[+lk.slice(3) - 1] = fd.d; }
      else if (lk === 'isp' || lk === 'exa') { const m = a[lk] ||= {}; m.last = fd.d; m.sched = null; }
      else if (ANNIV.includes(lk)) { const it = licItems(w).find(i => i.key === lk) || {}, wn = licWin(lk, it.exp); LIC.recordDone(a[lk] ||= {}, fd.d, wn[0], wn[1]); }
      else if (lk === 'pifa') { if (+fd.h > 0) { (a.pifa ||= { volume: 0, ses: [] }).ses.push([fd.d, f.titre || 'Formation', +fd.h]); a.pifa.ses.sort((x, y) => x[0].localeCompare(y[0])); } else continue; }
      else continue; upd++; }
    save(); render(); toast(upd ? `Effectuée · ${upd} fiche(s) licence mise(s) à jour` : 'Formation marquée effectuée');
  });
}
document.addEventListener('click', e => {
  const t = e.target.closest('[data-ftab]'); if (t) { fTab = t.dataset.ftab; return render(); }
  if (e.target.closest('[data-go2f]')) { fTab = 'avenir'; location.hash = '#formations'; return; }
  const lk = e.target.closest('[data-flink]'); if (lk) { const c = formCands().find(x => x.key === lk.dataset.flink); if (!c) return;
    return formEdit(null, { who: c.who, from: c.from, to: c.to, titre: c.label, lieu: c.lieu, type: fGuess(c.label), status: c.to < todayISO() ? 'effectuee' : c.st === 'valide' ? 'confirmee' : 'envisagee', cand: c.key, pids: c.pids }); }
  const ig = e.target.closest('[data-fign]'); if (ig) { if (!isChef()) return; if (ig.dataset.fign === '*') S.formIgn = []; else S.formIgn.push(ig.dataset.fign); save(); return render(); }
  const n = e.target.closest('[data-fnew]'); if (n) { const [tri, key] = n.dataset.fnew.split('|'); if (!tri) return formEdit(null);
    const it = licItems(tri).find(i => i.key === key) || {}; return formEdit(null, { who: [tri], lic: key, type: FLIC[key] || 'autre', titre: it.label || '', lieu: ['he', 'ml', 'pifa'].includes(key) ? 'bora' : 'hors' }); }
  const b = e.target.closest('[data-fact]'); if (b) { const [k, id] = b.dataset.fact.split('|'), f = S.forms.find(x => x.id === id); if (!f || !formCan(f)) return;
    if (k === 'edit') return formEdit(f); if (k === 'done') return formDone(f);
    if (k === 'cancel') return ask('Annuler cette formation ?', `${f.titre || FTYPE[f.type]} · ${fDates(f)}`, 'Annuler la formation', () => { const a = formSnap(f); f.status = 'annulee'; formNotify(a, f); close(); save(); render(); }); }
});


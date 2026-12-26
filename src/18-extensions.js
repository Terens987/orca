// =====================================================================
// NOTIFICATIONS D'EXTENSION D'HORAIRES (CCO Air Tahiti, Programme des vols DOA, CCO Natireva / Air Moana)
// Le document est lu dans le navigateur (rien n'est envoyé) ; ORCA cherche le jour local de chaque vol, compare avec la fin
// du service ATS de ce jour, contrôle les règles du contrôleur concerné, prépare la réponse et, sur « Valider », la fiche du PV.
// =====================================================================
const XN = window.ExtNotif;
const EXT_RULES = { amp: 600, poste: 360, repos: 660, vac7: 44 * 60, eff7: 48 * 60, an: 1420 * 60 }; // arrêté du 08/07/2024 art. 3 et 25 · NDS 2025-100 §2.10
const extMail = () => Object.assign({}, XN.MAIL0, { accord: XN.MAIL0.accord.replace('Bora Bora', SITE.nom), heure: XN.MAIL0.heure.replace('Bora Bora', SITE.nom), refus: XN.MAIL0.refus.replace('Bora Bora', SITE.nom) }, S.extMail || {});
function extSameVol(a, cs) { const n = x => String(x || '').toUpperCase().replace(/\s+/g, '').split('/').map(s => s.replace(/^([A-Z]+)0*(\d)/, '$1$2')); const A = n(a); return [].concat(cs || []).some(c => A.includes(n(c)[0])); }
// ---------- lecture du fichier : .doc / .htm enregistré depuis risiweb (MHTML), .docx, .pdf
async function extUnzipDoc(buf) {
  const dv = new DataView(buf), u8 = new Uint8Array(buf); let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) return null;
  let p = dv.getUint32(eocd + 16, true); const n = dv.getUint16(eocd + 10, true), dec = new TextDecoder();
  for (let k = 0; k < n; k++) {
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nl)); p += 46 + nl + el + cl;
    if (name !== 'word/document.xml') continue;
    const start = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true), data = u8.subarray(start, start + csize);
    const bytes = method === 8 ? new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()) : data;
    return dec.decode(bytes);
  }
  return null;
}
async function extRead(f) {
  try {
    const name = f.name || '', buf = await f.arrayBuffer(), u8 = new Uint8Array(buf);
    if (/\.pdf$/i.test(name) || f.type === 'application/pdf') {
      const lib = await loadPdfJs(), doc = await lib.getDocument({ data: u8, isEvalSupported: false }).promise; let lines = [];
      for (let p = 1; p <= doc.numPages; p++) { const tc = await (await doc.getPage(p)).getTextContent(); lines = lines.concat(VolsProg.linesFromItems(tc.items)); }
      return XN.isNotif(lines.join('\n')) ? { lines, rows: null, name } : null;
    }
    if (u8[0] === 0x50 && u8[1] === 0x4b) { const xml = await extUnzipDoc(buf); if (!xml) return null; const lines = XN.docxText(xml); return XN.isNotif(lines.join('\n')) ? { lines, rows: XN.docxRows(xml), name } : null; }
    if (!/\.(docx?|html?|mht|mhtml|txt)$/i.test(name)) return null;
    let txt = new TextDecoder('utf-8').decode(u8); if (txt.includes('\uFFFD')) txt = new TextDecoder('windows-1252').decode(u8);
    if (!XN.isNotif(txt)) return null;
    const lines = /<html/i.test(txt) ? XN.htmlText(txt) : txt.split(/\r?\n/);
    return { lines, rows: XN.rowsHtml(lines), name };
  } catch (e) { return null; }
}
// sépare les notifications des autres documents ; renvoie les autres (programme, postes, STATADS…)
async function extIntercept(files) {
  const rest = [], got = [];
  for (const f of files) { const n = await extRead(f); if (n) got.push(n); else rest.push(f); }
  if (got.length) extOpen(got);
  return rest;
}
// ---------- informations du jour : fin ATS prévue, fermeture déjà retenue (autres fiches), contrôleur du soir
function extLocalClose(d) { // horaires publiés (UTC) quand il n'y a pas de TdS ce jour-là
  const u = ((SITE.ats || {}).utc || {})[dow(d)]; if (!u) return null; const m = P(u[1]); return m == null ? null : ((m + SITE.utcOff * 60) % 1440 + 1440) % 1440;
}
function extDay(d, v, extra) {
  const dd = S.days[d] || {}, ats = (dd.ats || []).filter(f => !(f.type === 'ext' && v && extSameVol(f.vol, v.cs)));
  const tds = effTds(d); if (!tds) { const c = extLocalClose(d); return { tdsEnd: c, close: c, notds: true }; }
  const r = compute(Object.assign({}, dd, { tds, ats: ats.concat(extra || []) }), d);
  return { tdsEnd: r.tdsEnd, close: r.closeInitial, r, closed: !!dd.closed };
}
const extFiche = r => ({ type: 'ext', vol: r.label, mvt: F(r.need.mvt), fact: r.need.fact, route: XN.line(r) });
// contrôle des règles pour le contrôleur qui ferme, avec les vols acceptés ce jour-là
function extRules(d, acc) {
  const out = { block: [], warn: [], ok: [], tri: '', role: 'J2', short: null };
  const base = extDay(d, null), x = extDay(d, null, acc.map(extFiche));
  if (!x.r) { out.warn.push('Pas de TdS ce jour-là : contrôleur et règles à vérifier'); return out; }
  const v = x.r.vac.slice().sort((a, b) => Math.max(...b.work.map(w => w.e)) - Math.max(...a.work.map(w => w.e)))[0]; if (!v) return out;
  const v0 = (base.r ? base.r.vac : []).find(y => y.tri === v.tri);
  Object.assign(out, { tri: v.tri, role: v.role || 'J2', end: Math.max(...v.work.map(w => w.e)), end0: v0 ? Math.max(...v0.work.map(w => w.e)) : null, ampl: amp(v), ampl0: v0 ? amp(v0) : null, eff: v.effective, eff0: v0 ? v0.effective : null });
  // amplitude de la vacation, pauses comprises
  (out.ampl <= EXT_RULES.amp ? out.ok : out.block).push(`Vacation de ${D(out.ampl)} (10 h maximum, pauses comprises) · arrêté art. 25`); if (out.ampl > EXT_RULES.amp) out.short ||= ['Vacation trop longue', `${D(out.ampl)} (10 h maximum)`];
  // tenue de poste sans pause
  { const ws = v.work.filter(w => w.e != null).sort((a, b) => a.s - b.s); let s0 = null, e0 = null, best = null;
    for (const w of ws) { if (e0 != null && w.s <= e0) e0 = Math.max(e0, w.e); else { s0 = w.s; e0 = w.e; } if (!best || e0 - s0 > best[1] - best[0]) best = [s0, e0]; }
    if (best && best[1] - best[0] > EXT_RULES.poste) { out.warn.push(`Tenue de poste sans pause de ${F(best[0])} à ${F(best[1])}, soit ${D(best[1] - best[0])} (6 h maximum) : FNE à prévoir · NDS §2.10`); out.wshort = ['Tenue de poste sans pause', `${F(best[0])} → ${F(best[1])}, soit ${D(best[1] - best[0])} · FNE à prévoir`]; }
    else if (best) out.ok.push(`Tenue de poste sans pause : ${D(best[1] - best[0])} au plus (6 h maximum)`); }
  // repos avant la vacation suivante
  { const n = E.addDays(d, 1), rn = C(n), vn = rn.empty ? null : rn.vac.find(y => y.tri === v.tri);
    if (vn) { const rest = Math.min(...vn.work.map(w => w.s)) + 1440 - out.end; (rest >= EXT_RULES.repos ? out.ok : out.block).push(`Repos de ${D(rest)} avant la vacation du ${shortDate(n)} (11 h minimum) · arrêté art. 25`); if (rest < EXT_RULES.repos) out.short ||= ['Repos insuffisant', `${D(rest)} (11 h minimum)`]; }
    else out.ok.push(`Pas de vacation le ${shortDate(n)} : repos respecté`); }
  // 7 jours glissants : vacations (hors forfait relève) et travail effectif (pauses et forfait compris)
  { let wv = 0, we = 0;
    for (let s = -6; s <= 0; s++) { let tv = 0, te = 0; for (let k = s; k < s + 7; k++) { const dk = E.addDays(d, k), rk = k === 0 ? x.r : C(dk), vk = rk.empty ? null : rk.vac.find(y => y.tri === v.tri); if (vk) { tv += amp(vk); te += vk.counted + 15; } } wv = Math.max(wv, tv); we = Math.max(we, te); }
    (wv <= EXT_RULES.vac7 ? out.ok : out.block).push(`${D(wv)} de vacations sur 7 jours glissants (44 h maximum) · arrêté art. 25`); if (wv > EXT_RULES.vac7) out.short ||= ['7 jours glissants', `${D(wv)} de vacations (44 h maximum)`];
    (we <= EXT_RULES.eff7 ? out.ok : out.block).push(`${D(we)} de travail effectif sur 7 jours glissants, pauses et relève comprises (48 h maximum) · arrêté art. 25`); if (we > EXT_RULES.eff7) out.short ||= ['7 jours glissants', `${D(we)} de travail effectif (48 h maximum)`]; }
  // année civile
  { const y0 = d.slice(0, 4) + '-01-01', ds = typeof dataStart === 'function' ? dataStart() : y0, from = ds > y0 ? ds : y0, add = out.eff - (out.eff0 || 0);
    const tot = sumHours(v.tri, from, E.addDays(d, -1)).min + (dayVal(v.tri, d) || { min: out.eff0 || 0 }).min + add;
    if (tot > EXT_RULES.an) out.short ||= ['Plafond annuel dépassé', `${D(tot)} (1 420 h maximum)`];
    (tot <= EXT_RULES.an ? out.ok : out.block).push(`${D(tot)} sur l'année (1 420 h maximum)${from > y0 ? ` · données depuis le ${shortDate(from)}` : ''} · arrêté art. 3`); }
  return out;
}
// ---------- page récapitulative
let XST = null; // { notif, a, dec: { key: true|false }, txt, edited, open: {} }
const extKey = r => r.d + '|' + r.label;
function extOpen(docs) {
  // plusieurs fichiers (PDF + .doc de la même notification) : vols fusionnés sans doublon
  const notif = { origine: '', recu: '', vols: [] }, rowsAll = [], seen = new Set();
  for (const doc of docs) { const p = XN.parse(doc.lines); if (p.err) continue; notif.origine ||= p.origine; notif.recu ||= p.recu; if (doc.rows) rowsAll.push(...doc.rows);
    for (const v of p.vols) { const k = v.d + '|' + v.label + '|' + v.route; if (!seen.has(k)) { seen.add(k); notif.vols.push(v); } } }
  if (!notif.vols.length) return toast('Notification lue, mais aucun vol reconnu : vérifie le document');
  const a = XN.analyse(notif, OACI, todayISO(), (d, v) => extDay(d, v));
  for (const r of a.vols) r.atsCase = rowsAll.length ? XN.atsCase(rowsAll, OACI, r) : null;
  XST = { notif, a, dec: {}, open: {}, edited: false };
  // par défaut : accepté si les règles sont respectées ce jour-là, refusé sinon
  for (const k of a.days) { const R = extRules(k.d, k.vols); for (const r of k.vols) XST.dec[extKey(r)] = !R.block.length; }
  XST.txt = extMailTxt();
  modal(extTitle(), `<div id="extw">${extBody()}</div>`, extValidate, '', extSaveLabel());
  extFoot();
}
function extTitle() {
  const e = XST.a.vols.filter(r => r.st === 'ext');
  if (e.length === 1) return `Extension d'horaires · ${e[0].label} · ${longDate(e[0].d)}`;
  const ds = XST.notif.vols.map(v => v.d).sort();
  return ds[0] === ds.at(-1) ? `Notification d'extension · ${longDate(ds[0])}` : `Notification d'extensions · ${shortDate(ds[0])} → ${shortDate(ds.at(-1))}`;
}
const extAcc = () => XST.a.vols.filter(r => r.st === 'ext' && XST.dec[extKey(r)]);
const extRef = () => XST.a.vols.filter(r => r.st === 'ext' && !XST.dec[extKey(r)]);
function extMailTxt() {
  const acc = extAcc(), byDay = {}; for (const r of acc) (byDay[r.d] ||= []).push(r);
  for (const d in byDay) { const c = extDay(d, null, byDay[d].map(extFiche)).close; for (const r of byDay[d]) r.dayClose = c; }
  return XN.mail(extMail(), acc, extRef());
}
const extSaveLabel = () => !XST.a.vols.some(r => r.st === 'ext') ? 'Fermer' : extAcc().length ? 'Valider : ajouter au PV' : 'Valider le refus';
const FACT = { dec: 'Décollage', arr: 'Atterrissage', deg: 'Dégagement' };
const ST = { horaires: ['in', 'Dans nos heures'], couvert: ['in', 'Déjà couvert par une extension'], passe: ['past', 'Passé'], inconnu: ['warn', 'Horaires inconnus : à vérifier'] };
function extBody() {
  const A = XST.a, ext = A.vols.filter(r => r.st === 'ext'), other = A.vols.filter(r => r.st !== 'ext');
  const sub = `<div class="xsub">${esc(XST.notif.origine || 'Notification')}${XST.notif.recu ? ` · reçue le ${esc(shortDate(XST.notif.recu.slice(0, 10)))} à ${esc(XST.notif.recu.slice(11))}` : ''} · heures locales</div>`;
  let h = sub;
  if (ext.length) {
    const one = ext.length === 1, k1 = one ? extKey(ext[0]) : null;
    h += `<div class="xmail"><div class="xmh"><b>Réponse à la compagnie</b>${one ? extSeg(k1) : ''}</div><textarea id="xtxt" rows="${Math.min(16, XST.txt.split('\n').length + 1)}">${esc(XST.txt)}</textarea>
      <div class="xmb"><button type="button" class="pri" data-xcopy>Copier le message</button><span class="note">Le contrôleur choisit les destinataires dans sa messagerie.</span></div></div>`;
    const byDay = {}; for (const r of ext) (byDay[r.d] ||= []).push(r);
    for (const d of Object.keys(byDay).sort()) { const L = byDay[d], acc = L.filter(r => XST.dec[extKey(r)]), R = acc.length ? extRules(d, acc) : null, x = extDay(d, null, acc.map(extFiche));
      for (const r of L) h += extStrip(r, one, XST.dec[extKey(r)], R, x, L.length > 1); }
  }
  if (other.length) {
    if (!ext.length && other.every(r => r.st === 'horaires' || r.st === 'couvert' || r.st === 'passe')) h += `<div class="xin"><b>${other.some(r => r.st !== 'passe') ? (other.length > 1 ? 'Vols dans nos heures' : 'Vol dans nos heures') : 'Vol déjà passé'}</b> : pas d'extension, pas de fiche au PV, pas de réponse à envoyer.</div>`;
    h += `<div class="xlist">${other.map(r => { const s = ST[r.st]; return `<div class="xr"><span>${esc(XN.dFr(r.d))}</span><b>${esc(r.label)}</b><span class="xrt">${esc(extPassage(r))}</span><span class="xst ${s[0]}">${s[1]}${r.st === 'horaires' || r.st === 'couvert' ? ` · fermeture ${F(r.st === 'couvert' ? r.closeBefore : r.tdsEnd)}` : ''}</span></div>`; }).join('')}</div>`;
  }
  if (A.ign.length) h += `<p class="note">${A.ign.length > 1 ? A.ign.length + ' autres vols ne passent' : '1 autre vol ne passe'} pas par ${esc(SITE.court)} (${A.ign.map(v => esc(v.label)).join(', ')}) : ignoré${A.ign.length > 1 ? 's' : ''}.</p>`;
  return h;
}
const extSeg = k => `<div class="seg xdsg"><label><input type="radio" name="xd_${esc(k)}" value="1" data-xdec="${esc(k)}" ${XST.dec[k] ? 'checked' : ''}><span>Accepté</span></label><label><input type="radio" name="xd_${esc(k)}" value="0" data-xdec="${esc(k)}" ${!XST.dec[k] ? 'checked' : ''}><span>Refusé</span></label></div>`;
const extPassage = r => r.all.slice().sort((a, b) => a.mvt - b.mvt).map(n => `${FACT[n.fact].toLowerCase()} ${F(n.mvt)}`).join(' · ');
function extStrip(r, one, ok, R, x, many) {
  const k = extKey(r), dep = x.close - (x.tdsEnd || 0), op = XST.open[k];
  const reason = r.need.fact === 'deg' ? `Dégagement ${OACI}` : `${FACT[r.need.fact]} ${F(r.need.mvt)}`;
  const warns = [];
  if (r.atsCase === 'non') warns.push(`Case ATS non cochée, mais le vol dépasse nos heures (fermeture ${F(r.tdsEnd)}, besoin jusqu'à ${F(r.need.close)}) : peut-être un oubli, à confirmer avec la compagnie.`);
  if (r.deg && r.deg.guess && r.need.fact === 'deg') warns.push(`Heure de dégagement non indiquée : ORCA prend l'arrivée du vol (${F(r.deg.t)}).`);
  if (x.closed) warns.push('PV de ce jour clôturé : la fiche ne pourra pas être ajoutée.');
  if (x.notds || (R && !R.tri)) warns.push('Pas de TdS ce jour-là : fin du service et contrôleur à vérifier.');
  const head = many || !one ? `<div class="xsh"><span>${esc(XN.dFr(r.d))}</span><b>${esc(r.label)}</b>${extSeg(k)}</div>` : '';
  if (!ok) return `<div class="xstrip ko">${head}<div class="xko"><b>Refusé</b> : rien n'est ajouté au PV. Une ligne « Extension ${esc(r.label)} refusée » est notée dans le journal du ${esc(shortDate(r.d))}.${R === null && XST.dec[k] === false && extRules(r.d, [r]).block.length ? `<br><span class="xw">Règle non respectée si accepté : ${esc(extRules(r.d, [r]).block[0])}</span>` : ''}</div>${warns.map(w => `<div class="xw">⚠ ${esc(w)}</div>`).join('')}</div>`;
  const sh = R.short || (R.block.length ? [R.block[0].split(' · ')[0], ''] : null), more = R.block.length + R.warn.length - 1;
  const rl = sh ? `<div class="t xbad">✗ ${esc(sh[0])}</div><div class="s xbad">${esc(sh[1])}${more > 0 ? ` · +${more}` : ''}</div>` : R.wshort ? `<div class="t xwarn">⚠ ${esc(R.wshort[0])}</div><div class="s xwarn">${esc(R.wshort[1])}</div>` : R.warn.length ? `<div class="t xwarn">⚠ À vérifier</div><div class="s xwarn">${esc(R.warn[0])}</div>` : `<div class="t xgood">✓ Respectées</div>`;
  return `<div class="xstrip">${head}<div class="xg">
    <div class="c"><div class="n">Au PV : fin du service ATS</div><div class="h">${F(x.close)}</div></div>
    <div class="c"><div class="n">Raison</div><div class="t">${esc(reason)}</div><div class="s">${dep > 0 ? '+' + D(dep) : ''}</div></div>
    <div class="c"><div class="n">Contrôleur</div><div class="t">${R.tri ? triTag(R.tri) + ' · ' + esc(R.role) : '—'}</div><div class="s">${R.ampl != null ? 'vacation ' + D(R.ampl) : ''}</div></div>
    <div class="c"><div class="n">Règles</div>${rl}</div></div>
    ${warns.map(w => `<div class="xw">⚠ ${esc(w)}</div>`).join('')}
    <div class="xmore"><button type="button" class="linkb" data-xopen="${esc(k)}">${op ? 'Masquer les détails ▴' : 'Détails ▾'}</button></div>
    ${op ? `<div class="xdet"><div><b>Vol</b> : ${esc(XN.line(r))}</div><div><b>Passage à ${esc(SITE.court)}</b> : ${esc(extPassage(r))}</div>
      <div><b>${R.tri ? esc(R.tri) : 'Contrôleur'}</b> : fin de vacation ${R.end0 != null ? F(R.end0) + ' → ' : ''}${F(R.end)} · vacation ${R.ampl0 != null ? D(R.ampl0) + ' → ' : ''}${D(R.ampl)} · travail effectif ${R.eff0 != null ? D(R.eff0) + ' → ' : ''}${D(R.eff)}</div>
      <ul class="rules">${R.block.map(m => `<li class="ko">✗ ${esc(m)}</li>`).join('')}${R.warn.map(m => `<li class="ko">⚠ ${esc(m)}</li>`).join('')}${R.ok.map(m => `<li class="ok">✓ ${esc(m)}</li>`).join('')}</ul></div>` : ''}
  </div>`;
}
function extRefresh(regen) {
  const w = $('#extw'); if (!w || !XST) return;
  if (regen) XST.txt = extMailTxt(); else { const t = $('#xtxt'); if (t) XST.txt = t.value; }
  w.innerHTML = extBody(); extFoot();
}
function extFoot() { const b = document.querySelector('#dlg .foot .pri[type=submit]'); if (b) b.textContent = extSaveLabel(); const h = document.querySelector('#dlg > h2'); if (h && h.firstChild && h.firstChild.nodeType === 3) h.firstChild.textContent = extTitle(); }
document.addEventListener('change', e => { const i = e.target.closest && e.target.closest('[data-xdec]'); if (!i || !XST) return; XST.dec[i.dataset.xdec] = i.value === '1'; extRefresh(true); });
document.addEventListener('input', e => { if (e.target.id === 'xtxt' && XST) { XST.txt = e.target.value; XST.edited = true; } });
document.addEventListener('click', async e => {
  const o = e.target.closest('[data-xopen]'); if (o && XST) { XST.open[o.dataset.xopen] = !XST.open[o.dataset.xopen]; return extRefresh(false); }
  if (e.target.closest('[data-xcopy]') && XST) { const t = $('#xtxt'), v = t ? t.value : XST.txt;
    try { await navigator.clipboard.writeText(v); toast('Message copié'); } catch (err) { if (t) { t.select(); document.execCommand('copy'); toast('Message copié'); } else toast('Copie impossible : sélectionne le texte'); } }
});
// ---------- « Valider » : fiches au PV (mise à jour si le vol a déjà une fiche ce jour-là), refus notés au journal du jour
function extValidate() {
  if (!XST) return;
  const ext = XST.a.vols.filter(r => r.st === 'ext'); if (!ext.length) { XST = null; return; }
  const src = `${XST.notif.origine || 'Notification'}${XST.notif.recu ? ' du ' + shortDate(XST.notif.recu.slice(0, 10)) + ' ' + XST.notif.recu.slice(11) : ''}`;
  const locked = ext.filter(r => XST.dec[extKey(r)] && (S.days[r.d] || {}).closed);
  if (locked.length) { toast(`PV du ${shortDate(locked[0].d)} clôturé : fiche non ajoutée`); return false; }
  let nA = 0, nU = 0, nR = 0;
  for (const r of ext) { const d = S.days[r.d] ||= {};
    if (XST.dec[extKey(r)]) { d.ats ||= []; const n = Object.assign(extFiche(r), { by: S.user, prev: '', auto: 1, cs: r.cs, src });
      const f = d.ats.find(x => x.type === 'ext' && extSameVol(x.vol, r.cs));
      const sum = o => `${o.vol} ${o.fact} ${o.mvt}`;
      if (f) { log(d, 'fin', 'Fiche ATS modifiée (notification)', sum(f), sum(n)); Object.assign(f, n, { prev: f.prev || '', by: f.by || S.user }); nU++; }
      else { n.id = uid(); d.ats.push(n); log(d, 'fin', 'Fiche ATS créée (notification)', '', sum(n)); nA++; } }
    else { log(d, 'ext', `Extension ${r.label} refusée`, '', `${XN.line(r)} · ${src}`); nR++; } }
  save(); render(); XST = null;
  toast([nA && `${nA} fiche${nA > 1 ? 's' : ''} d'extension ajoutée${nA > 1 ? 's' : ''} au PV`, nU && `${nU} mise${nU > 1 ? 's' : ''} à jour`, nR && `${nR} refus noté${nR > 1 ? 's' : ''} au journal`].filter(Boolean).join(', ') || 'Rien à ajouter');
}
// ---------- vol en retard : la fiche d'extension prend l'heure réelle de la liste des vols (jamais plus tôt que l'heure acceptée)
function extRealMvt(f, d) {
  if (!f || f.type !== 'ext' || !f.auto || f.fact === 'deg' || typeof volsOfDay !== 'function') return f;
  const want = f.fact === 'dec' ? 'D' : 'A', cs = f.cs || String(f.vol || '').split('/');
  let best = null;
  for (const v of volsOfDay(d) || []) { if (v.sens !== want || v.prev || !extSameVol(v.cs, cs)) continue; const t = want === 'D' ? v.hd : v.ha, m = P(t); if (m == null) continue;
    const loc = ((m + SITE.utcOff * 60) % 1440 + 1440) % 1440; if (best == null || loc > best) best = loc; }
  const p = P(f.mvt); if (best == null || p == null || best <= p) return f;
  return Object.assign({}, f, { mvt: F(best), mvtPlan: f.mvt });
}
// passerelle pour les tests
window.orcaExt = { get st() { return XST; }, rules: (d, vols) => extRules(d, vols), day: (d, v) => extDay(d, v) };

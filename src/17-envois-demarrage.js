// =====================================================================
// ENVOIS AUX SUBDIVISIONS : PV de la semaine (envoyé le lundi suivant)
// =====================================================================
function pvWeeks(n = 10) {
  const t = todayISO(), mon0 = E.addDays(t, -((dow(t) + 6) % 7)), out = [];
  for (let k = 1; k <= n; k++) { const mon = E.addDays(mon0, -7 * k), next = E.addDays(mon, 7), d = S.days[next] || {};
    out.push({ mon, next, num: `PV-${mon.slice(2, 4)}-${String(weekNo(mon)).padStart(3, '0')}`, sent: d.pvSent || null, due: next <= t }); }
  return out;
}
function viewEXP() {
  const ws = pvWeeks(), late = ws.filter(w => !w.sent), done = ws.filter(w => w.sent);
  const line = w => `<div class="expr ${w.sent ? 'ok' : 'todo'}"><div><b>${w.num}</b> <span class="note">semaine du ${shortDate(w.mon)} au ${shortDate(E.addDays(w.mon, 6))}</span></div>
    <div class="note">${w.sent ? `✓ Envoyé le ${shortDate(w.next)}${w.sent.time ? ' à ' + esc(w.sent.time) : ''}${w.sent.by ? ' par ' + esc(w.sent.by) : ''}` : 'Pas encore envoyé'}</div>
    <div class="acts"><button type="button" data-expx="${w.mon}">Télécharger (Excel)</button>${isChef() ? `<button type="button" class="${w.sent ? 'ghost' : 'pri'}" data-exps="${w.mon}">${w.sent ? 'Annuler l\'envoi' : 'Marquer envoyé'}</button>` : ''}</div></div>`;
  return `<div class="top"><h1>Envois aux subdivisions</h1></div>
  <div class="box"><h2>PV de la semaine</h2><p class="note">Chaque lundi, le PV de la semaine précédente part en Excel à la subdivision. Le contrôleur du lundi peut aussi l'envoyer depuis le PV du jour.</p>
  <div class="expl">${late.length ? late.map(line).join('') : '<p class="expok">✓ Tout est envoyé</p>'}</div>
  ${done.length ? `<details class="expd"><summary>Déjà envoyés <span class="note">${done.length} sur les ${ws.length} dernières semaines</span></summary><div class="expl">${done.map(line).join('')}</div></details>` : ''}</div>
  ${licAll() ? rapportsHTML() : ''}
`;
}
document.addEventListener('click', e => {
  const x = e.target.closest('[data-expx]'); if (x) { if (window.exportWeekXlsx) window.exportWeekXlsx(x.dataset.expx); return; }
  const s = e.target.closest('[data-exps]'); if (s && isChef()) { const w = pvWeeks().find(v => v.mon === s.dataset.exps); if (!w) return; const d = day(w.next);
    if (d.pvSent) { delete d.pvSent; log(d, 'lundi', 'PV S-1 envoyé', 'oui', 'annulé'); } else { d.pvSent = { time: nowHM(), by: S.user, file: w.num }; log(d, 'lundi', 'PV S-1 envoyé', '', w.num + ' (Envois subdivisions)'); }
    save(); render(); }
});

// ---------- démarrage
try { formAuto(); } catch (e) { }
render();
setInterval(() => { if (view() === 'pv' && !$('#ov') && !document.activeElement.matches('textarea,input')) render(); }, 60000);
// passerelle pour l'export Excel (xport.js), qui est hors de ce bloc
window.orcaModal = modal;
window.CABB = { replace(n) { S = n; try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { } if (document.getElementById('dlg')) pendingRender = true; else render(); }, hoursOf: (t, d) => hoursOf(t, d), nightOf: v => nightOf(v), get S() { return S; }, withDate(dt, fn) { const k = date; date = dt; try { return fn(); } finally { date = k; } }, SITE, viewPV, C, F, D, DH, E, longDate, shortDate, weekNo, tdsFor, weekOff, absentsOn, prevAll };
// ---------- au retour dans l'appli (relance, ou appli restée ouverte en arrière-plan) : on revient au jour, à la semaine et au mois en cours
(() => { let away = Date.now(), day = todayISO();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { away = Date.now(); return; }
    if (todayISO() === day && Date.now() - away < 30 * 60000) return;
    day = todayISO(); date = day; vDate = null; vMonth = null; hMonth = null; pMonth = null; vSel = null;
    if (document.getElementById('dlg')) pendingRender = true; else render(); }); })();
// ---------- toute l'appli est une zone de dépôt : PV Excel → PV ; programme, planning des postes, STATADS (PDF/CSV) → vérification puis intégration
// Les pièces jointes glissées depuis Outlook arrivent comme « fichiers virtuels » : leur type n'est pas toujours annoncé pendant le survol,
// donc on accepte tout dépôt venu de l'extérieur de la page et on lit les fichiers au moment du dépôt.
(() => { let n = 0, inner = false; const ov = () => document.getElementById('dropov') || Object.assign(document.body.appendChild(document.createElement('div')), { id: 'dropov', innerHTML: '<div><b>Dépose le document ici</b><span>Programme des vols, planning des postes, notification d\'extension, fichier STATADS ou PV Excel : ORCA le reconnaît et te montre ce qui sera intégré.</span></div>' });
  const outside = e => !inner && e.dataTransfer && ![...(e.dataTransfer.types || [])].every(t => t === 'text/plain' || t === 'text/html');
  const files = dt => { const fs = [...(dt.files || [])]; if (fs.length) return fs; return [...(dt.items || [])].filter(i => i.kind === 'file').map(i => i.getAsFile()).filter(Boolean); };
  document.addEventListener('dragstart', () => { inner = true; }); document.addEventListener('dragend', () => { inner = false; });
  document.addEventListener('dragenter', e => { if (!outside(e) || (e.target.closest && e.target.closest('#pvdrop'))) return; n++; ov().classList.add('on'); });
  document.addEventListener('dragover', e => { if (!outside(e)) return; e.preventDefault(); try { const a = (e.dataTransfer.effectAllowed || 'all').toLowerCase(); e.dataTransfer.dropEffect = a === 'all' || a === 'uninitialized' || a.includes('copy') ? 'copy' : a.includes('move') ? 'move' : a.includes('link') ? 'link' : 'copy'; } catch (err) { } });
  document.addEventListener('dragleave', e => { if (!outside(e)) return; n = Math.max(0, n - 1); if (!n) ov().classList.remove('on'); });
  document.addEventListener('drop', e => { if (!outside(e)) return; n = 0; ov().classList.remove('on'); if (e.target.closest && e.target.closest('#pvdrop')) return; e.preventDefault();
    const fs = files(e.dataTransfer); if (!fs.length) { const u = (e.dataTransfer.getData && (e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain'))) || ''; return toast(/^https?:/.test(u) ? 'Outlook a envoyé un lien et pas le fichier : télécharge la pièce jointe, puis glisse-la depuis la barre de téléchargements' : 'Aucun fichier reçu : enregistre la pièce jointe puis dépose-la, ou utilise « Importer un document »'); }
    const xl = fs.filter(f => /\.xlsx$/i.test(f.name)), docs = fs.filter(f => !/\.xlsx$/i.test(f.name));
    if (xl.length) hrsIntercept(xl).then(async rest => { const vn = [], pv = [];
      for (const f of rest) { let ok = false; try { ok = !!window.readXlsxRich && vnrIs(await readXlsxRich(await f.arrayBuffer())); } catch (er) { } (ok ? vn : pv).push(f); }
      if (vn.length) { if ((location.hash || '') !== '#vols') location.hash = '#vols'; setTimeout(() => volsImportDocs(vn), 150); }
      if (!pv.length) return; if (window.parsePVxlsx) pvImportFiles(pv); else toast('Lecture des PV Excel indisponible ici'); });
    if (docs.length) extIntercept(docs).then(rest => { if (!rest.length) return; if ((location.hash || '') !== '#vols') location.hash = '#vols'; setTimeout(() => volsImportDocs(rest), 150); }); }); })();
// ---------- menu de gauche : réduit aux icônes (déplié au survol), ou épinglé déplié
(() => { const pin = () => { let p = false; try { const v = localStorage.getItem('orca.navpin'); p = v === '1' || (v == null && innerWidth >= 1180); } catch (e) { } document.body.classList.add('nav-mini'); document.body.classList.toggle('nav-pinned', p); const b = document.getElementById('navpin'); if (b) { b.classList.toggle('on', p); b.title = b.ariaLabel = p ? 'Réduire le menu aux icônes' : 'Garder le menu déplié'; } };
  pin(); document.addEventListener('click', e => { if (!e.target.closest('#navpin')) return; e.preventDefault(); e.stopPropagation(); let p = document.body.classList.contains('nav-pinned'); try { localStorage.setItem('orca.navpin', p ? '0' : '1'); } catch (err) { } pin(); }, true); })();

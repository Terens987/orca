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
  const ws = pvWeeks(), late = ws.filter(w => !w.sent);
  return `<div class="top"><h1>Envois aux subdivisions</h1></div>
  <div class="box"><h2>PV de la semaine</h2><p class="note">Chaque lundi, le PV de la semaine précédente part en Excel à la subdivision. Le contrôleur du lundi peut aussi l'envoyer depuis le PV du jour.</p>
  <div class="expl">${ws.map(w => `<div class="expr ${w.sent ? 'ok' : 'todo'}"><div><b>${w.num}</b> <span class="note">semaine du ${shortDate(w.mon)} au ${shortDate(E.addDays(w.mon, 6))}</span></div>
    <div class="note">${w.sent ? `✓ Envoyé le ${shortDate(w.next)}${w.sent.time ? ' à ' + esc(w.sent.time) : ''}${w.sent.by ? ' par ' + esc(w.sent.by) : ''}` : 'Pas encore envoyé'}</div>
    <div class="acts"><button type="button" data-expx="${w.mon}">Télécharger (Excel)</button>${isChef() ? `<button type="button" class="${w.sent ? 'ghost' : 'pri'}" data-exps="${w.mon}">${w.sent ? 'Annuler l\'envoi' : 'Marquer envoyé'}</button>` : ''}</div></div>`).join('')}</div></div>
  <div class="box"><h2>Envois mensuels à la DCA</h2><p class="note">Report DCA, extensions effectives et relevé des heures de nuit : dans <a href="#heures">Heures effectives</a>.</p></div>
  ${late.length ? '' : ''}`;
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
window.CABB = { replace(n) { S = n; try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { } if (document.getElementById('dlg')) pendingRender = true; else render(); }, hoursOf: (t, d) => hoursOf(t, d), nightOf: v => nightOf(v), get S() { return S; }, withDate(dt, fn) { const k = date; date = dt; try { return fn(); } finally { date = k; } }, SITE, viewPV, C, F, D, DH, E, longDate, shortDate, weekNo, tdsFor, weekOff, absentsOn, prevAll };
// ---------- au retour dans l'appli (relance, ou appli restée ouverte en arrière-plan) : on revient au jour, à la semaine et au mois en cours
(() => { let away = Date.now(), day = todayISO();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { away = Date.now(); return; }
    if (todayISO() === day && Date.now() - away < 30 * 60000) return;
    day = todayISO(); date = day; vDate = null; vMonth = null; hMonth = null; pMonth = null; vSel = null;
    if (document.getElementById('dlg')) pendingRender = true; else render(); }); })();

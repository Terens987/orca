/* ORCA — interface. Les données sont gardées dans le navigateur (fonctionne hors ligne)
   et synchronisées avec la base partagée par sync.js dès qu'il y a du réseau. */
{
const E = window.Engine, { P, F, D, compute } = E;
const KEY = 'cabb.v1';
// aérodromes : tout ce qui dépend du site passe par ici (ouverture future à d'autres terrains)
// réglages par aérodrome : nom, fuseau, horaires ATS (UTC, 0 = dimanche), règles locales. Un nouveau terrain = une entrée ici.
const ATS_NTTB = { ref: 'NOTAM C2523/26 (A1349/26 en anglais), en vigueur depuis le 20/10/2026, permanent : il remplace les horaires ATS de l\'AIP (AD 2 NTTB.3). Extension possible sans émission de NOTAM.', utc: { 1: ['1700', '0700'], 2: ['1715', '0600'], 3: ['1715', '0645'], 4: ['1700', '0600'], 5: ['1715', '0615'], 6: ['1700', '0700'], 0: ['1715', '0645'] } };
// terrain créé mais pas encore configuré : aucun horaire affiché plutôt que ceux d'un autre terrain
const ATS_VIDE = { ref: 'Horaires ATS à renseigner pour ce terrain.', utc: {} };
const SITES = {
  NTTB: { nom: 'Bora Bora', court: 'Bora', tour: 'Tour de Bora Bora (NTTB)', liste: 10, utcOff: -10, ats: ATS_NTTB, maxAbs: 2, congeAn: 56, serviceMin: false },
  NTTR: { nom: 'Raiatea', court: 'Raiatea', tour: 'Raiatea (NTTR)', utcOff: -10, ats: ATS_VIDE, maxAbs: 2, congeAn: 56, serviceMin: false },
  NTTM: { nom: 'Moorea', court: 'Moorea', tour: 'Moorea (NTTM)', utcOff: -10, ats: ATS_VIDE, maxAbs: 2, congeAn: 56, serviceMin: false },
  DEMO: { nom: 'Démonstration', court: 'site', liste: 10, tour: 'Site de démonstration', utcOff: -10, ats: ATS_NTTB, maxAbs: 2, congeAn: 56, serviceMin: false }
};
const SITE = (() => { const c = (window.ORCA && ORCA.profile && ORCA.profile.site) || 'NTTB'; return Object.assign({ code: c, nom: c, court: c, tour: 'Tour ' + c, utcOff: -10, ats: ATS_VIDE, maxAbs: 2, congeAn: 56, serviceMin: false }, SITES[c] || {}, { code: c }); })();
const surSite = `sur ${SITE.court === 'site' ? 'le site' : SITE.court}`, horsSite = `hors ${SITE.court === 'site' ? 'site' : SITE.court}`;
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const COLORS = ['#1f5fbf', '#c2410c', '#0f766e', '#7c3aed', '#be123c', '#4d7c0f', '#0369a1', '#a16207'];
const ROLES = { ctrl: 'Contrôleur', chef: 'Chef CA', interim: 'Chef CA intérimaire' };
// rôle permanent (profil) + chef CA de la semaine en cours d'après le TdS
const fnOf = tri => ((S.roster || []).find(x => x.tri === tri) || {}).fn || 'ctrl';
const weekChef = () => { const t = typeof tdsFor === 'function' ? tdsFor(todayISO()) : null; return t && t.week ? t.week.chef : ''; };
const isChef = () => !!S.user && (fnOf(S.user) === 'chef' || fnOf(S.user) === 'interim' || weekChef() === S.user);
const roleLabel = tri => { const f = fnOf(tri), wc = weekChef() === tri; return ROLES[f] + (wc && f === 'ctrl' ? ' · chef CA de la semaine (TdS)' : wc ? ' · chef de la semaine' : ''); };

// ---------- état
const blank = () => ({ v: 1, user: '', role: 'ctrl', roster: [], comps: ['Photo K32'], lundi: ['Essais ICOM, VHF secours, HF', 'Essai SI 30 min, GE1 pour la semaine', 'Essai PCL'], days: {} });
let S = blank();
try { const raw = localStorage.getItem(KEY); if (raw) S = Object.assign(blank(), JSON.parse(raw)); } catch (e) { }
let saveOk = true, pendingRender = false;
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); saveOk = true; } catch (e) { saveOk = false; toast('Enregistrement impossible dans ce navigateur'); } if (window.ORCA) window.ORCA.changed(); };

const pad = n => String(n).padStart(2, '0');
const todayISO = () => { const d = new Date(); if (d.getHours() < 5) d.setDate(d.getDate() - 1); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const nowHM = () => { const d = new Date(); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const stamp = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + nowHM(); };
const uid = () => Math.random().toString(36).slice(2, 9);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = s => document.querySelector(s);
const longDate = iso => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); };
const shortDate = iso => { const [, m, d] = iso.split('-'); return d + '/' + m; };

let date = todayISO();
const day = (d = date) => (S.days[d] ||= {});
const color = tri => { const i = S.roster.findIndex(r => r.tri === tri); return (i >= 0 && S.roster[i].color) || COLORS[(i < 0 ? 7 : i) % COLORS.length]; };

// ---------- TDS officiels (tds-data.js) : chaque jour = J1 + J2 sur la grille hebdomadaire
const TD = window.TDS_DATA || { pattern: {}, roster: [], docs: [] };
const split = n => { const p = String(n || '').trim().split(/\s+/); return { first: p.slice(0, -1).join(' ') || '', last: p.length > 1 ? p[p.length - 1] : (p[0] || '') }; };
for (const r of TD.roster) { const x = S.roster.find(y => y.tri === r.tri); if (x) { x.color ||= r.color; if (!x.first && !x.last) Object.assign(x, split(r.name)); } else S.roster.push(Object.assign({ tri: r.tri, color: r.color }, split(r.name))); }
for (const x of S.roster) if (x.name && !x.first && !x.last) { Object.assign(x, split(x.name)); delete x.name; }
// droits à congés : 8 semaines par défaut ; chef CA titulaire (BDS) à renseigner
for (const x of S.roster) if (x.cw === undefined) x.cw = x.tri === 'BDS' ? '' : 8;
for (const x of S.roster) if (!x.fn) x.fn = x.tri === 'BDS' ? 'chef' : x.tri === 'TNS' ? 'interim' : 'ctrl';
// spécificités locales pour la génération du TdS
for (const x of S.roster) if (x.only === undefined) { x.only = x.tri === 'BQT' ? 'AM' : ''; x.gpref = ['TNS', 'ADE'].includes(x.tri) ? 'proche' : ['ANS', 'RPM'].includes(x.tri) ? 'groupe' : ''; }
const daysBetween = (a, b) => { const [y1, m1, d1] = a.split('-').map(Number), [y2, m2, d2] = b.split('-').map(Number); return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 864e5); };
const dow = dt => { const [y, m, d] = dt.split('-').map(Number); return new Date(y, m - 1, d).getDay(); };
function tdsFor(dt) {
  for (const doc of TD.docs) {
    const i = daysBetween(doc.from, dt);
    if (i < 0 || i >= doc.weeks.length * 7) continue;
    const w = doc.weeks[Math.floor(i / 7)], pair = w.days[i % 7], p = TD.pattern[dow(dt)];
    return { doc, week: w, j1: pair[0], j2: pair[1], tds: { ctrls: [
      { tri: pair[0], role: 'J1', bonus: p.b1, segs: p.j1.map(([s, e]) => ({ s, e })) },
      { tri: pair[1], role: 'J2', bonus: p.b2, segs: p.j2.map(([s, e]) => ({ s, e })) }] } };
  }
  return null;
}
// TDS du jour : modification locale (échange, remplacement) sinon TDS officiel
const effTds = (dt = date) => { const d = S.days[dt]; if (d && d.tds) return d.tds; const t = tdsFor(dt); return t ? t.tds : null; };
const C = (dt = date) => { const d = S.days[dt] || {}; return compute(Object.assign({}, d, { tds: effTds(dt) }, d.ats ? { ats: d.ats.map(f => extRealMvt(f, dt)) } : {}), dt); };
const triTag = tri => `<span class="tri" style="background:${color(tri)}">${esc(tri)}</span>`;
const nameOf = tri => { const r = S.roster.find(r => r.tri === tri) || {}; return [r.first, r.last].filter(Boolean).join(' '); };

// historique : chaque modification est tracée (qui, quand, quoi, avant, après)
const log = (d, key, what, from, to) => {
  from = from == null ? '' : String(from); to = to == null ? '' : String(to);
  if (from === to) return;
  (d.hist ||= []).push({ at: stamp(), by: S.user || '?', key, what, from, to });
};

const toast = msg => { const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; document.body.append(t); setTimeout(() => t.remove(), 2600); };
const locked = () => { if (day().closed) { toast('PV clôturé : seuls les MEDEVAC et les observations restent modifiables'); return true; } return false; };

// ---------- fenêtres
let onSave = null;
function modal(title, body, saveFn, extraFoot = '', saveLabel = 'Enregistrer') {
  close();
  const o = document.createElement('div');
  o.className = 'ov'; o.id = 'ov';
  o.innerHTML = `<form class="dlg" id="dlg" novalidate><h2>${esc(title)}<button type="button" class="ghost" data-x aria-label="Fermer">✕</button></h2>${body}
  <div class="foot"><div>${extraFoot}</div><div class="acts"><button type="button" data-x>${saveFn ? 'Annuler' : 'Fermer'}</button>${saveFn ? `<button class="pri" type="submit">${esc(saveLabel)}</button>` : ''}</div></div></form>`;
  document.body.append(o);
  onSave = saveFn;
  const f = o.querySelector('input,select,textarea'); if (f) f.focus();
}
// confirmation dans le site (les boîtes « confirm » du navigateur sont bloquées dans certains affichages)
function ask(title, text, label, fn) { modal(title, `<p>${esc(text)}</p>`, () => { fn(); return false; }, '', label); }
function close() { const o = $('#ov'); if (o) o.remove(); onSave = null; if (pendingRender) { pendingRender = false; render(); } }
document.addEventListener('click', e => {
  if (e.target.closest('[data-x]') || e.target.id === 'ov') close();
  const n = e.target.closest('[data-now]'); if (n) { const i = document.getElementById(n.dataset.now); i.value = nowHM(); i.dispatchEvent(new Event('input', { bubbles: true })); }
});
document.addEventListener('submit', e => {
  if (e.target.id !== 'dlg') return;
  e.preventDefault();
  const fd = Object.fromEntries(new FormData(e.target));
  e.target.querySelectorAll('input[type=checkbox]').forEach(c => { if (c.name) fd[c.name] = c.checked; });
  if (onSave && onSave(fd, e.target) === false) return;
  save(); close(); render();
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
document.addEventListener('click', e => { const b = e.target.closest('[data-obsopen]'); if (!b) return; e.stopPropagation(); const t = b.parentElement.querySelector('textarea.tob'); b.remove(); t.classList.remove('hid'); t.focus(); }, true);
document.addEventListener('focusout', e => { const t = e.target; if (t.classList && t.classList.contains('tob') && !t.value.trim()) setTimeout(() => render(), 0); });

// champs d'heure : les deux-points restent en place (on efface les chiffres, jamais le « : » seul)
const fmtHM = v => { const d = String(v).replace(/\D/g, '').slice(0, 4); return d.length < 2 ? d : d.slice(0, 2) + ':' + d.slice(2); };
document.addEventListener('keydown', e => {
  const t = e.target; if (!t.classList || !t.classList.contains('hm') || t.selectionStart !== t.selectionEnd) return;
  const p = t.selectionStart, v = t.value;
  if (e.key === 'Backspace' && v[p - 1] === ':' && p >= 2) { e.preventDefault(); const d = v.slice(0, p - 2) + v.slice(p); t.value = fmtHM(d); const c = Math.max(0, p - 2); t.setSelectionRange(c, c); t.dispatchEvent(new Event('input', { bubbles: true })); }
  else if (e.key === 'Delete' && v[p] === ':') { e.preventDefault(); const d = v.slice(0, p + 1) + v.slice(p + 2); t.value = fmtHM(d); t.setSelectionRange(p + 1, p + 1); t.dispatchEvent(new Event('input', { bubbles: true })); }
});
document.addEventListener('input', e => {
  const t = e.target; if (!t.classList || !t.classList.contains('hm')) return;
  const p = t.selectionStart ?? t.value.length, before = t.value.slice(0, p).replace(/\D/g, '').length, f = fmtHM(t.value);
  if (f === t.value) return;
  t.value = f; let c = 0, n = 0; while (c < f.length && n < before) { if (/\d/.test(f[c])) n++; c++; } if (f[c] === ':' && n === 2) c++;
  t.setSelectionRange(c, c);
}, true);
// durée en heures décimales : 390 min → « 6,5 h »
const DH = m => (Math.round(m / 60 * 100) / 100).toString().replace('.', ',') + ' h';
// observations : la case s'agrandit toute seule avec le texte (plus de poignée à tirer)
const growObs = t => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; };
document.addEventListener('input', e => { if (e.target.classList && e.target.classList.contains('tob')) growObs(e.target); });
new MutationObserver(() => document.querySelectorAll('textarea.tob').forEach(t => { if (!t.dataset.g) { t.dataset.g = 1; if (t.value) growObs(t); } })).observe(document.documentElement, { childList: true, subtree: true });
const timeField = (id, lab, val, req) => `<div><label for="${id}">${lab}</label><div class="row"><input id="${id}" name="${id}" class="hm" inputmode="numeric" autocomplete="off" maxlength="5" placeholder="HH:MM" pattern="[0-2]?[0-9]:?[0-5][0-9]" value="${esc(val || '')}" ${req ? 'required' : ''}><button type="button" data-now="${id}" title="Heure LT actuelle">Maint.</button></div></div>`;
const badTime = (...vals) => vals.some(v => v && P(v) == null);
const normT = v => { const m = P(v); return m == null ? '' : F(m); };

// ---------- navigation
const VIEWS = { pv: viewPV, tds: viewTDS, ats: viewATS, medevac: viewMED, vols: () => viewVOLS(), heures: soon('Heures effectives', 'Module à définir ensemble : saisie et suivi des heures effectives des contrôleurs.'), notifs: viewNOTIF, absences: viewPREV, licences: viewLIC, formations: () => viewFORM(), instruction: () => viewINS(), exports: () => viewEXP(), reglages: viewSet, demandes: viewDEM, gestion: viewGES };
function view() { const h = location.hash.slice(1); return VIEWS[h] ? h : 'pv'; }
let lastDate = null;
const defilPos = {}; // position de défilement des grands tableaux, par page et par mois
function render() {
  syncDocs();
  const v = view();
  document.querySelectorAll('#nav a').forEach(a => a.classList.toggle('on', a.dataset.v === v));
  { const cur = document.querySelector(`#nav a[data-v="${v}"] .nl`), mc = document.querySelector('#nav .mcur'); if (mc) mc.textContent = cur ? cur.textContent.trim() : ''; }
  { const o = document.querySelector('[data-defil]'); if (o) defilPos[o.dataset.defil] = o.scrollLeft; }
  $('#main').innerHTML = VIEWS[v]();
  { const o = document.querySelector('[data-defil]'); if (o && o.scrollWidth > o.clientWidth + 40) { // tableau plus large que la fenêtre : aujourd'hui visible d'abord, puis la position choisie est gardée
    const k = o.dataset.defil, t = o.querySelector('.td'); o.scrollLeft = k in defilPos ? defilPos[k] : t ? t.getBoundingClientRect().left - o.getBoundingClientRect().left - o.clientWidth * .5 : 0; } }
  document.querySelectorAll('#nav a[data-chef]').forEach(x => x.hidden = !isChef());
  document.querySelectorAll('#nav a[data-isp]').forEach(x => x.hidden = !((S.roster.find(r => r.tri === S.user) || {}).isp || isChef()));
  document.querySelectorAll('#nav a[data-soon]').forEach(x => x.hidden = true);
  document.querySelectorAll('#nav .navg').forEach(g => { let n = g.nextElementSibling, any = false; while (n && n.tagName === 'A') { if (!n.hidden) any = true; n = n.nextElementSibling; } g.hidden = !any; });
  const gl = document.querySelector('#nav a[data-v="gestion"]'); if (gl) { gl.hidden = !isChef(); const n = (S.requests || []).filter(q => q.status === 'chef').length + (isChef() ? v0Alerts().length : 0); gl.querySelector('i').textContent = n ? n : ''; }
  const dl = document.querySelector('#nav a[data-v="demandes"]'); if (dl) { const n = (S.requests || []).filter(q => q.with === S.user && q.status === 'col').length; dl.querySelector('i').textContent = n ? n : ''; }
  const pl = document.querySelector('#nav a[data-v="absences"] i'); if (pl && typeof prevAll === 'function') { const n = isChef() ? prevAll().filter(p => p.status === 'officielle').length : prevAll().filter(p => p.who === S.user && p.status === 'a_revoir').length; pl.textContent = n ? n : ''; }
  const lb = document.querySelector('#nav a[data-v="licences"] i'); if (lb) { const n = licTodo().length; lb.textContent = n ? n : ''; }
  const nb = document.querySelector('#nav a[data-v="notifs"] i'); if (nb) { const n = S.user ? unread() + todos().length : 0; nb.textContent = n ? n : ''; }
  const eb = document.querySelector('#nav a[data-v="exports"] i'); if (eb) { const n = isChef() ? pvWeeks().filter(w => !w.sent && w.due).length : 0; eb.textContent = n ? n : ''; }
  if (v === 'demandes') newReqPreview();
  if (v === 'tds') { const s = document.querySelector('.pday.sel,.gday.sel'); if (s && s.scrollIntoView && lastDate !== date) s.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
  lastDate = date;
  applyTxt();
}
// couleur du texte des badges : appliquée à tout élément dont le fond est la couleur d'un contrôleur
function applyTxt() {
  const m = {}; for (const r of S.roster) if (r.txt && r.color && r.txt.toLowerCase() !== '#ffffff') m[r.color.toLowerCase()] = r.txt;
  if (!Object.keys(m).length) return;
  document.querySelectorAll('[style*="background"]').forEach(el => { const s = (el.getAttribute('style') || '').toLowerCase(); for (const k in m) if (s.includes(k)) { el.style.color = m[k]; break; } });
}
new MutationObserver(() => { clearTimeout(applyTxt.t); applyTxt.t = setTimeout(applyTxt, 30); }).observe(document.body, { childList: true, subtree: true });
addEventListener('hashchange', () => { $('#nav').classList.remove('open'); const bg = $('#burger'); if (bg) bg.setAttribute('aria-expanded', 'false'); render(); });
document.addEventListener('click', e => { const b = e.target.closest('#burger'); if (b) { const n = $('#nav'), on = !n.classList.contains('open'); n.classList.toggle('open', on); b.setAttribute('aria-expanded', on); } });

// calendrier pour parcourir les jours : un point = PV renseigné ; chaque mois indique les TdS qui le couvrent
let calM = null;
function calBody() {
  const m = calM || date.slice(0, 7), [y, mo] = m.split('-').map(Number), first = new Date(y, mo - 1, 1), nd = new Date(y, mo, 0).getDate(), lead = (first.getDay() + 6) % 7, t = todayISO();
  const has = dt => { const x = S.days[dt]; return x && ((x.events || []).length || (x.ats || []).length || (x.med || []).length || Object.values(x.insp || {}).some(i => i && i.time)); };
  const docs = (TD.docs || []).filter(d => d.from <= `${m}-${pad(nd)}` && E.addDays(d.from, d.weeks.length * 7 - 1) >= `${m}-01`);
  let cells = '<span></span>'.repeat(lead);
  for (let i = 1; i <= nd; i++) { const dt = `${m}-${pad(i)}`; cells += `<button type="button" class="cd${dt === date ? ' sel' : ''}${dt === t ? ' tdy' : ''}${dt > t ? ' fut' : ''}" data-calgo="${dt}">${i}${has(dt) ? '<i></i>' : ''}</button>`; }
  const mn = first.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }), sh = k => { const d = new Date(y, mo - 1 + k, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
  return `<div class="calh"><button type="button" data-calm="${sh(-1)}" aria-label="Mois précédent">‹</button><b>${mn}</b><button type="button" data-calm="${sh(1)}" aria-label="Mois suivant">›</button></div>
    <div class="calg">${['L', 'M', 'M', 'J', 'V', 'S', 'D'].map(x => `<span class="dw">${x}</span>`).join('')}${cells}</div>
    <p class="note"><i class="cdot"></i> PV renseigné. Touche un jour pour l'ouvrir.</p>
    ${(TD.docs || []).length ? `<label for="caltds">Aller au début d'un TdS</label><select id="caltds"><option value="">— choisir —</option>${TD.docs.map(d => `<option value="${d.from}" ${docs.includes(d) ? 'selected' : ''}>${esc(d.ref)} (${shortDate(d.from)} → ${shortDate(E.addDays(d.from, d.weeks.length * 7 - 1))})</option>`).join('')}</select>` : ''}`;
}
document.addEventListener('click', e => {
  if (e.target.closest('[data-cal]')) { calM = date.slice(0, 7); return modal('Parcourir les jours', `<div id="calw">${calBody()}</div>`, () => {}, '', 'Fermer'); }
  const mm = e.target.closest('[data-calm]'); if (mm) { calM = mm.dataset.calm; document.getElementById('calw').innerHTML = calBody(); return; }
  const g = e.target.closest('[data-calgo]'); if (g) { date = g.dataset.calgo; close(); render(); }
});
document.addEventListener('change', e => { if (e.target.id === 'caltds' && e.target.value) { calM = e.target.value.slice(0, 7); date = e.target.value; close(); render(); } });
const dateNav = () => `<div class="datenav"><button data-d="-1" aria-label="${location.hash === '#tds' ? 'TdS précédent' : 'Jour précédent'}" title="${location.hash === '#tds' ? 'TdS précédent' : 'Jour précédent'}">◀</button><input type="date" id="dpick" value="${date}" aria-label="Date"><button data-d="1" aria-label="${location.hash === '#tds' ? 'TdS suivant' : 'Jour suivant'}" title="${location.hash === '#tds' ? 'TdS suivant' : 'Jour suivant'}">▶</button><button data-d="0">Aujourd'hui</button>${(location.hash || '#pv') === '#pv' ? '<a class="btnlike" href="#pvlist">Tous les PV</a>' : location.hash === '#tds' ? '<a class="btnlike" href="#tdslist">Tous les TdS</a>' : '<button type="button" data-cal aria-label="Calendrier pour parcourir les jours passés">Calendrier</button>'}</div>`;
document.addEventListener('click', e => {
  const b = e.target.closest('[data-d]'); if (!b) return;
  if (b.dataset.d !== '0' && location.hash === '#tds' && typeof tdsStarts === 'function') { const st = tdsStarts(), cur = st.filter(s => s <= date).pop();
    const to = +b.dataset.d > 0 ? st.find(s => s > date) : st.filter(s => s < (cur || date)).pop(); if (!to) return toast(+b.dataset.d > 0 ? 'Pas de TdS suivant enregistré' : 'Pas de TdS précédent enregistré'); const td = todayISO(); date = to === st.filter(s => s <= td).pop() ? td : to; return render(); }
  date = b.dataset.d === '0' ? todayISO() : E.addDays(date, +b.dataset.d); render();
});
document.addEventListener('change', e => {
  if (e.target.id === 'dpick' && e.target.value) { date = e.target.value; render(); }
});

function soon(name, txt) { return () => `<div class="top"><h1>${name}</h1></div><div class="empty">${txt ? esc(txt) + '<br><br>' : ''}Module prévu, à développer après le PV journalier.</div>`; }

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
// =====================================================================
// HORAIRES ATS (extensions + ouvertures anticipées)
// =====================================================================
function viewATS() {
  const d = day(), r = C();
  const cards = (r.ext || []).concat(r.ouv || []).map(f => f.type === 'ext'
    ? `<div class="card"><h3>Extension · ${esc(f.vol)}<button data-eats="${f.id}">Modifier</button></h3><div class="big">${F(f.close)} <span class="note">(iso ${F(r.tdsEnd)})</span></div><dl class="kv"><dt>${f.fact === 'dec' ? 'Décollage' : f.fact === 'arr' ? 'Atterrissage' : 'Posé'}</dt><dd>${F(f.mvMin)}</dd><dt>Facteur limitant</dt><dd>${f.fact === 'dec' ? 'Décollage (+15 min)' : f.fact === 'arr' ? 'Atterrissage (+15 min)' : 'Dégagement'}</dd><dt>Dépassement</dt><dd>${f.depass > 0 ? '+' + D(f.depass) : '—'}</dd></dl></div>`
    : `<div class="card"><h3>Ouverture anticipée · ${esc(f.vol)}<button data-eats="${f.id}">Modifier</button></h3><div class="big">${F(f.openMin)} <span class="note">(iso ${F(r.tdsStart)})</span></div><dl class="kv"><dt>Anticipation</dt><dd>${f.antic > 0 ? D(f.antic) : '—'}</dd><dt>Motif</dt><dd>${esc(f.motif || '—')}</dd></dl></div>`).join('');
  if (!AIP_ATS[dow(todayISO())]) return `<div class="top"><h1>Horaires ATS</h1></div><div class="box"><p>${esc(SITE.ats.ref)}</p></div>`;
  const today = todayISO(), k = dow(today), [u1, u2] = AIP_ATS[k], o = utcLoc(u1), c = utcLoc(u2), rt = C(today), extT = !rt.empty && (rt.mainExt || rt.mainOuv);
  const names = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
  return `<div class="top"><h1>Horaires ATS</h1></div>
  <div class="atsday"><span>Aujourd'hui, ${names[k]} ${shortDate(today)}</span><b>${F(o)} – ${F(c)}</b><em class="prise">Prise de service à <strong>${F(o - 15)}</strong></em><em>${D(c - o)} d'ouverture · ${u1.slice(0, 2)}:${u1.slice(2)} – ${u2.slice(0, 2)}:${u2.slice(2)} UTC</em>${extT ? `<i class="xpill">${rt.mainOuv ? 'Ouverture anticipée à ' + F(rt.openReal) : ''}${rt.mainOuv && rt.mainExt ? ' · ' : ''}${rt.mainExt ? 'Extension jusqu\'à ' + F(rt.closeInitial) : ''}</i>` : ''}</div>
  ${aipBox()}`;
}
// horaires ATS en vigueur du site (SITES), UTC → heure locale
const AIP_ATS = SITE.ats.utc;
const utcLoc = h => { const m = (+h.slice(0, 2) * 60 + +h.slice(2) + SITE.utcOff * 60 + 2880) % 1440; return m; };
function aipBox() {
  const names = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'], td = dow(date);
  const rows = [1, 2, 3, 4, 5, 6, 0].filter(k => AIP_ATS[k]).map(k => { const [u1, u2] = AIP_ATS[k], o = utcLoc(u1), c = utcLoc(u2);
    return `<tr class="${k === td ? 'me' : ''}"><th>${names[k]}</th><td>${F(o - 15)}</td><td><b>${F(o)} – ${F(c)}</b></td><td>${D(c - o)}</td><td class="note">${u1.slice(0, 2)}:${u1.slice(2)} – ${u2.slice(0, 2)}:${u2.slice(2)} UTC</td></tr>`; }).join('');
  return `<div class="box" style="margin-top:16px"><h2>Semaine type</h2><p class="note" style="margin-top:-4px">${esc(SITE.ats.ref)} Heures locales (UTC${SITE.utcOff < 0 ? '−' : '+'}${Math.abs(SITE.utcOff)}).</p>
  <table class="ltab atst"><thead><tr><th>Jour</th><th>Prise de service</th><th>Ouverture – fermeture</th><th>Durée</th><th>En UTC</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}
// contrôleur concerné par une fiche ATS : J2 pour une extension, J1 pour une ouverture anticipée
const atsTarget = (dt, type) => { const t = effTds(dt); if (!t) return ''; const c = t.ctrls.find(x => x.role === (type === 'ouv' ? 'J1' : 'J2')) || t.ctrls[type === 'ouv' ? 0 : 1]; return c ? c.tri : ''; };
const needPrev = (dt, f) => { const tg = atsTarget(dt, f.type); return !!tg && tg !== f.by; };
// séance d'instruction (PV) : alimente les heures et le carnet de suivi de l'instruit
function editINS(id) {
  if (locked()) return;
  const d = day(), x = id ? (d.instr || []).find(y => y.id === id) : { ins: isISP(S.user) ? S.user : '', segs: [] };
  if (id && !x) return;
  const isp = S.roster.filter(r => r.isp).map(r => r.tri), all = S.roster.map(r => r.tri), g = i => (x.segs || [])[i] || {};
  modal(id ? 'Modifier la séance d\'instruction' : 'Séance d\'instruction', `<div class="fg"><div><label for="iins">Instructeur (ISP)</label><select id="iins" name="ins" required><option value="">— choisir —</option>${(isp.length ? isp : all).map(t => `<option ${t === x.ins ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></div>
  <div><label for="ielv">Instruit</label><select id="ielv" name="elv" required><option value="">— choisir —</option>${all.map(t => `<option ${t === x.elv ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></div></div>
  <label>Horaires au micro (instruit)</label>
  ${[0, 1, 2].map(i => `<div class="fg">${timeField('is' + i, i ? 'Puis de' : 'De', g(i).s, !i)}${timeField('ie' + i, 'à', g(i).e, !i)}</div>`).join('')}
  <div><label for="isit">Situations</label><textarea id="isit" name="sit" rows="3" placeholder="trafic, procédures, cas rencontrés…">${esc(x.sit || '')}</textarea></div>
  <div><label for="irem">Remarques et conseils</label><textarea id="irem" name="rem" rows="3">${esc(x.rem || '')}</textarea></div>
  <p class="note">L'instruit gagne ses heures au micro (heures réelles) ; pour l'instructeur, ce temps compte en heures d'instruction. La séance s'ajoute au carnet de suivi (menu Instruction).</p>`, f => {
    if (!f.ins || !f.elv) return toast('Choisir l\'instructeur et l\'instruit'), false;
    if (f.ins === f.elv) return toast('L\'instructeur et l\'instruit doivent être différents'), false;
    const segs = [0, 1, 2].map(i => ({ s: f['is' + i], e: f['ie' + i] })).filter(s => s.s || s.e);
    if (!segs.length || segs.some(s => !s.s || !s.e || badTime(s.s, s.e))) return toast('Horaires invalides (HH:MM)'), false;
    const n = { ins: f.ins, elv: f.elv, segs: segs.map(s => ({ s: normT(s.s), e: normT(s.e) })), sit: f.sit.trim(), rem: f.rem.trim() };
    d.instr ||= [];
    if (id) { log(d, 'instr', 'Séance d\'instruction modifiée', JSON.stringify(x), JSON.stringify(n)); Object.assign(x, n); }
    else { n.id = 'i' + Date.now().toString(36); d.instr.push(n); log(d, 'instr', 'Séance d\'instruction ajoutée', '', JSON.stringify(n)); }
  }, id ? '<button type="button" class="danger" data-insdel="' + id + '">Supprimer</button>' : '');
}
document.addEventListener('click', e => { const b = e.target.closest('[data-insdel]'); if (!b) return; const d = day(); const x = (d.instr || []).find(y => y.id === b.dataset.insdel); if (!x) return; d.instr = d.instr.filter(y => y !== x); log(d, 'instr', 'Séance d\'instruction supprimée', JSON.stringify(x), ''); save(); const xb = document.querySelector('#dlg [data-x]'); if (xb) xb.click(); render(); });
// carnet de suivi : toutes les séances d'un instruit
const insSessions = elv => Object.keys(S.days || {}).sort().flatMap(dt => ((S.days[dt] || {}).instr || []).filter(x => x.elv === elv).map(x => Object.assign({ dt }, x)));
const segMin = g => { const s = P(g.s), e = P(g.e); return s == null || e == null ? 0 : (e <= s ? e + 1440 : e) - s; };
let insSel = null;
function viewINS() {
  const me = S.user, canAll = isISP(me) || licAll();
  const elvs = [...new Set(Object.values(S.days || {}).flatMap(d => (d.instr || []).map(x => x.elv)))];
  const list = canAll ? elvs : elvs.filter(t => t === me);
  if (!insSel || !list.includes(insSel)) insSel = list[0] || null;
  const ss = insSel ? insSessions(insSel) : [], tot = ss.reduce((t, x) => t + (x.segs || []).reduce((u, g) => u + segMin(g), 0), 0);
  return `<div class="top"><h1>Instruction</h1></div>
  ${list.length ? `<div class="instab">${list.map(t => `<button type="button" class="${t === insSel ? 'on' : ''}" data-insel="${t}">${triTag(t)} ${esc(nameOf(t))}</button>`).join('')}</div>
  <div class="box"><div class="since-h"><h2 style="margin:0">Carnet de suivi · ${esc(nameOf(insSel))}</h2><span class="note">${ss.length} séance${ss.length > 1 ? 's' : ''} · ${D(tot)} au micro</span><button type="button" class="qk" data-inspdf="${insSel}">Exporter le carnet (PDF)</button></div>
  <div class="scroll"><table class="ltab carnet"><thead><tr><th>Date</th><th>Instructeur · horaires</th><th>Situations</th><th>Remarques</th></tr></thead><tbody>${ss.slice().reverse().map(x => `<tr data-gopv="${x.dt}"><td>${DJ[dow(x.dt)]} ${shortDate(x.dt)}/${x.dt.slice(2, 4)}</td><td>${triTag(x.ins)}<div class="note">${(x.segs || []).map(g => esc(g.s) + '–' + esc(g.e)).join('<br>')}</div></td><td>${esc(x.sit || '').replace(/\n/g, '<br>')}</td><td>${esc(x.rem || '').replace(/\n/g, '<br>')}</td></tr>`).join('')}</tbody></table></div></div>`
  : `<div class="empty">Aucune séance pour l'instant. Une séance se saisit depuis le PV du jour, bouton « Instruction ».</div>`}`;
}
document.addEventListener('click', e => {
  const s = e.target.closest('[data-insel]'); if (s) { insSel = s.dataset.insel; return render(); }
  const p = e.target.closest('[data-inspdf]'); if (!p) return;
  const elv = p.dataset.inspdf, ss = insSessions(elv); const w = window.open('', '_blank'); if (!w) return toast('Fenêtre bloquée : autorise les fenêtres pour ce site');
  const X = s => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\n/g, '<br>');
  w.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Carnet de suivi ${X(nameOf(elv))}</title><style>@page{size:A4;margin:12mm}body{font:11px Arial,sans-serif;margin:0}h1{font-size:15px;margin:0 0 4px}p{margin:0 0 10px;color:#555}table{border-collapse:collapse;width:100%}th{background:#eee;text-align:left}th,td{border:1px solid #999;padding:5px 6px;vertical-align:top}td:first-child{white-space:nowrap;width:110px}</style></head><body>
  <h1>Carnet de suivi d'instruction — ${X(nameOf(elv))} (${X(elv)})</h1><p>${X(SITE.tour)} · ${ss.length} séance(s) · édité le ${todayISO().split('-').reverse().join('/')}</p>
  <table><thead><tr><th>Instructeur · horaires</th><th>Situations</th><th>Remarques</th></tr></thead><tbody>${ss.map(x => `<tr><td><b>${X(x.ins)}</b> · ${x.dt.split('-').reverse().join('/')}<br>${(x.segs || []).map(g => X(g.s) + '–' + X(g.e)).join('<br>')}</td><td>${X(x.sit)}</td><td>${X(x.rem)}</td></tr>`).join('')}</tbody></table><script>setTimeout(()=>print(),300)<\/script></body></html>`);
  w.document.close();
});
// service hors TdS (PV uniquement) : un contrôleur vient travailler en plus, ou remplace un collègue sur une partie de la journée
function editSUP(id) {
  if (locked()) return;
  const d = day(), x = id ? (d.sup || []).find(y => y.id === id) : {};
  if (id && !x) return;
  const tris = S.roster.map(r => r.tri), inTds = ((effTds() || {}).ctrls || []).map(c => c.tri);
  modal(id ? 'Modifier le remplacement' : 'Remplacement', `<div class="fg"><div><label for="stri">Contrôleur</label><select id="stri" name="tri" required><option value="">— choisir —</option>${tris.map(t => `<option ${t === x.tri ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></div>
  <div><label for="srepl">Remplace</label><select id="srepl" name="repl"><option value="">Personne (renfort)</option>${inTds.map(t => `<option ${t === x.repl ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></div></div>
  <div class="fg">${timeField('ss', 'Début', x.s, true)}${timeField('se', 'Fin', x.e, true)}</div>
  <div><label for="swhy">Motif</label><input id="swhy" name="why" value="${esc(x.why || '')}" placeholder="ex. vol FONYY, malade…"></div>
  <p class="note">Compte uniquement dans le PV et les heures effectives, le TdS ne change pas. Si un collègue est remplacé, ses heures sur ce créneau lui sont retirées.</p>`, f => {
    if (!f.tri) return toast('Choisir le contrôleur'), false;
    if (!f.ss || !f.se || badTime(f.ss, f.se)) return toast('Heures invalides (HH:MM)'), false;
    if (f.repl && f.repl === f.tri) return toast('Un contrôleur ne peut pas se remplacer lui-même'), false;
    const n = { tri: f.tri, repl: f.repl || '', s: normT(f.ss), e: normT(f.se), why: f.why.trim() };
    d.sup ||= [];
    if (id) { log(d, 'sup', 'Remplacement modifié', JSON.stringify(x), JSON.stringify(n)); Object.assign(x, n); }
    else { n.id = 's' + Date.now().toString(36); d.sup.push(n); log(d, 'sup', 'Remplacement ajouté', '', JSON.stringify(n)); }
  }, id ? '<button type="button" class="danger" data-supdel="' + id + '">Supprimer</button>' : '');
}
document.addEventListener('click', e => { const b = e.target.closest('[data-supdel]'); if (!b) return; const d = day(); const x = (d.sup || []).find(y => y.id === b.dataset.supdel); if (!x) return; d.sup = d.sup.filter(y => y !== x); log(d, 'sup', 'Remplacement supprimé', JSON.stringify(x), ''); save(); const xb = document.querySelector('#dlg [data-x]'); if (xb) xb.click(); render(); });
function editATS(id) {
  if (locked()) return;
  const d = day(), r = C();
  if (r.empty) return toast('Saisir d\'abord le TDS du jour');
  const f = id ? (d.ats || []).find(x => x.id === id) : { type: 'ext', fact: 'deg' };
  setTimeout(() => { const pb = $('#prevbox'); if (pb) { pb.dataset.v = f.prev || ''; atsCalc(); } }, 0);
  modal(id ? 'Modifier la fiche ATS' : 'Nouvelle fiche — horaires ATS', `
  <label>Type</label><div class="seg" style="margin-bottom:10px"><label><input type="radio" name="type" value="ext" ${f.type === 'ext' ? 'checked' : ''}><span>Extension horaire</span></label><label><input type="radio" name="type" value="ouv" ${f.type === 'ouv' ? 'checked' : ''}><span>Ouverture anticipée</span></label></div>
  <div class="fg"><div><label for="vol">N° de vol</label><input id="vol" name="vol" value="${esc(f.vol)}" required autocapitalize="characters"></div></div>
  <div class="x-ext"><div class="fg"><div><label>Facteur limitant</label><div class="seg"><label><input type="radio" name="fact" value="dec" ${f.fact === 'dec' ? 'checked' : ''}><span>Décollage</span></label><label><input type="radio" name="fact" value="arr" ${f.fact === 'arr' ? 'checked' : ''}><span>Atterrissage</span></label><label><input type="radio" name="fact" value="deg" ${f.fact !== 'dec' && f.fact !== 'arr' ? 'checked' : ''}><span>Dégagement</span></label></div></div>${timeField('mvt', f.fact === 'dec' ? 'Heure du décollage' : 'Heure du posé', f.mvt)}</div>
  </div>
  <div class="x-ouv"><div class="fg">${timeField('open', 'Heure d\'ouverture ATS', f.open)}${timeField('prise', 'Prise de service (vide = 15 min avant)', f.prise)}<div><label for="motif">Motif</label><input id="motif" name="motif" value="${esc(f.motif)}"></div></div></div>
  <div id="prevbox" class="prevbox"></div>
  <div class="calc" id="atscalc"></div>`, x => {
    if (!x.vol) return toast('N° de vol requis'), false;
    if (badTime(x.mvt, x.open, x.prise)) return toast('Heure invalide (HH:MM)'), false;
    const n = x.type === 'ext' ? { type: 'ext', vol: x.vol.toUpperCase(), mvt: normT(x.mvt), fact: x.fact, by: f.by || S.user, prev: x.prev || '' } : { type: 'ouv', vol: x.vol.toUpperCase(), open: normT(x.open), prise: normT(x.prise), motif: x.motif, by: f.by || S.user, prev: x.prev || '' };
    if (n.type === 'ext' && !n.mvt) return toast('Heure du mouvement requise'), false;
    if (n.type === 'ouv' && !n.open) return toast('Heure d\'ouverture requise'), false;
    d.ats ||= [];
    const sum = o => o.type === 'ext' ? `${o.vol} ${o.fact} ${o.mvt}` : `${o.vol} ouv ${o.open} ${o.motif || ''}`;
    if (id) { log(d, 'fin', 'Fiche ATS modifiée', sum(f), sum(n)); Object.keys(f).forEach(k => k !== 'id' && delete f[k]); Object.assign(f, n); }
    else { n.id = uid(); d.ats.push(n); log(d, n.type === 'ext' ? 'fin' : 'prise', 'Fiche ATS créée', '', sum(n)); }
  }, id ? `<button type="button" data-del-ats="${id}">Supprimer</button>` : '');
  atsCalc();
}
function atsCalc() {
  const fm = $('#dlg'); if (!fm || !$('#atscalc')) return;
  { const lb = fm.querySelector('label[for=mvt]'), fc = fm.querySelector('input[name=fact]:checked'); if (lb && fc) lb.textContent = fc.value === 'dec' ? 'Heure du décollage' : fc.value === 'arr' ? 'Heure de l\'atterrissage' : 'Heure du posé'; }
  const r = C(), type = fm.type.value;
  fm.querySelectorAll('.x-ext').forEach(n => n.hidden = type !== 'ext');
  fm.querySelectorAll('.x-ouv').forEach(n => n.hidden = type !== 'ouv');
  { const pb = $('#prevbox'), tg = atsTarget(date, type), cur = (fm.querySelector('input[name=prev]:checked') || {}).value || pb.dataset.v || '';
    pb.innerHTML = tg && tg !== S.user ? `<label>${type === 'ouv' ? 'Ouverture anticipée' : 'Extension'} : ${tg} (${type === 'ouv' ? 'J1' : 'J2'}) est concerné. Prévenu ?</label><div class="seg"><label><input type="radio" name="prev" value="oui" ${cur === 'oui' ? 'checked' : ''}><span>Oui, prévenu</span></label><label><input type="radio" name="prev" value="non" ${cur !== 'oui' ? 'checked' : ''}><span>Pas encore</span></label></div>` : ''; }
  let txt = '';
  if (type === 'ext') {
    const m = P(fm.mvt.value);
    if (m == null) txt = `Fin ATS prévue au TDS : ${F(r.tdsEnd)}`;
    else { const mv = E.after(m, r.tdsStart), c = fm.fact.value === 'dec' || fm.fact.value === 'arr' ? mv + 15 : mv; txt = `Fermeture ATS = ${F(c)} (iso ${F(r.tdsEnd)}) · ${c > r.tdsEnd ? 'dépassement ' + D(c - r.tdsEnd) : 'pas de dépassement'}${fm.fact.value === 'dec' ? ' — décollage + 15 min' : fm.fact.value === 'arr' ? ' — atterrissage + 15 min' : ' — heure du posé'}`; }
  } else {
    const o = P(fm.open.value);
    txt = o == null ? `Ouverture prévue au TDS : ${F(r.tdsStart)}` : `Ouverture ATS = ${F(o)} (iso ${F(r.tdsStart)}) · ${o < r.tdsStart ? 'anticipation ' + D(r.tdsStart - o) : 'pas d\'anticipation'}`;
  }
  $('#atscalc').textContent = txt;
}
document.addEventListener('input', e => { if (e.target.closest('#dlg') && $('#atscalc')) atsCalc(); if (e.target.closest('#dlg') && $('#medcalc')) medCalc(); });
document.addEventListener('change', e => { if (e.target.closest('#dlg') && $('#atscalc')) atsCalc(); if (e.target.closest('#dlg') && $('#medcalc')) medCalc(); });
document.addEventListener('click', e => {
  const b = e.target.closest('[data-del-ats]'); if (!b) return;
  const d = day(), f = d.ats.find(x => x.id === b.dataset.delAts); log(d, f.type === 'ext' ? 'fin' : 'prise', 'Fiche ATS supprimée', f.vol, ''); d.ats = d.ats.filter(x => x !== f); save(); close(); render();
});

// =====================================================================
// MEDEVAC hors horaires ATS
// =====================================================================
function viewMED() {
  const d = day(), r = C();
  const list = (r.meds || []).slice().sort((a, b) => (a.briaMin ?? 1e9) - (b.briaMin ?? 1e9)).map(m => `<div class="card"><h3>MEDEVAC ${esc(m.ind || '?')}<button data-emed="${m.id}">Modifier</button></h3>
    <dl class="kv"><dt>Contrôleur rappelé</dt><dd>${m.ctrl ? triTag(m.ctrl) : '<span style="color:var(--warn)">à renseigner</span>'}</dd><dt>Appel BRIA</dt><dd>${F(m.briaMin)}</dd><dt>Infos transmises</dt><dd>${F(m.infoMin)}${m.infoMin != null ? ` · SSLIA niv. ${esc(m.sslia || '?')} · dern. inspection ${esc(m.lastInsp || '?')}` : ''}</dd><dt>TOT</dt><dd>${F(m.totMin)}</dd><dt>Fermeture ATS finale</dt><dd>${m.finMin == null ? 'en attente du TOT' : F(m.finMin) + (m.finMin >= 1440 ? ' (' + shortDate(E.addDays(date, 1)) + ')' : '')}</dd>
    <dt>Pause</dt><dd>${m.pause != null ? D(m.pause) + ` (${F(m.prevClose)}–${F(m.briaMin)})` : '—'}</dd><dt>Travail supplémentaire</dt><dd>${D(m.extra)}</dd></dl></div>`).join('');
  return `<div class="top"><h1>MEDEVAC hors horaires ATS</h1>${dateNav()}</div><p class="note" style="margin-top:-6px">Nuit du ${longDate(date)} au ${shortDate(E.addDays(date, 1))}. Saisie possible même si le PV est clôturé ; chaque étape est datée à sa date réelle.</p>
  ${r.empty ? '<div class="warn">Pas de TDS ce jour : la fermeture ATS initiale ne peut pas être calculée.</div>' : `<div class="kpis"><div class="kpi"><span>Fermeture ATS initiale</span><b>${F(r.closeInitial)}</b></div><div class="kpi y"><span>Fermeture ATS finale</span><b>${r.medPending ? 'en cours' : F(r.closeFinal)}</b></div></div>`}
  <div class="acts" style="margin-bottom:12px"><button class="pri" data-a="newmed">Nouveau MEDEVAC</button></div><div class="cards">${list || '<div class="empty">Aucun MEDEVAC cette nuit.</div>'}</div>`;
}
function lastInspTime() {
  const ins = (day().insp) || {}; const ts = ['ia', 'im'].map(k => ins[k] && ins[k].time).filter(Boolean);
  return ts.sort().pop() || '';
}
function editMED(id, focus) {
  const d = day(), r = C();
  if (r.empty) return toast('Saisir d\'abord le TDS du jour');
  const m = id ? (d.med || []).find(x => x.id === id) : { ind: 'RHL15', sslia: '1', ctrl: (typeof astreinte === 'function' && astreinte(date)) || '' };
  const ctrls = ((effTds() || {}).ctrls || []).map(c => c.tri).filter(Boolean);
  modal(id ? 'MEDEVAC ' + (m.ind || '') : 'Nouveau MEDEVAC', `
  <div class="fg"><div><label for="ind">Indicatif</label><input id="ind" name="ind" value="${esc(m.ind)}" placeholder="RHL15" required autocapitalize="characters"></div>
  <div><label for="ctrl">Contrôleur rappelé</label><select id="ctrl" name="ctrl" required><option value="">— choisir —</option>${ctrls.map(t => `<option ${t === m.ctrl ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></div></div>
  <div class="fg">${timeField('bria', '1. Appel du BRIA (fin de pause)', m.bria)}${timeField('info', '2. Infos transmises au pilote : dernière inspection de piste + niveau SSLIA', m.info)}</div>
  <div class="fg"><div><label for="sslia">Niveau SSLIA</label><select id="sslia" name="sslia"><option value="">—</option>${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => `<option ${String(n) === String(m.sslia) ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
  <div><label for="lastInsp">Heure dernière inspection de piste</label><input id="lastInsp" name="lastInsp" class="hm" inputmode="numeric" autocomplete="off" maxlength="5" value="${esc(m.lastInsp || lastInspTime())}" placeholder="HH:MM"></div></div>
  <div class="fg">${timeField('tot', '3. TOT (décollage réel)', m.tot)}<div><label for="stayed">Encore à la tour à l'appel du BRIA ?</label><select id="stayed" name="stayed"><option value="" ${m.stayed !== 'oui' ? 'selected' : ''}>Non : rentré puis rappelé (pause)</option><option value="oui" ${m.stayed === 'oui' ? 'selected' : ''}>Oui : resté à la tour, pas de pause</option></select></div></div>
  <div class="calc" id="medcalc"></div>`, f => {
    if (!f.ind) return toast('Indicatif requis'), false;
    if (!f.ctrl) return toast('Sélectionner le contrôleur rappelé'), false;
    if (!f.bria) return toast('Heure d\'appel du BRIA requise'), false;
    if (badTime(f.bria, f.info, f.tot, f.lastInsp)) return toast('Heure invalide (HH:MM)'), false;
    const n = { ind: f.ind.toUpperCase(), ctrl: f.ctrl, bria: normT(f.bria), info: normT(f.info), sslia: f.sslia, lastInsp: normT(f.lastInsp), tot: normT(f.tot), stayed: f.stayed || '' };
    d.med ||= [];
    if (id) { for (const k in n) log(d, 'med:' + id, k, m[k], n[k]); Object.assign(m, n); }
    else { n.id = uid(); d.med.push(n); log(d, 'med:' + n.id, 'Création', '', `${n.ind} ${n.ctrl} BRIA ${n.bria}`); }
  }, id ? `<button type="button" data-del-med="${id}">Supprimer</button>` : '');
  medCalc();
  const fx = { info: 'info', tot: 'tot', bria: 'bria' }[focus]; if (fx && $('#' + fx)) { const el = $('#' + fx); el.focus(); el.scrollIntoView({ block: 'center' }); }
}
function medCalc() {
  const fm = $('#dlg'), c = $('#medcalc'); if (!fm || !c) return;
  const r = C();
  const b = P(fm.bria.value), t = P(fm.tot.value), i = P(fm.info.value);
  if (b == null) { c.textContent = `Fermeture ATS initiale : ${F(r.closeInitial)}. Saisir l'heure d'appel du BRIA.`; return; }
  const bm = E.after(b, r.closeInitial), im = i == null ? null : E.after(i, bm), tm = t == null ? null : E.after(t, im ?? bm);
  c.textContent = tm == null ? `Reprise du travail à ${F(bm)} · fermeture finale calculée au TOT + 15 min` : `Fermeture ATS finale = ${F(tm + 15)}${tm + 15 >= 1440 ? ' (J+1)' : ''} · travail supplémentaire ${D(tm + 15 - bm)}`;
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-del-med]'); if (!b) return;
  const d = day(), m = d.med.find(x => x.id === b.dataset.delMed); log(d, 'pv', 'MEDEVAC supprimé', m.ind + ' BRIA ' + m.bria, ''); d.med = d.med.filter(x => x !== m); save(); close(); render();
});

// prendre l'heure de départ de la liste des vols comme TOT (choix du contrôleur, jamais automatique)
document.addEventListener('click', e => { const b = e.target.closest('[data-medtot]'); if (!b) return; e.stopPropagation();
  const [id, t] = b.dataset.medtot.split('|'), d = day(), m = (d.med || []).find(x => x.id === id); if (!m || !/^\d\d:\d\d$/.test(t)) return;
  log(d, 'med:' + id, 'tot', m.tot, t + ' (liste des vols)'); m.tot = t; save(); render(); toast('TOT ' + m.ind + ' : ' + t); });
// =====================================================================
// RÉGLAGES
// =====================================================================
// une fiche par contrôleur, repliée : on l'ouvre pour la modifier (plusieurs fiches peuvent être ouvertes à la fois)
const rOpen = new Set();
document.addEventListener('toggle', e => { const c = e.target; if (!c.classList || !c.classList.contains('rrow')) return; const t = c.querySelector('.r-tri').value; if (c.open) rOpen.add(t); else rOpen.delete(t); }, true);
function rosterRow(r, i) {
  return `<details class="card rrow" ${!r.tri || rOpen.has(r.tri) ? 'open' : ''}><summary class="prof"><span class="av" style="background:${esc(r.color || '#555')}">${esc(r.tri || '?')}</span><div><b>${esc([r.first, r.last].filter(Boolean).join(' ') || 'Nouveau contrôleur')}</b><div class="note">${esc(roleLabel(r.tri))}${r.tri === S.user ? ' · connecté' : ''}</div></div>${r.isp ? '<span class="chip">ISP</span>' : ''}<svg class="rchev" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></summary><div class="fg rfg">
  <div><label for="rt${i}">Trigramme</label><input id="rt${i}" class="r-tri" maxlength="3" value="${esc(r.tri)}" autocapitalize="characters"></div>
  <div><label for="rf${i}">Prénom</label><input id="rf${i}" class="r-first" value="${esc(r.first)}"></div>
  <div><label for="rl${i}">Nom</label><input id="rl${i}" class="r-last" value="${esc(r.last)}"></div>
  <div><label for="rm${i}">Matricule</label><input id="rm${i}" class="r-mat" inputmode="numeric" value="${esc(r.mat || '')}" placeholder="à saisir"></div>
  <div><label for="rc${i}">Couleur du badge</label><div class="row" style="gap:6px"><input id="rc${i}" class="r-col" type="color" value="${esc(r.color || '#555555')}" style="padding:2px;height:40px">${window.EyeDropper ? `<button type="button" class="pip" data-pip title="Pipette : prendre une couleur n'importe où sur l'écran" aria-label="Pipette">💧</button>` : ''}</div></div>
  <div><label for="rx${i}">Couleur du texte</label><div class="row" style="gap:6px"><input id="rx${i}" class="r-col r-txt" type="color" value="${esc(r.txt || '#ffffff')}" style="padding:2px;height:40px">${window.EyeDropper ? `<button type="button" class="pip" data-pip title="Pipette" aria-label="Pipette">💧</button>` : ''}</div></div>
  <div><label for="rn${i}">Rôle</label><select id="rn${i}" class="r-fn">${Object.entries(ROLES).map(([k, v]) => `<option value="${k}" ${k === (r.fn || 'ctrl') ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
  <div><label for="ro${i}">Vacations</label><select id="ro${i}" class="r-only"><option value="" ${!r.only ? 'selected' : ''}>Matin et après-midi</option><option value="AM" ${r.only === 'AM' ? 'selected' : ''}>Matin uniquement</option><option value="PM" ${r.only === 'PM' ? 'selected' : ''}>Après-midi uniquement</option></select></div>
  <div><label for="rg${i}">Préférence (génération)</label><select id="rg${i}" class="r-gpref"><option value="" ${!r.gpref ? 'selected' : ''}>Aucune</option><option value="proche" ${r.gpref === 'proche' ? 'selected' : ''}>Habite près : bouche les trous</option><option value="groupe" ${r.gpref === 'groupe' ? 'selected' : ''}>Jours regroupés (repos d'affilée)</option></select></div>
  <div><label class="chk" style="padding:9px 0"><input type="checkbox" class="r-isp" ${r.isp ? 'checked' : ''}> ISP (instructeur)</label></div>
  <div><label for="rw${i}">Congés (sem.)</label><input id="rw${i}" class="r-cw" inputmode="decimal" value="${esc(r.cw ?? '')}" placeholder="à saisir"></div>
  <div><label for="rr${i}">Reliquat (jours)</label><input id="rr${i}" class="r-rel" inputmode="numeric" value="${esc(r.rel ?? '')}" placeholder="0"></div>
</div><div class="acts"><button type="button" class="danger" data-delr>Retirer ce contrôleur</button></div></details>`;
}
function viewSet() {
  const can = isChef();
  return `<div class="top"><h1>Réglages</h1></div>
  <div class="box"><h2>Mon compte</h2><div class="fg"><div><label>Trigramme</label><div style="padding:9px 0">${S.user ? triTag(S.user) + ' ' + esc(nameOf(S.user)) : '—'}</div></div>
  <div><label>Rôle</label><div style="padding:9px 0"><b>${S.user ? esc(roleLabel(S.user)) : '—'}</b></div></div><div><label>E-mail</label><div style="padding:9px 0">${esc((window.ORCA && ORCA.email) || '—')}</div></div></div>
  <p class="note">Le trigramme et le rôle sont liés à ton compte ORCA (réglés par le chef CA). Le chef CA indiqué sur le TdS de la semaine reçoit aussi les droits de chef CA. Mot de passe et déconnexion : pastille de synchro en bas à droite.</p></div>
  ${can ? `<div class="box setb"><h2>Contrôleurs</h2><p class="note">Touche un nom pour ouvrir sa fiche. La couleur du trigramme est reprise partout : PV, vacations, TDS.</p><div class="vacs" id="rost">${S.roster.map((r, i) => rosterRow(r, i)).join('')}</div>
  <div class="acts" style="margin-top:8px"><button type="button" id="addr">+ Ajouter un contrôleur</button></div>
  <h2 style="margin-top:14px">Compléments d'inspection</h2><label for="comps">Un par ligne</label><textarea id="comps" rows="3">${esc(S.comps.join('\n'))}</textarea>
  <h2 style="margin-top:14px">Lieux des vols hors aérodrome</h2><label for="lieux">Un par ligne : code ; nom ; dans la CTR (oui, non ou ? pour demander)</label><textarea id="lieux" rows="6">${esc(S.lieux != null ? S.lieux : (typeof LIEUX0 !== 'undefined' && LIEUX0[OACI]) || '')}</textarea>
  <h2 style="margin-top:14px">Essais du lundi</h2><label for="lundi">Un par ligne</label><textarea id="lundi" rows="3">${esc(S.lundi.join('\n'))}</textarea>
  <div class="acts setsave"><button class="pri" id="saveset">Enregistrer les réglages</button></div></div>` : '<div class="box note">Les listes (contrôleurs, compléments, essais du lundi) sont réglées par le chef CA.</div>'}
  ${can ? extMailBox() : ''}
  <div class="box"><h2>Données</h2><p class="note">Les données sont gardées dans ce navigateur (utilisables hors ligne)${saveOk ? '' : ' (enregistrement actuellement impossible)'} et synchronisées avec la base ORCA dès qu'il y a du réseau : voir la pastille en bas de l'écran. L'export reste possible pour une sauvegarde.</p>
  <div class="acts"><button id="exp">Copier l'export</button><button id="imp">Importer…</button>${can && !window.ORCA ? '<button id="wipe">Tout effacer</button>' : ''}</div></div>`;
}
// pipette (Chrome / Edge) : prendre une couleur n'importe où sur l'écran
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-pip]'); if (!b || !window.EyeDropper) return;
  try { const r = await new EyeDropper().open(), i = b.closest('.row').querySelector('input[type=color]'); i.value = r.sRGBHex; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); }
  catch (err) { if (err && err.name !== 'AbortError') toast('Pipette indisponible dans cet affichage : ouvre la version hors ligne dans Chrome ou Edge'); }
});
// couleur : enregistrée tout de suite (chef CA et intérimaire uniquement)
document.addEventListener('change', e => {
  if (!e.target.classList || !e.target.classList.contains('r-col')) return;
  if (!isChef()) return toast('Réservé au chef CA');
  const tri = e.target.closest('.rrow').querySelector('.r-tri').value.trim().toUpperCase(), r = S.roster.find(x => x.tri === tri);
  if (r) { if (e.target.classList.contains('r-txt')) r.txt = e.target.value; else r.color = e.target.value; save(); toast(`Couleur de ${tri} enregistrée`); render(); }
});
document.addEventListener('input', e => {
  const c = e.target.closest('.rrow'); if (!c) return;
  const av = c.querySelector('.av'); av.style.background = c.querySelector('.r-col:not(.r-txt)').value; av.style.color = c.querySelector('.r-txt').value; av.textContent = c.querySelector('.r-tri').value.toUpperCase() || '?';
  c.querySelector('.prof b').textContent = [c.querySelector('.r-first').value, c.querySelector('.r-last').value].filter(Boolean).join(' ') || 'Nouveau contrôleur';
});
document.addEventListener('change', e => {
  if (e.target.id === 'setuser') { S.user = e.target.value; save(); render(); }
});
document.addEventListener('click', async e => {
  const id = e.target.id;
  if (id === 'saveset') {
    const lines = v => v.split('\n').map(x => x.trim()).filter(Boolean);
    const rs = [...document.querySelectorAll('.rrow')].map(c => ({ tri: c.querySelector('.r-tri').value.trim().toUpperCase(), first: c.querySelector('.r-first').value.trim(), last: c.querySelector('.r-last').value.trim(), mat: (c.querySelector('.r-mat') || { value: '' }).value.trim(), color: c.querySelector('.r-col:not(.r-txt)').value, txt: c.querySelector('.r-txt').value, fn: c.querySelector('.r-fn').value, only: c.querySelector('.r-only').value, gpref: c.querySelector('.r-gpref').value, isp: c.querySelector('.r-isp').checked, cw: c.querySelector('.r-cw').value.trim().replace(',', '.'), rel: c.querySelector('.r-rel').value.trim() })).filter(r => r.tri);
    if (rs.some(r => !/^[A-Z]{3}$/.test(r.tri))) return toast('Trigramme : 3 lettres');
    if (new Set(rs.map(r => r.tri)).size !== rs.length) return toast('Trigramme en double');
    S.roster = rs;
    S.comps = lines($('#comps').value); S.lundi = lines($('#lundi').value); if ($('#lieux')) S.lieux = lines($('#lieux').value).join('\n');
    save(); toast('Réglages enregistrés'); render();
  }
  if (id === 'addr') { $('#rost').insertAdjacentHTML('beforeend', rosterRow({ tri: '', first: '', last: '', color: COLORS[S.roster.length % COLORS.length] }, 'n' + uid())); }
  if (e.target.closest('[data-delr]')) e.target.closest('.rrow').remove();
  if (id === 'exp') { try { await navigator.clipboard.writeText(JSON.stringify(S)); toast('Export copié dans le presse-papiers'); } catch (err) { modal('Export', `<textarea rows="10" readonly>${esc(JSON.stringify(S))}</textarea>`, null); } }
  if (id === 'imp') modal('Importer des données', '<label for="impt">Coller l\'export ici (remplace toutes les données de ce navigateur)</label><textarea id="impt" name="impt" rows="8"></textarea>', f => {
    try { const o = JSON.parse(f.impt); if (!o || !o.days) throw 0; S = Object.assign(blank(), o); } catch (err) { toast('Export invalide'); return false; }
  });
  if (id === 'wipe') modal('Tout effacer ?', '<p>Toutes les données de ce navigateur seront supprimées. Fais un export avant si besoin.</p>', () => { S = blank(); });
});



// réponse aux notifications d'extension d'horaires : modèle propre à l'aérodrome (chef CA, intérim, administrateur)
function extMailBox() {
  const m = extMail(), f = (k, l, h) => `<div><label for="xm_${k}">${l}</label><input id="xm_${k}" value="${esc(m[k])}">${h ? `<p class="note" style="margin:2px 0 0">${h}</p>` : ''}</div>`;
  return `<div class="box"><h2>Réponse aux notifications d'extension</h2><p class="note">Texte proposé quand une notification d'extension d'horaires est importée (${esc(SITE.nom)} seulement). Le contrôleur peut encore le modifier avant de le copier.</p>
  <div class="fg" style="grid-template-columns:1fr">${f('debut', 'Formule d\'appel')}${f('accord', 'Accord', '{vols} devient « le vol suivant : » ou « les vols suivants : », puis les lignes des vols')}${f('heure', 'Heure de fin', '{heure} devient l\'heure de fin du service ATS, par exemple 20h45')}${f('refus', 'Refus', '{vols} comme pour l\'accord')}${f('fin', 'Formule de fin')}</div>
  <div class="acts" style="margin-top:10px"><button type="button" class="pri" id="saveextmail">Enregistrer le modèle</button><button type="button" id="resetextmail">Revenir au texte d'origine</button></div></div>`;
}
document.addEventListener('click', e => {
  if (e.target.id !== 'saveextmail' && e.target.id !== 'resetextmail') return;
  if (!isChef()) return toast('Réservé au chef CA, à l\'intérim et à l\'administrateur');
  if (e.target.id === 'resetextmail') { delete S.extMail; save(); render(); return toast('Modèle d\'origine rétabli'); }
  const v = k => (document.getElementById('xm_' + k) || {}).value || '';
  const n = { debut: v('debut'), accord: v('accord'), heure: v('heure'), refus: v('refus'), fin: v('fin') };
  if (!n.accord.includes('{vols}') || !n.refus.includes('{vols}')) return toast('Garde {vols} dans l\'accord et dans le refus');
  if (!n.heure.includes('{heure}')) return toast('Garde {heure} dans la phrase de fin');
  S.extMail = n; save(); render(); toast('Modèle de réponse enregistré');
});
// =====================================================================
// RÈGLES (NDS_DCA 2025-100) — contrôle d'un jour de TDS
// =====================================================================
const docMods = dc => { let n = 0; for (let i = 0; i < dc.weeks.length * 7; i++) { const x = S.days[E.addDays(dc.from, i)]; if (x && x.tds) n++; } return n; };
function absentOn(tri, dt) {
  const why = [];
  // prévisions des absences (congés, off, stages hors site, bureau, intérim) : source commune avec le calendrier
  if (typeof prevAll === 'function') for (const p of prevAll()) if (p.who === tri && p.from <= dt && p.to >= dt && ['conge', 'mission_hors', 'bureau', 'interim'].includes(p.cat)) why.push(`${PCAT[p.cat].l}${p.note && p.cat !== 'conge' ? ' (' + p.note + ')' : ''}${p.status === 'valide' ? '' : ' · ' + (PST[p.status] || '').toLowerCase()}`);
  for (const ev of TD.events || []) if (ev.who.includes(tri) && ev.from <= dt && ev.to >= dt && !ev.onsite) why.push(ev.label);
  const t = tdsFor(dt);
  if (t && t.week.absents.includes(tri) && !why.length) why.push('absent (colonne Absents du TdS)');
  if (t && t.week.bureau.includes(tri)) why.push('bureau');
  return [...new Set(why)];
}
const ctrlsWith = (dt, map) => { const et = effTds(dt); if (!et) return null; return et.ctrls.map(c => Object.assign({}, c, { tri: map && map[c.tri] ? map[c.tri] : c.tri })); };
// tds : liste de contrôleurs proposée pour dt (sinon TDS en vigueur)
const MIN_REPOS = 11 * 60, MAX_CONSEC = 5, MAX_VAC7 = 44 * 60, MAX_EFF7 = 48 * 60; // arrêté du 08/07/2024, art. 25
// sur 7 jours glissants : durée des vacations (prise à fin, pauses comprises, hors forfait relève) ≤ 44 h ; travail effectif (pauses et forfait relève compris) ≤ 48 h
const worked = c => c.segs.reduce((t, s) => t + P(s.e) - P(s.s), 0);   // heures tenues au TDS, pauses exclues (affichage des semaines)
const vacLen = c => { const ss = c.segs.map(s => [P(s.s), P(s.e)]); return Math.max(...ss.map(s => s[1])) - Math.min(...ss.map(s => s[0])); };
function checkDay(dt, ctrls, plan) {
  const out = [], add = (ok, msg, info) => out.push({ ok, msg, info });
  const look = d => (plan && plan[d]) || ctrlsWith(d);
  ctrls = ctrls || look(dt);
  if (!ctrls) return [{ ok: false, msg: 'Aucun TDS pour ce jour' }];
  const tris = ctrls.map(c => c.tri).filter(Boolean);
  add(tris.length >= 2 && new Set(tris).size === tris.length, `Besoin en capacité : 2 contrôleurs distincts (${tris.join(' / ') || '—'}) · NDS §2.6`);
  for (const tri of new Set(tris)) { const w = absentOn(tri, dt); add(!w.length, w.length ? `${tri} n'est pas disponible : ${w.join(', ')}` : `${tri} disponible ce jour`);
    for (const ev of TD.events || []) if (ev.onsite && ev.who.includes(tri) && ev.from <= dt && ev.to >= dt) add(true, `${tri} : ${ev.label} (formation sur place, compatible avec la vacation)`, true); }
  for (const c of ctrls) {
    const segs = c.segs.map(s => [P(s.s), P(s.e)]).sort((x, y) => x[0] - y[0]);
    const maxT = Math.max(...segs.map(s => s[1] - s[0]));
    add(maxT <= 360, `${c.tri} : tenue de poste maximale ${D(maxT)} (≤ 6 h) · NDS §2.10`);
    for (let i = 1; i < segs.length; i++) { const p = segs[i][0] - segs[i - 1][1]; add(p >= 30, `${c.tri} : pause de ${D(p)} (≥ 30 min) · NDS §2.10`); }
  }
  // butées fatigue : repos entre deux vacations et nombre de vacations consécutives
  const span = c => [Math.min(...c.segs.map(s => P(s.s))), Math.max(...c.segs.map(s => P(s.e)))];
  for (const c of ctrls) {
    if (!c.tri) continue;
    const [st, en] = span(c);
    const pv = (look(E.addDays(dt, -1)) || []).find(x => x.tri === c.tri), nx = (look(E.addDays(dt, 1)) || []).find(x => x.tri === c.tri);
    if (pv) { const r = 1440 - span(pv)[1] + st; add(r >= MIN_REPOS, `${c.tri} : repos de ${D(r)} depuis la vacation de la veille (11 h minimum${r < MIN_REPOS ? ', PM puis AM le lendemain' : ''}) · arrêté 08/07/2024 art. 25`); }
    if (nx) { const r = 1440 - en + span(nx)[0]; add(r >= MIN_REPOS, `${c.tri} : repos de ${D(r)} avant la vacation du lendemain (11 h minimum${r < MIN_REPOS ? ', PM puis AM le lendemain' : ''}) · arrêté 08/07/2024 art. 25`); }
    let n = 1; for (let k = 1; k < 10 && (look(E.addDays(dt, -k)) || []).some(x => x.tri === c.tri); k++) n++; for (let k = 1; k < 10 && (look(E.addDays(dt, k)) || []).some(x => x.tri === c.tri); k++) n++;
    add(n <= MAX_CONSEC, `${c.tri} : ${n} jour(s) de travail consécutif(s) (${MAX_CONSEC} maximum) · arrêté 08/07/2024 art. 25`);
    // 7 jours glissants : 44 h de vacations, 48 h de travail effectif (forfait relève de 15 min en début et en fin de journée)
    let wv = 0, we = 0;
    for (let s = -6; s <= 0; s++) { let tv = 0, te = 0; for (let k = s; k < s + 7; k++) { const x = (k === 0 ? ctrls : (look(E.addDays(dt, k)) || [])).find(y => y.tri === c.tri); if (x) { const l = vacLen(x); tv += l; te += l + 15; } } wv = Math.max(wv, tv); we = Math.max(we, te); }
    add(wv <= MAX_VAC7, `${c.tri} : ${D(wv)} de vacations sur 7 jours glissants (44 h maximum) · arrêté 08/07/2024 art. 25`);
    add(we <= MAX_EFF7, `${c.tri} : ${D(we)} de travail effectif sur 7 jours glissants, relève comprise (48 h maximum) · arrêté 08/07/2024 art. 25`);
    // repos hebdomadaire : 2 jours consécutifs sans vacation dans la semaine civile (pas de vacation de nuit)
    { const mon = mondayOf(dt); let best = 0, run = 0; for (let k = 0; k < 7; k++) { const d2 = E.addDays(mon, k); const w = (d2 === dt ? ctrls : (look(d2) || [])).some(y => y.tri === c.tri); run = w ? 0 : run + 1; best = Math.max(best, run); }
      add(best >= 2, `${c.tri} : ${best >= 2 ? 'au moins 2 jours de repos consécutifs' : 'pas de 2 jours de repos consécutifs'} dans la semaine du ${shortDate(mon)} · arrêté 08/07/2024 art. 25`); }
    // au plus une période de service sur deux sur le cycle de 28 jours
    const cy = cycleOf(dt); let nv = 0; for (let k = 0; k < 28; k++) { const d2 = E.addDays(cy.start, k); if ((d2 === dt ? ctrls : (look(d2) || [])).some(y => y.tri === c.tri)) nv++; }
    add(nv <= 14, `${c.tri} : ${nv} vacations sur le cycle ${cy.n} (14 maximum, une période sur deux) · arrêté 08/07/2024 art. 24`);
  }
  return out;
}
// ratio de pause hebdomadaire ≥ 13 % (hors forfait relève) pour un contrôleur, avec des jours modifiés
function weekRatio(tri, dt, override) {
  const mon = mondayOf(dt); let vac = 0, pau = 0;
  for (let i = 0; i < 7; i++) {
    const d0 = E.addDays(mon, i), cs = (override && override[d0]) || ctrlsWith(d0);
    const c = cs && cs.find(x => x.tri === tri); if (!c) continue;
    const segs = c.segs.map(s => [P(s.s), P(s.e)]);
    const span = Math.max(...segs.map(s => s[1])) - Math.min(...segs.map(s => s[0]));
    vac += span; pau += span - segs.reduce((t, s) => t + s[1] - s[0], 0);
  }
  return vac ? pau / vac : null;
}
const ruleList = rs => `<ul class="rules">${rs.map(r => `<li class="${r.info ? 'i' : r.ok ? 'ok' : 'ko'}">${r.info ? 'ℹ' : r.ok ? '✓' : '✗'} ${esc(r.msg)}</li>`).join('')}</ul>`;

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

// =====================================================================
// GESTION DU TDS (chef CA)
// =====================================================================
function viewGES() {
  if (!isChef()) return `<div class="top"><h1>Gestion du TdS</h1></div><div class="empty">Réservé au chef CA et au chef CA par intérim.</div>`;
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
  const gs = auditGroups(is), conf = '';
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
// =====================================================================
// PRÉVISIONS DES ABSENCES (préparation des prochains TdS)
// =====================================================================
const PCAT = {
  conge: { l: 'Congés', s: 'Congés', c: '#FFF3A3', b: '#E3B800', t: '#4a3d00' }, off: { l: 'Off demandé', s: 'Off', c: '#EBD3C0', b: '#8B4513', t: '#3f1d06' },
  mission_hors: { l: 'Mission ' + horsSite, s: 'Mission', c: '#D6F3FF', b: '#1E9BD7', t: '#0b3a52' }, mission_bora: { l: 'Mission ' + surSite, s: 'Mission ' + SITE.court, c: '#DDF2D1', b: '#4E9A2A', t: '#1f3d10' },
  bureau: { l: 'Bureau', c: '#E6EAF0', b: '#5B6B80', t: '#2b3442' }, interim: { l: 'Intérim chef CA', c: '#FBE3F0', b: '#C42A7A', t: '#5c1238' },
  ferie: { l: 'Jour férié', s: 'Férié', c: '#FDE3E1', b: '#D93A2B', t: '#6b1a12' }, pas_conge: { l: 'Pas de congés', c: '#F2F2F2', b: '#999', t: '#333' },
  evt: { l: 'Événement', c: '#ffffff', b: '#2e7d32', t: '#1f6b25' }
};
S.prevAdds ||= []; S.prevSt ||= {};
// statuts : prevu (intention posée) → a_revoir (le chef demande de retirer/modifier) | officielle (demande faite sur le site interne) → valide (chef CA)
const PST = { prevu: 'Intention posée', a_revoir: 'À revoir (chef CA)', officielle: 'Demande officielle faite', valide: 'Validé', annule: 'Retiré' };
const prevAll = () => (TD.prev || []).map((p, i) => Object.assign({ id: 'x' + i, status: /valid/i.test(p.note) || (tdsFor(p.from) && tdsFor(p.to)) ? 'valide' : 'prevu', src: 'xlsx', at: '' }, p, S.prevSt['x' + i] || {}))
  .concat(S.prevAdds.map(p => Object.assign({}, p, S.prevSt[p.id] || {}))).filter(p => !formLinked().has(p.id)).concat(formPrev()).filter(p => p.status !== 'annule');
const setPrev = (id, patch) => { S.prevSt[id] = Object.assign({}, S.prevSt[id] || {}, patch, { hist: ((S.prevSt[id] || {}).hist || []).concat([{ at: stamp(), by: S.user, what: patch.status }]) }); save(); };
const prevOn = (tri, dt) => prevAll().filter(p => p.who === tri && p.from <= dt && p.to >= dt);
// cycles de 28 jours (NDS annexe 2) : 1/27 commence le 28/12/2026
function cycleOf(dt) { const n = Math.floor(daysBetween('2026-12-28', dt) / 28); const start = E.addDays('2026-12-28', n * 28); const lab = n >= 0 ? `${(n % 13) + 1}/${27 + Math.floor(n / 13)}` : `${14 + n}/26`; return { n: lab, start, end: E.addDays(start, 27), dl: E.addDays(start, -35), pub: E.addDays(start, -30) }; }
let pMonth = null;
let reqPrefill = null;
let pTab = 'cal', cMode = 'planning', cRef = null, selA = null, selB = null, selWho = null;
const STEPS = ['prevu', 'officielle', 'valide'];
function viewPREV() {
  const chef = isChef();
  const tabs = [['cal', 'Calendrier'], ['mes', 'Mes congés'], chef ? ['file', "File d'attente"] : null, chef ? ['grille', 'Grille'] : null].filter(Boolean);
  if (!tabs.some(t => t[0] === pTab)) pTab = 'cal';
  const nFile = prevAll().filter(p => (p.cat === 'conge' || p.cat === 'off') && (p.status === 'officielle' || (p.status === 'prevu' && p.at))).length;
  const head = `<div class="top"><h1>Prévisions des absences</h1></div>
  <div class="tdsbar"><div class="tabs" role="tablist">${tabs.map(([k, l]) => `<button role="tab" aria-selected="${pTab === k}" data-ptab="${k}">${l}${k === 'file' && nFile ? ` <span class="tag">${nFile}</span>` : ''}</button>`).join('')}</div><span class="note">${MAX_ABS} absents maximum par jour, tous motifs confondus · premier arrivé, premier servi</span></div>`;
  let body = '';
  if (pTab === 'cal') body = calView();
  else if (pTab === 'mes') body = mesView();
  else if (pTab === 'file') body = fileView();
  else body = cyclesHTML() + prevGrid();
  return head + body;
}
function cyclesHTML() {
  const today = todayISO(), cy = cycleOf(today), nx = [1, 2, 3].map(k => cycleOf(E.addDays(cy.start, 28 * k)));
  return `<div class="cycles">${nx.map(c => { const late = today > c.dl; return `<div class="cyc${late ? ' late' : ''}"><b>Cycle ${c.n}</b> · ${shortDate(c.start)} → ${shortDate(c.end)}<br><span>Dépôt avant le <b>${shortDate(c.dl)}</b> (J-35)${late ? ' · délai dépassé' : ''}</span><br><span class="note">TdS publié le ${shortDate(c.pub)} (J-30)</span></div>`; }).join('')}</div>`;
}



// ---- Bilan de la période affichée (année, mois, semaine)
function congeIn(tri, from, to) { const s = new Set(); for (const p of prevAll()) if (p.who === tri && p.cat === 'conge' && p.status !== 'refuse' && p.from <= to && p.to >= from) for (let dt = p.from < from ? from : p.from; dt <= (p.to > to ? to : p.to); dt = E.addDays(dt, 1)) s.add(dt); return s.size; }
function bilan(from, to, label) {
  const today = todayISO(), y = +from.slice(0, 4);
  let f2 = 0, f1 = 0, f0 = 0, fx = 0, lk = 0;
  for (let dt = from < today ? today : from; dt <= to; dt = E.addDays(dt, 1)) { if (tdsFor(dt)) { lk++; continue; } const f = MAX_ABS - absentsOn(dt).length; if (f >= 2) f2++; else if (f === 1) f1++; else if (f === 0) f0++; else fx++; }
  const rows = S.roster.filter(r => inF(r.tri)).map(r => {
    const inP = congeIn(r.tri, from, to), yr = congeDays(r.tri, y), cw = parseFloat(r.cw), tot = cw > 0 ? Math.round(cw * 7) + (parseInt(r.rel) || 0) : null;
    return `<tr class="${r.tri === S.user ? 'me' : ''}"><td>${triTag(r.tri)}</td><td class="n">${inP} / ${daysBetween(from, to) + 1} j</td><td><div class="hbar"><i style="width:${tot ? Math.min(100, yr / tot * 100).toFixed(1) : 0}%;background:${color(r.tri)}"></i></div></td><td class="n">${yr}${tot ? ' / ' + tot : ''} j</td><td class="n ${tot && yr > tot ? 'ko' : ''}">${tot ? (yr > tot ? '+' + (yr - tot) + ' j' : (tot - yr) + ' j') : 'à renseigner'}</td></tr>`;
  }).join('');
  const nd = f2 + f1 + f0 + fx;
  return `<div class="box bilan"><h2>Bilan · ${esc(label)}</h2>
  ${nd || lk ? `<div class="bsum">${nd ? `<span><i class="f2"></i><b>${f2}</b> j à 2 places</span><span><i class="f1"></i><b>${f1}</b> j à 1 place</span><span><i class="f0g"></i><b>${f0}</b> j complets</span>${fx ? `<span><i class="fxr"></i><b>${fx}</b> j en dépassement</span>` : ''}` : ''}${lk ? `<span><i class="lk"></i><b>${lk}</b> j déjà au TdS validé</span>` : ''}<span class="note">(jours à venir de la période)</span></div>` : ''}
  <div class="scroll"><table class="btab"><thead><tr><th></th><th>Congés posés / jours de la période</th><th colspan="2">Congés ${y} posés / droits</th><th>Reste à poser</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
}

// ---- Planning : une ligne par contrôleur + ligne « places libres » (vue par défaut)
function planning(ym, today) {
  const [y, m] = ym.split('-').map(Number), nd = new Date(y, m, 0).getDate(), first = `${ym}-01`, last = `${ym}-${pad(nd)}`;
  const days = Array.from({ length: nd }, (_, i) => `${ym}-${pad(i + 1)}`);
  const lo = selA && selB ? (selA < selB ? selA : selB) : selA, hi = selA && selB ? (selA < selB ? selB : selA) : selA;
  const cols = `grid-template-columns:var(--plab,120px) repeat(${nd},minmax(24px,1fr))`;
  const head = `<div class="plrow plhead" style="${cols}"><div></div>${days.map(dt => { const wd = dow(dt); return `<div class="plh${[0, 6].includes(wd) ? ' we' : ''}${dt === today ? ' td' : ''}${dt < today ? ' past' : ''}"><span>${'DLMMJVS'[wd]}</span>${+dt.slice(8)}</div>`; }).join('')}</div>`;
  const free = `<div class="plrow plfree" style="${cols}"><div class="pllab"><b>Places libres</b><span class="note">${MAX_ABS} absents max.</span></div>${days.map(dt => {
    const n = absentsOn(dt).length, f = MAX_ABS - n, past = dt < today, locked = !!tdsFor(dt);
    const cls = past ? 'past' : locked ? 'lock' : f < 0 ? 'fx' : f === 0 ? 'f0' : f === 1 ? 'f1' : 'f2';
    const tip = past ? 'Passé' : locked ? 'TdS validé : passer par un remplacement ou un switch' : `${n} absent(s)${n ? ' : ' + absentsOn(dt).join(', ') : ''} · ${Math.max(0, f)} place(s) libre(s)`;
    return `<div class="plf ${cls}${lo && dt >= lo && dt <= hi ? ' insel' : ''}" title="${esc(tip)}">${past || locked ? '' : f < 0 ? '!' : f === 0 ? '–' : f}</div>`; }).join('')}</div>`;
  const order = S.user ? [S.user].concat(S.roster.map(r => r.tri).filter(t => t !== S.user)) : S.roster.map(r => r.tri);
  const rows = order.filter(inF).map(tri => {
    const mine = tri === S.user;
    const bars = prevAll().filter(p => p.who === tri && p.to >= first && p.from <= last && p.cat !== 'pas_conge').map(p => {
      const s = Math.max(1, +(p.from < first ? 1 : +p.from.slice(8))), e = p.to > last ? nd : +p.to.slice(8);
      const lbl = p.cat === 'conge' || p.cat === 'off' ? PCAT[p.cat].s : (p.note || PCAT[p.cat].s || PCAT[p.cat].l);
      return `<div class="plbar${p.to < today ? ' past' : ''}${p.status !== 'valide' && p.cat === 'conge' ? ' dem' : ''}${p.status === 'a_revoir' ? ' rev' : ''}" data-pbar="${p.id}" role="button" style="grid-column:${s + 1}/${e + 2};${chipStyle(p)}" title="${esc(evLabel(p))} · ${shortDate(p.from)} → ${shortDate(p.to)} · ${esc(PST[p.status] || '')}">${esc(lbl)}</div>`;
    }).join('');
    const cells = days.map((dt, i) => `<div class="plc${[0, 6].includes(dow(dt)) ? ' we' : ''}${dt < today ? ' past' : ''}${tri === (selWho || S.user) && lo && dt >= lo && dt <= hi ? ' insel' : ''}" style="grid-column:${i + 2}" ${(mine || isChef()) && dt >= today ? `data-sel="${dt}" data-who="${tri}"` : ''}></div>`).join('');
    return `<div class="plrow plp${mine ? ' me' : ''}" style="${cols}"><div class="pllab">${triTag(tri)}<span class="note">${mine ? 'Moi' : esc(nameOf(tri).split(' ')[0] || '')}</span></div>${cells}${bars}</div>`;
  }).join('');
  return `<div class="scroll" data-defil="abs${ym}"><div class="plan">${head}${free}${rows}</div></div>
  <div class="pleg2" style="margin:8px 0"><span><i class="f2"></i>2 places libres</span><span><i class="f1"></i>1 place</span><span><i class="f0g"></i>complet</span><span><i class="lk"></i>TdS validé (switch)</span>${S.user ? '<span class="note">Touche ta ligne pour poser : 1er jour puis dernier jour.</span>' : ''}</div>`;
}

// ---- Calendrier façon iPhone : vues Année / Mois / Semaine
const pTri = t => `<b class="ptri" style="background:${color(t)}">${esc(t)}</b>`;
const evLabel = p => `${p.who} · ${PCAT[p.cat] ? PCAT[p.cat].l : p.cat}${p.note && p.cat !== 'conge' ? ' · ' + p.note : ''}`;
const chipStyle = p => { const k = PCAT[p.cat] || PCAT.pas_conge; return p.cat === 'evt' ? 'background-color:#fff;color:#1f6b25;box-shadow:inset 0 0 0 1.5px #2e7d32' : `background-color:${k.c};color:${k.t};box-shadow:inset 3px 0 0 ${k.b}`; };
const visible = p => inF(p.who);
function calView() {
  const today = todayISO(); cRef ||= today; if (!['planning', 'annee'].includes(cMode)) cMode = 'planning';
  const modes = `<div class="tabs">${[['planning', 'Planning'], ['annee', 'Année']].map(([k, l]) => `<button aria-selected="${cMode === k}" data-cmode="${k}">${l}</button>`).join('')}</div>`;
  const [y, m] = cRef.split('-').map(Number);
  const title = cMode === 'annee' ? y : (cMode === 'mois' || cMode === 'planning') ? new Date(y, m - 1, 1).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }) : `Semaine du ${shortDate(mondayOf(cRef))} au ${shortDate(E.addDays(mondayOf(cRef), 6))}`;
  const nav = `<div class="calnav"><button data-cnav="-1" aria-label="Précédent">◀</button><b class="${cMode === 'mois' || cMode === 'planning' ? 'cap' : ''}">${title}</b><button data-cnav="1" aria-label="Suivant">▶</button><button data-cnav="0">Aujourd'hui</button></div>`;
  const focus = `<div class="chips">${S.roster.map(r => `<button class="fchip${tdsFocus.includes(r.tri) ? ' on' : ''}" data-focus="${esc(r.tri)}" style="--c:${esc(r.color || color(r.tri))}"><span class="dot"></span>${esc(r.tri)}</button>`).join('')}${tdsFocus.length ? '<button class="fchip" data-focus="">Tous</button>' : ''}</div>`;
  let body = cMode === 'planning' ? planning(cRef.slice(0, 7), today) : cMode === 'annee' ? yearCal(y, today) : cMode === 'mois' ? monthBig(cRef.slice(0, 7), today) : weekCal(mondayOf(cRef), today);
  const leg = `<div class="pleg">${Object.entries(PCAT).filter(([k]) => k !== 'pas_conge' && prevAll().some(p => p.cat === k && visible(p) && p.from <= cRef.slice(0, 7) + '-31' && p.to >= cRef.slice(0, 7) + '-01')).map(([k, v]) => `<span><i style="${chipStyle({ cat: k })}"></i>${v.l}</span>`).join('')}<span><i class="hat"></i>Intention non validée</span></div>`;
  let bar = '';
  if (selA) {
    const lo = selB ? (selA < selB ? selA : selB) : selA, hi = selB ? (selA < selB ? selB : selA) : selA, n = daysBetween(lo, hi) + 1;
    const ov = S.user ? overDays({ who: selWho || S.user, from: lo, to: hi }) : [];
    bar = `<div class="selbar"><div><b>${shortDate(lo)}${hi !== lo ? ' → ' + shortDate(hi) : ''}</b> · ${n} jour${n > 1 ? 's' : ''}${selB ? '' : ' <span class="note">· touche une 2e date pour une période</span>'}${ov.length ? `<div class="warn" style="margin:6px 0 0">Déjà ${MAX_ABS} absents ${ov.length} jour(s) : ${ov.slice(0, 4).map(shortDate).join(', ')}${ov.length > 4 ? '…' : ''}</div>` : ''}</div><div class="acts"><button data-pose="conge" class="pri">Intention de congés</button><button data-pose="off">Off demandé</button><button data-pose="x">Annuler</button></div></div>`;
  }
  const [py, pm] = cRef.split('-').map(Number);
  const per = cMode === 'annee' ? [`${py}-01-01`, `${py}-12-31`, `année ${py}`] : cMode === 'semaine' ? [mondayOf(cRef), E.addDays(mondayOf(cRef), 6), `semaine du ${shortDate(mondayOf(cRef))} au ${shortDate(E.addDays(mondayOf(cRef), 6))}`] : [`${cRef.slice(0, 7)}-01`, `${cRef.slice(0, 7)}-${pad(new Date(py, pm, 0).getDate())}`, new Date(py, pm - 1, 1).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })];
  return `<div class="tdsbar">${modes}${nav}</div><div style="margin-bottom:10px">${focus}</div><div class="box plcard">${body}${cMode === 'planning' ? leg : ''}</div>${bar}${bilan(per[0], per[1], per[2])}`;
}
function freeDot(dt) { const n = absentsOn(dt).length, f = MAX_ABS - n; return `<span class="fdot ${f < 0 ? 'fx' : f === 0 ? 'f0' : f === 1 ? 'f1' : 'f2'}" title="${f < 0 ? 'Dépassement : ' : ''}${n} absent(s)${n ? ' : ' + esc(absentsOn(dt).join(', ')) : ''} · ${Math.max(0, f)} place(s) libre(s)">${f < 0 ? '!' : f === 0 ? 'complet' : f}</span>`; }
function monthBig(ym, today) {
  const [y, m] = ym.split('-').map(Number), nd = new Date(y, m, 0).getDate(), off = (dow(ym + '-01') + 6) % 7;
  const lo = selA && selB ? (selA < selB ? selA : selB) : selA, hi = selA && selB ? (selA < selB ? selB : selA) : selA;
  let cells = '';
  for (let i = 0; i < off; i++) cells += '<div class="mc out"></div>';
  for (let d = 1; d <= nd; d++) {
    const dt = `${ym}-${pad(d)}`, evs = prevAll().filter(p => p.from <= dt && p.to >= dt && visible(p) && p.cat !== 'pas_conge');
    const past = dt < today, insel = lo && dt >= lo && dt <= hi, we = [0, 6].includes(dow(dt));
    cells += `<div class="mc${past ? ' past' : ''}${insel ? ' insel' : ''}${dt === today ? ' today' : ''}${we ? ' we' : ''}" ${past ? '' : `data-sel="${dt}"`} role="button" tabindex="${past ? -1 : 0}"><div class="mch"><span class="dn2">${d}</span>${past ? '' : freeDot(dt)}</div>${evs.slice(0, 4).map(p => `<span class="chip2${p.status !== 'valide' && p.cat === 'conge' ? ' dem' : ''}" style="${chipStyle(p)}" title="${esc(evLabel(p))}">${pTri(p.who)}${esc(p.cat === 'evt' || p.cat === 'mission_hors' || p.cat === 'mission_bora' ? (p.note || PCAT[p.cat].s || PCAT[p.cat].l) : (PCAT[p.cat].s || PCAT[p.cat].l))}</span>`).join('')}${evs.length > 4 ? `<span class="more">+${evs.length - 4}</span>` : ''}</div>`;
  }
  return `<div class="mbig">${['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'].map(x => `<span class="wd">${x}</span>`).join('')}${cells}</div>`;
}
function weekCal(mon, today) {
  const days = [0, 1, 2, 3, 4, 5, 6].map(i => E.addDays(mon, i)), sun = days[6];
  const evs = prevAll().filter(p => p.from <= sun && p.to >= mon && visible(p) && p.cat !== 'pas_conge').sort((x, z) => x.from.localeCompare(z.from) || x.who.localeCompare(z.who));
  const lo = selA && selB ? (selA < selB ? selA : selB) : selA, hi = selA && selB ? (selA < selB ? selB : selA) : selA;
  const headr = days.map((dt, i) => `<div class="wh${dt === today ? ' today' : ''}${dt < today ? ' past' : ''}${lo && dt >= lo && dt <= hi ? ' insel' : ''}" ${dt < today ? '' : `data-sel="${dt}"`} role="button"><span>${['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'][i]}</span><b>${+dt.slice(8)}</b>${dt < today ? '' : freeDot(dt)}</div>`).join('');
  const bars = evs.map(p => { const s = Math.max(0, daysBetween(mon, p.from)), e = Math.min(6, daysBetween(mon, p.to)); return `<div class="wbar${p.status !== 'valide' && p.cat === 'conge' ? ' dem' : ''}" style="grid-column:${s + 1}/${e + 2};${chipStyle(p)}" title="${esc(evLabel(p))} · ${shortDate(p.from)} → ${shortDate(p.to)}">${pTri(p.who)}${esc(p.note && p.cat !== 'conge' ? p.note : PCAT[p.cat].l)}</div>`; }).join('');
  // TDS de la semaine (AM / PM), si disponible
  const tds = days.map(dt => { const et = effTds(dt); return `<div class="wt">${et ? et.ctrls.map((c, k) => `<span class="srow"><span class="sh">${shift(c, k)}</span>${triTag(c.tri)}</span>`).join('') : '<span class="note">pas de TdS</span>'}</div>`; }).join('');
  return `<div class="wcal"><div class="wgrid">${headr}</div><div class="wgrid wbars">${bars || '<div class="note" style="grid-column:1/-1;padding:10px">Aucune absence ni événement cette semaine.</div>'}</div><div class="wgrid wtds">${tds}</div></div>`;
}
function yearCal(y, today) {
  return `<div class="ygrid">${Array.from({ length: 12 }, (_, i) => { const ym = `${y}-${pad(i + 1)}`, nd = new Date(y, i + 1, 0).getDate(), off = (dow(ym + '-01') + 6) % 7; let c = ''; for (let k = 0; k < off; k++) c += '<i></i>'; for (let d = 1; d <= nd; d++) { const dt = `${ym}-${pad(d)}`, ab = absentsOn(dt).filter(inF), n = ab.length; c += `<i class="yd a${Math.min(n, 3)}${dt === today ? ' today' : ''}${dt < today ? ' past' : ''}" title="${dt}${n ? ' · ' + esc(ab.join(', ')) : ''}">${d}</i>`; } return `<button class="ym" data-gom="${ym}"><b>${new Date(y, i, 1).toLocaleDateString('fr-FR', { month: 'long' })}</b><div class="ymg">${['L', 'M', 'M', 'J', 'V', 'S', 'D'].map(x => `<span>${x}</span>`).join('')}${c}</div></button>`; }).join('')}</div>
  <div class="pleg2" style="margin:8px 0"><span><i class="ya1"></i>1 absent</span><span><i class="ya2"></i>2 absents</span><span><i class="ya3"></i>plus de 2</span>${tdsFocus.length ? `<span class="note">Absences de ${esc(tdsFocus.join(', '))} uniquement</span>` : ''}</div>`;
}
document.addEventListener('click', e => {
  const m = e.target.closest('[data-cmode]'); if (m) { cMode = m.dataset.cmode; return render(); }
  const n = e.target.closest('[data-cnav]'); if (n) { const k = +n.dataset.cnav; cRef ||= todayISO(); if (!k) cRef = todayISO(); else if (cMode === 'annee') cRef = (+cRef.slice(0, 4) + k) + cRef.slice(4); else if (cMode === 'mois' || cMode === 'planning') { const [y, mm] = cRef.split('-').map(Number); const d0 = new Date(y, mm - 1 + k, 1); cRef = d0.getFullYear() + '-' + pad(d0.getMonth() + 1) + '-01'; } else cRef = E.addDays(cRef, 7 * k); return render(); }
  const g = e.target.closest('[data-gom]'); if (g) { cMode = 'planning'; cRef = g.dataset.gom + '-01'; return render(); }
});

// ---- 1. Places libres : calendrier de disponibilité
function monthCal(ym, today) {
  const [y, m] = ym.split('-').map(Number), nd = new Date(y, m, 0).getDate(), first = `${ym}-01`, off = (dow(first) + 6) % 7;
  const lo = selA && selB ? (selA < selB ? selA : selB) : selA, hi = selA && selB ? (selA < selB ? selB : selA) : selA;
  let cells = '';
  for (let i = 0; i < off; i++) cells += '<div></div>';
  for (let d = 1; d <= nd; d++) {
    const dt = `${ym}-${pad(d)}`, ab = absentsOn(dt), free = MAX_ABS - ab.length, mine = S.user && ab.includes(S.user);
    const past = dt < today, insel = lo && dt >= lo && dt <= hi;
    const cls = ['pl', past ? 'past' : '', free <= 0 ? 'f0' : free === 1 ? 'f1' : 'f2', mine ? 'mine' : '', insel ? 'insel' : '', dt === today ? 'today' : ''].join(' ');
    cells += `<button class="${cls}" ${past ? 'disabled' : `data-sel="${dt}"`} title="${ab.length ? esc('Absents : ' + ab.join(', ')) : 'Aucun absent'}"><span class="d">${d}</span><span class="fr">${past ? '' : free <= 0 ? 'complet' : free + (free === 1 ? ' place' : ' places')}</span><span class="who">${ab.map(t => `<i style="background:${color(t)}" title="${esc(t)}"></i>`).join('')}</span></button>`;
  }
  const name = new Date(y, m - 1, 1).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  return `<div class="mcal"><h3>${name}</h3><div class="mgrid">${['L', 'M', 'M', 'J', 'V', 'S', 'D'].map(x => `<span class="wd">${x}</span>`).join('')}${cells}</div></div>`;
}
function placesView() {
  const today = todayISO(), base = pMonth || today.slice(0, 7);
  const [y, m] = base.split('-').map(Number), next = new Date(y, m, 1), ym2 = next.getFullYear() + '-' + pad(next.getMonth() + 1);
  let bar = '';
  if (selA) {
    const lo = selB ? (selA < selB ? selA : selB) : selA, hi = selB ? (selA < selB ? selB : selA) : selA, n = daysBetween(lo, hi) + 1;
    const ov = S.user ? overDays({ who: selWho || S.user, from: lo, to: hi }) : [];
    bar = `<div class="selbar"><div><b>${shortDate(lo)}${hi !== lo ? ' → ' + shortDate(hi) : ''}</b> · ${n} jour${n > 1 ? 's' : ''}${selB ? '' : ' <span class="note">· touche une 2e date pour une période</span>'}${ov.length ? `<div class="warn" style="margin:6px 0 0">Complet ${ov.length} jour(s) : ${ov.slice(0, 4).map(shortDate).join(', ')}${ov.length > 4 ? '…' : ''}</div>` : ''}</div><div class="acts"><button data-pose="conge" class="pri">Poser une intention de congés</button><button data-pose="off">Off demandé</button><button data-pose="x">Annuler</button></div></div>`;
  }
  return `${S.user ? '' : '<div class="warn">Choisis ton trigramme (Connecté) pour poser une intention.</div>'}
  <div class="datenav" style="justify-content:space-between;margin-bottom:10px"><button data-pm="-1" aria-label="Mois précédent">◀</button><span class="pleg2"><span><i class="f2"></i>2 places</span><span><i class="f1"></i>1 place</span><span><i class="f0"></i>complet</span><span><i class="mi"></i>tu es déjà absent</span></span><button data-pm="1" aria-label="Mois suivant">▶</button></div>
  <div class="mcals">${monthCal(base, today)}${monthCal(ym2, today)}</div>${bar}`;
}
// ---- 2. Mes congés
function mesView() {
  const me = S.user; if (!me) return '<div class="empty">Choisis ton trigramme (Connecté).</div>';
  const today = todayISO(), y = +(pMonth || today).slice(0, 4), r = S.roster.find(x => x.tri === me) || {}, cw = parseFloat(r.cw), tot = cw > 0 ? Math.round(cw * 7) + (parseInt(r.rel) || 0) : null, n = congeDays(me, y);
  const items = prevAll().filter(p => p.who === me && (p.cat === 'conge' || p.cat === 'off') && p.to >= `${y}-01-01` && p.from <= `${y + 1}-02-28`).sort((a2, b2) => a2.from.localeCompare(b2.from));
  const months = Array.from({ length: 12 }, (_, i) => { const ym = `${y}-${pad(i + 1)}`, nd = new Date(y, i + 1, 0).getDate(); return `<div class="yrow"><span>${new Date(y, i, 1).toLocaleDateString('fr-FR', { month: 'short' })}</span><div class="ytrk">${Array.from({ length: nd }, (_, d) => { const dt = `${ym}-${pad(d + 1)}`, p = prevOn(me, dt)[0], we = [0, 6].includes(dow(dt)); return `<i class="${we ? 'we' : ''}${p && p.status !== 'valide' && p.cat !== 'off' ? ' dem' : ''}${dt < today ? ' past' : ''}" style="${p ? 'background:' + (PCAT[p.cat] ? PCAT[p.cat].c : '#ccc') : ''}" title="${dt}${p ? ' · ' + esc(PCAT[p.cat].l) : ''}"></i>`; }).join('')}</div></div>`; }).join('');
  const step = p => `<div class="steps">${[['prevu', 'Intention posée'], ['officielle', 'Demande officielle'], ['valide', 'Validé']].map(([k, l], i) => { const cur = STEPS.indexOf(p.status === 'a_revoir' ? 'prevu' : p.status); return `<span class="${i < cur ? 'done' : i === cur ? 'cur' : ''}${p.status === 'a_revoir' && i === 0 ? ' rev' : ''}">${l}</span>`; }).join('')}</div>`;
  return `<div class="mesgrid"><div class="box bigc"><span class="note">Congés ${y}</span><div class="big2">${n}<small>${tot ? ' / ' + tot + ' j' : ' j'}</small></div>${tot ? `<div class="hbar"><i style="width:${Math.min(100, n / tot * 100).toFixed(1)}%;background:${color(me)}"></i></div><div class="note">${n > tot ? 'Dépassement de ' + (n - tot) + ' j' : 'Il reste ' + (tot - n) + ' j à poser'}</div>` : '<div class="note">Droits à renseigner dans Réglages</div>'}</div>
  <div class="box"><h2>Mon année ${y}</h2><div class="year">${months}</div></div></div>
  <h2>Mes intentions</h2><div class="cards">${items.map(p => `<div class="card${p.status === 'a_revoir' ? ' revc' : ''}"><h3><span>${esc(PCAT[p.cat].l)} · ${shortDate(p.from)}${p.to !== p.from ? ' → ' + shortDate(p.to) : ''}</span><span class="note">${daysBetween(p.from, p.to) + 1} j</span></h3>${p.cat === 'off' ? '<div class="note">Off demandé : pris en compte lors de la préparation du TdS</div>' : step(p)}${p.note ? `<div class="note">${esc(p.note)}</div>` : ''}${p.status === 'a_revoir' && p.chefNote ? `<div class="warn">Chef CA : ${esc(p.chefNote)}</div>` : ''}<div class="acts" style="margin-top:6px">${p.cat !== 'off' && (p.status === 'prevu' || p.status === 'a_revoir') ? `<button class="pri" data-pv="off" data-id="${p.id}">J'ai fait la demande officielle</button>` : ''}${p.status !== 'valide' || p.cat === 'off' ? `<button data-pv="ann" data-id="${p.id}">Retirer</button>` : ''}</div></div>`).join('') || '<div class="empty">Aucune intention. Va dans « Places libres » pour en poser une.</div>'}</div>`;
}
// ---- 3. File d'attente du chef (premier arrivé, premier servi)
function fileView() {
  const all = prevAll().filter(p => p.cat === 'conge');
  const order = (p) => p.at || '0000 ' + p.from; // import initial : avant toute nouvelle intention
  const sorted = all.slice().sort((a2, b2) => order(a2).localeCompare(order(b2)));
  // conflit : jours où cette intention ferait dépasser 2 absents en ne comptant que les absences arrivées avant elle
  const rank = new Map(sorted.map((p, i) => [p.id, i]));
  const others = prevAll().filter(p => ABS_CATS.includes(p.cat));
  const conflict = p => { const r = []; for (let dt = p.from; dt <= p.to; dt = E.addDays(dt, 1)) { const s = new Set(others.filter(o => o.id !== p.id && o.who !== p.who && o.from <= dt && o.to >= dt && (!rank.has(o.id) || rank.get(o.id) < rank.get(p.id))).map(o => o.who)); if (s.size >= MAX_ABS) r.push([dt, [...s]]); } return r; };
  const off = sorted.filter(p => p.status === 'officielle'), pend = sorted.filter(p => (p.status === 'prevu' || p.status === 'a_revoir') && p.to >= todayISO());
  const card = (p, i) => { const c = conflict(p); return `<div class="qrow${c.length ? ' cf' : ''}"><span class="qn">${p.at ? esc(p.at.slice(8, 10) + '/' + p.at.slice(5, 7) + ' ' + p.at.slice(11)) : 'import'}</span>${triTag(p.who)}<div><b>${esc(PCAT[p.cat].l)} · ${shortDate(p.from)}${p.to !== p.from ? ' → ' + shortDate(p.to) : ''}</b> <span class="note">${daysBetween(p.from, p.to) + 1} j · cycle ${cycleOf(p.from).n} · ${esc(PST[p.status])}</span>${c.length ? `<div class="cfm">Conflit ${c.length} j : déjà ${esc(c[0][1].join(' + '))} absents le ${shortDate(c[0][0])}${c.length > 1 ? '…' : ''}</div>` : ''}${p.status === 'a_revoir' && p.chefNote ? `<div class="note">Message envoyé : ${esc(p.chefNote)}</div>` : ''}</div><div class="acts">${p.status !== 'a_revoir' ? `<button data-pv="rev" data-id="${p.id}">À revoir</button>` : ''}<button class="${p.status === 'officielle' ? 'pri' : ''}" data-pv="ok" data-id="${p.id}">Valider</button></div></div>`; };
  return `${cyclesHTML()}<h2>Demandes officielles faites, à valider (${off.length})</h2><div class="queue">${off.map(card).join('') || '<div class="empty">Rien à valider.</div>'}</div>
  <h2 style="margin-top:16px">Intentions en cours, par ordre d'arrivée (${pend.length})</h2><p class="note" style="margin-top:-6px">Les conflits sont calculés en ne comptant que les absences arrivées avant : la première arrivée est servie.</p><div class="queue">${pend.map(card).join('') || '<div class="empty">Aucune intention en cours.</div>'}</div>`;
}
document.addEventListener('click', e => {
  const gr = e.target.closest('[data-goreq]'); if (gr) { e.preventDefault(); const d0 = gr.dataset.goreq; selA = selB = null; close(); date = d0; tdsMode = 'per'; dMode = false; chefEdit = true; editKind = 'sw'; editSess = uid(); dB = dWith = null; dA = slotOf(S.user, d0) ? d0 : null; location.hash = 'tds'; render(); return; }
  const t = e.target.closest('[data-ptab]'); if (t) { pTab = t.dataset.ptab; return render(); }
  const s = e.target.closest('[data-sel]'); if (s) { const dt = s.dataset.sel, who = s.dataset.who || S.user; if (!selA || selB || who !== (selWho || S.user)) { selA = dt; selB = null; selWho = who; } else selB = dt; return render(); }
  const p = e.target.closest('[data-pose]'); if (p) {
    if (p.dataset.pose === 'x') { selA = selB = selWho = null; return render(); }
    if (!S.user) return toast('Choisis ton trigramme (Connecté)');
    const lo = selB ? (selA < selB ? selA : selB) : selA, hi = selB ? (selA < selB ? selB : selA) : selA, cat = p.dataset.pose;
    if (cat === 'conge' && daysBetween(lo, hi) + 1 > 31) return toast('Plus de 31 jours consécutifs : non autorisé');
    const who = selWho || S.user, forOther = who !== S.user;
    const rs = intentRules(who, cat, lo, hi), hard = rs.filter(r => !r.ok && r.hard), soft = rs.filter(r => !r.ok && !r.hard);
    modal(`Poser une intention · ${PCAT[cat].l}${forOther ? ' · ' + who : ''}`, `${forOther ? `<p class="note">Posée par ${S.user} (chef CA) pour ${who}.</p>` : ''}<p><b>${shortDate(lo)}${hi !== lo ? ' → ' + shortDate(hi) : ''}</b> · ${daysBetween(lo, hi) + 1} jour(s)</p>
    <div class="rbox ${hard.length ? 'ko' : soft.length ? 'mid' : 'ok'}"><b>${hard.length ? 'Intention impossible' : soft.length ? 'Possible, mais une ou plusieurs règles ne sont pas respectées' : 'Toutes les règles sont respectées'}</b>${rulesHTML(rs)}${!hard.length && soft.length ? '<div class="note">Ton intention sera posée et signalée au chef CA, qui décidera (premier arrivé, premier servi).</div>' : ''}</div>
    ${hard.length ? '' : '<div><label for="pnote">Précision (facultatif)</label><input id="pnote" name="note" maxlength="120"></div>'}`, hard.length ? null : f => {
      const it = { id: uid(), who, cat, from: lo, to: hi, note: (f.note || '').trim(), status: 'prevu', at: stamp(), by: S.user, flags: soft.map(r => r.msg.replace(/<[^>]+>/g, '')) };
      S.prevAdds.push(it);
      if (forOther) notify(who, `${S.user} (chef CA) a posé pour toi : ${PCAT[cat].l.toLowerCase()} du ${shortDate(lo)} au ${shortDate(hi)}`, 'absences');
      else notify('chef', `${S.user} a posé une intention de ${PCAT[cat].l.toLowerCase()} du ${shortDate(lo)} au ${shortDate(hi)}${soft.length ? ' · ' + soft.length + ' règle(s) non respectée(s)' : ''}`, 'absences');
      selA = selB = selWho = null; toast(soft.length ? 'Intention envoyée au chef CA, qui décidera' : 'Intention posée');
    }, hard.some(r => /TdS/.test(r.msg) && !r.ok) && cat ? `<button type="button" data-goreq="${lo}">Ouvrir le TdS pour demander un remplacement ou un switch</button>` : '', soft.length ? 'Envoyer quand même au chef CA' : 'Poser l\'intention');
  }
});
function prevGrid() {
  const base = pMonth || date.slice(0, 7);
  const [y, m] = base.split('-').map(Number), nd = new Date(y, m, 0).getDate();
  const days = Array.from({ length: nd }, (_, i) => `${base}-${pad(i + 1)}`), today = todayISO();
  const people = S.roster.map(r => r.tri);
  const mname = new Date(y, m - 1, 1).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  const cy = cycleOf(today) , nx = [1, 2, 3].map(k => cycleOf(E.addDays(cy.start, 28 * k)));
  const cyc = `<div class="cycles">${nx.map(c => { const late = today > c.dl; return `<div class="cyc${late ? ' late' : ''}"><b>Cycle ${c.n}</b> · ${shortDate(c.start)} → ${shortDate(c.end)}<br><span>Dépôt des absences avant le <b>${shortDate(c.dl)}</b> (J-35)${late ? ' · délai dépassé' : ''}</span><br><span class="note">TdS publié le ${shortDate(c.pub)} (J-30)</span></div>`; }).join('')}</div>`;
  const head = `<tr><th class="pn"></th>${days.map(dt => { const wd = dow(dt), we = wd === 0 || wd === 6; return `<th class="${we ? 'we' : ''}${dt === today ? ' td' : ''}${dt < today ? ' past' : ''}${absentsOn(dt).length > MAX_ABS ? ' ovr' : ''}"><span>${['D', 'L', 'M', 'M', 'J', 'V', 'S'][wd]}</span>${+dt.slice(8)}</th>`; }).join('')}</tr>`;
  const rows = people.map(tri => `<tr><th class="pn">${triTag(tri)}</th>${days.map(dt => {
    const ps = prevOn(tri, dt), p = ps[0], wd = dow(dt), we = wd === 0 || wd === 6;
    const st = p ? (p.cat === 'evt' ? `background:#fff;box-shadow:inset 0 0 0 2px #2e7d32` : `background:${PCAT[p.cat] ? PCAT[p.cat].c : '#ddd'};box-shadow:inset 0 -3px 0 ${PCAT[p.cat] ? PCAT[p.cat].b : '#999'}`) : '';
    const cls = [we ? 'we' : '', dt === today ? 'td' : '', dt < today ? 'past' : '', p && p.status !== 'valide' && p.cat !== 'evt' && p.cat !== 'ferie' && p.cat !== 'off' ? 'dem' : '', p && p.status === 'a_revoir' ? 'rev' : '', tri === S.user ? 'mine' : ''].join(' ');
    const tip = ps.map(x => `${PCAT[x.cat] ? PCAT[x.cat].l : x.cat}${x.note ? ' · ' + x.note : ''} (${PST[x.status] || x.status})`).join(' / ');
    return `<td class="${cls}" style="${st}" data-pc="${tri}|${dt}" ${tip ? `title="${esc(tip)}"` : ''}>${p && p.from === dt && p.note ? '<i></i>' : ''}</td>`;
  }).join('')}</tr>`).join('') + `<tr class="absrow"><th class="pn">Absents</th>${days.map(dt => { const n = absentsOn(dt).length; return `<td class="${n > MAX_ABS ? 'over' : n === MAX_ABS ? 'full' : ''}" title="${esc(absentsOn(dt).join(', '))}">${n || ''}</td>`; }).join('')}</tr>`;
  const all = prevAll().filter(p => p.cat === 'conge');
  const mine = all.filter(p => p.who === S.user && p.status !== 'valide' && p.to >= today).sort((x, z) => x.from.localeCompare(z.from));
  const toVal = all.filter(p => p.status === 'officielle'), toCheck = all.filter(p => p.status === 'prevu' && p.to >= today).sort((x, z) => x.from.localeCompare(z.from));
  return `<div class="datenav" style="justify-content:center;margin-bottom:8px"><button data-pm="-1" aria-label="Mois précédent">◀</button><b style="min-width:150px;text-align:center;text-transform:capitalize">${mname}</b><button data-pm="1" aria-label="Mois suivant">▶</button></div>
  <div class="scroll pvt"><table class="prevt"><thead>${head}</thead><tbody>${rows}</tbody></table></div>
  <div class="pleg">${Object.entries(PCAT).map(([k, v]) => `<span><i style="background:${v.c};${k === 'evt' ? 'box-shadow:inset 0 0 0 2px #2e7d32' : ''}"></i>${v.l}</span>`).join('')}<span><i class="hat"></i>Intention, pas encore validée</span><span><i class="revi"></i>À revoir</span></div>`;
}
// 2 absences maximum par jour, tous motifs confondus (congé, off, stage, formation, mission, bureau, intérim)
const MAX_ABS = SITE.maxAbs, ABS_CATS = ['conge', 'mission_hors', 'mission_bora', 'bureau', 'interim']; // l'off n'est pas une absence : c'est un repos
const absentsOn = (dt, extra) => { const s = new Set(prevAll().filter(p => ABS_CATS.includes(p.cat) && p.from <= dt && p.to >= dt).map(p => p.who)); if (extra && extra.from <= dt && extra.to >= dt) s.add(extra.who); return [...s]; };
const overDays = q => { const r = []; for (let dt = q.from; dt <= q.to; dt = E.addDays(dt, 1)) if (absentsOn(dt, q).length > MAX_ABS) r.push(dt); return r; };

// 8 semaines de congés par an = 56 jours (numérotation J1 à J56/56)
const CONGE_AN = SITE.congeAn;
// année de droits : les congés de l'année N se prennent jusqu'à fin février N+1 (NDS §3.2).
// Un congé de janvier/février numéroté au-delà de J1 (ex. « J29 à 35/56 ») est imputé sur l'année précédente.
function droitYear(p) {
  const y = +p.from.slice(0, 4), m = +p.from.slice(5, 7), j = /J\s*0?(\d+)/i.exec(p.note || '');
  if (m <= 2 && j && +j[1] > 1) return y - 1;
  if (p.droit) return +p.droit;
  return y;
}
function congeDays(tri, year) {
  const set = new Set();
  for (const p of prevAll()) if (p.who === tri && p.cat === 'conge' && p.status !== 'refuse' && droitYear(p) === +year) {
    for (let dt = p.from; dt <= p.to; dt = E.addDays(dt, 1)) set.add(dt);
  }
  return set.size;
}
function congeCounter(year) {
  return `<div class="box ccount"><h2>Congés ${year} <span class="note">· droits = semaines par an × 7 + reliquat (8 semaines = 56 j par défaut)</span></h2>${S.roster.map(r => {
    const n = congeDays(r.tri, year), cw = parseFloat(r.cw), rel = parseInt(r.rel) || 0;
    if (!(cw > 0)) return `<div class="hrow cc"><span class="tri" style="background:${color(r.tri)}">${esc(r.tri)}</span><div class="hbar"></div><b>${n} j posés</b><span class="note">droits à renseigner</span></div>`;
    const tot = Math.round(cw * 7) + rel, pct = Math.min(100, n / tot * 100);
    return `<div class="hrow cc"><span class="tri" style="background:${color(r.tri)}">${esc(r.tri)}</span><div class="hbar"><i style="width:${pct.toFixed(1)}%;background:${color(r.tri)}"></i></div><b>${n} / ${tot} j</b><span class="note">${n > tot ? 'dépassement' : `reste ${tot - n} j`}${rel ? ` · dont reliquat ${rel} j` : ''}</span></div>`;
  }).join('')}<p class="note">Jours calendaires de congés posés ou en intention, imputés sur les droits ${year}. Les congés de janvier-février numérotés à la suite de l'année précédente (ex. « J29 à 35/56 ») comptent sur l'année précédente. Droits et reliquats se règlent dans Réglages, profil de chaque contrôleur.</p></div>`;
}
function prevCard(p, acts) {
  const st = PST[p.status] || p.status;
  const c = cycleOf(p.from), ov = [];
  for (let dt = p.from; dt <= p.to; dt = E.addDays(dt, 1)) if (absentsOn(dt).length > MAX_ABS) ov.push(dt);
  return `<div class="card">${ov.length ? `<div class="warn">Plus de ${MAX_ABS} absents : ${ov.length} jour(s), dont le ${shortDate(ov[0])} (${esc(absentsOn(ov[0]).join(', '))})</div>` : ''}<h3><span>${triTag(p.who)} ${esc(PCAT[p.cat].l)}</span><span class="chip ${p.status === 'valide' ? 'c' : ''}">${st}</span></h3><div>${shortDate(p.from)}${p.to !== p.from ? ' → ' + shortDate(p.to) : ''} · ${daysBetween(p.from, p.to) + 1} j · cycle ${c.n}</div>${p.note ? `<div class="note">${esc(p.note)}</div>` : ''}${p.at > E.addDays(c.dl, 0) + ' 99' ? '' : ''}${p.at && p.at.slice(0, 10) > c.dl ? `<div class="warn">Posée après la date limite du cycle (${shortDate(c.dl)})</div>` : ''}${p.status === 'a_revoir' && p.chefNote ? `<div class="warn">Chef CA : ${esc(p.chefNote)}</div>` : p.chefNote ? `<div class="note">Chef CA : ${esc(p.chefNote)}</div>` : ''}<div class="acts" style="margin-top:6px">${acts}</div></div>`;
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-pm]'); if (b) { const base = pMonth || date.slice(0, 7); const [y, m] = base.split('-').map(Number); const d0 = new Date(y, m - 1 + +b.dataset.pm, 1); pMonth = d0.getFullYear() + '-' + pad(d0.getMonth() + 1); return render(); }
  const c = e.target.closest('[data-pc]'); if (c) {
    const [tri, dt] = c.dataset.pc.split('|');
    if (!S.user) return toast('Choisis ton trigramme (Connecté)');
    if (tri !== S.user && !isChef()) return toast('Tu ne peux poser une demande que sur ta ligne');
    const ex = prevOn(tri, dt);
    modal(`Intention d'absence · ${tri}`, `${ex.length ? `<div class="warn">Déjà prévu ce jour : ${ex.map(x => esc(PCAT[x.cat].l + (x.note ? ' · ' + x.note : ''))).join(', ')}</div>` : ''}
    <label>Type</label><div class="seg" style="margin-bottom:10px"><label><input type="radio" name="cat" value="off" checked><span>Off demandé</span></label><label><input type="radio" name="cat" value="conge"><span>Congés</span></label></div>
    <div class="fg"><div><label for="pf">Du</label><input id="pf" name="from" type="date" value="${dt}"></div><div><label for="pt">Au</label><input id="pt" name="to" type="date" value="${dt}"></div></div>
    <div><label for="pnote">Précision (facultatif)</label><input id="pnote" name="note" placeholder="ex. J1 à 7/56" maxlength="120"></div>
    <p class="note">${MAX_ABS} absents maximum par jour, tous motifs confondus. Date limite de dépôt pour ce cycle (${cycleOf(dt).n}) : ${shortDate(cycleOf(dt).dl)}. Congés : 31 jours consécutifs au maximum.</p>`, f => {
      if (!f.from || !f.to || f.to < f.from) return toast('Dates invalides'), false;
      const ov = overDays({ who: tri, from: f.from, to: f.to }); if (ov.length) toast(`Attention : plus de ${MAX_ABS} absents le ${ov.slice(0, 3).map(shortDate).join(', ')}${ov.length > 3 ? '…' : ''}`);
      if (f.cat === 'conge' && daysBetween(f.from, f.to) + 1 > 31) return toast('Plus de 31 jours consécutifs : non autorisé'), false;
      if (f.cat === 'conge') { const r = S.roster.find(x => x.tri === tri) || {}, cw = parseFloat(r.cw); if (cw > 0) { const yr = f.from.slice(0, 4), tot = Math.round(cw * 7) + (parseInt(r.rel) || 0), n = congeDays(tri, yr) + daysBetween(f.from, f.to) + 1; if (n > tot) toast(`Attention : ${n} jours de congés en ${yr} pour ${tot} jours de droits`); } }
      S.prevAdds.push({ id: uid(), who: tri, cat: f.cat, from: f.from, to: f.to, note: f.note.trim(), status: 'prevu', at: stamp(), by: S.user });
    });
    return;
  }
  const pb = e.target.closest('[data-pbar]'); if (pb) {
    const it = prevAll().find(x => x.id === pb.dataset.pbar); if (!it) return;
    const fo = formOfPrev(it); if (fo) { if (!formCan(fo)) return modal('Formation', `<p><b>${esc(fo.titre || FTYPE[fo.type])}</b><br>${fDates(fo)} · ${fo.who.map(esc).join(', ')}</p>`, null); return formEdit(fo); }
    const can = S.user && (it.who === S.user || isChef());
    const info = `<p><b>${esc(it.who)} · ${PCAT[it.cat] ? PCAT[it.cat].l : it.cat}</b><br>${shortDate(it.from)} → ${shortDate(it.to)}${it.cat === 'off' ? '' : ' · ' + esc(PST[it.status] || '')}${it.by ? ' · posé par ' + esc(it.by) : ''}</p>`;
    if (!can) return modal('Absence', info, null);
    modal(`Modifier · ${it.who}`, info + `<div class="row" style="gap:8px"><div><label for="pf">Du</label><input type="date" id="pf" name="from" value="${it.from}"></div><div><label for="pt">Au</label><input type="date" id="pt" name="to" value="${it.to}"></div></div>
      <div><label for="pn">Précision</label><input id="pn" name="note" maxlength="120" value="${esc(it.note || '')}"></div>`, f => {
      if (!f.from || !f.to || f.to < f.from) return toast('Dates incorrectes'), false;
      if (f.from === it.from && f.to === it.to && (f.note || '').trim() === (it.note || '')) return;
      setPrev(it.id, { from: f.from, to: f.to, note: (f.note || '').trim(), status: it.status === 'valide' && !isChef() ? 'prevu' : it.status });
      if (it.who !== S.user) notify(it.who, `${S.user} (chef CA) a modifié ton ${PCAT[it.cat].l.toLowerCase()} : ${shortDate(f.from)} → ${shortDate(f.to)}`, 'absences');
      toast('Modifié');
    }, `<button type="button" class="danger" data-pbdel="${it.id}">✕ Supprimer</button>`);
    return;
  }
  const pd = e.target.closest('[data-pbdel]'); if (pd) {
    const it = prevAll().find(x => x.id === pd.dataset.pbdel); if (!it) return;
    const fo = formOfPrev(it); if (fo) return formDrop(fo, it.who);
    ask('Supprimer cette absence ?', `${it.who} · ${PCAT[it.cat].l} du ${shortDate(it.from)} au ${shortDate(it.to)}`, 'Supprimer', () => {
      setPrev(it.id, { status: 'annule' });
      if (it.who !== S.user) notify(it.who, `${S.user} (chef CA) a supprimé ton ${PCAT[it.cat].l.toLowerCase()} du ${shortDate(it.from)} au ${shortDate(it.to)}`, 'absences');
      close(); render(); toast('Supprimé');
    });
    return;
  }
  const p = e.target.closest('[data-pv]'); if (!p) return;
  const id = p.dataset.id, act = p.dataset.pv;
  { const fo = formOfPrev(prevAll().find(x => x.id === id) || {}); if (fo) { if (!formCan(fo)) return toast('Réservé au chef CA');
    if (act === 'ann') return formDrop(fo, prevAll().find(x => x.id === id).who);
    if (act === 'ok' || act === 'off') { const a0 = formSnap(fo); fo.status = act === 'ok' ? 'confirmee' : 'demandee'; formNotify(a0, fo); save(); toast(act === 'ok' ? 'Formation confirmée' : 'Formation demandée'); return render(); }
    return formEdit(fo); } }
  if (act === 'ann') { setPrev(id, { status: 'annule' }); return render(); }
  const itp = prevAll().find(x => x.id === id);
  if (act === 'off') { setPrev(id, { status: 'officielle', offAt: stamp() }); notify('chef', `${itp.who} a fait la demande officielle : ${PCAT[itp.cat].l} du ${shortDate(itp.from)} au ${shortDate(itp.to)}`, 'absences'); toast('Signalé au chef CA'); return render(); }
  if (!isChef()) return toast('Réservé au chef CA');
  if (act === 'ok') { setPrev(id, { status: 'valide', chefBy: S.user, chefNote: '' }); notify(itp.who, `Ton ${PCAT[itp.cat].l.toLowerCase()} du ${shortDate(itp.from)} au ${shortDate(itp.to)} est validé`, 'absences'); toast('Validé'); return render(); }
  if (act === 'rev') modal('Demander de revoir', `<div><label for="cn">Message au contrôleur (obligatoire)</label><input id="cn" name="cn" placeholder="ex. déjà 2 absents cette semaine, merci de décaler"></div>`, f => { if (!f.cn.trim()) return toast('Message obligatoire'), false; setPrev(id, { status: 'a_revoir', chefNote: f.cn.trim(), chefBy: S.user }); notify(itp.who, `À revoir : ${PCAT[itp.cat].l} du ${shortDate(itp.from)} au ${shortDate(itp.to)} · ${f.cn.trim()}`, 'absences'); });
});


// contrôle des règles pour une intention d'absence (retour immédiat au contrôleur)
function intentRules(who, cat, lo, hi) {
  const out = [], add = (ok, msg, hard) => out.push({ ok, msg, hard });
  const n = daysBetween(lo, hi) + 1, today = todayISO();
  const tdsDays = []; for (let dt = lo; dt <= hi; dt = E.addDays(dt, 1)) if (tdsFor(dt)) tdsDays.push(dt);
  const docs = [...new Set(tdsDays.map(dt => tdsFor(dt).doc))];
  add(!tdsDays.length, tdsDays.length ? `${tdsDays.length > 1 ? tdsDays.length + ' jours déjà inclus' : shortDate(tdsDays[0]) + ' déjà inclus'} dans ${docs.map(dc => `le <b>${esc(dc.ref)}</b> (${esc(dc.version)}, ${shortDate(dc.from)} → ${shortDate(E.addDays(dc.from, dc.weeks.length * 7 - 1))})`).join(' et ')} : passe par un remplacement ou un switch` : 'Période non couverte par un TdS validé', true);
  const mine = prevAll().filter(p => p.who === who && (ABS_CATS.includes(p.cat) || p.cat === 'off') && p.from <= hi && p.to >= lo);
  add(!mine.length, mine.length ? `Tu es déjà absent sur cette période (${esc(PCAT[mine[0].cat].l)} ${shortDate(mine[0].from)} → ${shortDate(mine[0].to)})` : 'Pas de chevauchement avec tes absences', true);
  if (cat === 'conge') add(n <= 31, `Congés : ${n} jour(s) consécutifs (31 maximum)`, true);
  const ov = cat === 'off' ? [] : overDays({ who, from: lo, to: hi });
  if (cat === 'off') add(true, `Un off est un repos, il ne compte pas dans les ${MAX_ABS} absents maximum`); else add(!ov.length, ov.length ? `Déjà ${MAX_ABS} absents ${ov.length} jour(s) : ${ov.slice(0, 3).map(d => shortDate(d) + ' (' + absentsOn(d).filter(t => t !== who).join(', ') + ')').join(', ')}${ov.length > 3 ? '…' : ''}` : `${MAX_ABS} absents maximum par jour : respecté`);
  const cys = [...new Set(Array.from({ length: n }, (_, i) => cycleOf(E.addDays(lo, i)).n))].map(k => Array.from({ length: n }, (_, i) => cycleOf(E.addDays(lo, i))).find(c => c.n === k));
  for (const c of cys) {
    if (cat === 'conge') add(today <= c.dl, today <= c.dl ? `Cycle ${c.n} : congés déposés dans les délais (avant le ${shortDate(c.dl)}, J-35 · NDS §2.12)` : `Cycle ${c.n} : date limite de dépôt des congés dépassée (${shortDate(c.dl)}, J-35 · NDS §2.12)`);
    else add(today <= c.pub, today <= c.pub ? `Cycle ${c.n} : TdS pas encore établi (avant le ${shortDate(c.pub)}), ton off pourra être pris en compte` : `Cycle ${c.n} : TdS déjà établi (${shortDate(c.pub)}), ton off ne pourra être pris en compte que par un switch`);
  }
  if (cat === 'conge') { const r = S.roster.find(x => x.tri === who) || {}, cw = parseFloat(r.cw); if (cw > 0) { const yr = lo.slice(0, 4), tot = Math.round(cw * 7) + (parseInt(r.rel) || 0), used = congeDays(who, yr); add(used + n <= tot, `Droits ${yr} : ${used} + ${n} = ${used + n} j sur ${tot} j`); } }
  return out;
}
const rulesHTML = rs => `<ul class="rules">${rs.map(r => `<li class="${r.ok ? 'ok' : 'ko'}">${r.ok ? '✓' : r.hard ? '⛔' : '⚠'} ${r.msg}</li>`).join('')}</ul>`;

// ---------- notifications internes (dans le site ; e-mail/push nécessiteront le serveur)
S.notifs ||= [];
document.addEventListener('click', e => { const b = e.target.closest('[data-ndel]'); if (!b) return; e.preventDefault();
  const del = n => { (n.hid ||= []).includes(S.user) || n.hid.push(S.user); };
  if (b.dataset.ndel === 'all') return ask('Supprimer toutes les notifications ?', 'Elles disparaissent de ta liste (les autres contrôleurs gardent les leurs).', 'Tout supprimer', () => { myNotifs().forEach(del); close(); save(); render(); });
  const n = (S.notifs || []).find(x => x.id === b.dataset.ndel); if (n) { del(n); save(); render(); } });
function notify(to, text, link) { S.notifs.push({ id: uid(), at: stamp(), to, text, link: link || '', by: S.user, read: [] }); }
const myNotifs = () => S.notifs.filter(n => (n.to === S.user || (n.to === 'chef' && isChef())) && !(n.hid || []).includes(S.user)).slice().reverse();
const unread = () => myNotifs().filter(n => !n.read.includes(S.user)).length;
// ---------- à faire : tout ce qui attend une action, calculé à chaque affichage
function todos() {
  const out = [], add = (n, txt, link) => { if (n) out.push({ n, txt, link }); }, chef = isChef(), me = S.user, today = todayISO();
  if (chef && window.ORCA && ORCA.pendingAccts) add(ORCA.pendingAccts, `compte(s) à valider (pastille → Gérer les comptes)`, 'acct');
  if (chef) add((S.requests || []).filter(q => q.status === 'chef').length, 'demande(s) de remplacement ou d\'échange à valider', 'gestion');
  add((S.requests || []).filter(q => q.with === me && q.status === 'col').length, 'demande(s) d\'un collègue à accepter', 'demandes');
  if (typeof prevAll === 'function') { if (chef) add(prevAll().filter(p => p.status === 'officielle').length, 'absence(s) à valider', 'absences'); add(prevAll().filter(p => p.who === me && p.status === 'a_revoir').length, 'absence(s) à revoir', 'absences'); }
  if (licAll()) add(licTodo().filter(i => i.st === 'urg').length, 'échéance(s) de licence urgente(s)', 'licences');
  else add(licItems(me).filter(i => i.st === 'urg' || i.st === 'prog').length, 'échéance(s) de ta licence à programmer', 'licences');
  if (licAll()) { const pm = new Date(+today.slice(0, 4), +today.slice(5, 7) - 2, 1), ym = pm.getFullYear() + '-' + pad(pm.getMonth() + 1), s = (S.sent || {})[ym] || {}; add(['dca', 'ext', 'hdn', 'stats', 'eva'].filter(k => !s[k]).length, `rapport(s) mensuel(s) de ${pm.toLocaleDateString('fr-FR', { month: 'long' })} à envoyer (Récap EVAH, extensions, heures de nuit, statistiques, EVA et EVAH)`, 'exports'); }
  if (chef && typeof formCands === 'function') add(formCands().length, 'stage(s) ou mission(s) à relier dans Formations', 'formations');
  const pw = typeof pvWeeks === 'function' ? pvWeeks().filter(w => !w.sent && w.due) : []; if (pw.length && (chef || dow(today) === 1)) add(pw.length, `PV de semaine à envoyer à la subdivision (${pw.map(w => w.num).join(', ')})`, chef ? 'exports' : 'pv');
  if (me && typeof toSaisir === 'function') add(toSaisir(me).length, 'jour(s) d\'heures à saisir dans OLAFATCO', 'heures');
  return out;
}
function todoHTML() {
  const t = todos();
  return `<div class="box todo-box"><h2>À faire</h2>${t.length ? `<ul class="todol">${t.map(x => `<li><a href="${x.link === 'acct' ? '#notifs' : '#' + x.link}" ${x.link === 'acct' ? 'data-oacct' : ''}><b>${x.n}</b> ${esc(x.txt)}</a></li>`).join('')}</ul>` : '<p class="note">Rien en attente. 👍</p>'}</div>`;
}
document.addEventListener('click', e => { if (e.target.closest('[data-oacct]') && window.ORCA && ORCA.accounts) { e.preventDefault(); ORCA.accounts(); } });
function viewNOTIF() {
  const ns = myNotifs(); const html = ns.map(n => `<div class="nwrap"><a class="notif${n.read.includes(S.user) ? '' : ' new'}" href="#${esc(n.link || 'notifs')}" data-nread="${n.id}"><span class="note">${esc(/^\d{4}-\d\d-\d\d \d\d:\d\d/.test(n.at || '') ? shortDate(n.at.slice(0, 10)) + ' à ' + n.at.slice(11, 16) : n.at)} · ${esc(n.by || '')}</span><div>${esc(n.text)}</div></a>${n.file && isChef() ? `<button type="button" class="nfile" data-nfile="${n.id}">Télécharger « ${esc(n.fname || 'document')} »</button>` : ''}<button type="button" class="ndel" data-ndel="${n.id}" aria-label="Supprimer cette notification" title="Supprimer">✕</button></div>`).join('');
  for (const n of ns) if (!n.read.includes(S.user)) n.read.push(S.user);
  save();
  return `<div class="top"><h1>Notifications</h1>${S.user ? triTag(S.user) : ''}</div>${todoHTML()}<div class="nhead"><h2 class="ntit">Messages</h2>${ns.length ? '<button type="button" data-ndel="all">Tout supprimer</button>' : ''}</div><div class="notifs">${html || '<div class="empty">Aucune notification.</div>'}</div>`;
}


document.addEventListener('click', async e => { const b = e.target.closest('[data-nfile]'); if (!b) return; e.preventDefault(); const n = (S.notifs || []).find(x => x.id === b.dataset.nfile); if (!n) return;
  if (!window.ORCA || !ORCA.getFile || !ORCA.online()) return toast('Il faut être connecté à internet pour télécharger le document');
  try { const blob = await ORCA.getFile(n.file), a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = n.fname || 'document'; document.body.append(a); a.click(); a.remove(); }
  catch (err) { toast('Téléchargement refusé (réservé au chef CA et à l\'administrateur)'); } });
// =====================================================================
// HEURES EFFECTIVES (calculées depuis le PV : TDS + extensions + MEDEVAC)
// =====================================================================
S.hours ||= {};
let hMonth = null, hSel = null, hTab = 'grid', envOpen = null;
// historique des PV Excel (S31 à S50) : chargé pour les jours encore vides dans le site
if (window.PVHIST) for (const [dt, d] of Object.entries(window.PVHIST)) { const x = S.days[dt]; if (!x || !(x.imported || x.tds || (x.events || []).length || (x.ats || []).length || (x.med || []).length)) S.days[dt] = Object.assign(JSON.parse(JSON.stringify(d)), x && x.hist ? { hist: x.hist } : {}); }
// ---------- Extensions effectives (dérogations) : lignes générées depuis le PV ----------
const amp = v => { const ws = v.work.filter(w => w.e != null); return ws.length ? Math.max(...ws.map(w => w.e)) - Math.min(...ws.map(w => w.s)) : 0; };
const monOf = dt => E.addDays(dt, -((dow(dt) + 6) % 7));
function weekAmp(tri, dt) { const m = monOf(dt); let t = 0; for (let k = 0; k < 7; k++) { const r = C(E.addDays(m, k)); if (r.empty) continue; const v = r.vac.find(x => x.tri === tri); if (v) t += amp(v); } return t; }
function restBefore(tri, dt, endMin) { const n = E.addDays(dt, 1), r = C(n); if (r.empty) return null; const v = r.vac.find(x => x.tri === tri); if (!v) return null; const s = Math.min(...v.work.map(w => w.s)); return s + 1440 - endMin; }
const hh = m => (Math.round(m / 60 * 100) / 100).toString().replace('.', ',') + 'h';
function derogs(from, to) {
  const out = [];
  for (let dt = from; dt <= to; dt = E.addDays(dt, 1)) {
    const d = S.days[dt]; if (!d) continue; const r = C(dt); if (r.empty) continue;
    const ecarts = (tri, endMin, opt = {}) => { const v = r.vac.find(x => x.tri === tri), l = [];
      if (opt.sep) { // contrôleur rappelé alors qu'il avait terminé sa vacation (ex. J1) : on contrôle les repos autour du déclenchement
        const wa = weekAmp(tri, dt); if (wa > 36 * 60) l.push(`Dépassement amplitude hebdomadaire (${hh(wa)} iso 36h)`);
        if (opt.before != null && opt.before < 660) l.push(`Repos insuffisant entre la vac du ${opt.role} ${dt.slice(8)}/${dt.slice(5, 7)} et le déclenchement (${hh(opt.before)} iso 11h)`);
        const rb = restBefore(tri, dt, endMin); if (rb != null && rb < 660) { const n = E.addDays(dt, 1); l.push(`Repos insuffisant entre le déclenchement et la vac ${(C(n).vac.find(x => x.tri === tri) || {}).role || ''} ${n.slice(8)}/${n.slice(5, 7)} (${hh(rb)} iso 11h)`); }
        return l; }
      if (v && amp(v) > 600) l.push(`Dépassement amplitude journalière (${hh(amp(v))} iso 10h)`);
      if (v && opt.pause6) { const ws = v.work.filter(w => w.e != null).sort((p, q) => p.s - q.s); let s0 = null, e0 = null, mx = 0; for (const w of ws) { if (e0 != null && w.s <= e0 + 15) e0 = Math.max(e0, w.e); else { s0 = w.s; e0 = w.e; } mx = Math.max(mx, e0 - s0); } if (mx > 360) l.push(`Tenue de poste > 6h sans pause (${hh(mx)})`); }
      const wa = weekAmp(tri, dt); if (wa > 36 * 60) l.push(`Dépassement amplitude hebdomadaire (${hh(wa)} iso 36h)`);
      const rb = endMin != null ? restBefore(tri, dt, endMin) : null; if (rb != null && rb < 660) l.push(`Repos insuffisant entre deux vacations (${hh(rb)} iso 11h)`);
      return l; };
    for (const f of (r.ext || []).filter(e => e.close != null && e.close > r.tdsEnd)) {
      const tri = atsTarget(dt, 'ext'), l = []; // comme dans le tableau : écarts relevés seulement sur les MEDEVAC
      out.push({ dt, immat: f.vol || '', motif: 'COM', eta: (f.fact === 'dec' ? 'TOT ' : f.fact === 'arr' ? 'ETA ' : 'ALTN ') + F(f.mvMin), aff: 'J2', tri, type: 'Fermeture retardée', deb: r.tdsEnd, fin: f.close, ecart: l.length ? 'oui' : 'non', rem: l.map(x => '* ' + x + '.').join('\n'), rep: l.length ? 1 : 0, vfy: f.vfy || (f.vol === '?'), note: f.note || '' });
    }
    for (const o of (r.ouv || []).filter(o => o.openMin != null && o.openMin < r.tdsStart)) {
      const tri = atsTarget(dt, 'ouv'), l = [];
      out.push({ dt, immat: o.vol || '', motif: 'COM', eta: 'ETA ' + F(o.openMin), aff: 'J1', tri, type: 'Ouverture anticipée', deb: o.openMin, fin: r.tdsStart, ecart: l.length ? 'oui' : 'non', rem: l.map(x => '* ' + x + '.').join('\n'), rep: l.length ? 1 : 0, vfy: o.vol === '?' });
    }
    for (const m of r.meds || []) {
      if (m.finMin == null) { out.push({ dt, immat: m.ind || '', motif: 'EVAH', eta: '', aff: 'Nuit', tri: m.ctrl || '', type: 'Astreinte de nuit', deb: r.tdsEnd, fin: null, ecart: '', rem: 'MEDEVAC à compléter dans le PV (TOT manquant).', rep: 1, vfy: 1 }); continue; }
      const vm = r.vac.find(x => x.tri === m.ctrl), astr = atsTarget(dt, 'ext'), role = vm ? vm.role : '';
      const sep = !!vm && role !== 'J2', dayEnd = vm ? Math.max(...vm.work.filter(w => w.kind !== 'med' && w.e != null).map(w => w.e)) : null;
      const dur = m.finMin - r.tdsEnd, pz = m.pause || 0, l = sep ? ecarts(m.ctrl, m.finMin, { sep: 1, role, before: m.briaMin - dayEnd }) : ecarts(m.ctrl, m.finMin, { pause6: m.briaMin <= r.closeInitial + 15 });
      const totTxt = m.totMin != null ? `${m.ind} décolle de ${SITE.court} à ${F(m.totMin)} LT.` : '';
      if (m.briaMin <= r.closeInitial + 15) { // appel du BRIA pendant les heures d'ouverture : la fermeture est simplement retardée
        out.push({ dt, immat: m.ind || '', motif: 'EVAH', eta: m.totMin != null ? 'TOT ' + F(m.totMin) : '', aff: 'J2', tri: m.ctrl || '', type: 'Fermeture retardée', deb: r.tdsEnd, fin: m.finMin, ecart: l.length ? 'oui' : 'non',
          rem: `${dur}' de dérogation. Appel du BRIA pendant les heures d'ouverture ATS pour ${m.ind} MEDEVAC. ${totTxt}` + (l.length ? '\n' + l.map(x => '* ' + x + '.').join('\n') : ''), rep: 1, med: { ind: m.ind, bria: null, tot: m.totMin, ecl: l, open: true } });
        continue;
      }
      out.push({ dt, immat: m.ind || '', motif: 'EVAH', eta: m.totMin != null ? 'TOT ' + F(m.totMin) : '', aff: 'Nuit', tri: m.ctrl || '', type: 'Astreinte de nuit', deb: r.tdsEnd, fin: m.finMin, ecart: l.length ? 'oui' : 'non',
        rem: `${dur}' de dérogation dont ${pz}' de pause. Appel du BRIA à ${F(m.briaMin)} pour ${m.ind} MEDEVAC. ${totTxt}` + (l.length ? '\n' + l.map(x => '* ' + x + '.').join('\n') : ''), rep: 1, pdeb: m.prevClose, pfin: m.briaMin, med: { ind: m.ind, bria: m.briaMin, tot: m.totMin, ecl: l, role, astr: astr !== m.ctrl ? astr : '' } });
    }
  }
  return out;
}
window.CABB_derogs = derogs;
// ---------- Report DCA (mensuel) : texte du mail + récap des EVAH ----------
const hH = m => F(m).replace(':', 'h');
// le récap EVAHs joint est toujours à jour à la veille (il couvre toute l'année, pas seulement le mois du report)
const recapTo = y => { const t = E.addDays(todayISO(), -1); return t < y + '-12-31' ? t : y + '-12-31'; };
function dcaMail(from, to) {
  const list = derogs(from, to).filter(x => x.rep), JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
  const head = `Ia ora na,\nConformément à la NDS 2023-080 du SNAPF, ci-joint le récap des EVAHs ${SITE.code} ${to.slice(0, 4)}, à jour au ${recapTo(to.slice(0, 4)).split('-').reverse().join('/')} inclus.\n`;
  if (!list.length) return head + '\nAucun déclenchement sur la période.';
  return head + list.map((x, i) => {
    const n = i === 0 ? '1er' : (i + 1) + 'ième', dd = `${JOURS[dow(x.dt)]} ${x.dt.slice(8)}/${x.dt.slice(5, 7)}`;
    const md = x.med || {}, who = md.astr ? `${md.astr} est d'astreinte le ${x.dt.slice(8)}/${x.dt.slice(5, 7)} soir, mais le BRIA n'arrive pas à le joindre, donc ${x.tri} monte à sa place pour assurer le vol MEDEVAC.${md.role ? ` ${x.tri} est ${md.role} le ${x.dt.slice(8)}/${x.dt.slice(5, 7)}.` : ''}` : x.type === 'Astreinte de nuit' ? `${x.tri} J2 et d'astreinte de nuit.` : `${x.tri} ${x.aff}.`;
    const m = x.med, l2 = m ? (m.bria != null ? `Appel du BRIA à ${hH(m.bria)} pour ${m.ind} MEDEVAC.` : `Appel du BRIA pendant les heures d'ouverture ATS pour ${m.ind} MEDEVAC.`) + (m.tot != null ? ` ${m.ind} décolle de Bora à ${hH(m.tot)} LT.` : '') : x.rem.split('\n')[0];
    const ec = m ? (m.ecl.length ? m.ecl.map(e => '* ' + e + '.').join('\n') : '* Aucun écart à la réglementation.') : x.rem.split('\n').slice(1).join('\n');
    return `\n${n} déclenchement :\nS${weekNo(monOf(x.dt))}, ${dd}, ${who}\n${l2}\n${ec}`;
  }).join('\n');
}
function dcaPrint(year, to) {
  const list = derogs(year + '-01-01', to).filter(x => x.rep);
  const w = window.open('', '_blank'); if (!w) return toast('Fenêtre bloquée : autorise les fenêtres pour ce site');
  w.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Récap EVAHs ${SITE.code} ${year}</title><style>@page{size:A4 landscape;margin:10mm}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}body{font:11px Arial,sans-serif;margin:0}h1{font-size:15px;margin:0 0 8px}table{border-collapse:collapse;width:100%}th{background:#eee;font-size:10px;text-align:left}th,td{border:1px solid #9aa;padding:3px 5px;vertical-align:top}td.n{background:#ffc7ce;color:#9c0006}td.f{background:#daeef3;color:#31849b}td.o{background:#fde9d9;color:#e26b0a}td.p{background:#ebf1de;color:#00b050}.rem{white-space:pre-wrap;width:38%}th{border-bottom:2px solid #8064a2}tr:nth-child(even) td{background-color:#e4dfec}tr td.n{background:#ffc7ce}tr td.f{background:#daeef3}tr td.o{background:#fde9d9}tr td.p{background:#ebf1de}</style></head><body>
    <h1>Récap EVAHs ${SITE.code} ${year} — à jour au ${to.split('-').reverse().join('/')}</h1><table><thead><tr><th>Mois</th><th>Sem.</th><th>Jour</th><th>Début 1</th><th>Fin 1</th><th>Immat</th><th>Motif</th><th>ETA / ETD</th><th>CTL affecté</th><th>Trig.</th><th>Type dérog</th><th>Début dérog</th><th>Fin dérog</th><th>Durée</th><th>Écart</th><th>Remarques</th></tr></thead><tbody>
    ${list.map(x => { const r = C(x.dt), d = new Date(x.dt + 'T12:00'); return `<tr><td>${d.toLocaleDateString('fr-FR', { month: 'long' })}</td><td>S.${weekNo(monOf(x.dt))}</td><td>${d.toLocaleDateString('fr-FR', { weekday: 'short' })} ${x.dt.slice(8)}/${x.dt.slice(5, 7)}</td><td>${F(r.tdsStart)}</td><td>${F(r.tdsEnd)}</td><td>${esc(x.immat)}</td><td>${x.motif}</td><td>${esc(x.eta)}</td><td class="${x.aff === 'Nuit' ? 'n' : ''}">${x.aff}</td><td>${x.tri}</td><td class="${/Astreinte/.test(x.type) ? 'n' : x.type === 'Fermeture retardée' ? 'f' : x.type === 'Ouverture anticipée' ? 'o' : x.type === 'Pause écourtée' ? 'p' : ''}">${x.type}</td><td>${F(x.deb)}</td><td>${x.fin != null ? F(x.fin) : ''}</td><td>${x.fin != null ? (x.fin - x.deb) + "'" : ''}</td><td class="${x.ecart === 'oui' ? 'n' : ''}">${x.ecart}</td><td class="rem">${esc(x.rem)}</td></tr>`; }).join('')}
    </tbody></table><script>setTimeout(()=>print(),300)<\/script></body></html>`);
  w.document.close();
}
// heures de nuit (21:00–06:00, comme la colonne « HdN » du classeur des heures effectives)
// comme le classeur : toute l'amplitude de la journée (début → fin, attente comprise) qui tombe entre 21:00 et 06:00
const nightOf = v => { const ws = (v.work || []).filter(w => w.e != null); if (!ws.length) return 0; const s = Math.min(...ws.map(w => w.s)), e = Math.max(...ws.map(w => w.e)); const ov = (a1, b1) => Math.max(0, Math.min(e, b1) - Math.max(s, a1)); return ov(0, 360) + ov(1260, 1800) + ov(2700, 3240); };
// cumul d'un contrôleur sur une période (heures retenues : corrigées par le contrôleur sinon calculées depuis le PV)
const HH = window.HHIST || {}, HH_CUT = '2026-11-30'; // jusqu'au 29/11 (dernière mise à jour du classeur, instruction comprise) : classeur Excel ; après : PV du site
// jours vérifiés avec le chef CA où le PV fait foi plutôt que le classeur
const PV_WINS = (window.REF_FIX || {}).pvwins || {};
const dayVal = (tri, dt) => { if (dt < HH_CUT && !(PV_WINS[tri] || []).includes(dt)) { const x = (HH[tri] || {})[dt]; return x ? { min: x[0], night: x[1] } : null; } const v = hoursOf(tri, dt); if (!v) return null; const h = hRec(dt, tri); return { min: h.val != null && h.val !== '' ? Math.round(+h.val * 60) : v.effective, night: nightOf(v) }; };
function sumHours(tri, from, to) { let min = 0, night = 0, n = 0; for (let dt = from; dt <= to; dt = E.addDays(dt, 1)) { const d = dayVal(tri, dt); if (d) { min += d.min; night += d.night; n++; } } return { min, night, n }; }
const dataStart = () => { const k = Object.values(HH).flatMap(o => Object.keys(o)).sort()[0]; if (k) return k; const ks = Object.keys(S.days || {}).filter(k => S.days[k] && (S.days[k].ats || S.days[k].events || S.days[k].med || S.days[k].insp)).sort(); return ks[0] || '2026-07-27'; };
// saisie OLAFATCO : tout ce qui a plus de 40 jours est réputé saisi par tous les contrôleurs
const toSaisir = (tri, ym) => { const t = todayISO(), out = []; for (let dt = (ym || t.slice(0, 7)) + '-01'; dt < t && dt.slice(0, 7) === (ym || t.slice(0, 7)); dt = E.addDays(dt, 1)) if (hoursOf(tri, dt) && !hRec(dt, tri).ok) out.push(dt); return out; };
const hRec = (dt, tri) => { const h = (S.hours[dt] || {})[tri] || {}; return (dt <= E.addDays(todayISO(), -40) || dt <= ((S.saisiTo || {})[tri] || '')) && !h.ok ? Object.assign({}, h, { ok: true, auto: true }) : h; };
function hoursOf(tri, dt) { const r = C(dt); if (r.empty) return null; const v = r.vac.find(x => x.tri === tri); return v ? v : null; }
VIEWS.heures = () => viewHRS();
function viewHRS() {
  const today = todayISO(), base = hMonth || today.slice(0, 7), [y, m] = base.split('-').map(Number), nd = new Date(y, m, 0).getDate();
  const days = Array.from({ length: nd }, (_, i) => `${base}-${pad(i + 1)}`);
  const people = licAll() ? S.roster.map(r => r.tri) : (S.user ? [S.user] : []); // chef CA et chef CA intérimaire seulement
  const mname = new Date(y, m - 1, 1).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  // prévu : le tableau de service seul (sans extension, ouverture anticipée, MEDEVAC ni relève modifiée)
  const planC = {}, planOf = (tri, dt) => { const r = planC[dt] ||= compute({ tds: effTds(dt) }, dt); if (!r || r.empty) return 0; const x = (r.vac || []).find(q => q.tri === tri); return x ? x.effective / 60 : 0; };
  const rows = people.map(tri => {
    let tot = 0, nOk = 0, nW = 0, plan = 0; for (const dt of days) plan += planOf(tri, dt);
    const cells = days.map(dt => {
      const v = hoursOf(tri, dt), h = hRec(dt, tri);
      if (!v) return `<td class="${dt < today ? '' : 'fut'}"></td>`;
      nW++; const val = h.val != null && h.val !== '' ? +h.val : v.effective / 60; tot += val; if (h.ok) nOk++;
      return `<td class="hv${h.ok ? ' ok' : ''}${h.val != null && h.val !== '' ? ' mod' : ''}${dt > today ? ' fut' : ''}" data-hh="${tri}|${dt}" title="${esc(shortDate(dt))} · effectif ${D(v.effective)} (${DH(v.effective)})${v.pauseTotal ? ' · pauses ' + D(v.pauseTotal) : ''}${h.note ? ' · ' + esc(h.note) : ''}">${val.toFixed(2).replace('.', ',').replace(',00', '')}</td>`;
    }).join('');
    return `<tr><th class="pn">${triTag(tri)}</th>${cells}<td class="tot"><b>${tot.toFixed(2).replace('.', ',')} h</b><span class="note">prévu ${plan.toFixed(2).replace('.', ',')} h${Math.abs(tot - plan) >= .01 ? ` <em class="${tot > plan ? 'hplus' : 'hmoins'}">${tot > plan ? '+' : '−'}${Math.abs(tot - plan).toFixed(2).replace('.', ',')}</em>` : ''}</span><span class="note">${nOk}/${nW} saisis</span></td></tr>`;
  }).join('');
  const dg = licAll() ? derogs(days[0], days[days.length - 1]) : [];
  const dgHTML = !licAll() ? '' : `<div class="box" style="margin-top:22px"><div class="since-h"><h2 style="margin:0">Extensions effectives · ${mname}</h2><span class="note">${dg.length} ligne${dg.length > 1 ? 's' : ''} générée${dg.length > 1 ? 's' : ''} depuis le PV</span><button type="button" class="qk" data-dgx="${days[0]}|${days[days.length - 1]}">⤓ Lignes à coller dans le tableau (Excel)</button></div>
    ${dg.length ? `<div class="scroll"><table class="dgt"><thead><tr><th>Jour</th><th>Immat</th><th>Motif</th><th>ETA / ETD</th><th>CTL</th><th>Type</th><th>Début</th><th>Fin</th><th>Durée</th><th>Écart</th><th>Remarques</th><th>DCA</th></tr></thead><tbody>${dg.map(x => `<tr class="${x.vfy ? 'vfy' : ''}" data-gopv="${x.dt}"><td>${shortDate(x.dt)}</td><td>${esc(x.immat)}${x.vfy ? ' <span class="tag">à vérifier</span>' : ''}</td><td>${x.motif}</td><td>${esc(x.eta)}</td><td>${x.aff} ${triTag(x.tri)}</td><td>${x.type}</td><td>${F(x.deb)}</td><td>${x.fin != null ? F(x.fin) : '—'}</td><td>${x.fin != null ? (x.fin - x.deb) + "'" : ''}</td><td>${x.ecart}</td><td class="rem">${esc(x.rem).replace(/\n/g, '<br>')}${x.note ? `<br><i>${esc(x.note)}</i>` : ''}</td><td>${x.rep ? 'oui' : ''}</td></tr>`).join('')}</tbody></table></div><p class="note">Touche une ligne pour ouvrir le PV du jour et corriger (vol, facteur limitant, heures). Les lignes « à vérifier » viennent de l'import des anciens PV : le n° de vol n'y figurait pas.</p>` : '<div class="empty">Aucune extension ce mois-ci.</div>'}</div>`;
  const lastDay = days[days.length - 1];
  const hdnRows = S.roster.map(r => { let c = 0; for (const dt of days) { if (dt >= today) continue; const x = dayVal(r.tri, dt); if (x && x.night) c += Math.round(x.night / 60 * 100) / 100; } return { tri: r.tri, mat: r.mat || '', nom: (r.last || '').toUpperCase(), pre: r.first || '', tot: Math.round(c * 100) / 100 }; });
  const monthDone = E.addDays(base + '-' + pad(nd), 1) <= today;
  const yr = base.slice(0, 4), MS = ['Janv', 'Févr', 'Mars', 'Avr', 'Mai', 'Juin', 'Juil', 'Août', 'Sept', 'Oct', 'Nov', 'Déc'], dsY = dataStart();
  const hd2 = v => v ? (Math.round(v / 60 * 100) / 100).toFixed(2).replace('.', ',').replace(/,00$/, '').replace(/(,\d)0$/, '$1') : '—';
  const annRows = S.roster.map(r => { const ms = MS.map((_, i) => { const f = `${yr}-${pad(i + 1)}-01`, l = E.addDays(i === 11 ? `${+yr + 1}-01-01` : `${yr}-${pad(i + 2)}-01`, -1); if (f > today) return null; return sumHours(r.tri, f < dsY ? dsY : f, l < today ? l : today); }); const tot = ms.filter(Boolean).reduce((t, s) => ({ min: t.min + s.min, night: t.night + s.night }), { min: 0, night: 0 }); return { r, ms, tot }; });
  const annHTML = !licAll() ? '' : `
    <div class="scroll"><table class="ltab ann"><thead><tr><th>Matricule</th><th>Contrôleur</th>${MS.map(m => `<th>${m}</th>`).join('')}<th>Total</th><th>dont nuit</th><th>Plafond annuel</th></tr></thead><tbody>${annRows.map(x => `<tr><td>${x.r.mat ? esc(x.r.mat) : '<span style="color:var(--warn)">—</span>'}</td><td>${triTag(x.r.tri)} ${esc(((x.r.last || '').toUpperCase() + ' ' + (x.r.first || '')).trim())}</td>${x.ms.map(s => `<td>${s ? hd2(s.min) : ''}</td>`).join('')}<td><b>${hd2(x.tot.min)}</b></td><td>${hd2(x.tot.night)}</td>${capCell(x.tot.min)}</tr>`).join('')}</tbody></table></div>
    <p class="note">Plafond annuel : 1 420 h de travail effectif (arrêté du 08/07/2024, art. 3). Orange à moins de 40 h du plafond, rouge au-delà. Le total ne compte que les heures connues d'ORCA${dsY > yr + '-01-01' ? ` (depuis le ${shortDate(dsY)})` : ''}.</p><p class="note">Année civile ${yr}, jusqu'à aujourd'hui. Données à partir du ${shortDate(dsY)}/${dsY.slice(2, 4)} : classeur jusqu'au 29/11/26, PV ensuite. Change d'année avec les flèches du mois.</p>`;
  const hdnHTML = !licAll() ? '' : `
    ${monthDone ? '' : `<p class="note" style="color:var(--warn)">Mois pas terminé : totaux provisoires.</p>`}
    <table class="ltab"><thead><tr><th>Matricule</th><th>Nom</th><th>Prénom</th><th>Total</th></tr></thead><tbody>${hdnRows.map(x => `<tr><td>${x.mat ? esc(x.mat) : '<span style="color:var(--warn)">à saisir</span>'}</td><td>${esc(x.nom)}</td><td>${esc(x.pre)}</td><td><b>${String(x.tot).replace('.', ',')}</b></td></tr>`).join('')}</tbody></table>
    <p class="note">Somme des heures de nuit (21:00–06:00) de chaque jour, arrondies au centième comme dans le classeur. Matricules : Réglages.</p>
    <button type="button" class="btn" data-hdn="${base}">⬇ Télécharger le relevé (Word)</button>`;
  const dcaHTML = !licAll() ? '' : `<div class="box" style="margin-top:16px"><div class="since-h"><h2 style="margin:0">Report DCA · ${mname}</h2><span class="note">mail mensuel au chef DCA (NDS 2023-080) : EVAH et dérogations exceptionnelles</span></div>
    <textarea id="dcatxt" class="dcatxt" readonly>${esc(dcaMail(days[0], lastDay))}</textarea>
    <div class="xbtns"><button type="button" class="qk" data-dca="copy">Copier le texte du mail</button><button type="button" class="qk" data-dca="pdf|${base.slice(0, 4)}|${recapTo(base.slice(0, 4))}">Récap EVAHs ${base.slice(0, 4)} (PDF)</button></div><p class="note">Le PDF s'ouvre prêt à imprimer : choisis « Enregistrer au format PDF », puis joins-le au mail.</p></div>`;
  // cartes par contrôleur + détail du contrôleur choisi (le reste reste accessible, replié)
  if (!people.includes(hSel)) hSel = people.includes(S.user) ? S.user : people[0];
  const stat = tri => { let tot = 0, nOk = 0, nW = 0; const list = []; for (const dt of days) { const v = hoursOf(tri, dt); if (!v) continue; const h = hRec(dt, tri); const val = h.val != null && h.val !== '' ? +h.val : v.effective / 60; nW++; if (dt <= today) tot += val; if (h.ok) nOk++; list.push({ dt, v, h, val }); }
    const ex = dg.filter(x => x.tri === tri), exMin = ex.filter(x => x.fin != null && x.motif !== 'EVAH').reduce((t, x) => t + x.fin - x.deb, 0), ev = ex.filter(x => x.motif === 'EVAH');
    let plan = 0, planTD = 0; for (const dt of days) { const p = planOf(tri, dt); plan += p; if (dt <= today) planTD += p; }
    return { tri, tot, nOk, nW, list, ex, exMin, ev, plan, planTD }; };
  const stats = people.map(stat), cur = stats.find(s => s.tri === hSel);
  // carte simple : heures effectives à ce jour sur heures prévues à ce jour, puis extensions et EVAH du mois ; jours à saisir en petit
  const cards = stats.map(s => { const nx = s.ex.filter(x => x.motif !== 'EVAH').length, ts = toSaisir(s.tri, base), pct = s.planTD ? Math.min(100, Math.round(100 * s.tot / s.planTD)) : 0;
    return `<button type="button" class="hcard hc2${s.tri === hSel ? ' on' : ''}" data-hsel="${s.tri}"><div class="hc-h">${triTag(s.tri)}<span>${esc((nameOf(s.tri) || '').split(' ')[0] || '')}</span></div>
    <b class="hc2-big">${s.tot.toFixed(2).replace('.', ',')} h</b><span class="hc2-l">effectives à ce jour sur <b>${s.planTD.toFixed(2).replace('.', ',')} h</b> prévues</span>
    <div class="hc2-c"><span class="${nx ? 'on' : ''}">${nx} ext.</span><span class="${s.ev.length ? 'on ev' : ''}">${s.ev.length} EVAH</span></div>
    ${ts.length ? `<span class="hc2-todo">${ts.length} jour(s) à saisir${isChef() && s.tri !== S.user ? ` · <span class="hc-relance" role="button" tabindex="0" data-hrel="${s.tri}|${base}">relancer</span>` : ''}</span>` : ''}</button>`; }).join('');
  const cpt = !cur ? '' : (() => { const t = cur.tri, d0 = dow(today), mon = E.addDays(today, -((d0 + 6) % 7)), ds = dataStart(), q = ((S.lic || {})[t] || {}).mu ? S.lic[t].mu.anniv : null;
    const fmt = s => `<b>${DH(s.min)}</b><span class="nt">☾ ${DH(s.night)} de nuit</span>`;
    const yrs = []; if (q) { let a0 = q; while (a0 <= today) { const a1 = E.addDays((+a0.slice(0, 4) + 1) + a0.slice(4), -1); if (a0 >= ds) yrs.push([a0, a1 < today ? a1 : today]); a0 = (+a0.slice(0, 4) + 1) + a0.slice(4); } }
    const tot = sumHours(t, q && q > ds ? q : ds, today);
    return `<div class="box hcpt"><h3>${triTag(t)} Compteur d'heures effectives</h3><div class="hk">
      <div><span class="l">Cette semaine</span>${fmt(sumHours(t, mon, today))}</div>
      <div><span class="l">${base === today.slice(0, 7) ? 'Ce mois' : mname.charAt(0).toUpperCase() + mname.slice(1)}</span>${fmt(sumHours(t, base + '-01', base === today.slice(0, 7) ? today : base + '-' + pad(nd)))}</div>
      <div><span class="l">${today.slice(0, 4)}</span>${fmt(sumHours(t, today.slice(0, 4) + '-01-01', today))}</div>
      ${yrs.length ? (() => { const a0 = yrs[yrs.length - 1][0], s = sumHours(t, a0 > ds ? a0 : ds, today); return `<div class="mu"><span class="l">Total MU année en cours</span><b>${(s.min / 60).toFixed(2).replace('.', ',')} h</b><span class="nt">☾ ${DH(s.night)} de nuit</span><span>depuis le ${shortDate(a0)}/${a0.slice(2, 4)}</span></div>`; })() : ''}</div>
      ${yrs.length ? `<table class="ltab hy"><thead><tr><th>Année de qualification</th><th>Heures</th><th>dont nuit</th></tr></thead><tbody>${yrs.map(([a0, a1]) => { const s = sumHours(t, a0 > ds ? a0 : ds, a1); return `<tr><td>${shortDate(a0)}/${a0.slice(2, 4)} → ${shortDate(a1)}/${a1.slice(2, 4)}</td><td><b>${DH(s.min)}</b></td><td>${DH(s.night)}</td></tr>`; }).join('')}</tbody></table>` : ''}
      <p class="note">Heures de nuit : 21:00–06:00. Jusqu'au 29/11/26 : heures reprises du classeur des heures effectives (instruction comprise) ; depuis le 30/11/26 : calculées depuis les PV. Rien n'est compté avant le ${shortDate(ds)}/${ds.slice(2, 4)}.</p></div>`; })();
  const detail = !cur ? '' : cpt + `<div class="hdet"><div class="box"><h3>${triTag(cur.tri)} Heures jour par jour</h3><ul class="hlist">${cur.list.map(o => `<li class="${o.h.ok ? 'ok' : ''}${o.dt > today ? ' fut' : ''}" data-hh="${cur.tri}|${o.dt}"><span class="d">${DJ[dow(o.dt)]} ${shortDate(o.dt)}</span><span class="w">${o.v.work.filter(w => w.e != null).map(w => `<span>${F(w.s)}–${F(w.e)}</span>`).join(' ')}</span><b>${o.val.toFixed(2).replace('.', ',')} h${nightOf(o.v) ? `<small class="nt"> · nuit ${DH(nightOf(o.v))}</small>` : ''}</b><span class="st">${o.dt > today ? 'prévu' : o.dt === today && !o.h.ok ? 'en cours' : o.h.ok ? '✓ saisi' : o.h.val != null && o.h.val !== '' ? 'corrigé' : 'à saisir'}</span></li>`).join('') || '<li class="note">Aucune vacation ce mois-ci.</li>'}</ul><p class="note">Touche un jour pour confirmer ou corriger.</p></div>
    ${licAll() ? `<div class="box"><h3>Extensions et dérogations</h3>${cur.ex.length ? `<ul class="xlist">${cur.ex.map(x => `<li class="${x.motif === 'EVAH' ? 'ev' : ''}" data-gopv="${x.dt}"><span class="d">${DJ[dow(x.dt)]} ${shortDate(x.dt)}</span><span><b>${esc(x.immat || '?')}</b> · ${x.type}${x.eta ? ' · ' + esc(x.eta) : ''}</span><b>${x.fin != null ? (x.fin - x.deb) + "'" : '—'}</b>${x.ecart === 'oui' ? '<span class="tag">écart</span>' : ''}${x.vfy ? '<span class="tag">à vérifier</span>' : ''}</li>`).join('')}</ul>` : '<p class="note">Aucune ce mois-ci.</p>'}</div>` : ''}</div>`;
  // envois mensuels du chef : mois choisi s'il est terminé, sinon le mois précédent
  const curYm = today.slice(0, 7), pm = new Date(+curYm.slice(0, 4), +curYm.slice(5) - 2, 1), sendYm = base < curYm ? base : pm.getFullYear() + '-' + pad(pm.getMonth() + 1);
  const sy = +sendYm.slice(0, 4), sm = +sendYm.slice(5), sLast = `${sendYm}-${pad(new Date(sy, sm, 0).getDate())}`, sName = new Date(sy, sm - 1, 1).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  const sent = (S.sent || {})[sendYm] || {};
  const ENV = [
    { k: 'dca', t: 'Report DCA', d: 'Mail au chef DCA + récap EVAHs en pièce jointe', ic: '✉', act: `<button type="button" class="qk" data-dcam="${sendYm}-01|${sLast}">Copier le mail</button><button type="button" class="qk" data-dca="pdf|${sendYm.slice(0, 4)}|${recapTo(sendYm.slice(0, 4))}">Récap EVAHs (PDF)</button>` },
    { k: 'ext', t: 'Extensions effectives', d: 'Fichier Excel à coller dans le tableau', ic: '▦', act: `<button type="button" class="qk" data-dgx="${sendYm}-01|${sLast}">Télécharger (Excel)</button>` },
    { k: 'hdn', t: 'Relevé des heures de nuit', d: 'Document Word à signer', ic: '☾', act: `<button type="button" class="qk" data-hdn="${sendYm}">Télécharger (Word)</button>` }];
  const nTodo = ENV.filter(x => !sent[x.k]).length;
  const envHTML = !licAll() ? '' : `<section class="envm ${nTodo ? 'todo' : 'done'}"><div class="envh"><h2>Envois mensuels · ${sName.charAt(0).toUpperCase() + sName.slice(1)}</h2><span class="envc">${nTodo ? nTodo + ' à envoyer' : '✓ Tout est envoyé'}</span></div>
    <div class="envg">${ENV.map(x => `<div class="envi ${sent[x.k] ? 'ok' : ''}"><div class="envt"><span class="envic">${x.ic}</span><div><b>${x.t}</b><span>${x.d}</span></div></div>
      <div class="enva">${x.act}<button type="button" class="qk envd${envOpen === x.k && base === sendYm ? ' on' : ''}" data-envd="${x.k}|${sendYm}">${envOpen === x.k && base === sendYm ? 'Masquer le détail' : 'Voir le détail'}</button></div><div class="envf">${sent[x.k] ? `<button type="button" class="envs ok" data-envs="${sendYm}|${x.k}">✓ Envoyé le ${shortDate(sent[x.k])}</button>` : `<button type="button" class="envs" data-envs="${sendYm}|${x.k}">Marquer envoyé</button>`}</div></div>`).join('')}</div>${envOpen && base === sendYm ? `<div class="envp">${envOpen === 'dca' ? dcaHTML : envOpen === 'ext' ? dgHTML : hdnHTML}</div>` : ''}</section>`;
  return `<div class="top"><h1>Heures effectives</h1><div class="datenav"><button data-hm="-1" aria-label="Mois précédent">◀</button><b class="cap" style="min-width:150px;text-align:center">${mname}</b><button data-hm="1" aria-label="Mois suivant">▶</button></div></div>
  ${licAll() ? `<p class="note" style="margin:-4px 0 12px">Rapports mensuels (Récap EVAH, extensions, heures de nuit, statistiques) : dans <a href="#exports">Envois aux subdivisions</a>.</p>` : ''}
  ${people.length ? `<div class="hcards">${cards}</div>${detail}
  ${licAll() ? `<div class="box htabs"><div class="tabbar"><button type="button" class="${hTab === 'grid' ? 'on' : ''}" data-htab="grid">Grille du mois</button><button type="button" class="${hTab === 'ann' ? 'on' : ''}" data-htab="ann">Bilan annuel ${base.slice(0, 4)}</button></div>${hTab === 'ann' ? annHTML : `<div class="scroll" data-defil="hrs${base}"><table class="prevt hrs"><thead><tr><th class="pn"></th>${days.map(dt => `<th class="${[0, 6].includes(dow(dt)) ? 'we' : ''}${dt === today ? ' td' : ''}"><span>${['D', 'L', 'M', 'M', 'J', 'V', 'S'][dow(dt)]}</span>${+dt.slice(8)}</th>`).join('')}<th class="tot">Total</th></tr></thead><tbody>${rows}</tbody></table></div>
  <div class="pleg"><span><i class="hl-ok"></i>Saisi</span><span><i class="hl-mod"></i>Corrigé</span><span><i class="hl-fut"></i>À venir</span></div>`}</div>` : ''}` : '<div class="empty">Choisis ton trigramme (Connecté).</div>'}`;
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-hm]'); if (b) { const base = hMonth || todayISO().slice(0, 7); const [y, m] = base.split('-').map(Number); const d0 = new Date(y, m - 1 + +b.dataset.hm, 1); hMonth = d0.getFullYear() + '-' + pad(d0.getMonth() + 1); return render(); }
  const ht = e.target.closest('[data-htab]'); if (ht) { hTab = ht.dataset.htab; return render(); }
  const ed = e.target.closest('[data-envd]'); if (ed) { const [k, ym] = ed.dataset.envd.split('|'); const same = envOpen === k && (hMonth || todayISO().slice(0, 7)) === ym; hMonth = ym; envOpen = same ? null : k; return render(); }
  const hr = e.target.closest('[data-hrel]'); if (hr) { e.stopPropagation(); const [tri, ym] = hr.dataset.hrel.split('|'), ts = toSaisir(tri, ym); if (!ts.length) return;
    notify(tri, `Heures à saisir dans OLAFATCO : ${ts.length} jour(s) (${ts.map(shortDate).join(', ')}). Coche-les dans Heures effectives une fois saisis.`, 'heures'); save(); return toast('Relance envoyée à ' + tri); }
  const es = e.target.closest('[data-envs]'); if (es) { const [ym, k] = es.dataset.envs.split('|'); S.sent ||= {}; S.sent[ym] ||= {}; if (S.sent[ym][k]) delete S.sent[ym][k]; else S.sent[ym][k] = todayISO(); save(); return render(); }
  const dm = e.target.closest('[data-dcam]'); if (dm) { const [f0, t0] = dm.dataset.dcam.split('|'), txt = dcaMail(f0, t0); const ok = () => toast('Texte du mail copié'); try { if (navigator.clipboard) navigator.clipboard.writeText(txt).then(ok, () => { const ta = document.createElement('textarea'); ta.value = txt; document.body.append(ta); ta.select(); document.execCommand('copy'); ta.remove(); ok(); }); else { const ta = document.createElement('textarea'); ta.value = txt; document.body.append(ta); ta.select(); document.execCommand('copy'); ta.remove(); ok(); } } catch (err) { toast('Copie impossible'); } return; }
  const hd = e.target.closest('[data-hdn]'); if (hd) { if (typeof exportHDN !== 'function') return toast('Export indisponible'); const ym = hd.dataset.hdn, [yy, mm] = ym.split('-').map(Number), nd2 = new Date(yy, mm, 0).getDate(), td = todayISO();
    const rows = S.roster.map(r => { let c = 0; for (let i = 1; i <= nd2; i++) { const dt = ym + '-' + pad(i); if (dt >= td) continue; const x = dayVal(r.tri, dt); if (x && x.night) c += Math.round(x.night / 60 * 100) / 100; } return { mat: r.mat || '', nom: (r.last || '').toUpperCase(), pre: r.first || '', tot: String(Math.round(c * 100) / 100) }; });
    const nx = new Date(yy, mm, 1), date = '01/' + pad(nx.getMonth() + 1) + '/' + nx.getFullYear();
    const mois = new Date(yy, mm - 1, 1).toLocaleDateString('fr-FR', { month: 'long' }).toUpperCase() + ' ' + yy;
    return toast('Téléchargé : ' + exportHDN(rows, mois, date)); }
  const hs = e.target.closest('[data-hsel]'); if (hs) { hSel = hs.dataset.hsel; return render(); }
  const c = e.target.closest('[data-hh]'); if (!c) return;
  const [tri, dt] = c.dataset.hh.split('|');
  if (tri !== S.user && !isChef()) return toast('Tu ne peux cocher que tes heures');
  const v = hoursOf(tri, dt), h = hRec(dt, tri);
  modal(`Heures du ${shortDate(dt)} · ${tri}`, `<dl class="kv"><dt>Vacations</dt><dd>${v.work.map(w => F(w.s) + '–' + (w.e == null ? '…' : F(w.e))).join(', ')}</dd><dt>Pauses</dt><dd>${v.pause.map(p => F(p.s) + '–' + F(p.e)).join(', ') || '—'}</dd><dt>Travail effectif (PV)</dt><dd>${D(v.effective)}</dd></dl>
  <div class="fg" style="margin-top:10px"><div><label for="hval">Heures retenues (décimal)</label><input id="hval" name="val" inputmode="decimal" value="${esc(h.val != null && h.val !== '' ? String(h.val).replace('.', ',') : '')}" placeholder="${(v.effective / 60).toFixed(2).replace('.', ',')}"></div><div><label for="hnote">Commentaire</label><input id="hnote" name="note" value="${esc(h.note || '')}"></div></div>
  ${dt >= todayISO() ? `<p class="note">Journée en cours : à saisir sur OLAFATCO à partir de demain (un MEDEVAC de nuit peut encore la modifier).</p>` : `<label class="seg"><input type="checkbox" name="ok" ${h.ok ? 'checked' : ''}><span>Saisi sur OLAFATCO</span></label>`}`, f => {
    const val = f.val.trim() === '' ? '' : parseFloat(f.val.replace(',', '.'));
    if (val !== '' && (isNaN(val) || val < 0 || val > 24)) return toast('Valeur invalide'), false;
    S.hours[dt] ||= {}; const before = JSON.stringify(h);
    S.hours[dt][tri] = { val, note: f.note.trim(), ok: dt >= todayISO() ? false : f.ok, by: S.user, at: stamp() };
    log(day(dt), 'heures', `Heures ${tri}`, before, JSON.stringify(S.hours[dt][tri]));
  });
});



// plafond annuel de travail effectif (arrêté du 08/07/2024, art. 3)
const capCell = min => { const hd2 = v => (Math.round(v / 60 * 100) / 100).toFixed(2).replace('.', ',').replace(/,00$/, '').replace(/(,\d)0$/, '$1') + ' h', cap = 1420 * 60, r = cap - min, c = r < 0 ? 'r' : r < 40 * 60 ? 'o' : ''; return `<td class="cap ${c}"><span class="capb"><i style="width:${Math.min(100, Math.round(min / cap * 100))}%"></i></span>${r < 0 ? '⚠ +' + hd2(-r) : 'reste ' + hd2(r)}</td>`; };
// =====================================================================
// RÈGLES DU TDS (NDS_DCA 2025-100 + règles locales) et contrôle des TdS
// =====================================================================
const RULES_TXT = [
  ['Organisation du service', [
    ['2 contrôleurs par jour (besoin en capacité BC = 2).', 'NDS §2.6'],
    ['Une vacation J1 le matin (AM) et une vacation J2 l\'après-midi (PM).', 'NDS §2.1'],
    ['Horaires des vacations : ceux du TdS validé.', 'TdS'],
    ['Effectif opérationnel de référence : 5 contrôleurs.', 'NDS §1.1'],
    ['Montées décalées et départs anticipés interdits.', 'NDS §2.11']]],
  ['Pauses et tenue de poste', [
    ['Pause minimale : 30 minutes.', 'NDS §2.10'],
    ['Pause déjeuner minimale : 45 minutes.', 'NDS §2.10'],
    ['Tenue de poste maximale : 6 heures d\'affilée.', 'NDS §2.10'],
    ['Pauses ≥ 13 % des vacations programmées sur la semaine (hors forfait relève).', 'NDS §2.4'],
    ['Pause ou tenue de poste non respectée : FNE et mention au cahier de marche.', 'NDS §2.10'],
    ['Repos d\'au moins 11 h après une période de service : pas de PM suivi d\'un AM le lendemain.', 'Arrêté du 08/07/2024, art. 25'],
    ['5 jours de travail consécutifs au maximum.', 'Arrêté du 08/07/2024, art. 25'],
    ['Repos hebdomadaire : 35 h consécutives sur 7 jours glissants (2 jours consécutifs sans vacation de nuit).', 'Arrêté du 08/07/2024, art. 25'],
    ['7 jours glissants : 44 h de vacations au maximum (hors forfait de relève et de prise de consigne), et 48 h de travail effectif au maximum. Les extensions horaires comptent.' + (SITE.liste ? ` ${SITE.nom} est en liste ${SITE.liste}.` : ''), 'Arrêté du 08/07/2024, art. 25 et 27'],
    ['Moyenne de 44 h de travail effectif au maximum sur 12 semaines consécutives.', 'Arrêté du 08/07/2024, art. 25'],
    ['Durée annuelle : 1 420 h de travail effectif au maximum.', 'Arrêté du 08/07/2024, art. 3'],
    ['Au plus 64 h par an au-delà de 32 h par semaine (hors briefing et forfait de relève).', 'Arrêté du 08/07/2024, art. 24'],
    ['Extension horaire acceptée jusqu\'à 10 h d\'amplitude de vacation, pauses comprises. Tenue de poste sans pause au-delà de 6 h : FNE et mention au cahier de marche.', 'Pratique locale · NDS §2.10'],
    ['Vacation de jour : 10 h maximum, 5 h minimum.', 'Arrêté du 08/07/2024, art. 25'],
    ['Au plus une période de service sur deux sur le cycle (14 vacations sur 28 jours).', 'Arrêté du 08/07/2024, art. 24']]],
  ['Effectif dégradé', [
    ['1 seul contrôleur : vacation J3 de 10 h avec 1 h 20 de pause.', 'NDS §2.9, annexe 1'],
    ['Pendant la pause J3 : services ATS fermés, NOTAM publié.', 'NDS §2.9'],
    ['Aucun contrôleur : fermeture des services ATS, NOTAM publié.', 'NDS §2.9'],
    ['Avant publication du TdS : pas plus d\'un jour sur deux sur le cycle.', 'NDS §2.9'],
    ['Après publication : maintenir le TdS avec un volontaire, dans le respect des butées fatigue.', 'NDS §2.9'],
    ['Prévenir le RPO, le gestionnaire et les usagers (NOTAM).', 'NDS §2.9']]],
  ['Cycle et publication du TdS', [
    ['Cycle de travail de 28 jours.', 'NDS §1.1, annexe 2'],
    ['Date limite de dépôt des congés : J-35.', 'NDS §2.12'],
    ['TdS établi au plus tard à J-30.', 'NDS §2.12'],
    ['TdS publié par messagerie et archivé sur le réseau du service.', 'NDS §2.12'],
    ['Préavis de grève : TdS figé à la date limite.', 'NDS §6']]],
  ['Absences et congés', [
    [`${MAX_ABS} absents maximum le même jour, tous motifs confondus (congé, stage, formation, mission, bureau, intérim).`, 'Règle locale (NDS §2.5)'],
    ['Un off demandé est un repos : il ne compte pas dans les absences.', 'Règle locale'],
    ['Premier arrivé, premier servi.', 'Règle locale'],
    ['Congés : 8 semaines par an (56 jours, J1 à J56/56).', 'NDS §3.1'],
    ['Congés posés par paires service + repos, sur le cycle.', 'NDS §3.1'],
    ['31 jours d\'absence consécutifs maximum (hors CCA).', 'NDS §3.1'],
    ['Congés de l\'année N à prendre avant le dernier dimanche des vacances de février N+1.', 'NDS §3.2'],
    ['Été : 14 jours consécutifs garantis (01/07–31/08) si demandés avant le 01/05.', 'NDS §3.4']]],
  ['Remplacements, permutations, absences inopinées', [
    ['Accord préalable du chef CA (ou chef CA par intérim, chef DCA, RPO).', 'NDS §4'],
    ['Demande transmise avant le début de la vacation.', 'NDS §4'],
    ['Toute modification donne lieu à un nouveau TdS publié.', 'NDS §4, §2.12'],
    ['Absence imprévue : renfort volontaire.', 'NDS §2.14'],
    ['Prévenir sans délai le chef CA, le chef DCA ou le RPO.', 'NDS §2.14']]],
  ['Autres', [
    ['Recyclages des détenteurs de la MU publiés au TdS.', 'NDS §2.13'],
    ['Récupérations : voir la note DSNA spécifique.', 'NDS §5, note DSNA du 05/05/2025'],
    [SITE.serviceMin ? `${SITE.nom} est soumis au service minimum.` : `${SITE.nom} n'est pas soumis au service minimum.`, 'NDS §6']]]
];
let rn = 0;
const rulesBox = () => { rn = 0; return `<details class="box rulesbox"><summary><b>Règles du tableau de service</b> <span class="note">· Note de service NDS_DCA 2025-100 du 25/11/2025 (en vigueur au 29/12/2025) et règles locales</span></summary>${RULES_TXT.map(([t, items]) => `<h3 class="rh">${esc(t)}</h3><ol class="rl" start="${rn + 1}">${items.map(([txt, ref, conf]) => { rn++; return `<li><span>${esc(txt)}${conf ? ' <span class="aconf">à confirmer</span>' : ''}</span><span class="ref">${esc(ref)}</span></li>`; }).join('')}</ol>`).join('')}</details>`; };
function auditDoc(doc) {
  const issues = [];
  for (let i = 0; i < doc.weeks.length * 7; i++) {
    const dt = E.addDays(doc.from, i);
    for (const r of checkDay(dt)) if (!r.ok && !r.info) issues.push({ dt, msg: r.msg });
    const ab = absentsOn(dt); if (ab.length > MAX_ABS) issues.push({ dt, msg: `${ab.length} absents (${ab.join(', ')}) pour ${MAX_ABS} maximum` });
  }
  for (let w = 0; w < doc.weeks.length; w++) { const mon = E.addDays(doc.from, w * 7); for (const r of S.roster) { const ratio = weekRatio(r.tri, mon); if (ratio != null && ratio < 0.13) issues.push({ dt: mon, msg: `${r.tri} : pauses = ${(ratio * 100).toFixed(1).replace('.', ',')} % des vacations sur la semaine (13 % minimum)` }); } }
  return issues;
}
function auditHTML() {
  return `<div class="box"><h2>Contrôle des TdS</h2>${TD.docs.map(doc => { const is = auditDoc(doc); return `<div class="aud"><b>${esc(doc.ref)} · ${esc(doc.version)}</b> ${is.length ? `<span class="chip" style="background:#b3261e;color:#fff">${is.length} point(s)</span><ul class="rules">${is.map(x => `<li class="ko">✗ ${shortDate(x.dt)} · ${esc(x.msg)}</li>`).join('')}</ul>` : '<span class="chip c">Toutes les règles vérifiées sont respectées</span>'}</div>`; }).join('')}<p class="note">Vérifié jour par jour : 2 contrôleurs distincts, disponibilité (congés, stages, colonne Absents), tenue de poste ≤ 6 h, pauses ≥ 30 min, 2 absents maximum ; par semaine : pauses ≥ 13 % des vacations.</p></div>`;
}


// ---- Demande de remplacement / switch directement sur le TdS
function shiftState(dt, tri) {
  const me = S.user, today = todayISO();
  if (dt < today || isPropDay(dt)) return '';
  if (!dA) return tri === me ? ' pick mine' : '';
  if (dt === dA && tri === me) return ' chosen';
  if (dB === dt && tri === dWith) return ' chosen';
  // switch : vacation d'un collègue un jour où je ne travaille pas
  if (tri !== me && !slotOf(me, dt) && dt !== dA) return ' pick';
  return '';
}

// propositions automatiques conformes aux règles (remplacement puis switch ±14 jours)
function suggestions(me, d0) {
  const today = todayISO(), out = [];
  for (const r of S.roster) { const t = r.tri; if (t === me || slotOf(t, d0)) continue; const q = { type: 'remp', by: me, with: t, dateA: d0, dateB: '' }; const ko = reqChecks(q).filter(x => !x.ok && !x.info); out.push({ q, ko, dist: 0 }); }
  for (let k = -14; k <= 14; k++) {
    const dt = E.addDays(d0, k); if (!k || dt < today || slotOf(me, dt)) continue;
    const et = effTds(dt); if (!et || isPropDay(dt)) continue;
    for (const c of et.ctrls) { if (c.tri === me || !c.tri) continue; const q = { type: 'switch', by: me, with: c.tri, dateA: d0, dateB: dt }; const ko = reqChecks(q).filter(x => !x.ok && !x.info); out.push({ q, ko, dist: Math.abs(k) }); }
  }
  return out.sort((x, y) => x.ko.length - y.ko.length || (x.q.type === 'switch' ? -1 : 1) - (y.q.type === 'switch' ? -1 : 1) || x.dist - y.dist);
}
function demandPanel() {
  const me = S.user;
  if (!dA) return `<div class="dpanel"><b>1.</b> Touche une de <b>tes vacations</b> (encadrées) à céder. <span class="note">Les jours passés et les vacations des autres ne sont pas sélectionnables à cette étape.</span></div>`;
  const others = S.roster.map(r => r.tri).filter(t => t !== me && !slotOf(t, dA));
  const sg = suggestions(me, dA), okSg = sg.filter(s => !s.ko.length);
  const sBtn = s => `<button class="sug${dWith === s.q.with && (dB || '') === (s.q.dateB || '') ? ' on' : ''}" data-sugg="${s.q.with}|${s.q.dateB}">${s.q.type === 'remp' ? `${triTag(s.q.with)} prend ta vacation` : `tu prends le ${slotOf(s.q.with, s.q.dateB)} de ${triTag(s.q.with)} le ${shortDate(s.q.dateB)}`}</button>`;
  const okSw = okSg.filter(s => s.q.type === 'switch'), okRe = okSg.filter(s => s.q.type === 'remp');
  const sgHTML = okSg.length ? `<div><b>Solutions conformes trouvées</b> <span class="note">(toutes les règles vérifiées sont respectées)</span>
    <div class="sgrp"><span class="tag">Switchs (${okSw.length})</span>${okSw.length ? `<div class="sugs">${okSw.slice(0, 10).map(sBtn).join('')}${okSw.length > 10 ? `<span class="note">+${okSw.length - 10} autres, plus éloignés</span>` : ''}</div>` : '<span class="note">aucun switch conforme à ±14 jours</span>'}</div>
    <div class="sgrp"><span class="tag">Remplacements (${okRe.length})</span>${okRe.length ? `<div class="sugs">${okRe.map(sBtn).join('')}</div>` : '<span class="note">aucun remplacement conforme</span>'}</div></div>`
    : `<div class="rbox ko"><b>Aucune solution conforme aux règles</b> parmi les remplacements et les switchs à ±14 jours.<div class="note">Principaux blocages : ${esc([...new Set(sg.flatMap(s => s.ko.map(k => k.msg.replace(/^\d\d\/\d\d [·:] /, '').replace(/ · (NDS|arrêté).*$/, ''))))].slice(0, 4).join(' ; '))}</div><div class="acts" style="margin-top:8px"><button class="pri" data-daide>Demander au chef CA de trouver une solution</button></div></div>`;
  let html = `<div class="dpanel"><div class="dsteps"><div><b>1.</b> Tu cèdes : ${triTag(me)} ${slotOf(me, dA)} du <b>${longDate(dA)}</b> <button class="ghost" data-dreset>changer</button></div>${sgHTML}
  <div><b>2.</b> Ou choisis toi-même. <b>Remplacement</b> : le collègue qui prend ta vacation <span class="chips" style="display:inline-flex">${others.map(t => `<button class="fchip${!dB && dWith === t ? ' on' : ''}" data-dwith="${t}" style="--c:${color(t)}"><span class="dot"></span>${t}</button>`).join('') || '<span class="note">aucun collègue libre ce jour</span>'}</span><br><span class="note">ou <b>switch</b> : touche dans le tableau la vacation d'un collègue (un jour où tu ne travailles pas) que tu prends en échange.</span></div></div>`;
  if (dWith) {
    const q = { type: dB ? 'switch' : 'remp', by: me, with: dWith, dateA: dA, dateB: dB || '' };
    const rs = reqChecks(q), ko = rs.filter(r => !r.ok && !r.info).length;
    html += `<div class="dprev"><div class="dh"><b>3. ${q.type === 'switch' ? 'Switch' : 'Remplacement'} avec ${triTag(dWith)}</b></div>${beforeAfter(q)}${rulesSummary(rs)}
    <div class="fg" style="margin-top:8px"><div><label for="dmotif">Motif (facultatif)</label><input id="dmotif" maxlength="200"></div></div>
    <div class="acts"><button class="pri" data-dsend>Envoyer à ${esc(dWith)}</button><button data-dreset>Recommencer</button></div><p class="note">Ensuite : ${esc(dWith)} accepte, puis le chef CA valide. Le TdS n'est modifié qu'après validation.</p></div>`;
  }
  return html + '</div>';
}
document.addEventListener('click', e => {
  if (e.target.closest('[data-dmode-go]')) { dMode = false; chefEdit = true; editKind = 'sw'; editSess = uid(); dA = dB = dWith = null; tdsMode = 'per'; location.hash = 'tds'; return render(); }
  if (e.target.closest('[data-dmode]')) { dMode = !dMode; dA = dB = dWith = null; tdsMode = 'per'; return render(); }
  const otd = e.target.closest('[data-opentds]'); if (otd) { date = otd.dataset.opentds; dMode = false; tdsMode = 'per'; location.hash = 'tds'; return render(); }
  if (e.target.closest('[data-dreset]')) { dA = dB = dWith = null; return render(); }
  const sgb = e.target.closest('[data-sugg]'); if (sgb) { const [t, d2] = sgb.dataset.sugg.split('|'); dWith = t; dB = d2 || null; return render(); }
  if (e.target.closest('[data-daide]')) {
    const q = { id: uid(), type: 'aide', by: S.user, with: '', dateA: dA, dateB: '', motif: '', status: 'chef', at: stamp(), hist: [{ at: stamp(), by: S.user, what: "Demande d'aide au chef CA (aucune solution conforme)" }] };
    S.requests.push(q); notify('chef', `${q.by} ne peut pas assurer son ${slotOf(q.by, q.dateA)} du ${shortDate(q.dateA)} : aucun remplacement ni switch conforme trouvé`, 'gestion'); save();
    toast('Demande envoyée au chef CA'); dMode = false; dA = dB = dWith = null; location.hash = 'demandes'; return render();
  }
  const w = e.target.closest('[data-dwith]'); if (w) { dWith = w.dataset.dwith; dB = null; return render(); }
  const s = e.target.closest('[data-shift]'); if (s) { e.stopPropagation(); const [dt, tri] = s.dataset.shift.split('|'); if (tri === S.user) { dA = dt; dB = dWith = null; } else { dB = dt; dWith = tri; } return render(); }
  if (e.target.closest('[data-dsend]')) {
    const q = { id: uid(), type: dB ? 'switch' : 'remp', by: S.user, with: dWith, dateA: dA, dateB: dB || '', motif: ($('#dmotif') || {}).value || '', status: 'col', at: stamp(), hist: [{ at: stamp(), by: S.user, what: 'Demande envoyée au collègue' }] };
    S.requests.push(q); notify(q.with, `${q.by} te demande : ${reqLabel(q)}`, 'demandes'); save();
    toast('Demande envoyée à ' + q.with); dMode = false; dA = dB = dWith = null; location.hash = 'demandes'; render();
  }
}, true);

// ---------- Propositions de TdS (V0, jaune) → avis des contrôleurs → validation (V1, vert)
const BASE_DOCS = TD.docs.slice();
for (const d of BASE_DOCS) d.status ||= 'val';
// couleurs du TdS Excel (mise en forme conditionnelle du fichier de BDS), demandées le 18/12
const XL_COL = { BDS: ['#CCC1DA', '#403152'], ANS: ['#D7E4BD', '#008000'], TNS: ['#FCD5B5', '#984807'], BQT: ['#FFCCFF', '#FF0000'], RPM: ['#B7DEE8', '#0070C0'], ADE: ['#FFFF99', '#FF9900'] };
{ S.mig ||= {}; if (!S.mig.xlcol) { S.mig.xlcol = 1; for (const r of S.roster) if (XL_COL[r.tri]) { r.color = XL_COL[r.tri][0]; r.txt = XL_COL[r.tri][1]; } save(); } }
// corrections de l'historique, d'après les explications du chef CA (relèves hors TdS non visibles dans les PV importés)
const HIST_FIX = (window.REF_FIX || {}).hist || {};
for (const [dt, fx] of Object.entries(HIST_FIX)) { S.mig ||= {}; const k = 'fix' + dt; if (!S.mig[k]) { S.mig[k] = 1; const d = (S.days[dt] ||= {}); d.tds = { ctrls: fx.ctrls }; log(d, 'tds', 'Correction historique : ' + fx.why, '', ''); save(); } }
// remise à zéro demandée le 18/12 : le TdS 13-2026 revient en V2 (essais de modification directe annulés)
{ S.mig ||= {}; if (!S.mig.tds13v2) { S.mig.tds13v2 = 1;
  if (S.docVer) delete S.docVer['TdS 13-2026'];
  S.mailTodo = (S.mailTodo || []).filter(x => x.ref !== 'TdS 13-2026'); S.undo = [];
  for (const [dt, d] of Object.entries(S.days || {})) { if (dt < '2026-12-18' || !d.tds) continue; const h = (d.hist || []).filter(y => y.key === 'tds').pop(); if (h && /Modification directe chef CA|Annulation/.test(h.what)) { delete d.tds; log(d, 'tds', 'Retour au TdS 13-2026 V2', '', ''); } }
  save(); } }
function syncDocs() {
  S.props ||= [];
  const vis = S.props.filter(p => p.status !== 'draft' || isChef());
  S.docVer ||= {};
  for (const b of BASE_DOCS) { const o = S.docVer[b.ref]; if (o) { b.version = o.v; b.maj = o.maj; } }
  TD.docs = BASE_DOCS.concat(vis).sort((x, y) => x.from < y.from ? -1 : 1);
}
// chaque modification d'un TdS validé = nouvelle version (V2 → V3) + mail de la nouvelle proposition d'astreinte à envoyer
// libellé lisible d'un changement : « sam. 19/12 · après-midi : BDS remplace ADE »
const DJ = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
function chgText(dt, before, after) {
  const j = `${DJ[dow(dt)]} ${shortDate(dt)}`, SL = ['AM', 'PM'];
  if (before[0] === after[1] && before[1] === after[0]) return `${j} · échange : AM ${after[0]}, PM ${after[1]}`;
  const l = []; for (const k of [0, 1]) if (before[k] !== after[k]) l.push(`${SL[k]} : ${after[k]} remplace ${before[k]}`);
  return `${j} · ${l.join(' ; ')}`;
}
// heures travaillées (TdS, pauses exclues) sur la semaine civile du jour
const weekWorked = (tri, dt) => { const d0 = dow(dt), mon = E.addDays(dt, -((d0 + 6) % 7)); let t = 0; for (let i = 0; i < 7; i++) { const c = (ctrlsWith(E.addDays(mon, i)) || []).find(x => x.tri === tri); if (c) t += worked(c); } return t; };
// contrôle d'une modification : heures hebdo avant / après et règles
function chgInfo(dt, before, after, apply) {
  const tris = [...new Set(before.concat(after))].filter(Boolean), h0 = Object.fromEntries(tris.map(t => [t, weekWorked(t, dt)]));
  apply();
  const ko = checkDay(dt).filter(r => !r.ok && !r.info).map(r => r.msg.replace(/<[^>]+>/g, ''));
  return { hours: tris.map(t => ({ tri: t, b: h0[t], a: weekWorked(t, dt) })).filter(h => h.b !== h.a), ko };
}
// options d'un créneau : chaque contrôleur avec ses heures de la semaine avant → après et la conformité aux règles (conformes en premier)
function slotOptions(dt, k, ctrls) {
  const cur = ctrls[k].tri, list = S.roster.map(r => {
    if (r.tri === cur) return { tri: r.tri, cur: 1, txt: `${r.tri} · actuel · ${DH(weekWorked(r.tri, dt))}`, ok: 1, ord: -1 };
    const prop = JSON.parse(JSON.stringify(ctrls)); prop[k].tri = r.tri; if (prop[1 - k].tri === r.tri) prop[1 - k].tri = cur;
    const plan = { [dt]: prop }, ok = !checkDay(dt, prop).some(x => !x.ok && !x.info);
    const hb = weekWorked(r.tri, dt), ha = weekWorkedPlan(r.tri, dt, plan);
    return { tri: r.tri, ok, ord: ok ? ha : 1e6 + ha, txt: `${ok ? '✓' : '✗'} ${r.tri} · ${DH(hb).replace(' h', '')} → ${DH(ha)}${prop[1 - k].tri === cur && ctrls[1 - k].tri === r.tri ? ' (échange)' : ''}` };
  }).sort((x, y) => x.ord - y.ord);
  return list.map(o => `<option value="${o.tri}" ${o.cur ? 'selected' : ''} style="color:${o.ok ? '#1f6b25' : '#b3261e'};background:#fff">${esc(o.txt)}</option>`).join('');
}
// heures hebdo avec un plan (demande de remplacement / switch) appliqué
const weekWorkedPlan = (tri, dt, plan) => { const d0 = dow(dt), mon = E.addDays(dt, -((d0 + 6) % 7)); let t = 0; for (let i = 0; i < 7; i++) { const x = E.addDays(mon, i), c = ((plan && plan[x]) || ctrlsWith(x) || []).find(y => y.tri === tri); if (c) t += worked(c); } return t; };
// contrôleur : demande de remplacement / switch depuis le TdS (même geste que le chef, mais envoyé au collègue puis au chef)
document.addEventListener('click', e => {
  const p = e.target.closest('[data-rpick]'); if (p) { const [dt, k] = p.dataset.rpick.split('|'); reqA = { dt, k: +k }; if (editKind === 'sw') return render(); document.querySelectorAll('.rsel').forEach(x => x.classList.remove('rsel')); p.classList.add('rsel'); return reqPop(p, dt); }
  if (!e.target.closest('.rqpop')) { const o = document.querySelector('.rqpop'); if (o && editKind === 'remp') { o.remove(); document.querySelectorAll('.rsel').forEach(x => x.classList.remove('rsel')); reqA = null; } }
  if (e.target.closest('[data-rreset]')) { reqA = null; return render(); }
  const s = e.target.closest('[data-rswap]'); if (s && reqA) { const o = document.querySelector('.rqpop'); if (o) o.remove(); const [dtB, w] = s.dataset.rswap.split('|'); return ctrlReqDialog(reqA.dt, w, 'switch', dtB); }
  const r = e.target.closest('[data-rremp]'); if (r && reqA) { const o = document.querySelector('.rqpop'); if (o) o.remove(); } if (r && reqA) return ctrlReqDialog(reqA.dt, r.dataset.rremp, 'remp');
});
// liste déroulante d'une vacation : remplacements (tous, avec heures et règles) et switchs compatibles uniquement
function reqPop(anchor, dt) {
  const me = S.user, today = todayISO(), old = document.querySelector('.rqpop'); if (old) old.remove();
  const remp = S.roster.filter(r => r.tri !== me).map(r => { const q = { type: 'remp', by: me, with: r.tri, dateA: dt }, plan = reqPlan(q), ok = !reqChecks(q).some(x => !x.ok && !x.info);
    return { tri: r.tri, ok, b: weekWorked(r.tri, dt), a: weekWorkedPlan(r.tri, dt, plan) }; }).sort((x, y) => (y.ok - x.ok) || (x.a - y.a));
  const sw = []; if (false) for (let k = -21; k <= 42; k++) { const x = E.addDays(dt, k); if (x < today || x === dt) continue; const cs = ctrlsWith(x) || []; if (cs.some(c => c.tri === me)) continue;
    for (const c of cs) { const q = { type: 'switch', by: me, with: c.tri, dateA: dt, dateB: x }; if (reqChecks(q).some(r => !r.ok && !r.info)) continue; const plan = reqPlan(q); sw.push({ tri: c.tri, dB: x, sl: slotOf(c.tri, x), me: [weekWorked(me, x), weekWorkedPlan(me, x, plan)] }); } }
  const pop = document.createElement('div'); pop.className = 'rqpop';
  pop.innerHTML = `<div class="rqh">Ta vacation ${slotOf(me, dt) || ''} du ${DJ[dow(dt)]} ${shortDate(dt)}</div>
    <div class="rqg">Qui prend ta vacation ?</div>${remp.map(o => `<button type="button" class="rqo ${o.ok ? 'ok' : 'ko'}" data-rremp="${o.tri}">${miniTag(o.tri)}<span>${DH(o.b).replace(' h', '')} → <b>${DH(o.a)}</b></span><i>${o.ok ? '✓' : '✗'}</i></button>`).join('')}
`;
  document.body.append(pop);
  const r = anchor.getBoundingClientRect(), w = Math.min(340, innerWidth - 16);
  pop.style.width = w + 'px'; pop.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left)) + 'px';
  const top = r.bottom + 6, h = pop.offsetHeight; pop.style.top = (top + h > innerHeight - 8 ? Math.max(8, r.top - h - 6) : top) + 'px';
}
addEventListener('scroll', () => { const o = document.querySelector('.rqpop'); if (o) o.remove(); }, true);
function ctrlReqDialog(dt, w, type0, dateB0) {
  const me = S.user, today = todayISO();
  const hisDays = []; for (let k = -21; k <= 42; k++) { const x = E.addDays(dt, k); if (x < today || x === dt) continue; const cs = ctrlsWith(x) || []; if (cs.some(c => c.tri === w) && !cs.some(c => c.tri === me)) hisDays.push(x); }
  modal(`${type0 === 'switch' ? 'Switch' : 'Remplacement'} avec ${w}`, `${type0 === 'switch' ? '' : `<p><b>${w}</b> prend ta vacation ${slotOf(me, dt) || ''} du ${DJ[dow(dt)]} ${shortDate(dt)}.</p>`}
    <div class="fg"><div ${type0 ? 'hidden' : ''}><label for="rqt">Type</label><select id="rqt" name="type"><option value="remp">Remplacement simple</option>${hisDays.length ? '<option value="switch">Switch : je prends une vacation de ' + esc(w) + ' en échange</option>' : ''}</select></div>
    <div id="rqbw" hidden data-fixed="${type0 === 'switch' ? 1 : ''}"><label for="rqb">Vacation de ${esc(w)} que je prends</label><select id="rqb" name="dateB">${hisDays.map(x => `<option value="${x}">${DJ[dow(x)]} ${shortDate(x)} · ${slotOf(w, x)}</option>`).join('')}</select></div>
    <div><label for="rqm">Motif (facultatif)</label><input id="rqm" name="motif" maxlength="120"></div></div><div id="rqp"></div>`,
    f => { const q = { id: uid(), type: f.type, by: me, with: w, dateA: dt, dateB: f.type === 'switch' ? f.dateB : '', motif: (f.motif || '').trim(), status: 'col', at: stamp(), hist: [] };
      q.hist.push({ at: q.at, by: me, what: 'Demande envoyée au collègue' }); S.requests.push(q); notify(w, `${me} te demande : ${reqLabel(q)}`, 'demandes'); toast('Demande envoyée à ' + w); reqA = null; }, '', 'Envoyer la demande à ' + w);
  const upd = () => { const ty = $('#rqt').value; $('#rqbw').hidden = ty !== 'switch' || !!$('#rqbw').dataset.fixed; const q = { type: ty, by: me, with: w, dateA: dt, dateB: ty === 'switch' ? $('#rqb').value : '' };
    const plan = reqPlan(q), rs = reqChecks(q), ko = rs.filter(r => !r.ok && !r.info);
    const hrs = [me, w].map(t => { const b = weekWorked(t, dt), a2 = weekWorkedPlan(t, dt, plan); return `<span>${triTag(t)} ${DH(b)} → <b>${DH(a2)}</b></span>`; }).join('');
    const hrsB = q.dateB && E.addDays(q.dateB, -((dow(q.dateB) + 6) % 7)) !== E.addDays(dt, -((dow(dt) + 6) % 7)) ? `<div class="hrs"><span class="note">Semaine du ${shortDate(q.dateB)} :</span>${[me, w].map(t => `<span>${triTag(t)} ${DH(weekWorked(t, q.dateB))} → <b>${DH(weekWorkedPlan(t, q.dateB, plan))}</b></span>`).join('')}</div>` : '';
    const sumL = `<div style="font-weight:700;margin-bottom:6px">${DJ[dow(dt)]} ${shortDate(dt)} ${slotOf(me, dt) || ''} : ${me} → ${w}${q.dateB ? ` · ${DJ[dow(q.dateB)]} ${shortDate(q.dateB)} ${slotOf(w, q.dateB) || ''} : ${w} → ${me}` : ''}</div>`;
    $('#rqp').innerHTML = `<div class="since" style="margin-top:10px">${sumL}<div class="chk ${ko.length ? 'ko' : 'ok'}">${ko.length ? '✗ ' + ko.length + ' règle(s) non respectée(s) : ' + esc(ko.map(r => r.msg.replace(/<[^>]+>/g, '')).join(' · ')) + ' — le chef CA refusera probablement' : '✓ Règles respectées'}</div><div class="hrs"><span class="note">Heures de la semaine :</span>${hrs}</div>${hrsB}</div>`; };
  if (type0 === 'switch' && $('#rqt').querySelector('option[value=switch]')) { $('#rqt').value = 'switch'; if (dateB0 && $('#rqb') && [...$('#rqb').options].some(o => o.value === dateB0)) $('#rqb').value = dateB0; }
  $('#rqt').addEventListener('change', upd); $('#rqb') && $('#rqb').addEventListener('change', upd); upd();
}
function bumpVer(dt, why, sess, info) {
  const t = tdsFor(dt); if (!t) return; const doc = t.doc;
  if (!/valid/i.test(doc.version)) return;
  const same = sess && (S.mailTodo || []).find(x => x.ref === doc.ref && x.sess === sess && !x.sent);
  if (same) { S.mailTodo.push({ id: uid(), ref: doc.ref, from: doc.from, v: same.v, why, at: stamp(), by: S.user, sess, info, dt }); return; }
  const n = (parseInt(String(doc.version).replace(/^V/, '')) || 1) + 1, v = `V${n} - validée`, maj = shortDate(todayISO()) + '/' + todayISO().slice(2, 4);
  const prevV = { v: doc.version, maj: doc.maj };
  doc.version = v; doc.maj = maj;
  if (!(S.props || []).includes(doc)) { S.docVer ||= {}; S.docVer[doc.ref] = { v, maj }; }
  S.mailTodo ||= [];
  S.mailTodo.push({ id: uid(), ref: doc.ref, from: doc.from, v: `V${n}`, why, at: stamp(), by: S.user, sess, info, prevV, dt });
  for (const r of S.roster) notify(r.tri, `${doc.ref} passe en V${n} : ${why}`, 'tds');
}
function astMailText(m) {
  const doc = TD.docs.find(d => d.ref === m.ref), lines = [];
  if (doc) for (let i = 0; i < doc.weeks.length * 7; i++) { const dt = E.addDays(doc.from, i); if (dt < todayISO()) continue; lines.push(`${shortDate(dt)} : ${astreinte(dt) || '—'}`); }
  const whys = (S.mailTodo || []).filter(x => x.ref === m.ref && !x.sent).map(x => '- ' + x.why);
  return { subj: `${SITE.code} – ${m.ref} ${m.v} : nouvelle proposition d'astreintes de nuit`, body: `Bonjour à tous,\n\nLe ${m.ref} passe en ${m.v}. Modification(s) :\n${whys.join('\n')}\n\nAstreintes de nuit à venir :\n${lines.join('\n')}\n\nRappel : appeler en priorité la ligne ATS ; si pas de réponse, le contrôleur d'astreinte de nuit ; en dernier recours, le chef CA.` };
}
function mailTodoHTML() {
  if (!isChef()) return '';
  const pend = (S.mailTodo || []).filter(x => !x.sent); if (!pend.length) return '';
  const last = {}; for (const m of pend) last[m.ref] = m;
  return Object.values(last).map(m => `<div class="since"><div class="since-h"><b>À envoyer : ${esc(m.ref)} ${esc(m.v)} · nouvelle proposition d'astreintes de nuit</b><span class="note">${pend.filter(x => x.ref === m.ref).length} modification(s)</span></div><ul>${pend.filter(x => x.ref === m.ref).map(x => { const i = x.info; return `<li class="chg"><div><b>${esc(x.why)}</b>${i ? `<div class="chk ${i.ko.length ? 'ko' : 'ok'}">${i.ko.length ? '✗ ' + i.ko.length + ' règle(s) non respectée(s) : ' + esc(i.ko.join(' · ')) : '✓ Règles respectées'}</div>${i.hours.length ? `<div class="hrs"><span class="note">Heures de la semaine :</span>${i.hours.map(h => `<span>${triTag(h.tri)} ${DH(h.b)} → <b>${DH(h.a)}</b></span>`).join('')}</div>` : ''}` : ''}</div><span class="sw">${esc(x.by || '')}</span></li>`; }).join('')}</ul><div class="acts" style="margin-top:8px"><button type="button" class="pri" data-amail="copy" data-ref="${esc(m.ref)}">Copier le mail</button><button type="button" data-amail="sent" data-ref="${esc(m.ref)}">Mail envoyé</button><button type="button" class="ghost" data-amail="cancel" data-ref="${esc(m.ref)}">✕ Annuler ces modifications</button></div></div>`).join('');
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-amail]'); if (!b) return;
  const pend = (S.mailTodo || []).filter(x => !x.sent && x.ref === b.dataset.ref); if (!pend.length) return;
  if (b.dataset.amail === 'copy') { const t = astMailText(pend[pend.length - 1]), txt = `Objet : ${t.subj}\n\n${t.body}`;
    const done = () => toast('Mail copié : colle-le dans ta messagerie');
    if (navigator.clipboard) navigator.clipboard.writeText(txt).then(done, () => modal('Mail à envoyer', `<textarea style="width:100%;min-height:300px">${esc(txt)}</textarea>`, null)); else modal('Mail à envoyer', `<textarea style="width:100%;min-height:300px">${esc(txt)}</textarea>`, null); return; }
  if (b.dataset.amail !== 'sent') return;
  for (const x of pend) { x.sent = stamp(); x.sentBy = S.user; } save(); toast('Marqué comme envoyé'); render();
});
const docCls = dc => dc.status === 'prop' || dc.status === 'draft' ? 'dprop' : 'dval';
const isPropDay = dt => { const t = tdsFor(dt); return !!(t && t.doc.status !== 'val'); };
// numérotation des TdS officiels : la semaine 1 est celle (lundi → dimanche) qui contient le 1er janvier
const weekNo = mon => { const j1 = mon.slice(0, 4) + '-01-01', m1 = E.addDays(j1, -((dow(j1) + 6) % 7)); return Math.floor(daysBetween(m1, mon) / 7) + 1; };
const isoWeek = dt => { const [y, m, d] = dt.split('-').map(Number); const x = new Date(Date.UTC(y, m - 1, d)); const n = x.getUTCDay() || 7; x.setUTCDate(x.getUTCDate() + 4 - n); const y0 = new Date(Date.UTC(x.getUTCFullYear(), 0, 1)); return Math.ceil(((x - y0) / 864e5 + 1) / 7); };
const AVIS = { ok: 'Valide', modif: 'Demande une modification', ko: 'Refuse' };
let propEdit = null;
function nextFrom() { const all = BASE_DOCS.concat(S.props || []); const last = all.reduce((m, d) => { const e = E.addDays(d.from, d.weeks.length * 7); return e > m ? e : m; }, '2000-01-01'); return last; }
function newProp() {
  const from = nextFrom(), cy = cycleOf(from), [n, yy] = cy.n.split('/');
  const weeks = [0, 1, 2, 3].map(w => { const mon = E.addDays(from, w * 7), sun = E.addDays(mon, 6);
    const abs = [...new Set(prevAll().filter(p => p.cat === 'conge' && p.from <= sun && p.to >= mon).map(p => p.who))];
    const ch = (S.roster.find(r => r.fn === 'chef') || {}).tri || '', it = (S.roster.find(r => r.fn === 'interim') || {}).tri || ch;
    const pres = [0, 1, 2, 3, 4, 5, 6].filter(k => !prevAll().some(x => x.who === ch && ['conge', 'mission_hors', 'interim'].includes(x.cat) && x.from <= E.addDays(mon, k) && x.to >= E.addDays(mon, k))).length;
    return { s: 'S' + weekNo(mon), days: Array.from({ length: 7 }, () => ['', '']), bureau: [], absents: abs, chef: pres >= 4 ? ch : it }; });
  const p = { id: uid(), ref: `TdS ${pad(+n)}-20${yy}`, version: 'V0 - brouillon', maj: shortDate(todayISO()) + '/' + todayISO().slice(2, 4), from, weeks, obs: [], status: 'draft', avis: {}, by: S.user };
  S.props.push(p); propEdit = p.id; save(); return p;
}
function propsBox() {
  const ps = S.props || [];
  const editor = ps.find(p => p.id === propEdit);
  const st = p => p.status === 'draft' ? '<span class="chip dprop">Brouillon · non visible des contrôleurs</span>' : p.status === 'prop' ? '<span class="chip dprop">V0 · proposition envoyée</span>' : '<span class="chip dval">Validé</span>';
  const avisSum = p => { const others = S.roster.map(r => r.tri).filter(t => t !== p.by); const n = k => others.filter(t => (p.avis[t] || {}).v === k).length; return `${n('ok')} valide · ${n('modif')} modif. · ${n('ko')} refus · ${others.filter(t => !p.avis[t]).length} sans réponse`; };
  return `<div class="box"><div class="dselh"><h2>Propositions de TdS</h2><button class="pri" data-prop="new">+ Préparer le prochain TdS</button></div>
  <p class="note">Le chef CA prépare un brouillon, puis l'envoie aux contrôleurs en V0 (en jaune). Chacun valide, refuse ou demande une modification. Le chef valide ensuite le TdS, qui passe en V1 (en vert).</p>
  ${ps.map(p => `<div class="propc"><div><b>${esc(p.ref)}</b> · ${shortDate(p.from)} → ${shortDate(E.addDays(p.from, 27))} ${st(p)}${p.status === 'prop' ? `<div class="note">${avisSum(p)}</div>` : ''}</div>
    <div class="acts"><button data-prop="edit" data-id="${p.id}">${propEdit === p.id ? 'Fermer' : 'Modifier'}</button>${p.status === 'draft' ? `<button class="pri" data-prop="send" data-id="${p.id}">Envoyer aux contrôleurs (V0)</button>` : ''}${p.status === 'prop' ? `<button class="pri" data-prop="val" data-id="${p.id}">Valider le TdS (V1)</button>` : ''}<button class="ghost" data-prop="del" data-id="${p.id}">Supprimer</button></div>
    ${p.status === 'prop' ? avisList(p) : ''}</div>`).join('') || '<div class="note">Aucune proposition en cours.</div>'}
  ${editor ? propEditor(editor) : ''}</div>`;
}
function avisList(p) {
  return `<ul class="avl">${S.roster.filter(r => r.tri !== p.by).map(r => { const a = p.avis[r.tri]; return `<li>${triTag(r.tri)} ${a ? `<b class="av-${a.v}">${AVIS[a.v]}</b>${a.req ? `<ul class="rql">${a.req.map(q => `<li>${esc(reqText(q))}${reqDone(p, r.tri, q) ? ' <em class="rqok">traitée</em>' : ''}</li>`).join('')}</ul>` : a.c ? ' · ' + esc(a.c) : ''} <span class="note">${esc(String(a.at).slice(8, 10) + '/' + String(a.at).slice(5, 7) + ' ' + String(a.at).slice(11, 16))}</span>` : '<span class="note">pas encore répondu</span>'}</li>`; }).join('')}</ul>`;
}
// créneaux visés par une demande non traitée (créneau du demandeur et, pour un échange, celui du collègue)
const rqHit = (p, dt, k) => reqsOf(p).filter(x => !x.done && ((x.r.dt === dt && x.r.k === k) || (x.r.want === 'swap' && x.r.wdt === dt && x.r.wk === k))).map(x => reqText(x.r, x.who)).join('\n');
// raisons d'absence d'un contrôleur un jour donné, pour un brouillon (prévisions d'absences + colonnes Absents / Bureau de la semaine)
function propAbs(tri, dt, w) { const r = absentOn(tri, dt).filter(x => !/colonne Absents du TdS/.test(x) && x !== 'bureau'); if (w && (w.absents || []).includes(tri)) r.push('absent (colonne Absents)'); if (w && (w.bureau || []).includes(tri)) r.push('bureau'); const u = [...new Set(r)]; return u.filter(x => !u.some(y => y !== x && y.includes(x))); }
function propEditor(p) {
  const optDay = (v, dt, w) => `<option value="">—</option>` + S.roster.map(r => { const why = propAbs(r.tri, dt, w); return why.length && r.tri !== v ? `<option value="${esc(r.tri)}" disabled style="background:#eee;color:#999">${esc(r.tri)} · ${esc(why[0])}</option>` : `<option ${r.tri === v ? 'selected' : ''} style="background:${color(r.tri)};color:#fff;font-weight:700">${esc(r.tri)}</option>`; }).join('');
  const opt = (v, empty) => `<option value="">${empty}</option>` + S.roster.map(r => `<option ${r.tri === v ? 'selected' : ''} style="background:${color(r.tri)};color:#fff;font-weight:700">${esc(r.tri)}</option>`).join('');
  const sst = v => v ? ` class="tsel" style="background-color:${color(v)};color:#fff;border-color:${color(v)}"` : ' class="tsel"';
  // sélectionnés : pastille pleine (✕ pour retirer) ; autres : petit bouton « + » discret pour ajouter
  const chips = (w, wi, key) => { const on = S.roster.filter(r => w[key].includes(r.tri)), off = S.roster.filter(r => !w[key].includes(r.tri));
    return `${on.map(r => `<button type="button" class="pin" data-pchip="${wi}|${key}|${r.tri}" style="background:${color(r.tri)}" title="Retirer ${r.tri}">${r.tri} ✕</button>`).join('') || '<span class="note">personne</span>'}<span class="padd">${off.map(r => `<button type="button" class="pplus" data-pchip="${wi}|${key}|${r.tri}" title="Ajouter ${r.tri}">+ ${r.tri}</button>`).join('')}</span>`; };
  const issues = auditDoc(p);
  return `<div class="peditor"><h3>${esc(p.ref)} · ${shortDate(p.from)} → ${shortDate(E.addDays(p.from, 27))}</h3>
  <div class="acts"><button type="button" class="pri" data-prop="gen" data-id="${p.id}">Générer automatiquement</button><button type="button" data-prop="copy" data-id="${p.id}">Copier les vacations du TdS précédent</button></div>
  ${p.genStats ? genConfHTML(p, issues) + genStatsHTML(p) : ''}
  <div class="pgrid phead"><div class="pcol"></div>${WDL.map(x => `<div class="phd">${x}</div>`).join('')}</div>
  ${p.weeks.map((w, wi) => { const mon = E.addDays(p.from, wi * 7);
    const pills = key => w[key].map(t => `<button type="button" class="tri tx" data-pchip="${wi}|${key}|${t}" style="background:${color(t)}" title="Retirer ${t}">${esc(t)}<i>✕</i></button>`).join('');
    const adder = key => { const left = S.roster.filter(r => !w[key].includes(r.tri)); return left.length ? `<select class="padd2" data-padd="${wi}|${key}" aria-label="Ajouter"><option value="">+</option>${left.map(r => `<option value="${r.tri}" style="background:${color(r.tri)};color:#fff">${r.tri}</option>`).join('')}</select>` : ''; };
    return `<div class="pgrid wkb ped" id="pw_${wi}"><div class="pcol wcol">${wHead(w, mon)}
      <div class="wk">${wLab('chef', 'Chef')}<select class="tri tsel" data-pchef="${wi}"${sst(w.chef)}>${opt(w.chef, '—')}</select></div>
      <div class="wk">${wLab('abs', 'Absents')}${pills('absents')}${adder('absents')}</div>
      <div class="wk">${wLab('bur', 'Bureau')}${pills('bureau')}${adder('bureau')}</div></div>
      ${w.days.map((pr, di) => { const dt = E.addDays(mon, di); return `<div class="pday"><span class="dn">${shortDate(dt)}</span><span class="pair">${[0, 1].map(k => `<span class="srow"><span class="sh">${k ? 'PM' : 'AM'}</span><select class="tri tsel${rqHit(p, dt, k) ? ' rqhit' : ''}${pr[k] && propAbs(pr[k], dt, w).length ? ' absbad' : ''}" data-pday="${wi}|${di}|${k}"${sst(pr[k])}${rqHit(p, dt, k) ? ` title="${esc(rqHit(p, dt, k))}"` : pr[k] && propAbs(pr[k], dt, w).length ? ` title="${esc(pr[k] + ' absent : ' + propAbs(pr[k], dt, w).join(', '))}"` : ''}>${optDay(pr[k], dt, w)}</select></span>`).join('')}</span></div>`; }).join('')}<div class="lane">${weekBanners(mon)}</div></div>`; }).join('')}
  ${(() => { const m = []; p.weeks.forEach((w, wi) => w.days.forEach((pr, di) => { const dt = E.addDays(p.from, wi * 7 + di); for (const x of pr) if (x) { const why = propAbs(x, dt, w); if (why.length) m.push(`${x} le ${shortDate(dt)} (${why.join(', ')})`); } })); return m.length ? `<div class="warn absw">⚠ <b>Contrôleur absent placé sur une vacation</b> : ${esc(m.join(' · '))}. Choisis un autre contrôleur.</div>` : ''; })()}
  <label for="pobs">Observations (une par ligne)</label><textarea id="pobs" rows="3">${esc(p.obs.join('\n'))}</textarea>
  ${(() => { const m = []; for (let i = 0; i < p.weeks.length * 7; i++) { const dt = E.addDays(p.from, i), pair = p.weeks[Math.floor(i / 7)].days[i % 7] || []; for (const t of pair) if (t && prevAll().some(x => x.cat === 'off' && x.who === t && x.from <= dt && x.to >= dt)) m.push(`${t} le ${shortDate(dt)}`); } return m.length ? `<div class="warn">Off demandé non respecté : ${esc(m.join(', '))}. Modifie la vacation ou relance la génération.</div>` : ''; })()}
  <div class="rbox ${issues.length ? 'ko' : 'ok'}"><b>${issues.length ? issues.length + ' point(s) à revoir selon les règles' : 'Toutes les règles vérifiées sont respectées'}</b>${issues.length ? `<ul class="rules">${issues.slice(0, 40).map(x => `<li class="ko">✗ ${shortDate(x.dt)} · ${esc(x.msg)}</li>`).join('')}${issues.length > 40 ? `<li class="note">+${issues.length - 40} autres</li>` : ''}</ul>` : ''}</div></div>`;
}
function avisBox(doc) {
  // on relit la proposition à jour (après une synchro, l'objet affiché peut être une ancienne copie sans le nouvel avis)
  doc = (S.props || []).find(p => p.id === doc.id) || doc;
  const me = S.user, a = (doc.avis || {})[me], head = `<div><b>${esc(doc.ref)} · V0 - proposition</b>${a && !isChef() ? ` <span class="avp av-${a.v}">${{ ok: 'Validé par toi', modif: 'Modification demandée', ko: 'Refusé par toi' }[a.v]}</span>` : ''} <span class="note">du ${shortDate(doc.from)} au ${shortDate(E.addDays(doc.from, 27))} · MAJ ${esc(doc.maj)}</span></div>`;
  if (isChef()) return `<div class="box avisb">${head}${avisList(doc)}</div>`;
  if (!me) return `<div class="box avisb">${head}<p class="note">Choisis ton trigramme pour donner ton avis.</p></div>`;
  // avis déjà donné : seulement la confirmation ; les boutons reviennent si le chef CA modifie la V0 (les avis sont alors remis à zéro)
  if (a) { const when = a.at ? ` le ${esc(String(a.at).slice(8, 10) + '/' + String(a.at).slice(5, 7))} à ${esc(String(a.at).slice(11, 16))}` : '';
    const t = { ok: 'Tu as validé cette proposition', modif: 'Tu as demandé une modification', ko: 'Tu as refusé cette proposition' }[a.v];
    return `<div class="box avisb av-done avd-${a.v}">${head}<div class="avok"><span class="ck">${a.v === 'ok' ? '✓' : a.v === 'ko' ? '✕' : '!'}</span><div><b>${t}</b><span>${when}. Le chef CA a été prévenu.${a.req ? '' : a.c ? ' Ton commentaire : « ' + esc(a.c) + ' »' : ''}</span>${a.req ? `<ul class="rql">${a.req.map(r => `<li>${esc(reqText(r))}${reqDone(doc, me, r) ? ' <em class="rqok">traitée</em>' : ''}</li>`).join('')}</ul>` : ''}</div></div>
      <div class="acts"><button type="button" data-rqopen="${doc.id}">${a.v === 'modif' ? 'Modifier ma demande' : 'Demander une modification'}</button></div>
      <p class="note">Si le chef CA modifie cette proposition, il te sera demandé de redonner ton avis.</p></div>`; }
  return `<div class="box avisb">${head}<p>Le chef CA propose ce tableau de service (horaires et astreintes de nuit). Donne ton avis :</p>
  <div class="acts" style="margin-top:8px"><button class="pri" data-avis="ok|${doc.id}">Je valide</button><button type="button" data-rqopen="${doc.id}">Demander une modification</button></div>
  <details class="avchg"><summary>Je refuse ce tableau</summary><label for="avc">Pourquoi ? (obligatoire)</label><input id="avc" maxlength="300"><div class="acts" style="margin-top:8px"><button data-avis="ko|${doc.id}">Envoyer mon refus</button></div></details></div>`;
}
// ---------- demandes de modification structurées : créneau (AM / PM, le PM fait la nuit) + souhait, plus de texte libre
const SL = ['AM', 'PM'], WANT = { off: 'ne pas assurer ce créneau', swap: 'échanger', on: 'être de service', other: 'autre' };
const pSlot = (p, dt, k) => { const i = daysBetween(p.from, dt); if (i < 0 || i >= p.weeks.length * 7) return ''; return ((p.weeks[Math.floor(i / 7)].days[i % 7]) || [])[k] || ''; };
const pDays = p => Array.from({ length: p.weeks.length * 7 }, (_, i) => E.addDays(p.from, i));
const reqText = (r, withWho) => { const s = `${SL[r.k]} du ${shortDate(r.dt)}`;
  const w = r.want === 'swap' ? `échanger avec ${r.with} (son ${SL[r.wk]} du ${shortDate(r.wdt)})` : r.want === 'off' ? `ne pas assurer${r.cur ? ' (prévu : ' + r.cur + ')' : ''}` : r.want === 'on' ? `être de service${r.cur ? ' (prévu : ' + r.cur + ')' : ''}` : 'autre';
  return (withWho ? withWho + ' · ' : '') + s + ' : ' + w + (r.note ? ', « ' + r.note + ' »' : ''); };
// une demande est traitée quand le chef CA a changé le créneau concerné
const reqDone = (p, who, r) => r.want === 'on' ? pSlot(p, r.dt, r.k) === who : r.want === 'swap' ? pSlot(p, r.dt, r.k) !== r.cur || pSlot(p, r.wdt, r.wk) !== r.wcur : r.want === 'off' ? pSlot(p, r.dt, r.k) !== r.cur : false;
const reqsOf = p => { const out = []; for (const [who, a] of Object.entries(p.avis || {})) if (a.v === 'modif') for (const r of a.req || []) out.push({ who, r, done: reqDone(p, who, r) }); return out; };
function reqModal(p) {
  const me = S.user, days = pDays(p), dopt = sel => days.map(d => `<option value="${d}" ${d === sel ? 'selected' : ''}>${new Date(d + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'short' })} ${shortDate(d)}</option>`).join('');
  const mine = days.flatMap(d => [0, 1].filter(k => pSlot(p, d, k) === me).map(k => ({ d, k })))[0] || { d: days[0], k: 0 };
  let rows = [{ dt: mine.d, k: mine.k, want: 'off', with: '', wdt: mine.d, wk: 0, note: '' }];
  const read = () => { rows = [...document.querySelectorAll('#dlg .rq')].map(el => { const g = n => (el.querySelector(`[data-f="${n}"]`) || {}).value || ''; const kk = el.querySelector('[data-f="k"]:checked'), wk = el.querySelector('[data-f="wk"]:checked');
    return { dt: g('dt'), k: kk ? +kk.value : 0, want: g('want'), with: g('with'), wdt: g('wdt'), wk: wk ? +wk.value : 0, note: g('note').trim() }; }); };
  const row = (r, i) => { const cur = pSlot(p, r.dt, r.k), wcur = r.with ? pSlot(p, r.wdt, r.wk) : '';
    return `<fieldset class="rq" data-i="${i}"><legend>Créneau ${i + 1}${i ? ` <button type="button" class="ghost" data-rqdel="${i}">Retirer</button>` : ''}</legend>
      <div class="fg"><div><label>Jour</label><select data-f="dt">${dopt(r.dt)}</select></div><div><label>Créneau</label><div class="vseg">${[0, 1].map(k => `<label><input type="radio" name="k${i}" data-f="k" value="${k}" ${r.k === k ? 'checked' : ''}><span>${SL[k]}${k ? ' (+ nuit)' : ''}</span></label>`).join('')}</div></div></div>
      <p class="note">Prévu : ${cur ? triTag(cur) : '<i>personne</i>'}</p>
      <label>Je souhaite</label><div class="vseg">${Object.entries(WANT).map(([k, l]) => `<label><input type="radio" name="w${i}" data-f="want" value="${k}" ${r.want === k ? 'checked' : ''}><span>${l[0].toUpperCase() + l.slice(1)}${k === 'swap' ? ' avec…' : ''}</span></label>`).join('')}</div>
      ${r.want === 'swap' ? `<div class="fg"><div><label>Avec</label><select data-f="with"><option value="">— choisir —</option>${S.roster.filter(x => x.tri !== me).map(x => `<option ${x.tri === r.with ? 'selected' : ''}>${x.tri}</option>`).join('')}</select></div><div><label>Son jour</label><select data-f="wdt">${dopt(r.wdt)}</select></div><div><label>Son créneau</label><div class="vseg">${[0, 1].map(k => `<label><input type="radio" name="wk${i}" data-f="wk" value="${k}" ${r.wk === k ? 'checked' : ''}><span>${SL[k]}</span></label>`).join('')}</div></div></div>${r.with ? `<p class="note">Prévu ce jour-là : ${wcur ? triTag(wcur) : '<i>personne</i>'}${wcur && wcur !== r.with ? ` (pas ${esc(r.with)} : vérifie le jour ou le créneau)` : ''}</p>` : ''}` : ''}
      <label>Précision <small>(facultatif)</small></label><input data-f="note" maxlength="200" value="${esc(r.note)}" placeholder="ex. rendez-vous médical"></fieldset>`; };
  const body = () => `<p class="note">${esc(p.ref)} · indique chaque créneau à changer. Le PM comprend l'astreinte de nuit.</p><div id="rqs">${rows.map(row).join('')}</div><button type="button" data-rqadd>+ Ajouter un autre créneau</button>`;
  // les radios « want » réutilisent le nom data-f : on lit la valeur cochée
  const fixRead = () => { read(); document.querySelectorAll('#dlg .rq').forEach((el, i) => { const w = el.querySelector('[data-f="want"]:checked'); if (w) rows[i].want = w.value; }); };
  const redraw = autoWith => { fixRead();
    // collègue choisi : on se place sur son créneau le plus proche du jour demandé
    if (autoWith) for (const r of rows) if (r.want === 'swap' && r.with && pSlot(p, r.wdt, r.wk) !== r.with) { const c = days.flatMap(d => [0, 1].filter(k => pSlot(p, d, k) === r.with).map(k => ({ d, k }))).sort((x, y) => Math.abs(daysBetween(r.dt, x.d)) - Math.abs(daysBetween(r.dt, y.d)))[0]; if (c) { r.wdt = c.d; r.wk = c.k; } }
    document.getElementById('rqs').outerHTML = `<div id="rqs">${rows.map(row).join('')}</div>`; };
  reqModal.redraw = redraw; reqModal.add = () => { fixRead(); rows.push({ dt: rows.at(-1).dt, k: 0, want: 'off', with: '', wdt: rows.at(-1).dt, wk: 0, note: '' }); document.getElementById('rqs').outerHTML = `<div id="rqs">${rows.map(row).join('')}</div>`; };
  reqModal.del = i => { fixRead(); rows.splice(i, 1); document.getElementById('rqs').outerHTML = `<div id="rqs">${rows.map(row).join('')}</div>`; };
  modal('Demander une modification', body(), () => {
    fixRead();
    for (const r of rows) { if (r.want === 'swap' && !r.with) return toast('Choisis avec qui échanger'), false; if (r.want === 'other' && !r.note) return toast('Pour « Autre », précise ta demande'), false; }
    const req = rows.map(r => Object.assign(r, { cur: pSlot(p, r.dt, r.k), wcur: r.want === 'swap' ? pSlot(p, r.wdt, r.wk) : '' }));
    const txt = req.map(r => reqText(r)).join(' ; ');
    p.avis[me] = { v: 'modif', c: txt, at: stamp(), req };
    notify('chef', `${me} · ${p.ref} : demande de modification. ${txt}`, 'gestion');
    for (const t of new Set(req.filter(r => r.want === 'swap').map(r => r.with))) notify(t, `${me} demande au chef CA d'échanger avec toi sur la V0 ${p.ref} : ${req.filter(r => r.with === t).map(r => `son ${SL[r.k]} du ${shortDate(r.dt)} contre ton ${SL[r.wk]} du ${shortDate(r.wdt)}`).join(' ; ')}`, 'tds');
    save(); toast('Demande envoyée au chef CA'); render();
  }, '', 'Envoyer la demande');
}
document.addEventListener('change', e => { if (!e.target.closest('#dlg .rq')) return; if (e.target.matches('[data-f="want"], [data-f="with"], [data-f="dt"], [data-f="k"], [data-f="wdt"], [data-f="wk"]')) reqModal.redraw && reqModal.redraw(e.target.matches('[data-f="with"]')); });
document.addEventListener('click', e => { const a = e.target.closest('[data-rqadd]'); if (a) return reqModal.add(); const d = e.target.closest('[data-rqdel]'); if (d) return reqModal.del(+d.dataset.rqdel);
  const go = e.target.closest('[data-rqgo]'); if (go) { const [id, wi] = go.dataset.rqgo.split('|'); propEdit = id; render(); setTimeout(() => { const w = document.getElementById('pw_' + wi); if (w) w.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 50); return; }
  const o = e.target.closest('[data-rqopen]'); if (o) { const p = propById(o.dataset.rqopen); if (p) reqModal(p); } });
const propById = id => (S.props || []).find(p => p.id === id);
document.addEventListener('click', e => {
  const b = e.target.closest('[data-prop]');
  if (b) { if (!isChef()) return toast('Réservé au chef CA'); let act = b.dataset.prop; const p = propById(b.dataset.id);
    if (act === 'new') { const n = newProp(); toast(`Brouillon ${n.ref} créé`); return render(); }
    if (act === 'edit') { propEdit = propEdit === p.id ? null : p.id; return render(); }
    if (act === 'regen') { const r0 = document.querySelector('input[name="gcsac"]:checked'); p.genSac = r0 && r0.value ? [r0.value] : []; act = 'gen'; }
    if (act === 'gen') { const run = () => { const t0 = Date.now(), r = generateTdsBest(p); close(); if (r) v0Changed(p); if (!r) { toast('Aucune solution trouvée : trop d\'absences pour respecter toutes les règles'); return render(); }
        toast('TdS généré'); save(); render(); setTimeout(() => { const g = document.getElementById('gconf'); if (g) g.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, 60); };
      return p.weeks.some(w => w.days.some(d => d[0] || d[1])) ? ask('Générer automatiquement', 'Les vacations déjà saisies dans ce brouillon seront remplacées par une nouvelle proposition.', 'Générer', run) : run(); }
    if (act === 'copy') { const prev = BASE_DOCS.concat(S.props).filter(d => d.from < p.from).sort((x, y) => x.from < y.from ? 1 : -1)[0]; if (!prev) return toast('Pas de TdS précédent');
      p.weeks.forEach((w, wi) => { const pw = prev.weeks[wi]; if (pw) w.days = pw.days.map(x => x.slice()); }); v0Changed(p); save(); toast(`Vacations copiées depuis ${prev.ref}`); return render(); }
    if (act === 'send') { p.status = 'prop'; p.v0At = todayISO(); p.version = 'V0 - proposition'; p.maj = shortDate(todayISO()) + '/' + todayISO().slice(2, 4); for (const r of S.roster) if (r.tri !== S.user) notify(r.tri, `Proposition ${p.ref} (V0) : donne ton avis (valider, refuser ou demander une modification)`, 'tds'); save(); toast('Proposition envoyée aux contrôleurs'); return render(); }
    if (act === 'val') { const nok = S.roster.filter(r => (p.avis[r.tri] || {}).v && p.avis[r.tri].v !== 'ok').length;
      const doVal = () => { close(); p.status = 'val'; p.version = 'V1 - validée'; p.maj = shortDate(todayISO()) + '/' + todayISO().slice(2, 4); for (const r of S.roster) notify(r.tri, `${p.ref} validé (V1)`, 'tds'); save(); toast(`${p.ref} validé en V1`); render(); };
      return nok ? ask('Valider le TdS', `${nok} contrôleur(s) n'ont pas validé cette proposition (refus ou demande de modification).`, 'Valider quand même', doVal) : doVal(); }
    if (act === 'del') return ask(`Supprimer ${p.ref}`, `${p.ref} (${p.version}) sera supprimé${p.status !== 'draft' ? ' pour tous les contrôleurs' : ''}. Cette action est définitive.`, 'Supprimer', () => { close(); S.props = S.props.filter(x => x !== p); if (propEdit === p.id) propEdit = null; save(); toast(`${p.ref} supprimé`); render(); });
  }
  const c = e.target.closest('[data-pchip]');
  if (c) { const p = propById(propEdit); if (!p) return; const [wi, key, tri] = c.dataset.pchip.split('|'); const arr = p.weeks[+wi][key]; const i = arr.indexOf(tri); i < 0 ? arr.push(tri) : arr.splice(i, 1); v0Changed(p); save(); return render(); }
  const av = e.target.closest('[data-avis]');
  if (av) { const [v, id] = av.dataset.avis.split('|'), p = propById(id), c2 = ($('#avc') || {}).value || ''; if (!p || !S.user) return;
    if (v !== 'ok' && !c2.trim()) return toast('Ajoute un commentaire pour expliquer ta demande');
    p.avis[S.user] = { v, c: c2.trim(), at: stamp() }; notify('chef', `${S.user} · ${p.ref} : ${AVIS[v]}${c2.trim() ? ' (' + c2.trim() + ')' : ''}`, 'gestion'); save(); toast('Avis envoyé au chef CA'); return render(); }
});
// V0 modifiée après envoi : le délai d'une semaine repart et chacun doit redonner son avis
function v0Changed(p) {
  if (!p || p.status !== 'prop') return;
  if (p.v0At === todayISO() && !Object.keys(p.avis || {}).length) return;
  p.v0At = todayISO(); p.avis = {}; p.v0Rev = (p.v0Rev || 0) + 1; p.maj = shortDate(todayISO()) + '/' + todayISO().slice(2, 4);
  for (const r of S.roster) if (r.tri !== S.user) notify(r.tri, `${p.ref} V0 modifiée par ${S.user} : merci de redonner ton avis (validation dans une semaine, ou dès que tout le monde est d'accord)`, 'tds');
  toast('V0 modifiée : avis remis à zéro, le délai d\'une semaine repart');
}
document.addEventListener('change', e => {
  const p = propById(propEdit); if (!p) return;
  const d = e.target.closest('[data-pday]'); if (d) { const [wi, di, k] = d.dataset.pday.split('|').map(Number); p.weeks[wi].days[di][k] = d.value; v0Changed(p); save(); return render(); }
  const ad = e.target.closest('[data-padd]'); if (ad) { if (!ad.value) return; const [wi, key] = ad.dataset.padd.split('|'); p.weeks[+wi][key].push(ad.value); v0Changed(p); save(); return render(); }
  const ch = e.target.closest('[data-pchef]'); if (ch) { p.weeks[+ch.dataset.pchef].chef = ch.value; v0Changed(p); save(); return render(); }
  if (e.target.id === 'pobs') { p.obs = e.target.value.split('\n').map(x => x.trim()).filter(Boolean); save(); }
});

// essais du lundi : liste mise à jour d'après le PV réel (ancienne liste par défaut remplacée)
S.lundi = (S.lundi || []).map(x => x === 'Test PCL' ? 'Essai PCL' : x);
if (JSON.stringify(S.lundi) === JSON.stringify(['PVS-1', 'Essais ICOM'])) { S.lundi = ['Essais ICOM, VHF secours, HF', 'Essai SI 30 min, GE1 pour la semaine', 'Essai PCL']; save(); }
// ---------- Génération automatique d'un TdS (règles d'abord, puis prévisions d'absences et spécificités de chaque agent)
function genSlots(dt) { const pt = TD.pattern[dow(dt)], w = sg => sg.reduce((t, [s, e]) => t + P(e) - P(s), 0);
  return [{ st: P(pt.j1[0][0]), en: P(pt.j1[pt.j1.length - 1][1]), wk: w(pt.j1) }, { st: P(pt.j2[0][0]), en: P(pt.j2[pt.j2.length - 1][1]), wk: w(pt.j2) }]; }
function generateTds(p, tries = 1500) {
  const days = []; for (let i = 0; i < 28; i++) days.push(E.addDays(p.from, i));
  const chef = (S.roster.find(r => r.fn === 'chef') || {}).tri;
  const tour = S.roster.filter(r => r.tri !== chef).map(r => r.tri), all = S.roster.map(r => r.tri), R0 = Object.fromEntries(S.roster.map(r => [r.tri, r]));
  // vide le brouillon pour que la disponibilité ne dépende pas d'un ancien remplissage
  p.weeks.forEach(w => { w.days = w.days.map(() => ['', '']); w.bureau = []; });
  const sac = new Set(p.genSac || []);
  // poids d'un off demandé : 400 ; off accepté comme sacrifiable : 40 (pris seulement si ça aide vraiment)
  const offWish = (t, dt) => { const xs = prevAll().filter(x => x.who === t && x.cat === 'off' && x.from <= dt && x.to >= dt); return !xs.length ? 0 : xs.every(x => sac.has(offKey(x))) ? 40 : 400; };
  const av = {}; for (const dt of days) { av[dt] = {}; for (const t of all) av[dt][t] = !absentOn(t, dt).length; }
  // off demandé : souhait respecté si possible (priorité la plus faible), pas une interdiction
  const ow = {}; for (const dt of days) { ow[dt] = {}; for (const t of all) ow[dt][t] = offWish(t, dt); }
  // jours de repos souhaités autour des congés : 3 jours en moyenne avant et après (plus si possible) pour partir plus tôt
  const cg0 = prevAll().filter(x => ['conge', 'mission_hors'].includes(x.cat) && all.includes(x.who) && x.to >= E.addDays(p.from, -10) && x.from <= E.addDays(p.from, 38)).map(x => ({ who: x.who, from: x.from, to: x.to, cat: x.cat })).sort((x, y) => x.who.localeCompare(y.who) || x.from.localeCompare(y.from));
  const cg = []; for (const x of cg0.filter(x => E.addDays(x.to, 5) >= p.from && E.addDays(x.from, -5) <= E.addDays(p.from, 27))) { const l = cg[cg.length - 1]; if (l && l.who === x.who && E.addDays(l.to, 1) >= x.from) { if (x.to > l.to) l.to = x.to; if (x.cat !== l.cat) l.cat = 'mix'; } else cg.push(Object.assign({}, x)); } // congés qui se suivent : une seule période
  const near = {}; for (const dt of days) { near[dt] = {}; for (const t of all) { let w = 0; for (const x of cg) if (x.who === t) { const before = daysBetween(dt, x.from), after = daysBetween(x.to, dt); const k = before > 0 ? before : after > 0 ? after : 0, f = before > 0 ? 1 : 0.5; if (k >= 1 && k <= 3) w = Math.max(w, (40 - (k - 1) * 4) * f); else if (k >= 4 && k <= 5) w = Math.max(w, 10 * f); } near[dt][t] = w; } }
  const SL = Object.fromEntries(days.map(d => [d, genSlots(d)]));
  // historique des 7 jours précédents (TdS validés)
  const hist = {}; for (let k = 1; k <= 7; k++) { const d = E.addDays(p.from, -k), c = ctrlsWith(d); if (c) { const sl = TD.pattern[dow(d)] ? genSlots(d) : null; c.forEach((x, i) => { if (x.tri && sl) (hist[d] ||= {})[x.tri] = Object.assign({ s: i }, sl[i]); }); } }
  const chefDay = dt => tour.filter(t => !av[dt][t]).length >= 2; // le chef CA n'entre dans le tour qu'avec 2 absents
  let best = null; const starts = [];
  for (let n = 0; n < tries; n++) {
    const asg = {}, cnt = {}; all.forEach(t => cnt[t] = 0);
    const strict = n % 2 === 0; // un essai sur deux : les 3 jours autour des congés et missions sont réservés au repos
    const at = (t, d) => (asg[d] && asg[d][t]) || (hist[d] && hist[d][t]) || null;
    const wkCount = (t, wi, upto) => { let c = 0; for (let k = wi * 7; k < Math.min(upto, wi * 7 + 7); k++) if (asg[days[k]] && asg[days[k]][t]) c++; return c; };
    let ok = true, cost = 0;
    for (let i = 0; i < 28 && ok; i++) {
      const dt = days[i], wi = Math.floor(i / 7), prev = E.addDays(dt, -1), sl = SL[dt];
      const cands = all.filter(t => av[dt][t] && (t !== chef || chefDay(dt)) && !(strict && near[dt][t] >= 30));
      const feas = (t, s) => {
        if (R0[t].only === 'AM' && s === 1) return false; if (R0[t].only === 'PM' && s === 0) return false;
        const y = at(t, prev); if (y && 1440 - y.en + sl[s].st < 660) return false; // 11 h de repos
        let run = 1; for (let k = 1; k <= 5; k++) if (at(t, E.addDays(dt, -k))) run++; else break; if (run > 5) return false;
        { let h = sl[s].en - sl[s].st, n = 1; for (let k = 1; k <= 6; k++) { const z = at(t, E.addDays(dt, -k)); if (z) { h += z.en - z.st; n++; } } if (h > MAX_VAC7 || h + 15 * n > MAX_EFF7) return false; }   // 7 jours glissants : 44 h de vacations, 48 h de travail effectif (arrêté art. 25)
        if (cnt[t] >= 14) return false;
        if (wkCount(t, wi, i) >= 5) return false;
        return true; };
      const sc = (t, s) => {
        let c = 0; const wc = wkCount(t, wi, i), pw = wi ? wkCount(t, wi - 1, wi * 7) : null, tgt = pw == null ? 3.5 : pw >= 4 ? 3 : 4;
        c += Math.max(0, wc + 1 - tgt) * 6 + (wc + 1 > 4 ? 20 : 0) - (wc < tgt ? 2 : 0);
        const y = at(t, prev); const pref = R0[t].gpref;
        if (y) { c -= pref === 'groupe' ? 4 : 1.5; if (y.s === s) c -= 1.5; } else if (pref === 'groupe') { let off = 0; for (let k = 1; k <= 3 && !at(t, E.addDays(dt, -k)); k++) off++; c += off < 2 ? 4 : 0; }
        if (pref === 'proche') c += 0.8;
        if (t === chef) c += 8;
        c += ow[dt][t];
        c += near[dt][t];
        return c + Math.random() * 3; };
      const opts = [];
      for (const a of cands) if (feas(a, 0)) for (const b of cands) if (b !== a && feas(b, 1)) opts.push([a, b, sc(a, 0) + sc(b, 1)]);
      if (!opts.length) { ok = false; break; }
      opts.sort((x, y) => x[2] - y[2]); const pick = opts[Math.floor(Math.random() * Math.min(3, opts.length))];
      asg[dt] = { [pick[0]]: Object.assign({ s: 0 }, sl[0]), [pick[1]]: Object.assign({ s: 1 }, sl[1]) }; cnt[pick[0]]++; cnt[pick[1]]++; cost += pick[2];
      // fin de semaine civile : 2 jours de repos consécutifs pour chacun
      if (i % 7 === 6) for (const t of all) { let bestRun = 0, run = 0; for (let k = i - 6; k <= i; k++) { run = asg[days[k]][t] ? 0 : run + 1; bestRun = Math.max(bestRun, run); } if (bestRun < 2) { ok = false; break; } }
    }
    if (!ok) continue;
    // équité : 7 vacations sur 14 jours, alternance 3 / 4 (4 / 4 et 2 tolérés)
    for (const t of tour) { const w = [0, 1, 2, 3].map(k => wkCount(t, k, 28)); for (let k = 1; k < 4; k++) { if (w[k] === 4 && w[k - 1] === 4) cost += 10; if (w[k] + w[k - 1] !== 7) cost += 4 * Math.abs(w[k] + w[k - 1] - 7); } }
    // repos autour des congés : moins de 3 jours, pénalité forte
    for (const x of cg) for (const [from, step] of [[x.from, -1], [x.to, 1]]) { let rest = 0, inside = 0; for (let k = 1; k <= 3; k++) { const d = E.addDays(from, step * k); if (d < p.from || d > days[27]) continue; inside++; if (!av[d][x.who]) break; if (asg[d] && asg[d][x.who]) break; rest++; } if (inside) cost += (inside - rest) * 10 + 30 * Math.max(0, Math.min(inside, 2) - rest); }
    starts.push({ asg, cost, n }); if (!best || cost < best.cost) best = { asg, cost, n };
  }
  if (!best) return null;
  // amélioration locale : on remplace un contrôleur sur une case tant que le planning complet s'améliore (règles toujours vérifiées)
  const prevW = {}, prevFull = {}; for (const t of all) { let c = 0, avl = 0; for (let k = 1; k <= 7; k++) { const d = E.addDays(p.from, -k); if (hist[d] && hist[d][t]) c++; if (!absentOn(t, d).length) avl++; } prevW[t] = c; prevFull[t] = avl >= 5; }
  const evalPlan = A => { // A[i] = [am, pm]
    const at2 = (t, i) => { if (i >= 0) { const pr = A[i]; return pr[0] === t ? Object.assign({ s: 0 }, SL[days[i]][0]) : pr[1] === t ? Object.assign({ s: 1 }, SL[days[i]][1]) : null; } const d = E.addDays(p.from, i); return (hist[d] && hist[d][t]) || null; };
    let cost = 0; const cnt2 = {}; all.forEach(t => cnt2[t] = 0);
    for (let i = 0; i < 28; i++) { const dt = days[i], [a0, b0] = A[i]; if (!a0 || !b0 || a0 === b0) return null;
      for (const [t, s] of [[a0, 0], [b0, 1]]) { if (!av[dt][t]) return null; if (t === chef && !chefDay(dt)) return null; if (R0[t].only === 'AM' && s === 1 || R0[t].only === 'PM' && s === 0) return null;
        const y = at2(t, i - 1); if (y && 1440 - y.en + SL[dt][s].st < 660) return null;
        let run = 1; for (let k = 1; k <= 5; k++) if (at2(t, i - k)) run++; else break; if (run > 5) return null; if (run === 5) cost += 100; // 5 vacations d'affilée : autorisé mais à éviter
        { let h = SL[dt][s].en - SL[dt][s].st, n = 1; for (let k = 1; k <= 6; k++) { const z = at2(t, i - k); if (z) { h += z.en - z.st; n++; } } if (h > MAX_VAC7 || h + 15 * n > MAX_EFF7) return null; }
        if (++cnt2[t] > 14) return null;
        if (t === chef) cost += 8; cost += ow[dt][t]; cost += near[dt][t];
        if (y) { if (R0[t].gpref === 'groupe') cost -= 4; if (y.s === s) cost -= 1.5; } } }
    for (let wi = 0; wi < 4; wi++) for (const t of all) { let bestRun = 0, run = 0, c = 0; for (let k = wi * 7; k < wi * 7 + 7; k++) { const w = A[k].includes(t); if (w) c++; run = w ? 0 : run + 1; bestRun = Math.max(bestRun, run); } if (bestRun < 2) return null; if (c > 5) return null; if (tour.includes(t) && av[days[wi * 7]][t] !== undefined) { const avail = days.slice(wi * 7, wi * 7 + 7).filter(d => av[d][t]).length; if (avail >= 5) { if (c > 4) cost += 25 * (c - 4); if (c < 3) cost += 15 * (3 - c); } } }
    for (const t of tour) { const w = [0, 1, 2, 3].map(k => A.slice(k * 7, k * 7 + 7).filter(x => x.includes(t)).length); const full = [0, 1, 2, 3].map(k => days.slice(k * 7, k * 7 + 7).filter(d => av[d][t]).length >= 5);
      // continuité avec la dernière semaine du TdS précédent (rythme sur 14 jours)
      if (full[0] && prevW[t] != null && prevFull[t]) { if (w[0] === 4 && prevW[t] === 4) cost += 30; cost += 25 * Math.abs(w[0] + prevW[t] - 7); }
      for (let k = 1; k < 4; k++) if (full[k] && full[k - 1]) { if (w[k] === 4 && w[k - 1] === 4) cost += 30; cost += 25 * Math.abs(w[k] + w[k - 1] - 7); } }
    for (const x of cg) for (const [from, step] of [[x.from, -1], [x.to, 1]]) { let rest = 0, inside = 0; for (let k = 1; k <= 3; k++) { const d = E.addDays(from, step * k), i = daysBetween(p.from, d); if (i < 0 || i > 27) continue; inside++; if (!av[d][x.who] || A[i].includes(x.who)) break; rest++; } if (inside) { const m = inside - rest; cost += (step < 0 ? 2 : 1) * (12 * m * m + 8 * m); const lack = Math.max(0, Math.min(inside, 2) - rest); cost += 40 * lack; } } // au moins 2 jours off avant un départ et au retour : souhaité, pas obligatoire // repos avant un départ prioritaire sur le repos au retour // pénalité croissante : on partage équitablement les jours de repos
    return cost; };
  // plusieurs départs différents, recuit simulé sur chacun, on garde le meilleur
  const toA = asg => days.map(d => { const a = asg[d], pr = ['', '']; for (const t in a) pr[a[t].s] = t; return pr; });
  const seeds = starts.sort((x, y) => x.cost - y.cost).filter((s, k, arr) => k === 0 || s.cost !== arr[k - 1].cost).slice(0, 3);
  let A = toA(best.asg), cur = evalPlan(A);
  for (const sd of seeds) { let a0 = toA(sd.asg), c0 = evalPlan(a0); if (c0 == null) continue; let bA = a0, bC = c0; const N = 35000;
    for (let it = 0; it < N; it++) { const T = 40 * Math.pow(1 - it / N, 2) + 0.05, B = a0.map(x => x.slice()), i = Math.floor(Math.random() * 28), s = Math.random() < 0.5 ? 0 : 1;
      if (Math.random() < 0.5) { const t = all[Math.floor(Math.random() * all.length)]; if (B[i][s] === t) continue; if (B[i][1 - s] === t) B[i][1 - s] = B[i][s]; B[i][s] = t; }
      else { const j = Math.floor(Math.random() * 28), t = B[i][s], u = B[j][s]; if (i === j || t === u || B[j].includes(t) || B[i].includes(u)) continue; B[i][s] = u; B[j][s] = t; }
      const c = evalPlan(B); if (c == null) continue;
      if (c <= c0 || Math.random() < Math.exp((c0 - c) / T)) { a0 = B; c0 = c; if (c < bC) { bC = c; bA = B; } } }
    if (cur == null || bC < cur) { A = bA; cur = bC; } }
  days.forEach((d, i) => { best.asg[d] = { [A[i][0]]: Object.assign({ s: 0 }, SL[d][0]), [A[i][1]]: Object.assign({ s: 1 }, SL[d][1]) }; });
  p.weeks.forEach((w, wi) => { w.days = w.days.map((_, di) => { const a = best.asg[days[wi * 7 + di]]; const pair = ['', '']; for (const t in a) pair[a[t].s] = t; return pair; });
    const used = w.days.some(d => d.includes(chef)); w.bureau = chef && !used && days.slice(wi * 7, wi * 7 + 7).some(d => av[d][chef]) ? [chef] : [];
    // stages et missions hors Bora : colonne Bureau (comme sur les TdS officiels) ; congés : colonne Absents
    const wd = days.slice(wi * 7, wi * 7 + 7); for (const t of all) if (!w.absents.includes(t) && !w.bureau.includes(t) && prevAll().some(x => x.who === t && x.cat === 'mission_hors' && x.from <= wd[6] && x.to >= wd[0])) w.bureau.push(t);
    w.chef = chef && days.slice(wi * 7, wi * 7 + 7).filter(d => av[d][chef]).length >= 4 ? chef : ((S.roster.find(r => r.fn === 'interim') || {}).tri || chef); });
  const miss = []; for (const dt of days) for (const t of all) if (ow[dt][t] && best.asg[dt][t]) miss.push(`${t} le ${shortDate(dt)}`);
  const around = cg.map(x => { const cnt = (from, step) => { let n = 0; for (let k = 1; k <= 7; k++) { const d = E.addDays(from, step * k); const inP = d >= p.from && d <= days[27]; const w = inP ? !!(best.asg[d] && best.asg[d][x.who]) : !!(ctrlsWith(d) || []).some(c => c.tri === x.who); if (w || absentOn(x.who, d).length) break; n++; } return n; };
    const pre = x.from > p.from && !absentOn(x.who, E.addDays(x.from, -1)).length, post = x.to < days[27] && !absentOn(x.who, E.addDays(x.to, 1)).length; return `${x.who} (${x.cat === 'conge' ? 'congé' : x.cat === 'mission_hors' ? 'mission' : 'absence'} du ${shortDate(x.from)} au ${shortDate(x.to)}) : ${pre ? cnt(x.from, -1) + ' j de repos avant' : ''}${pre && post ? ', ' : ''}${post ? cnt(x.to, 1) + ' j de repos après' : ''}`; }).filter(s => /j /.test(s));
  p.genStats = { at: stamp(), v: window.ORCA_V || 0, sac: (p.genSac || []).slice(), tries, cost: Math.round(best.cost), offMiss: miss, around, offAsked: days.reduce((n, dt) => n + all.filter(t => ow[dt][t]).length, 0) };
  return { tries };
}
// demandes d'off de la période (une par demande, doublons retirés)
const offKey = x => `${x.who}|${x.from}|${x.to}`;
function propOffs(p) {
  const end = E.addDays(p.from, p.weeks.length * 7 - 1), seen = new Set(), out = [];
  for (const x of prevAll()) if (x.cat === 'off' && x.to >= p.from && x.from <= end && !seen.has(offKey(x))) { seen.add(offKey(x)); out.push(x); }
  return out.sort((a, b) => a.from < b.from ? -1 : a.from > b.from ? 1 : a.who < b.who ? -1 : 1);
}
function offTags(x) {
  const tags = [], n = daysBetween(x.from, x.to) + 1, all = prevAll().filter(y => y.who === x.who && offKey(y) !== offKey(x));
  if (n > 1) tags.push(`${n} offs collés`);
  if (/\b(vol|vols|avion|voyage|billet|bateau|ferry)\b|\bNT[A-Z]{2}\b/i.test(x.note || '')) tags.push('voyage');
  const lab = { conge: 'congé', mission_hors: 'mission', mission_bora: 'mission' };
  for (const y of all) { if (y.from === E.addDays(x.to, 1)) tags.push(y.cat === 'off' ? 'collé à un autre off' : lab[y.cat] ? `juste avant ${lab[y.cat] === 'congé' ? 'son congé' : 'sa mission'} du ${shortDate(y.from)}` : '');
    if (y.to === E.addDays(x.from, -1)) tags.push(y.cat === 'off' ? 'collé à un autre off' : lab[y.cat] ? `juste après ${lab[y.cat] === 'congé' ? 'son congé' : 'sa mission'}` : ''); }
  return [...new Set(tags.filter(Boolean))];
}
const WDN = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const dayN = dt => `${WDN[new Date(dt + 'T12:00:00').getDay()]} ${shortDate(dt)}`;
// plusieurs générations complètes si un off n'est pas donné : on garde celle qui en manque le moins (les règles restent obligatoires)
function generateTdsBest(p) {
  const offMissed = () => { const m = (p.genStats && p.genStats.offMiss) || []; return m.filter(x => !(p.genSac || []).some(k => k.startsWith(String(x).split(' ')[0] + '|'))).length; };
  let best = null, tries = 0;
  for (let k = 0; k < 6; k++) { const r = generateTds(p); if (!r) { if (!best) return null; break; } tries += r.tries; const n = offMissed();
    if (!best || n < best.n) best = { n, weeks: JSON.parse(JSON.stringify(p.weeks)), stats: JSON.parse(JSON.stringify(p.genStats)) };
    if (n === 0) break; }
  p.weeks = best.weeks; p.genStats = best.stats; return { tries };
}
function genConfHTML(p, issues) {
  const g = p.genStats, [gd, gt] = String(g.at || '').split(' '), today = gd === String(stamp()).split(' ')[0];
  const pairOf = dt => { const i = daysBetween(p.from, dt); return (p.weeks[Math.floor(i / 7)] || { days: [] }).days[i % 7] || []; };
  const offs = propOffs(p).map(x => { const ds = []; for (let d = x.from; d <= x.to; d = E.addDays(d, 1)) if (d >= p.from && daysBetween(p.from, d) < p.weeks.length * 7) ds.push(d); return { x, ds, miss: ds.filter(d => pairOf(d).includes(x.who)) }; });
  const nDays = offs.reduce((n, o) => n + o.ds.length, 0), nMiss = offs.reduce((n, o) => n + o.miss.length, 0);
  const sac = new Set(p.genSac || []), ok = !issues.length;
  const rules = ok ? `<div class="gc-l">Toutes les règles sont respectées (durées, repos, 44 h et 48 h sur 7 jours glissants, 2 jours de repos par semaine).</div>`
    : `<div class="gc-l gc-w"><b>${issues.length} point${issues.length > 1 ? 's' : ''} à revoir</b> dans les règles : voir « Points à revoir » plus bas.</div>`;
  const missTxt = offs.filter(o => o.miss.length).map(o => `${o.x.who} travaille le ${o.miss.map(dayN).join(' et le ')}`).join(', ');
  const offL = !nDays ? `<div class="gc-l">Aucun off demandé sur la période.</div>`
    : !nMiss ? `<div class="gc-l">${nDays > 1 ? `Les ${nDays} jours d'off demandés sont respectés.` : `Le jour d'off demandé est respecté.`}</div>`
    : `<div class="gc-l gc-w"><b>${nDays - nMiss} jour${nDays - nMiss > 1 ? 's' : ''} d'off sur ${nDays} respecté${nDays - nMiss > 1 ? 's' : ''}.</b> ${!ok ? 'Non respecté' : offs.every(o => !o.miss.length || sac.has(offKey(o.x))) ? 'Off sacrifié comme choisi' : 'Les règles ne permettent pas de tous les donner'} : ${esc(missTxt)}.</div>`;
  const chosen = offs.find(o => sac.has(offKey(o.x)));
  const row = o => { const k = offKey(o.x), tags = offTags(o.x), lost = o.miss.length > 0, d = o.x.from === o.x.to ? dayN(o.x.from) : o.ds.length === 2 && daysBetween(o.x.from, o.x.to) === 1 ? `${dayN(o.x.from)} et ${dayN(o.x.to)}` : `${dayN(o.x.from)} → ${dayN(o.x.to)}`;
    return `<label class="gc-o${lost ? ' lost' : ''}"><input type="radio" name="gcsac" value="${esc(k)}" ${(chosen ? sac.has(k) : lost) ? 'checked' : ''}><span>${triTag(o.x.who)} <b>${esc(d)}</b>${lost ? ' <span class="note">(sacrifié dans cette proposition)</span>' : ''}<br><span class="gc-why">${o.x.note ? '« ' + esc(o.x.note) + ' »' : 'Pas de raison notée'}</span>${tags.map(t => `<span class="gc-tag">${esc(t)}</span>`).join('')}</span></label>`; };
  const pick = (nMiss || chosen) && offs.length ? `<div class="gc-pick"><b>Choisir l'off qu'on peut sacrifier</b><div class="note">Le générateur garde tous les autres offs et respecte toujours les règles.</div>
    ${offs.map(row).join('')}<label class="gc-o"><input type="radio" name="gcsac" value="" ${chosen || nMiss ? '' : 'checked'}><span><b>Aucun</b> : garder tous les offs si possible</span></label>
    <button type="button" class="pri" data-prop="regen" data-id="${p.id}">Régénérer avec ce choix</button></div>` : '';
  return `<div class="box gconf${ok && !nMiss ? '' : ' warn'}" id="gconf"><div class="gc-h">${ok ? '✓' : '⚠'} TdS généré ${today ? '' : 'le ' + esc(shortDate(gd)) + ' '}à ${esc(gt || '')}</div>${rules}${offL}${pick}</div>`;
}
function genStatsHTML(p) {
  const g = p.genStats, [gd, gt] = String(g.at || '').split(' ');
  const rows = S.roster.map(r => { const w = [0, 1, 2, 3].map(k => p.weeks[k].days.filter(d => d.includes(r.tri)).length); const am = p.weeks.reduce((t, x) => t + x.days.filter(d => d[0] === r.tri).length, 0), pm = p.weeks.reduce((t, x) => t + x.days.filter(d => d[1] === r.tri).length, 0);
    return `<tr><th>${triTag(r.tri)}</th>${w.map(n => `<td class="${n > 4 ? 'ko' : n ? '' : 'nil'}" ${n ? '' : 'title="Absent cette semaine"'}>${n || '—'}</td>`).join('')}<td class="tot">${am + pm}</td><td>${am}</td><td>${pm}</td></tr>`; }).join('');
  // recalculé en direct : un off posé après la génération est aussi vérifié
  const miss = [], seen = new Set(); let asked = 0;
  for (let i = 0; i < p.weeks.length * 7; i++) { const dt = E.addDays(p.from, i), pair = p.weeks[Math.floor(i / 7)].days[i % 7] || [];
    for (const x of prevAll()) if (x.cat === 'off' && x.from <= dt && x.to >= dt && !seen.has(x.who + dt)) { seen.add(x.who + dt); asked++; if (pair.includes(x.who)) miss.push(`${x.who} le ${shortDate(dt)}`); } }
  const offL = asked ? `<li class="${miss.length ? 'w' : 'ok'}"><b>Offs demandés</b><span>${asked - miss.length} sur ${asked} respectés</span></li>${miss.map(s => { const m = String(s).match(/^(\w+) le (.+)$/); return `<li class="w">${m ? triTag(m[1]) : ''}<span>Off non respecté le ${esc(m ? m[2] : s)} : ${esc(m ? m[1] : '')} travaille ce jour-là</span></li>`; }).join('')}` : `<li class="ok"><b>Offs demandés</b><span>aucun sur la période</span></li>`;
  const arL = (g.around || []).map(s => { const m = String(s).match(/^(\w+) \((.+?)\) : (\d+) j de repos (avant|après)/); if (!m) return `<li><span>${esc(s)}</span></li>`; const n = +m[3], ok = n >= 2;
    return `<li class="${ok ? 'ok' : 'w'}">${triTag(m[1])}<span>${n} jour${n > 1 ? 's' : ''} de repos ${m[4]} · ${esc(m[2])}</span></li>`; }).join('');
  const wk = [0, 1, 2, 3].map(k => `<th>S${weekNo(E.addDays(p.from, k * 7))}</th>`).join('');
  return `<div class="box gstat"><div class="gs-h"><b>Proposition générée</b><span class="note">le ${esc(gd ? shortDate(gd) : '')} à ${esc(gt || '')}</span></div>
    <ul class="gs-l">${offL}</ul>
    ${arL ? `<div class="gs-t">Repos autour des congés et missions <span class="note">(souhaité : 2 jours ou plus)</span></div><ul class="gs-l">${arL}</ul>` : ''}
    <div class="gs-t">Vacations par contrôleur <span class="note">(objectif : 3 ou 4 par semaine)</span></div>
    <table class="ltab gs-tab"><thead><tr><th></th>${wk}<th>Total</th><th>Matins</th><th>Après-midi</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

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


// =====================================================================
// VOLS DU JOUR (remplace STATADS) : saisie des mouvements, programme des compagnies, liste, bilan mensuel
// =====================================================================
// Un mouvement = { id, d (date UTC), sens, hd, ha (heures UTC HH:MM), reg, cs, comp, typ, mtow, from, to, fr (I/V/Y/Z), com, tag, prev }
// Rangement : S.vols['YYYY-MM-DD'] (date UTC, comme STATADS) ; les mois anciens sont archivés en lecture seule (ref:volsarch:YYYY-MM).
S.vols ||= {}; S.avions ||= {}; S.usagers ||= {};
const VSENS = { D: 'Départ', A: 'Arrivée', L: 'Local', S: 'Départ hors AD', R: 'Arrivée hors AD', T: 'Transit', V: 'Vol hors AD' };
const VSC = { D: '#1e4fa3', A: '#2e7d32', L: '#7b3fa0', S: '#5b6675', R: '#5b6675', T: '#a16207', V: '#5b6675' };
let vSort = { k: 'd', asc: true }, vPage = 0, vMode = 'esc', vDate = null, vTab = 'jour', vShow = 'all', vFzPoste = true, vMonth = null, vFilt = { sens: '', com: '', q: '' };
const OACI = SITE.code === 'DEMO' ? 'NTTB' : SITE.code;
const vNowUTC = () => { const d = new Date(); return { d: d.toISOString().slice(0, 10), t: d.toISOString().slice(11, 16) }; };
// code OACI : « AA » → « NTAA » (deux lettres = terrain de Polynésie, préfixe NT)
const vAD = x => { x = (x || '').toUpperCase().trim(); return /^[A-Z]{2}$/.test(x) ? 'NT' + x : x; };
const vMin = t => t ? +t.slice(0, 2) * 60 + +t.slice(3, 5) : null;
// heure UTC → heure locale du terrain
const vLoc = (d, t) => { if (!t) return ''; let m = vMin(t) + SITE.utcOff * 60; return F(((m % 1440) + 1440) % 1440); };
const vKey = v => v.sens === 'A' || v.sens === 'R' ? v.ha || v.hd : v.hd || v.ha;   // heure qui compte pour le terrain
// journée locale → mouvements dont l'heure UTC tombe dans cette journée (ex. UTC−10 : 10:00 UTC → 10:00 UTC le lendemain)
function volsOfDay(dLoc) {
  const d1 = E.addDays(dLoc, 1), out = [];
  for (const d of [dLoc, d1]) for (const v of S.vols[d] || []) { const m = vMin(vKey(v)); const ok = m == null ? (v.jour ? v.jour === dLoc : d === dLoc) : vJour(v) === dLoc; if (ok) out.push(v); }
  return out.sort((a, b) => ((a.d + (vKey(a) || '')) > (b.d + (vKey(b) || '')) ? 1 : -1));
}
// tous les mouvements d'un mois (UTC), archives comprises
function volsOfMonth(ym) {
  const arch = (window.VOLS_ARCH || {})[ym], out = [];
  if (arch) for (const r of arch) out.push({ d: r[0], hd: r[1], reg: r[2], cs: r[3], comp: r[4], typ: r[5], mtow: r[6], from: vAD(r[7]), to: vAD(r[8]), ha: r[9], fr: r[10], com: r[11], tag: r[12] === 999 ? 0 : r[12], prev: r[12] === 999 ? 1 : 0, sens: r[13], arch: 1 });
  for (const d in S.vols) if (d.slice(0, 7) === ym) out.push(...S.vols[d]);
  return out.sort((a, b) => (a.d + (vKey(a) || '')).localeCompare(b.d + (vKey(b) || '')));
}
const vMonths = () => [...new Set([...Object.keys(window.VOLS_ARCH || {}), ...Object.keys(S.vols).map(d => d.slice(0, 7))])].sort().reverse();
const usagerNom = c => S.usagers[c] || c || '—';
// parc aérien : ce qu'on sait de chaque immatriculation (renseigné par l'import et par chaque saisie)
const avion = reg => S.avions[(reg || '').toUpperCase()] || null;
// fiche avion affichée dans le formulaire : type et masse viennent du parc, pas du vol
const vMasse = m => { m = String(m || '').replace(',', '.'); return m && !isNaN(+m) ? String(+(+m).toFixed(1)).replace('.', ',') + ' t' : ''; };
const vFiche = a => a ? [a.typ, vMasse(a.mtow), S.usagers[a.comp] || a.comp].filter(Boolean).join(', ') : '';
// champs demandés selon le type de vol
// vol en cours : premier horaire fait (décollage, entrée dans l'espace, départ hors AD), il reste le second à valider
const vRd = v => !!(v.prev && v.rd);
// réellement parti : un vol dont le départ est encore à venir n'est pas « en vol »
const vEnVol = v => vRd(v) && !!v.hd && Date.parse(v.d + 'T' + v.hd + ':00Z') <= Date.now() + 10 * 60000;
const vHors = v => v.sens === 'S' || v.sens === 'R' || v.sens === 'V';
// vol hors AD pas encore parti : le premier appui enregistre le départ, le second l'arrivée
const vHorsDep = v => vHors(v) && !vEnVol(v) && (v.sens !== 'R' || !!(v.hd && !v.ha));
// lieu d'arrivée choisi dans le tableau, gardé si la page se redessine avant la validation
const vDest = {};
function vDestOpts(v) { const L = vLieux(), cur = vDest[v.id] ?? vAD(v.to), n = {};
  for (const d in S.vols) for (const x of S.vols[d]) for (const c of [vAD(x.from), vAD(x.to)]) if (/^NT[A-Z]{2}$/.test(c) && c !== OACI && !L[c]) n[c] = (n[c] || 0) + 1;
  const ad = Object.keys(n).sort((a, b) => n[b] - n[a]).slice(0, 12); if (cur && !L[cur] && !ad.includes(cur)) ad.unshift(cur);
  const o = (c, t) => `<option value="${esc(c)}"${c === cur ? ' selected' : ''}>${esc(t)}</option>`;
  return `<option value="">Choisir le lieu…</option><optgroup label="Hors aérodrome">${Object.keys(L).map(c => o(c, c + (L[c].n ? ' · ' + L[c].n : ''))).join('')}</optgroup>${ad.length ? `<optgroup label="Aérodromes">${ad.map(c => o(c, c)).join('')}</optgroup>` : ''}<option value="*">Autre lieu…</option>`; }
document.addEventListener('change', e => { const i = e.target.closest && e.target.closest('[data-vdest]'); if (!i) return; const id = i.dataset.vdest; i.classList.remove('manque');
  if (i.value === '*') { delete vDest[id]; const v = Object.values(S.vols).flat().find(x => x.id === id); i.value = ''; if (v) volEdit(v); return; } vDest[id] = i.value; });
const vSpec = s => ({
  A: { x: 'Provenance', h: 'Heure d\'arrivée' }, D: { x: 'Destination', h: 'Heure de départ' },
  // hors AD : un lieu de la CTR autre que l'aéroport (hélistation, hélisurface…)
  S: { x: 'Lieu de départ dans la CTR', xs: 1, y: 'Destination hors CTR', h: 'Heure de départ' },
  R: { x: 'Provenance hors CTR', y: 'Lieu d\'arrivée dans la CTR', ys: 1, h: 'Heure d\'arrivée' },
  L: { h: 'Heure de décollage', h2: 'Heure d\'atterrissage' },
  T: { x: 'Provenance', y: 'Destination', h: 'Heure d\'entrée (1er contact)', h2: 'Heure de sortie (dernier contact)' },
  V: { x: 'Lieu de départ dans la CTR', xs: 1, y: 'Lieu d\'arrivée dans la CTR', ys: 1, h: 'Heure de début', h2: 'Heure de fin' },
  H: { x: 'Départ · lieu', xs: 1, y: 'Arrivée · lieu', ys: 1, h: 'Heure de départ', h2: 'Heure d\'arrivée' } })[s] || { x: 'Destination', h: 'Heure de départ' };
// journée locale d'un mouvement : avant 10:00 UTC (minuit local), il appartient à la journée de la veille
const vCut = () => F(((-SITE.utcOff * 60) % 1440 + 1440) % 1440);
// jour ATS d'un mouvement : jour local ; mais un mouvement juste après minuit pendant un MEDEVAC commencé la veille (TOT après minuit) reste sur la veille
const vJour = v => { const t = vKey(v); if (!t) return v.d; const j = t < vCut() ? E.addDays(v.d, -1) : v.d;
  const x = ((vMin(t) + SITE.utcOff * 60) % 1440 + 1440) % 1440; if (x > 360) return j;
  const pv = E.addDays(j, -1), meds = ((S.days || {})[pv] || {}).med || [];
  return meds.some(m => { const b = vMin(m.bria), e = vMin(m.tot); return b != null && e != null && e < b && x <= e + 30; }) ? pv : j; };
const vUTCDate = (jour, t) => t && t < vCut() ? E.addDays(jour, 1) : jour;
const vResume = (comp, fr, com, tag) => [S.usagers[comp] || comp, { I: 'IFR', V: 'VFR' }[fr] || fr, +com ? 'commercial' : 'non commercial', +tag ? tag + ' tour(s) de piste' : ''].filter(Boolean).join(', ');
// libellé du bouton d'enregistrement selon le type de vol
const vSaveLabel = s => { const b = document.querySelector('#ov .pri, #dlg .pri'); if (b && document.getElementById('vf_main')) b.textContent = s === 'A' ? 'Enregistrer l\'arrivée' : s === 'D' ? 'Enregistrer le départ' : s === 'L' ? 'Enregistrer le vol local' : s === 'T' ? 'Enregistrer le transit' : 'Enregistrer'; };
function learnAvion(v) { if (!v.reg) return; const a = S.avions[v.reg] ||= {}; for (const k of ['comp', 'typ', 'mtow', 'fr']) if (v[k]) a[k] = v[k]; if (vForceI(a.typ, a.comp)) a.fr = 'I'; a.com = v.com ? 1 : 0; }
const vJ = v => { if (v && vForceI(v.typ, v.comp)) v.fr = 'I'; return v; };

function viewVOLS() {
  const today = todayISO(); if (!/^\d{4}-\d\d-\d\d$/.test(vDate || '') || isNaN(Date.parse(vDate))) vDate = today; vMonth ||= today.slice(0, 7);
  // « Bilan du mois » retiré (v157) : les statistiques mensuelles sont dans la page Statistiques
  if (vTab === 'bilan') vTab = 'jour';
  const tabs = [['jour', 'Journée'], ['liste', 'Historique'], ['parc', 'Avions et exploitants']];
  const nav = `<nav class="vtabs" role="tablist">${tabs.map(([k, l]) => `<button role="tab" aria-selected="${vTab === k}" data-vtab="${k}">${l}</button>`).join('')}</nav>`;
  if (vTab !== 'jour') return `<div class="top"><h1>Vols</h1></div>${nav}` + (vTab === 'liste' ? volsListe() : vTab === 'bilan' ? volsBilan() : volsParc());
  volsCleanAuto();
  const L = volsOfDay(vDate), isToday = vDate === today, now = Date.now();
  const abs = (v, t) => Date.parse(v.d + 'T' + (t || vKey(v) || '00:00') + ':00Z');
  const isA = v => v.sens === 'A' || v.sens === 'R', kind = v => v.sens === 'A' ? 'arr' : v.sens === 'D' ? 'dep' : 'oth';   // vert = arrivée, rouge = départ, orange = tout le reste (local, transit, hors aérodrome)
  const late = v => isToday && v.prev && !vEnVol(v) && vKey(v) && abs(v) < now - 15 * 60000;
  const todo = L.filter(v => v.prev), done = L.filter(v => !v.prev);
  const next = isToday ? todo.filter(v => vKey(v) && !vEnVol(v)).sort((x, y) => abs(x) - abs(y))[0] : null;
  const turn = x => L.find(y => (y.sens === 'D' || y.sens === 'S') && y.reg && y.reg === x.reg && abs(y) >= abs(x));
  const ecart = v => { if (!v.hp || v.prev) return ''; let m = vMin(vKey(v)) - vMin(v.hp); if (m > 720) m -= 1440; if (m < -720) m += 1440; return m ? `<em class="${m > 0 ? 'lt' : 'ad'}">${m > 0 ? '+' : ''}${m} min</em>` : '<em>à l\'heure</em>'; };
  const verb = v => vHors(v) ? (vHorsDep(v) ? 'Décollé' : 'Arrivé') : isA(v) ? 'Atterri' : v.sens === 'D' || v.sens === 'S' ? 'Décollé' : v.sens === 'L' ? (v.rd ? 'Atterri' : 'Décollé') : v.sens === 'T' ? (v.rd ? 'Sorti' : 'Entré') : 'Terminé';
  const nowLab = v => vEnVol(v) ? verb(v) + ' maintenant' : 'Maintenant';
  // arrivée / départ : la couleur dit déjà le sens, pas de flèche ; les autres vols gardent provenance → destination
  const dirAD = v => v.sens === 'A' ? (vAD(v.from) || '?') : v.sens === 'D' ? (vAD(v.to) || '?') : v.sens === 'L' ? 'local' : (vAD(v.from) || '?') + ' → ' + (vAD(v.to) || '?');
  // trajet : l'heure collée au terrain concerné (NTTB pour une arrivée ou un départ, les deux terrains sinon) ; heure réelle si faite, sinon prévue
  // trajet sur une grille fixe (départ, heure de départ, flèche, arrivée, heure d'arrivée) : tout est aligné d'une ligne à l'autre
  const trajet = v => { const ad = x => `<span class="tj-ad${x === OACI ? ' me' : ''}">${esc(x || '?')}</span>`, h = x => `<span class="tj-t">${x || ''}</span>`, ar = '<span class="tj-ar">→</span>';
    const g = (f, hd, t, ha) => `<span class="tjg">${h(hd)}${ad(f)}${ar}${ad(t)}${h(ha)}</span>`;
    if (v.sens === 'A') return g(vAD(v.from), '', OACI, v.ha);
    if (v.sens === 'D') return g(OACI, v.hd, vAD(v.to), '');
    if (v.sens === 'L') return g(OACI, v.hd, OACI, vRd(v) ? 'en vol' : v.ha);
    return g(vAD(v.from), v.hd, vAD(v.to), vRd(v) ? '' : v.ha); };
  const row = v => { const a = avion(v.reg), t = vKey(v), hp = v.prev ? t : v.hp, k = kind(v);
    const typ = v.typ || (a && a.typ) || '';
    const ck = vSel && vSel.has(v.id);
    return `<tr class="${k} ${v.prev ? 'todo' : 'done'}${late(v) ? ' late' : ''}${v === next ? ' next' : ''}${ck ? ' sel' : ''}" id="vr_${v.id}" data-vedit="${v.d}|${v.id}">
      <td class="dt mut c-dt">${vSel ? `<span class="vck${ck ? ' on' : ''}" aria-hidden="true">${ck ? '✓' : ''}</span>` : ''}${v.d.slice(8, 10)}/${v.d.slice(5, 7)}</td>
      <td class="c-ty"><span class="vk ${k}">${isA(v) ? 'Arrivée' : v.sens === 'D' ? 'Départ' : esc(VSENS[v.sens] || v.sens)}</span></td>
      <td class="c-vol"><b>${esc(v.cs || v.reg || '—')}</b>${v.cs && v.reg && v.cs !== v.reg ? ` <span class="vreg">(${esc(v.reg)})</span>` : ''} <span class="vtyp">${esc(typ)}</span>${v.ponct ? ' <span class="mut">ponctuel</span>' : ''}${v.src === 'copie' && v.prev ? '<span class="vrec">recopié</span>' : ''}${v.note && v.prev ? `<span class="vrec" title="${esc(v.note)}">${esc(v.note)}</span>` : ''}</td>
      <td class="c-tr">${trajet(v)}</td>
      <td class="c-real">${v.prev
        ? `<form class="fc-real${vEnVol(v) ? ' air' : ''}" data-vreal="${v.d}|${v.id}">${vHors(v) && vEnVol(v) ? `<label class="vdl-l" for="ad_${v.id}">Arrivée</label><select id="ad_${v.id}" class="vdest" data-vdest="${v.id}">${vDestOpts(v)}</select>` : ''}<label class="sr" for="r_${v.id}">Heure réelle UTC</label><input id="r_${v.id}" inputmode="numeric" autocomplete="off" placeholder="${vEnVol(v) ? 'Heure' : 'hh:mm'}" maxlength="5" data-now="${nowLab(v)}" data-verb="${verb(v)}"><button type="submit" title="${verb(v)} : sans heure tapée, c'est l'heure actuelle UTC">${nowLab(v)}</button></form>${vEnVol(v) ? `<span class="air-t">${v.sens === 'T' ? "Dans l'espace" : 'En vol'} depuis ${v.hd}</span>` : late(v) ? '<span class="late-t">en retard</span>' : ''}`
        : `<span class="fc-ok">✓ ${isA(v) || v.sens === 'L' ? 'atterri' : v.sens === 'T' ? 'sorti' : v.sens === 'D' ? 'décollé' : 'fait'} ${ecart(v)}</span>`}</td>
      <td class="c-pz">${vSurPlateforme(v) && posteOf(v) ? `<b>${esc(posteOf(v))}</b>` : ''}</td></tr>`; };
  // à venir en haut (les vols en cours, puis le prochain), puis réalisés (le plus récent d'abord)
  // vols sans heure (vols locaux / départ préparés) : juste après le dernier mouvement horodaté du même avion, vols locaux avant le départ
  const lastOf = {}; for (const v of L) if (vKey(v) && v.reg) lastOf[v.reg] = Math.max(lastOf[v.reg] || 0, abs(v));
  const upK = v => vKey(v) ? abs(v) : (lastOf[v.reg] || 8.64e15) + (v.sens === 'D' ? 2 : 1);
  const up = todo.slice().sort((x, y) => vEnVol(y) - vEnVol(x) || upK(x) - upK(y) || L.indexOf(x) - L.indexOf(y)), past = done.slice().sort((x, y) => abs(y) - abs(x));
  // liste « À venir » courte : en cours, en retard ou dans l'heure (3 vols au moins) ; le reste s'ouvre avec le bouton
  const proche = v => vEnVol(v) || late(v) || (vKey(v) && abs(v) <= now + 3600000), court = isToday && !vSel && !vTout && up.length > 4;
  const vus = court ? up.filter((v, i) => i < 3 || proche(v)) : up, reste = up.length - vus.length, derT = up.filter(v => vKey(v)).map(v => abs(v)).sort((a, b) => b - a)[0];
  const plus = !isToday || vSel || (!reste && !vTout) || up.length <= 4 ? '' : `<button type="button" class="vplus" data-vtout aria-expanded="${!!vTout}">${reste ? `Voir ${reste > 1 ? `les ${reste} autres` : 'l\'autre'}${derT ? ', jusqu\'à ' + new Date(derT).toISOString().slice(11, 16) : ''}` : 'Réduire la liste'}</button>`;
  if (vSel && vSelDay !== vDate) vSel = null;
  const head = '<thead><tr><th>Date</th><th>Type</th><th>Vol</th><th>Trajet</th><th>Heure réelle</th><th class="c-pz">Poste</th></tr></thead>';
  const nRec = L.filter(v => v.src === 'copie' && v.prev).length, nPrev = L.filter(v => v.prev).length;
  const selBar = !L.length ? '' : vSel ? `<div class="vselt"><span class="chip" data-vsall="all">Tout cocher</span>${nRec ? `<span class="chip" data-vsall="rec">Vols recopiés (${nRec})</span>` : ''}${nPrev ? `<span class="chip" data-vsall="prev">Vols prévus sans heure réelle (${nPrev})</span>` : ''}<span class="chip" data-vsall="none">Aucun</span><button type="button" data-vstrips class="chip">✎ Strips des vols cochés</button></div>`
    : `<div class="vselt"><button type="button" data-vstrips class="vsel-btn">✎ Préparer les strips</button><button type="button" data-vson class="vsel-btn">☑ Sélectionner des vols</button></div>`;
  const selBot = !L.length || !vSel ? '' : `<div class="vselb"><b>${vSel.size} vol${vSel.size > 1 ? 's' : ''} sélectionné${vSel.size > 1 ? 's' : ''}</b><span class="sp"></span><button type="button" data-vsoff>Annuler</button><button type="button" class="danger" data-vsdel${vSel.size ? '' : ' disabled'}>Supprimer${vSel.size ? ' les ' + vSel.size + ' vol' + (vSel.size > 1 ? 's' : '') : ''}</button></div>`;
  const table = (title, list, n = list.length, fin = '') => list.length ? `<h2 class="vsec">${title} <span>${n}</span></h2><div class="vtbl"><table class="vft">${head}<tbody>${list.map(row).join('')}</tbody></table>${fin}</div>` : '';
  // frise de la journée : ouverture ATS (élargie aux vols hors horaires), une piste arrivées, une piste départs
  // frise : une pastille par avion. Arrivée + départ du même avion = une barre (temps au sol), point vert à gauche, rouge à droite.
  // Arrivée sans départ ce jour = barre qui file vers la droite (reste au sol). Départ d'un avion arrivé avant = barre qui vient de la gauche.
  // Local, transit, hors aérodrome = barre orange (temps en vol / dans l'espace), ou simple point s'il n'y a qu'une heure.
  const frise = (() => { if (!L.length) return '';
    const ats = SITE.ats && SITE.ats.utc && SITE.ats.utc[dow(vDate)], at = h => { const d = h >= '1000' ? vDate : E.addDays(vDate, 1); return Date.parse(d + 'T' + h.slice(0, 2) + ':' + h.slice(2) + ':00Z'); };
    const ab = x => vKey(x) ? abs(x) : NaN;   // vol sans heure : pas de position (et pas 00:00)
    const ts = L.map(x => ab(x)).filter(x => !isNaN(x)); let t0 = Math.min(...ts), t1 = Math.max(...ts);
    if (ats) { t0 = Math.min(t0, at(ats[0])); t1 = Math.max(t1, at(ats[1])); }
    t0 = Math.floor(t0 / 3600000 - .3) * 3600000; t1 = Math.ceil(t1 / 3600000 + .3) * 3600000; if (t1 - t0 < 3 * 3600000) t1 = t0 + 3 * 3600000;
    const X = t => Math.max(0, Math.min(100, (t - t0) / (t1 - t0) * 100)), tm = (x, h) => h ? Date.parse(x.d + 'T' + h + ':00Z') : NaN;
    // temps au sol d'après la règle : au moins N h après l'arrivée, puis la barre suit l'heure actuelle tant que l'avion n'est pas reparti
    const solEnd = a => { const rg = vRegle(a.reg, a.comp, a.typ); if (!rg || !(rg.sol > 0)) return null; const b = ab(a) + rg.sol * 3600000; return isToday && now > b ? now : b; };
    const items = [], byAc = {};
    const ak = x => { const t = ab(x); return isNaN(t) ? Infinity : t; };   // vol sans heure (départ prévu pas encore saisi) : après les vols horodatés, donc après l'arrivée du même avion
    for (const x of L.slice().sort((p, q) => (ak(p) - ak(q)) || ((p.sens === 'D') - (q.sens === 'D')))) {
      if (x.sens === 'A' || x.sens === 'D') { const k = x.reg || x.cs || x.id; (byAc[k] ||= []).push(x); continue; }
      const s = tm(x, x.hd), e = vRd(x) ? (now > s ? now : NaN) : tm(x, x.ha); items.push({ kind: 'oth', x, s: isNaN(s) ? e : s, e: isNaN(e) || isNaN(s) ? null : e, lab: x.cs || x.reg, title: `${x.cs || x.reg} · ${VSENS[x.sens] || x.sens} ${x.hd || ''}${x.ha ? '–' + x.ha : ''}` }); }
    for (const k in byAc) { const l = byAc[k]; let pend = null;
      for (const x of l) { if (x.sens === 'A') { if (pend) items.push({ kind: 'rot', a: pend, s: ab(pend), e: null }); pend = x; }
        else { if (pend) { let e = ab(x), est = 0; if (isNaN(e) && !isNaN(ab(pend))) { const se = solEnd(pend); if (se) { e = se; est = 1; } } items.push({ kind: 'rot', a: pend, d: x, s: ab(pend), e: isNaN(e) ? null : e, est }); pend = null; } else if (!isNaN(ab(x))) items.push({ kind: 'rot', d: x, s: null, e: ab(x) }); } }
      if (pend) { const se = isNaN(ab(pend)) ? null : solEnd(pend); items.push({ kind: 'rot', a: pend, s: ab(pend), e: se, est: se ? 1 : 0 }); } }
    for (let i = items.length - 1; i >= 0; i--) { const it = items[i]; if (it.kind === 'oth' && (it.s == null || isNaN(it.s))) { items.splice(i, 1); continue; } if (it.kind !== 'rot') continue; if (isNaN(it.s)) it.s = null; if (isNaN(it.e)) it.e = null; if (it.s == null && it.e == null) items.splice(i, 1); }
    // vols locaux faits pendant le temps au sol d'un avion (ULM…) : dessinés dans sa barre, sur la même ligne
    for (const it of items.filter(x => x.kind === 'rot' && x.a && x.s != null)) { const rg = it.a.reg; if (!rg) continue;
      const end = it.e == null ? Infinity : it.e;
      it.locs = items.filter(o => o.kind === 'oth' && o.x.sens === 'L' && o.x.reg === rg && o.s != null && o.s >= it.s && o.s <= end).sort((p, q) => p.s - q.s); }
    { const used = new Set(items.flatMap(x => x.locs || [])); for (let i = items.length - 1; i >= 0; i--) if (used.has(items[i])) items.splice(i, 1); }
    // placement en pistes sans chevauchement (largeur mini pour lire l'indicatif)
    // la barre a sa vraie longueur (elle suit les heures réelles) ; si elle est trop courte, l'indicatif s'écrit juste à droite
    const MIN = 2.6, LAB = 7.5;
    // groupe de chaque pastille : son poste (A à G) si on trie par poste, sinon tout ensemble
    const hasP = items.some(it => it.kind === 'rot' && posteOf(it.a || it.d)), byP = vFzPoste && hasP;
    const grp = it => !byP ? '' : it.kind === 'oth' ? (it.x.sens === 'L' ? (posteOf(it.x) || 'Sans poste') : it.x.sens === 'T' ? 'Transit' : 'Hors plateforme') : (posteOf(it.a || it.d) || 'Sans poste');
    const order = g => /^[A-G]$/.test(g) ? g.charCodeAt(0) : g === 'Sans poste' ? 200 : g === 'Transit' ? 201 : 202;
    const groups = [...new Set(items.map(grp))].sort((a, b) => order(a) - order(b)); let lane0 = 0; const glab = [];
    for (const g of groups) { const lanes = [];
      for (const it of items.filter(x => grp(x) === g).sort((p, q) => (p.s ?? t0) - (q.s ?? t0))) {
        it.l = it.s == null ? 0 : X(it.s); it.r = it.e == null ? (it.kind === 'rot' ? 100 : it.l) : X(it.e); if (it.r - it.l < MIN) it.r = Math.min(100, it.l + MIN), it.l = Math.min(it.l, 100 - MIN);
        it.out = it.r - it.l < LAB || !!(it.locs && it.locs.length && it.r < 75); it.lin = !!(it.locs && it.locs.length && !it.out); const end = it.out ? it.r + (it.locs && it.locs.length ? LAB * 2.2 : LAB) : it.r;
        let i = lanes.findIndex(e => e <= it.l); if (i < 0) { i = lanes.length; lanes.push(0); } lanes[i] = end + .6; it.lane = lane0 + i; }
      glab.push({ g, from: lane0, n: Math.max(1, lanes.length) }); lane0 += Math.max(1, lanes.length); }
    const lanes = { length: lane0 };
    const LH = 30, H = lanes.length * LH + 30;
    let hrs = ''; for (let t = t0; t <= t1; t += 3600000) hrs += `<span class="fz-h" style="left:${X(t)}%"><i>${new Date(t).toISOString().slice(11, 13)}</i></span>`;
    const atsBand = ats ? `<span class="fz-ats" style="left:${X(at(ats[0]))}%;width:${X(at(ats[1])) - X(at(ats[0]))}%"></span>` : '';
    const nowL = now > t0 && now < t1 ? `<span class="fz-now" style="left:${X(now)}%"><b>${new Date(now).toISOString().slice(11, 16)}</b></span>` : '';
    const dot = (x, c) => x ? `<i class="fz-d ${c}${x.prev ? '' : ' ok'}${late(x) ? ' late' : ''}" data-vgo="${x.id}" title="${esc((x.cs || x.reg) + ' ' + (x.sens === 'A' ? 'arrivée' : 'départ') + ' ' + (vKey(x) || ''))}"></i>` : '';
    const pill = it => { const st = `left:${it.l}%;width:${it.r - it.l}%;top:${24 + it.lane * LH}px`;
      if (it.kind === 'oth') { const x = it.x; return `<button type="button" class="fz-p oth${x.prev ? '' : ' ok'}${it.e == null ? ' pt' : ''}${it.out ? ' out' : ''}" style="${st}" data-vgo="${x.id}" title="${esc(it.title)}"><span class="fz-l">${esc(it.lab)}</span></button>`; }
      const a = it.a, d = it.d, nl = (it.locs || []).length, lab = ([...new Set([a && a.cs, d && d.cs].filter(Boolean))].join(' / ') || (a || d).reg) + (nl ? ` · ${nl} vol${nl > 1 ? 's' : ''} loca${nl > 1 ? 'ux' : 'l'}` : '');
      const w = it.r - it.l, locs = (it.locs || []).map((o, k) => { const L = Math.max(0, (X(o.s) - it.l) / w * 100), R = Math.min(100, ((o.e == null ? X(o.s) + MIN : X(o.e)) - it.l) / w * 100);
        return `<button type="button" class="fz-loc${o.x.prev ? '' : ' ok'}" style="left:${L}%;width:${Math.max(R - L, 3)}%" data-vgo="${o.x.id}" title="${esc(o.title)}">L${k + 1}</button>`; }).join('');
      const cls = (a ? '' : ' fromL') + (d ? '' : ' toR') + ((a ? !a.prev : true) && (d ? !d.prev : true) ? ' ok' : '');
      return `<span class="fz-p rot${cls}${it.out ? ' out' : ''}" style="${st}" data-vctx="${a && a.prev ? a.id : d ? d.id : (a || d).id}" title="${esc(((a || d).reg || '') + ' · ' + (a ? 'arr. ' + (vKey(a) || '') : 'déjà au sol') + ' → ' + (d ? 'dép. ' + (vKey(d) || '') : 'reste au sol'))}">${dot(a, 'arr')}${locs}<span class="fz-l${it.lin ? ' fz-lr' : ''}" data-vgo="${(a || d).id}">${esc(lab)}</span>${dot(d, 'dep')}</span>`; };
    return `<section class="frise" aria-label="Frise de la journée" data-t0="${t0}" data-t1="${t1}"><div class="fz-leg"><span><i class="fz-d arr ok"></i>Arrivée</span><span><i class="fz-d dep ok"></i>Départ</span><span><i class="lg-rot"></i>Au sol</span><span><i class="lg-toR"></i>Reste au sol / déjà là</span><span><i class="lg-oth"></i>Local, transit, hors AD</span><span class="mut">Point plein : réalisé, point creux : à venir. Touche un vol pour aller à sa ligne.</span></div>
      ${hasP ? `<div class="vchips fz-sw"><button type="button" class="vchip" aria-pressed="${byP}" data-vfzp="1">Par poste</button><button type="button" class="vchip" aria-pressed="${!byP}" data-vfzp="0">Compact</button></div>` : ''}
      <div class="fz-wrap">${byP ? `<div class="fz-lab" style="height:${H}px">${glab.map(x => `<span style="top:${24 + x.from * LH}px;height:${x.n * LH}px"><b>${esc(x.g.length === 1 ? 'Poste ' + x.g : x.g)}</b></span>`).join('')}</div>` : ''}
      <div class="fz-scroll"><div class="fz" style="height:${H}px">${byP ? glab.map(x => `<i class="fz-gl" style="top:${22 + x.from * LH}px"></i>`).join('') : ''}${atsBand}${hrs}${items.map(pill).join('')}${nowL}</div></div></div></section>`; })();
  const pct = L.length ? Math.round(100 * done.length / L.length) : 0;
  const dl = new Date(vDate + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  return `<div class="vhead"><div><h1>Vols</h1><p class="vdate">${dl} ${vRelBadge(vDate)} <span class="vrange">${volsAtsUTC(vDate)}</span></p></div>
    <div class="vnav vdnav"><button data-vd="-1" aria-label="Jour précédent">‹</button><div class="vdays">${[-1, 0, 1].map(k => { const d = E.addDays(vDate, k), dt = new Date(d + 'T12:00:00'); return `<button type="button" data-vgoday="${d}" class="${d === today ? 'vtd' : ''}${k === 0 ? ' vsel' : ''}"${k === 0 ? ' aria-current="date"' : ''}>${dt.toLocaleDateString('fr-FR', { weekday: 'short' })} ${dt.getDate()}</button>`; }).join('')}</div><button data-vd="1" aria-label="Jour suivant">›</button><span class="vcal"><button type="button" data-vcalp aria-label="Choisir une date dans le calendrier" title="Calendrier">📅</button><input type="date" id="vpick" value="${vDate}" aria-label="Choisir le jour" tabindex="-1"></span><button data-vd="0" class="vtoday"${[-1, 0, 1].some(k => E.addDays(vDate, k) === today) ? ' disabled title="Aujourd\'hui est déjà visible"' : ''}>Aujourd'hui</button></div></div>
  ${nav}
  <section class="vsum">
    <div class="vs-l"><p><b>${done.length}</b> mouvement${done.length > 1 ? 's' : ''} réalisé${done.length > 1 ? 's' : ''} sur <b>${L.length}</b> prévu${L.length > 1 ? 's' : ''} ce jour${todo.length ? ` · <b>${todo.length}</b> encore à venir` : ''}</p><div class="vbar" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><span style="width:${pct}%"></span></div>
      <div class="vcnt">${[['arr', 'Arrivées'], ['dep', 'Départs'], ['oth', 'Autres']].map(([k, l]) => { const all = L.filter(x => kind(x) === k); return k === 'oth' && !all.length ? '' : `<span><i class="d-${k}"></i>${l} <b>${all.filter(x => !x.prev).length}</b> / ${all.length}</span>`; }).join('')}</div></div>
    <div class="vs-r"><button type="button" class="pri big" data-vnew="">+ Ajouter un vol</button><button type="button" data-vprog title="Programme des vols, planning des postes, fichier STATADS ou vols non réguliers du BRIA (PDF, CSV ou Excel)">Importer un document</button><button type="button" data-vcopy title="Recopie comme prévus les vols Air Tahiti et Air Moana du même jour la semaine dernière (montre la liste avant)">Recopier les vols de J-7</button></div>
  </section>
  ${!L.length ? `<div class="vempty"><p><b>Aucun vol prévu ce jour.</b></p><p>Importe le programme des compagnies, ou ajoute un vol.</p></div>` : frise + selBar + table('À venir', vus, up.length, plus) + table('Réalisés', past) + selBot}
  ${(() => { const n = vCorbDay(vDate).length; return n ? `<p class="vcorbl"><button type="button" class="qk" data-vcorb>🗑 Vols supprimés ce jour (${n}) · restaurer</button></p>` : ''; })()}
  <p class="vfoot">Heures en UTC. Case vide : le bouton enregistre l'heure UTC actuelle. Pour une autre heure, tape-la (1803 ou 18:03) puis appuie sur le bouton. Touche une ligne pour tout modifier.</p>`;
}
// horaires ATS du jour, en UTC (semaine type du NOTAM, corrigée par une ouverture anticipée ou une extension saisie)
function volsAtsUTC(dLoc) {
  const ats = SITE.ats && SITE.ats.utc && SITE.ats.utc[dow(dLoc)]; if (!ats) return '';
  const u = h => h.slice(0, 2) + ':' + h.slice(2), toU = m => F(((m - SITE.utcOff * 60) % 1440 + 1440) % 1440);
  let o = u(ats[0]), c = u(ats[1]), x = '';
  try { const r = C(dLoc); if (r && !r.empty) { if (r.mainOuv && r.openReal != null) { o = toU(r.openReal); x = ' (ouverture anticipée)'; } if (r.mainExt && r.closeInitial != null) { c = toU(r.closeInitial); x += ' (extension)'; } } } catch (e) {}
  return `Tour ouverte de ${o} à ${c} UTC${x}`;
}
// le pré-remplissage automatique (vols de J-7 recopiés) est abandonné : on retire les vols ainsi créés et pas encore réalisés
function volsCleanAuto() {
  let n = 0;
  for (const d in S.vols) { const k = S.vols[d].filter(x => !(x.src === 'J-7' && x.prev)); n += S.vols[d].length - k.length; if (k.length !== S.vols[d].length) { if (k.length) S.vols[d] = k; else delete S.vols[d]; } }
  delete S.vprefill; if (n) setTimeout(save);
}
// heure réelle tapée par le contrôleur : « 1803 », « 18:03 », « 18h03 », vide = maintenant
function volsSetReal(dk, id, raw, dest) {
  const v = (S.vols[dk] || []).find(x => x.id === id); if (!v) return;
  let t; const s = (raw || '').replace(/\D/g, '');
  if (!s) t = vNowUTC().t; else { const p = s.padStart(4, '0'); if (s.length < 3 || +p.slice(0, 2) > 23 || +p.slice(2) > 59) return toast('Heure à taper comme 1803 ou 18:03'); t = p.slice(0, 2) + ':' + p.slice(2); }
  // vol hors AD en cours : on enregistre l'arrivée (lieu et heure), jamais le départ une seconde fois
  if (vHors(v) && vEnVol(v)) {
    const to = vAD(dest ?? vDest[id] ?? v.to); if (!to || to === '*') { const i = document.getElementById('ad_' + id); if (i) { i.classList.add('manque'); i.focus(); } return toast('Choisis d\'abord le lieu d\'arrivée'); }
    if (to === OACI) return toast(`Arrivée à ${OACI} : ouvre le vol et choisis « Arrivée »`);
    const da = s ? (t < v.hd ? E.addDays(v.d, 1) : v.d) : vNowUTC().d, mn = Math.max(0, Math.round((Date.parse(da + 'T' + t + ':00Z') - Date.parse(v.d + 'T' + v.hd + ':00Z')) / 60000));
    if (mn > 360 && !volsSetReal.ok) return ask(`${t} UTC pour ${v.cs || v.reg} ?`, `Ça fait ${Math.floor(mn / 60)} h ${String(mn % 60).padStart(2, '0')} de vol (départ à ${v.hd} UTC). Vérifie qu'il s'agit bien de l'heure UTC.`, 'Confirmer', () => { volsSetReal.ok = 1; close(); volsSetReal(dk, id, s || t, to); volsSetReal.ok = 0; });
    if (to !== vAD(v.to)) { delete v.shipA; if (v.ship != null) { if (v.ship) v.shipD = 1; delete v.ship; } }
    v.to = to; v.sens = vHorsType(vAD(v.from), to, { d: !!(v.shipD ?? v.ship), a: !!(v.shipA ?? v.ship) }) || v.sens; v.ha = t; if (da !== v.d) v.da = da; else delete v.da;
    delete v.prev; delete v.rd; delete vDest[id]; v.by = S.user; v.at = stamp(); save(); render(); return toast(`${v.cs || v.reg} : arrivé à ${to} à ${t} UTC`); }
  // vol local : 1er appui = décollage (le vol reste en cours), 2e appui = atterrissage
  if ((v.sens === 'L' || v.sens === 'T') && v.rd) { v.ha = t; if (v.hd && t < v.hd) v.da = E.addDays(v.d, 1); else delete v.da; delete v.prev; delete v.rd; v.by = S.user; v.at = stamp(); save(); render(); return toast(`${v.cs || v.reg} : ${v.sens === 'T' ? 'sorti' : 'atterri'} à ${t} UTC`); }
  const plan = vKey(v) ? Date.parse(v.d + 'T' + vKey(v) + ':00Z') : Date.parse((v.jour ? vUTCDate(v.jour, t) : v.d) + 'T' + t + ':00Z');   // vol sans heure : sa journée locale décide du jour UTC
  // jour UTC le plus proche de l'heure prévue (vol qui passe minuit UTC)
  const d = !s ? vNowUTC().d : [E.addDays(v.d, -1), v.d, E.addDays(v.d, 1)].sort((x, y) => Math.abs(Date.parse(x + 'T' + t + ':00Z') - plan) - Math.abs(Date.parse(y + 'T' + t + ':00Z') - plan))[0];
  const gap = Math.round(Math.abs(Date.parse(d + 'T' + t + ':00Z') - plan) / 60000);
  if (gap > 180 && !volsSetReal.ok) return ask(`${t} UTC pour ${v.cs || v.reg} ?`, `C'est ${Math.floor(gap / 60)} h ${String(gap % 60).padStart(2, '0')} d'écart avec l'heure prévue (${vKey(v)} UTC). Vérifie qu'il s'agit bien de l'heure UTC.`, 'Confirmer', () => { volsSetReal.ok = 1; close(); volsSetReal(dk, id, raw); volsSetReal.ok = 0; });
  const hDep = vHorsDep(v); v.hp ||= vKey(v); if (v.sens === 'A' || (v.sens === 'R' && !hDep)) v.ha = t; else v.hd = t; if (v.sens === 'L' || v.sens === 'T' || hDep) { v.rd = 1; v.ha = ''; delete v.da; } else { delete v.prev; delete v.rd; } v.by = S.user; v.at = stamp();
  if (d !== dk) { S.vols[dk] = S.vols[dk].filter(x => x !== v); v.d = d; (S.vols[d] ||= []).push(v); }
  learnAvion(v); save(); render(); toast(`${v.cs || v.reg} : ${v.sens === 'A' || (v.sens === 'R' && !hDep) ? 'atterri' : 'décollé'} à ${t} UTC`);
}
// le bouton dit ce qu'il va enregistrer : « Atterri maintenant » ou « Atterri à 18:03 »
document.addEventListener('input', e => { const i = e.target.closest('[data-verb]'); if (!i) return; const s = i.value.replace(/\D/g, ''), b = i.form.querySelector('[type=submit]');
  b.textContent = s.length >= 3 ? '✓ ' + s.padStart(4, '0').replace(/(\d\d)(\d\d)/, '$1:$2') : s ? '✓' : i.dataset.now || 'Maintenant'; });
// heures : les deux points s'ajoutent tout seuls (1803 → 18:03)
document.addEventListener('input', e => { const i = e.target; if (!i.matches || !i.matches('#vf_h, #vf_h2, .fc-real input')) return;
  const s = i.value.replace(/\D/g, '').slice(0, 4), f = s.length > 2 ? s.slice(0, 2) + ':' + s.slice(2) : s; if (i.value !== f) i.value = f; }, true);
// la date saisie est la date UTC ; on indique sous l'heure dans quelle journée locale le vol sera rangé (J = J de 10:00 à 23:59 UTC, puis J+1 de 00:00 à 09:59 UTC)
function vUtcHint() { const o = document.getElementById('vf_utc'), d = document.getElementById('vf_d'), h = document.getElementById('vf_h'); if (!o || !d || !h) return;
  const t = /^\d\d:\d\d$/.test(h.value) ? h.value : ''; if (!d.value || !t) return o.textContent = '';
  const j = t < vCut() ? E.addDays(d.value, -1) : d.value; o.textContent = `Rangé dans la journée locale du ${new Date(j + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}` + (j !== vDate ? ' (autre page que celle affichée)' : ''); }
// la date UTC suit l'heure tapée, pour rester dans la journée locale affichée (l'après-midi à Tahiti, c'est déjà le lendemain en UTC) — sauf si la date a été changée à la main
document.addEventListener('input', e => { if (!e.target.matches) return; if (e.target.matches('#vf_d')) e.target.dataset.touched = 1;
  if (e.target.matches('#vf_h')) { const d = document.getElementById('vf_d'), t = e.target.value; if (d && !d.dataset.touched && vDate && /^\d\d:\d\d$/.test(t) && document.querySelector('#dlg h2') && /^(Ajouter un vol|Départ de|Vol local de)/.test(document.querySelector('#dlg h2').textContent.trim())) { const nd = vUTCDate(vDate, t); if (d.value !== nd) { d.value = nd; d.dispatchEvent(new Event('change', { bubbles: true })); } } }
  if (e.target.matches('#vf_h, #vf_d')) vUtcHint(); });
document.addEventListener('change', e => { if (e.target.matches && e.target.matches('#vf_d')) vUtcHint(); });
document.addEventListener('click', e => { if (e.target.closest('[data-vnow="vf_h"]')) setTimeout(vUtcHint); });
// résumé de « Plus de détails » mis à jour pendant la saisie
// (les cases se remplissent aussi toutes seules d'après l'avion : on relit la fiche après chaque action, pas seulement quand on touche aux détails)
const vResMaj = () => { const r = document.getElementById('vf_res'), f = r && r.closest('form'); if (f && f.fr) r.textContent = vResume(f.comp.value.toUpperCase().trim(), f.fr.value, f.com.value, f.tag.value); };
for (const ev of ['input', 'change', 'click', 'focusout']) document.addEventListener(ev, () => { if (document.getElementById('vf_res')) { setTimeout(vResMaj); setTimeout(vResMaj, 60); } });
document.addEventListener('submit', e => { const f = e.target.closest('[data-vreal]'); if (!f) return; e.preventDefault(); const [d, id] = f.dataset.vreal.split('|'), val = f.querySelector('input').value;
  // « Maintenant » (sans heure tapée) sur un vol prévu un autre jour qu'aujourd'hui : on demande confirmation
  const v = (S.vols[d] || []).find(x => x.id === id), jour = v && vJour(v);
  if (!val.trim() && v && jour !== todayISO()) return vNowAsk(v, jour, () => { volsSetReal.ok = true; try { volsSetReal(d, id, ''); } finally { volsSetReal.ok = false; } });
  volsSetReal(d, id, val); });
function volsListe() {
  const ms = vMonths(); if (!ms.includes(vMonth)) vMonth = ms[0] || todayISO().slice(0, 7);
  const all = volsOfMonth(vMonth), q = vFilt.q.trim().toUpperCase();
  const L0 = all.filter(v => (!vFilt.sens || v.sens === vFilt.sens) && (vFilt.com === '' || String(v.com ? 1 : 0) === vFilt.com) && (!q || [v.reg, v.cs, v.comp, v.typ, v.from, v.to].some(x => (x || '').toUpperCase().includes(q))));
  const key = v => vSort.k === 'd' ? v.d + (vKey(v) || '') : String(v[vSort.k] ?? ''), L = L0.slice().sort((a, b) => (key(a) > key(b) ? 1 : key(a) < key(b) ? -1 : 0) * (vSort.asc ? 1 : -1));
  const PG = 200, np = Math.max(1, Math.ceil(L.length / PG)); if (vPage >= np) vPage = 0;
  const th = (k, l) => `<th data-vsort="${k}" class="srt">${l}${vSort.k === k ? (vSort.asc ? ' ▲' : ' ▼') : ''}</th>`;
  return `<div class="box"><div class="vfilt"><select id="vmonth">${ms.map(m => `<option value="${m}" ${m === vMonth ? 'selected' : ''}>${new Date(m + '-15').toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}</option>`).join('')}</select>
    <select id="vfs"><option value="">Tous les sens</option>${Object.entries(VSENS).map(([k, l]) => `<option value="${k}" ${vFilt.sens === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
    <select id="vfc"><option value="">Commerciaux et non commerciaux</option><option value="1" ${vFilt.com === '1' ? 'selected' : ''}>Commerciaux</option><option value="0" ${vFilt.com === '0' ? 'selected' : ''}>Non commerciaux</option></select>
    <input id="vfq" placeholder="Immat, n° de vol, usager, type, terrain…" value="${esc(vFilt.q)}">
    <button type="button" data-vexp>Exporter (CSV STATADS)</button></div>
    <div class="vpg"><span class="note">${L.length} mouvement(s) · dates et heures UTC · toucher un titre de colonne pour trier</span>${np > 1 ? `<span><button type="button" data-vpg="-1" ${vPage ? '' : 'disabled'}>◀</button> page ${vPage + 1} / ${np} <button type="button" data-vpg="1" ${vPage < np - 1 ? '' : 'disabled'}>▶</button></span>` : ''}</div>
    <div class="scroll"><table class="ltab vtab"><thead><tr>${th('d', 'Date')}${th('sens', 'Sens')}${th('reg', 'Immat')}${th('cs', 'N° vol')}${th('comp', 'Usager')}${th('typ', 'Type')}${th('from', 'Origine')}${th('hd', 'H. dép')}${th('to', 'Destination')}${th('ha', 'H. arr')}${th('fr', 'I/V')}${th('com', 'Com.')}${th('tag', 'TdP')}</tr></thead>
    <tbody>${L.slice(vPage * PG, vPage * PG + PG).map(v => `<tr class="${v.prev ? 'prev' : ''}" ${v.arch ? '' : `data-vedit="${v.d}|${v.id}"`}><td>${v.d.split('-').reverse().join('/')}</td><td>${esc(v.sens)}</td><td>${esc(v.reg)}</td><td>${esc(v.cs)}</td><td>${esc(v.comp)}</td><td>${esc(v.typ || '')}</td><td>${esc(vAD(v.from) || '')}</td><td>${esc(v.hd || '')}</td><td>${esc(vAD(v.to) || '')}</td><td>${esc(v.ha || '')}</td><td>${esc(v.fr || '')}</td><td>${v.com ? '✓' : ''}</td><td>${v.tag || ''}</td></tr>`).join('')}</tbody></table></div></div>`;
}
// ---------- bilan mensuel (format STATADS : mouvements sur l'aérodrome par usager, IFR / VFR)
// règle de comptage : départ = 1, arrivée = 1, vol local = 2 (décollage + atterrissage) + 2 par tour de piste ; transit et vols hors AD non comptés
const VCOUNT = v => v.prev ? 0 : v.sens === 'D' || v.sens === 'A' ? 1 : v.sens === 'L' ? 2 + 2 * (+v.tag || 0) : 0;
function bilanOf(ym) {
  const L = volsOfMonth(ym), g = { 1: {}, 0: {} }, bySens = {};
  for (const v of L) { const n = VCOUNT(v); bySens[v.sens] = (bySens[v.sens] || 0) + (v.prev ? 0 : 1); if (!n) continue; const c = v.com ? 1 : 0, u = usagerNom(v.comp); g[c][u] ||= { I: 0, V: 0 }; g[c][u][v.fr === 'V' ? 'V' : 'I'] += n; }
  const tot = c => Object.values(g[c]).reduce((t, x) => ({ I: t.I + x.I, V: t.V + x.V }), { I: 0, V: 0 });
  return { g, tc: tot(1), tn: tot(0), bySens, n: L.length, prev: L.filter(v => v.prev).length };
}
function volsBilan() {
  const ms = vMonths(); if (!ms.includes(vMonth)) vMonth = ms[0] || todayISO().slice(0, 7);
  const b = bilanOf(vMonth), mn = new Date(vMonth + '-15').toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  const tbl = (c, t) => `<table class="ltab vbil"><thead><tr><th>${c ? 'Commerciaux' : 'Non commerciaux'} sur A/D</th><th>IFR</th><th>VFR</th></tr></thead><tbody>${Object.entries(b.g[c]).sort((x, y) => (y[1].I + y[1].V) - (x[1].I + x[1].V)).map(([u, x]) => `<tr><td>${esc(u)}</td><td>${x.I}</td><td>${x.V}</td></tr>`).join('')}<tr class="tot"><td>Total</td><td>${t.I}</td><td>${t.V}</td></tr><tr class="tot"><td>Total ${c ? 'commerciaux' : 'non commerciaux'} sur A/D</td><td colspan="2">${t.I + t.V}</td></tr></tbody></table>`;
  const sent = ((S.sent || {})[vMonth] || {}).stat;
  return `<div class="box"><div class="vfilt"><select id="vmonth">${ms.map(m => `<option value="${m}" ${m === vMonth ? 'selected' : ''}>${new Date(m + '-15').toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}</option>`).join('')}</select>
    <button type="button" data-vbprint>Imprimer / PDF</button><button type="button" data-vbcsv>Exporter le mois (CSV STATADS)</button><button type="button" data-vbmail>Copier le mail</button>
    ${isChef() ? `<button type="button" class="${sent ? 'ghost' : 'pri'}" data-vbsent>${sent ? '✓ Envoyé le ' + shortDate(sent) + ' (annuler)' : 'Marquer envoyé'}</button>` : ''}</div>
    <h2>Bilan statistique · ${esc(SITE.nom)} · ${mn}</h2>${volsCharts(vMonth, b)}
    <div class="vbils">${tbl(1, b.tc)}${tbl(0, b.tn)}</div>
    <p class="vgt">Total général des mouvements : <b>${b.tc.I + b.tc.V + b.tn.I + b.tn.V}</b></p>
    <p class="note">Comptage : départ et arrivée = 1 mouvement, vol local = 2 (+ 2 par tour de piste), transit et vols hors AD non comptés. ${b.prev ? `<b class="hc-todo">${b.prev} vol(s) encore « prévu(s) » non comptés.</b> ` : ''}Détail des lignes du mois : ${Object.entries(b.bySens).map(([s, n]) => `${VSENS[s] || s} ${n}`).join(' · ')}. À comparer une première fois avec un bilan de STATADS.</p></div>`;
}
let vParc = 'av', vRgTri = 'ex';
let vParcOpen = new Set(), vParcAll = new Set();
function volsParc() {
  const nA = Object.keys(S.avions).length, nU = Object.keys(S.usagers).length, arch = Object.keys(window.VOLS_ARCH || {}).sort();
  const used = new Set(); for (const a of Object.values(S.avions)) if (a.comp) used.add(a.comp); for (const d in S.vols) for (const x of S.vols[d]) if (x.comp) used.add(x.comp);
  const miss = [...used].filter(c => !S.usagers[c]).sort();
  const seg = `<div class="vchips vparc-seg"><button type="button" class="vchip" aria-pressed="${vParc === 'av'}" data-vparc="av">Avions <span>${nA}</span></button><button type="button" class="vchip" aria-pressed="${vParc === 'us'}" data-vparc="us">Exploitants <span>${nU}</span></button><button type="button" class="vchip" aria-pressed="${vParc === 'rg'}" data-vparc="rg">Terrains par défaut <span>${(S.vregles || []).length}</span></button></div>`;
  const warn = miss.length && vParc !== 'av' ? `<p class="vwarn"><b>${miss.length} exploitant(s) sans nom</b> : ${miss.map(c => `<button type="button" class="vlink" data-vusg="${esc(c)}">${esc(c)}</button>`).join(' ')}. Touche un code pour lui donner son nom.</p>` : '';
  let body;
  if (vParc === 'rg') {
    const R = (S.vregles || []).map((r, i) => Object.assign({ i }, r)), ad = c => c ? `<span class="vrad">${esc(c)}</span>` : '<span class="note">—</span>', ed = isChef();
    const nom = r => r.k === 'reg' ? (avion(r.who.replace(/[^A-Z0-9]/g, '')) || {}).comp || r.who : r.who;
    R.sort((x, y) => nom(x).localeCompare(nom(y)) || (x.k === 'reg') - (y.k === 'reg') || x.who.localeCompare(y.who));
    const row = r => `<tr${ed ? ` data-vrg="${r.i}"` : ''}><td><b>${esc(r.who)}</b> <span class="note">${r.k === 'reg' ? 'cet avion' : esc(S.usagers[r.who] || '')}</span></td><td>${r.k === 'reg' ? esc(r.who) : r.jet ? 'Jets' : 'Tous'}</td>`;
    const tri = `<div class="vchips"><button type="button" class="vchip" aria-pressed="${vRgTri !== 'mv'}" data-vrgtri="ex">Par exploitant</button><button type="button" class="vchip" aria-pressed="${vRgTri === 'mv'}" data-vrgtri="mv">Par mouvement</button></div>`;
    let tab;
    if (vRgTri === 'mv') {
      const MV = [['Arrivées : vient de', r => r.a ? ad(r.a) : ''], ['Départs : repart vers', r => r.d ? ad(r.d) : ''], ['Transits : de / vers', r => r.ti || r.to ? ad(r.ti) + ' / ' + ad(r.to) : ''], ['Temps au sol au moins', r => r.sol ? esc(String(r.sol).replace('.', ',')) + ' h' : ''], ['Après une arrivée', r => r.apres === 'L' ? 'Vol local' : '']];
      tab = MV.map(([t, f]) => { const l = R.filter(f); return `<h3 class="vrgh">${t} <span class="note">${l.length}</span></h3><div class="vplist"><table class="vptab"><thead><tr><th>Pour</th><th>Avions</th><th>Règle</th></tr></thead><tbody>${l.map(r => row(r) + `<td>${f(r)}</td></tr>`).join('') || '<tr><td colspan="3" class="note">Aucune règle.</td></tr>'}</tbody></table></div>`; }).join('');
    } else tab = `<div class="vplist"><table class="vptab"><thead><tr><th>Pour</th><th>Avions</th><th>Arrivée : vient de</th><th>Départ : repart vers</th><th>Transit : de / vers</th><th>Au sol au moins</th><th>Après une arrivée</th></tr></thead><tbody>${R.map(r => row(r) + `<td>${ad(r.a)}</td><td>${ad(r.d)}</td><td>${r.ti || r.to ? ad(r.ti) + ' / ' + ad(r.to) : ad('')}</td><td>${r.sol ? esc(String(r.sol).replace('.', ',')) + ' h' : '<span class="note">—</span>'}</td><td>${r.apres === 'L' ? 'Vol local' : '<span class="note">Départ</span>'}</td></tr>`).join('') || '<tr><td colspan="7" class="note">Aucune règle pour l\'instant.</td></tr>'}</tbody></table></div>`;
    body = `<p class="vcount">Pré-remplissent la provenance et la destination quand on ajoute un vol, toujours modifiables dans le vol. « Au sol au moins » : sur la frise, tant que le départ n'a pas d'heure, la barre dure au moins ce temps après l'arrivée, puis suit l'heure actuelle jusqu'au départ. Une règle sur un avion passe avant une règle d'exploitant. Sans règle, un départ reprend la provenance de l'arrivée du même avion ; sinon la case reste vide, marquée « à renseigner ».${ed ? '' : ' <b>Modifiable par le chef CA, l\'intérim et l\'administrateur.</b>'}</p>
    <div class="vptool">${tri}${ed ? '<button type="button" class="pri" data-vrg="new">+ Ajouter une règle</button><button type="button" data-vrgjet>Types d\'avion comptés comme jets</button>' : ''}</div>${tab}`;
  } else if (vParc === 'av') {
    // avions regroupés par exploitant : une carte par exploitant (types, nature, nombre d'avions), qu'on ouvre pour voir ses avions
    const pq = (vFilt.pq || '').trim().toUpperCase(), pk = vFilt.pk || 'tous', MIL = ['FNY', 'FAF'];
    const kind = (c, L) => MIL.includes(c) ? 'mil' : L.some(([, a]) => +a.com) ? 'com' : 'nc';
    const G = {}; for (const [r, a] of Object.entries(S.avions)) (G[a.comp || '—'] ||= []).push([r, a]);
    let grps = Object.entries(G).map(([c, L]) => ({ c, L: L.sort((x, y) => x[0].localeCompare(y[0])), k: kind(c, L), nom: S.usagers[c] || '' }));
    const nMiss = grps.filter(g => g.c !== '—' && !g.nom).length;
    if (pk !== 'tous') grps = grps.filter(g => pk === 'miss' ? g.c !== '—' && !g.nom : g.k === pk);
    if (pq) grps = grps.map(g => (g.c.includes(pq) || g.nom.toUpperCase().includes(pq)) ? g : Object.assign({}, g, { L: g.L.filter(([r, a]) => r.includes(pq) || (a.typ || '').includes(pq)) })).filter(g => g.L.length);
    grps.sort((x, y) => y.L.length - x.L.length || x.c.localeCompare(y.c));
    const nAv = grps.reduce((t, g) => t + g.L.length, 0), open = c => pq || vParcOpen.has(c);
    const KT = { com: ['com', 'Commercial'], nc: ['nc', 'Non commercial'], mil: ['mil', 'Militaire'] };
    const chip = (k, t, n, cl = '') => `<button type="button" class="vchip ${cl}" aria-pressed="${pk === k}" data-vpk="${k}">${t}${n != null ? ` <span>${n}</span>` : ''}</button>`;
    const card = g => { const T = {}; for (const [, a] of g.L) if (a.typ) T[a.typ] = (T[a.typ] || 0) + 1;
      const ts = Object.entries(T).sort((x, y) => y[1] - x[1]).slice(0, 4).map(([t, n]) => n > 1 ? `${t} ×${n}` : t).join(' · '), o = open(g.c), lim = vParcAll.has(g.c) ? 1e4 : 12;
      return `<section class="vpg${o ? ' open' : ''}"><button type="button" class="vpgh" data-vpgo="${esc(g.c)}" aria-expanded="${o}"><span class="vpgc">${esc(g.c)}</span><span class="vpgn"><b>${esc(g.nom || (g.c === '—' ? 'Sans exploitant' : g.c))}</b><small>${esc(ts)}</small></span><span class="vpgt ${KT[g.k][0]}">${KT[g.k][1]}</span>${g.c !== '—' && !g.nom ? '<span class="vpgt miss">Nom à compléter</span>' : ''}<span class="vpgk">${g.L.length} <small>avion${g.L.length > 1 ? 's' : ''}</small></span><span class="vpgv" aria-hidden="true">${o ? '▾' : '▸'}</span></button>
        ${o ? `<div class="vpga">${g.c !== '—' ? `<button type="button" class="vlink vpgu" data-vusg="${esc(g.c)}">${g.nom ? 'Modifier le nom de l\'exploitant' : 'Donner un nom à ' + esc(g.c)}</button>` : ''}<div class="vpgl">${g.L.slice(0, lim).map(([r, a]) => `<button type="button" class="vpav" data-vav="${esc(r)}"><b>${esc(r)}</b><span>${esc(a.typ || '—')}</span><span class="mut">${esc(vMasse(a.mtow) || '')}</span>${a.fr === 'V' || a.fr === 'I' ? `<i>${a.fr === 'V' ? 'VFR' : 'IFR'}</i>` : ''}</button>`).join('')}</div>${g.L.length > lim ? `<button type="button" class="vlink" data-vpgall="${esc(g.c)}">+ ${g.L.length - lim} autres</button>` : ''}</div>` : ''}</section>`; };
    body = `<div class="vptool"><input id="vpq" type="search" placeholder="Rechercher un avion, un type ou un exploitant" value="${esc(vFilt.pq || '')}"><button type="button" class="pri" data-vavnew>+ Ajouter un avion</button></div>
    <div class="vchips vpk">${chip('tous', 'Tous', nA)}${chip('com', 'Commerciaux')}${chip('nc', 'Non commerciaux')}${chip('mil', 'Militaires')}${nMiss ? chip('miss', 'À compléter', nMiss, 'warn') : ''}</div>
    <p class="vcount">${nAv} avion(s) chez ${grps.length} exploitant(s)${pq ? ' trouvé(s)' : ''}. Touche un exploitant pour voir ses avions, puis un avion pour le modifier : type, masse et exploitant sont repris automatiquement dans les vols.</p>
    ${grps.map(card).join('') || '<p class="empty">Aucun avion trouvé.</p>'}`;
  } else {
    const uq = (vFilt.uq || '').trim().toUpperCase(), cnt = {}; for (const a of Object.values(S.avions)) if (a.comp) cnt[a.comp] = (cnt[a.comp] || 0) + 1;
    const us = Object.entries(S.usagers).filter(([c, n]) => !uq || c.includes(uq) || String(n).toUpperCase().includes(uq)).sort((a, b) => (cnt[b[0]] || 0) - (cnt[a[0]] || 0) || a[0].localeCompare(b[0]));
    body = `<div class="vptool"><input id="vuq" type="search" placeholder="Rechercher : code ou nom" value="${esc(vFilt.uq || '')}"><button type="button" class="pri" data-vusgnew>+ Ajouter un exploitant</button></div>
    <p class="vcount">${us.length} exploitant(s), les plus présents d'abord. Touche une ligne pour corriger le nom.</p>
    <div class="vplist"><table class="vptab"><thead><tr><th>Code</th><th>Nom</th><th>Début du n° de vol</th><th class="r">Avions</th></tr></thead><tbody>${us.slice(0, 300).map(([c, n]) => `<tr data-vusg="${esc(c)}"><td><b>${esc(c)}</b></td><td>${esc(n)}</td><td>${vPrefix(c) ? `<b>${esc(vPrefix(c))}</b><span class="mut">…</span>` : '<span class="mut">immatriculation</span>'}</td><td class="r">${cnt[c] || '<span class="mut">0</span>'}</td></tr>`).join('')}</tbody></table></div>`;
  }
  const imp = isChef() ? `<details class="vimp"><summary>Reprendre les données de STATADS</summary><p class="note">Fichiers du dossier C:\\Statad : <b>vols_${esc(OACI)}.csv</b> (tous les mouvements), <b>Usagers.csv</b> (exploitants), <b>Avions.csv</b> (avions). Refaire l'import ne crée pas de doublon : les mois déjà repris sont remplacés.</p>
    <div class="acts"><label class="btnlike"><input type="file" accept=".csv,.txt" hidden id="vimpcsv">Importer vols_${esc(OACI)}.csv</label><label class="btnlike"><input type="file" accept=".csv,.txt" hidden id="vimpusg">Importer Usagers.csv</label><label class="btnlike"><input type="file" accept=".csv,.txt" hidden id="vimpav">Importer Avions.csv</label></div>
    <p class="note">Déjà repris : ${arch.length ? arch.length + ' mois d\'archives (' + arch[0] + ' à ' + arch.at(-1) + ')' : 'aucune archive'}, ${Object.keys(S.vols).length} jour(s) récents.</p></details>` : '';
  return seg + warn + body + imp;
}
const VPAL = ['#1e4fa3', '#2e7d32', '#e39a00', '#7b3fa0', '#c2185b', '#0f766e', '#9aa3ad'];
function volsCharts(ym, b) {
  // répartition des mouvements par usager (tous types), 6 premiers + autres
  const tot = {}; for (const c of [1, 0]) for (const [u, x] of Object.entries(b.g[c])) tot[u] = (tot[u] || 0) + x.I + x.V;
  const ent = Object.entries(tot).sort((a, b) => b[1] - a[1]), all = ent.reduce((t, x) => t + x[1], 0);
  if (!all) return '';
  const top = ent.slice(0, 6), rest = ent.slice(6).reduce((t, x) => t + x[1], 0); if (rest) top.push(['Autres', rest]);
  let a0 = -Math.PI / 2; const R = 70, cx = 80, cy = 80;
  const arcs = top.map(([u, n], i) => { const a1 = a0 + 2 * Math.PI * n / all, big = a1 - a0 > Math.PI ? 1 : 0, p = top.length === 1 ? `<circle cx="${cx}" cy="${cy}" r="${R}" fill="${VPAL[i]}"/>` : `<path d="M${cx},${cy} L${cx + R * Math.cos(a0)},${cy + R * Math.sin(a0)} A${R},${R} 0 ${big} 1 ${cx + R * Math.cos(a1)},${cy + R * Math.sin(a1)} Z" fill="${VPAL[i % VPAL.length]}" stroke="#fff" stroke-width="1.5"/>`; a0 = a1; return p; }).join('');
  const leg = top.map(([u, n], i) => `<div><i style="background:${VPAL[i % VPAL.length]}"></i>${esc(u)} <b>${n}</b> <span class="note">${Math.round(n / all * 100)} %</span></div>`).join('');
  // évolution : total des mouvements des 12 derniers mois disponibles
  const ms = vMonths().filter(m => m <= ym).slice(0, 12).reverse(), vals = ms.map(m => { const x = bilanOf(m); return x.tc.I + x.tc.V + x.tn.I + x.tn.V; }), mx = Math.max(...vals, 1);
  const W = 30, H = 120, bars = ms.map((m, i) => { const h = Math.round(vals[i] / mx * H); return `<g><rect x="${i * (W + 8)}" y="${H - h + 16}" width="${W}" height="${h}" rx="3" fill="${m === ym ? '#1e4fa3' : '#b9c6dc'}"/><text x="${i * (W + 8) + W / 2}" y="${H - h + 11}" text-anchor="middle" font-size="10" fill="#33465c">${vals[i]}</text><text x="${i * (W + 8) + W / 2}" y="${H + 30}" text-anchor="middle" font-size="10" fill="#5b6675">${new Date(m + '-15').toLocaleDateString('fr-FR', { month: 'short' }).replace('.', '')}</text></g>`; }).join('');
  return `<div class="vcharts"><div class="vchart"><h3>Répartition par usager</h3><div class="vpie"><svg viewBox="0 0 160 160" width="160" height="160" role="img" aria-label="Répartition des mouvements par usager">${arcs}</svg><div class="vleg">${leg}</div></div></div>
    <div class="vchart"><h3>Mouvements par mois</h3><svg viewBox="0 0 ${ms.length * (W + 8)} ${H + 36}" width="100%" height="${H + 36}" role="img" aria-label="Total des mouvements par mois">${bars}</svg></div></div>`;
}
// ---------- saisie d'un mouvement
function volEdit(v, sens, tpl) {
  const isNew = !v, nu = vNowUTC();
  if (tpl && tpl.ctxNew) { const t = tpl; tpl = null; v = null; var ctxT = t; }   // clic droit sur la frise : nouveau vol à l'heure cliquée
  v ||= (typeof ctxT !== 'undefined' && ctxT ? Object.assign({ comp: '', typ: '', mtow: '', fr: 'I', com: 1 }, ctxT, { ctxNew: undefined }) : null) || tpl || { id: uid(), d: vDate || nu.d, sens: sens || 'A', hd: '', ha: '', reg: '', cs: '', comp: '', typ: '', mtow: '', from: '', to: '', fr: 'I', com: 1, tag: 0 };
  const isA = s => s === 'A' || s === 'R';
  if (isNew && !tpl && !ctxT && vDate === todayISO()) { if (isA(v.sens)) v.ha = nu.t; else v.hd = nu.t; }
  const nMv = vRegCount(), regs = Object.keys(S.avions).sort((a, b) => (nMv[b] || 0) - (nMv[a] || 0) || a.localeCompare(b)), oth = isNew ? '' : (isA(v.sens) ? v.from : v.to);
  modal(tpl ? `${tpl.apL ? 'Vol local de' : 'Départ de'} ${esc(tpl.reg || tpl.cs)}` : isNew ? 'Ajouter un vol' : `${v.cs || v.reg}`, `<datalist id="vregs">${regs.map(r => `<option value="${esc(r)}">${esc((S.usagers[S.avions[r].comp] || S.avions[r].comp || '') + ' ' + (S.avions[r].typ || ''))}</option>`).join('')}</datalist>
  ${tpl && tpl.apL ? '<p class="vinfo">Vol local préparé après l\'arrivée (règle de cet avion). S\'il repart directement, ferme cette fenêtre et ajoute son départ.</p>' : tpl ? '<p class="vinfo">Départ préparé à partir de l\'arrivée : vérifie et enregistre. Il reste « prévu » jusqu\'à ce que tu valides l\'heure réelle dans le tableau. Si l\'avion repart un autre jour, ferme simplement cette fenêtre.</p>' : ''}
  <div class="vseg" role="radiogroup" aria-label="Type de vol">${[['A', 'Arrivée'], ['D', 'Départ'], ['L', 'Local'], ['T', 'Transit'], ['H', 'Hors AD']].map(([k, l]) => `<label><input type="radio" name="sens" value="${k}" ${v.sens === k || (k === 'H' && 'SRV'.includes(v.sens)) ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>

  <div class="vmain s-${'SRV'.includes(v.sens) ? 'H' : v.sens}" id="vf_main"><datalist id="vlieux">${Object.entries(vLieux()).map(([c, x]) => `<option value="${esc(c)}">${esc(x.n)}${x.ctr === 1 ? ' · dans la CTR' : x.ctr === 0 ? ' · hors CTR' : ''}</option>`).join('')}</datalist>
    <div class="vrow"><div class="f-reg"><label for="vf_r">Immatriculation</label><input id="vf_r" name="reg" list="vregs" value="${esc(v.reg)}" placeholder="FORVX, ou juste VX" autocomplete="off"><span class="vhint" id="vf_un">${avion(v.reg) ? esc(vFiche(avion(v.reg))) : v.reg ? 'Avion inconnu : indique son type et sa masse' : 'Les 2 dernières lettres suffisent'}</span></div>
    <div class="f-cs"><label for="vf_c">N° de vol</label><input id="vf_c" name="cs" value="${esc(v.cs)}"></div></div>
    <p class="vtk">Trajet <small>(heures UTC)</small></p>
    <div class="vtrk">
    <div class="vend vme"><b class="vme-ad">${esc(OACI)}</b><b class="vend-t t-L">🛫 Décollage · ${esc(OACI)}</b><b class="vend-t t-T">↘ Entrée dans l'espace</b><b class="vend-t t-H">Départ</b><div class="f-d"><label for="vf_d">Date <small>UTC</small></label><input type="date" id="vf_d" name="d" value="${esc(tpl ? tpl.d : isNew ? (vDate === todayISO() ? nu.d : vDate) : v.d)}"></div>
    <div><label for="vf_h" id="vf_hl">${vSpec(v.sens).h} <small>UTC</small></label><div class="vtime"><input id="vf_h" name="h" value="${esc('SRV'.includes(v.sens) ? v.hd : isA(v.sens) ? v.ha : v.hd)}" placeholder="HH:MM" inputmode="numeric"><button type="button" data-vnow="vf_h">Maintenant</button></div></div></div>
    <span class="varr" aria-hidden="true">→</span>
    <div class="vend vfar" id="vf_xw"${vSpec(v.sens).x ? '' : ' hidden'}><label for="vf_x" id="vf_xl">${vSpec(v.sens).x || ''}</label><input id="vf_x" name="ad" value="${esc(v.sens === 'D' ? v.to : v.from)}" placeholder="à renseigner" list="${'SRV'.includes(v.sens) ? 'vlieux' : ''}" autocomplete="off"></div>
    <div id="vf_yw"${vSpec(v.sens).y ? '' : ' hidden'}><label for="vf_y" id="vf_yl">${vSpec(v.sens).y || ''}</label><input id="vf_y" name="ad2" value="${esc('TVSR'.includes(v.sens) ? v.to : '')}" placeholder="à renseigner" list="${'SRV'.includes(v.sens) ? 'vlieux' : ''}" autocomplete="off"></div>
    <div id="vf_h2w"${vSpec(v.sens).h2 ? '' : ' hidden'}><b class="vend-t t-L">🛬 Atterrissage · ${esc(OACI)}</b><b class="vend-t t-T">↗ Sortie de l'espace</b><b class="vend-t t-H">Arrivée</b><div class="f-d2"><label for="vf_d2">Date <small>UTC</small></label><input type="date" id="vf_d2" name="d2" value="${esc(v.da || v.d || '')}"></div><label for="vf_h2" id="vf_h2l">${vSpec(v.sens).h2 || ''} <small>UTC</small></label><div class="vtime"><input id="vf_h2" name="h2" value="${esc('SRV'.includes(v.sens) ? v.ha : isA(v.sens) ? v.hd : v.ha)}" placeholder="HH:MM" inputmode="numeric"><button type="button" data-vnow="vf_h2">Maintenant</button></div></div>
    </div><div class="vdur" id="vf_dur"></div><input type="hidden" name="shipd" id="vf_shipd_v" value="${(v.shipD ?? v.ship) ? 1 : 0}"><input type="hidden" name="shipa" id="vf_shipa_v" value="${(v.shipA ?? v.ship) ? 1 : 0}"><div class="vdet" id="vf_det" hidden></div><span class="vhint" id="vf_utc"></span>
  </div>
  <div class="fg vform vnew" id="vf_new"${v.reg && !avion(v.reg) ? '' : ' hidden'}><p class="vnew-h">Nouvel avion</p><div><label for="vf_t">Type d'avion</label><input id="vf_t" name="typ" value="${esc(v.typ)}" list="vtypes" autocomplete="off" style="text-transform:uppercase" placeholder="ex. AT76"><datalist id="vtypes">${Object.entries(vTypes()).map(([t, x]) => `<option value="${esc(t)}">${x.m ? esc(x.m) + ' t · ' : ''}${x.n} avion${x.n > 1 ? 's' : ''} du parc</option>`).join('')}</datalist></div><div><label for="vf_m">Masse (tonnes)</label><input id="vf_m" name="mtow" value="${esc(v.mtow)}" inputmode="decimal"><p class="note" id="vf_mh"></p></div></div>
  ${isNew && !tpl ? `<label class="fchk vlocopt" id="vf_locw"${v.sens === 'A' ? '' : ' hidden'}><input type="checkbox" name="locs" id="vf_loc"> ✈ Il fera des vols locaux <small>· tu choisis combien après « Enregistrer »</small></label>` : ''}
  <details class="vmore"><summary>Plus de détails <span class="vres" id="vf_res">${esc(vResume(v.comp, v.fr, v.com, v.tag))}</span></summary><div class="fg vform">
    <div><label for="vf_u">Usager</label><input id="vf_u" name="comp" value="${esc(v.comp)}"></div>
    <div><label for="vf_f">Règles</label><select id="vf_f" name="fr">${[['I', 'IFR'], ['V', 'VFR'], ['Y', 'Y'], ['Z', 'Z']].map(([k, l]) => `<option value="${k}" ${v.fr === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    <div><label for="vf_k">Vol</label><select id="vf_k" name="com"><option value="1" ${v.com ? 'selected' : ''}>Commercial</option><option value="0" ${v.com ? '' : 'selected'}>Non commercial</option></select></div>
    <div><label for="vf_g">Tours de piste</label><input id="vf_g" name="tag" type="number" min="0" value="${esc(v.tag || 0)}"></div>
  </div>${v.prev ? '<label class="fchk"><input type="checkbox" name="prev" checked> Encore prévu (pas réalisé)</label>' : ''}</details>`, fd => {
    const T = s => { s = (s || '').trim().replace(/[h.]/, ':'); if (!s) return ''; if (/^\d{3,4}$/.test(s)) s = s.padStart(4, '0').replace(/(\d\d)(\d\d)/, '$1:$2'); return /^([01]\d|2[0-3]):[0-5]\d$/.test(s) ? s : null; };
    let sens = fd.sens || 'A'; h = T(fd.h), h2 = T(fd.h2); if (h === null || h2 === null) return toast('Heure au format HH:MM, par exemple 18:05'), false;
    const reg = (fd.reg || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); if (!reg && !fd.cs.trim()) return toast('Indique l\'immatriculation ou le n° de vol'), false;
    if (sens === 'H') { const dep = (fd.ad || '').toUpperCase().trim(), arr = (fd.ad2 || '').toUpperCase().trim(); if (!dep && !arr) return toast('Indique au moins le lieu de départ ou d\'arrivée'), false;
      const t = vHorsType(dep, arr, { d: fd.shipd === '1', a: fd.shipa === '1' }); if (!t) return toast('Aucun des deux lieux n\'est dans la CTR : vérifie les lieux (c\'est peut-être un transit)'), false; sens = t; fd._hors = 1; }
    const sp = vSpec(sens), ad = sp.xs ? (fd.ad || '').toUpperCase().trim() : vAD(fd.ad), ad2 = sp.ys ? (fd.ad2 || '').toUpperCase().trim() : vAD(fd.ad2), A = sens === 'A' || sens === 'R';
    const n = Object.assign({}, v, { d: fd.d || v.d, sens, reg, cs: (fd.cs || reg).toUpperCase().trim(), comp: (fd.comp || '').toUpperCase().trim(), typ: (avion(reg) || {}).typ || (fd.typ || '').toUpperCase().trim(), mtow: (avion(reg) || {}).mtow || (fd.mtow || '').trim().replace('.', ','),
      fr: vForceI(fd.typ, fd.comp) ? 'I' : fd.fr, com: fd.com === '1' ? 1 : 0, tag: Math.max(0, parseInt(fd.tag) || 0), by: S.user, at: stamp(),
      hd: fd._hors ? h : A ? h2 : h, ha: fd._hors ? h2 : A ? h : h2, from: sens === 'D' || sens === 'L' ? OACI : ad, to: sens === 'A' || sens === 'L' ? OACI : sens === 'D' ? ad : ad2 });   // local = décolle et atterrit sur le terrain ; transit = traverse l'espace sans se poser
    if (!fd.prev) delete n.prev; delete n.apL;
    if (fd._hors) { n.from = (fd.ad || '').toUpperCase().trim(); n.to = (fd.ad2 || '').toUpperCase().trim(); delete n.ship; delete n.shipD; delete n.shipA; if (fd.shipd === '1' && vAD(n.from) === 'SHIP') n.shipD = 1; if (fd.shipa === '1' && vAD(n.to) === 'SHIP') n.shipA = 1; }
    if (sens === 'L' || sens === 'T' || fd._hors) { if (fd.d2 && fd.d2 !== n.d) n.da = fd.d2; else delete n.da; if (h && !h2) { n.prev = 1; n.rd = 1; } else if (h && h2) { delete n.rd; if (vRd(v)) delete n.prev; } }   // arrivée remplie dans la fiche d'un vol en cours : il est réalisé
    else { delete n.da; delete n.rd; }
    // arrivée prévue retardée dans le formulaire : comme au clic droit, le départ prévu du même passage au sol recule d'autant (jamais un départ réel, jamais si l'arrivée avance)
    let spD = null, dmn = 0;
    if (!isNew && v.prev && v.sens === 'A' && n.sens === 'A' && vKey(v) && vKey(n)) { dmn = Math.round((Date.parse(n.d + 'T' + vKey(n) + ':00Z') - Date.parse(v.d + 'T' + vKey(v) + ':00Z')) / 60000);
      if (dmn > 0 && dmn < 1440) { const pr = vPair(v); if (pr && pr.prev && vKey(pr)) spD = pr; } }
    if (!isNew) S.vols[v.d] = (S.vols[v.d] || []).filter(x => x.id !== v.id);
    if (isNew) n.ponct = 1; (S.vols[n.d] ||= []).push(n); if (spD) vShift(spD, dmn); learnAvion(n); save(); render(); toast(fd._hors ? `Enregistré comme ${VSENS[sens].charAt(0).toLowerCase() + VSENS[sens].slice(1)}` : tpl && tpl.apL ? 'Vol local enregistré' : tpl ? 'Départ prévu enregistré' : isNew ? 'Vol enregistré' : spD ? `Vol modifié · départ ${spD.cs || ''} décalé de ${dmn} min, prévu à ${vKey(spD)} UTC` : 'Vol modifié');
    // arrivée ponctuelle : on propose tout de suite son départ, pré-rempli
    if (isNew && !tpl && sens === 'A' && fd.locs) setTimeout(() => vLocCount(n), 350);
    else if (isNew && !tpl && sens === 'A') setTimeout(() => volEdit(null, 'D', { id: uid(), d: n.d, jour: vJour(n), sens: 'D', hd: '', ha: '', reg: n.reg, cs: n.cs, comp: n.comp, typ: n.typ, mtow: n.mtow, from: OACI, to: n.from, fr: n.fr, com: n.com, tag: 0, prev: 1 }), 350);
  }, isNew ? '' : `<button type="button" class="danger" data-vdel="${v.d}|${v.id}">Supprimer</button>`, 'Enregistrer');
  vUtcHint(); vSaveLabel(v.sens); vLocalCalc(); vHorsCalc();
  { const x = document.getElementById('vf_x'); if (x && tpl && x.value) { x.dataset.auto = 1; x.dataset.why = 'Repris de l\'arrivée (venait de ' + x.value + ') · modifiable'; } vTerrainAuto(); }
  // modification d'un vol : curseur sur l'heure du mouvement, tout sélectionné pour la retaper d'un coup
  if (!isNew) setTimeout(() => { const i = document.getElementById(vHors(v) && vEnVol(v) ? (v.to ? 'vf_h2' : 'vf_y') : (v.sens === 'L' || v.sens === 'T') && v.rd ? 'vf_h2' : 'vf_h'); if (i) { i.focus(); i.select(); } }, 30);
  // nouveau vol : le curseur est déjà dans l'immatriculation (sauf vol préparé à partir d'une arrivée : immat déjà remplie, on va à l'heure)
  else setTimeout(() => { const i = document.getElementById(tpl ? 'vf_h' : 'vf_r'); if (i) { i.focus(); if (i.select) i.select(); } }, 30);
}
// vol local : date d'atterrissage automatique (lendemain si l'heure est plus petite) et durée du vol
function vLocalCalc(e) { const mn = document.getElementById('vf_main'); if (!mn || !(mn.classList.contains('s-L') || mn.classList.contains('s-T') || mn.classList.contains('s-H'))) { const du = document.getElementById('vf_dur'); if (du) du.textContent = ''; return; }
  const d = document.getElementById('vf_d'), d2 = document.getElementById('vf_d2'), h = document.getElementById('vf_h'), h2 = document.getElementById('vf_h2'), du = document.getElementById('vf_dur'); if (!d || !d2) return;
  const ok = x => /^([01]\d|2[0-3]):[0-5]\d$/.test(x.value);
  if (e && e.target === d2) d2.dataset.man = 1;
  if (!d2.dataset.man && d.value) d2.value = ok(h) && ok(h2) && h2.value < h.value ? E.addDays(d.value, 1) : d.value;
  if (du) { if (ok(h) && ok(h2) && d.value && d2.value) { const m = Math.round((Date.parse(d2.value + 'T' + h2.value + ':00Z') - Date.parse(d.value + 'T' + h.value + ':00Z')) / 60000); const lab = mn.classList.contains('s-T') ? 'Temps dans l\'espace' : 'Durée du vol'; if (mn.classList.contains('s-H') && !(ok(h) && ok(h2))) { du.innerHTML = ''; return; } du.innerHTML = m >= 0 ? `<span>${lab}</span><b>${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}</b>` : `<span>${lab}</span><b class="late-t">fin avant le début ?</b>`; } else du.innerHTML = mn.classList.contains('s-H') ? (ok(h) && !h2.value ? '<span>Arrivée vide : le vol reste en vol, tout en haut de « À venir »</span>' : '') : `<span>${mn.classList.contains('s-T') ? 'Temps dans l\'espace' : 'Durée du vol'}</span><b>— (${mn.classList.contains('s-T') ? 'sortie' : 'atterrissage'} pas encore saisi${mn.classList.contains('s-T') ? 'e' : ''})</b>`; } }
function vHorsCalc() { const mn = document.getElementById('vf_main'), det = document.getElementById('vf_det'), sw = document.getElementById('vf_shipw'); if (!mn || !det) return;
  vShipQ(mn.classList.contains('s-H')); if (!mn.classList.contains('s-H')) { det.hidden = true; return; }
  const dep = (document.getElementById('vf_x').value || '').toUpperCase().trim(), arr = (document.getElementById('vf_y').value || '').toUpperCase().trim(), L = vLieux(), ship = document.getElementById('vf_ship');
  const t = vHorsType(dep, arr, { d: (document.getElementById('vf_shipd_v') || {}).value === '1', a: (document.getElementById('vf_shipa_v') || {}).value === '1' }), nm = c => c ? `${c}${L[c] ? ' (' + L[c].n + (L[c].ctr === 1 ? ', dans la CTR' : L[c].ctr === 0 ? ', hors CTR' : '') + ')' : ''}` : '—';
  det.hidden = !dep && !arr; det.className = 'vdet' + (t ? '' : ' warn');
  det.innerHTML = t ? `Type détecté : <b>${VSENS[t]}</b> <span>${esc(nm(dep))} → ${esc(nm(arr))}</span>` : `<b>À vérifier</b> <span>aucun des deux lieux n'est dans la CTR</span>`;
  const b = document.querySelector('#dlg .pri'); if (b) b.textContent = t ? 'Enregistrer le ' + VSENS[t].charAt(0).toLowerCase() + VSENS[t].slice(1) : 'Enregistrer'; }
document.addEventListener('input', e => { if (e.target.closest && e.target.closest('#vf_main')) vHorsCalc(); });
document.addEventListener('change', e => { if (e.target.closest && e.target.closest('#dlg')) setTimeout(vHorsCalc, 0); });
document.addEventListener('input', e => { if (e.target.closest && e.target.closest('#vf_main')) vLocalCalc(e); });
document.addEventListener('change', e => { if (e.target.closest && e.target.closest('#dlg')) setTimeout(() => vLocalCalc(e), 0); });
// le sens change les libellés du formulaire
document.addEventListener('change', e => {
  if (!e.target.closest('#dlg') || (e.target.name !== 'sens' && e.target.name !== 'sensx')) return;
  const f = e.target.form, s = (f.querySelector('[name="sens"]:checked') || {}).value, A = s === 'A' || s === 'R';
  ['vf_x', 'vf_y'].forEach(id => { const i = document.getElementById(id); if (i) i.setAttribute('list', s === 'H' ? 'vlieux' : ''); });
  const mn = document.getElementById('vf_main'); if (mn) mn.className = 'vmain s-' + s; vSaveLabel(s);
  const sp = vSpec(s), show = (id, lab, lid) => { const w = document.getElementById(id), l = document.getElementById(lid); if (w) w.hidden = !lab; if (l && lab) l.innerHTML = lab + (lid.startsWith('vf_h') ? ' <small>UTC</small>' : ''); };
  show('vf_xw', sp.x, 'vf_xl'); show('vf_yw', sp.y, 'vf_yl'); show('vf_h2w', sp.h2, 'vf_h2l');
  const hl = document.getElementById('vf_hl'); if (hl) hl.innerHTML = sp.h + ' <small>UTC</small>';
});
// étiquette du jour affiché par rapport à aujourd'hui
function vRelBadge(d) { const n = Math.round((Date.parse(d + 'T12:00:00Z') - Date.parse(todayISO() + 'T12:00:00Z')) / 86400000);
  const [c, t] = n === 0 ? ['td', 'Aujourd\'hui'] : n === 1 ? ['tm', 'Demain'] : n === -1 ? ['yd', 'Hier'] : n > 1 ? ['tm', 'Dans ' + n + ' jours'] : ['yd', 'Il y a ' + -n + ' jours']; return `<span class="vrel vrel-${c}">${t}</span>`; }
// lieux des vols hors aérodrome (hélisurfaces…) : dans la CTR ou non ; liste par aérodrome, réglable dans Réglages (S.lieux)
const LIEUX0 = { NTTB: 'NTHB;DZ de Pago;oui\nNTBR;Saint-Régis;oui\nNTBF;Four Seasons;oui\nNTBP;Pearl Beach Bora Bora;oui\nNTBH;Conrad;oui\nNTBM;Westin;oui\nNTBI;Thalasso;oui\nPOTI;DZ mont Popoti;oui\nNTTU;Tupai;oui\nNTBT;Le Taha\'a Pearl Beach;non\nNTBV;Vahine Island Taha\'a;non\nNTHA;Autre hélisurface de Taha\'a;non\nNTTN;Motu Nao Nao Raiatea;non\nNTBS;Stade de Maupiti;non\nSHIP;Navire avec hélisurface;?' };
function vLieux() { const txt = S.lieux != null ? S.lieux : (LIEUX0[OACI] || ''), m = {};
  for (const l of txt.split('\n')) { const [c, n, k] = l.split(';').map(x => (x || '').trim()); if (c) m[c.toUpperCase()] = { n: n || '', ctr: /^o/i.test(k || '') ? 1 : /^n/i.test(k || '') ? 0 : null }; } return m; }
// type d'un vol hors AD d'après ses lieux : S départ hors AD, R arrivée hors AD, V vol hors AD ; null = à vérifier
function vHorsType(dep, arr, ship) { const L = vLieux(), inC = c => { if (!c) return false; const x = L[c]; if (!x) return c === OACI ? false : false; return x.ctr == null ? !!ship : !!x.ctr; };
  if (ship && typeof ship === 'object') { const sd = ship.d, sa = ship.a; ship = sd; const a0 = inC(dep); ship = sa; const b0 = inC(arr); return a0 && b0 ? 'V' : a0 ? 'S' : b0 ? 'R' : null; }
  const a = inC(dep), b = inC(arr); return a && b ? 'V' : a ? 'S' : b ? 'R' : null; }
// début du n° de vol par exploitant (paramétrable dans Avions et exploitants) ; vide = l'immatriculation sert de n° de vol
const VPREF0 = { VTA: 'VT', NTR: 'NTR', TOA: 'TOA', RHL: 'RHL' };
const vPrefix = c => { const m = Object.assign({}, VPREF0, S.vprefix || {}); return (c && m[c]) || ''; };
// types d'avion connus du parc, avec la masse la plus courante pour ce type
function vTypes() { const T = {}; for (const a of Object.values(S.avions || {})) { const t = (a.typ || '').toUpperCase().trim(); if (!t) continue; const x = T[t] ||= { n: 0, ms: {} }; x.n++; if (a.mtow) x.ms[a.mtow] = (x.ms[a.mtow] || 0) + 1; }
  for (const x of Object.values(T)) x.m = Object.entries(x.ms).sort((a, b) => b[1] - a[1])[0]?.[0] || ''; return Object.keys(T).sort().reduce((o, t) => (o[t] = T[t], o), {}); }
document.addEventListener('input', e => { if (e.target.id !== 'vf_t') return; const m = document.getElementById('vf_m'), h = document.getElementById('vf_mh'), x = vTypes()[e.target.value.toUpperCase().trim()];
  if (!m) return; if (x && x.m && (!m.value || m.dataset.auto)) { m.value = x.m; m.dataset.auto = 1; if (h) h.textContent = `Masse habituelle des ${e.target.value.toUpperCase().trim()} du parc, modifiable`; }
  else if (m.dataset.auto && !x) { m.value = ''; delete m.dataset.auto; if (h) h.textContent = ''; } });
document.addEventListener('input', e => { if (e.target.id === 'vf_m') { delete e.target.dataset.auto; const h = document.getElementById('vf_mh'); if (h) h.textContent = ''; } });
// immatriculation saisie (ou 2 dernières lettres) → complète le reste comme STATADS
document.addEventListener('input', e => { if (e.target.id !== 'vf_r') return; const r = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''), nw = document.getElementById('vf_new'); if (nw && r.length >= 5) nw.hidden = !!avion(r); else if (nw && !r) nw.hidden = true; });
document.addEventListener('change', e => {
  if (e.target.id !== 'vf_r') return; const f = e.target.form; let r = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (r.length <= 3 && r) { const n = vRegCount(), m = Object.keys(S.avions).filter(x => x.endsWith(r) || x.slice(3).includes(r)).sort((a, b) => (b.endsWith(r) - a.endsWith(r)) || (n[b] || 0) - (n[a] || 0)); if (m.length) r = m[0]; }   // plusieurs avions possibles : celui qui a le plus de mouvements ici
  e.target.value = r; const a = avion(r), nw = document.getElementById('vf_new'), un0 = document.getElementById('vf_un');
  if (nw) nw.hidden = !!a || !r; if (!a) { const c0 = f.querySelector('[name="cs"]'); if (c0 && !c0.value && r.length >= 5) c0.value = r; if (un0) un0.textContent = r ? 'Avion inconnu : indique son type et sa masse' : 'Les 2 dernières lettres suffisent'; return; }
  const set = (n, val) => { const i = f.querySelector(`[name="${n}"]`); if (i && val != null && val !== '') i.value = val; };
  set('comp', a.comp); set('fr', a.fr); set('com', a.com ? '1' : '0');
  const cs = f.querySelector('[name="cs"]'); if (cs && !cs.value) cs.value = vPrefix(a.comp) || r;
  if (un0) un0.textContent = vFiche(a);
});
document.addEventListener('change', e => {
  if (e.target.id === 'vmonth') { vMonth = e.target.value; vPage = 0; return render(); }
  if (e.target.id === 'vfs') { vFilt.sens = e.target.value; return render(); }
  if (e.target.id === 'vfc') { vFilt.com = e.target.value; return render(); }
  if (e.target.id === 'vfq') { vFilt.q = e.target.value; vPage = 0; return render(); }
  if (e.target.id === 'vpq') { vFilt.pq = e.target.value; return render(); }
  if (e.target.id === 'vuq') { vFilt.uq = e.target.value; return render(); }
  if (e.target.id === 'vpick' && /^\d{4}-\d\d-\d\d$/.test(e.target.value)) { vDate = e.target.value; return render(); }
  if (e.target.id === 'vprogf') return volsImportDocs([...e.target.files]);
  if (e.target.id === 'vimpcsv' && e.target.files[0]) return volsImportDocs([...e.target.files]);
  if (e.target.id === 'vimpav' && e.target.files[0]) return e.target.files[0].arrayBuffer().then(b => { const t = new TextDecoder('windows-1252').decode(b); let n = 0;
    for (const l of t.split(/\r?\n/)) { const c = l.split(';').map(x => x.trim()); if (c.length < 5 || !c[0]) continue; const a = S.avions[c[0].toUpperCase()] ||= {}; if (c[1]) a.comp = c[1]; if (c[2]) a.typ = c[2]; if (c[3]) a.mtow = c[3].includes('.') ? String(parseFloat(c[3])).replace('.', ',') : c[3]; a.com = c[4] === '1' ? 1 : 0; n++; }
    save(); render(); toast(n + ' aéronefs importés'); });
  if (e.target.id === 'vimpusg' && e.target.files[0]) return e.target.files[0].arrayBuffer().then(b => { const t = new TextDecoder('windows-1252').decode(b); let n = 0;
    for (const l of t.split(/\r?\n/)) { const [c, ...nm] = l.split(';'); if (c && c.trim() && nm.join(';').trim()) { S.usagers[c.trim()] = nm.join(';').trim(); n++; } } save(); render(); toast(n + ' usagers importés'); });
});
let vTout = false;   // liste « À venir » étendue
document.addEventListener('click', e => { if (e.target.closest('[data-vtout]')) { vTout = !vTout; render(); } });
document.addEventListener('click', e => {
  const go = e.target.closest('[data-vgo]'); if (go) { if (!document.getElementById('vr_' + go.dataset.vgo) && !vTout) { vTout = true; render(); } const r = document.getElementById('vr_' + go.dataset.vgo); if (r) { r.scrollIntoView({ block: 'center', behavior: 'smooth' }); r.classList.add('flash'); setTimeout(() => r.classList.remove('flash'), 1600); } return; }
  // Maintenant : enregistre directement l'heure UTC actuelle comme heure réelle
  const fl = e.target.closest('[data-vfill]'); if (fl) { const f = fl.closest('[data-vreal]'); if (f) { const [d, id] = f.dataset.vreal.split('|'); volsSetReal(d, id, ''); } return; }
  if (e.target.closest('.fc-real')) return;
  const fp = e.target.closest('[data-vfzp]'); if (fp) { vFzPoste = fp.dataset.vfzp === '1'; return render(); }
  const sh = e.target.closest('[data-vshow]'); if (sh) { vShow = sh.dataset.vshow; return render(); }
  const t = e.target.closest('[data-vtab]'); if (t) { vTab = t.dataset.vtab; return render(); }
  const so = e.target.closest('[data-vsort]'); if (so) { const k = so.dataset.vsort; vSort = { k, asc: vSort.k === k ? !vSort.asc : true }; vPage = 0; return render(); }
  const pg = e.target.closest('[data-vpg]'); if (pg) { vPage = Math.max(0, vPage + +pg.dataset.vpg); return render(); }
  const vm = e.target.closest('[data-vmode]'); if (vm) { vMode = vm.dataset.vmode; return render(); }
  const gd = e.target.closest('[data-vgoday]'); if (gd) { vDate = gd.dataset.vgoday; return render(); }
  if (e.target.closest('[data-vcalp]')) { const p = document.getElementById('vpick'); if (p) { try { p.showPicker(); } catch (err) { p.focus(); p.click(); } } return; }
  const nd = e.target.closest('[data-vd]'); if (nd) { vDate = nd.dataset.vd === '0' ? todayISO() : E.addDays(vDate, +nd.dataset.vd); return render(); }
  const nw = e.target.closest('[data-vnew]'); if (nw) return volEdit(null, nw.dataset.vnew || 'A');
  const ok = e.target.closest('[data-vok]'); if (ok) { e.stopPropagation(); const [d, id] = ok.dataset.vok.split('|'), v = (S.vols[d] || []).find(x => x.id === id); if (!v) return; const nu = vNowUTC();
    if (v.sens === 'A' || v.sens === 'R') v.ha = nu.t; else v.hd = nu.t; delete v.prev; v.by = S.user; v.at = stamp();
    if (nu.d !== d) { S.vols[d] = S.vols[d].filter(x => x !== v); v.d = nu.d; (S.vols[nu.d] ||= []).push(v); }
    learnAvion(v); save(); render(); return toast(`${v.cs || v.reg} : ${v.sens === 'A' ? 'arrivé' : 'parti'} à ${nu.t} UTC`); }
  const ed = e.target.closest('[data-vedit]'); if (ed) { const [d, id] = ed.dataset.vedit.split('|'), v = (S.vols[d] || []).find(x => x.id === id); if (v) volEdit(v); return; }
  const dl = e.target.closest('[data-vdel]'); if (dl) { const [d, id] = dl.dataset.vdel.split('|'); return ask('Supprimer ce mouvement ?', 'Il disparaît aussi des statistiques.', 'Supprimer', () => { const v = (S.vols[d] || []).find(x => x.id === id); S.vols[d] = (S.vols[d] || []).filter(x => x.id !== id); if (!S.vols[d].length) delete S.vols[d]; const lot = v ? vTrash([v]) : null; save(); close(); render(); if (lot) vUndoToast(`${v.cs || v.reg} supprimé`, lot); }); }
  const vn = e.target.closest('[data-vnow]'); if (vn) { const i = document.getElementById(vn.dataset.vnow); if (i) i.value = vNowUTC().t; return; }
  if (e.target.closest('[data-vprog]')) { let i = document.getElementById('vprogf'); if (!i) { i = document.createElement('input'); i.type = 'file'; i.id = 'vprogf'; i.accept = '.pdf,.csv,.xlsx,.doc,.docx,.htm,.html,.mht,.mhtml'; i.multiple = true; i.hidden = true; document.body.append(i); } i.value = ''; return i.click(); }
  if (e.target.closest('[data-vcopy]')) return vCopyModal();
  if (e.target.closest('[data-vexp]')) { const q = vFilt.q.trim().toUpperCase(), L = volsOfMonth(vMonth).filter(v => (!vFilt.sens || v.sens === vFilt.sens) && (vFilt.com === '' || String(v.com ? 1 : 0) === vFilt.com) && (!q || [v.reg, v.cs, v.comp, v.typ, v.from, v.to].some(x => (x || '').toUpperCase().includes(q)))); return volsDownload(L, `vols_${OACI}_${vMonth}.csv`); }
  if (e.target.closest('[data-vbcsv]')) return volsDownload(volsOfMonth(vMonth), `vols_${OACI}_${vMonth}.csv`);
  if (e.target.closest('[data-vbprint]')) return volsBilanPrint(vMonth);
  if (e.target.closest('[data-vbmail]')) { const b = bilanOf(vMonth), mn = new Date(vMonth + '-15').toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
    const txt = `Bonjour,\n\nVeuillez trouver ci-joint le bilan statistique des mouvements de l'aérodrome de ${SITE.nom} (${OACI}) pour ${mn}.\n\nCommerciaux sur A/D : ${b.tc.I} IFR, ${b.tc.V} VFR (total ${b.tc.I + b.tc.V}).\nNon commerciaux sur A/D : ${b.tn.I} IFR, ${b.tn.V} VFR (total ${b.tn.I + b.tn.V}).\nTotal général des mouvements : ${b.tc.I + b.tc.V + b.tn.I + b.tn.V}.\n`;
    const done = () => toast('Texte du mail copié'); try { navigator.clipboard.writeText(txt).then(done, () => modal('Mail', `<textarea style="width:100%;min-height:220px">${esc(txt)}</textarea>`, null)); } catch (err) { modal('Mail', `<textarea style="width:100%;min-height:220px">${esc(txt)}</textarea>`, null); } return; }
  if (e.target.closest('[data-vbsent]')) { S.sent ||= {}; S.sent[vMonth] ||= {}; if (S.sent[vMonth].stat) delete S.sent[vMonth].stat; else S.sent[vMonth].stat = todayISO(); save(); return render(); }
  const pgo = e.target.closest('[data-vpgo]'); if (pgo) { const c = pgo.dataset.vpgo; vParcOpen.has(c) ? vParcOpen.delete(c) : vParcOpen.add(c); return render(); }
  const ga = e.target.closest('[data-vpgall]'); if (ga) { vParcAll.add(ga.dataset.vpgall); return render(); }
  const vpk = e.target.closest('[data-vpk]'); if (vpk) { vFilt.pk = vpk.dataset.vpk; return render(); }
  const av = e.target.closest('[data-vav]'); if (av) { const r = av.dataset.vav, a = S.avions[r] || {};
    return modal('Avion ' + r, `<datalist id="vusgs">${Object.entries(S.usagers).map(([c, n]) => `<option value="${esc(c)}">${esc(n)}</option>`).join('')}</datalist><div class="fg"><div><label for="va_u">Exploitant (code)</label><input id="va_u" name="comp" list="vusgs" value="${esc(a.comp || '')}" autocomplete="off"></div><div><label for="va_t">Type</label><input id="va_t" name="typ" value="${esc(a.typ || '')}"></div><div><label for="va_m">Masse maximale (tonnes)</label><input id="va_m" name="mtow" value="${esc(a.mtow || '')}"></div><div><label for="va_f">Règles de vol habituelles</label><select id="va_f" name="fr">${[['I', 'IFR'], ['V', 'VFR']].map(([k, l]) => `<option value="${k}" ${a.fr === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div><div><label for="va_c">Vols commerciaux</label><select id="va_c" name="com"><option value="1" ${a.com ? 'selected' : ''}>Oui</option><option value="0" ${a.com ? '' : 'selected'}>Non</option></select></div></div>`,
      fd => { S.avions[r] = { comp: fd.comp.toUpperCase().trim(), typ: fd.typ.toUpperCase().trim(), mtow: fd.mtow.trim(), fr: fd.fr, com: fd.com === '1' ? 1 : 0 }; save(); render(); }, `<button type="button" class="danger" data-vavdel="${esc(r)}">Retirer l'avion</button>`); }
  const pp = e.target.closest('[data-vparc]'); if (pp) { vParc = pp.dataset.vparc; return render(); }
  if (e.target.closest('[data-vusgnew]')) return modal('Nouvel exploitant', `<div class="fg"><div><label for="vu_c">Code (3 lettres)</label><input id="vu_c" name="c" maxlength="4" style="text-transform:uppercase"></div><div><label for="vu_nn">Nom</label><input id="vu_nn" name="n"></div></div>`, fd => { const c = (fd.c || '').toUpperCase().trim(); if (!c || !fd.n.trim()) return toast('Indique le code et le nom'), false; S.usagers[c] = fd.n.trim(); save(); render(); toast('Exploitant ' + c + ' ajouté'); }, '', 'Ajouter');
  const us = e.target.closest('[data-vusg]'); if (us) { const c = us.dataset.vusg; return modal('Exploitant ' + c, `<div class="fg"><div><label for="vu_n">Nom de l'exploitant</label><input id="vu_n" name="n" value="${esc(S.usagers[c] || '')}"></div><div><label for="vu_p">Début du n° de vol</label><input id="vu_p" name="p" value="${esc(vPrefix(c))}" placeholder="vide = immatriculation" style="text-transform:uppercase"><p class="note">Ex. VT pour Air Tahiti : le n° de vol est pré-rempli « VT » et tu complètes. Vide : l'immatriculation sert de n° de vol.</p></div></div>`, fd => { if (fd.n.trim()) S.usagers[c] = fd.n.trim().toUpperCase(); else delete S.usagers[c]; S.vprefix = Object.assign({}, VPREF0, S.vprefix || {}); S.vprefix[c] = (fd.p || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); save(); render(); }); }
  if (e.target.closest('[data-vavnew]')) return modal('Nouvel aéronef', `<div><label for="vn_r">Immatriculation</label><input id="vn_r" name="r" style="text-transform:uppercase"></div>`, fd => { const r = fd.r.toUpperCase().replace(/[^A-Z0-9]/g, ''); if (!r) return toast('Immatriculation requise'), false; S.avions[r] ||= { com: 0 }; vFilt.pq = r; save(); render(); });
  const avd = e.target.closest('[data-vavdel]'); if (avd) { delete S.avions[avd.dataset.vavdel]; save(); close(); return render(); }
});
// ---------- recopie J-7 : Air Tahiti et/ou Air Moana (les deux cochées par défaut), liste colorée avant d'ajouter
const VCIES = [['VTA', 'Air Tahiti', /^VT\d/], ['NTR', 'Air Moana', /^NTR\d/]];
const vCie = v => (VCIES.find(([c, , re]) => re.test(v.cs || '')) || VCIES.find(([c]) => c === v.comp) || [])[0];
let vCopyOn = null;
function vCopyCands() { const from = E.addDays(vDate, -7), have = volsOfDay(vDate);
  return volsOfDay(from).filter(v => 'AD'.includes(v.sens) && vCie(v) && !have.some(h => h.cs === v.cs && h.sens === v.sens)).sort((x, y) => vAt(x) - vAt(y)); }
function vCopyModal() {
  vCopyOn ||= new Set(VCIES.map(c => c[0])); const from = E.addDays(vDate, -7), all = vCopyCands(), L = all.filter(v => vCopyOn.has(vCie(v)));
  const jl = d => new Date(d + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  const chips = VCIES.map(([c, n]) => { const k = all.filter(v => vCie(v) === c).length; return `<button type="button" class="vcie${vCopyOn.has(c) && k ? ' on' : ''}" data-vcie="${c}"${k ? '' : ' disabled'}>${vCopyOn.has(c) && k ? '✓ ' : ''}${n} <span>${k}</span></button>`; }).join('');
  modal('Recopier les vols de J-7', `<p>Vols du <b>${jl(from)}</b> recopiés comme <b>prévus</b> pour le <b>${jl(vDate)}</b>, aux mêmes heures. Les vols déjà présents ce jour sont ignorés.</p>
    <p class="vcl">Compagnies à compléter <span class="note">(touche pour retirer)</span></p><div class="vcies">${chips}</div>
    ${L.length ? `<div class="scroll" style="max-height:300px"><table class="vft vcopyt"><tbody>${L.map(v => { const k = v.sens === 'A' ? 'arr' : 'dep'; return `<tr class="${k} todo"><td class="c-ty"><span class="vk ${k}">${v.sens === 'A' ? 'Arrivée' : 'Départ'}</span></td><td class="c-vol"><b>${esc(v.cs)}</b></td><td class="c-av">${esc(v.reg)}</td><td class="c-tr"><span class="tjg"><span class="tj-t">${v.sens === 'D' ? v.hp || v.hd : ''}</span><span class="tj-ad${v.sens === 'D' ? ' me' : ''}">${esc(v.sens === 'A' ? vAD(v.from) : OACI)}</span><span class="tj-ar">→</span><span class="tj-ad${v.sens === 'A' ? ' me' : ''}">${esc(v.sens === 'A' ? OACI : vAD(v.to))}</span><span class="tj-t">${v.sens === 'A' ? v.hp || v.ha : ''}</span></span></td></tr>`; }).join('')}</tbody></table></div>` : `<p class="note">${all.length ? 'Aucune compagnie choisie.' : 'Aucun vol Air Tahiti ou Air Moana à recopier depuis ce jour-là.'}</p>`}
    <p class="note">À utiliser seulement si tu n'as pas reçu le programme de la compagnie.</p>`, L.length ? () => {
      for (const v of L) { const d = E.addDays(v.d, 7), c = Object.assign({}, v, { id: uid(), d, prev: 1, hp: v.hp || vKey(v), src: 'copie', by: S.user, at: stamp() }); if (v.hp) { if (v.sens === 'A') c.ha = v.hp; else c.hd = v.hp; } (S.vols[d] ||= []).push(c); }
      save(); render(); toast(L.length + ' vol(s) prévus recopiés'); } : null, '', L.length ? `Recopier ${L.length} vol${L.length > 1 ? 's' : ''}` : 'Fermer');
}
document.addEventListener('click', e => { const b = e.target.closest('[data-vcie]'); if (!b) return; e.stopPropagation(); const c = b.dataset.vcie; vCopyOn.has(c) ? vCopyOn.delete(c) : vCopyOn.add(c); vCopyModal(); }, true);
// ---------- strips papier : tout ce qu'il faut recopier, du plus récent au plus ancien (arrivées : bande verte, départs : bande rouge)
let vStripF = 'all';
const vRegFmt = r => (r || '').replace(/^([A-Z])(?=[A-Z]{4}$)/, '$1-');
const vDmy = d => d ? d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(2, 4) : '';
function vStripsHTML() {
  const at = v => Date.parse(v.d + 'T' + ((v.prev ? vKey(v) : v.hp || vKey(v)) || '00:00') + ':00Z'), tm = v => v.prev ? vKey(v) : (v.hp || vKey(v));
  let L = volsOfDay(vDate).filter(v => v.sens === 'A' || v.sens === 'D');
  if (vStripF === 'sel' && vSel) L = L.filter(v => vSel.has(v.id)); else if (vStripF === 'VTA' || vStripF === 'NTR') L = L.filter(v => vCie(v) === vStripF);
  const arr = L.filter(v => v.sens === 'A').sort((a, b) => at(b) - at(a)), dep = L.filter(v => v.sens === 'D').sort((a, b) => at(b) - at(a));
  // arrivée de cet avion juste avant le départ (même rotation)
  const prevArr = v => volsOfDay(vDate).filter(x => x.sens === 'A' && x.reg && x.reg === v.reg && at(x) <= at(v)).sort((a, b) => at(b) - at(a))[0];
  // cases du strip comme sur le papier : arrivée = 2 cases doubles, la case de l'heure, puis des cases doubles ; départ = une grande case double, la case de l'heure, puis des cases doubles
  const strip = (v, A) => { const pa = A ? null : prevArr(v), date = A || !pa || pa.d !== v.d ? vDmy(v.d) : '', dbl = '<div class="sp-c sp-2"><i></i><i></i></div>';
    const id = `<div class="sp-id"><span class="sp-r">${esc(vRegFmt(v.reg))}</span><span class="sp-cs">${esc(v.cs || v.reg)}</span><span class="sp-ad">${esc(vAD(A ? v.from : v.to))}</span></div>`;
    const cells = A ? `${dbl}${dbl}<div class="sp-c sp-2 sp-tw"><i class="sp-t">${tm(v) || ''}</i><i></i></div>${dbl}${dbl}` : `<div class="sp-c sp-2 sp-w"><i></i><i></i></div><div class="sp-c sp-1"><i class="sp-t">${tm(v) || ''}</i></div><div class="sp-c sp-2 sp-w"><i></i><i></i></div>${dbl}`;
    return `<div class="sp ${A ? 'sp-a' : 'sp-d'}"><div class="sp-b">${date ? date.split('/').map(x => `<span>${x}</span>`).join('') : ''}</div>${id}${cells}</div>`; };
  const chip = (k, l, n) => `<button type="button" class="chip${vStripF === k ? ' on' : ''}" data-vstripf="${k}">${l}${n != null ? ' (' + n + ')' : ''}</button>`;
  const all = volsOfDay(vDate).filter(v => v.sens === 'A' || v.sens === 'D');
  return `<div class="sp-f">${chip('all', 'Tous les vols de la journée', all.length)}${vSel && vSel.size ? chip('sel', 'Vols cochés', vSel.size) : ''}${chip('VTA', 'Air Tahiti')}${chip('NTR', 'Air Moana')}</div>
    <div class="sp-pairs"><div class="sp-ph"><p class="sp-h"><i class="sp-dot a"></i>Recto · arrivée</p><p class="sp-h"><i class="sp-dot d"></i>Verso · départ</p></div>${vStripPairs(arr, dep, prevArr, at).map(([a, d]) => `<div class="sp-pair">${a ? strip(a, 1) : '<div class="sp sp-none">pas d\'arrivée ce jour</div>'}${d ? strip(d, 0) : '<div class="sp sp-none">pas de départ ce jour</div>'}</div>`).join('') || '<p class="note">Aucun vol</p>'}</div>
    <p class="note">Une ligne par strip recto verso : l'arrivée et le départ du même avion côte à côte, du plus récent au plus ancien. Heures prévues en UTC. Sur le départ, la date n'est écrite que si elle diffère de l'arrivée.</p>`;
}
// strips recto verso : chaque arrivée avec le départ suivant du même avion
function vStripPairs(arr, dep, prevArr, at) { const used = new Set(), out = [];
  for (const a of arr) { const d = dep.filter(x => !used.has(x) && x.reg && x.reg === a.reg && at(x) >= at(a)).sort((x, y) => at(x) - at(y))[0]; if (d) used.add(d); out.push([a, d || null, at(a)]); }
  for (const d of dep) if (!used.has(d)) out.push([null, d, at(d)]);
  return out.sort((x, y) => y[2] - x[2]); }
const STRIP_CSS_OLD = `.sp-f{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 12px}.sp-cols{display:grid;grid-template-columns:1fr 1fr;gap:18px}.sp-h{font-weight:800;margin:0 0 8px;display:flex;gap:8px;align-items:center}.sp-dot{width:12px;height:12px;border-radius:3px;display:inline-block}.sp-dot.a{background:#2f7d55}.sp-dot.d{background:#b0442f}
.sp{display:grid;grid-template-columns:30px 84px 1fr 64px;background:#fbd9bd;border-radius:4px;margin-bottom:7px;min-height:56px;overflow:hidden;break-inside:avoid;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.sp-b{display:flex;flex-direction:column;justify-content:space-between;align-items:center;color:#fff;font-weight:800;font-size:12px;padding:3px 0}.sp-a .sp-b{background:#2f7d55}.sp-d .sp-b{background:#b0442f}
.sp-r{font-weight:700;font-size:13px;padding:5px 6px;color:#1f2a6b}.sp-m{display:flex;flex-direction:column;justify-content:center;padding:0 8px}.sp-cs{font-size:20px;font-weight:800;color:#1f2a6b}.sp-ad{font-weight:700;color:#1f2a6b;align-self:flex-end;font-size:14px}
.sp-t{display:flex;align-items:center;justify-content:center;font-size:18px;font-weight:800;color:#1f2a6b;border-left:1px solid rgba(0,0,0,.15);font-variant-numeric:tabular-nums}`;
const STRIP_CSS = `.sp-f{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 12px}.sp-cols{display:grid;grid-template-columns:1fr;gap:14px}.sp-h{font-weight:800;margin:0 0 8px;display:flex;gap:8px;align-items:center}.sp-dot{width:12px;height:12px;border-radius:3px;display:inline-block}.sp-dot.a{background:#2f7d55}.sp-dot.d{background:#b0442f}
.sp{display:flex;background:#fbd9bd;border-radius:3px;margin-bottom:7px;height:64px;overflow:hidden;break-inside:avoid;-webkit-print-color-adjust:exact;print-color-adjust:exact;--l:#2f7d55}.sp-d{--l:#b0442f}
.sp-b{flex:0 0 26px;display:flex;flex-direction:column;justify-content:space-between;align-items:center;color:#fff;font-weight:800;font-size:11px;padding:3px 0;background:var(--l)}
.sp-id{flex:0 0 190px;position:relative;border-right:1px solid var(--l)}.sp-r{position:absolute;left:6px;top:3px;font-weight:700;font-size:12px;color:#1f2a6b}.sp-cs{position:absolute;left:34px;top:20px;font-size:20px;font-weight:800;color:#1f2a6b}.sp-ad{position:absolute;right:6px;bottom:3px;font-weight:700;font-size:13px;color:#1f2a6b}
.sp-c{display:flex;flex-direction:column;border-right:1px solid var(--l);flex:0 0 70px}.sp-c i{flex:1;font-style:normal;display:flex;align-items:center;justify-content:center}.sp-2 i:first-child{border-bottom:1px solid var(--l)}.sp-w{flex-basis:150px}.sp-tw{flex-basis:130px}.sp-1{flex-basis:120px}
.sp-t{font-size:17px;font-weight:800;color:#1f2a6b;font-variant-numeric:tabular-nums}.sp-c:last-child{flex:1;border-right:0}
.sp-ph,.sp-pair{display:grid;grid-template-columns:1fr 1fr;gap:12px}.sp-pair{margin-bottom:2px}.sp-none{align-items:center;justify-content:center;color:#a07a62;font-size:12px;background:#f6eadf}
.sp-pair .sp-id{flex-basis:150px}.sp-pair .sp-c{flex-basis:46px}.sp-pair .sp-w{flex-basis:96px}.sp-pair .sp-tw{flex-basis:80px}.sp-pair .sp-1{flex-basis:80px}.sp-pair .sp-cs{font-size:18px;left:24px}`;
function vStripsOpen() { if (!document.getElementById('spcss')) document.head.insertAdjacentHTML('beforeend', `<style id="spcss">${STRIP_CSS}#dlg.dlg-wide{max-width:980px;width:96vw}</style>`);
  const dl = new Date(vDate + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  modal('Strips du ' + dl, `<div id="spbox">${vStripsHTML()}</div>`, null, '', 'Fermer'); const d = document.getElementById('dlg'); if (d) d.classList.add('dlg-wide'); }
document.addEventListener('click', e => {
  if (e.target.closest('[data-vstrips]')) { e.stopPropagation(); if (e.target.closest('.vselt .chip') && vSel && vSel.size) vStripF = 'sel'; else if (vStripF === 'sel') vStripF = 'all'; return vStripsOpen(); }
  const f = e.target.closest('[data-vstripf]'); if (f) { e.stopPropagation(); vStripF = f.dataset.vstripf; const b = document.getElementById('spbox'); if (b) b.innerHTML = vStripsHTML(); return; }
  if (e.target.closest('[data-vstripp]')) { const w = window.open('', '_blank'); if (!w) return toast('Fenêtre bloquée : autorise les fenêtres pour ce site');
    const dl = new Date(vDate + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    w.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Strips ${OACI} ${vDate}</title><style>body{font:13px Arial,sans-serif;margin:12mm}h1{font-size:16px;margin:0 0 8px}.sp-f,.chip{display:none}.note{color:#555;font-size:11px}${STRIP_CSS}</style></head><body><h1>Strips ${esc(OACI)} · ${esc(dl)}</h1>${document.getElementById('spbox').innerHTML}<script>setTimeout(()=>print(),300)<\/script></body></html>`); w.document.close(); }
}, true);
// ---------- sélection de plusieurs vols (pour les supprimer d'un coup)
let vSel = null, vSelDay = null;
document.addEventListener('click', e => {
  if (e.target.closest('[data-vson]')) { if (vSel) vSel = null; else { vSel = new Set(); vSelDay = vDate; } return render(); }
  if (e.target.closest('[data-vsoff]')) { vSel = null; return render(); }
  if (!vSel) return;
  const all = e.target.closest('[data-vsall]'); if (all) { const L = volsOfDay(vDate), k = all.dataset.vsall;
    if (k === 'none') vSel.clear(); else L.filter(v => k === 'all' || (k === 'rec' ? v.src === 'copie' && v.prev : v.prev)).forEach(v => vSel.add(v.id)); return render(); }
  if (e.target.closest('[data-vsdel]')) { e.stopPropagation(); const D = volsOfDay(vDate).filter(v => vSel.has(v.id)); if (!D.length) return;
    return modal(`Supprimer ${D.length} vol${D.length > 1 ? 's' : ''} ?`, `<ul class="vdl">${D.map(v => `<li><b>${esc(v.cs || v.reg)}</b> <span>${v.sens === 'A' ? 'Arrivée' : v.sens === 'D' ? 'Départ' : esc(VSENS[v.sens] || v.sens)}</span> <span class="mut">${vKey(v) || ''} UTC</span></li>`).join('')}</ul><p class="note">Ils disparaissent aussi des statistiques.</p>`, () => {
      for (const v of D) { S.vols[v.d] = (S.vols[v.d] || []).filter(x => x.id !== v.id); if (!S.vols[v.d].length) delete S.vols[v.d]; }
      const lot = vTrash(D); vSel = null; save(); close(); render(); vUndoToast(`${D.length} vol${D.length > 1 ? 's' : ''} supprimé${D.length > 1 ? 's' : ''}`, lot); return false; }, '', 'Supprimer'); }
  const tr = e.target.closest('tr[data-vedit]'); if (tr && !e.target.closest('.fc-real')) { e.stopImmediatePropagation(); e.preventDefault();
    const id = tr.id.slice(3); vSel.has(id) ? vSel.delete(id) : vSel.add(id); render(); }
}, true);
function volsDownload(L, name) {
  const blob = new Blob([L.map(v => VolsProg.toStatadsLine(v)).join('\r\n') + '\r\n'], { type: 'text/csv' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); toast(L.length + ' mouvement(s) exportés');
}
function volsBilanPrint(ym) {
  const b = bilanOf(ym), mn = new Date(ym + '-15').toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }), w = window.open('', '_blank'); if (!w) return toast('Fenêtre bloquée : autorise les fenêtres pour ce site');
  const tbl = (c, t) => `<table><tr><th>${c ? 'Commerciaux' : 'Non commerciaux'} sur A/D</th><th>IFR</th><th>VFR</th></tr>${Object.entries(b.g[c]).map(([u, x]) => `<tr><td>${esc(u)}</td><td>${x.I}</td><td>${x.V}</td></tr>`).join('')}<tr><td><b>Total</b></td><td><b>${t.I}</b></td><td><b>${t.V}</b></td></tr><tr><td>Total ${c ? 'commerciaux' : 'non commerciaux'} sur A/D</td><td colspan="2" style="text-align:center"><b>${t.I + t.V}</b></td></tr></table>`;
  w.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Bilan ${OACI} ${ym}</title><style>body{font:12px Arial,sans-serif;margin:20mm;text-align:center}table{border-collapse:collapse;margin:14px auto;min-width:60%}th,td{border:1px solid #888;padding:4px 10px}th{background:#eee}td:not(:first-child){text-align:center}td:first-child{text-align:left}</style></head><body>
  <h2>Aérodrome de ${esc(SITE.nom)} (${OACI})</h2><h3>Bilan statistique pour ${mn}</h3>${tbl(1, b.tc)}${tbl(0, b.tn)}<p><b>Total général des mouvements : ${b.tc.I + b.tc.V + b.tn.I + b.tn.V}</b></p><script>setTimeout(()=>print(),300)<\/script></body></html>`); w.document.close();
}
// ---------- programme du BRIA (PDF) ou CSV de programme → vols prévus
let pdfReady = null;
// pdf.js 4 (version corrigée de la faille CVE-2024-4367), chargé seulement quand un PDF est ouvert
const loadPdfJs = () => pdfReady ||= import('./lib/pdf.min.mjs?v=' + (window.ORCA_V || 0)).then(m => { m.GlobalWorkerOptions.workerSrc = 'lib/pdf.worker.min.mjs?v=' + (window.ORCA_V || 0); return m; }).catch(e => { pdfReady = null; throw new Error('pdf'); });
// poste de stationnement d'un vol, d'après le dernier planning d'affectation importé (facultatif, ne crée aucun vol)
function posteOf(v) { if (v.poste) return v.poste; const m = (S.postes || {})[vJour(v)]; if (!m) return '';
  const num = (v.cs || '').replace(/^[A-Z]+/, '').replace(/^0+/, ''); return m[v.reg] || m[num] || m[v.cs] || ''; }
// transit et hors aérodrome ne vont pas sur la plateforme
const vSurPlateforme = v => 'ADL'.includes(v.sens);
// ---------- « Importer un document » : un seul bouton, ORCA reconnaît le type de chaque fichier et montre ce qui sera intégré avant de le faire
const vSameMap = (a, b) => JSON.stringify(Object.entries(a || {}).sort()) === JSON.stringify(Object.entries(b || {}).sort());
const vDm = d => d.slice(8, 10) + '/' + d.slice(5, 7);
const vAllD = d => S.vols[d] || [], vAt = x => Date.parse(x.d + 'T' + (vKey(x) || '00:00') + ':00Z');
// même vol = même n° et même sens à moins de 3 h d'écart, en comparant date ET heure
const vNear = (x, v) => x.cs === v.cs && x.sens === v.sens && Math.abs(vAt(x) - vAt(v)) < 3 * 3600000;
const vAround = v => vAllD(v.d).concat(vAllD(E.addDays(v.d, -1)), vAllD(E.addDays(v.d, 1)));
async function vAnalyse(f) {
  const r = { f, name: f.name, kind: null };
  try {
    if (/\.xlsx$/i.test(f.name) && window.readXlsxRich) { const bk = await readXlsxRich(await f.arrayBuffer()); if (vnrIs(bk)) return vVnrRes(r, bk); return r; }
    if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') {
      const lib = await loadPdfJs(), doc = await lib.getDocument({ data: new Uint8Array(await f.arrayBuffer()), isEvalSupported: false }).promise; let items = [], lines = [];
      for (let p = 1; p <= doc.numPages; p++) { const pg = await doc.getPage(p), H = pg.getViewport({ scale: 1 }).height, tc = await pg.getTextContent();
        lines = lines.concat(VolsProg.linesFromItems(tc.items)); items = items.concat(tc.items.filter(i => i.str.trim()).map(i => ({ x: i.transform[4], top: H - i.transform[5] + (p - 1) * 10000, s: i.str }))); }
      const p = VolsProg.parseProgramme(lines, OACI, SITE.utcOff); if (!p.err && p.vols.length) return vProgRes(r, p);
      const q = VolsProg.parsePostes(items); if (!q.err && Object.keys(q.postes).length) return vPostesRes(r, q);
      if (!p.err && p.cie) return vProgRes(r, p);
    } else {
      const txt = new TextDecoder('windows-1252').decode(await f.arrayBuffer()), rows = VolsProg.parseStatads(txt);
      // fichier STATADS anormal (trop de mouvements sur un jour, ou beaucoup de lignes illisibles) : refusé, rien n'est proposé
      if (rows.length) { const perDay = {}; for (const v of rows) perDay[v.d] = (perDay[v.d] || 0) + 1; const maxD = Object.entries(perDay).sort((a, b) => b[1] - a[1])[0];
        if (maxD[1] > 300 || rows.bad > Math.max(20, rows.length / 10)) return Object.assign(r, { readErr: true, why: maxD[1] > 300 ? `${maxD[1]} mouvements le ${vDm(maxD[0])} : nombre anormal, le fichier n'est pas un export STATADS valide.` : `${rows.bad} lignes illisibles sur ${rows.length + rows.bad} : le fichier semble abîmé.` }); }
      if (rows.length) { const ms = [...new Set(rows.map(x => x.d.slice(0, 7)))].sort(); return Object.assign(r, vStatCmp(rows), { kind: 'stat', label: `Fichier des vols STATADS · ${rows.length} mouvements (${vDm(rows.map(x => x.d).sort()[0])}/${ms[0].slice(2, 4)} → ${vDm(rows.map(x => x.d).sort().at(-1))}/${ms.at(-1).slice(2, 4)})`, chef: isChef(), rows }); }
      const q = VolsProg.parseVolsCsv(txt, OACI, SITE.utcOff); if (!q.err) return vProgRes(r, q);
      const p = VolsProg.parseProgramme(txt.split(/\r?\n/).map(l => l.replace(/[;,\t]+/g, ' ')), OACI, SITE.utcOff); if (!p.err && p.vols.length) return vProgRes(r, p);
    }
  } catch (e) { r.readErr = true; }
  return r;
}
function vProgRes(r, p) {
  const found = p.vols.map(v => Object.assign(v, { src: p.cie || r.name })), fresh = [], upd = [], same = [];
  for (const v of found) { const x = vAround(v).find(x => vNear(x, v));
    if (!x) fresh.push(v); else if (x.prev && (x.hd !== v.hd || x.ha !== v.ha || (v.reg && x.reg !== v.reg))) upd.push(Object.assign(v, { _old: { hd: x.hd, ha: x.ha, reg: x.reg } })); else same.push(v); }
  return Object.assign(r, { kind: 'prog', label: `Programme des vols${p.cie ? ' ' + p.cie : ''} du ${vDm(p.date)}`, found, fresh, upd, same });
}
function vPostesRes(r, q) {
  const lim = E.addDays(todayISO(), -60), ds = Object.keys(q.postes).filter(d => d >= lim).sort(), fresh = [], upd = [], same = [];
  for (const d of ds) (!(S.postes || {})[d] ? fresh : vSameMap(S.postes[d], q.postes[d]) ? same : upd).push(d);
  return Object.assign(r, { kind: 'postes', label: `Planning d'affectation des postes · ${vDm(q.days[0])} → ${vDm(q.days.at(-1))}`, postes: q.postes, fresh, upd, same });
}
function vProgApply(r) {
  let n = 0, nu = 0;
  for (const v of r.found) { const x = vAround(v).find(x => vNear(x, v));
    if (!x) { const a = avion(v.reg) || {}; (S.vols[v.d] ||= []).push(vJ({ id: uid(), d: v.d, sens: v.sens, hd: v.hd, ha: v.ha, reg: v.reg, cs: v.cs, comp: v.comp || a.comp || '', typ: v.typ || a.typ || '', mtow: a.mtow || v.mtow || '', note: v.note || '', from: vAD(v.from), to: vAD(v.to), fr: a.fr || 'I', com: a.com == null ? 1 : a.com, tag: 0, prev: 1, hp: v.sens === 'A' ? v.ha : v.hd, src: 'prog', by: S.user, at: stamp() })); n++; }
    else if (x.prev && (x.hd !== v.hd || x.ha !== v.ha || (v.reg && x.reg !== v.reg))) { Object.assign(x, { hd: v.hd, ha: v.ha, hp: v.sens === 'A' ? v.ha : v.hd, src: 'prog' }); if (v.reg) x.reg = v.reg; nu++; } }
  return [n, nu];
}
let vImpRes = [];
// vol prévu correspondant à un vol réel : même n° (VT64 = VT064), même sens, le plus proche à moins de 6 h ; chaque vol prévu ne sert qu'une fois
const vCsN = s => String(s || '').toUpperCase().replace(/\s/g, '').replace(/^([A-Z]+)0+(?=\d)/, '$1');
function vPrevDe(v, pris) { const cs = vCsN(v.cs), t = vAt(v); if (!cs) return null;
  const e = x => Math.abs(vAt(x) - t), x = vAround(v).filter(x => x.prev && !x.rd && x.sens === v.sens && vCsN(x.cs) === cs && e(x) < 6 * 3600000 && !pris.has(x.id)).sort((a, b) => e(a) - e(b))[0];
  if (x) pris.add(x.id); return x || null; }
// fichier STATADS : comparaison avec ORCA, mouvement par mouvement (même jour UTC, même sens, même avion, heure à 15 min près)
function vStatCmp(rows) {
  const byM = {}; for (const v of rows) (byM[v.d.slice(0, 7)] ||= []).push(v);
  const fresh = [], upd = [], dup = [], extra = [], ok = [], months = {}, pris = new Set();
  const k = v => v.d + '|' + v.sens + '|' + String(v.reg || v.cs || '').toUpperCase();
  for (const m of Object.keys(byM).sort()) {
    const pool = {}; for (const v of volsOfMonth(m)) if (!v.prev) (pool[k(v)] ||= []).push(v);
    const near = (x, t) => { const u = vMin(vKey(x)); return t == null || u == null ? true : Math.abs(u - t) <= 15; };
    let add = 0; const left = [];
    for (const v of byM[m]) { if (v.tag === 999) continue; const L = pool[k(v)] || [], t = vMin(vKey(v)), i = L.findIndex(x => near(x, t));
      if (i >= 0) { v._x = L.splice(i, 1)[0].id; ok.push(v); } else left.push(v); }
    // second passage : même vol avec un autre avion (immatriculation changée) → même jour, même sens, même indicatif, même heure
    for (const v of left) { const t = vMin(vKey(v)), cs = String(v.cs || '').toUpperCase(); let hit = null;
      for (const key in pool) { if (!key.startsWith(v.d + '|' + v.sens + '|')) continue; const L = pool[key], i = L.findIndex(x => cs && String(x.cs || '').toUpperCase() === cs && near(x, t)); if (i >= 0) { hit = L.splice(i, 1)[0]; break; } }
      if (hit) { v._x = hit.id; ok.push(v); } else { const p = vPrevDe(v, pris); if (p) { v._old = { hd: p.hd, ha: p.ha, reg: p.reg }; upd.push(v); } else fresh.push(v); add++; } }
    const rest = Object.values(pool).flat(); extra.push(...rest);
    months[m] = { add, extra: rest.length, n: byM[m].length };
  }
  // vols déjà enregistrés dont le vol prévu est resté à côté (en double)
  for (const v of ok) { const p = vPrevDe(v, pris); if (p) { v._old = { hd: p.hd, ha: p.ha, reg: p.reg }; dup.push(v); } }
  return { fresh, upd, dup, same: ok, extra, months };
}
// liste compacte des mouvements d'un programme, pour vérifier avant d'intégrer (date et heures UTC)
function vImpList(r) {
  const L = r.fresh.map(v => ({ v, k: 'n' })).concat(r.upd.map(v => ({ v, k: 'u' }))).concat((r.dup || []).map(v => ({ v, k: 'x' }))).sort((a, b) => (a.v.d + (vKey(a.v) || '')).localeCompare(b.v.d + (vKey(b.v) || '')));
  if (!L.length) return '';
  const row = ({ v, k }) => { const arr = v.sens === 'A' || v.sens === 'R', o = v._old || {}, ok = arr ? o.ha : o.hd;
    return `<tr class="${k}"><td>${esc(vDm(v.d))}</td><td class="t">${k !== 'n' && ok && ok !== vKey(v) ? `<s>${esc(ok)}</s> → ` : ''}<b>${esc(vKey(v) || '')}</b></td><td class="${arr ? 'a' : 'd'}">${arr ? '↓ Arrivée' : '↑ Départ'}</td><td><b>${esc(v.cs || v.reg || '')}</b>${k === 'u' && v.reg && o.reg && o.reg !== v.reg ? ` <span class="note">${esc(o.reg)} → ${esc(v.reg)}</span>` : ''}</td><td>${esc(arr ? (v.from ? 'de ' + vAD(v.from) : '') : (v.to ? 'vers ' + vAD(v.to) : ''))}</td><td class="k">${k === 'x' ? 'double retiré' : k === 'u' ? (r.kind === 'stat' ? 'prévu → réel' : 'mis à jour') : 'nouveau'}</td></tr>`; };
  const head = L.slice(0, 12), rest = L.slice(12);
  return `<table class="imv"><tbody>${head.map(row).join('')}</tbody></table>${rest.length ? `<details class="imvm"><summary>Voir les ${rest.length} autres mouvements</summary><table class="imv"><tbody>${rest.map(row).join('')}</tbody></table></details>` : ''}<p class="note">Dates et heures UTC.</p>`;
}
const vStatN = r => r.fresh.length + r.upd.length + r.dup.length;
const vPl = (n, s, p) => n + ' ' + (n > 1 ? p || s + 's' : s);
function vImpCard(r, i) {
  if (!r.kind) return `<div class="imf ko"><div class="imh"><span class="imb">Non reconnu</span><b>${esc(r.name)}</b></div>
    <p class="imt">${r.readErr ? (r.why ? esc(r.why) : 'Fichier illisible.') : 'Ce type de document n\'est pas encore connu d\'ORCA.'} Rien ne sera intégré.</p>
    <button type="button" class="imsend" data-imsend="${i}">Envoyer le document à l'administrateur</button><p class="note">Il le reçoit en notification, avec le fichier, pour l'ajouter aux documents reconnus.</p></div>`;
  let L = [];
  if (r.kind === 'prog') L = [[r.fresh.length, 'n', vPl(r.fresh.length, 'mouvement nouveau', 'mouvements nouveaux') + ', ajouté' + (r.fresh.length > 1 ? 's' : '') + ' comme prévu' + (r.fresh.length > 1 ? 's' : '')], [r.upd.length, 'u', vPl(r.upd.length, 'mouvement prévu', 'mouvements prévus') + ' mis à jour (heure ou avion changé)'], [r.same.length, 's', vPl(r.same.length, 'mouvement déjà dans ORCA', 'mouvements déjà dans ORCA') + ', ignoré' + (r.same.length > 1 ? 's' : '')]];
  if (r.kind === 'postes') L = [[r.fresh.length, 'n', 'postes de ' + vPl(r.fresh.length, 'jour') + ' pas encore importé' + (r.fresh.length > 1 ? 's' : '') + ` (${r.fresh.map(vDm).join(', ')})`], [r.upd.length, 'u', vPl(r.upd.length, 'jour') + ' où les postes ont changé, mis à jour' + ` (${r.upd.map(vDm).join(', ')})`], [r.same.length, 's', vPl(r.same.length, 'jour') + ' identique' + (r.same.length > 1 ? 's' : '') + ', ignoré' + (r.same.length > 1 ? 's' : '')]];
  if (r.kind === 'stat') { const ms = Object.entries(r.months), up = ms.filter(([, x]) => !x.add && !x.extra).map(([m]) => m), miss = ms.filter(([, x]) => x.add).map(([m]) => m), ex = ms.filter(([, x]) => x.extra).map(([m]) => m), mn = m => ST_MOIS[+m.slice(5) - 1] + ' ' + m.slice(2, 4);
    L = [[up.length, 's', `${vPl(up.length, 'mois', 'mois')} identique${up.length > 1 ? 's' : ''} dans ORCA (${up.map(mn).join(', ')})`], [r.fresh.length, 'n', `${vPl(r.fresh.length, 'mouvement manquant', 'mouvements manquants')} dans ORCA, à ajouter (${miss.map(mn).join(', ')})`],
      [r.upd.length, 'u', `${vPl(r.upd.length, 'vol prévu remplacé', 'vols prévus remplacés')} par le vol réel (heure et avion du fichier)`],
      [r.dup.length, 'u', `${vPl(r.dup.length, 'vol prévu en double', 'vols prévus en double')} avec un vol déjà enregistré : retiré${r.dup.length > 1 ? 's' : ''}`],
      [r.extra.length, 'u', `${vPl(r.extra.length, 'mouvement')} dans ORCA absent${r.extra.length > 1 ? 's' : ''} du fichier (${ex.map(mn).join(', ')}) : gardé${r.extra.length > 1 ? 's' : ''} tel${r.extra.length > 1 ? 's' : ''} quel${r.extra.length > 1 ? 's' : ''}`]];
    if (!r.chef && vStatN(r)) L.push([1, 's', 'réservé au chef CA : rien ne sera intégré']); }
  const sh = L.filter(x => x[0]), nothing = !r.fresh.length && !r.upd.length && !(r.dup || []).length;
  return `<div class="imf ok"><div class="imh"><span class="imb">Reconnu</span><b>${esc(r.name)}</b></div><p class="imt">${esc(r.label)}</p>
    ${(r.warns || []).length ? `<ul class="iml">${r.warns.map(w => `<li class="u">⚠ ${esc(w)}</li>`).join('')}</ul>` : ''}${r.kind === 'prog' && !r.found.length ? `<p class="note">Aucun mouvement pour ${OACI} dans ce programme.</p>` : `<ul class="iml">${sh.map(x => `<li class="${x[1]}">${esc(x[2])}</li>`).join('')}</ul>${r.kind === 'prog' || (r.kind === 'stat' && r.chef) ? vImpList(r) : ''}`}${nothing && (r.kind !== 'prog' || r.found.length) ? '<p class="note">Tout est déjà dans ORCA : rien à intégrer.</p>' : ''}</div>`;
}
async function volsImportDocs(files) {
  if (!files || !files.length) return; toast('Lecture du document…');
  files = await extIntercept(files); if (!files.length) return;   // notifications d'extension d'horaires : page dédiée
  vImpRes = []; for (const f of files) vImpRes.push(await vAnalyse(f));
  const R = vImpRes, nv = R.filter(r => r.kind === 'prog').reduce((s, r) => s + r.fresh.length + r.upd.length, 0), np = R.filter(r => r.kind === 'postes').reduce((s, r) => s + r.fresh.length + r.upd.length, 0), st = R.filter(r => r.kind === 'stat' && r.chef && vStatN(r));
  const what = [nv && vPl(nv, 'mouvement'), np && 'postes de ' + vPl(np, 'jour'), st.length && vPl(st.reduce((t, r) => t + vStatN(r), 0), 'mouvement')].filter(Boolean);
  modal(R.length > 1 ? 'Vérification des documents' : 'Vérification du document', `<div class="imw">${R.map(vImpCard).join('')}</div><p class="note">Seules les informations qui ne sont pas encore dans ORCA sont intégrées. Rien n'est fait avant « Intégrer ».</p>`,
    what.length ? () => { let n = 0, nu = 0, nd = 0;
      for (const r of R) { if (r.kind === 'prog') { const [a, b] = vProgApply(r); n += a; nu += b; }
        if (r.kind === 'postes') { S.postes ||= {}; for (const d of r.fresh.concat(r.upd)) { S.postes[d] = r.postes[d]; nd++; } } }
      const lim = E.addDays(todayISO(), -60); for (const d in S.postes || {}) if (d < lim) delete S.postes[d];
      save(); render(); const msg = [n && vPl(n, 'vol prévu', 'vols prévus') + ' ajouté' + (n > 1 ? 's' : ''), nu && nu + ' mis à jour', nd && 'postes de ' + vPl(nd, 'jour')].filter(Boolean).join(', ');
      if (msg) toast('Intégré : ' + msg); if (st.length) volsStatAdd(st);
    } : null, '', what.length ? 'Intégrer (' + what.join(', ') + ')' : 'Fermer');
}
document.addEventListener('click', async e => { const b = e.target.closest('[data-imsend]'); if (!b) return; const r = vImpRes[+b.dataset.imsend]; if (!r || b.disabled) return;
  if (!window.ORCA || !ORCA.sendFile || !ORCA.online()) return toast('Il faut être connecté à internet pour envoyer le document');
  b.disabled = true; b.textContent = 'Envoi en cours…';
  try { const path = await ORCA.sendFile(r.f); notify('chef', `Document non reconnu à l'import des vols : « ${r.name} ». À ajouter aux documents reconnus.`, 'notifs'); Object.assign(S.notifs.at(-1), { file: path, fname: r.name }); save();
    b.textContent = '✓ Envoyé à l\'administrateur'; b.classList.add('sent'); }
  catch (err) { b.disabled = false; b.textContent = 'Envoyer le document à l\'administrateur'; toast('Envoi impossible (' + (err.message === 'net' ? 'pas de réseau' : err.message) + ')'); } });
// fichier STATADS : ajoute les mouvements absents d'ORCA ; un vol prévu devient le vol réel, un prévu resté en double est retiré (les vols déjà enregistrés ne changent pas)
async function volsStatAdd(st) {
  if (!isChef()) return toast('Réservé au chef CA');
  const t = todayISO(), p = new Date(+t.slice(0, 4), +t.slice(5, 7) - 2, 1), live = p.getFullYear() + '-' + pad(p.getMonth() + 1);
  const add = st.flatMap(r => r.fresh), byM = {}; for (const v of add) (byM[v.d.slice(0, 7)] ||= []).push(v);
  let n = 0, nu = 0, nx = 0; const pris = new Set(), ote = p => { const L = S.vols[p.d], i = L ? L.indexOf(p) : -1; if (i >= 0) L.splice(i, 1); };
  // recherché à nouveau au moment d'intégrer : un collègue a pu valider le vol entre-temps
  for (const v of st.flatMap(r => r.upd)) { const { _old, _x, ...w } = v, p = vPrevDe(v, pris);
    if (vAround(v).some(x => !x.prev && x.sens === v.sens && vCsN(x.cs) === vCsN(v.cs) && Math.abs(vAt(x) - vAt(v)) <= 15 * 60000)) { if (p) { ote(p); nx++; } continue; }
    const x = vJ(Object.assign({ id: uid() }, p || {}, w, { from: vAD(v.from), to: vAD(v.to) }, p ? { hp: p.hp || vKey(p), by: S.user, at: stamp() } : {})); delete x.prev; delete x.rd; if (p) ote(p); (S.vols[x.d] ||= []).push(x); nu++; }
  for (const v of st.flatMap(r => r.dup)) { const x = vAround(v).find(x => x.id === v._x), p = x && !x.prev ? vPrevDe(v, pris) : null; if (!p) continue; x.hp ||= p.hp || vKey(p); if (!x.poste && p.poste) x.poste = p.poste; ote(p); nx++; }
  for (const m of Object.keys(byM).sort()) {
    if (m < live && (window.VOLS_ARCH || {})[m]) {
      if (!window.ORCA || !ORCA.putRef || !ORCA.online()) { toast('Il faut être connecté à internet pour compléter les mois archivés'); continue; }
      try { await ORCA.putRef('ref:volsarch:' + m, window.VOLS_ARCH[m].concat(byM[m].map(v => [v.d, v.hd, v.reg, v.cs, v.comp, v.typ, v.mtow, v.from, v.to, v.ha, vForceI(v.typ, v.comp) ? 'I' : v.fr, v.com, v.tag, v.sens]))); n += byM[m].length; }
      catch (err) { toast('Archives non complétées : il faut un compte chef CA et du réseau'); }
    } else for (const v of byM[m]) { const x = vJ(Object.assign({ id: uid() }, v, { from: vAD(v.from), to: vAD(v.to) })); (S.vols[x.d] ||= []).push(x); n++; }
  }
  for (const v of add) if (v.reg) learnAvion(v);
  save(); render(); toast('Fichier STATADS : ' + ([n && vPl(n, 'mouvement ajouté', 'mouvements ajoutés'), nu && vPl(nu, 'vol prévu remplacé', 'vols prévus remplacés'), nx && vPl(nx, 'double retiré', 'doubles retirés')].filter(Boolean).join(', ') || 'rien à changer'));
}
// à faire : bilan des vols du mois précédent
function volsTodo() { const t = todayISO(), p = new Date(+t.slice(0, 4), +t.slice(5, 7) - 2, 1), ym = p.getFullYear() + '-' + pad(p.getMonth() + 1); return vMonths().includes(ym) && !((S.sent || {})[ym] || {}).stat ? ym : null; }

// ---------- dans le PV : résumé des vols et alerte si un mouvement tombe hors des horaires ATS
function volsPvHint(dt, r) {
  if (dt > todayISO()) return '';
  const L = volsOfDay(dt).filter(v => !v.prev && (v.sens === 'A' || v.sens === 'D') && vKey(v)), P = volsOfDay(dt).filter(v => v.prev).length;
  if (!L.length && !P) return '';
  // minute locale ; un mouvement du lendemain après minuit (MEDEVAC de nuit) compte après 24:00
  const lm = v => { const t = Date.parse(v.d + 'T' + vKey(v) + ':00Z') + SITE.utcOff * 3600000, z = new Date(t).toISOString(); return vMin(z.slice(11, 16)) + (z.slice(0, 10) > dt ? 1440 : 0); };
  const sorted = L.slice().sort((a, b) => lm(a) - lm(b)), first = sorted[0], last = sorted.at(-1), warn = [];
  if (last && r && r.closeInitial != null && lm(last) > r.closeInitial && !r.mainExt && !(r.closeFinal != null && (r.medOrdered || []).length && lm(last) <= r.closeFinal)) warn.push(`${esc(last.cs || last.reg)} ${last.sens === 'A' ? 'arrivé' : 'parti'} à ${F(lm(last))} LT, après la fermeture prévue (${F(r.closeInitial)}) : extension à saisir ?`);
  if (first && r && r.tdsStart != null && lm(first) < r.tdsStart && !r.mainOuv) warn.push(`${esc(first.cs || first.reg)} ${first.sens === 'A' ? 'arrivé' : 'parti'} à ${F(lm(first))} LT, avant l'ouverture prévue (${F(r.tdsStart)}) : ouverture anticipée à saisir ?`);
  return `<div class="pvvols${warn.length ? ' warn' : ''}"><a href="#vols" data-vgo="${dt}">✈ <b>${L.filter(v => v.sens === 'A').length}</b> arrivée(s) · <b>${L.filter(v => v.sens === 'D').length}</b> départ(s)${last ? ` · dernier mouvement ${F(lm(last))} LT` : ''}${P ? ` · <span class="hc-todo">${P} encore prévu(s)</span>` : ''}</a>${warn.map(w => `<div class="pvvw">⚠ ${w} <button type="button" data-a="newext">Saisir</button></div>`).join('')}</div>`;
}
// lien vers une journée (data-vgo = date) ; sur la frise, data-vgo porte l'identifiant d'un vol : on ne touche pas à la date
document.addEventListener('click', e => { const g = e.target.closest('[data-vgo]'); if (g && /^\d{4}-\d\d-\d\d$/.test(g.dataset.vgo)) { vDate = g.dataset.vgo; vTab = 'jour'; } });

// ---------- terrains par défaut : règles par exploitant (option jets) ou par avion, modifiables par le chef CA / intérim / admin (S.vregles)
const VJETS0 = 'GA5C GA6C GA7C GA8C GLAX GL8T C500 C501 C510 C525 C25A C25B C25C C25M C550 C551 C560 C56X C650 C680 C68A C700 C750 E50P E55P E545 E550 E35L E135 FA10 FA20 FA50 FA7X FA8X F900 F2TH GLEX GL5T GL7T GLF4 GLF5 GLF6 G150 G280 LJ35 LJ45 LJ60 LJ75 CL30 CL35 CL60 H25B BE40 PRM1 PC24 HDJT SF50 B737 BBJ A319 A320';
const vIsJet = t => !!t && (S.vjets != null ? S.vjets : VJETS0).toUpperCase().split(/[\s,;]+/).includes(t.toUpperCase().trim());
// IFR obligatoire pour les jets, sauf militaires (Marine nationale FNY, armée de l'air FAF), qui peuvent voler VFR
const VMIL = ['FNY', 'FAF'], vForceI = (typ, comp) => !VMIL.includes(String(comp || '').toUpperCase()) && vIsJet(typ);
function vRegle(reg, comp, typ) { const R = S.vregles || []; reg = (reg || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); comp = (comp || '').toUpperCase().trim();
  return (reg && R.find(r => r.k === 'reg' && r.who.replace(/[^A-Z0-9]/g, '') === reg)) || (comp && R.find(r => r.k !== 'reg' && r.who === comp && (!r.jet || vIsJet(typ)))) || null; }
// remplit la provenance / destination vide d'après la règle ; une case vide est marquée « à renseigner »
function vTerrainAuto() { const mn = document.getElementById('vf_main'), f = mn && mn.closest('form'); if (!f) return;
  const s = (f.querySelector('[name="sens"]:checked') || {}).value || 'A', reg = (document.getElementById('vf_r') || {}).value || '', a = avion(reg.toUpperCase().replace(/[^A-Z0-9]/g, '')) || {};
  const comp = ((document.getElementById('vf_u') || {}).value || a.comp || '').toUpperCase(), typ = a.typ || ((document.getElementById('vf_t') || {}).value || ''), r = vRegle(reg, comp, typ);
  const why = r ? (r.k === 'reg' ? 'Pré-rempli : règle de ' + r.who : 'Pré-rempli : ' + r.who + (r.jet ? ' jet' : '')) + ' · modifiable' : '';
  const put = (id, val) => { const i = document.getElementById(id); if (!i) return; let h = document.getElementById(id + 'h'); if (!h) { i.insertAdjacentHTML('afterend', `<span class="vhint vadh" id="${id}h"></span>`); h = document.getElementById(id + 'h'); }
    if (s === 'H' || s === 'L') { i.classList.remove('vpre', 'vtodo'); h.textContent = ''; return; }
    if (val && (!i.value || i.dataset.auto)) { i.value = val; i.dataset.auto = 1; i.dataset.why = why; }
    else if (i.dataset.auto && !val && !i.dataset.why?.startsWith('Repris')) { i.value = ''; delete i.dataset.auto; delete i.dataset.why; }
    const pre = !!(i.value && i.dataset.auto), todo = !i.value.trim();
    i.classList.toggle('vpre', pre); i.classList.toggle('vtodo', todo); h.className = 'vhint vadh' + (todo ? ' o' : pre ? ' g' : ''); h.textContent = todo ? 'À renseigner : code OACI du terrain' : pre ? (i.dataset.why || '') : ''; };
  put('vf_x', !r ? '' : s === 'A' ? r.a : s === 'D' ? r.d : s === 'T' ? r.ti : ''); put('vf_y', !r || s !== 'T' ? '' : r.to);
  // « Souvent » : les 2 terrains les plus fréquents de cet exploitant (ou de cet avion) dans les vols passés, un clic pour remplir
  const chips = (id, fld) => { const i = document.getElementById(id), h = document.getElementById(id + 'h'); if (!i || !h) return; let c = document.getElementById(id + 's'); if (!c) { h.insertAdjacentHTML('afterend', `<div class="vsouv" id="${id}s"></div>`); c = document.getElementById(id + 's'); }
    if (!fld || s === 'H' || s === 'L') { c.innerHTML = ''; return; } const top = vSouvent(comp, reg, s, fld);
    c.innerHTML = top.length ? '<span>Souvent :</span>' + top.map(t => `<button type="button" data-vsouv="${id}|${esc(t)}" aria-pressed="${i.value.toUpperCase().trim() === t}">${esc(t)}</button>`).join('') : ''; };
  chips('vf_x', s === 'A' || s === 'T' ? 'from' : s === 'D' ? 'to' : ''); chips('vf_y', s === 'T' ? 'to' : '');
  const lw = document.getElementById('vf_locw'), lc = document.getElementById('vf_loc'); if (lw) { lw.hidden = s !== 'A'; if (lc && !lc.dataset.touched) lc.checked = !!(r && r.apres === 'L'); } }
function vSouvent(comp, reg, sens, fld) { const n = {}, rg = (reg || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  for (const d in S.vols) for (const x of S.vols[d]) { if (x.sens !== sens || !(comp ? x.comp === comp : rg && x.reg === rg)) continue; const t = vAD(x[fld]); if (t && t !== OACI) n[t] = (n[t] || 0) + 1; }
  return Object.entries(n).sort((a, b) => b[1] - a[1]).slice(0, 2).map(e => e[0]); }
document.addEventListener('click', e => { const b = e.target.closest('[data-vsouv]'); if (!b) return; const [id, t] = b.dataset.vsouv.split('|'), i = document.getElementById(id); if (!i) return; i.value = t; delete i.dataset.auto; delete i.dataset.why; vTerrainAuto(); vHorsCalc(); });
document.addEventListener('input', e => { if (e.target.id === 'vf_x' || e.target.id === 'vf_y') { delete e.target.dataset.auto; delete e.target.dataset.why; vTerrainAuto(); } else if (e.target.id === 'vf_u' || e.target.id === 'vf_t') vTerrainAuto(); });
document.addEventListener('change', e => { if (e.target.closest && e.target.closest('#dlg') && (e.target.id === 'vf_r' || e.target.name === 'sens')) setTimeout(vTerrainAuto, 0); });
document.addEventListener('click', e => {
  const j = e.target.closest('[data-vrgjet]'); if (j) { if (!isChef()) return toast('Réservé au chef CA, à l\'intérim et à l\'administrateur');
    return modal('Types d\'avion comptés comme jets', `<p class="note">Codes OACI de type, séparés par des espaces. Sert aux règles « jets ».</p><textarea name="j" rows="6" style="width:100%">${esc(S.vjets != null ? S.vjets : VJETS0)}</textarea>`, fd => { S.vjets = (fd.j || '').toUpperCase().replace(/[^A-Z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim(); save(); render(); toast('Liste des jets enregistrée'); }, '', 'Enregistrer'); }
  const t = e.target.closest('[data-vrg]'); if (!t || !document.querySelector('.vparc-seg')) return; if (!isChef()) return toast('Réservé au chef CA, à l\'intérim et à l\'administrateur');
  const i = t.dataset.vrg === 'new' ? -1 : +t.dataset.vrg, r = i >= 0 ? S.vregles[i] : { k: 'comp', who: '', jet: 0, a: '', d: '', ti: '', to: '' };
  const fld = (n, l, v) => `<div><label for="vr_${n}">${l}</label><input id="vr_${n}" name="${n}" value="${esc(v || '')}" style="text-transform:uppercase" autocomplete="off"></div>`;
  modal(i >= 0 ? 'Règle ' + r.who : 'Nouvelle règle', `<div class="fg"><div><label for="vr_k">La règle porte sur</label><select id="vr_k" name="k"><option value="comp"${r.k !== 'reg' ? ' selected' : ''}>Un exploitant (code)</option><option value="reg"${r.k === 'reg' ? ' selected' : ''}>Un avion (immatriculation)</option></select></div>${fld('who', 'Code exploitant ou immatriculation', r.who)}</div>
    <label class="fchk"><input type="checkbox" name="jet"${r.jet ? ' checked' : ''}> Seulement ses jets (pour une règle d'exploitant)</label>
    <p class="note">Laisse une case vide quand il n'y a pas de règle pour ce mouvement.</p><div class="fg" style="grid-template-columns:1fr 1fr">${fld('a', 'Arrivée : vient de', r.a)}${fld('d', 'Départ : repart vers', r.d)}${fld('ti', 'Transit : entre depuis', r.ti)}${fld('to', 'Transit : sort vers', r.to)}<div><label for="vr_sol">Reste au sol au moins (heures)</label><input id="vr_sol" name="sol" inputmode="decimal" value="${esc(r.sol ? String(r.sol).replace('.', ',') : '')}"></div></div><p class="note">Durée au sol : sert seulement à la frise. Au-delà, la barre suit l'heure actuelle tant que l'avion n'est pas reparti.</p><div class="fg"><div><label for="vr_ap">Après une arrivée, proposer</label><select id="vr_ap" name="apres"><option value="">Le départ</option><option value="L"${r.apres === 'L' ? ' selected' : ''}>Un vol local</option></select></div></div>`, fd => {
      const who = (fd.who || '').toUpperCase().trim(); if (!who) return toast('Indique le code de l\'exploitant ou l\'immatriculation'), false;
      const n = { k: fd.k === 'reg' ? 'reg' : 'comp', who: fd.k === 'reg' ? who.replace(/[^A-Z0-9-]/g, '') : who, jet: fd.k !== 'reg' && fd.jet ? 1 : 0, a: vAD(fd.a), d: vAD(fd.d), ti: vAD(fd.ti), to: vAD(fd.to) }, sol = parseFloat(String(fd.sol || '').replace(',', '.')); if (sol > 0 && sol <= 48) n.sol = Math.round(sol * 4) / 4; if (fd.apres === 'L') n.apres = 'L';
      if (!n.a && !n.d && !n.ti && !n.to && !n.sol && !n.apres) return toast('Indique au moins un terrain, une durée au sol ou ce qui suit une arrivée'), false;
      S.vregles = (S.vregles || []).slice(); if (i >= 0) S.vregles[i] = n; else S.vregles.push(n); save(); render(); toast('Règle enregistrée'); },
    i >= 0 ? `<button type="button" class="danger" data-vrgdel="${i}">Supprimer la règle</button>` : '', 'Enregistrer');
});
document.addEventListener('click', e => { const d = e.target.closest('[data-vrgdel]'); if (!d || !isChef()) return; S.vregles = (S.vregles || []).filter((_, k) => k !== +d.dataset.vrgdel); save(); close(); render(); toast("Règle supprimée"); });

document.addEventListener('click', e => { const t = e.target.closest('[data-vrgtri]'); if (!t) return; vRgTri = t.dataset.vrgtri; render(); });

document.addEventListener('change', e => { if (e.target.id === 'vf_loc') e.target.dataset.touched = 1; });
// après une arrivée « avec vols locaux » : combien ? on prépare d'un coup les vols locaux (prévus, sans heure) et le départ
function vLocCount(a) {
  const rg = vRegle(a.reg, a.comp, a.typ) || {}, dest = rg.d || a.from || '';
  const prev = n => `<b>Sera préparé dans la liste :</b>${Array.from({ length: n }, (_, k) => `<br>· Vol local L${k + 1} · prévu`).join('')}<br>· Départ${dest ? ' vers ' + esc(vAD(dest)) : ''} · prévu`;
  modal(`${esc(a.reg || a.cs)} est arrivé${a.ha ? ' à ' + esc(a.ha) : ''}`, `<p style="font-size:16px;margin:4px 0 12px">Combien de vols locaux a-t-il prévus ?</p>
    <div class="vchips vlocn">${[0, 1, 2, 3, 4, 5].map(k => `<label class="vchip"><input type="radio" name="n" value="${k}"${k === 1 ? ' checked' : ''} hidden><span>${k}</span></label>`).join('')}</div>
    <div class="vlocp" id="vlocp">${prev(1)}</div><p class="note">Ensuite, touche « Maintenant » sur chaque vol local au décollage puis à l'atterrissage, et sur le départ quand il part.</p>`, fd => {
      const n = Math.max(0, Math.min(9, +fd.n || 0)), base = { d: a.d, reg: a.reg, cs: a.cs, comp: a.comp, typ: a.typ, mtow: a.mtow, fr: vForceI(a.typ, a.comp) ? 'I' : a.fr, com: a.com, tag: 0, prev: 1, hd: '', ha: '', by: S.user, at: stamp() };
      const L = S.vols[a.d] ||= [];
      for (let k = 0; k < n; k++) L.push(Object.assign({}, base, { id: uid(), sens: 'L', jour: vJour(a), from: OACI, to: OACI }));
      L.push(Object.assign({}, base, { id: uid(), sens: 'D', jour: vJour(a), from: OACI, to: vAD(dest) || '' }));
      save(); render(); toast(n ? `${n} vol${n > 1 ? 's' : ''} loca${n > 1 ? 'ux' : 'l'} et le départ préparés` : 'Départ préparé'); }, '', 'Préparer les vols');
  document.querySelectorAll('.vlocn input').forEach(i => i.addEventListener('change', () => { document.getElementById('vlocp').innerHTML = prev(+i.value); }));
}

// ---------- corbeille des vols supprimés (7 jours, partagée) + « Annuler » juste après une suppression
function vTrash(list) { const lot = uid(), t = Date.now(), lim = t - 7 * 864e5;
  S.vcorb = (S.vcorb || []).filter(x => x.t > lim).concat(list.map(v => ({ id: uid(), lot, t, at: stamp(), by: S.user, v: JSON.parse(JSON.stringify(v)) }))); return lot; }
function vRestore(pred) { const back = (S.vcorb || []).filter(pred); let n = 0;
  for (const x of back) { const L = S.vols[x.v.d] ||= []; if (!L.some(y => y.id === x.v.id)) { L.push(x.v); n++; } }
  S.vcorb = (S.vcorb || []).filter(x => !pred(x)); save(); render(); return n; }
function vCorbDay(dLoc) { const off = -SITE.utcOff * 60, d1 = E.addDays(dLoc, 1);
  return (S.vcorb || []).filter(x => { const v = x.v, m = vMin(vKey(v)); return m == null ? (v.jour ? v.jour === dLoc : v.d === dLoc) : v.d === dLoc ? m >= off : v.d === d1 && m < off; }); }
function vUndoToast(msg, lot) { document.querySelectorAll('.toast.undo').forEach(t => t.remove());
  const t = document.createElement('div'); t.className = 'toast undo'; t.innerHTML = `<span>${esc(msg)}</span><button type="button">Annuler</button>`; document.body.append(t);
  t.querySelector('button').onclick = () => { const n = vRestore(x => x.lot === lot); t.remove(); toast(n ? `${n} vol${n > 1 ? 's' : ''} restauré${n > 1 ? 's' : ''}` : 'Déjà restauré'); };
  setTimeout(() => t.remove(), 15000); addEventListener('hashchange', () => t.remove(), { once: true }); }   // on quitte la page : le message s'en va (les vols supprimés restent récupérables dans « Vols supprimés »)
document.addEventListener('click', e => {
  if (e.target.closest('[data-vcorb]')) { const C = vCorbDay(vDate).sort((a, b) => b.t - a.t);
    return modal('Vols supprimés ce jour', `<p class="note">Gardés 7 jours après leur suppression, pour tous les postes. Restaurer remet le vol exactement comme il était.</p><ul class="vdl vcorbt">${C.map(x => { const v = x.v; return `<li><b>${esc(v.cs || v.reg)}</b> <span>${esc(VSENS[v.sens] || v.sens)}</span> <span class="mut">${vKey(v) ? vKey(v) + ' UTC' : 'sans heure'}${v.prev ? ' · prévu' : ''}</span> <span class="mut">supprimé par ${esc(x.by || '?')} le ${esc(x.at || '')}</span> <button type="button" class="qk" data-vrest="${x.id}">Restaurer</button></li>`; }).join('')}</ul>`, null, C.length > 1 ? `<button type="button" data-vrestall>Tout restaurer (${C.length})</button>` : '', ''); }
  const r = e.target.closest('[data-vrest]'); if (r) { const n = vRestore(x => x.id === r.dataset.vrest); toast(n ? 'Vol restauré' : 'Ce vol est déjà dans la journée'); const li = r.closest('li'); if (li) li.remove(); if (!document.querySelector('.vcorbt li')) close(); return; }
  if (e.target.closest('[data-vrestall]')) { const ids = new Set(vCorbDay(vDate).map(x => x.id)); const n = vRestore(x => ids.has(x.id)); close(); toast(`${n} vol${n > 1 ? 's' : ''} restauré${n > 1 ? 's' : ''}`); }
});

// ---------- clic droit (ou appui long) sur un vol de la frise / de la liste, ou sur une zone vide de la frise
function vFind(id) { for (const d in S.vols) { const v = S.vols[d].find(x => x.id === id); if (v) return v; } return null; }
function vShift(v, mn) { const sh = h => { if (!h) return h; let m = vMin(h) + mn; return String(Math.floor(((m % 1440) + 1440) % 1440 / 60)).padStart(2, '0') + ':' + String(((m % 60) + 60) % 60).padStart(2, '0'); };
  const k0 = vMin(vKey(v)); v.hd = sh(v.hd); v.ha = sh(v.ha); const k1 = k0 + mn; if (k1 >= 1440 || k1 < 0) { const dk = v.d, nd = E.addDays(v.d, k1 >= 1440 ? 1 : -1); S.vols[dk] = S.vols[dk].filter(x => x !== v); v.d = nd; (S.vols[nd] ||= []).push(v); }
  v.by = S.user; v.at = stamp(); }
function vCtxClose() { document.querySelectorAll('.vctx').forEach(m => m.remove()); }
function vCtxOpen(x, y, html) { vCtxClose(); vCtxT = Date.now(); const m = document.createElement('div'); m.className = 'vctx'; m.innerHTML = html; document.body.append(m);
  const r = m.getBoundingClientRect(); m.style.left = Math.max(8, Math.min(x, innerWidth - r.width - 8)) + 'px'; m.style.top = Math.max(8, Math.min(y, innerHeight - r.height - 8)) + 'px'; }
function vCtxFlight(v, x, y) {
  const nowVerb = vHors(v) ? (vHorsDep(v) ? 'Décollé' : 'Arrivé') : v.sens === 'A' || v.sens === 'R' ? 'Atterri' : v.sens === 'L' ? (v.rd ? 'Atterri' : 'Décollé') : v.sens === 'T' ? (v.rd ? 'Sorti' : 'Entré') : 'Parti';
  const todo = v.prev, it = (a, l, c = '') => `<button type="button" class="${c}" data-vca="${a}">${l}</button>`;
  vCtxOpen(x, y, `<p class="vctx-h">${esc(v.cs || v.reg)}${v.reg && v.cs !== v.reg ? ' · ' + esc(v.reg) : ''} · ${esc((VSENS[v.sens] || v.sens).toLowerCase())}${vKey(v) ? ' ' + esc(vKey(v)) + ' UTC' : ''}${vEnVol(v) ? ' (en cours)' : v.prev ? ' (prévu)' : ''}</p>
    ${todo ? it('now', `✓ ${nowVerb} maintenant`, 'go ' + (v.sens === 'A' || v.sens === 'R' ? 'go-a' : v.sens === 'D' || v.sens === 'S' ? 'go-d' : 'go-o')) + it('at', `🕐 ${nowVerb} à une autre heure…`) + '<hr>' : ''}
    ${v.prev && !vEnVol(v) ? `<div class="vctx-r"><span>⏱ Heure prévue</span>${[-30, -15, 15, 30, 60].map(n => `<button type="button" data-vca="${n > 0 ? '+' : ''}${n}">${n > 0 ? '+' : '−'}${Math.abs(n)}</button>`).join('')}</div>` : ''}
    ${vSurPlateforme(v) ? `<div class="vctx-r"><span>🅿 Poste</span>${['A', 'B', 'C', 'D'].map(p => `<button type="button" data-vca="p${p}"${posteOf(v) === p ? ' aria-pressed="true"' : ''}>${p}</button>`).join('')}</div>` : ''}
    <hr>${it('edit', '✎ Modifier le vol…')}${it('strip', '📄 Strip de ce vol')}<hr>${it('del', '🗑 Supprimer (annulable)', 'danger')}`);
  document.querySelector('.vctx').dataset.id = v.id;
}
document.addEventListener('contextmenu', e => {
  if (!document.querySelector('.vhead')) return;
  const f = e.target.closest('.frise [data-vgo], .frise [data-vctx], .vft tr[data-vedit]');
  if (f) { const id = f.dataset.vgo || f.dataset.vctx || f.dataset.vedit.split('|')[1], v = vFind(id); if (!v) return; e.preventDefault(); return vCtxFlight(v, e.clientX, e.clientY); }
  const fz = e.target.closest('.frise'); if (!fz || !fz.dataset.t0) return;
  const tr = fz.querySelector('.fz-h') && fz.querySelector('.fz-h').parentElement; if (!tr) return; const b = tr.getBoundingClientRect(); if (e.clientX < b.left || e.clientX > b.right) return;
  e.preventDefault(); const t = +fz.dataset.t0 + (e.clientX - b.left) / b.width * (+fz.dataset.t1 - +fz.dataset.t0), r = Math.round(t / 300000) * 300000, iso = new Date(r).toISOString(), hh = iso.slice(11, 16);
  vCtxOpen(e.clientX, e.clientY, `<p class="vctx-h">Frise · vers ${hh} UTC</p><button type="button" data-vca="newA" data-t="${iso}">+ Ajouter une arrivée à ${hh} UTC…</button><button type="button" data-vca="newD" data-t="${iso}">+ Ajouter un départ à ${hh} UTC…</button><button type="button" data-vca="newL" data-t="${iso}">+ Ajouter un vol local à ${hh} UTC…</button>`);
});
let vLong = null; document.addEventListener('touchstart', e => { const f = e.target.closest('.frise [data-vgo], .frise [data-vctx], .vft tr[data-vedit]'); if (!f) return; const t = e.touches[0];
  vLong = setTimeout(() => { const id = f.dataset.vgo || f.dataset.vctx || f.dataset.vedit.split('|')[1], v = vFind(id); if (v) { vCtxFlight(v, t.clientX, t.clientY); vLong = 'open'; } }, 550); }, { passive: true });
document.addEventListener('touchend', e => { if (vLong === 'open') { e.preventDefault(); } else clearTimeout(vLong); vLong = null; });
document.addEventListener('keydown', e => { if (e.key === 'Escape') vCtxClose(); });
let vCtxT = 0; document.addEventListener('scroll', () => { if (Date.now() - vCtxT > 400) vCtxClose(); }, true);
document.addEventListener('click', e => {
  const m = e.target.closest('.vctx'); if (!m) { if (document.querySelector('.vctx')) { vCtxClose(); } return; }
  const b = e.target.closest('[data-vca]'); if (!b) return; e.stopPropagation(); const a = b.dataset.vca;
  if (a.startsWith('new')) { vCtxClose(); const iso = b.dataset.t, d = iso.slice(0, 10), h = iso.slice(11, 16), sens = a.slice(3);
    return volEdit(null, sens, { id: uid(), d, sens, hd: sens === 'A' ? '' : h, ha: sens === 'A' ? h : '', reg: '', cs: '', from: sens === 'A' ? '' : OACI, to: sens === 'D' ? '' : OACI, tag: 0, prev: 1, ctxNew: 1 }); }
  const v = vFind(m.dataset.id); vCtxClose(); if (!v) return;
  if (a === 'now') return volsSetReal(v.d, v.id, '');
  if (a === 'at') return modal(`${esc(v.cs || v.reg)} · heure réelle`, `<label for="vca_h">Heure UTC</label><input id="vca_h" name="h" inputmode="numeric" placeholder="1803 ou 18:03" autofocus>`, fd => { close(); volsSetReal(v.d, v.id, fd.h || ''); }, '', 'Enregistrer');
  if (/^[+-]\d+$/.test(a)) { const n = +a;
    // arrivée retardée : le départ prévu du même passage au sol est décalé d'autant (temps d'escale conservé) ; jamais un départ déjà réel, jamais quand l'arrivée est avancée
    const pr = n > 0 && v.sens === 'A' ? vPair(v) : null, sp = pr && pr.prev && vKey(pr) ? pr : null;
    vShift(v, n); if (sp) vShift(sp, n); save(); render();
    return toast(`${v.cs || v.reg} : ${v.sens === 'A' ? 'arrivée' : v.sens === 'D' ? 'départ' : 'vol'} ${n > 0 ? 'retardé' : 'avancé'}${v.sens === 'A' ? 'e' : ''} de ${Math.abs(n)} min, prévu${v.sens === 'A' ? 'e' : ''} à ${vKey(v)} UTC${sp ? ` · départ ${sp.cs || ''} décalé à ${vKey(sp)} UTC` : ''}`); }
  if (a[0] === 'p') { const pr = vPair(v); for (const x of [v, pr].filter(Boolean)) { x.poste = a.slice(1); x.by = S.user; x.at = stamp(); } save(); render(); return toast(`${v.reg || v.cs} : poste ${v.poste}`); }
  if (a === 'edit') return volEdit(v);
  if (a === 'strip') { const pr = vPair(v); vSel = new Set([v.id].concat(pr ? [pr.id] : [])); vStripF = 'sel'; vStripsOpen(); return; }
  if (a === 'del') { S.vols[v.d] = (S.vols[v.d] || []).filter(x => x.id !== v.id); if (!S.vols[v.d].length) delete S.vols[v.d]; const lot = vTrash([v]); save(); render(); return vUndoToast(`${v.cs || v.reg} supprimé`, lot); }
}, true);

// mouvement associé au même passage au sol : arrivée -> départ suivant du même avion, départ -> arrivée précédente
function vPair(v) { if (!v || !v.reg || (v.sens !== 'A' && v.sens !== 'D')) return null; const T = x => vKey(x) ? Date.parse(x.d + 'T' + vKey(x) + ':00Z') : NaN, t = T(v);
  const all = Object.values(S.vols).flat().filter(x => x !== v && x.reg === v.reg && x.sens === (v.sens === 'A' ? 'D' : 'A'));
  if (v.sens === 'A') return all.filter(x => isNaN(t) || isNaN(T(x)) ? x.d === v.d : T(x) > t && T(x) - t < 20 * 3600000).sort((p, q) => (T(p) || 9e15) - (T(q) || 9e15))[0] || null;
  return all.filter(x => isNaN(t) || isNaN(T(x)) ? x.d === v.d : T(x) < t && t - T(x) < 20 * 3600000).sort((p, q) => T(q) - T(p))[0] || null; }

// nombre de mouvements par immatriculation sur la plateforme (pour proposer d'abord les avions les plus fréquents)
let vRegN = null, vRegNk = '';
function vRegCount() { const k = Object.keys(S.vols).length + ':' + Object.values(S.vols).reduce((n, l) => n + l.length, 0); if (vRegN && vRegNk === k) return vRegN; const n = {}; for (const d in S.vols) for (const v of S.vols[d]) if (v.reg) n[v.reg] = (n[v.reg] || 0) + 1; vRegNk = k; return vRegN = n; }

// après le choix du type de vol : le curseur revient dans l'immatriculation si elle est vide, sinon dans l'heure
document.addEventListener('change', e => { if (e.target.name !== 'sens' || !e.target.closest('#dlg')) return; setTimeout(() => { const r = document.getElementById('vf_r'), h = document.getElementById('vf_h'); const i = r && !r.value ? r : h; if (i) { i.focus(); if (i.select) i.select(); } }, 30); });

document.addEventListener('change', e => { if (e.target.name !== 'shipq') return; const c = document.getElementById('vf_ship'); if (c) { c.checked = e.target.value === '1'; c.dispatchEvent(new Event('change', { bubbles: true })); } vHorsCalc(); });

// SHIP : une question « dans la CTR ? » juste sous le lieu concerné (départ et arrivée peuvent être deux navires différents)
function vShipQ(on) { for (const [inp, k, lab] of [['vf_x', 'd', 'départ'], ['vf_y', 'a', 'arrivée']]) { const i = document.getElementById(inp), hv = document.getElementById('vf_ship' + k + '_v'); if (!i || !hv) continue;
  let q = document.getElementById('vf_shipq' + k); const show = on && vAD(i.value) === 'SHIP';
  if (!q) { q = document.createElement('div'); q.id = 'vf_shipq' + k; q.className = 'vship';
    q.innerHTML = `<b>🚢 Ce navire est-il dans la CTR ?</b><label><input type="radio" name="sq${k}" value="1"> Oui</label><label><input type="radio" name="sq${k}" value="0"> Non</label>`;
    i.insertAdjacentElement('afterend', q); q.addEventListener('change', e => { hv.value = e.target.value; vHorsCalc(); }); }
  q.hidden = !show; q.querySelectorAll('input').forEach(r => { r.checked = r.value === hv.value; }); } }
// n° de vol rempli tout seul avec l'immatriculation : un clic dans la case le sélectionne en entier, pour pouvoir taper le vrai numéro directement
document.addEventListener('click', e => { const i = e.target; if (i.id !== 'vf_c') return; const r = document.getElementById('vf_r'); if (r && i.value && i.value.replace(/[^A-Z0-9]/gi, '').toUpperCase() === r.value.replace(/[^A-Z0-9]/gi, '').toUpperCase()) i.select(); });

// ---------- MEDEVAC : écart entre l'heure de décollage (TOT) de la fiche et le départ EVA/EVAH de la liste des vols
// renvoie null si tout colle ou si les vols ne disent rien ; sinon { vol: 'HH:MM' (départ dans les vols), ldg: vrai si l'heure de la fiche est celle d'une arrivée }
function medVolGap(dLoc, tot) {
  const t = vMin(tot); if (t == null || typeof volsOfDay !== 'function') return null;
  const lm = v => ((vMin(vKey(v)) + SITE.utcOff * 60) % 1440 + 1440) % 1440;
  const L = volsOfDay(dLoc).filter(v => !v.prev && vKey(v) && /^EVA/i.test(v.cs || ''));
  const near = (arr) => arr.map(lm).sort((a, b) => Math.abs(a - t) - Math.abs(b - t))[0];
  const dep = near(L.filter(v => v.sens === 'D')); if (dep == null || Math.abs(dep - t) <= 5) return null;
  const arr = near(L.filter(v => v.sens === 'A'));
  return { vol: F(dep), ldg: arr != null && Math.abs(arr - t) <= 2 };
}
const medGapTxt = (tot, g) => `TOT ${tot} sur le PV, départ ${g.vol} dans la liste des vols${g.ldg ? ` (${tot} y est l'heure d'atterrissage)` : ''} : à vérifier`;

// ---------- « Vols non réguliers » du BRIA (Excel, onglet Data) → vols prévus de la plateforme
// une ligne = un avion ; la case remarque porte « NTTB 27 dec 17h40 / 02 jan 8h30 » (arrivée / départ, heure locale) ; texte barré = annulé, ignoré
// provenance : NTAA si la colonne « ETD NTAA » a une heure, sinon la colonne « From » ; destination : NTAA si « ETA NTAA » a une heure, sinon « To »
const VNR_MOIS = { jan: 1, fev: 2, fév: 2, mar: 3, avr: 4, mai: 5, jun: 6, juin: 6, jui: 7, juil: 7, aou: 8, aoû: 8, aout: 8, août: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12, déc: 12 };
const vnrIs = book => { const d = book && book.Data; return !!d && /USAGER/i.test(String((d.A2 || {}).v || '')) && /IMMAT/i.test(String((d.B2 || {}).v || '')); };
function vnrParse(book) {
  const D = book.Data, out = [], warns = [], cell = (c, r) => D[c + r] || {}, txt = (c, r) => String(cell(c, r).v == null ? '' : cell(c, r).v).trim();
  const lines = s => s.split(/\n/).map(x => x.trim()).filter(Boolean), serial = n => typeof n === 'number' && n > 30000 ? new Date(Math.round((n - 25569) * 86400000)) : null;
  const rows = [...new Set(Object.keys(D).map(k => +k.replace(/^[A-Z]+/, '')))].filter(r => r >= 3).sort((a, b) => a - b);
  for (const r of rows) {
    const B = lines(txt('B', r)); if (!B.length) continue;
    const rem = txt('H', r).replace(/\s+/g, ' '), code = OACI, i = rem.toUpperCase().indexOf(code); if (i < 0) continue;
    const reg = B[0].replace(/[\s-]/g, '').toUpperCase(), cs2 = (B[1] || '').replace(/\s/g, '').toUpperCase(), cs = /^[A-Z]{2,3}\d{1,4}[A-Z]?$/.test(cs2) ? cs2 : reg;
    const nm = reg + (cs !== reg ? ' / ' + cs : '');
    if (/ANNUL|REPORT/i.test(rem)) { warns.push(`${nm} : vol annulé ou reporté d'après le BRIA, ignoré`); continue; }
    const m = new RegExp(code + '\\s*:?\\s*(\\d{1,2})\\s*([a-zéûô]+)\\.?\\s*(\\d{1,2})\\s*[h:]\\s*(\\d{2})(?:\\s*[\\/-]\\s*(?:(\\d{1,2})\\s*([a-zéûô]+)\\.?\\s*)?(\\d{1,2})\\s*[h:]\\s*(\\d{2}))?', 'i').exec(rem.slice(i));
    if (!m) { warns.push(`${nm} : passage à ${code} sans date ni heure lisible (« ${rem.slice(i, i + 50)} »), à saisir à la main`); continue; }
    const ref = serial(cell('D', r).v) || serial(cell('J', r).v) || new Date(), ry = ref.getUTCFullYear(), rm = ref.getUTCMonth() + 1;
    const when = (dd, mo, h, mi) => { const M = VNR_MOIS[String(mo || '').toLowerCase()] || VNR_MOIS[String(mo || '').toLowerCase().slice(0, 3)]; if (!M) return null;
      const y = M < rm - 6 ? ry + 1 : M > rm + 6 ? ry - 1 : ry, t = Date.UTC(y, M - 1, +dd, +h, +mi) - SITE.utcOff * 3600000, z = new Date(t).toISOString();
      return { d: z.slice(0, 10), hm: z.slice(11, 16), t }; };
    const arr = when(m[1], m[2], m[3], m[4]), dep = m[7] ? when(m[5] || m[1], m[6] || m[2], m[7], m[8]) : null;
    if (!arr) { warns.push(`${nm} : mois illisible dans « ${rem.slice(i, i + 40)} »`); continue; }
    const C = lines(txt('C', r)), F = lines(txt('F', r)), L = lines(txt('L', r)), a = avion(reg) || {};
    const typB = (C[0] || '').toUpperCase(), typ = a.typ || typB.replace(/\s/g, ''), mtow = a.mtow || (C[1] || '').replace(',', '.').replace(/[^\d.]/g, '');
    const from = txt('G', r) ? 'NTAA' : (F[0] || '').toUpperCase(), to = txt('I', r) ? 'NTAA' : (L[0] || '').toUpperCase();
    const col = cell('A', r).col || cell('B', r).col, extra = lines(txt('H', r)).filter(x => !x.toUpperCase().includes(code) && !/^(DCT|\d)/i.test(x));
    const note = [col === 'rouge' ? '⚠ point bloquant (BRIA)' : '', ...extra].filter(Boolean).join(' · ');
    if (!a.typ && typB) warns.push(`${nm} : avion inconnu d'ORCA, type « ${typB} » repris du BRIA, à vérifier`);
    if (col === 'rouge') warns.push(`${nm} : en rouge dans le fichier du BRIA (point bloquant, à vérifier)`);
    const base = { reg, cs, typ, mtow, comp: a.comp || '', note, usager: txt('A', r) };
    out.push(Object.assign({ sens: 'A', d: arr.d, ha: arr.hm, hd: '', from, to: OACI, _t: arr.t }, base));
    if (dep) out.push(Object.assign({ sens: 'D', d: dep.d, hd: dep.hm, ha: '', from: OACI, to, _t: dep.t }, base));
  }
  return { out, warns };
}
function vVnrRes(r, book) {
  const { out, warns } = vnrParse(book), now = Date.now(), same = x => v => (x.reg && v.reg && x.reg.toUpperCase() === v.reg.toUpperCase() || x.cs === v.cs) && x.sens === v.sens && Math.abs(vAt(x) - v._t) < 3 * 3600000;
  const fut = [], past = [];
  for (const v of out) (v._t >= now - 3600000 ? fut : past).push(v);
  for (const v of past) if (!vAround(v).some(x => same(x)(v))) warns.push(`${v.cs} : ${v.sens === 'A' ? 'arrivée' : 'départ'} du ${vDm(v.d)} déjà passé et absent d'ORCA (rien n'est ajouté)`);
  // un vol déjà enregistré ou prévu (même avion, même sens, à 3 h près) n'est pas recréé
  const p = { vols: fut.filter(v => !vAround(v).some(x => !x.prev && same(x)(v))), cie: 'vols non réguliers (BRIA)', date: todayISO() };
  const res = vProgRes(r, p); res.label = `Vols non réguliers du BRIA · ${vPl(out.length / 1 | 0, 'mouvement')} pour ${OACI}, dont ${fut.length} à venir`; res.warns = warns; res.same = res.same.concat(fut.filter(v => !p.vols.includes(v)));
  return res;
}

// « Maintenant » sur un vol d'un autre jour que celui d'aujourd'hui : confirmation avant d'enregistrer l'heure actuelle
function vNowAsk(v, jour, go) {
  const what = (v.sens === 'A' || v.sens === 'R') ? 'l\'arrivée' : v.sens === 'D' ? 'le départ' : 'le mouvement';
  ask('Ce vol n\'est pas prévu aujourd\'hui', `${v.cs || v.reg || 'Ce vol'} est prévu le ${longDate(jour)}, pas aujourd'hui. Enregistrer quand même ${what} maintenant, à ${vNowUTC().t} UTC ?`, 'Oui, enregistrer maintenant', () => { close(); go(); });
}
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
    <div class="acts"><button type="button" data-expx="${w.mon}">Ouvrir le PDF</button>${isChef() ? `<button type="button" class="${w.sent ? 'ghost' : 'pri'}" data-exps="${w.mon}">${w.sent ? 'Annuler l\'envoi' : 'Marquer envoyé'}</button>` : ''}</div></div>`;
  return `<div class="top"><h1>Envois aux subdivisions</h1></div>
  <div class="box"><h2>PV de la semaine</h2><p class="note">Chaque lundi, le PV de la semaine précédente part en PDF à la subdivision (résumé, puis le PV de chaque jour). Le contrôleur du lundi peut aussi l'envoyer depuis le PV du jour.</p>
  <div class="expl">${late.length ? late.map(line).join('') : '<p class="expok">✓ Tout est envoyé</p>'}</div>
  ${done.length ? `<details class="expd"><summary>Déjà envoyés <span class="note">${done.length} sur les ${ws.length} dernières semaines</span></summary><div class="expl">${done.map(line).join('')}</div></details>` : ''}</div>
  ${licAll() ? rapportsHTML() : ''}
`;
}
document.addEventListener('click', e => {
  const x = e.target.closest('[data-expx]'); if (x) { exportWeekPdf(x.dataset.expx); return; }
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
// =====================================================================
// DÉCOR : fond radar centré sur le terrain, îles de la Société (décoratif, aucune donnée réelle)
// =====================================================================
// position du terrain dans le repère de iles.js ; un terrain sans position garde un fond uni
const FOND_POS = { NTTB: [211, 97], NTTR: [301, 189], NTTM: [839, 442], DEMO: [211, 97] };
(() => {
  document.body.classList.add('nd');
  const p = FOND_POS[SITE.code], I = window.ILES; if (!p || !I || document.getElementById('fond')) return;
  const f = document.createElement('div'); f.id = 'fond'; f.setAttribute('aria-hidden', 'true');
  const [x, y] = p, me = I[SITE.code === 'DEMO' ? 'NTTB' : SITE.code] || '';
  f.innerHTML = `<div class="fd-c"><svg viewBox="0 0 1064 594">${[200, 150, 100, 50, 25].map(r => `<circle class="fd-r" cx="${x}" cy="${y}" r="${r * 5.5}"/>`).join('')}</svg>
    <div class="fd-b" style="left:${x / 10.64}%;top:${y / 5.94}%"></div>
    <svg viewBox="0 0 1064 594"><path class="fd-h" d="${I.d}" stroke-width="26"/><path class="fd-h" d="${I.d}" stroke-width="12"/><path class="fd-i" d="${I.d}"/><path class="fd-m" d="${me}"/><circle class="fd-p" cx="${x}" cy="${y}" r="4.5"/></svg></div>`;
  document.body.prepend(f);
})();
// =====================================================================
// PV DE LA SEMAINE EN PDF (remplace l'Excel du lundi) : page 1 = résumé pour la subdivision, puis le PV de chaque jour
// fenêtre prête à imprimer : « Enregistrer en PDF »
// =====================================================================
const PVH_CSS = `@page{size:A4;margin:12mm}*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
html,body{width:100%;overflow:hidden}body{font:10.5pt/1.35 Arial,"Liberation Sans",sans-serif;color:#1d2733;margin:0}
.pg{page-break-after:always;break-after:page}.pg:last-child{page-break-after:auto;break-after:auto}
.top{display:flex;justify-content:space-between;font-size:8.5pt;color:#555;border-bottom:1.5pt solid #1f3a5f;padding-bottom:5px}
h1{font-size:17pt;color:#1f3a5f;margin:12px 0 2px}.sub{color:#555;font-size:9.5pt;margin-bottom:12px}
.week{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px;margin-bottom:14px}.day{min-width:0;overflow-wrap:anywhere;border:1px solid #d5dde8;border-radius:4px;min-height:80px;padding:5px}
.day h3{margin:0 0 5px;font-size:9.5pt;color:#1f3a5f}.day h3 span{font-weight:normal;color:#777}.day.calm{background:#f6f8fb}.day.calm i{font-size:8.5pt;color:#999}
.c{display:block;font-size:8pt;line-height:1.2;border-radius:3px;padding:3px 4px;margin-bottom:3px}.c.e{background:#e3f0f5;color:#174f63}.c.m{background:#fbe4e2;color:#8e1d16;font-weight:bold}.c.t{background:#f5eedb;color:#5e4500}
.grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:12px}.card{border:1px solid #d5dde8;border-radius:5px;padding:10px 12px;break-inside:avoid}
.card h2{margin:0 0 8px;font-size:11pt;display:flex;justify-content:space-between;align-items:baseline}.card h2 small{font-size:8.5pt;font-weight:normal;color:#666}
.med{border-color:#e6b4af;background:#fdf5f4;grid-column:1/3}.med h2{color:#8e1d16}.med .row{display:flex;gap:28px;margin-bottom:6px}.med .row div{font-size:8.5pt;color:#666}.med .row b{display:block;font-size:13pt;color:#1d2733}
.ext h2{color:#174f63}.tec h2{color:#5e4500}.ext .l{display:grid;grid-template-columns:58px 1fr auto;gap:2px 8px;font-size:9.5pt}.ext .l span:last-child{color:#666;text-align:right}
.tec p{margin:0 0 6px;font-size:9.5pt}.tec p b{color:#5e4500;margin-right:4px}.none{color:#888;font-style:italic;font-size:9.5pt}
.foot{font-size:8pt;color:#777;margin-top:10px}
.kpi{display:flex;gap:8px;margin-bottom:12px}.kpi div{flex:1;min-width:0;border:1px solid #d5dde8;border-radius:4px;padding:5px 9px;font-size:8.5pt;color:#555}.kpi b{display:block;font-size:15pt;color:#1d2733}.kpi small{color:#1f6f8b}.kpi .m b{color:#b3261e}
table{width:100%;border-collapse:collapse}td{padding:5px 6px;border-bottom:1px solid #e6eaf0;vertical-align:top}td.h{width:15%;white-space:nowrap;font-weight:bold}td.h small{font-weight:normal;color:#1f6f8b;display:block}
td.k{width:13%}td.k span{font-size:8pt;font-weight:bold;padding:1px 6px;border-radius:3px;background:#eef2f7;color:#1f3a5f;white-space:nowrap}
tr.insp td.k span,tr.ext td.k span{background:#e3f0f5;color:#174f63}tr.rel td.k span{background:#fdf0e3;color:#8a4b0f}tr.med td.k span{background:#fbe4e2;color:#8e1d16}
.d{color:#555;font-size:9pt;margin-top:2px}.ob{color:#1f3a5f;font-size:9pt;margin-top:2px;font-style:italic}tr.night td{background:#1f3a5f;color:#fff;font-weight:bold;font-size:9pt;padding:4px 8px}
h4{font-size:10.5pt;color:#1f3a5f;margin:14px 0 6px}.vcs{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:8px}.vc{display:flex;gap:10px;border:1px solid #d5dde8;border-radius:5px;padding:7px 10px;break-inside:avoid}
.tri{font-weight:bold;padding:2px 7px;border-radius:3px;height:fit-content;background:#e3ecf6}.vc em{color:#b3261e;font-style:normal;font-weight:bold;font-size:8pt}`;
// mots qui signalent une panne ou un défaut dans un commentaire d'inspection
const PVH_PANNE = /\b(HS|hors service|d[ée]faut|panne|cass[ée]|endommag|fissur|ne fonctionne|[àa] changer|[àa] remplacer|FOD|ampoule|grill[ée])/i;
const PVH_J = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'], PVH_JC = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
const pvhH = m => D(m);
// lignes du PV telles qu'affichées dans l'application (mêmes lignes, même ordre), avec libellé et détail séparés
function pvhLines(dt) {
  const k = date; date = dt; let html = ''; try { html = viewPV(); } finally { date = k; }
  const box = document.createElement('div'); box.innerHTML = html;
  box.querySelectorAll('.hbtn,.xbtns,.gesel,.xpill,button').forEach(n => n.remove()); box.querySelectorAll('br').forEach(n => n.replaceWith(' · '));
  const cl = t => String(t || '').replace(/↺\s*\d+/g, '').replace(/\s+/g, ' ').trim(), out = [];
  box.querySelectorAll('.tl > .ti, .tl > .tlnight').forEach(n => {
    if (n.classList.contains('tlnight')) return out.push({ night: cl(n.textContent) });
    const tt = n.querySelector('.tt'), lb = n.querySelector('.lb'), det = n.querySelector('.det'), ob = n.querySelector('textarea.tob');
    let time = cl(tt && tt.textContent), iso = ''; { const m = time.match(/^(.+?)\s*\(iso ([^)]+)\)/); if (m) { time = m[1]; iso = m[2]; } } if (time === '—') time = '';
    let d = cl(det && det.textContent); if (/oucher/.test(d)) d = d.split('·').map(s => s.trim()).filter(s => !/oucher/.test(s)).join(' · ');
    if (/^À faire$/.test(d)) d = 'non renseignée'; if (/^À compléter/.test(d)) d = d.replace(/^À compléter :/, 'non renseigné :').split(' · ')[0];
    out.push({ time, iso, label: cl(lb && lb.textContent).replace(/ à faire$/, ' : non fait'), det: d, obs: ob ? (ob.value || ob.textContent || '').trim() : '', kind: [...n.classList].find(c => c.startsWith('k-')) || '', hasx: n.classList.contains('hasx') });
  });
  return out;
}
// ce qui intéresse la subdivision pour un jour : extensions / ouvertures anticipées, MEDEVAC, faits techniques (sans la routine)
function pvhFaits(dt) {
  const r = C(dt), d = S.days[dt] || {}, ext = [], meds = [], tec = [];
  if (!r.empty && r.mainExt && r.closeInitial > r.tdsEnd) ext.push({ dt, a: r.tdsEnd, b: r.closeInitial, vol: r.mainExt.vol || '?', what: 'Extension' });
  if (!r.empty && r.mainOuv && r.openReal < r.tdsStart) ext.push({ dt, a: r.openReal, b: r.tdsStart, vol: r.mainOuv.vol || '?', what: 'Ouverture anticipée' });
  for (const m of r.meds || []) meds.push({ dt, ind: m.ind || '?', bria: m.briaMin, tot: m.totMin, fin: m.totMin != null ? m.totMin + 15 : null, ctrl: m.ctrl || '' });
  const seen = {};
  for (const e of d.events || []) { if (!e.text || sinceRoutine(e.text) || /^\s*(appel du bria|infos? à|tot\b)/i.test(e.text)) continue;
    const k = e.time || ''; if (seen[k] && seen[k].text.length >= e.text.length) continue; seen[k] = e; }
  for (const e of Object.values(seen)) tec.push({ dt, t: e.time || '', text: e.text.trim() });
  // panne ou défaut noté seulement dans le commentaire d'une inspection de piste (ex. « FAE 11 toujours en défaut », « 1 PAPI 11 HS »)
  for (const [k, lab] of [['im', 'Inspection du matin'], ['ia', 'Inspection de l\'après-midi']]) { const i = (d.insp || {})[k], c = String((i && i.comment) || '').trim();
    if (c && PVH_PANNE.test(c)) tec.push({ dt, t: i.time || '', text: `${lab} : ${c}`, chip: c }); }
  tec.sort((a, b) => a.t.localeCompare(b.t));
  return { ext, meds, tec };
}
function pvhResume(days, num) {
  const F2 = dt => `${PVH_JC[days.indexOf(dt)]} ${+dt.slice(8)}`, all = days.map(pvhFaits);
  const ext = all.flatMap(x => x.ext), meds = all.flatMap(x => x.meds), tec = all.flatMap(x => x.tec), totExt = ext.reduce((t, x) => t + (x.b - x.a), 0);
  const cases = days.map((dt, i) => { const f = all[i], chips = [...f.tec.map(t => { const x = t.chip || t.text; return `<span class="c t">${esc(t.t ? t.t + ' ' : '')}${esc(x.slice(0, 28))}${x.length > 28 ? '…' : ''}</span>`; }),
    ...f.ext.map(x => `<span class="c e">${esc(x.what)} ${esc(x.vol)}</span>`), ...f.meds.map(m => `<span class="c m">MEDEVAC ${esc(m.ind)}</span>`)];
    return `<div class="day${chips.length ? '' : ' calm'}"><h3>${PVH_JC[i]} <span>${+dt.slice(8)}</span></h3>${chips.join('') || '<i>RAS</i>'}</div>`; }).join('');
  const medH = meds.map(m => `<div class="card med"><h2>MEDEVAC hors horaires ATS · ${esc(m.ind)} <small>${PVH_J[days.indexOf(m.dt)].toLowerCase()} ${+m.dt.slice(8)}</small></h2>
    <div class="row"><div>Appel BRIA<b>${F(m.bria)}</b></div><div>Décollage<b>${m.tot != null ? F(m.tot) : '—'}</b></div><div>Ouverture<b>${F(m.bria)} – ${m.fin != null ? F(m.fin) : 'en cours'}</b></div>${m.ctrl ? `<div>Contrôleur rappelé<b>${esc(m.ctrl)}</b></div>` : ''}</div></div>`).join('');
  return `<section class="pg"><div class="top"><b>Service de la Navigation Aérienne PF · DCA_${esc(SITE.code)}</b><span>${esc(num)} · Page 1</span></div>
    <h1>Semaine ${weekNo(days[0])}</h1><div class="sub">Du ${longDate(days[0])} au ${longDate(days[6])} · heures locales · extensions, MEDEVAC et faits techniques</div>
    <div class="week">${cases}</div>
    <div class="grid">${medH}
      <div class="card ext"><h2>Extensions horaires <small>${ext.length ? ext.length + ' · ' + pvhH(totExt) + ' au total' : ''}</small></h2>${ext.length ? `<div class="l">${ext.map(x => `<b>${F2(x.dt)}</b><span>${F(x.a)} – ${F(x.b)} · ${x.what === 'Extension' ? '' : x.what + ' · '}${esc(x.vol)}</span><span>${pvhH(x.b - x.a)}</span>`).join('')}</div>` : '<p class="none">Aucune extension cette semaine.</p>'}</div>
      <div class="card tec"><h2>Faits techniques <small>${tec.length || ''}</small></h2>${tec.length ? tec.map(t => `<p><b>${F2(t.dt)}${t.t ? ' · ' + esc(t.t) : ''}</b>${esc(t.text)}</p>`).join('') : '<p class="none">Rien à signaler.</p>'}</div>
    </div><div class="foot">Non repris : état de piste (RCC / RWYCC), bonbonnes, fermetures ATS simples. Le détail complet suit, une page par jour.</div></section>`;
}
function pvhJour(dt, i, num) {
  const r = C(dt), L = pvhLines(dt), TAG = { 'k-prise': ['srv', 'Service'], 'k-fin': ['srv', 'Service'], 'k-insp': ['insp', 'Piste'], 'k-rel': ['rel', 'Relève'], 'k-med': ['med', 'MEDEVAC'], 'k-medfin': ['med', 'MEDEVAC'], 'k-lundi': ['insp', 'Lundi'] };
  const rows = L.map(l => { if (l.night) return `<tr class="night"><td colspan="3">${esc(l.night)}</td></tr>`;
    let [c, t] = TAG[l.kind] || ['ev', 'Événement']; if (l.hasx) [c, t] = ['ext', 'Extension'];
    return `<tr class="${c}"><td class="h">${esc(l.time)}${l.iso ? `<small>iso ${esc(l.iso)}</small>` : ''}</td><td class="k"><span>${t}</span></td><td><b>${esc(l.label)}</b>${l.det ? `<div class="d">${esc(l.det)}</div>` : ''}${l.obs ? `<div class="ob">Observation : ${esc(l.obs)}</div>` : ''}</td></tr>`; }).join('');
  const kpi = r.empty ? '<p class="none">Pas de TdS saisi pour ce jour.</p>' : `<div class="kpi"><div>Ouverture ATS<b>${F(r.openReal)}</b>${r.mainOuv && r.openReal < r.tdsStart ? `<small>anticipée, prévue ${F(r.tdsStart)}</small>` : ''}</div><div>Fermeture prévue<b>${F(r.tdsEnd)}</b></div>${r.closeInitial > r.tdsEnd ? `<div>Après extension<b>${F(r.closeInitial)}</b><small>${esc((r.mainExt || {}).vol || '')}, +${r.closeInitial - r.tdsEnd} min</small></div>` : ''}${(r.medOrdered || []).length ? `<div class="m">Fermeture finale (MEDEVAC)<b>${r.medPending ? 'en cours' : F(r.closeFinal)}</b></div>` : ''}</div>`;
  const vac = (r.vac || []).map(v => `<div class="vc"><span class="tri" style="background:${color(v.tri)}">${esc(v.tri)}</span><div><b>${pvhH(v.effective)}</b> de travail effectif<div class="d">${v.work.filter(w => w.e != null).map(w => `${F(w.s)}–${F(w.e)}${w.kind === 'med' ? ' <em>MEDEVAC</em>' : ''}`).join(' · ')}</div></div></div>`).join('');
  return `<section class="pg"><div class="top"><b>Service de la Navigation Aérienne PF · DCA_${esc(SITE.code)}</b><span>${esc(num)} · Page ${i + 2}</span></div>
    <h1>${esc(longDate(dt).replace(/^./, c => c.toUpperCase()))}</h1><div class="sub">Procès-verbal journalier · aérodrome de ${esc(SITE.nom || SITE.code)} · heures locales</div>
    ${kpi}<table>${rows || '<tr><td class="none">Aucune ligne au PV ce jour.</td></tr>'}</table>${vac ? `<h4>Contrôleurs</h4><div class="vcs">${vac}</div>` : ''}</section>`;
}
function exportWeekPdf(anyDate) {
  const mon = E.addDays(anyDate, -((new Date(anyDate + 'T12:00').getDay() + 6) % 7)), days = [0, 1, 2, 3, 4, 5, 6].map(k => E.addDays(mon, k));
  const num = `PV-${mon.slice(2, 4)}-${String(weekNo(mon)).padStart(3, '0')} DCA-${SITE.code}`;
  const name = `PV-${mon.slice(2, 4)}-${String(weekNo(mon)).padStart(2, '0')}_DCA_${SITE.code}_du_${mon.slice(8, 10)}${mon.slice(5, 7)}_au_${days[6].slice(8, 10)}${days[6].slice(5, 7)}${days[6].slice(0, 4)}`;
  const w = window.open('', '_blank'); if (!w) { toast('Fenêtre bloquée : autorise les fenêtres pour ce site'); return ''; }
  w.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${esc(name)}</title><style>${PVH_CSS}</style></head><body>${pvhResume(days, num)}${days.map((dt, i) => pvhJour(dt, i, num)).join('')}<script>setTimeout(()=>print(),400)<\/script></body></html>`);
  w.document.close(); return name + '.pdf';
}
window.exportWeekPdf = exportWeekPdf;
// =====================================================================
// ACTIVITÉ PARAPENTE (PV du jour) : parapentistes (liste partagée S.para, modifiable par tous, le chef est averti des ajouts),
// nombre de voiles, début, fin ; numéros visibles sur la ligne du PV ; alerte 30 min avant le coucher du soleil si une activité est encore en cours
// Les noms et numéros sont dans la base (S.para, day().para), jamais dans le code.
// =====================================================================
S.para ||= [];
const paraNorm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const paraTel = p => (p.tels || []).join(' ou ');
// coucher du soleil (minute locale) à l'aérodrome, calcul astronomique standard
function sunsetMin(iso) {
  const lat = SITE.lat != null ? SITE.lat : -16.4444, lon = SITE.lon != null ? SITE.lon : -151.7514, d = new Date(iso + 'T12:00:00Z');
  const n = Math.round((d - Date.UTC(d.getUTCFullYear(), 0, 1)) / 864e5) + 1, g = 2 * Math.PI / 365 * (n - 1), r = Math.PI / 180;
  const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const dec = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const ha = Math.acos(Math.cos(90.833 * r) / (Math.cos(lat * r) * Math.cos(dec)) - Math.tan(lat * r) * Math.tan(dec)) / r;
  return Math.round(((720 - 4 * (lon - ha) - eq + SITE.utcOff * 60) % 1440 + 1440) % 1440);
}
const paraWho = a => (a.who || []).map(w => `${w.nom}${w.tel ? ' ' + w.tel : ''}`).join(', ');
const paraLabel = a => `${(a.who || []).map(w => w.nom).join(', ') || 'Parapente'} · ${a.voiles || '?'} voile${+a.voiles > 1 ? 's' : ''} · ${a.deb || '?'} – ${a.fin || 'en cours'}`;
// alerte : activité sans heure de fin, aujourd'hui, à partir de 30 min avant le coucher du soleil
function paraAlert() {
  if (date !== todayISO()) return '';
  const open = (day().para || []).filter(a => !a.fin); if (!open.length) return '';
  const cs = sunsetMin(date), now = P(nowHM()); if (now == null || now < cs - 30) return '';
  const fja = cs + 30;
  return open.map(a => `<div class="pvalert para" role="alert"><div class="pva-i" aria-hidden="true">!</div><div class="pva-c"><b>Parapente toujours en cours</b>
    <p>Coucher du soleil ${F(cs)}, fin du jour aéronautique ${F(fja)}${now < fja ? ` (dans ${fja - now} min)` : ' : dépassée'}. ${esc(paraWho(a))}</p>
    <div class="pva-b"><button type="button" class="pri" data-paraend="${a.id}">Noter la fin</button><button type="button" data-para="${a.id}">Ouvrir</button></div></div></div>`).join('');
}
function editPara(id) {
  if (locked()) return;
  const d = day(), a = id ? (d.para || []).find(x => x.id === id) : null;
  let sel = a ? (a.who || []).map(w => Object.assign({}, w)) : [];
  modal(a ? 'Modifier l\'activité parapente' : 'Activité parapente', `
    <div><label for="pa_q">Parapentistes</label><div class="pa-box"><span id="pa_sel"></span><input id="pa_q" autocomplete="off" placeholder="Tape un nom…" aria-describedby="pa_hint"></div>
    <div id="pa_sug" class="pa-sug" role="listbox"></div><div class="note" id="pa_hint">Tape les premières lettres : ORCA propose les parapentistes avec leur numéro.</div></div>
    <div class="fg"><div><label for="pa_v">Nombre de voiles</label><input id="pa_v" name="voiles" type="number" min="1" max="99" inputmode="numeric" value="${esc(a ? a.voiles : '1')}" required></div>
    ${timeField('deb', 'Début LT', a ? a.deb : nowHM(), true)}${timeField('fin', 'Fin LT', a ? a.fin : '', false)}</div>
    <p class="note">La fin peut se remplir plus tard. Zone de vol : celle de l'AIP, rien à saisir.</p>`, f => {
      if (!sel.length) { toast('Choisis au moins un parapentiste'); return false; }
      const o = { id: a ? a.id : uid(), who: sel, voiles: String(f.voiles || '1'), deb: f.deb || '', fin: f.fin || '', by: a ? a.by : S.user };
      (d.para ||= []); const i = d.para.findIndex(x => x.id === o.id); const before = i >= 0 ? paraLabel(d.para[i]) : '';
      if (i >= 0) d.para[i] = o; else d.para.push(o);
      log(d, 'para:' + o.id, a ? 'Modification' : 'Activité parapente', before, paraLabel(o)); save(); render();
    }, a ? `<button type="button" class="danger" data-paradel="${a.id}">Supprimer</button>` : '');
  const box = document.getElementById('pa_sel'), q = document.getElementById('pa_q'), sug = document.getElementById('pa_sug');
  const drawSel = () => { box.innerHTML = sel.map((w, k) => `<span class="pa-chip">${esc(w.nom)}${w.tel ? ` <small>${esc(w.tel)}</small>` : ''}<button type="button" aria-label="Retirer ${esc(w.nom)}" data-pax="${k}">×</button></span>`).join(''); };
  const drawSug = () => { const t = paraNorm(q.value); if (!t) { sug.innerHTML = ''; return; }
    const L = S.para.filter(p => paraNorm(p.nom).includes(t) && !sel.some(w => paraNorm(w.nom) === paraNorm(p.nom))).sort((x, y) => paraNorm(x.nom).indexOf(t) - paraNorm(y.nom).indexOf(t) || x.nom.localeCompare(y.nom)).slice(0, 6);
    const exact = S.para.some(p => paraNorm(p.nom) === t);
    sug.innerHTML = L.map(p => `<button type="button" role="option" data-pap="${esc(p.id)}"><b>${esc(p.nom)}</b><small>${esc(paraTel(p))}</small></button>`).join('')
      + (exact || (L.length && t.length < 4) ? '' : `<div class="pa-new"><span>Nouveau : <b>${esc(q.value.trim())}</b></span><input id="pa_tel" type="tel" inputmode="tel" placeholder="Numéro (facultatif)"><button type="button" data-panew>Ajouter à la liste</button></div>`); };
  drawSel(); q.addEventListener('input', drawSug);
  q.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); const b = sug.querySelector('[data-pap]'); if (b) b.click(); } });
  document.getElementById('ov').addEventListener('click', e => {
    const p = e.target.closest('[data-pap]'); if (p) { const x = S.para.find(y => y.id === p.dataset.pap); if (x) sel.push({ nom: x.nom, tel: paraTel(x) }); q.value = ''; drawSel(); drawSug(); q.focus(); return; }
    const rm = e.target.closest('[data-pax]'); if (rm) { sel.splice(+rm.dataset.pax, 1); drawSel(); drawSug(); return; }
    if (e.target.closest('[data-panew]')) { const nom = q.value.trim().replace(/\s+/g, ' ').slice(0, 40), tel = ((document.getElementById('pa_tel') || {}).value || '').trim().slice(0, 40);
      if (!nom) return; const np = { id: uid(), nom, tels: tel ? [tel] : [], by: S.user, at: stamp() }; S.para.push(np);
      if (!isChef() && typeof notify === 'function') notify('chef', `${S.user} a ajouté un parapentiste : ${nom}${tel ? ' (' + tel + ')' : ''}`, 'pv');
      sel.push({ nom, tel }); q.value = ''; save(); drawSel(); drawSug(); q.focus(); }
  });
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-a="newpara"]'); if (b) return editPara();
  const o = e.target.closest('[data-para]'); if (o) return editPara(o.dataset.para);
  const en = e.target.closest('[data-paraend]'); if (en) { const d = day(), a = (d.para || []).find(x => x.id === en.dataset.paraend); if (!a) return; const before = paraLabel(a); a.fin = nowHM(); log(d, 'para:' + a.id, 'Fin', before, paraLabel(a)); save(); render(); toast('Fin notée à ' + a.fin); return; }
  const del = e.target.closest('[data-paradel]'); if (del) return ask('Supprimer cette activité parapente ?', 'Elle disparaît du PV du jour.', 'Supprimer', () => { const d = day(), a = (d.para || []).find(x => x.id === del.dataset.paradel); d.para = (d.para || []).filter(x => x.id !== del.dataset.paradel); if (a) log(d, 'para:' + a.id, 'Suppression', paraLabel(a), ''); close(); save(); render(); });
});
}

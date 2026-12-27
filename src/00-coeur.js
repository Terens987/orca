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


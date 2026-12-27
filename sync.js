/* ORCA — connexion, stockage hors ligne et synchronisation avec la base Supabase.
   Principe : l'appli travaille toujours sur ses données locales (navigateur). Dès qu'il y a du réseau,
   les modifications locales sont envoyées et celles des collègues récupérées. Rien n'est perdu hors ligne. */
(function () {
  const CFG = window.ORCA_CFG;
  const LS = { auth: 'orca.auth', prof: 'orca.profile', shadow: 'orca.shadow', last: 'orca.lastPull', log: 'orca.synclog', state: 'cabb.v1', owner: 'orca.owner' };
  const LOCAL_ONLY = new Set(['v', 'user', 'role', 'undo', 'seenSince', 'licSeen']);
  const REFS = { 'ref:tds': 'TDS_DATA', 'ref:pvhist': 'PVHIST', 'ref:hhist': 'HHIST', 'ref:hdntpl': 'HDN_TPL', 'ref:fixes': 'REF_FIX', 'ref:statshist': 'STATS_HIST' };
  const jget = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } };
  const jset = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const canon = v => JSON.stringify(v, (k, x) => x && typeof x === 'object' && !Array.isArray(x) ? Object.keys(x).sort().reduce((o, key) => (o[key] = x[key], o), {}) : x);
  const hash = s => { let h1 = 0x811c9dc5, h2 = 0x1000193; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 16777619); h2 = Math.imul(h2 ^ c, 2246822507); } return (h1 >>> 0).toString(36) + (h2 >>> 0).toString(36) + s.length.toString(36); };

  // ---------- stockage des grosses données de référence (IndexedDB)
  const idb = () => new Promise((res, rej) => { const r = indexedDB.open('orca', 2); r.onupgradeneeded = () => { for (const n of ['refs', 'base']) if (!r.result.objectStoreNames.contains(n)) r.result.createObjectStore(n); }; r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  // « base » = dernière version commune avec le serveur, pour fusionner les modifications faites en même temps
  const basePut = async (k, v) => { try { const db = await idb(); await new Promise(res => { const t = db.transaction('base', 'readwrite'); v == null ? t.objectStore('base').delete(k) : t.objectStore('base').put(v, k); t.oncomplete = res; t.onerror = res; }); } catch (e) { } };
  const baseGet = async k => { try { const db = await idb(); return await new Promise(res => { const q = db.transaction('base').objectStore('base').get(k); q.onsuccess = () => res(q.result); q.onerror = () => res(undefined); }); } catch (e) { return undefined; } };
  // fusion à trois voies : ce que j'ai changé + ce que le collègue a changé ; en cas de conflit sur une même valeur, la mienne
  const same = (a, b) => canon(a) === canon(b);
  const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
  const byId = a => Array.isArray(a) && a.length && a.every(x => isObj(x) && x.id != null);
  let CONF = null;   // conflits relevés pendant une fusion : même valeur changée différemment des deux côtés
  function merge3(b, l, r, path = []) {
    if (same(l, r)) return l; if (b !== undefined && same(l, b)) return r; if (b !== undefined && same(r, b)) return l;
    if (l === undefined) return r; if (r === undefined) return l;
    if (isObj(l) && isObj(r)) {
      const bb = isObj(b) ? b : {}, out = {};
      for (const k of new Set([...Object.keys(r), ...Object.keys(l)])) {
        const inL = k in l, inR = k in r, inB = k in bb;
        if (!inL && inB && inR && same(r[k], bb[k])) continue;        // supprimé chez moi
        if (!inR && inB && inL && same(l[k], bb[k])) continue;        // supprimé chez le collègue
        out[k] = merge3(inB ? bb[k] : undefined, inL ? l[k] : undefined, inR ? r[k] : undefined, path.concat(k));
      }
      return out;
    }
    if (Array.isArray(l) && Array.isArray(r) && (byId(l) || byId(r)) && l.concat(r).every(x => isObj(x) && x.id != null)) {
      const bm = new Map((Array.isArray(b) ? b : []).filter(x => isObj(x)).map(x => [x.id, x])), lm = new Map(l.map(x => [x.id, x])), rm = new Map(r.map(x => [x.id, x])), out = [];
      for (const id of [...new Set([...r.map(x => x.id), ...l.map(x => x.id)])]) {
        const inL = lm.has(id), inR = rm.has(id), inB = bm.has(id);
        if (!inL && inB && inR && same(rm.get(id), bm.get(id))) continue;
        if (!inR && inB && inL && same(lm.get(id), bm.get(id))) continue;
        out.push(merge3(bm.get(id), lm.get(id), rm.get(id), path.concat({ id })));
      }
      return out;
    }
    if (Array.isArray(l) && Array.isArray(r) && Array.isArray(b)) {   // liste simple : ajouts et retraits des deux côtés
      const has = (a, x) => a.some(y => same(y, x)), out = r.filter(x => has(l, x) || !has(b, x));
      for (const x of l) if (!has(b, x) && !has(out, x)) out.push(x);
      return out;
    }
    if (CONF && (l === null || typeof l !== 'object') && (r === null || typeof r !== 'object')) CONF.push({ path, mine: l, theirs: r });
    return l;
  }

  // ---------- conflits : une même valeur changée différemment par deux personnes. La mienne est gardée ; on montre les deux pour choisir.
  const FLAB = { hd: 'heure de départ', ha: "heure d'arrivée", from: 'provenance', to: 'destination', reg: 'immatriculation', cs: 'n° de vol', d: 'date', sens: 'type de mouvement', poste: 'poste', typ: "type d'avion", comp: 'exploitant', prev: 'prévu / réalisé', text: 'texte', time: 'heure' };
  const showV = v => v === undefined || v === null || v === '' ? '(vide)' : String(v);
  const at = (o, path) => { for (const p of path) { if (o == null) return undefined; o = typeof p === 'object' ? (Array.isArray(o) ? o.find(x => x && x.id === p.id) : undefined) : o[p]; } return o; };
  function confLabel(k, c, data) {
    const last = c.path[c.path.length - 1], fld = FLAB[last] || String(last);
    if (k.startsWith('vols:')) { const v = at(data, c.path.slice(0, -1)) || {}; return `Vol ${esc(v.cs || v.reg || '')}${v.reg && v.cs !== v.reg ? ' (' + esc(v.reg) + ')' : ''} du ${esc(k.slice(5).split('-').reverse().join('/'))} · ${esc(fld)}`; }
    if (k.startsWith('day:')) return `PV du ${esc(k.slice(4).split('-').reverse().join('/'))} · ${esc(c.path.filter(p => typeof p !== 'object').join(' › '))}`;
    return `${esc(k.replace(/^k:/, ''))} · ${esc(c.path.filter(p => typeof p !== 'object').join(' › '))}`;
  }
  function keepTheirs(k, path, v) {
    const S = window.CABB && window.CABB.S; if (!S) return; const enc = encode(S), data = JSON.parse(JSON.stringify(enc[k] === undefined ? null : enc[k])); if (data == null) return;
    const parent = at(data, path.slice(0, -1)), last = path[path.length - 1]; if (parent == null || typeof parent !== 'object') return;
    if (v === undefined) delete parent[last]; else parent[last] = v;
    decodeInto(S, k, data, false); window.CABB.replace(S); schedule();
  }
  function showConflicts(list) {
    const S = window.CABB && window.CABB.S, enc = S ? encode(S) : {}, rows = [];
    list.forEach(x => x.list.forEach(c => rows.push({ k: x.k, by: x.by || 'un collègue', c })));
    window.__orcaConf = rows;
    if (typeof window.orcaModal !== 'function') return toast(`Modifié en même temps par ${rows[0].by} : ${rows.length} valeur(s) différente(s), la tienne est gardée`, 8000);
    window.orcaModal('Modifié en même temps par un collègue', `<p class="note">Vous avez changé la même valeur différemment. ORCA a gardé la tienne : choisis celle qui est juste.</p>
      <div class="confl">${rows.map((r, i) => `<div class="confr" id="confr${i}"><p><b>${confLabel(r.k, r.c, enc[r.k])}</b></p><div class="confb"><button type="button" class="pri" data-confok="${i}">Garder la mienne : ${esc(showV(r.c.mine))}</button><button type="button" data-confth="${i}">Prendre celle de ${esc(r.by)} : ${esc(showV(r.c.theirs))}</button></div></div>`).join('')}</div>`, null, '', '');
  }
  document.addEventListener('click', e => { const a = e.target.closest('[data-confok],[data-confth]'); if (!a || !window.__orcaConf) return;
    const i = +(a.dataset.confok ?? a.dataset.confth), r = window.__orcaConf[i]; if (!r) return;
    if (a.dataset.confth != null) keepTheirs(r.k, r.c.path, r.c.theirs);
    const el = document.getElementById('confr' + i); if (el) el.innerHTML = `<p class="note">✓ ${confLabel(r.k, r.c, encode(window.CABB.S)[r.k])} : ${esc(showV(a.dataset.confth != null ? r.c.theirs : r.c.mine))} retenu</p>`;
    window.__orcaConf[i] = null; if (window.__orcaConf.every(x => !x)) { window.__orcaConf = null; const x = document.querySelector('#dlg [data-x]'); if (x) setTimeout(() => x.click(), 600); } });

  // ---------- qui est en ligne : chaque appareil actif se signale toutes les minutes ; on affiche les collègues du même aérodrome vus depuis moins de 2 min
  let onl = [];
  const pageName = () => { const h = location.hash || '#'; const a = document.querySelector(`.side a[href="${h}"]`); return (a ? a.textContent : h.slice(1)).replace(/\s+/g, ' ').trim().slice(0, 40); };
  async function presence() {
    if (!auth || !profile || document.visibilityState !== 'visible' || !navigator.onLine) return;
    try { await api('/rest/v1/rpc/touch_presence', { method: 'POST', body: JSON.stringify({ p_page: pageName() }) });
      const since = new Date(Date.now() - 120000).toISOString(), r = await api(`/rest/v1/presence?select=tri,page,seen_at&seen_at=gt.${encodeURIComponent(since)}&order=tri.asc`);
      if (r.ok) { onl = await r.json(); paintOnline(); } } catch (e) { }
  }
  function paintOnline() {
    let el = document.getElementById('orca-online'); const pill = document.getElementById('orca-pill');
    if (!el) { el = document.createElement('div'); el.id = 'orca-online'; document.body.append(el); }
    const me = profile && profile.tri, l = onl.filter(x => x.tri);
    if (!l.length || !pill) { el.hidden = true; return; } el.hidden = false;
    el.innerHTML = '<b>En ligne :</b>' + l.map(x => `<span><i></i><b>${esc(x.tri)}</b><small>· ${x.tri === me ? 'toi' : esc(x.page || '')}</small></span>`).join('');
    const r = pill.getBoundingClientRect(); el.style.right = (innerWidth - r.left + 8) + 'px'; el.style.bottom = (innerHeight - r.bottom) + 'px'; el.style.height = r.height + 'px';
  }
  window.addEventListener('hashchange', () => setTimeout(presence, 300)); window.addEventListener('resize', paintOnline);
  const refPut = async (k, v) => { const db = await idb(); return new Promise(res => { const t = db.transaction('refs', 'readwrite'); v == null ? t.objectStore('refs').delete(k) : t.objectStore('refs').put(v, k); t.oncomplete = res; t.onerror = res; }); };
  const refAll = async () => { const db = await idb(); return new Promise(res => { const out = {}, t = db.transaction('refs'), s = t.objectStore('refs'), c = s.openCursor(); c.onsuccess = () => { const x = c.result; if (x) { out[x.key] = x.value; x.continue(); } else res(out); }; c.onerror = () => res(out); }); };

  // ---------- API Supabase (REST, sans bibliothèque : fonctionne hors ligne une fois l'appli en cache)
  let netDown = false, auth = jget(LS.auth, null), profile = jget(LS.prof, null);
  const online = () => navigator.onLine && !netDown;
  const H = (tok) => Object.assign({ apikey: CFG.key, 'Content-Type': 'application/json' }, tok ? { Authorization: 'Bearer ' + tok } : {});
  async function api(path, opt = {}) {
    if (auth && auth.expires_at && Date.now() / 1000 > auth.expires_at - 60) await refresh();
    const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), opt.timeout || 12000);
    let r;
    try { r = await fetch(CFG.url + path, Object.assign({}, opt, { signal: ctl.signal, headers: Object.assign(H(auth && auth.access_token), opt.headers || {}) })); netDown = false; }
    catch (e) { netDown = true; throw new Error('net'); } finally { clearTimeout(to); }
    if (r.status === 401 && auth && !opt._retry) { await refresh(); return api(path, Object.assign({}, opt, { _retry: true })); }
    return r;
  }
  function setAuth(a) { auth = a ? { access_token: a.access_token, refresh_token: a.refresh_token, expires_at: a.expires_at || Math.floor(Date.now() / 1000) + (a.expires_in || 3600), user: a.user ? { id: a.user.id, email: a.user.email } : (auth && auth.user) } : null; jset(LS.auth, auth); }
  async function refresh() {
    if (!auth || !auth.refresh_token) throw new Error('auth');
    const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 8000);
    let r; try { r = await fetch(CFG.url + '/auth/v1/token?grant_type=refresh_token', { method: 'POST', signal: ctl.signal, headers: H(), body: JSON.stringify({ refresh_token: auth.refresh_token }) }); } catch (e) { netDown = true; throw new Error('net'); } finally { clearTimeout(to); }
    if (r.status === 400 || r.status === 401) { logout(true); throw new Error('auth'); }
    if (!r.ok) throw new Error('net');
    setAuth(await r.json());
  }
  async function login(email, password) {
    const r = await fetch(CFG.url + '/auth/v1/token?grant_type=password', { method: 'POST', headers: H(), body: JSON.stringify({ email, password }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error_description || j.msg || j.message || 'Connexion impossible');
    setAuth(j);
  }
  async function signup(email, password) {
    const r = await fetch(CFG.url + '/auth/v1/signup', { method: 'POST', headers: H(), body: JSON.stringify({ email, password, options: { emailRedirectTo: location.origin + location.pathname } }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error_description || j.msg || j.message || 'Création impossible');
    if (j.access_token) setAuth(j);
    return j;
  }
  async function recover(email) {
    const r = await fetch(CFG.url + '/auth/v1/recover', { method: 'POST', headers: H(), body: JSON.stringify({ email, redirect_to: location.origin + location.pathname }) });
    if (!r.ok) throw new Error('Envoi impossible');
  }
  async function setPassword(password) {
    const r = await api('/auth/v1/user', { method: 'PUT', body: JSON.stringify({ password }) });
    if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.msg || j.message || 'Mot de passe refusé'); }
  }
  // efface tout ce qu'ORCA garde sur cet appareil : état, documents synchronisés, données de référence (sauf la préférence d'affichage du menu)
  const DATA_KEYS = () => [LS.shadow, LS.last, LS.state, LS.log, LS.owner, 'orca.hv2'];
  async function wipeData() {
    DATA_KEYS().forEach(k => { try { localStorage.removeItem(k); } catch (e) { } });
    try { const db = await idb(); await new Promise(res => { const t = db.transaction(['refs', 'base'], 'readwrite'); t.objectStore('refs').clear(); t.objectStore('base').clear(); t.oncomplete = res; t.onerror = res; t.onabort = res; }); db.close(); } catch (e) { }
  }
  async function leave() { clearTimeout(timer); logout(); await wipeData(); location.reload(); }
  // modifications d'une copie locale qui ne sont pas encore dans la base (l'appli n'est pas encore chargée)
  const unsentOf = S => { const enc = encode(S); let n = 0; for (const k in enc) { const h = hash(canon(enc[k])); if (h !== shadow[k] && shadow[k] !== 'refused:' + h) n++; } return n; };
  function logout(silent) {
    if (!silent && navigator.onLine && auth) fetch(CFG.url + '/auth/v1/logout', { method: 'POST', headers: H(auth.access_token) }).catch(() => { });
    auth = null; profile = null;
    [LS.auth, LS.prof].forEach(k => localStorage.removeItem(k));
  }
  async function loadProfile() {
    const r = await api(`/rest/v1/profiles?user_id=eq.${auth.user.id}&select=*`);
    if (!r.ok) throw new Error('net');
    const p = (await r.json())[0] || null;
    profile = p; jset(LS.prof, p); return p;
  }

  // ---------- découpage de l'état de l'appli en documents partagés
  function encode(S) {
    const out = {};
    for (const k of Object.keys(S)) {
      if (LOCAL_ONLY.has(k)) continue;
      const v = S[k];
      if (k === 'days') for (const dt in v || {}) out['day:' + dt] = v[dt];
      else if (k === 'hours') for (const dt in v || {}) out['hours:' + dt] = v[dt];
      else if (k === 'lic') for (const id in v || {}) out['lic:' + id] = v[id];
      else if (k === 'vols') for (const dt in v || {}) out['vols:' + dt] = v[dt];
      else if (k === 'roster') {
        out.roster = (v || []).map(r => { const c = Object.assign({}, r); delete c.mat; return c; });
        const m = {}; for (const r of v || []) if (r.mat) m[r.tri] = r.mat;
        if (Object.keys(m).length) out['priv:mat'] = m;
      } else out['k:' + k] = v;
    }
    return out;
  }
  function decodeInto(S, key, data, deleted) {
    const del = deleted || data === null || data === undefined;
    const sub = (field, id) => { S[field] ||= {}; if (del) delete S[field][id]; else S[field][id] = data; };
    if (key.startsWith('day:')) sub('days', key.slice(4));
    else if (key.startsWith('hours:')) sub('hours', key.slice(6));
    else if (key.startsWith('lic:')) sub('lic', key.slice(4));
    else if (key.startsWith('vols:')) sub('vols', key.slice(5));
    else if (key === 'roster') { const mats = {}; for (const r of S.roster || []) if (r.mat) mats[r.tri] = r.mat; S.roster = del ? [] : (data || []).map(r => mats[r.tri] ? Object.assign({}, r, { mat: mats[r.tri] }) : r); }
    else if (key === 'priv:mat') { for (const r of S.roster || []) { const m = !del && data ? data[r.tri] : null; if (m) r.mat = m; else delete r.mat; } }
    else if (key.startsWith('k:')) { if (del) delete S[key.slice(2)]; else S[key.slice(2)] = data; }
  }
  const LABEL = { roster: 'Équipe', 'priv:mat': 'Matricules', 'k:requests': 'Demandes de switch', 'k:props': 'Prévisions d\'absences', 'k:pubs': 'TdS publiés', 'k:docVer': 'Versions du TdS', 'k:mailTodo': 'Mails à envoyer', 'k:notifs': 'Notifications', 'k:sent': 'Envois mensuels', 'k:astOv': 'Astreintes', 'k:mig': 'Réglages internes', 'k:prevSt': 'Prévisions', 'k:prevAdds': 'Prévisions', 'k:evCat': 'Catégories d\'événements', 'k:lundi': 'Essais du lundi', 'k:comps': 'Compétences', 'k:agents': 'Agents', 'k:saisiTo': 'Saisie OLAFATCO' };
  const dmy = iso => iso.slice(8, 10) + '/' + iso.slice(5, 7);
  const label = k => k.startsWith('day:') ? 'PV du ' + dmy(k.slice(4)) : k.startsWith('hours:') ? 'Heures du ' + dmy(k.slice(6)) : k.startsWith('lic:') ? 'Licences ' + k.slice(4) : k.startsWith('vols:') ? 'Vols du ' + dmy(k.slice(5)) : LABEL[k] || k.replace(/^k:/, '');

  // ---------- synchronisation
  let pendingAccts = 0, forceReload = false, shadow = jget(LS.shadow, {}), lastPull = localStorage.getItem(LS.last) || '', busy = false, again = false, status = 'idle', lastErr = '', timer = null;
  const site = () => profile && profile.site;
  const getS = () => (window.CABB && window.CABB.S) || jget(LS.state, {});
  const pending = () => { const enc = encode(getS()); let n = 0; for (const k in enc) { const h = hash(canon(enc[k])); if (h !== shadow[k] && shadow[k] !== 'refused:' + h) n++; } for (const k in shadow) if (!(k in enc) && !k.startsWith('ref:') && shadow[k] !== 'x') n++; return n; };

  async function pull(S, full) {
    const got = [];
    let off = 0;
    for (;;) {
      const since = !full && lastPull ? `&updated_at=gt.${encodeURIComponent(new Date(Date.parse(lastPull) - 5000).toISOString())}` : '';
      const r = await api(`/rest/v1/docs?site=eq.${site()}${since}&select=key,data,deleted,updated_at,updated_tri,version&order=updated_at.asc&limit=500&offset=${off}`);
      if (!r.ok) throw new Error('pull ' + r.status);
      const rows = await r.json(); got.push(...rows); if (rows.length < 500) break; off += 500;
    }
    const enc = encode(S), recv = [], refs = [], conflicts = [];
    for (const row of got) {
      const h = row.deleted ? 'x' : hash(canon(row.data));
      if (row.key.startsWith('ref:')) { if (shadow[row.key] !== h) { await refPut(row.key, row.deleted ? null : row.data); shadow[row.key] = h; refs.push(row.key); } continue; }
      if (shadow[row.key] === h) continue;                           // déjà à jour
      const local = row.key in enc ? hash(canon(enc[row.key])) : 'x';
      if (local === h) { shadow[row.key] = h; continue; }
      const dirty = shadow[row.key] !== undefined ? local !== shadow[row.key] : false;
      if (dirty && !full) {   // modifié des deux côtés : on fusionne, puis la version fusionnée part au prochain envoi
        const mine = enc[row.key], b0 = await baseGet(row.key); CONF = []; const merged = row.deleted ? mine : mine === undefined ? row.data : merge3(b0, mine, row.data); const cf = CONF; CONF = null;
        if (cf.length) conflicts.push({ k: row.key, by: row.updated_tri, list: cf });
        if (merged !== undefined) decodeInto(S, row.key, merged, false);
        shadow[row.key] = h; basePut(row.key, row.deleted ? null : row.data);
        recv.push({ k: row.key, by: row.updated_tri, merged: true }); continue;
      }
      decodeInto(S, row.key, row.data, row.deleted); shadow[row.key] = h; basePut(row.key, row.deleted ? null : row.data);
      recv.push({ k: row.key, by: row.updated_tri });
    }
    for (const row of got) if (!lastPull || row.updated_at > lastPull) lastPull = row.updated_at;
    localStorage.setItem(LS.last, lastPull); jset(LS.shadow, shadow);
    return { recv, refs, conflicts };
  }
  async function push(S) {
    const enc = encode(S), rows = [];
    for (const k in enc) { const h = hash(canon(enc[k])); if (h !== shadow[k] && shadow[k] !== 'refused:' + h) rows.push({ k, h, row: { site: site(), key: k, data: enc[k], deleted: false } }); }
    const dels = []; for (const k in shadow) if (!(k in enc) && !k.startsWith('ref:') && shadow[k] !== 'x' && !String(shadow[k]).startsWith('refused:')) dels.push(k);
    // garde-fou : un appareil dont la mémoire locale a été vidée ne doit jamais effacer la base. Plus de 3 documents supprimés d'un coup
    // (journées de vols, PV, heures…) → rien n'est supprimé, la version de la base est remise sur l'appareil.
    const blocked = dels.length > 3 ? dels : [];
    for (const k of dels) if (!blocked.includes(k)) rows.push({ k, h: 'x', row: { site: site(), key: k, data: null, deleted: true } });
    const sent = [], refused = [];
    for (let i = 0; i < rows.length; i += 40) {
      const part = rows.slice(i, i + 40);
      const r = await api('/rest/v1/docs?on_conflict=site,key', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(part.map(x => x.row)) });
      if (r.ok) { part.forEach(x => { shadow[x.k] = x.h; sent.push(x.k); basePut(x.k, x.row.data); }); continue; }
      if (r.status === 401 || r.status === 403 || r.status === 400 || r.status === 409) {
        // un document refusé (droits) ne doit pas bloquer les autres : on réessaie un par un
        for (const x of part) {
          const r1 = await api('/rest/v1/docs?on_conflict=site,key', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify([x.row]) });
          if (r1.ok) { shadow[x.k] = x.h; sent.push(x.k); basePut(x.k, x.row.data); } else { refused.push(x.k); shadow[x.k] = 'refused:' + x.h; }
        }
      } else throw new Error('push ' + r.status);
    }
    jset(LS.shadow, shadow);
    return { sent, refused, blocked };
  }
  function addLog(e) { const l = jget(LS.log, []); l.unshift(e); jset(LS.log, l.slice(0, 30)); }
  function summary(list, max = 4) { const names = [...new Set(list.map(label))]; return names.slice(0, max).join(', ') + (names.length > max ? ` et ${names.length - max} autre${names.length - max > 1 ? 's' : ''}` : ''); }

  async function sync(manual) {
    if (!auth || !profile || profile.status !== 'active') return;
    if (!(window.CABB && window.CABB.S)) return;   // l'appli n'est pas encore chargée : jamais de synchro depuis une copie locale incomplète
    if (busy) { again = true; return; }
    if (!navigator.onLine) { status = 'offline'; paint(); if (manual) toast('Hors ligne : tes saisies sont gardées sur cet appareil et partiront dès le retour du réseau.'); return; }
    busy = true; status = 'sync'; paint();
    try {
      const S = getS();
      const before = JSON.stringify(S);
      const { recv, refs, conflicts } = await pull(S, false);
      const { sent, refused, blocked } = await push(S);
      if (blocked.length) { addLog({ t: new Date().toISOString(), s: 0, r: 0, txt: `suppression massive bloquée (${blocked.length} documents) : version de la base remise sur cet appareil` }); toast(`Protection : ${blocked.length} documents allaient être supprimés d'un coup depuis cet appareil. Rien n'a été supprimé, la version de la base est remise.`, 9000); }
      if (refused.length || blocked.length) {   // remet la version de la base pour ce qui a été refusé ou bloqué
        const back = refused.concat(blocked); const r = await api(`/rest/v1/docs?site=eq.${site()}&key=in.(${back.map(k => '"' + k.replace(/"/g, '') + '"').join(',')})&select=key,data,deleted`);
        if (r.ok) for (const row of await r.json()) { decodeInto(S, row.key, row.data, row.deleted); shadow[row.key] = row.deleted ? 'x' : hash(canon(row.data)); }
        jset(LS.shadow, shadow);
      }
      // l'appli calcule certaines choses au démarrage (TdS, équipe…) : si ces données changent, on recharge
      const structural = forceReload || recv.some(x => !/^(day|hours|lic|vols):/.test(x.k) && !/^k:(avions|usagers|volsMail)$/.test(x.k)) || refs.length;
      if (structural) {
        jset(LS.state, S);
        if (forceReload) { forceReload = false; return location.reload(); }   // après un import
        status = 'reload';   // données de structure reçues (équipe, TdS…) : affichées au prochain rechargement, proposé via la pastille
      }
      else if (JSON.stringify(S) !== before && window.CABB && window.CABB.replace) window.CABB.replace(S);
      if (status !== 'reload') status = 'ok'; lastErr = '';
      if (['chef', 'interim', 'admin'].includes(profile.role) && profile.site !== 'DEMO') {
        try { const r = await api('/rest/v1/profiles?status=eq.pending&select=email'); if (r.ok) { const n = (await r.json()).length; if (n > pendingAccts) toast(n + ' compte(s) à valider : pastille → Gérer les comptes', 5000, 'quiet'); pendingAccts = n; } } catch (e) { }
      }
      const t = new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
      const inc = recv.filter(x => !x.merged), conf = recv.filter(x => x.merged);
      if (sent.length || inc.length || refused.length || conf.length || refs.length) {
        const by = [...new Set(inc.map(x => x.by).filter(Boolean))];
        const parts = [];
        if (sent.length) parts.push(`envoyé : ${summary(sent)}`);
        if (inc.length) parts.push(`reçu${by.length ? ' de ' + by.join(', ') : ''} : ${summary(inc.map(x => x.k))}`);
        if (refs.length) parts.push('données de référence mises à jour');
        if (conf.length) parts.push(`modifié en même temps par un collègue, les deux versions ont été fusionnées : ${summary(conf.map(x => x.k))}`);
        if (refused.length) parts.push(`refusé (réservé au chef) : ${summary(refused)}`);
        addLog({ t: new Date().toISOString(), s: sent.length, r: inc.length, txt: parts.join(' · ') });
        const others = [...new Set(recv.map(x => x.by).filter(b => b && b !== profile.tri))];
        if (refused.length) toast('Refusé (réservé au chef) : ' + summary(refused), 6000);
        else if (conflicts.length) showConflicts(conflicts);
        else if (conf.length) toast('Fusionné avec les modifications de ' + (others.join(', ') || 'un collègue') + ' : ' + summary(conf.map(x => x.k)), 6000);
        else if (others.length && inc.length) toast('Reçu de ' + others.join(', ') + ' : ' + summary(inc.map(x => x.k)), 4000, 'quiet');
        if (refs.length && window.CABB) { status = 'reload'; }
      }
    } catch (e) {
      status = (!navigator.onLine || netDown || String(e && e.message) === 'net') ? 'offline' : 'err'; lastErr = String(e && e.message || e);
      if (lastErr === 'auth') status = 'auth';
    } finally { busy = false; paint(); if (again) { again = false; setTimeout(sync, 500); } }
  }
  const schedule = () => { clearTimeout(timer); timer = setTimeout(sync, 2500); paint(); };

  // ---------- interface : pastille d'état, panneau compte, écrans de connexion
  // écrit un document de référence (réservé aux chefs : la base refuse sinon) et le garde sur l'appareil
  async function putRef(key, data) {
    if (!key.startsWith('ref:')) throw new Error('clé');
    const r = await api('/rest/v1/docs?on_conflict=site,key', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify([{ site: site(), key, data, deleted: false }]) });
    if (!r.ok) throw new Error('refusé ' + r.status);
    await refPut(key, data); shadow[key] = hash(canon(data)); jset(LS.shadow, shadow);
    if (key.startsWith('ref:volsarch:')) (window.VOLS_ARCH ||= {})[key.slice(13)] = data;
    return true;
  }
  // document non reconnu à l'import : envoyé dans un espace privé (lisible seulement par le chef CA du site et l'administrateur)
  async function sendFile(f) {
    if (!online() || !site()) throw new Error('net');
    const clean = f.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9._-]+/g, '_').slice(-80), path = `${site()}/${Date.now()}-${clean}`;
    const r = await api('/storage/v1/object/docs-a-reconnaitre/' + path, { method: 'POST', timeout: 60000, headers: { 'Content-Type': f.type || 'application/octet-stream', 'x-upsert': 'false' }, body: f });
    if (!r.ok) throw new Error('refusé ' + r.status); return path;
  }
  async function getFile(path) {
    const r = await api('/storage/v1/object/docs-a-reconnaitre/' + path.split('/').map(encodeURIComponent).join('/'), { timeout: 60000 });
    if (!r.ok) throw new Error('refusé ' + r.status); return r.blob();
  }
  // sauvegarde complète du site, réimportable avec « Importer » (format d'amorçage)
  async function backup() {
    if (!online()) return toast('Pas de réseau : sauvegarde impossible pour l\'instant');
    toast('Préparation de la sauvegarde…'); const docs = {}; let off = 0;
    for (;;) { const r = await api(`/rest/v1/docs?site=eq.${site()}&deleted=eq.false&select=key,data&order=key.asc&limit=200&offset=${off}`); if (!r.ok) return toast('Sauvegarde refusée (' + r.status + ')');
      const rows = await r.json(); rows.forEach(x => docs[x.key] = x.data); if (rows.length < 200) break; off += 200; }
    const d = new Date(), stamp = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    const blob = new Blob([JSON.stringify({ orca: 'seed', site: site(), at: d.toISOString(), docs })], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `ORCA-sauvegarde-${site()}-${stamp}.json`; document.body.append(a); a.click(); a.remove();
    toast(Object.keys(docs).length + ' documents sauvegardés dans le fichier téléchargé');
  }
  function toast(msg, ms = 3500, kind) {
    let el = document.getElementById('orca-toast');
    if (!el) { el = document.createElement('div'); el.id = 'orca-toast'; document.body.append(el); }
    el.textContent = msg; el.classList.toggle('quiet', kind === 'quiet'); el.classList.add('on'); clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('on'), ms);
  }
  function splash(msg) {
    let el = document.getElementById('orca-splash');
    if (!msg) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement('div'); el.id = 'orca-splash'; el.innerHTML = '<img src="icon.svg" alt=""><span></span>'; document.body.append(el); }
    el.querySelector('span').textContent = msg;
  }
  function paint() {
    let bar = document.getElementById('orca-offbar');
    if (window.CABB && !online()) { if (!bar) { bar = document.createElement('div'); bar.id = 'orca-offbar'; document.body.prepend(bar); } const n = pending(); bar.textContent = 'Hors ligne · ORCA fonctionne normalement : tes saisies sont gardées sur cet ordinateur' + (n ? ` (${n} en attente)` : '') + ' et partiront au retour du réseau.'; }
    else if (bar) bar.remove();
    let el = document.getElementById('orca-pill');
    if (!el) { el = document.createElement('button'); el.id = 'orca-pill'; el.type = 'button'; el.onclick = panel; document.body.append(el); }
    const n = pending();
    const m = { idle: ['', 'Connecté'], ok: ['ok', n ? `${n} en attente` : 'Synchronisé'], sync: ['sync', 'Synchronisation…'], offline: ['off', n ? `Hors ligne · ${n} en attente` : 'Hors ligne'], err: ['err', 'Erreur de synchro'], auth: ['err', 'Reconnexion nécessaire'], reload: ['sync', 'Nouveautés reçues · toucher pour afficher'] }[online() ? status : 'offline'] || ['', ''];
    el.className = m[0]; el.innerHTML = `<i></i>${esc(m[1])}${pendingAccts ? ` <b class="orca-badge">${pendingAccts} compte${pendingAccts > 1 ? 's' : ''} à valider</b>` : ''}`;
  }
  function panel() {
    if (status === 'reload') return location.reload();
    const l = jget(LS.log, []);
    const o = document.createElement('div'); o.className = 'orca-ov';
    o.innerHTML = `<div class="orca-box"><h2>Compte et synchronisation <button type="button" data-ox>✕</button></h2>
      <p><b>${esc(profile && profile.tri || '')}</b> · ${esc(auth && auth.user && auth.user.email || '')}<br><span class="note">${esc({ ctrl: 'Contrôleur', chef: 'Chef CA', interim: 'Chef CA intérimaire', admin: 'Administrateur' }[profile && profile.role] || '')} · ${esc(profile && profile.site || '')}</span></p>
      <p class="note">${online() ? 'En ligne.' : 'Hors ligne : tout est gardé sur cet appareil et partira au retour du réseau.'} ${pending() ? pending() + ' modification(s) en attente d\'envoi.' : 'Tout est envoyé.'}${lastErr && status === 'err' ? '<br>Dernière erreur : ' + esc(lastErr) : ''}</p>
      <div class="orca-acts"><button type="button" data-osync class="pri">Synchroniser maintenant</button>${profile && ['chef', 'interim', 'admin'].includes(profile.role) ? `<button type="button" data-oaccts>Gérer les comptes${pendingAccts ? ' (' + pendingAccts + ' en attente)' : ''}</button>` : ''}${profile && ['chef', 'interim', 'admin'].includes(profile.role) ? '<button type="button" data-oimp>Importer (export ou fichier)</button><button type="button" data-obak>Télécharger une sauvegarde</button>' : ''}${profile && profile.site === 'DEMO' ? '' : '<button type="button" data-opw>Changer de mot de passe</button>'}<button type="button" data-oout>Se déconnecter</button></div>
      <h3>Dernières synchronisations</h3>${l.length ? `<ul class="orca-log">${l.map(x => `<li><span>${new Date(x.t).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span>${esc(x.txt)}</li>`).join('')}</ul>` : '<p class="note">Rien pour l\'instant.</p>'}</div>`;
    document.body.append(o);
    o.addEventListener('click', async e => {
      if (e.target === o || e.target.closest('[data-ox]')) return o.remove();
      if (e.target.closest('[data-osync]')) { o.remove(); return sync(true); }
      if (e.target.closest('[data-oaccts]')) { o.remove(); return accounts(); }
      if (e.target.closest('[data-opw]')) { o.remove(); return pwForm(); }
      if (e.target.closest('[data-oimp]')) { o.remove(); return importFile(); }
      if (e.target.closest('[data-obak]')) { o.remove(); return backup(); }
      if (e.target.closest('[data-oout]')) {
        const n = pending();
        if (n && !confirm(`${n} modification(s) ne sont pas encore envoyées et seront perdues sur cet appareil. Se déconnecter quand même ?`)) return;
        return leave();
      }
    });
  }
  function pwForm(recovery) {
    const o = document.createElement('div'); o.className = 'orca-ov';
    o.innerHTML = `<form class="orca-box"><h2>${recovery ? 'Choisir un nouveau mot de passe' : 'Changer de mot de passe'} ${recovery ? '' : '<button type="button" data-ox>✕</button>'}</h2><label>Nouveau mot de passe (8 caractères min.)<input type="password" name="p" minlength="8" required autocomplete="new-password"></label><p class="orca-err"></p><div class="orca-acts"><button class="pri">Enregistrer</button></div></form>`;
    document.body.append(o);
    o.addEventListener('click', e => { if (e.target.closest('[data-ox]')) o.remove(); });
    o.querySelector('form').onsubmit = async e => { e.preventDefault(); try { await setPassword(e.target.p.value); o.remove(); toast('Mot de passe enregistré'); if (recovery) location.replace(location.pathname); } catch (err) { o.querySelector('.orca-err').textContent = err.message; } };
  }
  // import administrateur : fichier d'amorçage (données de référence) ou export complet de l'ancien site
  function importFile() {
    const o = document.createElement('div'); o.className = 'orca-ov';
    o.innerHTML = `<div class="orca-box"><h2>Importer dans ORCA <button type="button" data-ox>✕</button></h2>
      <p class="note">Colle ici l'export de l'ancien site (Réglages → « Copier l'export »), ou choisis un fichier .json (fichier d'amorçage ou export).</p>
      <textarea rows="7" placeholder="Coller l'export ici…" style="font:12px monospace;padding:8px;border:1px solid #c8cfd8;border-radius:10px"></textarea>
      <div class="orca-acts"><button type="button" class="pri" data-ogo>Importer le texte collé</button><button type="button" data-ofile>Choisir un fichier…</button></div></div>`;
    document.body.append(o);
    o.addEventListener('click', e => {
      if (e.target === o || e.target.closest('[data-ox]')) return o.remove();
      if (e.target.closest('[data-ogo]')) { const t = o.querySelector('textarea').value.trim(); if (!t) return toast('Rien à importer'); o.remove(); importText(t); }
      if (e.target.closest('[data-ofile]')) { const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,.txt,application/json,text/plain'; inp.onchange = async () => { const f = inp.files[0]; if (!f) return; o.remove(); importText(await f.text()); }; inp.click(); }
    });
  }
  async function importText(txt) {
    let j; try { j = JSON.parse(txt); } catch (e) { return toast('Texte ou fichier illisible : ce n\'est pas un export ORCA'); }
    if (!navigator.onLine) return toast('Import possible uniquement en ligne');
    if (j && j.orca === 'seed' && j.docs) {
      const rows = Object.entries(j.docs).map(([key, data]) => ({ site: site(), key, data, deleted: false }));
      for (let i = 0; i < rows.length; i += 5) {
        const r = await api('/rest/v1/docs?on_conflict=site,key', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(rows.slice(i, i + 5)) });
        if (!r.ok) return toast('Import refusé (' + r.status + ')');
      }
      toast(rows.length + ' documents importés — rechargement…'); [LS.last, LS.shadow, LS.state].forEach(k => localStorage.removeItem(k)); setTimeout(() => location.reload(), 1200);
    } else if (j && j.days && j.roster) {
      if (!confirm('Remplacer toutes les données partagées par cet export ? Les collègues recevront cette version.')) return;
      // nouvel état = export (+ réglages propres à cet appareil) ; envoyé à la base au redémarrage
      const cur = getS(), S2 = {};
      for (const k of Object.keys(cur)) if (LOCAL_ONLY.has(k)) S2[k] = cur[k];
      for (const k of Object.keys(j)) if (!LOCAL_ONLY.has(k)) S2[k] = j[k];
      S2.user = profile.tri || S2.user;
      window.CABB = null; jset(LS.state, S2);
      toast('Export importé — redémarrage et envoi…'); setTimeout(() => location.reload(), 600);
    } else toast('Ce n\'est pas un export ORCA');
  }
  async function accounts() {
    const o = document.createElement('div'); o.className = 'orca-ov';
    o.innerHTML = `<div class="orca-box wide"><h2>Comptes ORCA · ${esc(site())} <button type="button" data-ox>✕</button></h2><div class="orca-acc">Chargement…</div></div>`;
    document.body.append(o);
    const box = o.querySelector('.orca-acc');
    const S = getS(), tris = (S.roster || []).map(r => r.tri);
    const load = async () => {
      const r = await api('/rest/v1/profiles?select=user_id,email,site,tri,role,status,created_at&order=created_at.asc');
      if (!r.ok) { box.textContent = 'Impossible de charger les comptes (réseau ?)'; return; }
      const list = await r.json(), pend = list.filter(p => p.status === 'pending'), act = list.filter(p => p.status !== 'pending'); pendingAccts = pend.length; paint();
      const row = p => `<tr data-u="${p.user_id}"><td>${esc(p.email)}</td><td><select name="tri"><option value="">—</option>${tris.map(t => `<option ${t === p.tri ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></td>
        <td><select name="role">${[['ctrl', 'Contrôleur'], ['interim', 'Chef intérimaire'], ['chef', 'Chef CA']].concat(profile.role === 'admin' || p.role === 'admin' ? [['admin', 'Administrateur']] : []).map(([v, t]) => `<option value="${v}" ${v === p.role ? 'selected' : ''}>${t}</option>`).join('')}</select></td>
        <td>${p.status === 'pending' ? '<button type="button" class="pri" data-ook>Valider</button>' : p.status === 'active' ? '<button type="button" data-osave>Enregistrer</button> <button type="button" data-ooff>Désactiver</button>' : '<button type="button" data-ook>Réactiver</button>'}</td></tr>`;
      box.innerHTML = `${pend.length ? `<h3>En attente de validation (${pend.length})</h3><table class="orca-t"><tbody>${pend.map(row).join('')}</tbody></table>` : '<p class="note">Aucun compte en attente.</p>'}
        <h3>Comptes du site</h3><table class="orca-t"><thead><tr><th>E-mail</th><th>Trigramme</th><th>Rôle</th><th></th></tr></thead><tbody>${act.map(row).join('')}</tbody></table>
        <p class="note">Un contrôleur crée son compte depuis l'écran de connexion (« Créer mon compte ») avec son adresse pro. Il apparaît ici : choisis son trigramme et son rôle, puis « Valider ».</p>`;
    };
    await load();
    o.addEventListener('click', async e => {
      if (e.target === o || e.target.closest('[data-ox]')) return o.remove();
      const tr = e.target.closest('tr[data-u]'); if (!tr) return;
      const tri = tr.querySelector('[name=tri]').value, role = tr.querySelector('[name=role]').value;
      let body = null;
      if (e.target.closest('[data-ook]')) { if (!tri) return toast('Choisis le trigramme'); body = { tri, role, site: site(), status: 'active' }; }
      if (e.target.closest('[data-osave]')) body = { tri: tri || null, role };
      if (e.target.closest('[data-ooff]')) { if (!confirm('Désactiver ce compte ? La personne ne pourra plus se connecter aux données.')) return; body = { status: 'disabled' }; }
      if (!body) return;
      const r = await api(`/rest/v1/profiles?user_id=eq.${tr.dataset.u}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(body) });
      if (!r.ok) { const j = await r.json().catch(() => ({})); return toast(r.status === 409 ? 'Ce trigramme a déjà un compte' : (j.message || 'Refusé')); }
      toast('Compte mis à jour'); load();
    });
  }
  function gate(kind, msg) {
    document.body.classList.add('orca-gate');
    const o = document.createElement('div'); o.className = 'orca-login';
    const head = `<div class="orca-brand"><img src="icon.svg" alt=""><div><b>ORCA</b><span>Organisation des Ressources du Contrôle Aérien</span></div></div>`;
    if (kind === 'pending') {
      o.innerHTML = `<div class="orca-card">${head}<h2>Compte en attente</h2><p>Ton compte <b>${esc(auth && auth.user && auth.user.email)}</b> est créé. Le chef CA doit maintenant le valider et lui associer ton trigramme.</p><div class="orca-acts"><button class="pri" data-ore>Vérifier à nouveau</button><button data-oout>Se déconnecter</button></div></div>`;
      o.addEventListener('click', e => { if (e.target.closest('[data-ore]')) location.reload(); if (e.target.closest('[data-oout]')) leave(); });
    } else if (kind === 'seed') {
      o.innerHTML = `<div class="orca-card">${head}<h2>Initialiser la base</h2><p>Bienvenue ! La base de ce terrain est vide. Importe le fichier d'amorçage <b>ORCA-amorcage-NTTB.json</b> (historique, TdS de référence, licences). C'est à faire une seule fois.</p><div class="orca-acts"><button class="pri" data-oimp>Importer le fichier</button><button data-oout>Se déconnecter</button></div></div>`;
      o.addEventListener('click', e => { if (e.target.closest('[data-oimp]')) importFile(); if (e.target.closest('[data-oout]')) leave(); });
    } else if (kind === 'msg') {
      o.innerHTML = `<div class="orca-card">${head}<p>${msg}</p><div class="orca-acts"><button class="pri" data-ore>Réessayer</button></div></div>`;
      o.addEventListener('click', e => { if (e.target.closest('[data-ore]')) location.reload(); });
    } else {
      let mode = 'login';
      const draw = () => {
        o.innerHTML = `<form class="orca-card">${head}<h2>${{ login: 'Connexion', signup: 'Créer mon compte', recover: 'Mot de passe oublié' }[mode]}</h2>
        <label>Adresse e-mail professionnelle<input type="email" name="email" required autocomplete="username"></label>
        ${mode !== 'recover' ? `<label>Mot de passe${mode === 'signup' ? ' (8 caractères min.)' : ''}<input type="password" name="password" required minlength="${mode === 'signup' ? 8 : 1}" autocomplete="${mode === 'signup' ? 'new-password' : 'current-password'}"></label>` : ''}
        <p class="orca-err">${msg ? esc(msg) : ''}</p>
        <div class="orca-acts"><button class="pri">${{ login: 'Se connecter', signup: 'Créer le compte', recover: 'Recevoir un lien' }[mode]}</button></div>
        <p class="orca-links">${mode === 'login' ? '<a href="#" data-om="signup">Créer mon compte</a> · <a href="#" data-om="recover">Mot de passe oublié ?</a>' : '<a href="#" data-om="login">← Retour à la connexion</a>'}</p>
        <p class="note">Une connexion internet est nécessaire la première fois. Ensuite, ORCA fonctionne aussi hors ligne.</p></form>`;
        msg = '';
        o.querySelector('form').onsubmit = async e => {
          e.preventDefault(); const f = e.target, err = o.querySelector('.orca-err'), b = f.querySelector('button.pri'); b.disabled = true; err.textContent = '';
          try {
            if (!navigator.onLine) throw new Error('Pas de réseau : la première connexion doit se faire en ligne.');
            if (mode === 'login') { await login(f.email.value.trim(), f.password.value); location.reload(); }
            else if (mode === 'signup') { const j = await signup(f.email.value.trim(), f.password.value); if (j.access_token) location.reload(); else { mode = 'login'; draw(); o.querySelector('.orca-err').textContent = 'Compte créé. Ouvre le mail de confirmation reçu, puis connecte-toi ici.'; } }
            else { await recover(f.email.value.trim()); mode = 'login'; draw(); o.querySelector('.orca-err').textContent = 'Si cette adresse a un compte, un lien vient d\'être envoyé par mail.'; }
          } catch (x) { err.textContent = /Invalid login/i.test(x.message) ? 'E-mail ou mot de passe incorrect.' : /not confirmed/i.test(x.message) ? 'Adresse pas encore confirmée : ouvre le mail de confirmation.' : x.message; b.disabled = false; }
        };
        o.querySelectorAll('[data-om]').forEach(a => a.onclick = e => { e.preventDefault(); mode = a.dataset.om; draw(); });
      };
      draw();
    }
    document.body.append(o);
  }

  // ---------- démarrage
  function loadScripts(list) { return list.reduce((p, src) => p.then(() => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src + (window.ORCA_V ? '?v=' + window.ORCA_V : ''); s.onload = res; s.onerror = () => rej(new Error(src)); document.body.append(s); })), Promise.resolve()); }
  async function boot() {
    // retour d'un lien « mot de passe oublié » ou de confirmation d'adresse
    if (location.hash.includes('access_token=')) {
      const p = new URLSearchParams(location.hash.slice(1));
      setAuth({ access_token: p.get('access_token'), refresh_token: p.get('refresh_token'), expires_in: +p.get('expires_in') || 3600 });
      try { const r = await api('/auth/v1/user'); const u = await r.json(); auth.user = { id: u.id, email: u.email }; jset(LS.auth, auth); } catch (e) { }
      const rec = p.get('type') === 'recovery';
      history.replaceState(null, '', location.pathname);
      if (rec) { await bootApp(); return pwForm(true); }
    }
    return bootApp();
  }
  async function bootApp() {
    if (!auth) return gate('login');
    splash('Ouverture d\'ORCA…');
    const quick = (p, ms) => { let t; return Promise.race([p, new Promise((_, rej) => { t = setTimeout(() => { netDown = true; rej(new Error('net')); }, ms); })]).finally(() => clearTimeout(t)); };
    if (navigator.onLine) { try { await quick(loadProfile(), 5000); } catch (e) { if (String(e.message) === 'auth' && !profile) return gate('login', 'Session expirée : reconnecte-toi.'); } }
    if (!profile) return gate('msg', navigator.onLine ? 'Profil introuvable.' : 'Pas de réseau : la première connexion doit se faire en ligne.');
    if (profile.status === 'pending') return gate('pending');
    if (profile.status !== 'active') return gate('msg', 'Ce compte est désactivé. Contacte le chef CA.');
    // données de l'appli : récupère la dernière version avant de démarrer (si réseau)
    // poste partagé : la copie locale d'un autre compte est effacée, sauf si elle contient des saisies pas encore envoyées
    const own = jget(LS.owner, null), S = jget(LS.state, {});
    if (own && own.id && auth && auth.user && own.id !== auth.user.id && !unsentOf(S)) { await wipeData(); jset(LS.owner, { id: auth.user.id, tri: profile.tri }); return location.reload(); }
    if (auth && auth.user && (!own || own.id === auth.user.id)) jset(LS.owner, { id: auth.user.id, tri: profile.tri });
    const firstTime = !lastPull;
    // copie locale incomplète (mémoire du navigateur pleine : l'état n'a pas pu être enregistré alors que la liste des documents synchronisés, elle, l'a été) :
    // les documents connus mais absents de cette copie sont repris dans la base, jamais considérés comme supprimés
    if (!firstTime && online()) { try { const enc0 = encode(S), miss = Object.keys(shadow).filter(k => !k.startsWith('ref:') && shadow[k] !== 'x' && !String(shadow[k]).startsWith('refused:') && !(k in enc0));
      for (let i = 0; i < miss.length; i += 60) { const part = miss.slice(i, i + 60), r = await quick(api(`/rest/v1/docs?site=eq.${site()}&key=in.(${part.map(k => '"' + k.replace(/"/g, '') + '"').join(',')})&select=key,data,deleted`), 8000);
        if (r.ok) for (const row of await r.json()) { decodeInto(S, row.key, row.data, row.deleted); shadow[row.key] = row.deleted ? 'x' : hash(canon(row.data)); } }
      if (miss.length) { jset(LS.shadow, shadow); addLog({ t: new Date().toISOString(), s: 0, r: miss.length, txt: `copie locale incomplète : ${miss.length} documents repris dans la base` }); } } catch (e) { } }
    if (!localStorage.getItem('orca.hv2')) {   // passage aux empreintes à clés triées : ce qui était synchronisé le reste
      const enc = encode(S); for (const k in enc) if (shadow[k] === hash(JSON.stringify(enc[k]))) shadow[k] = hash(canon(enc[k]));
      jset(LS.shadow, shadow); localStorage.setItem('orca.hv2', '1');
    }
    if (online()) {
      try { await quick(pull(S, firstTime), firstTime ? 20000 : 6000); } catch (e) { if (firstTime) return gate('msg', 'Impossible de récupérer les données (réseau ?). Réessaie dans un instant.'); }
    } else if (firstTime) return gate('msg', 'Pas de réseau : la première ouverture sur cet appareil doit se faire en ligne.');
    // base vide : l'administrateur doit d'abord importer le fichier d'amorçage (données de référence)
    const refs0 = await refAll();
    if (!refs0['ref:pvhist']) {
      if (profile.role === 'admin') { gate('seed'); return; }
      return gate('msg', 'La base ORCA de ce terrain n\'est pas encore initialisée. Réessaie plus tard.');
    }
    S.user = profile.tri || S.user || '';
    if (profile.site === 'DEMO') {   // démo : le compte a les droits de chef dans l'appli
      for (const r of S.roster || []) if (r.tri === profile.tri) r.fn = 'chef';
      document.body.insertAdjacentHTML('afterbegin', '<div class="orca-demo">Version de démonstration · données fictives · les modifications sont visibles par les autres visiteurs de la démo</div>');
    }
    jset(LS.state, S);
    const refs = await refAll();
    for (const k in REFS) if (refs[k] != null) window[REFS[k]] = refs[k];
    window.VOLS_ARCH = {}; for (const k in refs) if (k.startsWith('ref:volsarch:') && refs[k] != null) window.VOLS_ARCH[k.slice(13)] = refs[k];
    await loadScripts(CFG.scripts);
    splash(null);
    { const sm = document.querySelector('.brand small'); if (sm) sm.textContent = profile.site === 'DEMO' ? 'Démonstration' : window.CABB && window.CABB.SITE && window.CABB.SITE.nom !== profile.site ? profile.site + ' · ' + window.CABB.SITE.nom : profile.site; }
    if (profile.site === 'DEMO' && window.CABB && window.CABB.S) { const r = (window.CABB.S.roster || []).find(x => x.tri === profile.tri); if (r && r.fn !== 'chef') { r.fn = 'chef'; window.CABB.replace(window.CABB.S); schedule(); } }
    paint(); setTimeout(sync, 800);
    setInterval(() => { if (document.visibilityState === 'visible') sync(); }, 60000);
    setTimeout(presence, 1500); setInterval(presence, 60000); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') presence(); });
    window.addEventListener('online', () => { netDown = false; paint(); sync(); });
    setInterval(() => { if (netDown && navigator.onLine) sync(); }, 20000);   // réessaie tant que le réseau est coupé
    window.addEventListener('offline', paint);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sync(); });
    window.addEventListener('beforeunload', e => { if (pending() && !navigator.onLine) { /* données gardées localement : pas d'alerte */ } });
  }

  window.ORCA = {
    get profile() { return profile; }, get pendingAccts() { return pendingAccts; }, get email() { return auth && auth.user && auth.user.email; },
    changed: schedule, sync, panel, accounts, pending, toast, putRef, sendFile, getFile, online: () => online(),
    _test: { encode, decodeInto, hash, merge3 }
  };
  if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => { });
  // version affichée sous le nom du site, comparée à la dernière publiée (lue dans sw.js, sans cache)
  const showVer = latest => { const el = document.getElementById('orca-ver'), me = window.ORCA_V; if (!el || !me) return;
    const old = latest && latest > me; el.className = 'ver' + (old ? ' old' : '');
    el.innerHTML = old ? `<i></i>Version ${me}, la ${latest} est sortie <button type="button" id="orca-upd">Mettre à jour</button>` : `<i></i>Version ${me}${latest ? ', à jour' : ''}`; };
  const checkVer = () => fetch('sw.js?t=' + Date.now(), { cache: 'no-store' }).then(r => r.text()).then(t => { const m = t.match(/orca-v(\d+)/); showVer(m ? +m[1] : 0); }).catch(() => showVer(0));
  showVer(0); checkVer(); setInterval(checkVer, 15 * 60000); document.addEventListener('visibilitychange', () => { if (!document.hidden) checkVer(); });
  document.addEventListener('click', e => { if (!e.target.closest('#orca-upd')) return;
    Promise.resolve(window.caches ? caches.keys().then(ks => Promise.all(ks.map(k => caches.delete(k)))) : 0).then(() => navigator.serviceWorker && navigator.serviceWorker.getRegistration ? navigator.serviceWorker.getRegistration().then(r => r && r.update()) : 0).catch(() => {}).then(() => location.reload()); });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();

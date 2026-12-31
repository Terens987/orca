/* ORCA — lecture des programmes de vols (PDF du BRIA : Air Tahiti, Air Moana…) et des fichiers STATADS.
   Fonctions pures, testables hors navigateur. Heures du programme en UTC, date du programme en heure locale. */
(function () {
  const pad = n => String(n).padStart(2, '0');
  const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const dmy2iso = s => { const m = /(\d{1,2})\/(\d{1,2})\/(\d{2,4})/.exec(s); if (!m) return null; const y = m[3].length === 2 ? '20' + m[3] : m[3]; return `${y}-${pad(m[2])}-${pad(m[1])}`; };
  // lignes d'une page PDF reconstituées à partir des morceaux de texte (même hauteur = même ligne)
  // case trop étroite : l'immatriculation est coupée en deux, « F- » au-dessus et « ORVV » en dessous de la ligne du vol → recollée à hauteur du vol
  function joinImmat(items) {
    const out = items.slice();
    for (const a of items) { if (!/^[A-Z]{1,2}-$/.test((a.str || '').trim())) continue; const x = a.transform[4], y = a.transform[5];
      const b = out.find(b => /^[A-Z]{3,5}$/.test((b.str || '').trim()) && Math.abs(b.transform[4] - x) < 16 && y - b.transform[5] > 4 && y - b.transform[5] < 16); if (!b) continue;
      const t = a.transform.slice(); t[4] = Math.min(x, b.transform[4]); t[5] = (y + b.transform[5]) / 2;
      out.splice(out.indexOf(b), 1); out[out.indexOf(a)] = { str: a.str.trim() + b.str.trim(), transform: t }; }
    return out;
  }
  function linesFromItems(items) {
    const rows = []; items = joinImmat(items);
    for (const it of items) { if (!it.str || !it.str.trim()) continue; const y = it.transform[5], x = it.transform[4];
      let r = rows.find(r => Math.abs(r.y - y) < 2.5); if (!r) rows.push(r = { y, parts: [] }); r.parts.push({ x, s: it.str }); }
    return rows.sort((a, b) => b.y - a.y).map(r => r.parts.sort((a, b) => a.x - b.x).map(p => p.s.trim()).join(' ').replace(/\s+/g, ' ').trim());
  }
  // date UTC d'un mouvement : la date du programme est locale ; une heure UTC « avant » le décalage tombe le lendemain
  const utcDate = (dLoc, hhmm, utcOff) => (+hhmm.slice(0, 2) * 60 + +hhmm.slice(3, 5) < -utcOff * 60 ? addDays(dLoc, 1) : dLoc);
  const COMP = { VT: 'VTA', NTR: 'NTR', TN: 'THT', TOA: 'TOA', RHL: 'RHL' };
  // programme → mouvements du terrain (oaci) : départ (D) ou arrivée (A), marqués « prévus »
  function parseProgramme(lines, oaci, utcOff) {
    const text = lines.join('\n'); let dLoc = null;
    for (const l of lines) { const m = /(\d{1,2}\/\d{1,2}\/\d{4})/.exec(l); if (m && /(Date LT|Programme|\b\d{2}\/\d{2}\/\d{4}\b)/.test(l)) { dLoc = dmy2iso(m[1]); if (/Date LT|^\s*\d{2}\/\d{2}\/\d{4}\s*$/.test(l) || /lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche/i.test(l)) break; } }
    if (!dLoc) return { err: 'Date du programme introuvable' };
    const out = [], seen = new Set();
    const push = (cs, comp, reg, typ, dep, std, arr, sta) => {
      const isD = dep === oaci, isA = arr === oaci; if (!isD && !isA) return;
      reg = reg.replace('-', ''); const sens = isD ? 'D' : 'A', t = isD ? std : sta, d = utcDate(dLoc, t, utcOff);
      const k = sens + cs + d; if (seen.has(k)) return; seen.add(k);
      out.push({ d, sens, cs, comp, reg, typ, from: dep, to: arr, hd: std, ha: sta });
    };
    for (const l of lines) {
      // Air Tahiti (BRIA) : N° CIE VOL [BIG] IMMAT [MOD] TYPE DEP HEURE ARR HEURE …
      // immatriculation facultative : un vol sans avion affecté est quand même repris
      let m = /^\d{1,2}\s+([A-Z]{2})\s+(\d{1,4})\s+(?:[A-Z]{2}\s+)?(?:(F-?[A-Z]{4}|[A-Z]{1,2}-[A-Z]{3,5})\s+)?(?:(?!BET\b)[A-Z]{3,6}\s+)?([A-Z]{1,3}\d[A-Z0-9]{0,2}|BET)\s+(?:([A-Z]{4})\s+)?(\d{2}:\d{2})\s+([A-Z]{4})\s+(\d{2}:\d{2})/.exec(l);
      if (m) { const cie = m[1], num = m[2].padStart(3, '0'); push(cie + num, COMP[cie] || cie, m[3] || '', m[4] === 'BET' ? 'BE20' : m[4], m[5] || '', m[6], m[7], m[8]); continue; }
      // Air Moana : IMMAT N°VOL DEP STD STA ARR ALT
      m = /^(F-?[A-Z]{4})\s+([A-Z]{2,3})(\d{1,4}[A-Z]?)\s+([A-Z]{4})\s+(\d{2}:\d{2})\s+(\d{2}:\d{2})\s+([A-Z]{4})\b/.exec(l);
      if (m) push(m[2] + m[3], COMP[m[2]] || m[2], m[1], '', m[4], m[5], m[7], m[6]);
    }
    return { date: dLoc, vols: out, cie: /AirMoana|Air Moana/i.test(text) ? 'Air Moana' : /BRIA/.test(text) ? 'Air Tahiti (BRIA)' : '' };
  }
  // fichier de vols STATADS (vols_XXXX.csv) : DVOL;HDEP;REG;CS;COMP;TYP;MTOW;AD_DEP;AD_DEST;HARR;FR;COM;TAG;SENS
  // ligne STATADS plausible : date réelle, heures HH:MM ou vides, sens connu, un avion ou un indicatif
  const okHM = h => h === '' || /^([01]\d|2[0-3]):[0-5]\d$/.test(h), okStat = v => !isNaN(Date.parse(v.d + 'T00:00:00Z')) && v.d >= '2000-01-01' && okHM(v.hd) && okHM(v.ha) && 'ADLSRTV'.includes(v.sens || '?') && (v.sens || '').length === 1 && !!(v.reg || v.cs);
  function parseStatads(txt) {
    const out = []; let bad = 0;
    for (const raw of txt.split(/\r?\n/)) { const c = raw.split(';'); if (c.length < 14 || !/^\d{4}-\d{2}-\d{2}$/.test(c[0])) continue;
      out.push({ d: c[0], hd: c[1].slice(0, 5), reg: c[2].trim(), cs: c[3].trim(), comp: c[4].trim(), typ: c[5].trim(), mtow: c[6].trim(), from: c[7].trim(), to: c[8].trim(), ha: c[9].slice(0, 5), fr: c[10].trim(), com: c[11] === '1' ? 1 : 0, tag: +c[12] || 0, sens: c[13].trim() }); if (!okStat(out[out.length - 1])) { out.pop(); bad++; } }
    out.bad = bad; return out;
  }
  function toStatadsLine(v) {
    const t = s => s ? s + ':00' : '';
    return [v.d, t(v.hd), v.reg || '', v.cs || '', v.comp || '', v.typ || '', v.mtow || '', v.from || '', v.to || '', t(v.ha), v.fr || '', v.com ? 1 : 0, v.prev ? 999 : (v.tag || 0), v.sens || ''].join(';');
  }
  // Planning d'affectation des postes de stationnement (PDF de l'exploitant de l'aéroport) : pour chaque jour,
  // la ligne (poste A à G) sur laquelle est écrit chaque n° de vol ou immatriculation. Ne crée aucun vol.
  // items : [{ x, top, s }] (top mesuré depuis le haut de la page)
  const MOIS = { janvier: 1, février: 2, fevrier: 2, mars: 3, avril: 4, mai: 5, juin: 6, juillet: 7, août: 8, aout: 8, septembre: 9, octobre: 10, novembre: 11, décembre: 12, decembre: 12 };
  function parsePostes(items) {
    const lines = []; for (const it of items.slice().sort((a, b) => a.top - b.top || a.x - b.x)) { const l = lines.find(l => Math.abs(l.top - it.top) < 1.6); if (l) l.items.push(it); else lines.push({ top: it.top, items: [it] }); }
    const days = [];
    for (const l of lines) { const txt = l.items.sort((a, b) => a.x - b.x).map(i => i.s).join(' ').replace(/\s+/g, ' '); const m = txt.match(/(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)\s+(\d{1,2})\s+([a-zéû]+)\s+(\d{4})/i);
      if (m && MOIS[m[3].toLowerCase()]) days.push({ top: l.top, d: `${m[4]}-${String(MOIS[m[3].toLowerCase()]).padStart(2, '0')}-${m[2].padStart(2, '0')}` }); }
    if (!days.length) return { err: 'aucun jour trouvé (ce n\'est pas un planning d\'affectation des postes ?)' };
    // libellés de poste : lettres seules A à G dans la colonne la plus à gauche où il y en a
    const letters = items.filter(i => /^[A-G]$/.test(i.s.trim())), minX = letters.length ? Math.min(...letters.map(i => i.x)) : 0;
    const labs = letters.filter(i => i.x < minX + 4);
    if (!labs.length) return { err: 'postes A à G introuvables' };
    const out = {};
    for (const it of items) {
      if (labs.includes(it) || it.x < minX + 6) continue;
      const lab = labs.reduce((b, l) => Math.abs(l.top - it.top) < Math.abs(b.top - it.top) ? l : b); if (Math.abs(lab.top - it.top) > 3.5) continue;
      const day = days.filter(d => d.top < it.top).pop(); if (!day || lab.top < day.top) continue;
      const s = it.s.replace(/\d{1,2}:\d{2}/g, ' ');
      for (const k of s.match(/\b\d{2,4}(?:\/\d{2,4})?\b|\b[A-Z][A-Z0-9]{3,5}\b/g) || []) { if (/^(PKG|SSLIA)$/.test(k)) continue;
        for (const key of k.split('/')) (out[day.d] ||= {})[key.replace(/^0+/, '')] = lab.s.trim(); }
    }
    return { postes: out, days: days.map(d => d.d) };
  }
  // Programme des vols au format tableur de la compagnie (ex. PgVolVTA_25_décembre.csv d'Air Tahiti) :
  // DATE;N°;CIE;VOL;BIG;IMMAT;TYPE;DEP;HEURE;ARR;HEURE;CDB — date locale, heures UTC, une ligne par tronçon
  const TYPES = { ATR72600: 'AT76', ATR72500: 'AT75', ATR42600: 'AT46', ATR42500: 'AT45', DHT6300: 'DHC6', DHC6300: 'DHC6', BET200: 'BE20' };
  function parseVolsCsv(txt, oaci, utcOff) {
    const rows = txt.split(/\r?\n/).map(l => l.split(';').map(c => c.trim())), h = rows.findIndex(r => r[0] && /^DATE$/i.test(r[0]) && r.some(c => /^IMMAT$/i.test(c)) && r.some(c => /^DEP$/i.test(c)) && r.some(c => /^ARR$/i.test(c)));
    if (h < 0) return { err: 'format inconnu' };
    const H = rows[h].map(c => c.toUpperCase()), col = n => H.indexOf(n), iDep = col('DEP'), iArr = col('ARR'), iCie = col('CIE'), iVol = col('VOL'), iReg = col('IMMAT'), iTyp = col('TYPE');
    const iHd = iDep + 1, iHa = iArr + 1, out = [], seen = new Set(); let dMin = null, cie = '';
    for (const r of rows.slice(h + 1)) { const dLoc = dmy2iso(r[0] || ''); if (!dLoc || !/^\d{1,2}:\d{2}$/.test(r[iHd] || '') || !/^\d{1,2}:\d{2}$/.test(r[iHa] || '')) continue;
      const dep = (r[iDep] || '').toUpperCase(), arr = (r[iArr] || '').toUpperCase(), isD = dep === oaci, isA = arr === oaci; if (!isD && !isA) continue;
      const c = (r[iCie] || '').toUpperCase(), num = (r[iVol] || '').replace(/\D/g, '').padStart(3, '0'), cs = c + num, hd = r[iHd].padStart(5, '0'), ha = r[iHa].padStart(5, '0');
      const sens = isD ? 'D' : 'A', d = utcDate(dLoc, isD ? hd : ha, utcOff), k = sens + cs + d; if (seen.has(k)) continue; seen.add(k);
      if (!dMin || dLoc < dMin) dMin = dLoc; cie ||= c;
      out.push({ d, sens, cs, comp: COMP[c] || c, reg: (r[iReg] || '').replace('-', ''), typ: TYPES[(r[iTyp] || '').toUpperCase()] || '', from: dep, to: arr, hd, ha }); }
    if (!dMin) return { err: 'aucun vol pour ' + oaci };
    return { date: dMin, vols: out, cie: cie === 'VT' ? 'Air Tahiti' : cie === 'NTR' || cie === 'NT' ? 'Air Moana' : cie };
  }
  const api = { linesFromItems, parseProgramme, parseStatads, toStatadsLine, utcDate, addDays, parsePostes, parseVolsCsv };
  if (typeof module !== 'undefined') module.exports = api; else window.VolsProg = api;
})();

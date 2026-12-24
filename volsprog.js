/* ORCA — lecture des programmes de vols (PDF du BRIA : Air Tahiti, Air Moana…) et des fichiers STATADS.
   Fonctions pures, testables hors navigateur. Heures du programme en UTC, date du programme en heure locale. */
(function () {
  const pad = n => String(n).padStart(2, '0');
  const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const dmy2iso = s => { const m = /(\d{1,2})\/(\d{1,2})\/(\d{2,4})/.exec(s); if (!m) return null; const y = m[3].length === 2 ? '20' + m[3] : m[3]; return `${y}-${pad(m[2])}-${pad(m[1])}`; };
  // lignes d'une page PDF reconstituées à partir des morceaux de texte (même hauteur = même ligne)
  function linesFromItems(items) {
    const rows = [];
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
      let m = /^\d{1,2}\s+([A-Z]{2})\s+(\d{1,4})\s+(?:[A-Z]{2}\s+)?(F-?[A-Z]{4})\s+(?:[A-Z]{3,6}\s+)?([A-Z]{1,3}\d[A-Z0-9]{0,2})\s+(?:([A-Z]{4})\s+)?(\d{2}:\d{2})\s+([A-Z]{4})\s+(\d{2}:\d{2})/.exec(l);
      if (m) { const cie = m[1], num = m[2].padStart(3, '0'); push(cie + num, COMP[cie] || cie, m[3], m[4], m[5] || '', m[6], m[7], m[8]); continue; }
      // Air Moana : IMMAT N°VOL DEP STD STA ARR ALT
      m = /^(F-?[A-Z]{4})\s+([A-Z]{2,3})(\d{1,4}[A-Z]?)\s+([A-Z]{4})\s+(\d{2}:\d{2})\s+(\d{2}:\d{2})\s+([A-Z]{4})\b/.exec(l);
      if (m) push(m[2] + m[3], COMP[m[2]] || m[2], m[1], '', m[4], m[5], m[7], m[6]);
    }
    return { date: dLoc, vols: out, cie: /AirMoana|Air Moana/i.test(text) ? 'Air Moana' : /BRIA/.test(text) ? 'Air Tahiti (BRIA)' : '' };
  }
  // fichier de vols STATADS (vols_XXXX.csv) : DVOL;HDEP;REG;CS;COMP;TYP;MTOW;AD_DEP;AD_DEST;HARR;FR;COM;TAG;SENS
  function parseStatads(txt) {
    const out = [];
    for (const raw of txt.split(/\r?\n/)) { const c = raw.split(';'); if (c.length < 14 || !/^\d{4}-\d{2}-\d{2}$/.test(c[0])) continue;
      out.push({ d: c[0], hd: c[1].slice(0, 5), reg: c[2].trim(), cs: c[3].trim(), comp: c[4].trim(), typ: c[5].trim(), mtow: c[6].trim(), from: c[7].trim(), to: c[8].trim(), ha: c[9].slice(0, 5), fr: c[10].trim(), com: c[11] === '1' ? 1 : 0, tag: +c[12] || 0, sens: c[13].trim() }); }
    return out;
  }
  function toStatadsLine(v) {
    const t = s => s ? s + ':00' : '';
    return [v.d, t(v.hd), v.reg || '', v.cs || '', v.comp || '', v.typ || '', v.mtow || '', v.from || '', v.to || '', t(v.ha), v.fr || '', v.com ? 1 : 0, v.prev ? 999 : (v.tag || 0), v.sens || ''].join(';');
  }
  const api = { linesFromItems, parseProgramme, parseStatads, toStatadsLine, utcDate, addDays };
  if (typeof module !== 'undefined') module.exports = api; else window.VolsProg = api;
})();

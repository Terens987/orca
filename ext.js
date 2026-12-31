/* ORCA — notifications de vols en extension d'horaires (CCO Air Tahiti, Programme des vols DOA, CCO Natireva / Air Moana).
   Lecture du texte du document, puis analyse pour un terrain : quels vols le concernent, à quelle heure la tour peut fermer.
   Module sans accès à la page : testable seul (node). Toutes les heures sont locales (minutes depuis 00:00). */
(function (g) {
  'use strict';
  // codes IATA des terrains de Polynésie française → OACI (les codes inconnus restent tels quels)
  const IATA = { PPT: 'NTAA', BOB: 'NTTB', RFP: 'NTTR', MOZ: 'NTTM', HUH: 'NTTH', MAU: 'NTTP', RGI: 'NTTG', TIH: 'NTGC', FAV: 'NTGF', MKP: 'NTGM', AXR: 'NTGU', MVT: 'NTGV', APK: 'NTGD', XMH: 'NTGI', AHE: 'NTHE', KKR: 'NTGK', TKX: 'NTKR', TKP: 'NTGT', NIU: 'NTKN', RUR: 'NTAR', TUB: 'NTAT', RVV: 'NTAV', RMT: 'NTAM', NHV: 'NTMD', AUQ: 'NTMN', UAP: 'NTMP', UAH: 'NTMU', GMR: 'NTGJ', HOI: 'NTTO' };
  const oaci = c => { c = String(c || '').toUpperCase(); return IATA[c] || c; };
  const iataOf = o => Object.keys(IATA).find(k => IATA[k] === o) || null;
  const MOIS = { janvier: 1, fevrier: 2, février: 2, mars: 3, avril: 4, mai: 5, juin: 6, juillet: 7, aout: 8, août: 8, septembre: 9, octobre: 10, novembre: 11, decembre: 12, décembre: 12 };
  const JOUR = '(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)';
  const pad = n => String(n).padStart(2, '0');
  const P = s => { const m = /^(\d{1,2}):?(\d{2})$/.exec(String(s || '').trim()); return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null; };
  const F = m => m == null ? '' : pad(Math.floor(((m % 1440) + 1440) % 1440 / 60)) + ':' + pad(((m % 60) + 60) % 60);
  // « vendredi 25 décembre 2026 » ou « Samedi 26/12/2026 » → 2026-12-25
  function dateOf(s) {
    s = String(s || '').trim();
    let m = new RegExp('^' + JOUR + '\\s+(\\d{1,2})(?:er)?\\s+([a-zéû]+)\\s+(\\d{4})', 'i').exec(s);
    if (m && MOIS[m[2].toLowerCase()]) return `${m[3]}-${pad(MOIS[m[2].toLowerCase()])}-${pad(+m[1])}`;
    m = new RegExp('^' + JOUR + '\\s+(\\d{1,2})\\/(\\d{1,2})\\/(\\d{4})', 'i').exec(s);
    if (m) return `${m[3]}-${pad(+m[2])}-${pad(+m[1])}`;
    return null;
  }
  const isNotif = txt => /notification\s+de\s+vol\s+en\s+extension\s+d.horaires/i.test(String(txt || ''));
  // texte d'une page HTML (MHTML enregistré en .doc par risiweb) : une ligne par paragraphe, cellules séparées par « | »
  function htmlText(s) {
    s = String(s || ''); const i = s.search(/<html/i); if (i >= 0) s = s.slice(i);
    s = s.split(/\n--[A-Za-z0-9._=-]*BOUNDARY/)[0];
    s = s.replace(/=\r?\n/g, '').replace(/<(script|style)[\s\S]*?<\/\1>/gi, '').replace(/<br\s*\/?>|<\/(p|div|tr|h\d|li|table)>/gi, '\n').replace(/<\/t[dh]>/gi, ' | ').replace(/<[^>]+>/g, '');
    s = s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n));
    return s.split(/\r?\n/).map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  }
  // texte d'un .docx : un paragraphe par ligne (word/document.xml déjà décompressé)
  function docxText(xml) {
    return String(xml || '').split(/<\/w:p>/).map(p => (p.match(/<w:t[^>]*>[^<]*<\/w:t>/g) || []).map(t => t.replace(/<[^>]+>/g, '')).join('')
      .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim()).filter(Boolean);
  }

  // tableau « Aérodromes | Vols | ATS | AFIS | Niveau SSLIA » : lignes de cellules (HTML : cellules séparées par « | » ; docx : <w:tc>)
  const rowsHtml = lines => (lines || []).filter(l => l.includes('|')).map(l => l.split('|').map(c => c.trim())).map(r => r[r.length - 1] === '' ? r.slice(0, -1) : r);
  function docxRows(xml) {
    const cellTxt = c => (c.match(/<w:t[^>]*>[^<]*<\/w:t>/g) || []).map(x => x.replace(/<[^>]+>/g, '')).join('').replace(/\s+/g, ' ').trim();
    return (String(xml || '').match(/<w:tr[ >][\s\S]*?<\/w:tr>/g) || []).map(tr => (tr.match(/<w:tc[ >][\s\S]*?<\/w:tc>/g) || []).map(cellTxt));
  }
  /* la case ATS est-elle cochée pour ce vol et ce terrain ? 'oui' · 'non' (ligne trouvée, case vide, ou terrain absent du tableau) · null (tableau illisible) */
  function atsCase(rows, site, v) {
    const h = (rows || []).find(r => r.some(c => /^ATS$/i.test(c)) && r.some(c => /^Vols/i.test(c))); if (!h) return null;
    const iA = h.findIndex(c => /^ATS$/i.test(c)), iV = h.findIndex(c => /^Vols/i.test(c)), ia = iataOf(site);
    const nums = v.cs.map(c => +(c.match(/\d+/) || [0])[0]);
    for (const r of rows) { if (r === h || r.length < h.length) continue;
      const ad = (r[0] || '').toUpperCase(); if (!(ad.includes(site) || (ia && new RegExp('\\b' + ia + '\\b').test(ad)))) continue;
      const vs = (r[iV] || '').match(/\d+/g) || []; if (!vs.some(n => nums.includes(+n))) continue;
      return /x/i.test(r[iA] || '') ? 'oui' : 'non'; }
    return 'non';
  }
  // trajet « NTAA 1700 1740 NTTH 1800 1820 NTTB 1930 2020 NTAA » ou en codes IATA → étapes
  function route(s) {
    const tk = String(s || '').trim().split(/\s+/).filter(Boolean); if (tk.length < 4) return null;
    const isAd = t => /^[A-Z]{3,4}$/.test(t), isT = t => /^\d{4}$/.test(t) && P(t) != null;
    if (!isAd(tk[0])) return null;
    const legs = []; let i = 0;
    while (i + 3 < tk.length + 0 && isAd(tk[i]) && isT(tk[i + 1]) && isT(tk[i + 2]) && isAd(tk[i + 3])) {
      let dep = P(tk[i + 1]), arr = P(tk[i + 2]); const prev = legs.at(-1);
      if (prev && dep < prev.arr - 720) dep += 1440; if (prev && dep < prev.arr) dep += 1440 * Math.ceil((prev.arr - dep) / 1440);
      while (arr < dep) arr += 1440;
      legs.push({ from: oaci(tk[i]), dep, arr, to: oaci(tk[i + 3]) }); i += 3;
    }
    return legs.length && i === tk.length - 1 ? legs : null;
  }
  const CS = /^((?:[A-Z]{2,3}\d{1,4}[A-Z]{0,2})(?:\/(?:[A-Z]{2,3})?\d{1,4}[A-Z]{0,2})*)(?:\s+(.*))?$/;
  // lignes de texte → notification { origine, recu, vols: [{ d, cs, route, legs, deg }] }
  function parse(lines) {
    lines = (lines || []).map(l => String(l).replace(/\s+/g, ' ').trim()).filter(Boolean);
    const txt = lines.join('\n'); if (!isNotif(txt)) return { err: 'not' };
    const out = { origine: '', recu: '', recuD: null, vols: [], heureLoc: /heure\s+locale/i.test(txt) };
    let d = null;
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      let m = /^Origine\s*:?\s*(.+)$/i.exec(l); if (m && !out.origine) { out.origine = m[1].trim(); continue; }
      m = /^Date et heure\s*:?\s*(.*)$/i.exec(l);
      if (m) { const v = m[1] || lines[i + 1] || ''; const t = /(\d{1,2}):(\d{2})/.exec(v); out.recuD = dateOf(v); out.recu = (out.recuD || '') + (t ? ' ' + pad(t[1]) + ':' + t[2] : ''); if (!m[1]) i++; continue; }
      if (/\bà\s+\d{1,2}:\d{2}/.test(l)) continue;
      const dd = dateOf(l); if (dd && new RegExp('^' + JOUR + '\\s+\\S+(\\s+\\S+\\s+\\d{4}|)\\s*$', 'i').test(l)) { d = dd; continue; }
      m = /^Dégagement\s*:\s*([A-Z]{3,4})(?:\s+(\d{4}))?/i.exec(l);
      if (m) { const v = out.vols.at(-1); if (v && !v.deg) v.deg = { ad: oaci(m[1]), t: m[2] ? P(m[2]) : v.legs.at(-1).arr, guess: !m[2] }; continue; }
      m = CS.exec(l); if (!m || !d) continue;
      let rest = (m[2] || '').trim(), used = 0;
      if (!rest && lines[i + 1]) { rest = lines[i + 1]; used = 1; }
      let deg = null; const dg = /\(?\s*D[ée]g\.?\s*:\s*([A-Z]{3,4})\s+(\d{4})\s*\)?/i.exec(rest);
      if (dg) { deg = { ad: oaci(dg[1]), t: P(dg[2]), inline: dg[0].trim() }; rest = rest.replace(dg[0], '').trim(); }
      const legs = route(rest); if (!legs) continue;
      if (deg && deg.t < legs[0].dep - 720) deg.t += 1440;
      i += used;
      out.vols.push({ d, cs: m[1].split('/').map((x, k, a) => /^\d/.test(x) ? (a[0].match(/^[A-Z]+/) || [''])[0] + x : x), label: m[1], route: rest.replace(/\s+/g, ' '), legs, deg });
    }
    if (!out.vols.length) out.err = 'vide';
    return out;
  }
  // le vol concerne-t-il le terrain ? besoins : départ (décollage + 15), arrivée (atterrissage + 15), dégagement (heure)
  function needs(v, site) {
    const n = [];
    for (const l of v.legs) { if (l.from === site) n.push({ fact: 'dec', mvt: l.dep, close: l.dep + 15 }); if (l.to === site) n.push({ fact: 'arr', mvt: l.arr, close: l.arr + 15 }); }
    if (v.deg && v.deg.ad === site) n.push({ fact: 'deg', mvt: v.deg.t, close: v.deg.t });
    return n.sort((a, b) => b.close - a.close);
  }
  /* analyse pour un terrain. info(d, vol) → { tdsEnd (fin ATS prévue, min) | null, close (fermeture déjà retenue ce jour-là, autres fiches comprises) }
     statut : passe · horaires (dans nos heures) · couvert (déjà couvert par une extension) · ext (extension nécessaire) · inconnu (pas d'horaire) */
  function analyse(notif, site, today, info) {
    const vols = [], ign = [];
    for (const v of notif.vols || []) {
      const n = needs(v, site); if (!n.length) { ign.push(v); continue; }
      const top = n[0], x = info(v.d, v) || {}, r = Object.assign({}, v, { need: top, all: n });
      r.tdsEnd = x.tdsEnd == null ? null : x.tdsEnd; r.closeBefore = x.close == null ? r.tdsEnd : x.close;
      if (v.d < today) r.st = 'passe';
      else if (r.tdsEnd == null) r.st = 'inconnu';
      else if (top.close <= r.tdsEnd) r.st = 'horaires';
      else if (r.closeBefore != null && top.close <= r.closeBefore) r.st = 'couvert';
      else r.st = 'ext';
      vols.push(r);
    }
    // plusieurs vols le même jour : l'heure la plus tardive couvre tout le monde
    const days = {};
    for (const r of vols.filter(r => r.st === 'ext')) { const k = days[r.d] ||= { d: r.d, vols: [], tdsEnd: r.tdsEnd, closeBefore: r.closeBefore, close: r.closeBefore || 0 }; k.vols.push(r); k.close = Math.max(k.close, r.need.close); }
    return { vols, ign, days: Object.values(days).sort((a, b) => a.d < b.d ? -1 : 1) };
  }
  // texte du mail : modèle = { debut, accord, heure, refus, fin } ; {vols} → « le vol suivant : … » ; {heure} → 20h45
  const hFr = m => F(m).replace(':', 'h');
  const JN = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
  const dFr = d => { const [y, mo, da] = d.split('-').map(Number); return JN[new Date(Date.UTC(y, mo - 1, da)).getUTCDay()] + ' ' + pad(da) + '/' + pad(mo); };
  const volsTxt = (list) => (list.length > 1 ? 'les vols suivants :' : 'le vol suivant :') + '\n' + list.map(r => line(r)).join('\n');
  function mail(tpl, ok, ko) {
    const t = Object.assign({}, MAIL0, tpl || {}), parts = [t.debut];
    const byDay = {}; for (const r of ok) (byDay[r.d] ||= []).push(r);
    const ds = Object.keys(byDay).sort();
    if (ds.length === 1) { const L = byDay[ds[0]]; parts.push(t.accord.replace('{vols}', volsTxt(L)), t.heure.replace('{heure}', hFr(Math.max(...L.map(r => r.dayClose || r.need.close))))); }
    else if (ds.length > 1) { parts.push(t.accord.replace('{vols}', ok.length > 1 ? 'les vols suivants :' : 'le vol suivant :').trim());
      for (const d of ds) { const L = byDay[d]; parts.push(dFr(d) + ' :\n' + L.map(r => line(r)).join('\n') + '\n' + t.heure.replace('{heure}', hFr(Math.max(...L.map(r => r.dayClose || r.need.close))))); } }
    if (ko.length) parts.push(t.refus.replace('{vols}', volsTxt(ko)));
    parts.push(t.fin);
    return parts.filter(s => s && s.trim()).join('\n\n');
  }
  const MAIL0 = { debut: 'Ia ora na,', accord: 'Accord ATS de Bora Bora pour {vols}', heure: 'Les services ATS de Bora Bora seront assurés jusqu\'à {heure} LT.', refus: 'Refus ATS de Bora Bora pour {vols}', fin: 'Cordialement,' };
  // ligne du vol telle qu'écrite dans la notification (pour le mail)
  const line = v => v.label + ' ' + v.route + (v.deg && v.deg.inline ? ' ' + v.deg.inline : '');
  const api = { rowsHtml, docxRows, atsCase, IATA, oaci, iataOf, dateOf, isNotif, htmlText, docxText, route, parse, needs, analyse, mail, MAIL0, line, dFr, F, P };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else g.ExtNotif = api;
})(typeof window !== 'undefined' ? window : globalThis);

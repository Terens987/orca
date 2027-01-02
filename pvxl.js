/* ORCA — lecture des PV Excel (une feuille par jour : LUN…DIM) pour la phase de transition.
   Tout se passe dans le navigateur : le fichier n'est envoyé nulle part. */
(function () {
  // ---------- lecture d'un .xlsx (zip) sans bibliothèque
  async function unzip(buf) {
    const dv = new DataView(buf), u8 = new Uint8Array(buf), out = {};
    let eocd = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error('Fichier Excel illisible');
    let p = dv.getUint32(eocd + 16, true); const n = dv.getUint16(eocd + 10, true);
    const dec = new TextDecoder();
    for (let k = 0; k < n; k++) {
      const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
      const name = dec.decode(u8.subarray(p + 46, p + 46 + nl));
      p += 46 + nl + el + cl;
      if (!/^xl\/(workbook\.xml|sharedStrings\.xml|styles\.xml|_rels\/workbook\.xml\.rels|worksheets\/sheet\d+\.xml)$/.test(name)) continue;
      const start = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true), data = u8.subarray(start, start + csize);
      let bytes = data;
      if (method === 8) bytes = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
      out[name] = dec.decode(bytes);
    }
    return out;
  }
  const xml = s => new DOMParser().parseFromString(s, 'application/xml');
  async function readBook(buf) {
    const f = await unzip(buf);
    const ss = f['xl/sharedStrings.xml'] ? [...xml(f['xl/sharedStrings.xml']).getElementsByTagName('si')].map(si => [...si.getElementsByTagName('t')].map(t => t.textContent).join('')) : [];
    const rels = {}; for (const r of xml(f['xl/_rels/workbook.xml.rels']).getElementsByTagName('Relationship')) rels[r.getAttribute('Id')] = r.getAttribute('Target').replace(/^\/?(xl\/)?/, 'xl/');
    const sheets = {};
    for (const s of xml(f['xl/workbook.xml']).getElementsByTagName('sheet')) {
      const path = rels[s.getAttribute('r:id') || s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id')];
      if (!f[path]) continue;
      const cells = {};
      for (const c of xml(f[path]).getElementsByTagName('c')) {
        const t = c.getAttribute('t'), v = c.getElementsByTagName('v')[0], is = c.getElementsByTagName('is')[0];
        let val = null;
        if (t === 's' && v) val = ss[+v.textContent];
        else if (t === 'inlineStr' && is) val = is.textContent;
        else if (t === 'str' && v) val = v.textContent;
        else if (t === 'b' && v) val = v.textContent === '1';
        else if (v) val = +v.textContent;
        if (val !== null && val !== '') cells[c.getAttribute('r')] = val;
      }
      // cellule d'heure fusionnée sur plusieurs lignes (ex. « 2130-2200 » pour 3 feux d'artifice) : chaque ligne reprend l'heure
      for (const mc of xml(f[path]).getElementsByTagName('mergeCell')) {
        const g = (mc.getAttribute('ref') || '').match(/^A(\d+):A(\d+)$/); if (!g || cells['A' + g[1]] == null) continue;
        for (let r = +g[1] + 1; r <= +g[2]; r++) if (cells['A' + r] == null) cells['A' + r] = cells['A' + g[1]];
      }
      sheets[s.getAttribute('name')] = cells;
    }
    return sheets;
  }

  // ---------- conversion d'une feuille PV en journée ORCA (mêmes règles que l'import historique)
  const pad = n => String(n).padStart(2, '0');
  const hm = v => {
    if (v == null) return null;
    if (typeof v === 'number') {
      if (v > 0 && v < 1) { const m = Math.round(v * 1440); return pad(Math.floor(m / 60) % 24) + ':' + pad(m % 60); }
      if (v >= 100 && v < 2400 && Number.isInteger(v)) return pad(Math.floor(v / 100)) + ':' + pad(v % 100);
      return null;
    }
    const s = String(v).trim(), m = s.match(/^(\d{1,2})[:h](\d{2})/) || s.match(/^(\d{2})(\d{2})/);
    return m ? pad(+m[1]) + ':' + m[2] : null;
  };
  const mins = t => { const [h, m] = t.split(':'); return +h * 60 + +m; };
  const excelDate = v => { if (typeof v !== 'number') return null; const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86400000); return d.toISOString().slice(0, 10); };

  function parseSheet(cells) {
    const iso = excelDate(cells.C5); if (!iso) return null;
    const pre = 'h' + iso, maxRow = Math.max(...Object.keys(cells).map(k => +k.replace(/^[A-Z]+/, '')));
    const day = { imported: 1, prise: {}, events: [], insp: {}, ats: [] }, ctrls = [];
    let fin = null, isoEnd = null, lastT = null, afterFin = false, inspN = 0, priseT = null;
    for (let r = 6; r <= maxRow; r++) {
      const a = cells['A' + r], b = cells['B' + r] != null ? String(cells['B' + r]).trim() : '', t = hm(a);
      if (!b && !t) continue;
      const low = b.toLowerCase(), after = () => b.includes(':') ? b.split(':').slice(1).join(':').trim() : '';
      if (low.startsWith('prise de service')) { lastT = priseT = t; continue; }
      if (low.startsWith('contrôle quotidien')) { day.prise.controle = after(); continue; }
      if (low.startsWith('situation opérationnelle')) { day.prise.situation = after(); continue; }
      if (/^\d(ère|ème|e) relève/.test(low)) { lastT = t || lastT; continue; }
      if (low.startsWith('controleur') || low.startsWith('contrôleur')) {
        const m = b.match(/CONTR[OÔ]LEUR\s*(\d)\s*:\s*([A-Z]{3})\s*\((.*)\)/i);
        if (m) ctrls.push({ tri: m[2].toUpperCase(), role: 'J' + m[1], segs: m[3].split('//').map(p => { const [s, e] = p.split('-').map(x => x.trim()); return { s: hm(s) || s, e: hm(e) || e }; }) });
        continue;
      }
      if (low.startsWith('inspection de piste')) { const com = after(); if (t || com) day.insp[inspN === 0 ? 'im' : 'ia'] = { time: t || '', comment: com, by: 'import' }; inspN++; continue; }
      if (low.startsWith('fin de service')) { fin = t; afterFin = true; lastT = t || lastT; const m = b.match(/iso\s*(\d{1,2}):?(\d{2})/i); isoEnd = m ? pad(+m[1]) + ':' + m[2] : null; continue; }
      if (/^pv s-?\d*/.test(low)) { day.pvSent = { time: '', by: '', file: '(import)' }; continue; }
      if (low.startsWith('essais icom')) { (day.lundiDone ||= {})['Essais ICOM, VHF secours, HF'] = { time: '', res: after() || b.replace(/^essais\s*/i, ''), by: '' }; continue; }
      if (low.startsWith('essai si')) { const ge = b.match(/GE\s*(\d)/i); (day.lundiDone ||= {})['Essai SI 30 min, GE1 pour la semaine'] = { time: '', res: /RAS/.test(b) ? 'RAS' : b, by: '', ge: ge ? 'GE' + ge[1] : 'GE1' }; continue; }
      if (/^(test|essai) pcl/.test(low)) { (day.lundiDone ||= {})['Essai PCL'] = { time: '', res: b.replace(/^(test|essai) pcl\s*/i, '') || 'RAS', by: '' }; continue; }
      // après la fin de service, une ligne sans heure est une extension seulement si elle parle d'un vol (indicatif, Dég, ETOT…) ; sinon c'est un événement (feux d'artifice, info…)
      const vol = /^Dég\b|\bCHTR\b|\bET[AO]T?\b|\b[A-Z]{2,4}\d{1,4}[A-Z]{0,2}\b|\bF-?O[A-Z]{3}\b|\bN\d{1,5}[A-Z]{0,2}\b/.test(b) || !/[a-zà-ÿ]{3,}/.test(b);
      if (afterFin && a == null && b && vol && !/artifice/i.test(b)) {
        const m = b.match(/^(?:Dég\s+)?([A-Z0-9]+(?:\s+AIR\s+ARCHIPEL)?)/), mv = b.match(/Dég\s*:\s*[A-Z]{4}\s*(\d{2}):?(\d{2})/) || b.match(/ETOT\s*(\d{2}):?(\d{2})/) || b.match(/\b(?:NT|NC|NW|PH|PK)[A-Z]{2}\s+(\d{2}):?(\d{2})/);   // code OACI du terrain (NTTB, …)
        day.ats.push({ id: pre + 'e', type: 'ext', vol: m ? m[1] : b, mvt: mv ? mv[1] + ':' + mv[2] : fin, fact: /Dég/.test(b) ? 'deg' : 'dec', by: 'import', prev: '', imported: 1, vfy: 0 });
        continue;
      }
      let txt = b; if (typeof a === 'string' && /^\d{3,4}-\d{3,4}$/.test(a.trim())) txt = a.trim() + ' ' + b;
      if (t) lastT = t;
      const ev = { id: pre + day.events.length, time: t || lastT || priseT || '', text: txt, author: '(PV)', at: 'import' };
      // RCC = RWYCC (Runway Condition Code) : reconnu comme une mise à jour du RWYCC
      const rc = txt.match(/^\s*(?:RCC|RWYCC)\b\s*:?\s*(\d)(?:\s*\/\s*(\d)\s*\/\s*(\d))?\s*(.*)$/i);
      if (rc) { if (!t) ev.notime = 1; ev.rwycc = rc[2] ? [rc[1], rc[2], rc[3]].join('/') : [rc[1], rc[1], rc[1]].join('/'); ev.note = rc[4].replace(/^[:\-–\s]+/, ''); ev.text = 'RWYCC ' + ev.rwycc + (ev.note ? ' : ' + ev.note : ''); }
      day.events.push(ev);
    }
    for (const c of ctrls) {
      const s = c.segs;
      // ISO : raccourcit le créneau qui contient l'heure ISO (fin de service), jamais un rappel plus tard (MEDEVAC…)
      if (c.role === 'J2' && isoEnd) { const g = s.find(x => /^\d\d:\d\d$/.test(x.s) && /^\d\d:\d\d$/.test(x.e) && mins(x.s) < mins(isoEnd) && mins(x.e) > mins(isoEnd)); if (g) g.e = isoEnd; }
      c.bonus = s.length > 1 ? mins(s[1].s) - mins(s[0].e) : 0;
    }
    day.tds = { ctrls: ctrls.map(c => ({ tri: c.tri, role: c.role, bonus: c.bonus, segs: c.segs })) };
    if (fin && isoEnd && !day.ats.length) day.ats.push({ id: pre + 'e', type: 'ext', vol: '', mvt: fin, fact: 'deg', by: 'import', prev: '', imported: 1, vfy: 0 });
    for (const k of ['events', 'ats']) if (!day[k].length) delete day[k];
    if (!Object.keys(day.insp).length) delete day.insp;
    // feuille encore vide (jour à venir) : rien à importer
    const filled = (day.events || []).length || (day.ats || []).length || day.insp || day.lundiDone || day.pvSent;
    return { iso, day, filled: !!filled, ctrls: ctrls.map(c => c.tri) };
  }

  // lecture « riche » : texte sans les passages barrés + couleur de police de la cellule (rouge, bleu, gris), pour les fichiers où la mise en forme a un sens
  const colCls = c => { if (!c) return '';
    const rgb = (c.getAttribute('rgb') || '').toUpperCase().slice(-6), th = c.getAttribute('theme'), tint = +(c.getAttribute('tint') || 0);
    if (rgb) { const r = parseInt(rgb.slice(0, 2), 16), g = parseInt(rgb.slice(2, 4), 16), b = parseInt(rgb.slice(4, 6), 16);
      if (r > 180 && g < 90 && b < 90) return 'rouge'; if (b > 150 && r < 90) return 'bleu'; if (Math.abs(r - g) < 16 && Math.abs(g - b) < 16 && r > 70 && r < 200) return 'gris'; return ''; }
    if ((th === '0' || th === '1') && tint < -0.2 || (th === '1' || th === '0') && tint > 0.3) return 'gris'; return ''; };
  async function readRich(buf) {
    const f = await unzip(buf), X = n => n ? [...n.childNodes].filter(x => x.nodeType === 1) : [];
    const st = f['xl/styles.xml'] ? xml(f['xl/styles.xml']) : null;
    const fonts = st ? X(st.getElementsByTagName('fonts')[0]).map(fn => ({ col: colCls(fn.getElementsByTagName('color')[0]), strike: !!fn.getElementsByTagName('strike')[0] && fn.getElementsByTagName('strike')[0].getAttribute('val') !== '0' })) : [];
    const xfs = st ? X(st.getElementsByTagName('cellXfs')[0]).map(x => fonts[+x.getAttribute('fontId')] || {}) : [];
    // texte riche : liste de morceaux { t, sk } ; sk = barré (true/false), ou null si le morceau suit la police de la cellule
    const runs = si => { const R = [...si.getElementsByTagName('r')]; if (!R.length) return [{ t: [...si.getElementsByTagName('t')].map(t => t.textContent).join(''), sk: null }];
      return R.map(r => { const pr = r.getElementsByTagName('rPr')[0], sk = pr ? pr.getElementsByTagName('strike')[0] : null; return { t: [...r.getElementsByTagName('t')].map(x => x.textContent).join(''), sk: pr ? !!sk && sk.getAttribute('val') !== '0' : null }; }); };
    const keep = (R, base) => { let txt = '', cut = false; for (const x of R) { if (x.sk == null ? base : x.sk) { cut = true; continue; } txt += x.t; } return { txt, cut }; };
    const ss = f['xl/sharedStrings.xml'] ? [...xml(f['xl/sharedStrings.xml']).getElementsByTagName('si')].map(runs) : [];
    const rels = {}; for (const r of xml(f['xl/_rels/workbook.xml.rels']).getElementsByTagName('Relationship')) rels[r.getAttribute('Id')] = r.getAttribute('Target').replace(/^\/?(xl\/)?/, 'xl/');
    const sheets = {};
    for (const s of xml(f['xl/workbook.xml']).getElementsByTagName('sheet')) {
      const path = rels[s.getAttribute('r:id') || s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id')];
      if (!f[path]) continue; const cells = {};
      for (const c of xml(f[path]).getElementsByTagName('c')) {
        const t = c.getAttribute('t'), v = c.getElementsByTagName('v')[0], is = c.getElementsByTagName('is')[0], fo = xfs[+(c.getAttribute('s') || 0)] || {};
        let val = null, cut = false;
        if ((t === 's' && v) || (t === 'inlineStr' && is)) { const o = keep(t === 's' ? ss[+v.textContent] || [] : runs(is), !!fo.strike); val = o.txt; cut = o.cut; }
        else if (t === 'str' && v) val = fo.strike ? '' : v.textContent; else if (t === 'b' && v) val = v.textContent === '1'; else if (v) val = +v.textContent;
        if ((val !== null && val !== '') || fo.col) cells[c.getAttribute('r')] = { v: val === '' ? null : val, col: fo.col || '', cut };
      }
      sheets[s.getAttribute('name')] = cells;
    }
    return sheets;
  }
  window.readXlsxRich = readRich;
  window.readXlsxBook = readBook;   // lecture brute d'un classeur (feuilles → cellules), utilisée aussi par la comparaison des heures
  window.parsePVxlsx = async buf => {
    const sheets = await readBook(buf), out = [];
    for (const n of ['LUN', 'MAR', 'MER', 'JEU', 'VEN', 'SAM', 'DIM']) if (sheets[n]) { const r = parseSheet(sheets[n]); if (r) out.push(r); }
    if (!out.length) throw new Error('Aucune feuille de PV reconnue (LUN…DIM)');
    return out;
  };
})();

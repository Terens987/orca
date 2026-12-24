const SC = () => ((window.CABB && window.CABB.SITE) || { code: 'NTTB' }).code;
// =====================================================================
// EXPORT EXCEL DU PV DE LA SEMAINE (format du PV habituel : un onglet par jour)
// Fichier .xlsx écrit directement dans le navigateur, sans connexion.
// =====================================================================
(function () {
  let S, viewPV, C, F, D, DH, E, longDate, shortDate, weekNo, tdsFor, weekOff;
  // ---------- ZIP (sans compression) ----------
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = b => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  function zip(files) {
    const enc = new TextEncoder(), parts = [], cd = []; let off = 0;
    for (const [name, txt] of files) {
      const nm = enc.encode(name), data = txt instanceof Uint8Array ? txt : enc.encode(txt), crc = crc32(data);
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
      h.setUint16(10, 0, true); h.setUint16(12, 0x21, true); h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true);
      h.setUint16(26, nm.length, true); h.setUint16(28, 0, true);
      parts.push(new Uint8Array(h.buffer), nm, data);
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
      c.setUint16(12, 0, true); c.setUint16(14, 0x21, true); c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true);
      c.setUint16(28, nm.length, true); c.setUint32(42, off, true);
      cd.push(new Uint8Array(c.buffer), nm);
      off += 30 + nm.length + data.length;
    }
    const cdLen = cd.reduce((t, p) => t + p.length, 0);
    const e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, cdLen, true); e.setUint32(16, off, true);
    return new Blob([...parts, ...cd, new Uint8Array(e.buffer)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }

  const LOGO = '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';
  // ---------- XLSX ----------
  const x = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
  const colL = i => { let s = ''; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
  // styles : 0 normal · 1 titre gras centré encadré · 2 heure centrée · 3 texte à gauche (retour à la ligne) · 4 gras gauche · 5 en-tête gris · 6 texte orange (hors horaires) · 7 texte rouge (MEDEVAC)
  const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="7"><font><sz val="11"/><name val="Arial"/></font><font><b/><sz val="11"/><name val="Arial"/></font><font><sz val="11"/><color rgb="FFC05A00"/><name val="Arial"/></font><font><sz val="11"/><color rgb="FFC62828"/><name val="Arial"/></font><font><i/><sz val="10"/><color rgb="FF5B6672"/><name val="Arial"/></font><font><sz val="11"/><color rgb="FF0070C0"/><name val="Arial"/></font><font><sz val="11"/><color rgb="FFE26B0A"/><name val="Arial"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEDEFF2"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="4"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"/><right style="thin"/><top style="thin"/><bottom style="thin"/><diagonal/></border><border><left style="thin"/><right style="thin"/><top/><bottom/><diagonal/></border><border><left style="thin"/><right style="thin"/><top/><bottom style="thin"/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="20">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="1" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="2" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="3" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="left" vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="0" fillId="0" borderId="2" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="2" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="top" wrapText="1"/></xf><xf numFmtId="0" fontId="5" fillId="0" borderId="2" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="top" wrapText="1"/></xf><xf numFmtId="0" fontId="6" fillId="0" borderId="2" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="top" wrapText="1"/></xf><xf numFmtId="0" fontId="3" fillId="0" borderId="2" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="top" wrapText="1"/></xf><xf numFmtId="0" fontId="6" fillId="0" borderId="2" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf><xf numFmtId="0" fontId="5" fillId="0" borderId="2" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="3" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="top"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf><xf numFmtId="0" fontId="3" fillId="0" borderId="2" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

  // rows : [[{v, s}], ...] ; cols : largeurs ; merges : ['A1:A3']
  function sheetXML({ rows, cols, merges = [], landscape = false, logo = false }) {
    const r = rows.map((row, i) => {
      if (!row) return '';
      const cells = row.map((c, j) => {
        if (c == null) return '';
        const ref = colL(j) + (i + 1), s = c.s || 0;
        if (c.v === '' || c.v == null) return `<c r="${ref}" s="${s}"/>`;
        if (typeof c.v === 'number') return `<c r="${ref}" s="${s}"><v>${c.v}</v></c>`;
        return `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${x(c.v)}</t></is></c>`;
      }).join('');
      return `<row r="${i + 1}">${cells}</row>`;
    }).join('');
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
<cols>${cols.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>
<sheetData>${r}</sheetData>
${merges.length ? `<mergeCells count="${merges.length}">${merges.map(m => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : ''}
<printOptions horizontalCentered="1"/>
<pageMargins left="0.6" right="0.6" top="0.6" bottom="0.6" header="0.3" footer="0.3"/>
<pageSetup paperSize="9" orientation="${landscape ? 'landscape' : 'portrait'}" fitToWidth="1" fitToHeight="0"/>${logo ? '<drawing r:id="rId1"/>' : ''}
</worksheet>`;
  }
  function workbook(sheets) {
    const files = [
      ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((s, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
      ['_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
      ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${x(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
      ['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((s, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
      ['xl/styles.xml', STYLES],
      ...sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheetXML(s)])
    ];
    const lg = sheets.map((s, i) => s.logo ? i + 1 : 0).filter(Boolean);
    if (lg.length) {
      files.push(['xl/media/logo.jpeg', Uint8Array.from(atob(LOGO), c => c.charCodeAt(0))]);
      for (const n of lg) {
        files.push([`xl/worksheets/_rels/sheet${n}.xml.rels`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing${n}.xml"/></Relationships>`]);
        files.push([`xl/drawings/_rels/drawing${n}.xml.rels`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/logo.jpeg"/></Relationships>`]);
        files.push([`xl/drawings/drawing${n}.xml`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><xdr:twoCellAnchor editAs="oneCell"><xdr:from><xdr:col>0</xdr:col><xdr:colOff>28575</xdr:colOff><xdr:row>0</xdr:row><xdr:rowOff>38100</xdr:rowOff></xdr:from><xdr:to><xdr:col>0</xdr:col><xdr:colOff>571500</xdr:colOff><xdr:row>2</xdr:row><xdr:rowOff>171450</xdr:rowOff></xdr:to><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="2" name="Logo SNA"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId1"/><a:srcRect r="21710"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="28575" y="38100"/><a:ext cx="542925" cy="514350"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:twoCellAnchor></xdr:wsDr>`]);
      }
      files[0][1] = files[0][1].replace('<Default Extension="xml"', '<Default Extension="jpeg" ContentType="image/jpeg"/><Default Extension="xml"').replace('</Types>', lg.map(n => `<Override PartName="/xl/drawings/drawing${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`).join('') + '</Types>');
    }
    return zip(files);
  }

  // ---------- Contenu du PV ----------
  const DAYS = ['LUN', 'MAR', 'MER', 'JEU', 'VEN', 'SAM', 'DIM'];
  const clean = t => String(t || '').replace(/↺\s*\d+/g, '').replace(/\s+/g, ' ').trim();
  // lecture du PV tel qu'il est affiché dans l'application (mêmes lignes, même ordre)
  function pvLines(dt) {
    const html = window.CABB.withDate(dt, () => viewPV());
    const box = document.createElement('div'); box.innerHTML = html;
    box.querySelectorAll('.hbtn,.xbtns,.gesel,.xpill,button').forEach(n => n.remove());
    box.querySelectorAll('br').forEach(n => n.replaceWith(' · '));
    const out = [];
    box.querySelectorAll('.tl > .ti, .tl > .tlnight').forEach(n => {
      if (n.classList.contains('tlnight')) { out.push({ night: clean(n.textContent) }); return; }
      const tt = n.querySelector('.tt'), lb = n.querySelector('.lb'), det = n.querySelector('.det'), ob = n.querySelector('textarea.tob');
      let time = tt ? clean(tt.innerText || tt.textContent).replace(/\(iso/, ' (iso') : '', iso = '';
      { const m = time.match(/^(\S+)\s*\(iso ([^)]+)\)/); if (m) { time = m[1]; iso = m[2]; } }
      if (time === '—') time = '';
      let label = clean(lb && lb.textContent).replace(/ à faire$/, ' : non fait');
      let d = clean(det && det.textContent);
      if (/oucher/.test(d)) d = d.split('·').map(s => s.trim()).filter(s => !/oucher/.test(s)).join(' · ');
      if (/^À faire$/.test(d)) d = 'non renseignée';
      if (/^À compléter/.test(d)) d = d.replace(/^À compléter :/, 'non renseigné :').split(' · ')[0];
      const kind = [...n.classList].find(c => c.startsWith('k-')) || '';
      if (iso) d = (d ? d + ' · ' : '') + 'iso ' + iso;
      out.push({ time, text: d ? `${label} : ${d}` : label, obs: ob ? ob.value || ob.textContent : '', kind, hasx: n.classList.contains('hasx') });
    });
    return out;
  }
  const pvNumber = mon => `PV-${mon.slice(2, 4)}-${String(weekNo(mon)).padStart(3, '0')} DCA-${SC()}`;
  const ddmm = dt => dt.slice(8, 10) + dt.slice(5, 7);

  function daySheet(dt, i, num) {
    const r = C(dt), rows = [], merges = ['A1:A3', 'A5:A6', 'B5:B6', 'C5:C6'];
    rows[0] = [{ v: '', s: 1 }, { v: 'Service de la Navigation Aérienne PF', s: 1 }, { v: '', s: 1 }];
    rows[1] = [{ v: '', s: 1 }, { v: 'DCA_' + SC(), s: 1 }, { v: num, s: 1 }];
    rows[2] = [{ v: '', s: 1 }, { v: 'PROCES VERBAL JOURNALIER AERODROME DE BORA BORA', s: 1 }, { v: 'Page ' + (i + 1), s: 1 }];
    rows[4] = [{ v: 'Heures LT', s: 1 }, { v: 'Libellés', s: 1 }, { v: longDate(dt), s: 1 }];
    rows[5] = [{ v: '', s: 1 }, { v: '', s: 1 }, { v: '', s: 1 }];
    if (r.empty) {
      rows.push([{ v: '', s: 2 }, { v: 'Pas de TdS saisi pour ce jour.', s: 3 }, { v: '', s: 3 }]);
    } else {
      let nrel = 0;
      const ORD = ['1ère', '2ème', '3ème', '4ème', '5ème'];
      for (const l of pvLines(dt)) {
        if (l.night) { rows.push([{ v: '', s: 10 }, { v: l.night, s: 14 }, { v: '', s: 11 }]); continue; }
        let st = 11, ts = 10, text = l.text;
        if (l.kind === 'k-insp' || l.kind === 'k-lundi') { st = 12; ts = 16; }
        if (l.kind === 'k-rel') { st = 13; ts = 15; text = `${ORD[nrel++] || (nrel + 'ème')} relève (${text.replace(/^Relève\s*/, '')})`; }
        if (l.hasx) { st = 13; ts = 15; }
        if (l.kind === 'k-med' || l.kind === 'k-medfin') { st = 14; ts = 19; }
        // prise de service : sur 3 lignes comme le PV habituel (prise, contrôle quotidien, situation opérationnelle)
        if (l.kind === 'k-prise' && /Contrôle quotidien/.test(text)) {
          const [head, ...rest] = text.split(' : '), parts = rest.join(' : ').split(' · ');
          rows.push([{ v: l.time, s: ts }, { v: head, s: st }, { v: l.obs, s: 11 }]);
          parts.forEach(p => rows.push([{ v: '', s: 10 }, { v: p, s: 11 }, { v: '', s: 11 }]));
          continue;
        }
        rows.push([{ v: l.time, s: ts }, { v: text, s: st }, { v: l.obs, s: 11 }]);
      }
      while (rows.length < 40) rows.push([{ v: '', s: 10 }, { v: '', s: 11 }, { v: '', s: 11 }]);
      rows.push([{ v: '', s: 17 }, { v: '', s: 17 }, { v: '', s: 17 }]);
      rows.push(null);
      r.vac.forEach((v, k) => {
        const ws = v.work.filter(w => w.e != null);
        const amp = ws.length ? Math.max(...ws.map(w => w.e)) - Math.min(...ws.map(w => w.s)) : 0;
        rows.push([null, { v: `CONTROLEUR ${k + 1} : ${v.tri} (${ws.map(w => F(w.s) + '-' + F(w.e)).join(' // ')})`, s: 18 }]);
        rows.push([null, { v: `${D(amp)} de service dont ${D(Math.max(0, amp - v.effective))} de pause : ${D(v.effective)} effectif (${DH(v.effective)})`, s: 18 }]);
      });
      if (r.warn && r.warn.length) { rows.push(null); r.warn.forEach(w => rows.push([null, { v: 'Remarque : ' + w, s: 8 }])); }
    }
    return { name: DAYS[i], rows, cols: [12.66, 90.66, 30.66], merges, logo: true };
  }
  function recapSheet(days, num) {
    const rows = [], head = ['Jour', 'Contrôleurs', 'Ouverture ATS', 'Fermeture ATS', 'Hors horaires TdS', 'MEDEVAC', 'Événements', 'Travail effectif'];
    rows[0] = [{ v: num + ' — récapitulatif de la semaine', s: 4 }];
    rows[2] = head.map(h => ({ v: h, s: 5 }));
    for (const dt of days) {
      const r = C(dt);
      if (r.empty) { rows.push([{ v: longDate(dt), s: 3 }, { v: 'Pas de TdS', s: 3 }, ...Array(6).fill({ v: '', s: 3 })]); continue; }
      const hx = []; if (r.mainOuv) hx.push(`Ouverture anticipée −${D(r.tdsStart - r.openReal)} (${r.mainOuv.vol || ''})`); if (r.mainExt && r.closeInitial > r.tdsEnd) hx.push(`Extension +${D(r.closeInitial - r.tdsEnd)} (${r.mainExt.vol || ''})`);
      const med = (r.meds || []).map(m => `${m.ind || '?'} : BRIA ${F(m.briaMin)}${m.totMin != null ? ' · TOT ' + F(m.totMin) : ''}${m.finMin != null ? ' · fermeture ' + F(m.finMin) : ' · à compléter'}`);
      const ev = ((S.days[dt] || {}).events || []).length;
      rows.push([{ v: longDate(dt), s: 3 }, { v: r.vac.map(v => v.tri).join(' / '), s: 3 }, { v: F(r.openReal) + (r.mainOuv ? ` (iso ${F(r.tdsStart)})` : ''), s: 2 }, { v: F(r.closeFinal || r.closeInitial) + ((r.closeFinal || r.closeInitial) !== r.tdsEnd ? ` (iso ${F(r.tdsEnd)})` : ''), s: 2 }, { v: hx.join(' · '), s: 6 }, { v: med.join(' | '), s: 7 }, { v: ev || '', s: 2 }, { v: r.vac.map(v => `${v.tri} ${D(v.effective)} (${DH(v.effective)})`).join(' · '), s: 3 }]);
    }
    rows.push(null, [{ v: `Fichier généré par ORCA le ${new Date().toLocaleString('fr-FR')} par ${S.user || '?'}.`, s: 8 }]);
    return { name: 'Récap', rows, cols: [28, 14, 18, 22, 34, 46, 12, 40], landscape: true };
  }

  // onglet TdS : réalisé de la semaine, même grille que le TdS habituel (J1 / J2 par jour)
  function tdsSheet(days, num) {
    const t0 = typeof tdsFor === 'function' ? tdsFor(days[0]) : null, w = t0 && t0.week;
    const NOMS = ['LUNDI', 'MARDI', 'MERCREDI', 'JEUDI', 'VENDREDI', 'SAMEDI', 'DIMANCHE'];
    const h2 = m => Math.round(m / 60 * 100) / 100;
    const rows = [], merges = [];
    const W = 1 + 21; // colonnes A..V
    rows[0] = [{ v: 'NAVIGATION AERIENNE', s: 9 }]; rows[0][9] = { v: 'TABLEAU DE SERVICE (réalisé)', s: 9 }; rows[0][17] = { v: 'Aérodrome de BORA BORA', s: 9 };
    rows[1] = [{ v: 'DIVISION CIRCULATION AERIENNE', s: 9 }]; rows[1][9] = { v: 'CONTROLEUR', s: 9 }; rows[1][17] = { v: t0 ? `${t0.doc.ref || ''}${t0.doc.version ? ' - ' + t0.doc.version : ''}` : '', s: 9 };
    rows[2] = [{ v: num, s: 8 }];
    const L = ['Prise de service', 'Début de pause', 'Fin de pause', 'Fin de service', 'Reprise MEDEVAC', 'Amplitude (h)', 'Pause (h)', 'Travail effectif (h)', 'Date / contrôleur'];
    rows[4] = [{ v: '', s: 5 }]; rows[5] = [{ v: '', s: 5 }];
    L.forEach((l, k) => { rows[6 + k] = [{ v: l, s: 4 }]; });
    let vol = 0;
    days.forEach((dt, i) => {
      const c0 = 1 + i * 3, r = C(dt);
      rows[4][c0] = { v: NOMS[i], s: 5 }; rows[4][c0 + 1] = { v: '', s: 5 }; rows[4][c0 + 2] = { v: '', s: 5 };
      merges.push(`${colL(c0)}5:${colL(c0 + 2)}5`);
      rows[5][c0] = { v: 'Jour', s: 5 }; rows[5][c0 + 1] = { v: 'J1', s: 5 }; rows[5][c0 + 2] = { v: 'J2', s: 5 };
      rows[14][c0] = { v: shortDate(dt), s: 2 };
      if (r.empty) return;
      vol += r.atsReal || 0;
      rows[11][c0] = { v: h2(Math.max(0, (r.closeFinal || r.closeInitial) - r.openReal)), s: 2 };
      ['J1', 'J2'].forEach((role, j) => {
        const v = r.vac.find(z => z.role === role) || r.vac[j]; if (!v) return;
        const col = c0 + 1 + j, ws = v.work.filter(z => z.e != null).sort((p, q) => p.s - q.s);
        const day = ws.filter(z => z.kind !== 'med'), med = ws.filter(z => z.kind === 'med');
        const amp = ws.length ? Math.max(...ws.map(z => z.e)) - Math.min(...ws.map(z => z.s)) : 0;
        const put = (k, val, s = 2) => { rows[6 + k][col] = { v: val, s }; };
        if (day[0]) put(0, F(day[0].s));
        if (day.length > 1) { put(1, F(day[0].e)); put(2, F(day[1].s)); }
        if (day.length) put(3, F(day[day.length - 1].e), day[day.length - 1].e > r.tdsEnd ? 6 : 2);
        if (med.length) put(4, med.map(z => F(z.s) + '-' + F(z.e)).join(' // '), 7);
        put(5, h2(amp)); put(6, h2(Math.max(0, amp - v.effective))); put(7, h2(v.effective)); put(8, v.tri, 1);
      });
    });
    rows[4][23] = { v: 'Volume ATS (h) :', s: 9 }; rows[4][24] = { v: Math.round(vol / 60 * 100) / 100, s: 2 };
    rows[13] = rows[13] || []; rows[13][23] = { v: 'BUREAU', s: 5 }; rows[13][24] = { v: 'ABSENTS', s: 5 }; rows[13][25] = { v: 'CHEF CA', s: 5 };
    rows[14][23] = { v: w ? (w.bureau || []).join(' / ') : '', s: 2 }; rows[14][24] = { v: typeof weekOff === 'function' ? weekOff(days[0], w).join(' / ') : '', s: 2 }; rows[14][25] = { v: w ? w.chef || '' : '', s: 2 };
    for (const r of rows) if (r) for (let k = 0; k < r.length; k++) if (r[k] === undefined) r[k] = null;
    return { name: 'TdS', rows, cols: [22, ...Array(21).fill(9.5), 3, 16, 16, 12], merges, landscape: true };
  }

  // onglet « Horaires de svc » : heures de service réelles de chaque contrôleur
  function horSheet(days, num) {
    const NOMS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
    const rows = [[{ v: num + ' — heures de service (LT)', s: 9 }], null];
    rows.push(['Jour', 'ATCO', 'Contrôleur', 'Ouverture anticipée', 'Prise de service', 'Pause', '', 'Fin de service', 'Fermeture retardée', 'Reprise MEDEVAC', 'Travail effectif'].map(v => ({ v, s: 5 })));
    days.forEach((dt, i) => {
      const r = C(dt);
      if (r.empty) { rows.push([{ v: NOMS[i] + ' ' + shortDate(dt), s: 3 }, { v: 'Pas de TdS', s: 3 }]); return; }
      ['J1', 'J2'].forEach((role, j) => {
        const v = r.vac.find(z => z.role === role) || r.vac[j]; if (!v) return;
        const ws = v.work.filter(z => z.e != null).sort((p, q) => p.s - q.s), dayw = ws.filter(z => z.kind !== 'med'), med = ws.filter(z => z.kind === 'med');
        const first = dayw[0], lastw = dayw[dayw.length - 1];
        rows.push([{ v: j ? '' : NOMS[i] + ' ' + shortDate(dt), s: 4 }, { v: role, s: 2 }, { v: v.tri, s: 2 },
          { v: role === 'J1' && r.mainOuv ? F(r.openReal) : '', s: 6 }, { v: first ? F(first.s) : '', s: 2 },
          { v: dayw.length > 1 ? F(dayw[0].e) : '', s: 2 }, { v: dayw.length > 1 ? F(dayw[1].s) : '', s: 2 },
          { v: lastw ? F(lastw.e) : '', s: 2 }, { v: lastw && lastw.e > r.tdsEnd ? F(lastw.e) : '', s: 6 },
          { v: med.map(z => F(z.s) + '-' + F(z.e)).join(' // '), s: 7 }, { v: `${D(v.effective)} (${DH(v.effective)})`, s: 2 }]);
      });
    });
    return { name: 'Horaires de svc', rows, cols: [20, 8, 12, 14, 14, 10, 10, 14, 14, 18, 18], merges: ['F3:G3'], landscape: true };
  }

  // lignes « Extensions effectives », dans l'ordre des colonnes du tableau (de « Jour » à « Fin pause dérog »)
  // relevé mensuel des heures de nuit : modèle Word fourni (hdn-tpl.js), rempli dans le navigateur
  window.exportHDN = function (rows, mois, date) {
    const T = window.HDN_TPL; if (!T) throw new Error('Modèle HDN absent');
    const X = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const body = rows.map(r => T.row.replace('{{MAT}}', X(r.mat)).replace('{{NOM}}', X(r.nom)).replace('{{PRE}}', X(r.pre)).replace('{{TOT}}', X(r.tot))).join('');
    const doc = T.doc.replace('{{ROWS}}', body).replace('{{DATE}}', X(date)).replace('{{MOIS}}', X(mois));
    const b64 = s => { const bin = atob(s), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };
    const files = T.files.map(([p, c]) => [p, typeof c === 'string' ? c : b64(c.b64)]);
    files.splice(1, 0, ['word/document.xml', doc]);
    const blob = new Blob([zip(files)], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
    const name = `Relevé HDN ${SC()} - ${mois.charAt(0) + mois.slice(1).toLowerCase()}.docx`;
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    return name;
  };
  window.exportDerogXlsx = function (list, from, to) {
    ({ S, viewPV, C, F, D, DH, E, longDate, shortDate, weekNo, tdsFor, weekOff } = window.CABB);
    const head = ['Jour', 'Début 1', 'Fin 1', 'Immat', 'Motif', 'ETA / ETD', 'CTL affecté', 'Trigramme', 'Type dérog', 'Début dérog', 'Fin dérog', 'Durée dérog', 'Ecart à la réglementation ?', 'Remarques', 'Comptabilisée', 'Report DCA ?', 'Début pause dérog', 'Fin pause dérog', 'À vérifier'];
    const rows = [head.map(v => ({ v, s: 5 }))];
    for (const l of list) { const r0 = C(l.dt); rows.push([shortDate(l.dt) + '/' + l.dt.slice(0, 4), r0.empty ? '' : F(r0.tdsStart), r0.empty ? '' : F(r0.tdsEnd), l.immat, l.motif, l.eta, l.aff, l.tri, l.type, F(l.deb), l.fin != null ? F(l.fin) : '', l.fin != null ? l.fin - l.deb : '', l.ecart, l.rem, 1, l.rep, l.pdeb != null ? F(l.pdeb) : '', l.pfin != null ? F(l.pfin) : '', l.vfy ? 'oui' : ''].map((v, k) => ({ v, s: k === 13 ? 3 : (l.vfy && (k === 3 || k === 5) ? 6 : 2) }))); }
    const blob = workbook([{ name: 'Extensions', rows, cols: [12, 8, 8, 10, 8, 12, 10, 10, 18, 10, 10, 10, 12, 60, 12, 10, 12, 12, 10], landscape: true }]);
    const name = `Extensions effectives du ${from.split('-').reverse().join('-')} au ${to.split('-').reverse().join('-')}.xlsx`;
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    return name;
  };
  window.exportWeekXlsx = function (anyDate) {
    ({ S, viewPV, C, F, D, DH, E, longDate, shortDate, weekNo, tdsFor, weekOff } = window.CABB);
    const mon = E.addDays(anyDate, -((new Date(anyDate + 'T12:00').getDay() + 6) % 7));
    const days = [0, 1, 2, 3, 4, 5, 6].map(k => E.addDays(mon, k)), num = pvNumber(mon);
    const sheets = days.map((dt, i) => daySheet(dt, i, num)).concat(tdsSheet(days, num), horSheet(days, num), recapSheet(days, num));
    const blob = workbook(sheets);
    const name = `PV-${mon.slice(2, 4)}-${String(weekNo(mon)).padStart(2, '0')}_DCA_${SC()}_du_${ddmm(mon)}_au_${ddmm(days[6])}${days[6].slice(0, 4)}.xlsx`;
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    return name;
  };
})();

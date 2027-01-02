/* CA Bora Bora — moteur de calcul (PV, horaires ATS, MEDEVAC, vacations).
   Toutes les heures sont en heure locale (LT). En interne : minutes depuis 00:00
   du jour du PV ; une valeur >= 1440 signifie « après minuit » (J+1).
   « iso » = « au lieu de » (jamais UTC / ISO-8601). */
(function (g) {
  'use strict';

  // "HH:MM" -> minutes (0..1439) ou null
  const P = s => {
    if (s == null || s === '') return null;
    const m = /^(\d{1,2})[:hH]?(\d{2})$/.exec(String(s).trim());
    if (!m) return null;
    const h = +m[1], mi = +m[2];
    if (h > 23 || mi > 59) return null;
    return h * 60 + mi;
  };
  // minutes -> "HH:MM" (modulo 24 h)
  const F = m => {
    if (m == null || isNaN(m)) return '—';
    m = ((Math.round(m) % 1440) + 1440) % 1440;
    return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  };
  // durée -> "2 h 20" / "36 min"
  const D = m => {
    if (m == null || isNaN(m)) return '—';
    const neg = m < 0; m = Math.abs(Math.round(m));
    const h = Math.floor(m / 60), mi = m % 60;
    return (neg ? '−' : '') + (h ? h + ' h ' + String(mi).padStart(2, '0') : mi + ' min');
  };
  // place une heure (0..1439) à la première occurrence >= ref
  const after = (t, ref) => {
    if (t == null) return null;
    let v = t;
    while (v < ref) v += 1440;
    return v;
  };
  // date "YYYY-MM-DD" + n jours (en local, sans passer par UTC)
  const addDays = (iso, n) => {
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(y, m - 1, d + n);
    return dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0') + '-' + String(dt.getDate()).padStart(2, '0');
  };
  const isMonday = iso => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d).getDay() === 1; };

  // union d'intervalles fermés [s,e] -> longueur totale
  const unionLen = list => {
    const xs = list.filter(x => x && x[0] != null && x[1] != null && x[1] > x[0]).map(x => x.slice()).sort((a, b) => a[0] - b[0]);
    let tot = 0, cur = null;
    for (const x of xs) {
      if (!cur || x[0] > cur[1]) { if (cur) tot += cur[1] - cur[0]; cur = x; }
      else cur[1] = Math.max(cur[1], x[1]);
    }
    if (cur) tot += cur[1] - cur[0];
    return tot;
  };

  const DEFAULT_INSP = [
    { id: 'im', label: 'Inspection de piste — matin' },
    { id: 'ia', label: 'Inspection de piste — après-midi' }
  ];

  // Calcul complet d'une journée de PV
  function compute(day, date) {
    day = day || {};
    const res = { date, empty: true, rows: [], vac: [], warn: [] };

    // ---- TDS
    const segs = [];
    for (const c of (day.tds && day.tds.ctrls) || []) {
      for (const s of c.segs || []) {
        const a = P(s.s), b = P(s.e);
        if (a == null || b == null) continue;
        segs.push({ tri: c.tri, s: a, e: b <= a ? b + 1440 : b });
      }
    }
    if (!segs.length) return res;
    res.empty = false;
    // ouverture ATS = début de service + 15 min (prise de service) ; fermeture ATS = fin de service (NOTAM C2523/26)
    const svcStart = Math.min(...segs.map(x => x.s)), PRISE = 15;
    const tdsStart = svcStart + PRISE;
    const tdsEnd = Math.max(...segs.map(x => x.e));
    res.tdsStart = tdsStart; res.tdsEnd = tdsEnd; res.svcStart = svcStart;
    const nightLimit = svcStart - 120; // avant cette heure : séquence nocturne (J+1)

    // ---- Relèves (frontières A -> B du TDS)
    const rel = [];
    for (const a of segs) {
      const b = segs.find(x => x !== a && x.tri !== a.tri && x.s === a.e);
      if (b) rel.push({ a, b, planned: a.e, from: a.tri, to: b.tri });
    }
    rel.sort((x, y) => x.planned - y.planned);
    for (const r of rel) {
      r.key = F(r.planned) + '|' + r.from + '|' + r.to;
      const o = (day.rel || {})[r.key] || {};
      const t = P(o.time);
      r.time = t == null ? r.planned : after(t, svcStart);
      r.modified = r.time !== r.planned;
      r.a.e = r.time; r.b.s = r.time;
    }
    res.rel = rel;

    // ---- Horaires ATS : extensions et ouvertures anticipées
    const fiches = day.ats || [];
    const ext = fiches.filter(f => f.type === 'ext').map(f => {
      const m = P(f.mvt);
      const mv = m == null ? null : after(m, svcStart);
      const close = mv == null ? null : (f.fact === 'dec' || f.fact === 'arr' ? mv + 15 : mv); // décollage ou atterrissage + 15 min ; dégagement : l'heure
      return Object.assign({}, f, { mvMin: mv, close, depass: close == null ? null : close - tdsEnd });
    });
    const ouv = fiches.filter(f => f.type === 'ouv').map(f => {
      const o = P(f.open);
      const pr = P(f.prise), prMin = o == null ? null : pr != null && pr <= o ? pr : f.imported ? o : o - PRISE;
      return Object.assign({}, f, { openMin: o, priseMin: prMin, antic: o == null ? null : tdsStart - o });
    });
    for (const e of ext) if (e.close != null && e.close <= tdsEnd) res.warn.push(`Vol ${e.vol || '?'} : la fermeture calculée (${F(e.close)}) n'est pas après la fin prévue (${F(tdsEnd)}) — pas d'extension.`);
    for (const o of ouv) if (o.openMin != null && o.openMin >= tdsStart) res.warn.push(`Vol ${o.vol || '?'} : l'ouverture saisie (${F(o.openMin)}) n'est pas avant l'ouverture prévue (${F(tdsStart)}).`);
    const validExt = ext.filter(e => e.close != null && e.close > tdsEnd);
    const validOuv = ouv.filter(o => o.openMin != null && o.openMin < tdsStart);
    const closeInitial = Math.max(tdsEnd, ...validExt.map(e => e.close));
    const openReal = Math.min(tdsStart, ...validOuv.map(o => o.openMin));
    const mainExt = validExt.find(e => e.close === closeInitial) || null;
    const mainOuv = validOuv.find(o => o.openMin === openReal) || null;
    const priseReal = mainOuv ? Math.min(svcStart, mainOuv.priseMin) : svcStart;
    Object.assign(res, { ext, ouv, closeInitial, openReal, mainExt, mainOuv, priseReal });

    // ---- Vacations de base (TDS + relèves + ouverture/extension)
    const vacMap = {};
    for (const c of (day.tds && day.tds.ctrls) || []) vacMap[c.tri] = { tri: c.tri, role: c.role || '', bonus: +c.bonus || 0, work: [], pause: [] };
    for (const x of segs) {
      let s = x.s, e = x.e;
      if (s === svcStart) s = priseReal;
      if (e === tdsEnd) e = closeInitial;
      vacMap[x.tri].work.push({ s, e, kind: 'tds' });
    }
    // ---- Services hors TdS saisis au PV : service supplémentaire ou remplacement partiel
    for (const x of day.sup || []) {
      let s = P(x.s), en = P(x.e); if (s == null || en == null || !x.tri) continue;
      if (en <= s) en += 1440;
      if (x.repl && vacMap[x.repl]) {
        const v = vacMap[x.repl], out = [];
        for (const w of v.work) { if (w.e <= s || w.s >= en) { out.push(w); continue; } if (w.s < s) out.push(Object.assign({}, w, { e: s })); if (w.e > en) out.push(Object.assign({}, w, { s: en })); }
        v.work = out;
      }
      const t = vacMap[x.tri] ||= { tri: x.tri, role: 'SUP', bonus: 0, work: [], pause: [] };
      t.work.push({ s, e: en, kind: 'sup', sup: x.id });
    }
    // ---- Séances d'instruction : l'instruit prend le micro (heures réelles pour lui), l'instructeur surveille (heures d'instruction)
    for (const x of day.instr || []) {
      if (!x.elv) continue;
      const el = vacMap[x.elv] ||= { tri: x.elv, role: 'INS', bonus: 0, work: [], pause: [] };
      for (const g of x.segs || []) {
        let s = P(g.s), en = P(g.e); if (s == null || en == null) continue; if (en <= s) en += 1440;
        // ne compter que ce que l'instruit n'a pas déjà (s'il est aussi au TdS)
        let parts = [[s, en]];
        for (const w of el.work) { if (w.e == null) continue; parts = parts.flatMap(([a, b]) => w.e <= a || w.s >= b ? [[a, b]] : [...(w.s > a ? [[a, w.s]] : []), ...(w.e < b ? [[w.e, b]] : [])]); }
        for (const [a, b] of parts) el.work.push({ s: a, e: b, kind: 'instr', instr: x.id });
        const iv = x.ins && vacMap[x.ins];
        if (iv) iv.instrMin = (iv.instrMin || 0) + iv.work.reduce((t, w) => t + (w.e == null ? 0 : Math.max(0, Math.min(w.e, en) - Math.max(w.s, s))), 0);
      }
    }

    // ---- MEDEVAC hors horaires ATS (séquences nocturnes)
    const meds = (day.med || []).map((m, i) => {
      const bria = P(m.bria) == null ? null : after(P(m.bria), closeInitial);
      const info = bria == null || P(m.info) == null ? null : after(P(m.info), bria);
      const tot = bria == null || P(m.tot) == null ? null : after(P(m.tot), info != null ? info : bria);
      const fin = tot == null ? null : tot + 15;
      return Object.assign({}, m, { idx: i, briaMin: bria, infoMin: info, totMin: tot, finMin: fin });
    });
    const ordered = meds.filter(m => m.briaMin != null).sort((a, b) => a.briaMin - b.briaMin);
    let last = closeInitial;
    for (const m of ordered) {
      m.prevClose = last;
      m.pause = Math.max(0, m.briaMin - last);
      m.extra = m.finMin == null ? null : m.finMin - m.briaMin;
      if (m.briaMin - closeInitial > 720) res.warn.push(`MEDEVAC ${m.ind || ''} : appel BRIA plus de 12 h après la fermeture ATS, vérifier l'heure.`);
      const v = m.ctrl && vacMap[m.ctrl];
      // resté à la tour jusqu'à l'appel du BRIA : pas de pause (la pause n'existe que s'il est rentré chez lui)
      const wasOn = v && v.work.some(w => w.e === last);
      m.stayed = m.stayed === 'oui' && !!wasOn;
      if (m.stayed) m.pause = 0;
      if (v) {
        if (m.pause > 0) v.pause.push({ s: last, e: m.briaMin, kind: 'pause', med: m.id });
        v.work.push({ s: m.stayed ? last : m.briaMin, e: m.finMin, kind: 'med', med: m.id, open: m.finMin == null });
      } else if (m.ctrl) {
        res.warn.push(`MEDEVAC ${m.ind || ''} : le contrôleur ${m.ctrl} n'est pas au TDS du jour.`);
      }
      if (m.finMin != null) last = Math.max(last, m.finMin);
    }
    res.meds = meds;
    res.medOrdered = ordered;
    res.closeFinal = last;

    // ---- Synthèse vacations
    for (const tri in vacMap) {
      const v = vacMap[tri];
      v.work.sort((a, b) => a.s - b.s);
      v.pause.sort((a, b) => a.s - b.s);
      // fusion des plages contiguës (ex : 15:15–20:45 + extension -> 15:15–21:00)
      const merged = [];
      for (const w of v.work) {
        const p = merged[merged.length - 1];
        if (p && !p.open && w.e != null && w.s <= p.e && w.kind === p.kind) p.e = Math.max(p.e, w.e);
        else merged.push(Object.assign({}, w));
      }
      v.work = merged;
      v.effective = unionLen(v.work.map(w => [w.s, w.e]));
      v.pauseTotal = v.pause.reduce((t, p) => t + (p.e - p.s), 0);
      v.pending = v.work.some(w => w.open);
      v.counted = v.effective + v.bonus; // durée de vacation = travail effectif + pause prévue au TDS (NDS_DCA 2025-100, annexe 1)
      res.vac.push(v);
    }

    // ---- Totaux ATS
    const medWork = ordered.filter(m => m.finMin != null).map(m => [m.briaMin, m.finMin]);
    res.atsPlanned = tdsEnd - tdsStart;
    res.atsReal = (closeInitial - openReal) + unionLen(medWork);
    res.medPending = ordered.some(m => m.finMin == null);

    // ---- Lignes du PV
    const rows = [];
    const ws = day.prise || {};
    rows.push({ key: 'prise', min: priseReal, ord: 0, kind: 'prise', label: 'Prise de service', ouv: mainOuv, prise: ws });
    for (const r of rel) rows.push({ key: 'rel:' + r.key, min: r.time, ord: 1, kind: 'rel', label: `Relève ${r.from} → ${r.to}`, rel: r });
    const insp = DEFAULT_INSP.map(d => Object.assign({}, d, (day.insp || {})[d.id] || {}));
    for (const i of insp) {
      const t = P(i.time);
      const min = t == null ? (i.id === 'im' ? openReal + 0.4 : closeInitial - 0.4) : after(t, nightLimit);
      rows.push({ key: 'insp:' + i.id, min, ord: 1, kind: 'insp', label: i.label, insp: i, noTime: t == null });
    }
    for (const e of day.events || []) {
      const t = P(e.time);
      rows.push({ key: 'ev:' + e.id, min: t == null ? 0 : after(t, nightLimit), ord: 1, kind: 'ev', label: e.text, ev: e });
    }
    for (const a of day.para || []) {                                   // activité parapente
      const t = P(a.deb);
      rows.push({ key: 'para:' + a.id, min: t == null ? 0 : after(t, nightLimit), ord: 1, kind: 'para', label: 'Activité parapente', para: a });
    }
    rows.push({ key: 'fin', min: closeInitial, ord: 2, kind: 'fin', label: 'Fin de service', ext: mainExt, planned: tdsEnd });
    for (const m of meds) {
      if (m.briaMin == null) continue;
      const ind = m.ind || '?';
      rows.push({ key: 'med:' + m.id + ':bria', min: m.briaMin, ord: 3, kind: 'med', step: 'bria', label: `Appel du BRIA pour ${ind}`, med: m });
      if (m.infoMin != null) rows.push({ key: 'med:' + m.id + ':info', min: m.infoMin, ord: 3, kind: 'med', step: 'info', label: `Infos à ${ind} : niveau ${m.sslia || '?'} SSLIA et heure de la dernière inspection de piste (${m.lastInsp || 'non renseignée'})`, med: m });
      if (m.totMin != null) rows.push({ key: 'med:' + m.id + ':tot', min: m.totMin, ord: 3, kind: 'med', step: 'tot', label: `TOT ${ind}`, med: m });
      // étapes non encore renseignées : affichées « à compléter » dans le PV
      if (m.infoMin == null) rows.push({ key: 'med:' + m.id + ':info', min: m.briaMin + 0.1, ord: 3, kind: 'med', step: 'info', pending: true, noTime: true, label: `Infos transmises à ${ind}`, med: m });
      if (m.totMin == null) rows.push({ key: 'med:' + m.id + ':tot', min: (m.infoMin ?? m.briaMin) + 0.2, ord: 3, kind: 'med', step: 'tot', pending: true, noTime: true, label: `TOT ${ind}`, med: m });
      if (m.finMin != null) rows.push({ key: 'med:' + m.id + ':fin', min: m.finMin, ord: 4, kind: 'medfin', step: 'fin', label: 'Fermeture ATS', med: m });
    }
    rows.sort((a, b) => (a.min - b.min) || (a.ord - b.ord));
    for (const r of rows) r.realDate = date ? addDays(date, Math.floor(r.min / 1440)) : null;
    res.rows = rows;
    res.monday = date ? isMonday(date) : false;
    return res;
  }

  const api = { P, F, D, after, addDays, isMonday, unionLen, compute, DEFAULT_INSP };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else g.Engine = api;
})(typeof window !== 'undefined' ? window : globalThis);

// Moteur de calcul du suivi des compétences (reprend les formules du tableau Excel NTTB)
(function () {
  const U = (window.ORCA && window.ORCA.profile && window.ORCA.profile.site) || 'NTTB';   // code du terrain
  const P = s => { const [y, m, d] = s.split('-').map(Number); return { y, m, d }; };
  // DATE(y, m, d) façon Excel : débordements de jour/mois acceptés
  const X = (y, m, d) => new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10);
  const add = (iso, n) => { const p = P(iso); return X(p.y, p.m, p.d + n); };
  const fr = iso => iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4) : '';

  // statut : ok (vert), prog (orange), urg (rouge), na (non détenue / sans objet)
  // Mention ou aptitude à date anniversaire (VM3, MU, ML, HE, TRA-MAN)
  function anniv(name, next, exp, w0, w1, sched, today, has) {
    if (!has) return { st: 'urg', act: `${name} non valide` };
    if (!sched) {
      if (exp < today) return { st: 'urg', act: `${name} non valide, à renouveler rapidement` };
      if (today >= w0) return { st: 'urg', act: `${name} est valide. Programmer urgemment ${next}` };
      if (today >= add(w0, -30)) return { st: 'prog', act: `${name} est valide. Programmer ${next}` };
      return { st: 'ok', act: 'RAS' };
    }
    if (sched >= today) return sched > w1 ? { st: 'urg', act: `${next} programmé hors période. ${name} ne sera plus valide du ${fr(w1)} au ${fr(sched)}` } : { st: 'ok', act: `${next} programmé dans les temps (${fr(sched)})` };
    return { st: 'prog', act: `${next} effectué le ${fr(sched)} : enregistre-le comme dernier recyclage pour mettre à jour l'échéance` };
  }
  // Formation à suivre dans une période (PPS-SAU, FH, ISP, EXA)
  function period(name, from, due, sched, today, muOk, mention) {
    if (!muOk) return { st: mention ? 'na' : 'urg', act: `${mention || 'Mention d\'unité ' + U + ''} non valide` };
    if (!sched) {
      if (due < today) return { st: mention ? 'urg' : 'urg', act: `${mention || 'Mention d\'unité ' + U + ''} non valide` };
      if (due <= add(today, 60)) return { st: 'urg', act: `Programmer urgemment ${name}` };
      if (due < add(today, 90)) return { st: 'prog', act: `Programmer ${name}` };
      return { st: 'ok', act: 'RAS' };
    }
    if (sched > due) return { st: 'urg', act: `Obtenir une extension de validité pour ${name}` };
    if (sched >= from) return today < sched ? { st: 'ok', act: `${name} programmée dans les temps (${fr(sched)})` } : { st: 'ok', act: `${name} suivie en temps et en heure` };
    return { st: 'urg', act: `La session programmée ne peut pas compter pour le maintien de la mention en cours` };
  }

  function compute(a, today) {
    const out = [];
    const push = (key, label, exp, r, extra) => out.push(Object.assign({ key, label, exp, st: r.st, act: r.act }, extra || {}));
    if (a.med) { // Aptitude médicale classe 3 : 2 ans avant 40 ans, 1 an ensuite
      const b = P(a.birth || '1900-01-01'), l = a.med.last && P(a.med.last), an = a.med.anniv && P(a.med.anniv);
      let exp = '';
      if (l && an) { const a40 = X(b.y + 40, b.m, b.d), c2 = X(l.y + 2, an.m, an.d), c1 = X(l.y + 1, an.m, an.d); exp = a40 > c2 ? c2 : a40 > c1 ? a40 : c1; }
      push('med', 'Aptitude médicale classe 3', exp, anniv('Aptitude médicale classe 3', 'la prochaine VM3', exp, add(exp, -45), add(exp, -15), a.med.sched, today, !!a.med.anniv));
    }
    let muExp = '', muOk = false;
    if (a.mu) {
      const l = a.mu.last && P(a.mu.last), an = a.mu.anniv && P(a.mu.anniv);
      muExp = l && an ? X(l.y + 3, an.m, an.d - 1) : '';
      muOk = !!a.mu.anniv && muExp >= today;
      push('mu', 'Mention d\'unité ' + U + '', muExp, anniv('Mention d\'unité ' + U + '', 'le recyclage', muExp, add(muExp, -90), add(muExp, -15), a.mu.sched, today, !!a.mu.anniv));
      // PCU : PPS-SAU 1/3, 2/3, 3/3 (une par année civile du cycle) et FH
      const ly = l ? l.y : 0, sh = a.ppsShift || 0;
      (a.pps || []).forEach((s, i) => { const from = X(ly + i + sh, 1, 1), due = X(ly + i + sh + 1, 1, 0);
        push('pps' + (i + 1), `PPS - SAU ${i + 1} / 3`, due, period(`PPS - SAU ${i + 1} / 3`, from, due, s, today, !!a.mu.anniv), { group: 'PCU' }); });
      if (a.fh) { const from = X(ly, 1, 1), due = l ? X(ly + 3, l.m, l.d - 1) : '';
        push('fh', 'Facteurs humains (FH)', due, period('FH', from, due, a.fh.sched, today, !!a.mu.anniv), { group: 'PCU' }); }
    }
    let mlExp = '';
    if (a.ml) {
      const l = a.ml.last && P(a.ml.last), an = a.ml.anniv && P(a.ml.anniv), v = (a.ml.level || 0) >= 5 ? 6 : 3;
      mlExp = l && an ? add(X(l.y + v, an.m, an.d), -1) : '';
      push('ml', `Mention linguistique (niveau ${a.ml.level || '?'})`, mlExp, anniv('Mention linguistique', 'le recyclage', mlExp, add(mlExp, -90), add(mlExp, -15), a.ml.sched, today, !!a.ml.anniv));
    }
    if (a.pifa && a.ml) { // volume PIFA réparti sur la durée de la mention linguistique
      const dur = (a.ml.level || 0) >= 5 ? 6 : 3, vol = a.pifa.volume || 0, done = (a.pifa.ses || []).filter(s => s[0] <= today).reduce((t, s) => t + (+s[2] || 0), 0);
      const e = P(mlExp), start = X(e.y - dur, e.m, e.d + 1), yrs = Math.floor((Date.parse(today) - Date.parse(start)) / 864e5 / 365);
      const r = vol ? done / vol : 0;
      const res = r < yrs / dur ? { st: 'prog', act: `PIFA en retard : ${done} h effectuées sur ${vol} h (volume déficitaire)` } : r < (yrs + 1) / dur ? { st: 'ok', act: `PIFA à jour : ${done} h effectuées sur ${vol} h` } : { st: 'ok', act: `PIFA en avance : ${done} h effectuées sur ${vol} h` };
      push('pifa', 'PIFA', mlExp, res, { done, volume: vol });
    }
    for (const [k, label] of [['isp', 'Mention ISP'], ['exa', 'Mention EXA']]) {
      const m = a[k]; if (!m) continue;
      if (!m.anniv) { push(k, label, '', { st: 'na', act: `${label} non détenue` }); continue; }
      const l = P(m.last), an = P(m.anniv), from = X(l.y, an.m, an.d), exp = X(l.y + 3, an.m, an.d - 1);
      push(k, label, exp, period(k === 'isp' ? 'FH (prorogation ISP)' : 'e-learning EXA', from, exp, m.sched, today, true, label));
    }
    for (const [k, label, v] of [['he', 'Habilitation électrique', 3], ['tra', 'Autorisation TRA-MAN', 4]]) {
      const m = a[k]; if (!m) continue;
      const l = m.last && P(m.last), an = m.anniv && P(m.anniv), exp = l && an ? add(X(l.y + v, an.m, an.d), -1) : '';
      push(k, label, exp, anniv(label, 'la prochaine formation', exp, add(exp, -45), exp, m.sched, today, !!m.anniv));
    }
    return out;
  }
  // Enregistrement d'un recyclage : la date anniversaire ne change que si le recyclage est hors période
  function recordDone(m, date, w0, w1) { const inWin = w0 && w1 && date >= w0 && date <= w1; m.last = date; if (!inWin) m.anniv = date; m.sched = null; return inWin; }
  const root = typeof window !== 'undefined' ? window : globalThis;
  root.LIC = { compute, recordDone, add, fr };
})();

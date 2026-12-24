const E = require('../engine.js');
const { F, D, compute } = E;
let fail = 0, n = 0;
const eq = (name, got, exp) => { n++; const ok = JSON.stringify(got) === JSON.stringify(exp); if (!ok) fail++; console.log((ok ? 'OK   ' : 'FAIL ') + name + (ok ? '' : `  -> obtenu ${JSON.stringify(got)} / attendu ${JSON.stringify(exp)}`)); };
const tds = () => ({ ctrls: [
  { tri: 'ALP', segs: [{ s: '07:00', e: '12:30' }, { s: '14:00', e: '15:15' }] },
  { tri: 'BRA', segs: [{ s: '12:30', e: '14:00' }, { s: '15:15', e: '20:45' }] }] });
const ext = { id: 'x1', type: 'ext', vol: 'VT923', route: 'NTAT 1920 2100 NTAA', mvt: '21:00', fact: 'deg', deg: 'NTTB 2100' };
const med = (o) => Object.assign({ id: 'm1', ind: 'RHL15', ctrl: 'BRA', bria: '21:36', info: '22:10', sslia: '1', lastInsp: '16:05', tot: '23:41' }, o);
const vac = (r, tri) => { const v = r.vac.find(x => x.tri === tri); return { work: v.work.map(w => F(w.s) + '–' + F(w.e)), pause: v.pause.map(p => F(p.s) + '–' + F(p.e)), eff: D(v.effective) }; };
const order = r => r.rows.map(x => F(x.min) + ' ' + x.label.slice(0, 22));
const DATE = '2026-12-14';

console.log('\n1. Journée normale');
let r = compute({ tds: tds() }, DATE);
eq('ouverture', F(r.openReal), '07:15'); eq('prise de service 15 min avant', F(r.svcStart), '07:00'); eq('fermeture', F(r.closeInitial), '20:45');
eq('relèves', r.rel.map(x => F(x.time) + ' ' + x.from + '>' + x.to), ['12:30 ALP>BRA', '14:00 BRA>ALP', '15:15 ALP>BRA']);
eq('ALP', vac(r, 'ALP'), { work: ['07:00–12:30', '14:00–15:15'], pause: [], eff: '6 h 45' });
eq('BRA', vac(r, 'BRA'), { work: ['12:30–14:00', '15:15–20:45'], pause: [], eff: '7 h 00' });
eq('prise en 1er / fin en dernier', [r.rows[0].kind, r.rows[r.rows.length - 1].kind], ['prise', 'fin']);
eq('ATS réel', D(r.atsReal), '13 h 30');

console.log('\n2. Extension seule (scénario de référence 7.2)');
r = compute({ tds: tds(), ats: [ext] }, DATE);
eq('fermeture ATS réelle', F(r.closeInitial), '21:00'); eq('prévue (TDS)', F(r.tdsEnd), '20:45');
eq('dépassement', r.mainExt.depass, 15);
eq('BRA jusqu\'à 21:00', vac(r, 'BRA').work, ['12:30–14:00', '15:15–21:00']);
eq('pas de ligne en plus', r.rows.filter(x => x.kind === 'fin').length, 1);
eq('facteur décollage = +15', F(compute({ tds: tds(), ats: [Object.assign({}, ext, { fact: 'dec', mvt: '20:50' })] }, DATE).closeInitial), '21:05');

console.log('\n3. MEDEVAC seul après fermeture');
r = compute({ tds: tds(), med: [med()] }, DATE);
eq('pause', D(r.medOrdered[0].pause), '51 min'); eq('fin', F(r.closeFinal), '23:56');
eq('BRA', vac(r, 'BRA'), { work: ['12:30–14:00', '15:15–20:45', '21:36–23:56'], pause: ['20:45–21:36'], eff: '9 h 20' });

console.log('\n4. Extension + MEDEVAC (scénario de référence complet 7.4)');
r = compute({ tds: tds(), ats: [ext], med: [med()] }, DATE);
eq('ALP', vac(r, 'ALP'), { work: ['07:00–12:30', '14:00–15:15'], pause: [], eff: '6 h 45' });
eq('BRA', vac(r, 'BRA'), { work: ['12:30–14:00', '15:15–21:00', '21:36–23:56'], pause: ['21:00–21:36'], eff: '9 h 35' });
eq('pause MEDEVAC', D(r.medOrdered[0].pause), '36 min');
eq('travail supplémentaire', D(r.medOrdered[0].extra), '2 h 20');
eq('fermeture initiale ≠ finale', [F(r.closeInitial), F(r.closeFinal)], ['21:00', '23:56']);
eq('ATS réel', D(r.atsReal), '16 h 05');
eq('ordre PV (fin)', order(r).slice(-5), ['21:00 Fin de service', '21:36 Appel du BRIA pour RHL', '22:10 Infos à RHL15 : niveau', '23:41 TOT RHL15', '23:56 Fermeture ATS']);

console.log('\n5. MEDEVAC qui passe minuit');
r = compute({ tds: tds(), ats: [ext], med: [med({ bria: '23:20', info: '23:50', tot: '00:20' })], events: [{ id: 'e1', time: '00:10', text: 'Événement nuit' }] }, DATE);
eq('TOT J+1', r.medOrdered[0].totMin, 1460); eq('fin 00:35', F(r.closeFinal), '00:35');
eq('travail sup', D(r.medOrdered[0].extra), '1 h 15');
eq('date réelle du TOT', r.rows.find(x => x.step === 'tot').realDate, '2026-12-15');
eq('00:10 placé après 23:50', order(r).slice(-4), ['23:50 Infos à RHL15 : niveau', '00:10 Événement nuit', '00:20 TOT RHL15', '00:35 Fermeture ATS']);
const r5b = compute({ tds: tds(), med: [med({ bria: '23:30', info: '23:45', tot: '23:41' })] }, DATE);
eq('TOT saisi avant infos -> J+1 (signalé par durée)', r5b.medOrdered[0].totMin > 1440, true);

console.log('\n6. Plusieurs MEDEVAC successifs');
r = compute({ tds: tds(), ats: [ext], med: [med(), med({ id: 'm2', ind: 'RHL16', bria: '00:40', info: '01:00', tot: '01:30' })] }, DATE);
eq('2 fiches', r.medOrdered.map(m => m.ind), ['RHL15', 'RHL16']);
eq('pause 2 = depuis 23:56', [F(r.medOrdered[1].prevClose), D(r.medOrdered[1].pause)], ['23:56', '44 min']);
eq('BRA', vac(r, 'BRA'), { work: ['12:30–14:00', '15:15–21:00', '21:36–23:56', '00:40–01:45'], pause: ['21:00–21:36', '23:56–00:40'], eff: '10 h 40' });
eq('fermeture finale', F(r.closeFinal), '01:45');
eq('1er MEDEVAC non écrasé', [F(r.medOrdered[0].finMin), D(r.medOrdered[0].extra)], ['23:56', '2 h 20']);
r = compute({ tds: tds(), med: [med({ id: 'm2', ind: 'B', bria: '00:40', tot: '01:30', info: '' }), med()] }, DATE);
eq('ordre indépendant de la saisie', r.medOrdered.map(m => m.ind), ['RHL15', 'B']);

console.log('\n7. Modification d\'une heure enregistrée');
r = compute({ tds: tds(), ats: [ext], rel: { '14:00|BRA|ALP': { time: '14:10' } } }, DATE);
eq('relève décalée', vac(r, 'BRA').work, ['12:30–14:10', '15:15–21:00']);
eq('ALP recalculé', vac(r, 'ALP').work, ['07:00–12:30', '14:10–15:15']);
r = compute({ tds: tds(), ats: [ext], med: [med({ tot: '23:20' })] }, DATE);
eq('TOT modifié -> fin recalculée', [F(r.closeFinal), D(r.medOrdered[0].extra)], ['23:35', '1 h 59']);
r = compute({ tds: tds(), ats: [Object.assign({}, ext, { mvt: '21:20' })] }, DATE);
eq('extension modifiée, pas d\'ancienne heure', vac(r, 'BRA').work, ['12:30–14:00', '15:15–21:20']);

console.log('\n8. Modification du contrôleur rappelé');
r = compute({ tds: tds(), ats: [ext], med: [med({ ctrl: 'ALP' })] }, DATE);
eq('ALP reçoit le MEDEVAC', vac(r, 'ALP'), { work: ['07:00–12:30', '14:00–15:15', '21:36–23:56'], pause: ['21:00–21:36'], eff: '9 h 05' });
eq('BRA n\'a plus rien', vac(r, 'BRA'), { work: ['12:30–14:00', '15:15–21:00'], pause: [], eff: '7 h 15' });
r = compute({ tds: tds(), med: [med({ ctrl: '' })] }, DATE);
eq('aucun contrôleur attribué par défaut', r.vac.every(v => v.work.every(w => w.kind !== 'med')), true);

console.log('\n9. Ouverture anticipée');
r = compute({ tds: tds(), ats: [{ id: 'o1', type: 'ouv', vol: 'VT400', open: '06:30', motif: 'Vol avancé' }] }, DATE);
eq('ouverture', [F(r.openReal), r.mainOuv.antic], ['06:30', 45]);
eq('ALP dès 06:15 (prise 15 min avant)', vac(r, 'ALP').work[0], '06:15–12:30');
eq('prise de service à 06:15', F(r.rows[0].min), '06:15');
r = compute({ tds: tds(), ats: [{ id: 'o2', type: 'ouv', vol: 'VT400', open: '06:30', prise: '06:00' }] }, DATE);
eq('prise de service saisie', vac(r, 'ALP').work[0], '06:00–12:30');

console.log('\n10. Cohérence tableau / ATS réel / vacations');
r = compute({ tds: tds(), ats: [ext], med: [med()] }, DATE);
const sumEff = r.vac.reduce((t, v) => t + v.effective, 0);
eq('somme effective = ATS réel + prise de service (1 contrôleur à la fois)', sumEff, r.atsReal + 15);
eq('fin de service = fermeture initiale', F(r.rows.find(x => x.kind === 'fin').min), F(r.closeInitial));
eq('dernière ligne = fermeture finale', F(r.rows[r.rows.length - 1].min), F(r.closeFinal));
const mins = r.rows.map(x => x.min); eq('ordre chronologique strict', mins.every((m, i) => !i || m >= mins[i - 1]), true);

console.log('\n11. TDS réel : grille hebdomadaire');
const T = require('./donnees-demo.json').docs['ref:tds'];   // TdS de démonstration (même grille horaire que NTTB)
let vol = 0, bes = 0;
for (const wd of [1,2,3,4,5,6,0]) { const p = T.pattern[wd];
  const d = { tds: { ctrls: [{ tri: 'A', bonus: p.b1, segs: p.j1.map(([s,e]) => ({s,e})) }, { tri: 'B', bonus: p.b2, segs: p.j2.map(([s,e]) => ({s,e})) }] } };
  const r = compute(d, '2026-12-17'); vol += r.atsPlanned; bes += r.vac.reduce((t, v) => t + v.counted, 0); }
eq('volume ATS hebdo = 93,75 h (NOTAM C2523/26)', vol / 60, 93.75); eq('volume de service hebdo = 95,50 h', (vol + 7 * 15) / 60, 95.5); eq('besoin en vacations = 112,00 h', bes / 60, 112);
const j = T.pattern[4]; r = compute({ tds: { ctrls: [{ tri: 'J1', bonus: j.b1, segs: j.j1.map(([s,e]) => ({s,e})) }, { tri: 'J2', bonus: j.b2, segs: j.j2.map(([s,e]) => ({s,e})) }] } }, '2026-12-17');
eq('jeudi 17/12 : relèves', r.rel.map(x => F(x.time)), ['12:30', '13:30', '14:30']);
eq('jeudi : J1 7,75 h / J2 7,50 h', r.vac.map(v => v.counted / 60), [7.75, 7.5]);
const totDays = T.docs.reduce((t, d) => t + d.weeks.length * 7, 0); eq('84 jours couverts (30/11 → 21/02)', totDays, 84);
eq('chaque jour a 2 contrôleurs distincts', T.docs.every(d => d.weeks.every(w => w.days.length === 7 && w.days.every(x => x.length === 2 && x[0] !== x[1]))), true);

console.log(`\n${n - fail}/${n} tests OK`);
process.exit(fail ? 1 : 0);

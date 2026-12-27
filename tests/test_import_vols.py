"""Import des vols : programme du BRIA avec immatriculations coupées sur deux lignes, et fichier STATADS qui remplace les vols prévus."""
import asyncio, datetime, os, test_synchro as m
from playwright.async_api import async_playwright

J = '2026-12-26'
def vol(i, cs, sens, h, **k):
    v = dict(id=i, d=J, cs=cs, reg='FTSTA', typ='AT76', comp='VTA', mtow='23', tag=0, fr='I', com=1, sens=sens, hd='', ha='', hp=h, **{'from': 'NTAA', 'to': 'NTTB'})
    if sens == 'D': v.update({'from': 'NTTB', 'to': 'NTAA', 'hd': h})
    else: v['ha'] = h
    v.update(k); return v
VOLS = [vol('P1', 'VT064', 'A', '18:25', prev=1, src='prog'), vol('P2', 'VT064', 'D', '18:45', prev=1, src='prog'),   # prévus, réels dans le fichier
        vol('P3', 'VT403', 'A', '21:10', prev=1, src='prog'), vol('R3', 'VT403', 'A', '21:06', hp=''),                  # prévu resté en double
        vol('P4', 'VT900', 'D', '22:00', prev=1, src='prog'),                                                            # pas dans le fichier : reste prévu
        vol('P5', 'VT272', 'A', '23:50', prev=1, src='prog')]                                                            # arrivé après minuit UTC
L = lambda d, hd, reg, cs, a, b, ha, s: f'{d};{hd};{reg};{cs};VTA;AT76;23;{a};{b};{ha};I;1;0;{s}'
CSV = '\n'.join([L(J, '17:30:00', 'FTSTB', 'VT064', 'NTAA', 'NTTB', '18:30:00', 'A'), L(J, '19:01:00', 'FTSTB', 'VT064', 'NTTB', 'NTAA', '19:35:00', 'D'),
    L(J, '20:20:00', 'FTSTA', 'VT403', 'NTAA', 'NTTB', '21:06:00', 'A'), L('2026-12-27', '23:10:00', 'FTSTA', 'VT272', 'NTAA', 'NTTB', '00:12:00', 'A'),
    L(J, '', 'FTSTC', 'FTSTC', 'NTTR', 'NTTB', '21:53:00', 'A')])
# morceaux de texte tels que pdf.js les rend : [x, y, texte]
def ligne(y, n, num, a, h1, b, h2, reg): return [[44, y, n], [55, y, 'VT'], [73, y, num]] + reg + [[175, y, 'AT76'], [199, y, a], [231, y, h1], [258, y, b], [290, y, h2], [329, y, 'NTTB']]
PDF = [[30, 780, 'Programme des vols - BRIA'], [30, 760, 'Dimanche 27/12/2026 (Date LT)']] + \
    ligne(700, '1', '473', 'NTAA', '17:00', 'NTTB', '17:50', [[121, 705.8, 'F-'], [114, 694.3, 'TSTA'], [150, 700, 'IRGHO']]) + \
    ligne(660, '2', '473', 'NTTB', '18:10', 'NTTH', '18:35', [[121, 665.8, 'F-'], [114, 654.3, 'TSTA']]) + \
    ligne(620, '1', '455', 'NTAA', '01:00', 'NTTB', '01:50', [[110, 620, 'F-TSTB']]) + ligne(600, '1', '601', 'NTAA', '02:00', 'NTTB', '02:50', []) + \
    ligne(580, '1', '602', 'NTAA', '02:00', 'NTTR', '02:50', [])

async def main():
    m.docs[('NTTB', 'vols:' + J)] = {'site': 'NTTB', 'key': 'vols:' + J, 'data': VOLS, 'deleted': False, 'updated_at': m.now_iso(), 'updated_tri': None, 'version': 1}
    m.add_user('chef@exemple.fr', 'motdepasse1', 'CHA', 'admin')
    async with async_playwright() as p:
        b = await p.chromium.launch(); ctx, pg, errs = await m.device(b, 'chef@exemple.fr', 'motdepasse1')
        await pg.clock.set_fixed_time(datetime.datetime(2026, 12, 27, 20, 0, tzinfo=datetime.timezone.utc))
        r = await pg.evaluate("I=>VolsProg.parseProgramme(VolsProg.linesFromItems(I.map(([x,y,s])=>({str:s,transform:[1,0,0,1,x,y]}))),'NTTB',-10).vols.map(v=>[v.d,v.sens,v.cs,v.reg,v.from,v.to].join(' '))", PDF)
        assert r == ['2026-12-27 A VT473 FTSTA NTAA NTTB', '2026-12-27 D VT473 FTSTA NTTB NTTH', '2026-12-28 A VT455 FTSTB NTAA NTTB', '2026-12-28 A VT601  NTAA NTTB'], r
        await pg.evaluate("location.hash='#vols'"); await pg.wait_for_timeout(400)
        async def importe():
            async with pg.expect_file_chooser() as c: await pg.locator('[data-vprog]').first.click()
            await (await c.value).set_files({'name': 'vols_NTTB.csv', 'mimeType': 'text/csv', 'buffer': CSV.encode()}); await pg.wait_for_timeout(500)
            return await pg.locator('#dlg').inner_text()
        t = await importe(); print(t)
        assert '3 vols prévus remplacés' in t and '1 vol prévu en double' in t and '1 mouvement manquant' in t, t
        if os.environ.get('ORCA_SHOTS'): await pg.screenshot(path=os.environ['ORCA_SHOTS'] + '/import_stat.png')
        await pg.locator('#dlg button.pri, #dlg [type=submit]').last.click(); await pg.wait_for_timeout(400)
        V = {v['id']: v for v in await pg.evaluate("Object.values(CABB.S.vols).flat()")}
        assert len(V) == 6 and 'P3' not in V, sorted(V)
        assert (V['P1']['ha'], V['P1']['hp'], V['P1']['reg'], V['P1'].get('prev')) == ('18:30', '18:25', 'FTSTB', None), V['P1']
        assert V['P2']['hd'] == '19:01' and 'prev' not in V['P2'] and V['R3']['hp'] == '21:10' and V['P4']['prev'] == 1
        assert V['P5']['d'] == '2026-12-27' and V['P5']['ha'] == '00:12' and 'prev' not in V['P5'] and not any(k[0] == '_' for v in V.values() for k in v)
        assert await pg.evaluate("CABB.S.vols['2026-12-27'].some(v=>v.id==='P5')")
        t = await importe(); assert 'rien à intégrer' in t, t   # deuxième import du même fichier : rien à faire
        assert not errs, errs; await b.close()
    print('Import des vols : OK')
asyncio.run(main())

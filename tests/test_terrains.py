"""Terrains créés mais encore vides (Raiatea, Moorea) : chaque page s'affiche, sans rien reprendre de Bora Bora."""
import asyncio, test_synchro as m
from playwright.async_api import async_playwright
# socle d'un terrain vide : ce qui est créé en base pour Raiatea et Moorea
VIDE = {'ref:pvhist': {}, 'ref:hhist': {}, 'ref:fixes': {'hist': {}, 'pvwins': {}}, 'ref:tds': {'pattern': {}, 'roster': [], 'events': [], 'prev': [], 'docs': []}, 'roster': []}
async def main():
    for c in ('NTTR', 'NTTM'):
        for k, v in VIDE.items(): m.docs[(c, k)] = {'site': c, 'key': k, 'data': v, 'deleted': False, 'updated_at': m.now_iso(), 'updated_tri': None, 'version': 1}
    async with async_playwright() as p:
        b = await p.chromium.launch(); bad = []
        for code, nom in (('NTTR', 'Raiatea'), ('NTTM', 'Moorea'), ('NTTB', 'Bora Bora')):
            mail = f'{code.lower()}@exemple.fr'; uid = m.add_user(mail, 'motdepasse1', 'CHA', 'admin'); m.profiles[uid]['site'] = code
            ctx, pg, errs = await m.device(b, mail, 'motdepasse1')
            assert (await pg.text_content('.brand small')) == f'{code} · {nom}'
            fuite = []
            for h in ['notifs','pv','ats','tds','demandes','absences','gestion','heures','licences','formations','instruction','exports','vols','stats','reglages']:
                await pg.evaluate(f"location.hash='#{h}'"); await pg.wait_for_timeout(350)
                t = await pg.inner_text('body')
                if h == 'ats': assert ('à renseigner' in t) == (code != 'NTTB'), t[:300]
                if code != 'NTTB' and any(x in t for x in ('Bora', 'NTTB', 'C2523')): fuite.append((h, [l for l in t.split('\n') if 'Bora' in l or 'NTTB' in l or 'C2523' in l][:3]))
            print(code, 'erreurs :', errs, '| mentions de Bora Bora :', fuite); bad.extend(errs); await ctx.close()
        await b.close(); assert not bad
asyncio.run(main())

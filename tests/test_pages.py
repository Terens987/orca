import asyncio, test_synchro as m
from playwright.async_api import async_playwright
async def main():
    m.add_user('chef@exemple.fr','motdepasse1','CHA','admin')
    async with async_playwright() as p:
        b=await p.chromium.launch(); ctx, pg, errs = await m.device(b,'chef@exemple.fr','motdepasse1')
        for h in ['notifs','pv','ats','tds','demandes','absences','gestion','heures','licences','formations','instruction','exports','vols','reglages']:
            await pg.evaluate(f"location.hash='#{h}'"); await pg.wait_for_timeout(500)
        print('pages affichées sans erreur' if not errs else errs); await b.close()
asyncio.run(main())

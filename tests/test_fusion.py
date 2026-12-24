import asyncio, test_synchro as m
from test_synchro import device, docs, SITE
from playwright.async_api import async_playwright
ADD = "(()=>{const S=window.CABB.S;const d=S.days['%s']||(S.days['%s']={});(d.events||(d.events=[])).push({id:'%s',time:'%s',text:'%s',author:'%s'});localStorage.setItem('cabb.v1',JSON.stringify(S));window.CABB.replace(S);})()"
async def main():
    m.add_user('chef@exemple.fr','motdepasse1','CHA','admin'); m.add_user('ctrl@exemple.fr','motdepasse2','ALP','ctrl')
    async with async_playwright() as p:
        b=await p.chromium.launch()
        c1,t1,e1=await device(b,'chef@exemple.fr','motdepasse1'); c2,a2,e2=await device(b,'ctrl@exemple.fr','motdepasse2')
        dt='2026-12-23'
        await t1.evaluate(ADD%(dt,dt,'e0','09:00','Base','CHA')); await t1.evaluate('window.ORCA.sync()'); await t1.wait_for_timeout(2000)
        await a2.evaluate('window.ORCA.sync()'); await a2.wait_for_timeout(2000)
        await c1.set_offline(True); await c2.set_offline(True)
        await t1.evaluate(ADD%(dt,dt,'eT','10:00','Saisie CHA','CHA')); await a2.evaluate(ADD%(dt,dt,'eA','11:00','Saisie ALP','ALP'))
        await c2.set_offline(False); await a2.evaluate('window.ORCA.sync()'); await a2.wait_for_timeout(2500)
        await c1.set_offline(False); await t1.evaluate('window.ORCA.sync()'); await t1.wait_for_timeout(3000)
        await a2.evaluate('window.ORCA.sync()'); await a2.wait_for_timeout(2500)
        srv=[e['text'] for e in docs[('NTTB','day:'+dt)]['data'].get('events',[])]
        q="JSON.stringify((window.CABB.S.days['%s'].events||[]).map(e=>e.text))"%dt
        print('serveur', srv, '| CHA', await t1.evaluate(q), '| ALP', await a2.evaluate(q))
        print('toast CHA:', await t1.evaluate("(document.getElementById('orca-toast')||{}).textContent"))
        print(e1,e2); await b.close()
asyncio.run(main())

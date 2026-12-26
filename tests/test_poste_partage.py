"""Poste partagé : la copie locale disparaît à la déconnexion et au changement de compte ; protection de la page (CSP)."""
import asyncio, test_synchro as m
from playwright.async_api import async_playwright
LOCAL = """async()=>{const o={};for(const k of Object.keys(localStorage))o[k]=1;const db=await new Promise(r=>{const q=indexedDB.open('orca',2);q.onsuccess=()=>r(q.result)});let n=0;for(const s of ['refs','base'])n+=await new Promise(r=>{const q=db.transaction(s).objectStore(s).count();q.onsuccess=()=>r(q.result)});db.close();return {k:Object.keys(o),n}}"""
async def login(pg, mail, pw):
    await pg.wait_for_selector('.orca-login'); await pg.fill('input[name=email]', mail); await pg.fill('input[name=password]', pw); await pg.click('.orca-card button.pri')
    await pg.wait_for_selector('#orca-pill', timeout=20000); await pg.wait_for_timeout(4500)
async def main():
    m.add_user('chef@exemple.fr', 'motdepasse1', 'CHA', 'admin'); m.add_user('ctrl@exemple.fr', 'motdepasse2', 'ALP', 'ctrl')
    async with async_playwright() as p:
        b = await p.chromium.launch(); _, pg, errs = await m.device(b, 'chef@exemple.fr', 'motdepasse1'); csp = []
        pg.on('console', lambda x: csp.append(x.text) if 'Content Security Policy' in x.text else None)
        assert (await pg.evaluate(LOCAL))['n'] > 0
        # 1) déconnexion : plus rien sur le poste
        pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
        await pg.click('#orca-pill'); await pg.click('[data-oout]'); await pg.wait_for_selector('.orca-login'); r = await pg.evaluate(LOCAL)
        assert r['n'] == 0 and not [k for k in r['k'] if k.startswith(('orca.', 'cabb')) and k != 'orca.navpin'], r
        # 2) session expirée puis autre compte : les données du premier (matricules compris) disparaissent
        await login(pg, 'chef@exemple.fr', 'motdepasse1'); await pg.evaluate("window.CABB.S.marque=1;localStorage.setItem('cabb.v1',JSON.stringify(Object.assign(JSON.parse(localStorage['cabb.v1']),{undo:['SECRET-CHEF']})));localStorage.removeItem('orca.auth');localStorage.removeItem('orca.profile')")
        await pg.goto('about:blank'); await pg.goto(m.SITE); await login(pg, 'ctrl@exemple.fr', 'motdepasse2')
        st = await pg.evaluate("localStorage['cabb.v1']"); assert 'SECRET-CHEF' not in st and await pg.evaluate("window.CABB.S.user") == 'ALP', 'données du compte précédent encore là'
        # 3) même compte après expiration : sa copie est gardée
        await pg.evaluate("localStorage.setItem('cabb.v1',JSON.stringify(Object.assign(JSON.parse(localStorage['cabb.v1']),{undo:['GARDE']})));localStorage.removeItem('orca.auth');localStorage.removeItem('orca.profile')")
        await pg.goto('about:blank'); await pg.goto(m.SITE); await login(pg, 'ctrl@exemple.fr', 'motdepasse2'); assert 'GARDE' in await pg.evaluate("localStorage['cabb.v1']")
        # 4) la page ne peut pas envoyer de données ailleurs, mais lit toujours les PDF
        assert await pg.evaluate("fetch('https://example.org/').then(()=>'ouvert').catch(()=>'bloque')") == 'bloque'
        import io; from reportlab.pdfgen import canvas; import base64
        f = io.BytesIO(); c = canvas.Canvas(f); c.drawString(50, 700, 'VT923 NTAA NTTB'); c.save()
        t = await pg.evaluate("""async b=>{await new Promise((r,j)=>{const s=document.createElement('script');s.src='lib/pdf.min.js';s.onload=r;s.onerror=j;document.head.append(s)});pdfjsLib.GlobalWorkerOptions.workerSrc='lib/pdf.worker.min.js';const d=await pdfjsLib.getDocument({data:Uint8Array.from(atob(b),c=>c.charCodeAt(0)),isEvalSupported:false}).promise;return (await (await d.getPage(1)).getTextContent()).items.map(i=>i.str).join('')}""", base64.b64encode(f.getvalue()).decode())
        assert 'VT923' in t
        autres = [x for x in csp if 'example.org' not in x]; assert not autres, autres
        assert not errs, errs; print('poste partagé et protection de la page OK'); await b.close()
asyncio.run(main())

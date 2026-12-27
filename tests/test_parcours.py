"""Parcours complet : toutes les saisies importantes d'ORCA, faites à l'écran comme un contrôleur, puis vérification de ce qui est enregistré.
Avec deux adresses en argument (ancienne version, nouvelle version), compare aussi les données enregistrées par les deux."""
import asyncio, datetime, json, re, sys
import test_synchro as m
from playwright.async_api import async_playwright

NOW = datetime.datetime(2026, 12, 27, 19, 28, tzinfo=datetime.timezone.utc)   # 09:28 à Bora Bora

async def parcours(b, site, w=1360, theme='light', touch=False):
    m.users.clear(); m.tokens.clear(); m.profiles.clear(); m.docs.clear()
    for k, v in m.seed['docs'].items(): m.docs[('NTTB', k)] = {'site': 'NTTB', 'key': k, 'data': json.loads(json.dumps(v)), 'deleted': False, 'updated_at': m.now_iso(), 'updated_tri': None, 'version': 1}
    ros = m.seed['docs']['roster']; tris = [r['tri'] for r in (ros if isinstance(ros, list) else ros.get('list') or ros.get('roster') or next(v for v in ros.values() if isinstance(v, list)))]
    chef = next((t for t in ('TNS', 'CHA') if t in tris), tris[0]); m.add_user('chef@x.fr', 'motdepasse1', chef, 'admin')
    c = await b.new_context(viewport={'width': w, 'height': 900}, color_scheme=theme, reduced_motion='reduce', timezone_id='Pacific/Tahiti', has_touch=touch)
    await c.route(m.BASE + '/**', m.handle); pg = await c.new_page(); pg.set_default_timeout(4000)
    errs, ko, ok = [], [], []
    pg.on('pageerror', lambda e: errs.append(str(e)[:200])); pg.on('console', lambda x: errs.append('console : ' + x.text[:200]) if x.type == 'error' and 'ERR_' not in x.text and '404' not in x.text else None)
    await pg.goto(site); await pg.fill('input[name=email]', 'chef@x.fr'); await pg.fill('input[name=password]', 'motdepasse1'); await pg.click('.orca-card button.pri')
    await pg.wait_for_selector('#orca-pill', timeout=15000); await pg.wait_for_timeout(1500); await pg.clock.set_fixed_time(NOW); await pg.evaluate('window.CABB.replace(window.CABB.S)')
    S = lambda e: pg.evaluate('(()=>{const S=window.CABB.S,D=S.days["2026-12-27"]||{},V=(S.vols||{});return ' + e + '})()')
    async def go(h): await pg.evaluate("document.querySelector('#ov')&&document.querySelector('#ov').remove()"); await pg.evaluate(f"location.hash='#{h}'"); await pg.wait_for_timeout(200)
    async def ck(x): await pg.locator(x).first.click(); await pg.wait_for_timeout(200)
    async def cks(x):                                             # bouton radio ou case dessinés : on clique le texte
        await pg.locator(x).first.locator('xpath=following-sibling::span[1]').click(); await pg.wait_for_timeout(150)
    async def save(): await pg.locator('#dlg button[type=submit]').click(); await pg.wait_for_timeout(250)
    async def step(name, fn, check):
        try:
            await fn(); r = await S(check)
            (ok if r else ko).append(name if r else f'{name} : pas enregistré (reste ouvert : {await pg.locator("#dlg").count()}, message : {await pg.evaluate("[...document.querySelectorAll(\'.toast\')].map(t=>t.textContent).join(\' / \')")})')
        except Exception as e: ko.append(f'{name} : {str(e).splitlines()[0][:150]} ' + ' '.join(l.strip() for l in str(e).splitlines() if 'intercepts' in l)[:200])
        await pg.evaluate("document.querySelector('#ov')&&document.querySelector('#ov').remove()")

    # ---- PV
    async def f(): await go('pv'); await ck('[data-a=addev]'); await pg.fill('#dlg [name=time]', '0915'); await pg.fill('#text', 'Averse sur le terrain'); await save()
    await step('PV : événement', f, 'D.events.some(e=>e.time==="09:15"&&/Averse sur/.test(e.text))')
    async def f(): await ck('[data-a=rwycc]'); await pg.fill('#dlg [name=time]', '09:20'); await cks('[name=rw2][value="5"]'); await pg.fill('#rwc', 'piste mouillée'); await save()
    await step('PV : RWYCC', f, 'D.events.some(e=>e.rwycc==="6/5/6")')
    async def f(): await ck('[data-a=newext]'); await pg.fill('#vol', 'VT499'); await cks('[name=fact][value=arr]'); await pg.fill('#mvt', '2050'); await cks('[name=prev][value=oui]') if await pg.locator('[name=prev][value=oui]').count() else None; await save()
    await step('PV : extension', f, 'D.ats.some(a=>a.type==="ext"&&a.vol==="VT499"&&a.mvt==="20:50"&&a.fact==="arr")')
    async def f(): await ck('[data-a=newmed]'); await pg.fill('#ind', 'RHL15'); await pg.fill('#bria', '2210'); await pg.fill('#info', '2230'); await pg.fill('#lastInsp', '1810'); await pg.fill('#tot', '2305'); await save()
    await step('PV : MEDEVAC', f, 'D.med.some(a=>a.ind==="RHL15"&&a.tot==="23:05")')
    async def f(): await ck('[data-a=newsup]'); await pg.select_option('#stri', index=3); await pg.fill('#ss', '1000'); await pg.fill('#se', '1130'); await pg.fill('#swhy', 'renfort'); await save()
    await step('PV : remplacement', f, 'D.sup.some(a=>a.s==="10:00"&&a.e==="11:30")')
    async def f(): await ck('[data-a=newins]'); await pg.select_option('#iins', index=1); await pg.select_option('#ielv', index=2); await pg.fill('#is0', '0800'); await pg.fill('#ie0', '0900'); await pg.fill('#isit', 'Trafic mixte'); await save()
    await step('PV : instruction', f, 'D.instr.some(a=>a.segs[0].s==="08:00"&&a.sit==="Trafic mixte")')
    # ---- Vols
    n0 = await S('Object.values(V).flat().length')
    async def f(): await go('vols'); await ck('[data-vnew]'); await cks('[name=sens][value=D]'); await pg.fill('#vf_r', 'FOTST'); await pg.press('#vf_r', 'Tab'); await pg.fill('#vf_c', 'TST1'); await pg.fill('#vf_h', '1910'); await pg.fill('#vf_x', 'NTAA'); await pg.fill('#vf_t', 'C172'); await pg.fill('#vf_m', '1'); await save()
    await step('Vols : départ', f, 'Object.values(V).flat().some(v=>v.cs==="TST1"&&v.sens==="D"&&v.to==="NTAA"&&v.hd==="19:10")')
    async def f(): await ck('[data-vnew]'); await pg.fill('#vf_r', 'FOTST'); await pg.press('#vf_r', 'Tab'); await pg.fill('#vf_c', 'TST2'); await pg.fill('#vf_h', '1920'); await pg.fill('#vf_x', 'NTTH'); await save(); await pg.wait_for_timeout(600); await pg.fill('#vf_h', '2010'); await save()   # le départ proposé ensuite est enregistré aussi
    await step('Vols : arrivée', f, 'Object.values(V).flat().some(v=>v.cs==="TST2"&&v.sens==="A"&&v.from==="NTTH"&&v.ha==="19:20")&&Object.values(V).flat().some(v=>v.cs==="TST2"&&v.sens==="D"&&v.prev)')
    async def f(): await ck('[data-vnew]'); await cks('[name=sens][value=L]'); await pg.fill('#vf_r', 'FOTST'); await pg.press('#vf_r', 'Tab'); await pg.fill('#vf_c', 'TST3'); await pg.fill('#vf_h', '1800'); await pg.fill('#vf_h2', '1830'); await save()
    await step('Vols : local', f, 'Object.values(V).flat().some(v=>v.cs==="TST3"&&v.sens==="L"&&v.hd==="18:00"&&v.ha==="18:30")')
    async def f(): await ck('[data-vnew]'); await cks('[name=sens][value=T]'); await pg.fill('#vf_r', 'FOTST'); await pg.press('#vf_r', 'Tab'); await pg.fill('#vf_c', 'TST4'); await pg.fill('#vf_h', '1805'); await pg.fill('#vf_h2', '1825'); await pg.fill('#vf_x', 'NTTR'); await pg.fill('#vf_y', 'NTTH'); await save()
    await step('Vols : transit', f, 'Object.values(V).flat().some(v=>v.cs==="TST4"&&v.sens==="T"&&v.from==="NTTR"&&v.to==="NTTH")')
    async def f():
        if await pg.locator('[data-vtout]').count(): await ck('[data-vtout]')
        q = pg.locator('tr:has-text("TST2") form[data-vreal]').first; await q.locator('input').fill('1927'); await q.locator('button').first.click(); await pg.wait_for_timeout(300)
    await step('Vols : heure réelle', f, 'Object.values(V).flat().some(v=>v.cs==="TST2"&&v.sens==="D"&&!v.prev&&v.hd==="19:27")')
    async def f():
        await ck('tr:has-text("TST1") td.c-vol'); await pg.fill('#vf_h', '1911'); await save()
    await step('Vols : modification', f, 'Object.values(V).flat().some(v=>v.cs==="TST1"&&v.hd==="19:11")')
    async def f(): await ck('tr:has-text("TST4") td.c-vol'); await ck('#dlg [data-vdel]'); await pg.wait_for_timeout(200); await pg.evaluate("(()=>{const b=document.querySelector('#dlg button[type=submit]');if(b&&/Suppr/.test(b.textContent))b.click()})()"); await pg.wait_for_timeout(200)
    await step('Vols : suppression', f, '!Object.values(V).flat().some(v=>v.cs==="TST4")')
    async def f(): await ck('[data-vstrips]'); assert await pg.locator('#dlg .sp').count() > 3; await ck('#dlg [data-x]')
    await step('Vols : strips', f, 'true')
    # ---- Tableau de service
    async def f(): await go('tds'); await ck('.doctabs button:nth-child(2)'); await ck('[data-modmenu]'); await ck('[data-chefedit=chef]'); s = pg.locator('select[data-cset]').nth(4); await pg.evaluate("window.__cs=document.querySelectorAll('select[data-cset]')[4].dataset.cset"); v = await s.evaluate("e=>[...e.options].find(o=>!o.disabled&&!o.selected&&o.value).value"); await s.select_option(v, force=True); await pg.wait_for_timeout(300); await (save() if await pg.locator('#dlg button[type=submit]').count() else pg.wait_for_timeout(1)); await ck('button[data-chefedit]')
    await step('TdS : modification imposée', f, '!!(S.days[window.__cs.split("|")[0]]||{}).tds')
    async def f():
        for x in ('sem', 'ast', 'per'): await go('tds'); await ck(f'[data-mode={x}]')
        await ck('.pday[data-pick]')
    await step('TdS : semaine, astreintes, mois', f, 'true')
    async def f(): await go('demandes'); await ck('[data-dmode-go]'); assert await pg.locator('.rqstep, .pday').count()
    await step('Demandes : mode demande', f, 'location.hash==="#tds"')
    # ---- Absences
    async def f():
        await go('absences'); await ck('[data-cmode=planning]')
        for _ in range(11): await ck('[data-cnav="1"]')
        await pg.locator('.plp.me [data-sel]').nth(9).click(); await pg.locator('.plp.me [data-sel]').nth(11).click(); await ck('[data-pose=off]'); await pg.fill('#pnote', 'essai'); await save()
    await step('Absences : intention', f, 'S.prevAdds.some(p=>p.cat==="off"&&p.note==="essai"&&p.from==="2027-11-10"&&p.to==="2027-11-12")')
    async def f():
        for t in ('mes', 'file', 'grille', 'cal'): await ck(f'[data-ptab={t}]')
        await ck('[data-cmode=annee]'); await ck('[data-gom]')
    await step('Absences : onglets', f, 'true')
    # ---- Heures
    async def f(): await go('heures'); await ck('.hlist li[data-hh]'); await pg.fill('#hval', '6,25'); await pg.fill('#hnote', 'corrigé'); await cks('#dlg [name=ok]'); await save()
    await step('Heures : correction', f, 'Object.values(S.hours).some(h=>Object.values(h).some(x=>x.val===6.25&&x.note==="corrigé"&&x.ok))')
    async def f(): await ck('[data-hsel]:not(.on)'); await ck('[data-htab=ann]'); await ck('[data-htab=grid]'); await ck('[data-hm="-1"]')
    await step('Heures : onglets', f, 'true')
    # ---- Licences, formations, instruction
    async def f(): await go('licences'); await ck('.lagent'); await ck('[data-lact^=sched]'); await pg.fill('#lf_d', '2027-02-10'); await save()
    await step('Licences : programmer', f, 'Object.values(S.lic).some(a=>Object.values(a).some(x=>x&&x.sched==="2027-02-10"))')
    async def f(): await go('formations'); await ck('[data-fnew=""]'); await pg.fill('#ff_n', 'Stage essai'); await pg.fill('#ff_a', '2027-09-06'); await pg.fill('#ff_b', '2027-09-08'); await save()
    await step('Formations : ajout', f, 'S.forms.some(x=>x.titre==="Stage essai"&&x.from==="2027-09-06")')
    async def f():
        for t in ('besoins', 'prev', 'passees', 'avenir'): await ck(f'[data-ftab={t}]')
        await go('instruction'); assert await pg.locator('.carnet tbody tr').count() >= 1
    await step('Formations et instruction : onglets', f, 'true')
    # ---- Gestion : préparer, générer, envoyer un TdS
    async def f(): await go('gestion'); await ck('.tnew'); await ck('[data-prop=copy]'); await pg.wait_for_timeout(400)
    await step('Gestion : préparer un TdS', f, 'S.props.length===1&&S.props[0].weeks.some(w=>w.days.some(d=>d[0]))')
    # ---- Envois, réglages
    async def f(): await go('exports'); await ck('.expr.todo [data-exps]'); await ck('[data-envs]')
    await step('Envois : marquer envoyé', f, 'Object.values(S.days).some(d=>d.pvSent&&d.pvSent.by)&&Object.keys(S.sent||{}).length>0')
    async def f():
        await go('reglages')
        if await pg.locator('.rrow summary').count(): await ck('.rrow:nth-child(2) summary')
        await pg.fill('.rrow:nth-child(2) .r-mat', '12345'); await pg.fill('#lundi', 'Essai A\nEssai B'); await ck('#saveset')
    await step('Réglages : enregistrer', f, 'S.roster[1].mat==="12345"&&S.lundi.length===2&&S.roster.length>=6&&S.roster.every(r=>/^[A-Z]{3}$/.test(r.tri)&&r.color)')
    async def f(): await go('notifs'); n = await S('S.notifs.length'); await ck('.ndel'); assert await S('S.notifs.length') <= n
    await step('Notifications : suppression', f, 'true')
    async def f(): await go('stats'); await go('ats')
    await step('Statistiques et horaires ATS', f, 'true')
    # ---- tout est conservé après rechargement, et envoyé à la base
    await pg.wait_for_timeout(2500); etat = await pg.evaluate('JSON.stringify(window.CABB.S)')
    await pg.reload(); await pg.wait_for_selector('#orca-pill', timeout=15000); await pg.wait_for_timeout(1500)
    if not await S('(D.events||[]).some(e=>/Averse sur/.test(e.text))&&Object.values(V).flat().some(v=>v.cs==="TST1"&&v.hd==="19:11")'): ko.append('Rechargement : saisies perdues')
    else: ok.append('Rechargement')
    base = json.dumps([d['data'] for d in m.docs.values()], ensure_ascii=False)
    for t in ('Averse sur le terrain', 'TST1', 'Stage essai', '12345'):
        if t not in base: ko.append('Synchronisation : « ' + t + ' » absent de la base')
    await c.close(); return ok, ko, errs, json.loads(etat)

def norm(o):
    """retire ce qui change à chaque passage : identifiants et heures d'enregistrement"""
    ids = {}; t = json.dumps(o, sort_keys=True, ensure_ascii=False)
    t = re.sub(r'"(id|at|t|sent|v0At|sess|lot)": "[^"]*"', r'"\1": "*"', t); t = re.sub(r'20\d\d-\d\d-\d\d \d\d:\d\d(:\d\d)?', '*', t); t = re.sub(r'"(ev|med):[^"]*"', '"*"', t)
    return json.loads(t)
def diff(a, b, p=''):
    if type(a) != type(b): return [f'{p} : {str(a)[:80]} | {str(b)[:80]}']
    if isinstance(a, dict): return [x for k in sorted(set(a) | set(b)) for x in (diff(a[k], b[k], p + '/' + k) if k in a and k in b else [f'{p}/{k} : {"absent" if k not in a else "présent"} avant, {"absent" if k not in b else "présent"} après : {str(a.get(k, b.get(k)))[:90]}'])]
    if isinstance(a, list):
        if len(a) != len(b): return [f'{p} : {len(a)} éléments | {len(b)} éléments']
        return [x for i, (y, z) in enumerate(zip(a, b)) for x in diff(y, z, f'{p}[{i}]')]
    return [] if a == b else [f'{p} : {str(a)[:80]} | {str(b)[:80]}']

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); bad = 0; R = []
        sites = sys.argv[1:] or [m.SITE]
        for s in sites:
            ok, ko, er, et = await parcours(b, s); R.append(et); print(f'{s} : {len(ok)} réussis, {len(ko)} ratés, erreurs {er}'); [print('   RATÉ', x) for x in ko]; bad += len(ko) + len(er)
        if len(R) == 2:
            d = diff(norm(R[0]), norm(R[1])); print('différences de données :', len(d)); [print('  ', x) for x in d[:30]]
        if len(sys.argv) < 2:
            for w, th in ((390, 'light'), (760, 'dark')):
                ok, ko, er, et = await parcours(b, sites[-1], w, th); print(f'{w} px {th} : {len(ok)} réussis, {len(ko)} ratés, erreurs {er}'); [print('   RATÉ', x) for x in ko]; bad += len(ko) + len(er)
        await b.close(); sys.exit(1 if bad else 0)
if __name__ == '__main__': asyncio.run(main())

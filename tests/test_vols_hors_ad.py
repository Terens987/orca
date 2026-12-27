"""Vols hors aérodrome en deux temps : départ validé, vol « en vol » en haut de la liste, puis arrivée."""
import asyncio, datetime, os, test_synchro as m
from playwright.async_api import async_playwright

J = '2026-12-27'
def vol(i, **k): return dict(dict(id=i, d=J, cs=i, reg=i, typ='EC30', comp='PRIV', tag=0, fr='V', hd='', ha=''), **k)
VOLS = [vol('VT1', sens='D', hd='19:05', prev=1, **{'from': 'NTTB', 'to': 'NTAA'}),
        vol('VT2', sens='D', hd='18:12', **{'from': 'NTTB', 'to': 'NTTR'}),
        vol('H1', sens='S', hd='19:12', prev=1, rd=1, **{'from': 'NTBR', 'to': ''}),
        vol('H2', sens='S', hd='19:14', prev=1, rd=1, **{'from': 'NTBF', 'to': 'NTTR'}),
        vol('H3', sens='S', hd='21:00', prev=1, rd=1, **{'from': 'NTBH', 'to': 'NTTR'}),
        vol('H4', sens='R', ha='19:40', prev=1, **{'from': 'NTTR', 'to': 'NTBP'}),
        vol('H5', sens='S', hd='19:20', prev=1, rd=1, **{'from': 'NTBM', 'to': 'NTTR'}),
        vol('L1', sens='L', hd='19:16', prev=1, rd=1, **{'from': 'NTTB', 'to': 'NTTB'})]

SHOT = os.environ.get('ORCA_SHOTS')
async def main():
    m.docs[('NTTB', 'vols:' + J)] = {'site': 'NTTB', 'key': 'vols:' + J, 'data': VOLS, 'deleted': False, 'updated_at': m.now_iso(), 'updated_tri': None, 'version': 1}
    m.add_user('chef@exemple.fr', 'motdepasse1', 'CHA', 'admin')
    async with async_playwright() as p:
        b = await p.chromium.launch(); ctx, pg, errs = await m.device(b, 'chef@exemple.fr', 'motdepasse1')
        await pg.clock.set_fixed_time(datetime.datetime(2026, 12, 27, 19, 28, tzinfo=datetime.timezone.utc))
        await pg.set_viewport_size({'width': 1360, 'height': 1300})
        await pg.evaluate("location.hash='#pv'"); await pg.wait_for_timeout(300)
        await pg.evaluate("location.hash='#vols'"); await pg.wait_for_timeout(500)
        async def redessine(): await pg.evaluate("window.CABB.replace(window.CABB.S)"); await pg.wait_for_timeout(200)
        async def photo(n):
            if SHOT: await pg.screenshot(path=f'{SHOT}/hors_{n}.png')
        V = lambda i: pg.evaluate("i=>Object.values(window.CABB.S.vols).flat().find(x=>x.id===i)", i)
        async def valide(i): await pg.locator(f'#vr_{i} .fc-real button').click(); await pg.wait_for_timeout(150)
        court = await pg.evaluate("document.querySelectorAll('.vft tr.todo').length"); await pg.click('[data-vtout]'); await pg.wait_for_timeout(150)
        assert court < await pg.evaluate("document.querySelectorAll('.vft tr.todo').length")
        ids = await pg.evaluate("[...document.querySelectorAll('.vft tr[data-vedit]')].map(x=>x.id.slice(3))")
        assert ids[:4] == ['H1', 'H2', 'L1', 'H5'] and ids.index('H3') > ids.index('VT1'), ids
        t = await pg.locator('#vr_H1').inner_text(); assert 'En vol depuis 19:12' in t and 'Arrivé maintenant' in t and 'en retard' not in t, t
        await photo('pc')
        # sans lieu d'arrivée : refusé, rien ne change
        await valide('H1'); v = await V('H1'); assert v['prev'] and v['hd'] == '19:12' and not v['ha'], v
        # lieu choisi (gardé si la page se redessine), puis Maintenant = arrivée
        await pg.select_option('#ad_H1', 'NTBF'); await redessine(); await valide('H1'); v = await V('H1')
        assert (v['hd'], v['ha'], v['to'], v['sens']) == ('19:12', '19:28', 'NTBF', 'V') and 'prev' not in v and 'rd' not in v, v
        # heure tapée
        await pg.fill('#r_H2', '1926'); assert '19:26' in await pg.locator('#vr_H2 .fc-real button').inner_text()
        await valide('H2'); v = await V('H2'); assert (v['hd'], v['ha'], v['sens']) == ('19:14', '19:26', 'S') and 'prev' not in v, v
        # heure avant le départ : confirmation, rien d'enregistré
        await pg.fill('#r_H5', '1900'); await valide('H5'); assert (await V('H5'))['prev']; await pg.keyboard.press('Escape'); await pg.wait_for_timeout(150)
        # arrivée remplie dans la fiche
        await pg.locator('#vr_H5 .c-vol').click(); await pg.wait_for_timeout(200);
        await pg.fill('#vf_h2', '19:27'); await pg.locator('#dlg button.pri, #dlg [type=submit]').last.click(); await pg.wait_for_timeout(300)
        v = await V('H5'); assert (v['hd'], v['ha']) == ('19:20', '19:27') and 'prev' not in v, v
        # arrivée hors AD classique : une seule étape
        await valide('H4'); v = await V('H4'); assert v['ha'] == '19:28' and 'prev' not in v, v
        # vol local : inchangé, et plus « en vol » une fois atterri
        await valide('L1'); v = await V('L1'); assert (v['hd'], v['ha']) == ('19:16', '19:28') and 'prev' not in v, v
        assert 'en vol' not in await pg.locator('#vr_L1').inner_text()
        # départ prévu plus tard : 1er appui = départ , le vol reste en cours
        await pg.clock.set_fixed_time(datetime.datetime(2026, 12, 27, 20, 45, tzinfo=datetime.timezone.utc)); await redessine()
        await valide('H3'); v = await V('H3'); assert v['hd'] == '20:45' and v['prev'] and v['rd'] and not v['ha'], v
        await valide('H3'); v = await V('H3'); assert v['ha'] == '20:45' and 'prev' not in v, v
        # nouveau vol saisi avec le départ seul
        await pg.locator('[data-vnew]').first.click(); await pg.wait_for_timeout(200)
        await pg.fill('#vf_r', 'FOTST'); await pg.locator('#dlg input[name=sens][value=H]').evaluate("e=>{e.checked=true;e.dispatchEvent(new Event('change',{bubbles:true}))}"); await pg.wait_for_timeout(100)
        await pg.fill('#vf_x', 'NTBR'); await pg.fill('#vf_h', '20:40'); await pg.wait_for_timeout(100); assert 'reste en vol' in await pg.locator('#vf_dur').inner_text()
        await photo('fiche')
        await pg.locator('#dlg button.pri, #dlg [type=submit]').last.click(); await pg.wait_for_timeout(300)
        first = pg.locator('.vft tr[data-vedit]').first; t = await first.inner_text(); assert 'FOTST' in t and 'En vol depuis 20:40' in t, t
        for w in (1000, 760, 390):
            await pg.set_viewport_size({'width': w, 'height': 1000}); await pg.wait_for_timeout(150)
            r = await pg.evaluate("(()=>{const f=document.querySelector('.fc-real.air').getBoundingClientRect(),c=document.querySelector('.vft tr').closest('.vtbl').getBoundingClientRect();return [f.left>=c.left-1,f.right<=c.right+1]})()"); print(w, r)
            await photo(w)
        assert not errs, errs
        print('OK vols hors AD en deux temps'); await b.close()
asyncio.run(main())

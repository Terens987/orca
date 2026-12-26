"""Formations : gérées par le chef seulement, participants avertis (base simulée)."""
import asyncio, json, test_synchro as m
from playwright.async_api import async_playwright

async def main():
    m.add_user('chef@exemple.fr', 'motdepasse1', 'CHA', 'admin'); m.add_user('ctrl@exemple.fr', 'motdepasse2', 'ALP', 'ctrl')
    async with async_playwright() as p:
        b = await p.chromium.launch(); _, c, e1 = await m.device(b, 'chef@exemple.fr', 'motdepasse1')
        async def form(sel, vals, who=None):
            await c.click(sel); await c.wait_for_selector('#ff_n')
            for k, v in vals.items(): await (c.select_option if k in ('ff_s', 'ff_t') else c.fill)('#' + k, v)
            for t, on in (who or {}).items(): await c.set_checked(f'#dlg input[name="w_{t}"]', on, force=True)
            await c.click('#dlg .foot .pri[type=submit]'); await c.wait_for_timeout(300)
        msgs = lambda: c.evaluate("window.CABB.S.notifs.filter(n=>n.link==='formations').map(n=>n.to+' : '+n.text)")
        await c.evaluate("location.hash='#formations'"); await c.wait_for_timeout(600)
        await form('.top [data-fnew]', {'ff_n': 'Stage essai', 'ff_a': '2027-05-10', 'ff_b': '2027-05-12'}, {'CHA': False, 'ALP': True})
        fid = await c.evaluate("window.CABB.S.forms.find(f=>f.titre==='Stage essai').id"); ed = f'[data-fact="edit|{fid}"]'
        await form(ed, {'ff_s': 'confirmee'})
        await form(ed, {'ff_a': '2027-05-17', 'ff_b': '2027-05-19'})
        await form(ed, {'ff_o': 'remarque seule'})
        await form(ed, {}, {'BRA': True})
        await form(ed, {}, {'BRA': False})
        await c.click(f'[data-fact="cancel|{fid}"]'); await c.wait_for_timeout(300); await c.click('#dlg .foot .pri[type=submit]'); await c.wait_for_timeout(400)
        L = await msgs(); print('\n'.join(L))
        exp = ['ALP : Formation planifiée', 'ALP : Formation confirmée', 'ALP : Dates modifiées', 'BRA : Formation confirmée', 'BRA : Tu es retiré', 'ALP : Formation annulée']
        assert len(L) == len(exp) and all(x.startswith(y) for x, y in zip(L, exp)), L
        await form('.top [data-fnew]', {'ff_n': 'Stage visible', 'ff_a': '2027-06-10', 'ff_b': '2027-06-11'}, {'CHA': False, 'ALP': True})
        await c.wait_for_timeout(5000)
        before = json.dumps(m.docs[('NTTB', 'k:forms')]['data'], sort_keys=True)
        _, a, e2 = await m.device(b, 'ctrl@exemple.fr', 'motdepasse2')
        await a.evaluate("location.hash='#formations'"); await a.wait_for_timeout(600)
        for t in ['avenir', 'besoins', 'prev', 'passees']:
            await a.click(f'[data-ftab="{t}"]'); await a.wait_for_timeout(200)
            n = await a.locator('main [data-fnew], main [data-fact], main [data-flink], main [data-fign]').count(); assert n == 0, (t, n)
            if t == 'avenir': assert 'Stage visible' in await a.inner_text('main'); await a.screenshot(path='/tmp/ctl_form.png')
        await a.evaluate("location.hash='#notifs'"); await a.wait_for_timeout(500); assert 'Dates modifiées par le chef CA' in await a.inner_text('main')
        await a.wait_for_timeout(4500)
        assert before == json.dumps(m.docs[('NTTB', 'k:forms')]['data'], sort_keys=True), 'un contrôleur a modifié les formations'
        assert not e1 and not e2, (e1, e2); print('formations : chef seul, participants avertis OK'); await b.close()
asyncio.run(main())

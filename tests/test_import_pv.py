"""Import d'un PV Excel : chaque ajout est montré et peut être décoché, rien de saisi dans ORCA n'est modifié ni doublé.
Fiche d'un vol : le résumé de « Plus de détails » suit les cases remplies toutes seules d'après l'avion."""
import asyncio, datetime, io, os, zipfile, test_synchro as m
from xml.sax.saxutils import escape
from playwright.async_api import async_playwright

def xlsx(feuilles):   # { 'MAR': (date, [(heure 'HHMM' ou None, texte)…]) }
    f = io.BytesIO(); z = zipfile.ZipFile(f, 'w', zipfile.ZIP_DEFLATED); R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'; N = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
    z.writestr('xl/workbook.xml', f'<workbook xmlns="{N}" xmlns:r="{R}"><sheets>' + ''.join(f'<sheet name="{n}" sheetId="{i}" r:id="r{i}"/>' for i, n in enumerate(feuilles, 1)) + '</sheets></workbook>')
    z.writestr('xl/_rels/workbook.xml.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + ''.join(f'<Relationship Id="r{i}" Target="worksheets/sheet{i}.xml" Type="x"/>' for i in range(1, len(feuilles) + 1)) + '</Relationships>')
    for i, (d, L) in enumerate(feuilles.values(), 1):
        n = (datetime.date.fromisoformat(d) - datetime.date(1899, 12, 30)).days
        rows = f'<row r="5"><c r="C5"><v>{n}</v></c></row>' + ''.join(f'<row r="{r}">' + (f'<c r="A{r}"><v>{int(h)}</v></c>' if h else '') + f'<c r="B{r}" t="inlineStr"><is><t>{escape(t)}</t></is></c></row>' for r, (h, t) in enumerate(L, 6))
        z.writestr(f'xl/worksheets/sheet{i}.xml', f'<worksheet xmlns="{N}"><sheetData>{rows}</sheetData></worksheet>')
    z.close(); return f.getvalue()

BASE = [('700', 'Prise de service'), (None, 'Contrôle quotidien : RAS'), (None, 'Situation opérationnelle : RAS')]
FIC = xlsx({'MAR': ('2026-12-22', BASE + [(None, 'RCC 6/6/6')]),
            'VEN': ('2026-12-25', BASE + [('705', 'Inspection de piste : RAS'), ('910', 'alarme défaut onduleur'), ('1130', 'Exercice incendie')]),
            'SAM': ('2026-12-26', BASE + [('1715', 'Inspection de piste : 5/5/5'), ('710', 'Balisage changé, très long commentaire pour vérifier que rien ne sort de la fenêtre même quand le texte ne tient pas sur une ligne')])})
P = {'controle': 'RAS', 'situation': 'RAS'}
JOURS = {'2026-12-22': {'imported': 1, 'prise': P, 'events': [{'id': 'h2026-12-220', 'time': '07:00', 'text': 'RCC 6/6/6', 'at': 'import', 'author': '(PV)'}]},
         '2026-12-25': {'prise': P, 'insp': {'im': {'time': '07:26', 'rwycc': '6/6/6', 'by': 'BRA'}}, 'events': [{'id': 'a1', 'time': '09:10', 'text': 'Alarme sur platine AMI, ET informé', 'author': 'BRA', 'at': '2026-12-25 11:00'}]}}

async def main():
    for d, x in JOURS.items(): m.docs[('NTTB', 'day:' + d)] = {'site': 'NTTB', 'key': 'day:' + d, 'data': x, 'deleted': False, 'updated_at': m.now_iso(), 'updated_tri': None, 'version': 1}
    m.add_user('chef@exemple.fr', 'motdepasse1', 'CHA', 'admin')
    async with async_playwright() as p:
        b = await p.chromium.launch(); ctx, pg, errs = await m.device(b, 'chef@exemple.fr', 'motdepasse1')
        await pg.clock.set_fixed_time(datetime.datetime(2026, 12, 27, 20, 0, tzinfo=datetime.timezone.utc))
        async def importe():
            await pg.evaluate("location.hash='#pv'"); await pg.wait_for_timeout(300)
            await pg.evaluate("b=>{const t=new DataTransfer();t.items.add(new File([Uint8Array.from(b)],'PV.xlsx'));for(const n of ['dragenter','dragover','drop'])document.body.dispatchEvent(new DragEvent(n,{bubbles:true,cancelable:true,dataTransfer:t}))}", list(FIC)); await pg.wait_for_timeout(700)
            return await pg.locator('#dlg').inner_text()
        J = lambda d: pg.evaluate("d=>JSON.parse(JSON.stringify(CABB.S.days[d]))", d)
        for w in (1300, 760, 390):
            await pg.set_viewport_size({'width': w, 'height': 1000}); t = await importe()
            assert await pg.evaluate("(()=>{const d=document.querySelector('.dlg'),r=d.getBoundingClientRect();return d.scrollWidth<=d.clientWidth+1&&[...d.querySelectorAll('*')].every(e=>e.getBoundingClientRect().right<=r.right+1)})()"), f'déborde à {w} px'
            if os.environ.get('ORCA_SHOTS'): await pg.screenshot(path=f"{os.environ['ORCA_SHOTS']}/pv_{w}.png")
            if w != 390: await pg.keyboard.press('Escape'); await pg.evaluate("document.querySelector('#ov')&&document.querySelector('[data-x]').click()")
        assert 'rien à ajouter' in t and '11:30 Exercice incendie' in t and 'Ressemble à une ligne' in t and '07:26 dans ORCA, 07:05' in await pg.locator('#dlg').evaluate('e=>e.textContent'), t
        assert await pg.locator('[data-pvop]:not(:checked)').count() == 1
        await pg.locator('#dlg button.pri, #dlg [type=submit]').last.click(); await pg.wait_for_timeout(300)
        a, v, s = await J('2026-12-22'), await J('2026-12-25'), await J('2026-12-26')
        assert len(a['events']) == 1 and 'hist' not in a, a
        assert [e['text'] for e in v['events']] == ['Alarme sur platine AMI, ET informé', 'Exercice incendie'] and v['insp']['im']['time'] == '07:26' and 'Exercice incendie' in v['hist'][-1]['to'], v
        assert s['insp'] and s['prise'] == P and len(s['events']) == 1, s
        # fiche d'un vol : l'avion connu est en VFR, le résumé doit suivre
        await pg.set_viewport_size({'width': 1300, 'height': 1000})
        await pg.evaluate("CABB.S.avions.FTSTH={comp:'TNH',typ:'EC30',mtow:'2',fr:'V',com:1}; location.hash='#vols'"); await pg.wait_for_timeout(400)
        await pg.get_by_text('+ Ajouter un vol').first.click(); await pg.wait_for_timeout(200)
        await pg.locator('#vf_r').press_sequentially('FTSTH'); await pg.locator('#vf_r').press('Tab'); await pg.wait_for_timeout(200)
        r = await pg.locator('#vf_res').evaluate('e=>e.textContent'); fr = await pg.locator('#vf_f').input_value()
        assert fr == 'V' and 'VFR' in r and 'IFR' not in r, (fr, r)
        assert not errs, errs; await b.close()
    print('Import du PV Excel et résumé du vol : OK')
asyncio.run(main())

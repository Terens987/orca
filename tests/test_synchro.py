import os
"""Test de bout en bout d'ORCA avec une fausse base Supabase (réseau vers supabase.co indisponible ici)."""
import asyncio, json, re, time, uuid, glob, os
from urllib.parse import urlparse, parse_qs
from playwright.async_api import async_playwright

BASE = 'https://bjuqryiljqlewhpebact.supabase.co'
SITE = 'http://localhost:8765/'
users = {}      # email -> {id, password}
tokens = {}     # token -> user_id
profiles = {}   # user_id -> profile
docs = {}       # (site,key) -> row
clock = [0]

def now_iso():
    clock[0] += 1
    return time.strftime('%Y-%m-%dT%H:%M:%S', time.gmtime(1797700000 + clock[0])) + '.000000+00:00'

def add_user(email, pw, tri, role, status='active'):
    uid = str(uuid.uuid4()); users[email] = {'id': uid, 'password': pw}
    profiles[uid] = {'user_id': uid, 'email': email, 'site': 'NTTB' if status == 'active' else None, 'tri': tri, 'role': role, 'status': status, 'created_at': now_iso()}
    return uid

def prof(uid):
    p = profiles.get(uid); return p if p and p['status'] == 'active' else None
def is_chef(uid): p = prof(uid); return bool(p and p['role'] in ('chef', 'interim', 'admin'))
def can_read(uid, site, key):
    p = prof(uid)
    if not p or p['site'] != site: return False
    if key.startswith('priv:'): return is_chef(uid)
    if key.startswith('lic:'): return is_chef(uid) or key == 'lic:' + (p['tri'] or '')
    return True
def can_write(uid, site, key):
    p = prof(uid)
    if not p or p['site'] != site: return False
    if key.startswith('priv:') or key.startswith('ref:') or key == 'roster': return is_chef(uid)
    if key.startswith('lic:'): return is_chef(uid) or key == 'lic:' + (p['tri'] or '')
    return True

# amorçage (comme le fichier importé par l'administrateur)
seed = json.load(open(os.environ.get('ORCA_SEED', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'donnees-demo.json'))))
for k, v in seed['docs'].items():
    docs[('NTTB', k)] = {'site': 'NTTB', 'key': k, 'data': v, 'deleted': False, 'updated_at': now_iso(), 'updated_tri': None, 'version': 1}

calls = {'push': 0, 'pull': 0}

async def handle(route, request):
    u = urlparse(request.url); q = parse_qs(u.query); path = u.path
    auth = request.headers.get('authorization', '')
    uid = tokens.get(auth.replace('Bearer ', ''))
    def J(obj, status=200): return route.fulfill(status=status, content_type='application/json', body=json.dumps(obj), headers={'access-control-allow-origin': '*'})
    if request.method == 'OPTIONS':
        return await route.fulfill(status=204, headers={'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*'})
    body = json.loads(request.post_data) if request.post_data else None
    if path == '/auth/v1/token':
        if q['grant_type'][0] == 'password':
            us = users.get(body['email'])
            if not us or us['password'] != body['password']: return await J({'error_description': 'Invalid login credentials'}, 400)
            t = str(uuid.uuid4()); tokens[t] = us['id']
            return await J({'access_token': t, 'refresh_token': 'r' + t, 'expires_in': 3600, 'user': {'id': us['id'], 'email': body['email']}})
        t0 = body['refresh_token'][1:]
        if t0 not in tokens: return await J({'error': 'bad'}, 400)
        t = str(uuid.uuid4()); tokens[t] = tokens[t0]
        return await J({'access_token': t, 'refresh_token': 'r' + t, 'expires_in': 3600})
    if path == '/auth/v1/signup':
        uid2 = str(uuid.uuid4()); users[body['email']] = {'id': uid2, 'password': body['password']}
        profiles[uid2] = {'user_id': uid2, 'email': body['email'], 'site': None, 'tri': None, 'role': 'ctrl', 'status': 'pending', 'created_at': now_iso()}
        t = str(uuid.uuid4()); tokens[t] = uid2
        return await J({'access_token': t, 'refresh_token': 'r' + t, 'expires_in': 3600, 'user': {'id': uid2, 'email': body['email']}})
    if path == '/auth/v1/logout': return await J({})
    if not uid: return await J({'message': 'JWT'}, 401)
    if path == '/rest/v1/profiles':
        if request.method == 'GET':
            mine = prof(uid)
            out = [p for p in profiles.values() if p['user_id'] == uid or (mine and p['site'] == mine['site']) or (is_chef(uid) and p['status'] == 'pending')]
            if 'user_id' in q: out = [p for p in out if p['user_id'] == q['user_id'][0][3:]]
            return await J(out)
        if request.method == 'PATCH':
            target = q['user_id'][0][3:]
            if not is_chef(uid): return await J({'message': 'Modification réservée au chef CA'}, 403)
            if body.get('tri') and any(p['tri'] == body['tri'] and p['user_id'] != target and p['site'] == 'NTTB' for p in profiles.values()): return await J({'message': 'dup'}, 409)
            profiles[target].update(body); return await route.fulfill(status=204)
    if path == '/rest/v1/docs':
        if request.method == 'GET':
            calls['pull'] += 1
            site = q['site'][0][3:]
            rows = [r for r in docs.values() if r['site'] == site and can_read(uid, site, r['key'])]
            if 'key' in q: ks = re.findall(r'"([^"]+)"', q['key'][0]); rows = [r for r in rows if r['key'] in ks]
            if 'updated_at' in q: since = q['updated_at'][0][3:]; rows = [r for r in rows if r['updated_at'] > since.replace('Z', '+00:00').replace('.000+00:00', '.000000+00:00')]
            rows.sort(key=lambda r: r['updated_at'])
            off = int(q.get('offset', ['0'])[0]); lim = int(q.get('limit', ['1000'])[0])
            return await J([{k: r[k] for k in ('key', 'data', 'deleted', 'updated_at', 'updated_tri', 'version')} for r in rows[off:off + lim]])
        if request.method == 'POST':
            calls['push'] += 1
            for row in body:
                if not can_write(uid, row['site'], row['key']): return await J({'message': 'new row violates row-level security policy'}, 403)
            for row in body:
                old = docs.get((row['site'], row['key']))
                docs[(row['site'], row['key'])] = {'site': row['site'], 'key': row['key'], 'data': json.loads(json.dumps(row['data'], sort_keys=True)), 'deleted': row['deleted'], 'updated_at': now_iso(), 'updated_tri': prof(uid)['tri'], 'version': (old['version'] + 1) if old else 1}
            return await route.fulfill(status=201)
    return await J({'message': 'not mocked ' + path}, 404)

async def device(b, email, pw):
    ctx = await b.new_context(viewport={'width': 1300, 'height': 900})
    await ctx.route(BASE + '/**', handle)
    pg = await ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto(SITE)
    await pg.wait_for_selector('.orca-login')
    await pg.fill('input[name=email]', email); await pg.fill('input[name=password]', pw)
    await pg.click('.orca-card button.pri')
    await pg.wait_for_selector('#orca-pill', timeout=15000)
    await pg.wait_for_timeout(4500)
    return ctx, pg, errs

async def main():
    add_user('chef@exemple.fr', 'motdepasse1', 'CHA', 'admin')
    add_user('ctrl@exemple.fr', 'motdepasse2', 'ALP', 'ctrl')
    async with async_playwright() as p:
        b = await p.chromium.launch()
        # 1) premier appareil (administrateur) : démarre l'appli et envoie l'état initial
        c1, t1, e1 = await device(b, 'chef@exemple.fr', 'motdepasse1')
        nkeys = len([k for k in docs if not k[1].startswith('ref:')])
        print('1. CHA connecté, pastille :', await t1.inner_text('#orca-pill'), '| documents en base :', nkeys, '| user :', await t1.evaluate('window.CABB.S.user'), '| erreurs :', e1)
        # matricules : en privé, pas dans le roster public
        print('   roster public sans matricule :', all('mat' not in r for r in docs[('NTTB', 'roster')]['data']), '| priv:mat présent :', ('NTTB', 'priv:mat') in docs)
        # 2) deuxième appareil : un contrôleur
        c2, a2, e2 = await device(b, 'ctrl@exemple.fr', 'motdepasse2')
        S2 = await a2.evaluate('JSON.stringify({u:window.CABB.S.user, days:Object.keys(window.CABB.S.days||{}).length, lic:Object.keys(window.CABB.S.lic||{}), mats:(window.CABB.S.roster||[]).filter(r=>r.mat).length, hist: !!window.PVHIST})')
        print('2. ALP connecté :', S2, '| erreurs :', e2)
        # 3) ALP ajoute un événement au PV du jour -> CHA le reçoit
        await a2.goto(SITE + '#pv'); await a2.wait_for_timeout(800)
        today = await a2.evaluate("(()=>{const d=new Date();if(d.getHours()<5)d.setDate(d.getDate()-1);return d.toISOString().slice(0,10)})()")
        await a2.evaluate("(()=>{const S=window.CABB.S;const d=S.days[%r]||(S.days[%r]={});(d.events||(d.events=[])).push({id:'test1',t:'10:00',txt:'Essai synchro ALP',by:'ALP'});localStorage.setItem('cabb.v1',JSON.stringify(S));window.ORCA.changed()})()" % (today, today))
        await a2.wait_for_timeout(4000)
        print('3. Envoyé par ALP :', ('NTTB', 'day:' + today) in docs and any(e.get('id') == 'test1' for e in docs[('NTTB', 'day:' + today)]['data'].get('events', [])), '| pastille ALP :', await a2.inner_text('#orca-pill'))
        await t1.evaluate('window.ORCA.sync(true)'); await t1.wait_for_timeout(1500)
        got = await t1.evaluate("JSON.stringify(((window.CABB.S.days[%r]||{}).events||[]).map(e=>e.txt))" % today)
        print('   Reçu par CHA :', got, '| message :', await t1.evaluate("(document.getElementById('orca-toast')||{}).textContent"))
        # 4) hors ligne : CHA modifie sans réseau, puis le réseau revient
        await t1.evaluate('navigator.serviceWorker.ready.then(()=>1)'); await c1.set_offline(True); await t1.wait_for_timeout(300)
        await t1.evaluate("(()=>{const S=window.CABB.S;S.days[%r].events.push({id:'test2',t:'11:00',txt:'Saisi hors ligne',by:'CHA'});localStorage.setItem('cabb.v1',JSON.stringify(S));window.ORCA.changed()})()" % today)
        await t1.wait_for_timeout(3500)
        print('4. Hors ligne, pastille :', await t1.inner_text('#orca-pill'))
        await t1.reload(); await t1.wait_for_timeout(2500)
        print('   Rechargé hors ligne, appli ouverte :', await t1.evaluate("!!document.querySelector('#main') && !document.querySelector('.orca-login')"), '| saisie conservée :', await t1.evaluate("JSON.stringify(window.CABB && window.CABB.S.days[%r].events.map(e=>e.id))" % today))
        await c1.set_offline(False); await t1.evaluate("window.dispatchEvent(new Event('online'))"); await t1.wait_for_timeout(3000)
        print('   Réseau revenu, en base :', [e['id'] for e in docs[('NTTB', 'day:' + today)]['data']['events']], '| pastille :', await t1.inner_text('#orca-pill'))
        # 5) ALP tente de modifier l'équipe (réservé au chef)
        await a2.evaluate("(()=>{const S=window.CABB.S;S.roster[0].color='#000000';localStorage.setItem('cabb.v1',JSON.stringify(S));window.ORCA.sync(true)})()")
        await a2.wait_for_timeout(2500)
        print('5. Roster modifié par ALP refusé :', docs[('NTTB', 'roster')]['data'][0].get('color') != '#000000', '| version locale rétablie :', await a2.evaluate("window.CABB.S.roster[0].color") != '#000000', '| message :', await a2.evaluate("(document.getElementById('orca-toast')||{}).textContent"), '| pastille :', await a2.inner_text('#orca-pill'))
        # 6) nouveau compte en attente puis validation par le chef
        c3 = await b.new_context(); await c3.route(BASE + '/**', handle); n3 = await c3.new_page(); await n3.goto(SITE); await n3.wait_for_selector('.orca-login')
        await n3.click('[data-om=signup]'); await n3.fill('input[name=email]', 'nouveau@exemple.fr'); await n3.fill('input[name=password]', 'motdepasse3'); await n3.click('.orca-card button.pri'); await n3.wait_for_timeout(1500)
        print('6. Nouveau compte :', (await n3.inner_text('.orca-card h2')))
        await t1.click('#orca-pill'); await t1.click('[data-oaccts]'); await t1.wait_for_timeout(800)
        tr = t1.locator('tr', has_text='nouveau@exemple.fr'); await tr.locator('select[name=tri]').select_option('BRA'); await tr.locator('[data-ook]').click(); await t1.wait_for_timeout(800)
        await n3.reload(); await n3.wait_for_selector('#orca-pill', timeout=15000); await n3.wait_for_timeout(1500)
        print('   Après validation, BRA ouvre l\'appli :', await n3.evaluate('window.CABB.S.user'))
        await t1.screenshot(path='/tmp/orca_chef.png')
        await b.close()

if __name__ == "__main__": asyncio.run(main())

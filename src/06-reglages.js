// =====================================================================
// RÉGLAGES
// =====================================================================
// une fiche par contrôleur, repliée : on l'ouvre pour la modifier (plusieurs fiches peuvent être ouvertes à la fois)
const rOpen = new Set();
document.addEventListener('toggle', e => { const c = e.target; if (!c.classList || !c.classList.contains('rrow')) return; const t = c.querySelector('.r-tri').value; if (c.open) rOpen.add(t); else rOpen.delete(t); }, true);
function rosterRow(r, i) {
  return `<details class="card rrow" ${!r.tri || rOpen.has(r.tri) ? 'open' : ''}><summary class="prof"><span class="av" style="background:${esc(r.color || '#555')}">${esc(r.tri || '?')}</span><div><b>${esc([r.first, r.last].filter(Boolean).join(' ') || 'Nouveau contrôleur')}</b><div class="note">${esc(roleLabel(r.tri))}${r.tri === S.user ? ' · connecté' : ''}</div></div>${r.isp ? '<span class="chip">ISP</span>' : ''}<svg class="rchev" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></summary><div class="fg rfg">
  <div><label for="rt${i}">Trigramme</label><input id="rt${i}" class="r-tri" maxlength="3" value="${esc(r.tri)}" autocapitalize="characters"></div>
  <div><label for="rf${i}">Prénom</label><input id="rf${i}" class="r-first" value="${esc(r.first)}"></div>
  <div><label for="rl${i}">Nom</label><input id="rl${i}" class="r-last" value="${esc(r.last)}"></div>
  <div><label for="rm${i}">Matricule</label><input id="rm${i}" class="r-mat" inputmode="numeric" value="${esc(r.mat || '')}" placeholder="à saisir"></div>
  <div><label for="rc${i}">Couleur du badge</label><div class="row" style="gap:6px"><input id="rc${i}" class="r-col" type="color" value="${esc(r.color || '#555555')}" style="padding:2px;height:40px">${window.EyeDropper ? `<button type="button" class="pip" data-pip title="Pipette : prendre une couleur n'importe où sur l'écran" aria-label="Pipette">💧</button>` : ''}</div></div>
  <div><label for="rx${i}">Couleur du texte</label><div class="row" style="gap:6px"><input id="rx${i}" class="r-col r-txt" type="color" value="${esc(r.txt || '#ffffff')}" style="padding:2px;height:40px">${window.EyeDropper ? `<button type="button" class="pip" data-pip title="Pipette" aria-label="Pipette">💧</button>` : ''}</div></div>
  <div><label for="rn${i}">Rôle</label><select id="rn${i}" class="r-fn">${Object.entries(ROLES).map(([k, v]) => `<option value="${k}" ${k === (r.fn || 'ctrl') ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
  <div><label for="ro${i}">Vacations</label><select id="ro${i}" class="r-only"><option value="" ${!r.only ? 'selected' : ''}>Matin et après-midi</option><option value="AM" ${r.only === 'AM' ? 'selected' : ''}>Matin uniquement</option><option value="PM" ${r.only === 'PM' ? 'selected' : ''}>Après-midi uniquement</option></select></div>
  <div><label for="rg${i}">Préférence (génération)</label><select id="rg${i}" class="r-gpref"><option value="" ${!r.gpref ? 'selected' : ''}>Aucune</option><option value="proche" ${r.gpref === 'proche' ? 'selected' : ''}>Habite près : bouche les trous</option><option value="groupe" ${r.gpref === 'groupe' ? 'selected' : ''}>Jours regroupés (repos d'affilée)</option></select></div>
  <div><label class="chk" style="padding:9px 0"><input type="checkbox" class="r-isp" ${r.isp ? 'checked' : ''}> ISP (instructeur)</label></div>
  <div><label for="rw${i}">Congés (sem.)</label><input id="rw${i}" class="r-cw" inputmode="decimal" value="${esc(r.cw ?? '')}" placeholder="à saisir"></div>
  <div><label for="rr${i}">Reliquat (jours)</label><input id="rr${i}" class="r-rel" inputmode="numeric" value="${esc(r.rel ?? '')}" placeholder="0"></div>
</div><div class="acts"><button type="button" class="danger" data-delr>Retirer ce contrôleur</button></div></details>`;
}
function viewSet() {
  const can = isChef();
  return `<div class="top"><h1>Réglages</h1></div>
  <div class="box"><h2>Mon compte</h2><div class="fg"><div><label>Trigramme</label><div style="padding:9px 0">${S.user ? triTag(S.user) + ' ' + esc(nameOf(S.user)) : '—'}</div></div>
  <div><label>Rôle</label><div style="padding:9px 0"><b>${S.user ? esc(roleLabel(S.user)) : '—'}</b></div></div><div><label>E-mail</label><div style="padding:9px 0">${esc((window.ORCA && ORCA.email) || '—')}</div></div></div>
  <p class="note">Le trigramme et le rôle sont liés à ton compte ORCA (réglés par le chef CA). Le chef CA indiqué sur le TdS de la semaine reçoit aussi les droits de chef CA. Mot de passe et déconnexion : pastille de synchro en bas à droite.</p></div>
  ${can ? `<div class="box setb"><h2>Contrôleurs</h2><p class="note">Touche un nom pour ouvrir sa fiche. La couleur du trigramme est reprise partout : PV, vacations, TDS.</p><div class="vacs" id="rost">${S.roster.map((r, i) => rosterRow(r, i)).join('')}</div>
  <div class="acts" style="margin-top:8px"><button type="button" id="addr">+ Ajouter un contrôleur</button></div>
  <h2 style="margin-top:14px">Compléments d'inspection</h2><label for="comps">Un par ligne</label><textarea id="comps" rows="3">${esc(S.comps.join('\n'))}</textarea>
  <h2 style="margin-top:14px">Lieux des vols hors aérodrome</h2><label for="lieux">Un par ligne : code ; nom ; dans la CTR (oui, non ou ? pour demander)</label><textarea id="lieux" rows="6">${esc(S.lieux != null ? S.lieux : (typeof LIEUX0 !== 'undefined' && LIEUX0[OACI]) || '')}</textarea>
  <h2 style="margin-top:14px">Essais du lundi</h2><label for="lundi">Un par ligne</label><textarea id="lundi" rows="3">${esc(S.lundi.join('\n'))}</textarea>
  <div class="acts setsave"><button class="pri" id="saveset">Enregistrer les réglages</button></div></div>` : '<div class="box note">Les listes (contrôleurs, compléments, essais du lundi) sont réglées par le chef CA.</div>'}
  ${can ? extMailBox() : ''}
  <div class="box"><h2>Données</h2><p class="note">Les données sont gardées dans ce navigateur (utilisables hors ligne)${saveOk ? '' : ' (enregistrement actuellement impossible)'} et synchronisées avec la base ORCA dès qu'il y a du réseau : voir la pastille en bas de l'écran. L'export reste possible pour une sauvegarde.</p>
  <div class="acts"><button id="exp">Copier l'export</button><button id="imp">Importer…</button>${can && !window.ORCA ? '<button id="wipe">Tout effacer</button>' : ''}</div></div>`;
}
// pipette (Chrome / Edge) : prendre une couleur n'importe où sur l'écran
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-pip]'); if (!b || !window.EyeDropper) return;
  try { const r = await new EyeDropper().open(), i = b.closest('.row').querySelector('input[type=color]'); i.value = r.sRGBHex; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); }
  catch (err) { if (err && err.name !== 'AbortError') toast('Pipette indisponible dans cet affichage : ouvre la version hors ligne dans Chrome ou Edge'); }
});
// couleur : enregistrée tout de suite (chef CA et intérimaire uniquement)
document.addEventListener('change', e => {
  if (!e.target.classList || !e.target.classList.contains('r-col')) return;
  if (!isChef()) return toast('Réservé au chef CA');
  const tri = e.target.closest('.rrow').querySelector('.r-tri').value.trim().toUpperCase(), r = S.roster.find(x => x.tri === tri);
  if (r) { if (e.target.classList.contains('r-txt')) r.txt = e.target.value; else r.color = e.target.value; save(); toast(`Couleur de ${tri} enregistrée`); render(); }
});
document.addEventListener('input', e => {
  const c = e.target.closest('.rrow'); if (!c) return;
  const av = c.querySelector('.av'); av.style.background = c.querySelector('.r-col:not(.r-txt)').value; av.style.color = c.querySelector('.r-txt').value; av.textContent = c.querySelector('.r-tri').value.toUpperCase() || '?';
  c.querySelector('.prof b').textContent = [c.querySelector('.r-first').value, c.querySelector('.r-last').value].filter(Boolean).join(' ') || 'Nouveau contrôleur';
});
document.addEventListener('change', e => {
  if (e.target.id === 'setuser') { S.user = e.target.value; save(); render(); }
});
document.addEventListener('click', async e => {
  const id = e.target.id;
  if (id === 'saveset') {
    const lines = v => v.split('\n').map(x => x.trim()).filter(Boolean);
    const rs = [...document.querySelectorAll('.rrow')].map(c => ({ tri: c.querySelector('.r-tri').value.trim().toUpperCase(), first: c.querySelector('.r-first').value.trim(), last: c.querySelector('.r-last').value.trim(), mat: (c.querySelector('.r-mat') || { value: '' }).value.trim(), color: c.querySelector('.r-col:not(.r-txt)').value, txt: c.querySelector('.r-txt').value, fn: c.querySelector('.r-fn').value, only: c.querySelector('.r-only').value, gpref: c.querySelector('.r-gpref').value, isp: c.querySelector('.r-isp').checked, cw: c.querySelector('.r-cw').value.trim().replace(',', '.'), rel: c.querySelector('.r-rel').value.trim() })).filter(r => r.tri);
    if (rs.some(r => !/^[A-Z]{3}$/.test(r.tri))) return toast('Trigramme : 3 lettres');
    if (new Set(rs.map(r => r.tri)).size !== rs.length) return toast('Trigramme en double');
    S.roster = rs;
    S.comps = lines($('#comps').value); S.lundi = lines($('#lundi').value); if ($('#lieux')) S.lieux = lines($('#lieux').value).join('\n');
    save(); toast('Réglages enregistrés'); render();
  }
  if (id === 'addr') { $('#rost').insertAdjacentHTML('beforeend', rosterRow({ tri: '', first: '', last: '', color: COLORS[S.roster.length % COLORS.length] }, 'n' + uid())); }
  if (e.target.closest('[data-delr]')) e.target.closest('.rrow').remove();
  if (id === 'exp') { try { await navigator.clipboard.writeText(JSON.stringify(S)); toast('Export copié dans le presse-papiers'); } catch (err) { modal('Export', `<textarea rows="10" readonly>${esc(JSON.stringify(S))}</textarea>`, null); } }
  if (id === 'imp') modal('Importer des données', '<label for="impt">Coller l\'export ici (remplace toutes les données de ce navigateur)</label><textarea id="impt" name="impt" rows="8"></textarea>', f => {
    try { const o = JSON.parse(f.impt); if (!o || !o.days) throw 0; S = Object.assign(blank(), o); } catch (err) { toast('Export invalide'); return false; }
  });
  if (id === 'wipe') modal('Tout effacer ?', '<p>Toutes les données de ce navigateur seront supprimées. Fais un export avant si besoin.</p>', () => { S = blank(); });
});



// réponse aux notifications d'extension d'horaires : modèle propre à l'aérodrome (chef CA, intérim, administrateur)
function extMailBox() {
  const m = extMail(), f = (k, l, h) => `<div><label for="xm_${k}">${l}</label><input id="xm_${k}" value="${esc(m[k])}">${h ? `<p class="note" style="margin:2px 0 0">${h}</p>` : ''}</div>`;
  return `<div class="box"><h2>Réponse aux notifications d'extension</h2><p class="note">Texte proposé quand une notification d'extension d'horaires est importée (${esc(SITE.nom)} seulement). Le contrôleur peut encore le modifier avant de le copier.</p>
  <div class="fg" style="grid-template-columns:1fr">${f('debut', 'Formule d\'appel')}${f('accord', 'Accord', '{vols} devient « le vol suivant : » ou « les vols suivants : », puis les lignes des vols')}${f('heure', 'Heure de fin', '{heure} devient l\'heure de fin du service ATS, par exemple 20h45')}${f('refus', 'Refus', '{vols} comme pour l\'accord')}${f('fin', 'Formule de fin')}</div>
  <div class="acts" style="margin-top:10px"><button type="button" class="pri" id="saveextmail">Enregistrer le modèle</button><button type="button" id="resetextmail">Revenir au texte d'origine</button></div></div>`;
}
document.addEventListener('click', e => {
  if (e.target.id !== 'saveextmail' && e.target.id !== 'resetextmail') return;
  if (!isChef()) return toast('Réservé au chef CA, à l\'intérim et à l\'administrateur');
  if (e.target.id === 'resetextmail') { delete S.extMail; save(); render(); return toast('Modèle d\'origine rétabli'); }
  const v = k => (document.getElementById('xm_' + k) || {}).value || '';
  const n = { debut: v('debut'), accord: v('accord'), heure: v('heure'), refus: v('refus'), fin: v('fin') };
  if (!n.accord.includes('{vols}') || !n.refus.includes('{vols}')) return toast('Garde {vols} dans l\'accord et dans le refus');
  if (!n.heure.includes('{heure}')) return toast('Garde {heure} dans la phrase de fin');
  S.extMail = n; save(); render(); toast('Modèle de réponse enregistré');
});

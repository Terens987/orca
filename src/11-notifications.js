// ---------- notifications internes (dans le site ; e-mail/push nécessiteront le serveur)
S.notifs ||= [];
document.addEventListener('click', e => { const b = e.target.closest('[data-ndel]'); if (!b) return; e.preventDefault();
  const del = n => { (n.hid ||= []).includes(S.user) || n.hid.push(S.user); };
  if (b.dataset.ndel === 'all') return ask('Supprimer toutes les notifications ?', 'Elles disparaissent de ta liste (les autres contrôleurs gardent les leurs).', 'Tout supprimer', () => { myNotifs().forEach(del); close(); save(); render(); });
  const n = (S.notifs || []).find(x => x.id === b.dataset.ndel); if (n) { del(n); save(); render(); } });
function notify(to, text, link) { S.notifs.push({ id: uid(), at: stamp(), to, text, link: link || '', by: S.user, read: [] }); }
const myNotifs = () => S.notifs.filter(n => (n.to === S.user || (n.to === 'chef' && isChef())) && !(n.hid || []).includes(S.user)).slice().reverse();
const unread = () => myNotifs().filter(n => !n.read.includes(S.user)).length;
// ---------- à faire : tout ce qui attend une action, calculé à chaque affichage
function todos() {
  const out = [], add = (n, txt, link) => { if (n) out.push({ n, txt, link }); }, chef = isChef(), me = S.user, today = todayISO();
  if (chef && window.ORCA && ORCA.pendingAccts) add(ORCA.pendingAccts, `compte(s) à valider (pastille → Gérer les comptes)`, 'acct');
  if (chef) add((S.requests || []).filter(q => q.status === 'chef').length, 'demande(s) de remplacement ou d\'échange à valider', 'gestion');
  add((S.requests || []).filter(q => q.with === me && q.status === 'col').length, 'demande(s) d\'un collègue à accepter', 'demandes');
  if (typeof prevAll === 'function') { if (chef) add(prevAll().filter(p => p.status === 'officielle').length, 'absence(s) à valider', 'absences'); add(prevAll().filter(p => p.who === me && p.status === 'a_revoir').length, 'absence(s) à revoir', 'absences'); }
  if (licAll()) add(licTodo().filter(i => i.st === 'urg').length, 'échéance(s) de licence urgente(s)', 'licences');
  else add(licItems(me).filter(i => i.st === 'urg' || i.st === 'prog').length, 'échéance(s) de ta licence à programmer', 'licences');
  if (licAll()) { const pm = new Date(+today.slice(0, 4), +today.slice(5, 7) - 2, 1), ym = pm.getFullYear() + '-' + pad(pm.getMonth() + 1), s = (S.sent || {})[ym] || {}; add(['dca', 'ext', 'hdn', 'stats', 'eva'].filter(k => !s[k]).length, `rapport(s) mensuel(s) de ${pm.toLocaleDateString('fr-FR', { month: 'long' })} à envoyer (Récap EVAH, extensions, heures de nuit, statistiques, EVA et EVAH)`, 'exports'); }
  if (chef && typeof formCands === 'function') add(formCands().length, 'stage(s) ou mission(s) à relier dans Formations', 'formations');
  const pw = typeof pvWeeks === 'function' ? pvWeeks().filter(w => !w.sent && w.due) : []; if (pw.length && (chef || dow(today) === 1)) add(pw.length, `PV de semaine à envoyer à la subdivision (${pw.map(w => w.num).join(', ')})`, chef ? 'exports' : 'pv');
  if (licAll() && typeof volsTodo === 'function') { const ym = volsTodo(); if (ym) add(1, `bilan des vols de ${new Date(ym + '-15').toLocaleDateString('fr-FR', { month: 'long' })} à envoyer au SEAC`, 'vols'); }
  if (me && typeof toSaisir === 'function') add(toSaisir(me).length, 'jour(s) d\'heures à saisir dans OLAFATCO', 'heures');
  return out;
}
function todoHTML() {
  const t = todos();
  return `<div class="box todo-box"><h2>À faire</h2>${t.length ? `<ul class="todol">${t.map(x => `<li><a href="${x.link === 'acct' ? '#notifs' : '#' + x.link}" ${x.link === 'acct' ? 'data-oacct' : ''}><b>${x.n}</b> ${esc(x.txt)}</a></li>`).join('')}</ul>` : '<p class="note">Rien en attente. 👍</p>'}</div>`;
}
document.addEventListener('click', e => { if (e.target.closest('[data-oacct]') && window.ORCA && ORCA.accounts) { e.preventDefault(); ORCA.accounts(); } });
function viewNOTIF() {
  const ns = myNotifs(); const html = ns.map(n => `<div class="nwrap"><a class="notif${n.read.includes(S.user) ? '' : ' new'}" href="#${esc(n.link || 'notifs')}" data-nread="${n.id}"><span class="note">${esc(/^\d{4}-\d\d-\d\d \d\d:\d\d/.test(n.at || '') ? shortDate(n.at.slice(0, 10)) + ' à ' + n.at.slice(11, 16) : n.at)} · ${esc(n.by || '')}</span><div>${esc(n.text)}</div></a>${n.file && isChef() ? `<button type="button" class="nfile" data-nfile="${n.id}">Télécharger « ${esc(n.fname || 'document')} »</button>` : ''}<button type="button" class="ndel" data-ndel="${n.id}" aria-label="Supprimer cette notification" title="Supprimer">✕</button></div>`).join('');
  for (const n of ns) if (!n.read.includes(S.user)) n.read.push(S.user);
  save();
  return `<div class="top"><h1>Notifications</h1>${S.user ? triTag(S.user) : ''}</div>${todoHTML()}<div class="nhead"><h2 class="ntit">Messages</h2>${ns.length ? '<button type="button" data-ndel="all">Tout supprimer</button>' : ''}</div><div class="notifs">${html || '<div class="empty">Aucune notification.</div>'}</div>`;
}


document.addEventListener('click', async e => { const b = e.target.closest('[data-nfile]'); if (!b) return; e.preventDefault(); const n = (S.notifs || []).find(x => x.id === b.dataset.nfile); if (!n) return;
  if (!window.ORCA || !ORCA.getFile || !ORCA.online()) return toast('Il faut être connecté à internet pour télécharger le document');
  try { const blob = await ORCA.getFile(n.file), a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = n.fname || 'document'; document.body.append(a); a.click(); a.remove(); }
  catch (err) { toast('Téléchargement refusé (réservé au chef CA et à l\'administrateur)'); } });

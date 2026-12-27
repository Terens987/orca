// =====================================================================
// DÉCOR : fond radar centré sur le terrain, îles de la Société (décoratif, aucune donnée réelle)
// =====================================================================
// position du terrain dans le repère de iles.js ; un terrain sans position garde un fond uni
const FOND_POS = { NTTB: [211, 97], NTTR: [301, 189], NTTM: [839, 442], DEMO: [211, 97] };
(() => {
  document.body.classList.add('nd');
  const p = FOND_POS[SITE.code], I = window.ILES; if (!p || !I || document.getElementById('fond')) return;
  const f = document.createElement('div'); f.id = 'fond'; f.setAttribute('aria-hidden', 'true');
  const [x, y] = p, me = I[SITE.code === 'DEMO' ? 'NTTB' : SITE.code] || '';
  f.innerHTML = `<div class="fd-c"><svg viewBox="0 0 1064 594">${[200, 150, 100, 50, 25].map(r => `<circle class="fd-r" cx="${x}" cy="${y}" r="${r * 5.5}"/>`).join('')}</svg>
    <div class="fd-b" style="left:${x / 10.64}%;top:${y / 5.94}%"></div>
    <svg viewBox="0 0 1064 594"><path class="fd-h" d="${I.d}" stroke-width="26"/><path class="fd-h" d="${I.d}" stroke-width="12"/><path class="fd-i" d="${I.d}"/><path class="fd-m" d="${me}"/><circle class="fd-p" cx="${x}" cy="${y}" r="4.5"/></svg></div>`;
  document.body.prepend(f);
})();

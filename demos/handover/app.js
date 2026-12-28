// Handover page, demo version. Disconnected: nothing is stored or sent.
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  let store = { a: {}, n: {}, w: {}, sm: false, extra: '' };
  const save = () => count();
  const toast = msg => { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 2200); };

  // ---------- nav highlight ----------
  const navLinks = $$('.nav a');
  const navObs = new IntersectionObserver(es => es.forEach(e => {
    if (e.isIntersecting) navLinks.forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + e.target.id));
  }), { rootMargin: '-45% 0px -50% 0px' });
  $$('section.sec[id]').forEach(s => navObs.observe(s));

  // ---------- facts and photos: yes / no ----------
  const YES = 'Tak', NO = 'Nie';
  let GROUPS = [], PHOTOS = [], TERMS = [], ALL = [];
  const where = () => '';
  const open = q => `<li class="open"><label for="${q.id}">${esc(q.t)}${where(q)}</label><textarea id="${q.id}" rows="3" data-note="${q.id}" placeholder="W paru słowach">${esc(store.n[q.id] || '')}</textarea></li>`;
  const row = q => q.open ? open(q) : `<li data-row="${q.id}">
      <p>${esc(q.t)}${where(q)}</p>
      <div class="yn" role="group" aria-label="${esc(q.t)}"><button type="button" data-v="yes">${YES}</button><button type="button" data-v="no">${NO}</button></div>
      <input type="text" data-note="${q.id}" aria-label="A jak jest?" placeholder="A jak jest? (opcjonalnie)" value="${esc(store.n[q.id] || '')}"></li>`;
  const paint = () => ALL.filter(q => !q.open).forEach(q => { const li = $(`[data-row="${q.id}"]`), v = store.a[q.id];
    $$('button', li).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === v)));
    $('input', li).hidden = v !== 'no'; });
  function count() {
    const f = GROUPS.flatMap(g => g.fakty), n = l => l.filter(q => q.open ? (store.n[q.id] || '').trim() : store.a[q.id]).length;
    $$('[data-count="fakty"]').forEach(e => e.textContent = `${n(f)} z ${f.length}`);
    $$('[data-count="zdjecia"]').forEach(e => e.textContent = `${n(PHOTOS)} z ${PHOTOS.length}`);
    $$('[data-count="warunki"]').forEach(e => e.textContent = `${TERMS.filter(q => (store.w[q.id] || '').trim()).length} z ${TERMS.length}`);
    $$('[data-count="sm"]').forEach(e => e.textContent = store.sm ? 'wysłane' : 'czeka');
  }
  fetch('data.json').then(r => r.json()).then(d => {
    GROUPS = d.grupy; TERMS = d.warunki; ALL = [...GROUPS.flatMap(g => g.fakty), ...PHOTOS];
    $('#fakty-lista').innerHTML = GROUPS.map(g => `<div class="fk"><h3>${esc(g.tytul)}</h3><ul class="yl">${g.fakty.map(row).join('')}</ul></div>`).join('');
    $('#warunki-lista').innerHTML = TERMS.map(q => `<li><label for="${q.id}"><b>${esc(q.t)}</b><span>${esc(q.q)}</span></label><textarea id="${q.id}" rows="2" data-term="${q.id}" placeholder="W paru słowach">${esc(store.w[q.id] || '')}</textarea></li>`).join('');
    $$('[data-term]').forEach(i => i.addEventListener('input', () => { store.w[i.dataset.term] = i.value; save(); }));
    $$('[data-row] button').forEach(b => b.addEventListener('click', () => {
      const id = b.closest('[data-row]').dataset.row; store.a[id] = store.a[id] === b.dataset.v ? undefined : b.dataset.v; paint(); save();
    }));
    $$('[data-note]').forEach(i => i.addEventListener('input', () => { store.n[i.dataset.note] = i.value; save(); }));
    paint(); count();
  });
  $('#all-yes').addEventListener('click', () => { GROUPS.flatMap(g => g.fakty).forEach(q => { if (!q.open && !store.a[q.id]) store.a[q.id] = 'yes'; }); paint(); save(); toast('Zaznaczone. Jeśli coś się nie zgadza, kliknij „Nie”.'); });
  const sm = $('#sm-done'); sm.checked = store.sm; sm.addEventListener('change', () => { store.sm = sm.checked; save(); });
  const extra = $('#extra'); extra.value = store.extra; extra.addEventListener('input', () => { store.extra = extra.value; save(); });

  $('#mail').addEventListener('click', () => toast('Demo: nic nie zostało wysłane'));
  $('#copy').addEventListener('click', () => toast('Demo: kopiowanie wyłączone'));
})();

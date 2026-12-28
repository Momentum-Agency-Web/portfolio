// Intake form, demo version. A guided flow: welcome, one section at a time, finish.
// Disconnected: no server, no storage. Answers live in this tab and disappear when it closes.
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const app = $('#app');
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

let form, data = {}, meta = {}, pending = {}, saving = false, timer = null, lastSaved = null, offline = false;
let view = 'start';            // 'start' | section id | 'end'
const openCards = new Set();   // answered cards the user reopened to edit

// ---------- icons ----------
const ICON = {
  ball: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M5.6 5.6c3.2 3.3 3.2 9.5 0 12.8M18.4 5.6c-3.2 3.3-3.2 9.5 0 12.8"/></svg>',
  whistle: '<svg viewBox="0 0 24 24"><circle cx="9" cy="14" r="5"/><path d="M13 11h8v4h-4M9 14h.01M6 5l1.5 2M10 3.5v2.5"/></svg>',
  image: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="1.8"/><path d="M4 18l5-5 4 4 3-3 4 4"/></svg>',
  key: '<svg viewBox="0 0 24 24"><circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M16 7l2 2M14 9l2 2"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.2 4.2L19 7"/></svg>',
  pen: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>',
  x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  ext: '<svg viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
};

// ---------- boot ----------
(async function boot() {
  form = await (await fetch('form.json')).json();
  document.title = `${form.title} · ${form.subtitle}`;
  view = viewFromHash();
  render(false);
  addEventListener('popstate', () => { const v = viewFromHash(); if (v !== view) { view = v; render(); } });
})();
function fail(msg) { app.className = 'boot'; app.innerHTML = `<div class="boot__card"><p>${esc(msg)}</p></div>`; }
const viewFromHash = () => { const h = location.hash.slice(1); return form.sections.some((s) => s.id === h) || h === 'end' ? h : 'start'; };
function go(v) { if (v === view) return; view = v; history.pushState(null, '', v === 'start' ? location.pathname + location.search : `#${v}`); render(); }

// ---------- completion ----------
const filled = (s) => typeof s === 'string' && s.trim().length > 0;
function done(q) {
  const v = data[q.id];
  if (v == null) return false;
  switch (q.type) {
    case 'verify': return !!v.s && (v.s === 'ok' || filled(v.note));
    case 'choice': return !!v.v && (v.v !== '__other' || filled(v.other));
    case 'rows': return q.rows.every((r) => v[r.id]?.v);
    case 'people': return Array.isArray(v) && v.some((p) => filled(p.name));
    case 'group': return q.fields.some((f) => filled(v[f.id]));
    default: return filled(v);
  }
}
const allItems = () => form.sections.flatMap((s) => s.items);
const secStats = (s) => { const n = s.items.filter((q) => !q.optional); return { d: n.filter(done).length, n: n.length }; };
function progress() { const c = allItems().filter((q) => !q.optional); const d = c.filter(done).length; return { d, n: c.length, pct: Math.round((d / c.length) * 100) }; }
const qById = (id) => allItems().find((q) => q.id === id) || (form.closing.id === id ? { ...form.closing, type: 'text', long: true } : null);
const secOf = (id) => form.sections.find((s) => s.items.some((q) => q.id === id));

function summary(q) {
  const v = data[q.id]; if (v == null) return '';
  const S = { ok: 'Zgadza się', fix: 'Do poprawy', drop: 'Do usunięcia' };
  switch (q.type) {
    case 'verify': return S[v.s] + (v.note ? `: ${v.note}` : '');
    case 'choice': return [v.v === '__other' ? v.other : v.v, v.detail].filter(filled).join(' · ');
    case 'rows': return q.rows.map((r) => `${r.label}: ${v[r.id]?.v || '–'}${v[r.id]?.note ? ` (${v[r.id].note})` : ''}`).join(' · ');
    case 'group': return q.fields.map((f) => v[f.id]).filter(filled).join(' · ');
    case 'people': return v.map((p) => p.name).filter(filled).join(', ');
    default: return v;
  }
}

// ---------- chrome ----------
function ring(d, n, size = 44) {
  const r = size / 2 - 4, c = 2 * Math.PI * r, off = c * (1 - (n ? d / n : 0));
  return `<svg class="ring" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" class="ring__t"/><circle cx="${size / 2}" cy="${size / 2}" r="${r}" class="ring__f" stroke-dasharray="${c}" stroke-dashoffset="${off}"/></svg>`;
}
function topbar() {
  const P = progress();
  return `<header class="top"><div class="top__in">
    <button type="button" class="brand" data-go="start" aria-label="Start">Demo</button>
    <nav class="steps" aria-label="Sekcje">${form.sections.map((s) => { const st = secStats(s); return `<button type="button" class="step ${view === s.id ? 'is-on' : ''} ${st.d === st.n ? 'is-done' : ''}" style="--acc:${s.accent}" data-go="${s.id}" aria-current="${view === s.id ? 'step' : 'false'}"><i></i><span>${esc(s.short || s.title)}</span></button>`; }).join('')}
      <button type="button" class="step ${view === 'end' ? 'is-on' : ''}" style="--acc:#1E2233" data-go="end"><i></i><span>Wysyłka</span></button></nav>
    <div class="top__prog" title="Uzupełnione pozycje"><div class="bar"><i style="width:${P.pct}%"></i></div><span data-pct>${P.pct}%</span></div>
    <span class="save" data-save role="status"></span>
  </div></header>`;
}

// ---------- views ----------
function render(animate = true) {
  app.className = 'shell';
  const body = view === 'start' ? startView() : view === 'end' ? endView() : sectionView(form.sections.find((s) => s.id === view));
  app.innerHTML = `${topbar()}<main class="view ${animate && !reduced() ? 'view--in' : ''}" data-view="${view}">${body}</main>`;
  setSave();
  if (animate) scrollTo({ top: 0, behavior: 'instant' });
}

function startView() {
  const P = progress();
  const resume = form.sections.find((s) => { const st = secStats(s); return st.d < st.n; });
  return `<section class="hero">
      <p class="hero__kicker">${esc(form.subtitle)}</p>
      <h1>${esc(form.greeting || form.title)}</h1>
      <p class="hero__lead">${esc(form.intro)}</p>
      <div class="hero__meta"><span>${ICON.check} Zapis automatyczny</span>${form.time ? `<span>${esc(form.time)}</span>` : ''}<span>${P.d} z ${P.n} gotowe</span></div>
      <div class="hero__a">${P.d === 0
        ? `<button type="button" class="btn btn--main btn--lg" data-go="${form.sections[0].id}">Zaczynamy <span aria-hidden="true">→</span></button>`
        : resume ? `<button type="button" class="btn btn--main btn--lg" data-go="${resume.id}">Kontynuuj: ${esc(resume.title)} <span aria-hidden="true">→</span></button>`
        : `<button type="button" class="btn btn--main btn--lg" data-go="end">Przejdź do wysyłki <span aria-hidden="true">→</span></button>`}</div>
    </section>
    <section class="tiles">${form.sections.map((s, i) => { const st = secStats(s); return `
      <button type="button" class="tile ${st.d === st.n ? 'is-done' : ''}" style="--acc:${s.accent}; --i:${i}" data-go="${s.id}">
        <span class="tile__ic">${ICON[s.icon] || ICON.check}</span>
        <span class="tile__t">${esc(s.title)}</span>
        <span class="tile__b">${esc(s.blurb || '')}</span>
        <span class="tile__p">${ring(st.d, st.n, 36)}<span>${st.d} z ${st.n}</span></span>
      </button>`; }).join('')}</section>`;
}

function sectionView(s) {
  const st = secStats(s); const i = form.sections.indexOf(s);
  const prev = i === 0 ? 'start' : form.sections[i - 1].id, next = i === form.sections.length - 1 ? 'end' : form.sections[i + 1].id;
  const nextLabel = next === 'end' ? 'Do wysyłki' : form.sections[i + 1].title;
  return `<section class="shead" style="--acc:${s.accent}">
      <div class="shead__txt"><p class="shead__n">Część ${i + 1} z ${form.sections.length}</p><h2>${esc(s.title)}</h2>
        ${s.site ? `<p class="shead__site">${esc(s.site)}${s.preview ? `<a class="pill" href="${s.preview}" target="_blank" rel="noreferrer noopener">Nowa strona ${ICON.ext}</a>` : ''}</p>` : ''}
        ${s.note ? `<p class="shead__note">${esc(s.note)}</p>` : ''}</div>
      <div class="shead__ring" data-sring>${ring(st.d, st.n, 76)}<span><b>${st.d}</b>/${st.n}</span></div>
    </section>
    <div class="cards">${s.items.map((q) => card(q, s)).join('')}</div>
    <nav class="pager">
      <button type="button" class="btn" data-go="${prev}">← ${prev === 'start' ? 'Start' : 'Wstecz'}</button>
      <button type="button" class="btn btn--main" data-go="${next}">${esc(nextLabel)} →</button>
    </nav>`;
}

function card(q, s) {
  const isDone = done(q), open = !isDone || openCards.has(q.id);
  const tag = q.launch ? '<span class="tag tag--launch">Potrzebne do startu</span>' : q.optional ? '<span class="tag">Opcjonalnie</span>' : '';
  if (!open) return `<article class="card is-done is-closed" data-card="${q.id}" style="--acc:${s.accent}">
      <button type="button" class="card__row" data-edit="${q.id}" aria-expanded="false">
        <span class="card__tick">${ICON.check}</span><span class="card__sum"><b>${esc(q.title)}</b><span>${esc(summary(q))}</span></span><span class="card__edit">Zmień</span>
      </button></article>`;
  return `<article class="card ${isDone ? 'is-done' : ''}" data-card="${q.id}" style="--acc:${s.accent}">
    <header class="card__head"><h3>${esc(q.title)}</h3>${tag}<span class="card__tick" aria-hidden="true">${ICON.check}</span></header>
    ${q.hint ? `<p class="card__hint">${esc(q.hint)}</p>` : ''}
    ${body(q, s)}
    ${openCards.has(q.id) && isDone ? `<button type="button" class="linkbtn" data-close="${q.id}">Gotowe</button>` : ''}
  </article>`;
}

function seg(name, opts, cur, attrs, cls = '') {
  return `<div class="seg ${cls}" role="radiogroup">${opts.map((o) => `<label class="opt ${o.cls || ''}"><input type="radio" name="${name}" value="${esc(o.v)}" ${cur === o.v ? 'checked' : ''} ${attrs} /><span>${o.ic ? `<i>${o.ic}</i>` : ''}${esc(o.l)}</span></label>`).join('')}</div>`;
}

function body(q, s) {
  const v = data[q.id] || {};
  const link = q.link && s.preview ? `<a class="pill pill--soft" href="${s.preview.replace(/\/$/, '')}${q.link}" target="_blank" rel="noreferrer noopener">${esc(q.linkLabel || 'Zobacz na stronie')} ${ICON.ext}</a>` : '';
  switch (q.type) {
    case 'verify': return `
      <ul class="facts">${q.facts.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>${link}
      ${seg(q.id, [{ v: 'ok', l: 'Zgadza się', cls: 'opt--ok', ic: ICON.check }, { v: 'fix', l: 'Do poprawy', cls: 'opt--fix', ic: ICON.pen }, ...(q.canDrop ? [{ v: 'drop', l: 'Usunąć', cls: 'opt--drop', ic: ICON.x }] : [])], v.s, `data-q="${q.id}" data-k="s"`, 'seg--verify')}
      <div class="more" data-show="${q.id}" ${v.s && v.s !== 'ok' ? '' : 'hidden'}>
        <label class="fld"><span>${v.s === 'drop' ? 'Co usunąć?' : 'Co poprawić?'}</span><textarea rows="2" data-q="${q.id}" data-k="note" placeholder="Np. poprawna godzina, adres, cena…">${esc(v.note)}</textarea></label>
      </div>`;
    case 'choice': return `
      ${seg(q.id, [...q.options.map((o) => ({ v: o, l: o })), ...(q.other ? [{ v: '__other', l: 'Inaczej' }] : [])], v.v, `data-q="${q.id}" data-k="v"`, q.options.some((o) => o.length > 40) ? 'seg--stack' : '')}
      ${q.other ? `<div class="more" data-show="${q.id}" ${v.v === '__other' ? '' : 'hidden'}><label class="fld"><span>Jak?</span><input type="text" data-q="${q.id}" data-k="other" value="${esc(v.other)}" /></label></div>` : ''}
      ${q.detail ? `<label class="fld fld--soft"><span>${esc(q.detail)}</span><input type="text" data-q="${q.id}" data-k="detail" value="${esc(v.detail)}" /></label>` : ''}`;
    case 'rows': return `<div class="rows">${q.rows.map((r) => { const rv = v[r.id] || {}; return `
      <div class="row"><div class="row__l"><b>${esc(r.label)}</b>${r.note ? `<span>${esc(r.note)}</span>` : ''}</div>
        ${seg(`${q.id}-${r.id}`, q.options.map((o) => ({ v: o, l: o })), rv.v, `data-q="${q.id}" data-row="${r.id}" data-k="v"`, 'seg--sm')}
        <input class="row__note" type="text" placeholder="${esc(q.rowNote || 'Uwagi')}" aria-label="${esc(r.label)}: ${esc(q.rowNote || 'uwagi')}" data-q="${q.id}" data-row="${r.id}" data-k="note" value="${esc(rv.note)}" /></div>`; }).join('')}</div>`;
    case 'group': return `<div class="grid">${q.fields.map((f) => `<label class="fld"><span>${esc(f.label)}</span><input type="text" data-q="${q.id}" data-k="${f.id}" value="${esc(v[f.id])}" /></label>`).join('')}</div>`;
    case 'people': { const list = Array.isArray(data[q.id]) && data[q.id].length ? data[q.id] : [{}]; return `<div class="people" data-people="${q.id}">${list.map((p, idx) => `
      <div class="person"><div class="person__h"><span class="person__av">${esc((p.name || '').trim().charAt(0) || idx + 1)}</span>${list.length > 1 ? `<button type="button" class="linkbtn linkbtn--x" data-del="${q.id}" data-idx="${idx}">Usuń</button>` : ''}</div>
        <div class="grid">${q.fields.map((f) => `<label class="fld ${f.long ? 'fld--wide' : ''}"><span>${esc(f.label)}</span>${f.long ? `<textarea rows="2" data-q="${q.id}" data-idx="${idx}" data-k="${f.id}">${esc(p[f.id])}</textarea>` : `<input type="text" data-q="${q.id}" data-idx="${idx}" data-k="${f.id}" value="${esc(p[f.id])}" />`}</label>`).join('')}</div></div>`).join('')}
      <button type="button" class="btn btn--dash" data-add="${q.id}">+ Dodaj osobę</button></div>`; }
    default: return q.long
      ? `<textarea class="big" rows="3" data-q="${q.id}" aria-label="${esc(q.title)}">${esc(data[q.id])}</textarea>`
      : `<input class="big" type="text" data-q="${q.id}" aria-label="${esc(q.title)}" value="${esc(data[q.id])}" />`;
  }
}

function endView() {
  const P = progress(); const c = form.closing;
  const flagged = allItems().filter((q) => q.type === 'verify' && data[q.id] && data[q.id].s && data[q.id].s !== 'ok');
  const open = form.sections.map((s) => ({ s, items: s.items.filter((q) => !q.optional && !done(q)) })).filter((x) => x.items.length);
  const sent = meta.submittedAt;
  return `<section class="finish ${sent ? 'is-sent' : ''}">
      <div class="finish__ring">${ring(P.d, P.n, 120)}<span><b>${P.pct}%</b></span></div>
      <h2>${sent ? 'Dziękujemy!' : P.d === P.n ? 'Wszystko uzupełnione' : 'Prawie gotowe'}</h2>
      <p class="finish__lead">${sent ? `To wersja demonstracyjna, więc nic nie zostało wysłane.` : `${P.d} z ${P.n} pozycji uzupełnionych. ${P.d < P.n ? 'Można wysłać teraz i dokończyć później.' : 'Wystarczy wysłać.'}`}</p>
    </section>
    ${open.length ? `<section class="todo"><h3>Do uzupełnienia</h3>${open.map((x) => `<div class="todo__g" style="--acc:${x.s.accent}"><button type="button" class="todo__s" data-go="${x.s.id}">${esc(x.s.title)} →</button><ul>${x.items.map((q) => `<li>${esc(q.title)}</li>`).join('')}</ul></div>`).join('')}</section>` : ''}
    ${flagged.length ? `<section class="todo todo--flag"><h3>Zgłoszone poprawki</h3><ul>${flagged.map((q) => `<li><b>${esc(q.title)}</b> · ${esc(summary(q))}</li>`).join('')}</ul></section>` : ''}
    <article class="card" data-card="${c.id}" style="--acc:#1E2233"><header class="card__head"><h3>${esc(c.title)}</h3><span class="tag">Opcjonalnie</span></header>
      <p class="card__hint">${esc(c.hint)}</p><textarea class="big" rows="4" data-q="${c.id}" aria-label="${esc(c.title)}">${esc(data[c.id])}</textarea></article>
    <div class="send">
      <button type="button" class="btn btn--main btn--lg" data-submit>${sent ? 'Wyślij ponownie' : 'Wyślij odpowiedzi'}</button>
      <button type="button" class="btn" data-print>Drukuj / PDF</button>
    </div>`;
}

// ---------- live updates ----------
function refreshLive(q) {
  const P = progress();
  const bar = $('.top .bar i'); if (bar) bar.style.width = `${P.pct}%`;
  const pct = $('[data-pct]'); if (pct) pct.textContent = `${P.pct}%`;
  form.sections.forEach((s) => { const st = secStats(s); $(`.step[data-go="${s.id}"]`)?.classList.toggle('is-done', st.d === st.n); });
  const s = form.sections.find((x) => x.id === view);
  if (s) { const st = secStats(s); const r = $('[data-sring]'); if (r) r.innerHTML = `${ring(st.d, st.n, 76)}<span><b>${st.d}</b>/${st.n}</span>`; }
  if (q) $(`[data-card="${q.id}"]`)?.classList.toggle('is-done', done(q));
}

function setValue(el) {
  const id = el.dataset.q, k = el.dataset.k, q = qById(id); if (!q) return;
  const val = el.value;
  if (!k) data[id] = val;
  else if (q.type === 'people') { const list = Array.isArray(data[id]) ? data[id].slice() : [{}]; const i = +el.dataset.idx; list[i] = { ...(list[i] || {}), [k]: val }; data[id] = list; }
  else if (q.type === 'rows') { const cur = { ...(data[id] || {}) }; const r = el.dataset.row; cur[r] = { ...(cur[r] || {}), [k]: val }; data[id] = cur; }
  else data[id] = { ...(data[id] || {}), [k]: val };
  if (q.type === 'verify' && k === 's') { const box = $(`[data-show="${id}"]`); box.hidden = val === 'ok'; $('span', box).textContent = val === 'drop' ? 'Co usunąć?' : 'Co poprawić?'; if (val !== 'ok') $('textarea', box).focus(); }
  if (q.type === 'choice' && k === 'v' && q.other) { const box = $(`[data-show="${id}"]`); box.hidden = val !== '__other'; if (val === '__other') $('input', box).focus(); }
  queue(id); refreshLive(q);
  // one-click answers fold the card and move on
  const oneClick = el.type === 'radio' && done(q) && ((q.type === 'verify' && val === 'ok') || (q.type === 'choice' && val !== '__other' && !q.detail) || q.type === 'rows');
  if (oneClick) setTimeout(() => foldAndAdvance(q), 380);
}
function foldAndAdvance(q) {
  if (!done(q)) return;
  openCards.delete(q.id);
  const el = $(`[data-card="${q.id}"]`); if (!el) return;
  el.outerHTML = card(q, secOf(q.id));
  const nxt = $$('.card:not(.is-closed)').find((c) => !c.classList.contains('is-done'));
  if (nxt) { nxt.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'center' }); nxt.classList.add('is-focus'); setTimeout(() => nxt.classList.remove('is-focus'), 1100); }
}

// ---------- saving ----------
function queue(id) { pending[id] = data[id] ?? null; setSave('dirty'); clearTimeout(timer); timer = setTimeout(save, 700); }
async function save(extra = {}) {
  pending = {}; setSave('saving');
  await new Promise((r) => setTimeout(r, 350));
  lastSaved = new Date(); meta.updatedAt = lastSaved; if (extra.submit) meta.submittedAt = lastSaved;
  setSave(); return { ok: true };
}
function fmt(s) { const d = typeof s === 'string' ? new Date(s.replace(' ', 'T') + 'Z') : s; return d.toLocaleString('pl-PL', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }); }
function setSave(state) {
  const el = $('[data-save]'); if (!el) return;
  const map = { dirty: ['Zapisuję…', 'is-busy'], saving: ['Zapisuję…', 'is-busy'], error: [offline ? 'Offline, zapiszę później' : 'Ponawiam zapis…', 'is-err'] };
  const [t, c] = map[state] || [lastSaved || meta.updatedAt ? 'Zapisano' : 'Zapis automatyczny', 'is-ok'];
  el.textContent = t; el.className = `save ${c}`;
}

// ---------- events ----------
app.addEventListener('input', (e) => { const el = e.target.closest('[data-q]'); if (el && el.type !== 'radio') setValue(el); });
app.addEventListener('change', (e) => { const el = e.target; if (el.type === 'radio' && el.dataset.q) setValue(el); });
app.addEventListener('click', async (e) => {
  const t = e.target.closest('button'); if (!t) return;
  if (t.dataset.go) return go(t.dataset.go);
  if (t.dataset.edit) { const q = qById(t.dataset.edit); openCards.add(q.id); const el = $(`[data-card="${q.id}"]`); el.outerHTML = card(q, secOf(q.id)); $(`[data-card="${q.id}"] input, [data-card="${q.id}"] textarea`)?.focus({ preventScroll: true }); return; }
  if (t.dataset.close) { const q = qById(t.dataset.close); openCards.delete(q.id); $(`[data-card="${q.id}"]`).outerHTML = card(q, secOf(q.id)); return; }
  if (t.dataset.add) { const id = t.dataset.add; const list = Array.isArray(data[id]) && data[id].length ? data[id].slice() : [{}]; list.push({}); data[id] = list; openCards.add(id); rerender(id); queue(id); $$(`[data-people="${id}"] .person`).pop()?.querySelector('input')?.focus(); return; }
  if (t.dataset.del) { const id = t.dataset.del; const list = (data[id] || []).slice(); list.splice(+t.dataset.idx, 1); data[id] = list.length ? list : null; openCards.add(id); rerender(id); queue(id); refreshLive(qById(id)); return; }
  if ('print' in t.dataset) return window.print();
  if ('submit' in t.dataset) {
    t.disabled = true; t.textContent = 'Wysyłam…';
    clearTimeout(timer); const out = await save({ submit: true });
    if (out) { render(); app.querySelector('.finish')?.classList.add('is-celebrate'); }
    else { t.disabled = false; t.textContent = 'Spróbuj ponownie'; }
  }
});
function rerender(id) { const q = qById(id); $(`[data-card="${id}"]`).outerHTML = card(q, secOf(id)); }

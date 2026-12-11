import { TOWN_GEO, PLACE_GEO, TYPICAL, geoFromText, sunTimes, wmo } from './geo.js';
import { clean, CURRENCIES, CATEGORIES, PLACE_TYPES, PARTS, ESSENTIAL_GROUPS, FILE_KINDS, MAX_FILE, SPEND_METHODS } from './validate.js';

// ================= state & helpers =================
let DB = null;
const ls = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
let ME = ls.get('trip-me') || '';
const UI = { moneyTab: 'overview', spendDay: '', tab: 'home', day: null, eatMode: 'food', eatTown: '', moneyTown: '', moneyPerson: '', todoFilter: 'open', listTab: 'todo',
  cur: ls.get('trip-cur') || 'INR', smart: ls.get('trip-smart') !== 'off', conv: { amt: 1000, from: 'LKR' } };
const AUTH = { on: false, clientId: '', email: '' };
let TODAY_RATES = { INR: 1, USD: 90, LKR: 0.29, date: '' };

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeUrl = u => /^https?:\/\//i.test(String(u || '').trim()) ? String(u).trim() : '';
const mapsUrl = q => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q + ', Sri Lanka');
const C = n => (DB?.collections?.[n] || []);
const people = () => DB.settings.people;
const D = iso => new Date(iso + 'T00:00:00');
const dateLabel = iso => D(iso).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const shortDate = iso => D(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const todayISO = () => { const t = new Date(); return new Date(t - t.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
const dueDate = d => new Date(d + ':00+05:30');
const fmtDue = d => dueDate(d).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const towns = () => [...new Set([...C('days').map(d => d.town), ...C('stays').map(s => s.town), ...C('food').map(f => f.town)].filter(Boolean))];
const sortedDays = () => [...C('days')].sort((a, b) => a.date.localeCompare(b.date));
const TOWN_EMOJI = { Sigiriya: '🪨', Kandy: '🛕', Ella: '🚂', Hiriketiya: '🏄', Ahangama: '🌴', Galle: '🏰', Colombo: '🌆', 'Nuwara Eliya': '🍃', Mirissa: '🐋', Dambulla: '🛕', 'Before trip': '✈️' };
const emo = t => TOWN_EMOJI[t] || '📍';

// money formatting in the chosen display currency
const SYM = { INR: '₹', LKR: 'Rs ', USD: '$' };
const fromINR = (v, cur = UI.cur) => v / (TODAY_RATES[cur] || 1);
const fmtIn = (v, cur) => SYM[cur] + Number(v).toLocaleString(cur === 'INR' ? 'en-IN' : 'en-US', { maximumFractionDigits: cur === 'USD' ? 2 : 0 });
const fmt = vINR => fmtIn(fromINR(vINR), UI.cur);
const rateOf = e => Number(e.rateINR) || DB.settings.rates[e.currency] || 1;

// icons
const svg = p => `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const I = {
  plus: svg('<path d="M12 5v14M5 12h14"/>'), minus: svg('<path d="M5 12h14"/>'),
  edit: svg('<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/>'),
  pin: svg('<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21Z"/><circle cx="12" cy="9.5" r="2.5"/>'),
  ext: svg('<path d="M14 4h6v6M20 4 11 13M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>'),
  cal: svg('<rect x="3" y="4.5" width="18" height="16.5" rx="3"/><path d="M8 2.5v4M16 2.5v4M3 10h18M12 13v5M9.5 15.5h5"/>'),
  bell: svg('<path d="M6 16V11a6 6 0 1 1 12 0v5l2 2H4l2-2ZM10 20a2 2 0 0 0 4 0"/>'),
  arrow: svg('<path d="M5 12h14M13 6l6 6-6 6"/>'), chev: svg('<path d="m9 6 6 6-6 6"/>'),
  bed: svg('<path d="M3 19V6M3 15h18v4M21 15v-3a3 3 0 0 0-3-3h-7v6"/><circle cx="7" cy="11" r="2"/>'),
  star: svg('<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3Z"/>'),
  wallet: svg('<rect x="3" y="6" width="18" height="14" rx="3"/><path d="M3 10h18M16 15h2"/>'),
  lock: svg('<rect x="5" y="11" width="14" height="10" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'),
  swap: svg('<path d="M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7"/>'),
  zap: svg('<path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z"/>'),
  shirt: svg('<path d="M8 3 4 5 2 10l4 1.5V21h12v-9.5l4-1.5-2-5-4-2a4 4 0 0 1-8 0Z"/>'),
  check: svg('<path d="m5 12 5 5 9-10"/>'), refresh: svg('<path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/>'),
};
const CAT = { Food: '🍛', Stay: '🛏️', Transport: '🚗', Fuel: '⛽', Tickets: '🎟️', Activities: '🏄', 'Party & entry': '🎉', Drinks: '🍹', Shopping: '🛍️', Flights: '✈️', Other: '🧾' };
const METHOD = { 'Scapia card': { icon: '💳', cls: 'm-scapia' }, 'DCB Niyo card': { icon: '💳', cls: 'm-niyo' }, Cash: { icon: '💵', cls: 'm-cash' } };
const methodTag = m => m ? `<span class="mtag ${METHOD[m]?.cls || ''}">${METHOD[m]?.icon || ''} ${esc(m)}</span>` : '';
const COLORS = ['#e5532d', '#c2417a', '#1f9e75', '#7a5bd0', '#d98e04', '#2f8fd6', '#b0457a'];
const color = p => COLORS[Math.max(0, people().indexOf(p)) % COLORS.length];
const av = (p, cls = '') => `<span class="av ${cls}" style="background:${color(p)}" title="${esc(p)}">${esc((p || '?').slice(0, 2).toUpperCase())}</span>`;
const avs = list => `<span class="avs">${list.map(p => av(p)).join('')}</span>`;

function toast(msg, bad = false) { const t = $('#toast'); t.textContent = msg; t.classList.toggle('bad', bad); t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 2600); }

// ================= API & live sync =================
async function call(method, url, body) {
  let res;
  try { res = await fetch(url, { method, headers: { 'Content-Type': 'application/json', ...(AUTH.on ? {} : { 'X-User': ME || 'unknown' }) }, body: body ? JSON.stringify(body) : undefined }); }
  catch { const er = new Error(navigator.onLine === false || document.body.classList.contains('offline') ? "You're offline – this needs signal" : "Can't reach the server – check your signal"); er.offline = true; throw er; }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 503 && data.error === 'offline') { const er = new Error("You're offline – this needs signal"); er.offline = true; throw er; }
    if (res.status === 401 && data.login && AUTH.on) showLogin();
    const err = new Error(data.error || res.statusText); err.fields = data.fields; throw err;
  }
  return data;
}
async function refresh() { DB = await call('GET', '/api/state'); if (DB.me?.name && AUTH.on) ME = DB.me.name; render(); warmFiles(); }
async function save(col, doc) { // -> null on success, or the error (form stays open)
  try { if (doc.id) await call('PUT', `/api/${col}/${doc.id}`, doc); else await call('POST', `/api/${col}`, doc); await refresh(); toast('Saved · synced for everyone'); return null; }
  catch (e) { toast(e.message, true); return e; }
}
async function del(col, id) { try { await call('DELETE', `/api/${col}/${id}`); await refresh(); toast('Deleted'); } catch (e) { toast(e.message, true); } }
function setSync(ok) {
  ['#sync', '#sync-side'].forEach(s => $(s)?.classList.toggle('off', !ok));
  $('#offline-bar')?.toggleAttribute('hidden', ok); document.body.classList.toggle('offline', !ok);
}
window.addEventListener('offline', () => setSync(false));
window.addEventListener('online', () => poll());
// keep every ticket you can see saved on this phone, so it opens with no signal
const warmed = new Set();
function warmFiles() { if (!navigator.serviceWorker?.controller) return; C('files').forEach(f => { if (!warmed.has(f.id)) { warmed.add(f.id); fetch(`/api/files/${f.id}/raw`).catch(() => warmed.delete(f.id)); } }); }
function showOfflineEmpty() { $('#view').innerHTML = `<div class="card empty-card"><div class="big">📶</div><h3>You're offline</h3><p class="muted">Nothing is saved on this phone yet. Open the app once with signal and it will keep a copy of the trip for the hills.</p></div>`; }
async function poll() {
  if (!DB) return;
  try { const { version } = await call('GET', '/api/version'); setSync(true);
    if (version !== DB.version) { DB = await call('GET', '/api/state'); if (!$('#modal').open) render(); } }
  catch { setSync(false); }
}
async function loadRates() { try { TODAY_RATES = await call('GET', '/api/rates'); } catch {} }

// ================= money =================
const payersOf = e => (e.payers?.length ? e.payers : [{ p: e.paidBy, amt: Number(e.amount) }]);
function sharesOf(e) { // INR share per person
  const rate = rateOf(e), split = (e.split || []).filter(p => people().includes(p));
  if (e.splitMode === 'amount' && e.shares) return Object.fromEntries(split.map(p => [p, Number(e.shares[p] || 0) * rate]));
  const each = Number(e.amount) * rate / (split.length || 1);
  return Object.fromEntries(split.map(p => [p, each]));
}
const TRUE = () => true;
function money(filter = TRUE) {
  const P = people(); const z = () => Object.fromEntries(P.map(p => [p, 0]));
  const paid = z(), share = z(), sent = z(), got = z(); let total = 0; const byTown = {}, byCat = {};
  const debt = Object.fromEntries(P.map(a => [a, z()])); // debt[a][b] = a owes b (direct)
  C('expenses').filter(filter).forEach(e => {
    const rate = rateOf(e), inr = Number(e.amount) * rate, sh = sharesOf(e), pay = payersOf(e);
    total += inr; byTown[e.town || 'Other'] = (byTown[e.town || 'Other'] || 0) + inr; byCat[e.category || 'Other'] = (byCat[e.category || 'Other'] || 0) + inr;
    pay.forEach(x => { if (x.p in paid) paid[x.p] += x.amt * rate; });
    Object.entries(sh).forEach(([p, v]) => { share[p] += v; pay.forEach(x => { if (x.p !== p && x.p in debt[p]) debt[p][x.p] += v * (x.amt / Number(e.amount)); }); });
  });
  if (filter === TRUE) C('payments').forEach(x => {
    const v = Number(x.amount) * rateOf(x); if (!(x.from in sent) || !(x.to in got)) return;
    sent[x.from] += v; got[x.to] += v; debt[x.from][x.to] -= v;
  });
  const net = Object.fromEntries(P.map(p => [p, paid[p] - share[p] + sent[p] - got[p]]));
  const direct = []; // pairwise, after payments
  P.forEach((a, i) => P.slice(i + 1).forEach(b => { const x = debt[a][b] - debt[b][a]; if (x > 0.5) direct.push({ from: a, to: b, amt: x }); else if (x < -0.5) direct.push({ from: b, to: a, amt: -x }); }));
  return { paid, share, net, total, byTown, byCat, sent, got, direct: direct.sort((a, b) => b.amt - a.amt) };
}
function smartSettle(net) { // fewest payments: if A owes B and B owes C, A pays C directly
  const cred = Object.entries(net).filter(([, v]) => v > 0.5).map(([p, v]) => ({ p, v })).sort((a, b) => b.v - a.v);
  const debt = Object.entries(net).filter(([, v]) => v < -0.5).map(([p, v]) => ({ p, v: -v })).sort((a, b) => b.v - a.v);
  const out = []; let i = 0, j = 0;
  while (i < debt.length && j < cred.length) {
    const x = Math.min(debt[i].v, cred[j].v); out.push({ from: debt[i].p, to: cred[j].p, amt: x });
    debt[i].v -= x; cred[j].v -= x; if (debt[i].v < 0.5) i++; if (cred[j].v < 0.5) j++;
  }
  return out;
}

// ================= forms =================
// field: { k, label, type, options, required, ph, hint } | [field, field] (side by side) | { type:'custom', k, label, html(doc), read(form, out), mount(root, doc) }
function inputHTML(f, doc) {
  const v = doc[f.k] ?? f.default ?? '';
  const name = `name="${f.k}" id="f-${f.k}"`;
  if (f.type === 'textarea') return `<textarea ${name} maxlength="${f.max || 1000}" placeholder="${esc(f.ph || '')}">${esc(v)}</textarea>`;
  if (f.type === 'select') return `<select ${name}>${f.options.map(o => `<option value="${esc(o)}" ${o === v ? 'selected' : ''}>${esc(o || (f.blank || '—'))}</option>`).join('')}</select>`;
  if (f.type === 'people') {
    const sel = Array.isArray(v) ? v : people();
    return `<div class="people">${people().map(p => `<label><input type="checkbox" name="${f.k}" value="${esc(p)}" ${sel.includes(p) ? 'checked' : ''}>${av(p)}${esc(p)}</label>`).join('')}</div>
      <div class="people-tools"><button type="button" data-all="${f.k}">Everyone</button><button type="button" data-none="${f.k}">Clear</button></div>`;
  }
  if (f.type === 'check') return `<input type="checkbox" ${name} ${v ? 'checked' : ''} class="check">`;
  if (f.type === 'town') return `<input ${name} list="towns-list" value="${esc(v)}" maxlength="40" autocomplete="off" placeholder="${esc(f.ph || 'e.g. Ella')}"><datalist id="towns-list">${towns().map(t => `<option value="${esc(t)}">`).join('')}</datalist>`;
  const type = { number: 'number', int: 'number', date: 'date', datetime: 'datetime-local', url: 'url' }[f.type] || 'text';
  const extra = f.type === 'number' ? 'step="0.01" min="0" inputmode="decimal"' : f.type === 'int' ? `step="1" min="${f.min ?? 0}" max="${f.max ?? 99}" inputmode="numeric" pattern="[0-9]*"` :
    f.type === 'url' ? 'inputmode="url" autocapitalize="off" autocorrect="off" spellcheck="false" maxlength="600"' : f.type === 'date' ? 'min="2026-01-01" max="2027-12-31"' : `maxlength="${f.max || 120}"`;
  return `<input ${name} type="${type}" ${extra} value="${esc(v)}" placeholder="${esc(f.ph || '')}">`;
}
const fieldWrap = (f, doc) => f.type === 'custom'
  ? `<div class="field" data-field="${f.k}"><span>${esc(f.label)}</span>${f.html(doc)}<div class="ferr" data-err="${f.k}"></div></div>`
  : `<label class="field ${f.type === 'check' ? 'inline' : ''}" data-field="${f.k}"><span>${esc(f.label)}${f.required ? ' *' : ''}</span>${inputHTML(f, doc)}${f.hint ? `<small class="hint">${esc(f.hint)}</small>` : ''}<div class="ferr" data-err="${f.k}"></div></label>`;

function showErrors(errors = {}) {
  document.querySelectorAll('#modal-body .ferr').forEach(e => e.textContent = '');
  document.querySelectorAll('#modal-body .field.bad').forEach(e => e.classList.remove('bad'));
  let first = null;
  for (const [k, msg] of Object.entries(errors)) {
    const holder = $(`#modal-body [data-err="${k}"]`) || $(`#modal-body [data-err="${k === 'shares' ? 'split' : k === 'paidBy' ? 'payers' : '_'}"]`);
    if (holder) { holder.textContent = msg; holder.closest('.field')?.classList.add('bad'); first ||= holder; } else toast(msg, true);
  }
  first?.closest('.field')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

function openForm({ title, col, fields, doc = {}, onDelete, deleteLabel = 'Delete', after }) {
  $('#modal-title').textContent = title;
  const flat = fields.flat();
  $('#modal-body').innerHTML = fields.map(f => Array.isArray(f) ? `<div class="fields-2">${f.map(x => fieldWrap(x, doc)).join('')}</div>` : fieldWrap(f, doc)).join('') + '<div class="ferr" data-err="_"></div>';
  const m = $('#modal'), delBtn = $('#modal-delete'), saveBtn = $('#modal-save');
  $('#modal-actions').hidden = false; saveBtn.hidden = false; saveBtn.disabled = false; $('#modal-cancel').textContent = 'Cancel';
  delBtn.hidden = !onDelete; delBtn.textContent = deleteLabel;
  delBtn.onclick = () => { if (confirm(`${deleteLabel} this for everyone?`)) { m.close(); onDelete(); } };
  $('#modal-cancel').onclick = () => m.close();
  $('#modal-body').onclick = e => {
    const a = e.target.dataset?.all, n = e.target.dataset?.none;
    if (a || n) { $('#modal-body').querySelectorAll(`input[name="${a || n}"]`).forEach(i => i.checked = !!a); $('#modal-body').dispatchEvent(new Event('input')); }
  };
  flat.forEach(f => f.mount?.($('#modal-body'), doc));
  $('#modal-form').onsubmit = async e => {
    e.preventDefault();
    const form = e.target; const fd = new FormData(form); const out = { ...doc };
    flat.forEach(f => {
      if (f.type === 'custom') return f.read(form, out);
      if (f.type === 'people') out[f.k] = fd.getAll(f.k);
      else if (f.type === 'check') out[f.k] = fd.get(f.k) === 'on';
      else if (f.type === 'number' || f.type === 'int') out[f.k] = fd.get(f.k) === '' ? '' : Number(fd.get(f.k));
      else out[f.k] = String(fd.get(f.k) ?? '').trim();
    });
    const { errors } = clean(col, out, { people: people() });
    if (Object.keys(errors).length) return showErrors(errors);
    saveBtn.disabled = true;
    const err = await save(col, out);
    saveBtn.disabled = false;
    if (err) return showErrors(err.fields || { _: err.message });
    m.close(); after?.();
  };
  m.showModal();
  if (matchMedia('(min-width: 640px)').matches) m.querySelector('input:not([type=checkbox]),textarea,select')?.focus(); else document.activeElement?.blur();
}

// ---- expense widgets: who paid (one / several) and how it's split (equal / exact) ----
const payersField = {
  type: 'custom', k: 'payers', label: 'Paid by',
  html: doc => {
    const pay = doc.payers?.length ? doc.payers : [{ p: doc.paidBy || ME || people()[0], amt: doc.amount || '' }];
    const multi = pay.length > 1; const amt = Object.fromEntries(pay.map(x => [x.p, x.amt]));
    return `<div class="seg-mini" data-mode="pay"><button type="button" data-v="one" class="${multi ? '' : 'on'}">One person</button><button type="button" data-v="multi" class="${multi ? 'on' : ''}">Several people</button></div>
      <div data-pay="one" ${multi ? 'hidden' : ''}><select name="paidBy">${people().map(p => `<option ${p === pay[0].p ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select></div>
      <div data-pay="multi" class="amt-rows" ${multi ? '' : 'hidden'}>${people().map(p => `<label class="amt-row">${av(p)}<span>${esc(p)}</span><input type="number" step="0.01" min="0" inputmode="decimal" name="pay_${esc(p)}" value="${multi ? esc(amt[p] ?? '') : ''}" placeholder="0"></label>`).join('')}<small class="remain" data-remain="pay"></small></div>`;
  },
  read: (form, out) => {
    const multi = form.querySelector('[data-mode="pay"] .on').dataset.v === 'multi';
    if (!multi) { out.payers = [{ p: form.paidBy.value, amt: Number(out.amount) }]; out.paidBy = form.paidBy.value; return; }
    out.payers = people().map(p => ({ p, amt: Number(form[`pay_${p}`].value || 0) })).filter(x => x.amt > 0);
  },
};
const splitField = {
  type: 'custom', k: 'split', label: 'Split between',
  html: doc => {
    const exact = doc.splitMode === 'amount'; const sel = Array.isArray(doc.split) ? doc.split : people(); const sh = doc.shares || {};
    return `<div class="seg-mini" data-mode="split"><button type="button" data-v="equal" class="${exact ? '' : 'on'}">Equally</button><button type="button" data-v="amount" class="${exact ? 'on' : ''}">Exact amounts</button></div>
      <div data-split="equal" ${exact ? 'hidden' : ''}><div class="people">${people().map(p => `<label><input type="checkbox" name="split" value="${esc(p)}" ${sel.includes(p) ? 'checked' : ''}>${av(p)}${esc(p)}</label>`).join('')}</div>
        <div class="people-tools"><button type="button" data-all="split">Everyone</button><button type="button" data-none="split">Clear</button><small class="remain" data-remain="each"></small></div></div>
      <div data-split="amount" class="amt-rows" ${exact ? '' : 'hidden'}>${people().map(p => `<label class="amt-row">${av(p)}<span>${esc(p)}</span><input type="number" step="0.01" min="0" inputmode="decimal" name="share_${esc(p)}" value="${exact ? esc(sh[p] ?? '') : ''}" placeholder="0"></label>`).join('')}<small class="remain" data-remain="split"></small></div>`;
  },
  read: (form, out) => {
    const exact = form.querySelector('[data-mode="split"] .on').dataset.v === 'amount';
    out.splitMode = exact ? 'amount' : 'equal';
    if (!exact) { out.split = [...form.querySelectorAll('input[name="split"]:checked')].map(i => i.value); delete out.shares; return; }
    out.shares = {}; people().forEach(p => { const v = Number(form[`share_${p}`].value || 0); if (v > 0) out.shares[p] = v; });
    out.split = Object.keys(out.shares);
  },
  mount: root => {
    const form = root.closest('form');
    const upd = () => {
      const total = Number(form.amount?.value || 0); const cur = form.currency?.value || 'INR';
      const r = (sel, name) => { const used = people().reduce((a, p) => a + Number(form[`${name}_${p}`]?.value || 0), 0); const left = Math.round((total - used) * 100) / 100;
        const el = root.querySelector(`[data-remain="${sel}"]`); if (el) { el.textContent = left === 0 ? '✓ Adds up' : `${left > 0 ? 'Left to assign' : 'Over by'}: ${fmtIn(Math.abs(left), cur)}`; el.classList.toggle('ok', left === 0); } };
      r('pay', 'pay'); r('split', 'share');
      const n = form.querySelectorAll('input[name="split"]:checked').length; const each = root.querySelector('[data-remain="each"]');
      if (each) each.textContent = n && total ? `${fmtIn(total / n, cur)} each` : '';
    };
    root.addEventListener('click', e => {
      const b = e.target.closest('.seg-mini button'); if (!b) return;
      const grp = b.parentElement.dataset.mode; b.parentElement.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
      root.querySelectorAll(`[data-${grp}]`).forEach(el => el.hidden = el.dataset[grp] !== b.dataset.v); upd();
    });
    root.addEventListener('input', upd); setTimeout(upd);
  },
};
// exchange rate for that day (auto-filled, editable)
const rateField = {
  type: 'custom', k: 'rateINR', label: 'Exchange rate',
  html: doc => `<div class="rate-box" data-rate-box ${!doc.currency || doc.currency === 'INR' ? 'hidden' : ''}>
      <span>1 <b data-rate-cur>${esc(doc.currency || 'LKR')}</b> = ₹</span><input type="number" step="any" min="0" inputmode="decimal" name="rateINR" value="${esc(doc.currency !== 'INR' ? doc.rateINR ?? '' : '')}">
      <small data-rate-note>${doc.rateDate === 'manual' ? 'Set by hand' : doc.rateDate ? `Rate of ${esc(doc.rateDate)}` : ''}</small><input type="hidden" name="rateDate" value="${esc(doc.rateDate || '')}"></div>
      <small class="hint" data-rate-inr></small>`,
  read: (form, out) => { if (out.currency === 'INR') { out.rateINR = 1; out.rateDate = out.date; return; } const v = form.rateINR.value; out.rateINR = v === '' ? '' : Number(v); out.rateDate = form.rateDate.value; if (out.rateINR === '') delete out.rateINR; },
  mount: (root, doc) => {
    const form = root.closest('form'); const box = root.querySelector('[data-rate-box]');
    const showINR = () => { const a = Number(form.amount?.value || 0), r = Number(form.rateINR.value || 0); root.querySelector('[data-rate-inr]').textContent = form.currency.value !== 'INR' && a && r ? `≈ ${fmtIn(a * r, 'INR')}` : ''; };
    const fetchRate = async () => {
      const cur = form.currency.value; box.hidden = cur === 'INR'; root.querySelector('[data-rate-cur]').textContent = cur;
      if (cur === 'INR') return showINR();
      if (form.rateDate.value === 'manual' && doc.currency === cur && doc.date === form.date.value) return showINR();
      try { const r = await call('GET', '/api/rates?date=' + encodeURIComponent(form.date.value || todayISO()));
        form.rateINR.value = r[cur]; form.rateDate.value = r.date;
        root.querySelector('[data-rate-note]').textContent = r.provisional ? `Latest rate (${r.date}) – updates automatically on ${shortDate(form.date.value)}` : `Rate of ${r.date}`;
      } catch { root.querySelector('[data-rate-note]').textContent = 'Could not fetch the rate – enter it by hand'; }
      showINR();
    };
    form.currency.addEventListener('change', fetchRate); form.date.addEventListener('change', fetchRate);
    form.rateINR.addEventListener('input', () => { form.rateDate.value = 'manual'; root.querySelector('[data-rate-note]').textContent = 'Set by hand'; showINR(); });
    form.amount?.addEventListener('input', showINR);
    if (!doc.id && form.currency.value !== 'INR') fetchRate(); else showINR();
  },
};

// "Check on Maps": opens the search the app would use, so you can confirm it is the right place – and copy the exact link back in
const mapsCheck = { type: 'custom', k: '_mapscheck', label: '', read: () => {},
  html: () => `<div class="maps-check"><button type="button" class="btn sm" onclick="checkOnMaps()">${I.pin} Check this on Google Maps</button>
    <small class="muted">No link? The app searches Maps for the name + town. Tap to see what it finds. If it's the wrong place, open the right one in Maps → Share → Copy link, and paste it above.</small></div>` };
window.checkOnMaps = () => { const f = $('#modal-form'); const n = f.elements.name?.value.trim(), t = f.elements.town?.value || f.elements.area?.value || '';
  if (!n) return toast('Type the name first', true); window.open(mapsUrl(n + ' ' + t), '_blank', 'noopener'); };
// an idea added from "Things to do" is a normal stop on the chosen day, so it shows in Days, the map and Things to do
const ideaDay = { type: 'custom', k: 'dayId', label: 'Which day', read: (form, out) => { out.dayId = form.elements.dayId.value; out.order = 50 + C('events').filter(e => e.dayId === out.dayId).length; },
  html: doc => `<select name="dayId">${sortedDays().map((d, i) => `<option value="${d.id}" ${d.id === doc.dayId ? 'selected' : ''}>Day ${i + 1} · ${dateLabel(d.date)} · ${esc(d.town)}</option>`).join('')}</select>` };
const foodDay = { type: 'custom', k: 'date', label: 'Which day', read: (form, out) => { out.date = form.elements.date.value; },
  html: doc => `<select name="date"><option value="">Any day in this town</option>${sortedDays().map((d, i) => `<option value="${d.date}" ${d.date === doc.date ? 'selected' : ''}>Day ${i + 1} · ${dateLabel(d.date)} · ${esc(d.town)}</option>`).join('')}</select>` };
const F = {
  idea: () => [{ k: 'title', label: 'What', required: true, ph: 'e.g. Sunset at Secret Beach', max: 100 }, ideaDay, { k: 'time', label: 'Time (optional)', ph: 'e.g. 5:00 pm', max: 40 },
    { k: 'map', label: 'Place for Google Maps', ph: 'e.g. Secret Beach Ahangama', max: 120 }, { k: 'details', label: 'Notes', type: 'textarea' }],
  event: () => [{ k: 'time', label: 'Time', ph: 'e.g. 8:30–10:00 am', max: 40 }, { k: 'title', label: 'What', required: true, max: 100 },
    { k: 'details', label: 'Details', type: 'textarea' }, { k: 'map', label: 'Place for Google Maps', ph: 'e.g. Nine Arches Bridge', max: 120 },
  ],
  day: () => [{ k: 'title', label: 'Title', required: true, max: 80 }, { k: 'route', label: 'Route', max: 160 },
    [{ k: 'town', label: 'Main town', type: 'town' }, { k: 'stay', label: 'Stay', max: 80 }], { k: 'note', label: 'Note', type: 'textarea' }],
  stay: () => [{ k: 'town', label: 'Town', type: 'town', required: true }, { k: 'name', label: 'Name', required: true, max: 80 },
    [{ k: 'checkIn', label: 'Check-in', type: 'date' }, { k: 'nights', label: 'Nights', type: 'int', min: 1, max: 30, default: 1 }],
    { k: 'link', label: 'Airbnb / Agoda link', type: 'url', ph: 'https://www.airbnb.co.in/rooms/…', hint: 'Opens in the Airbnb / Agoda app if it’s installed' },
    { k: 'map', label: 'Google Maps link', type: 'url', ph: 'https://maps.app.goo.gl/…', hint: 'Opens in Google Maps' },
    [{ k: 'bookedBy', label: 'Booked by', type: 'select', options: ['', ...people()] }, { k: 'via', label: 'Booked via', ph: 'Airbnb', max: 30 }],
    { k: 'notes', label: 'Notes', type: 'textarea', ph: 'Check-in time, host phone, wifi…' }],
  food: () => [{ k: 'town', label: 'Town', type: 'town', required: true }, foodDay, { k: 'name', label: 'Restaurant / café', required: true, max: 80 },
    { k: 'mustTry', label: 'Must try', ph: 'e.g. Crab curry', max: 120 }, { k: 'link', label: 'Link (Google Maps / Instagram)', type: 'url' }, mapsCheck,
    { k: 'notes', label: 'Notes', type: 'textarea' }, { k: 'tried', label: 'We went here', type: 'check' }],
  place: () => [{ k: 'name', label: 'Place', required: true, max: 80 },
    [{ k: 'area', label: 'Area / town', type: 'town' }, { k: 'category', label: 'Type', type: 'select', options: PLACE_TYPES }],
    { k: 'notes', label: 'Notes', type: 'textarea' }, { k: 'visited', label: 'Done', type: 'check' }],
  expense: () => [{ k: 'description', label: 'What for', required: true, ph: 'e.g. Dinner at Café Chill', max: 100 },
    [{ k: 'amount', label: 'Amount', type: 'number', required: true }, { k: 'currency', label: 'Currency', type: 'select', options: CURRENCIES, default: 'LKR' }],
    [{ k: 'date', label: 'Date', type: 'date', default: todayISO() }, { k: 'town', label: 'Place', type: 'town' }],
    rateField, payersField, splitField,
    { k: 'category', label: 'Category', type: 'select', options: CATEGORIES }, { k: 'notes', label: 'Notes', type: 'textarea', max: 500 }],
  payment: () => [[{ k: 'from', label: 'From', type: 'select', options: people() }, { k: 'to', label: 'To', type: 'select', options: people() }],
    [{ k: 'amount', label: 'Amount', type: 'number', required: true, hint: 'Part payments are fine' }, { k: 'currency', label: 'Currency', type: 'select', options: CURRENCIES, default: 'INR' }],
    { k: 'date', label: 'Date', type: 'date', default: todayISO() }, rateField, { k: 'note', label: 'Note', ph: 'e.g. UPI', max: 120 }],
  todo: () => [{ k: 'title', label: 'To-do', required: true, max: 120 },
    [{ k: 'assignee', label: 'Assign to', type: 'select', options: ['', ...people()], blank: 'Anyone' }, { k: 'due', label: 'Remind on', type: 'datetime' }],
    { k: 'notes', label: 'Notes', type: 'textarea', max: 500 }],
  essential: () => [{ k: 'title', label: 'Item everyone should carry', required: true, ph: 'e.g. Sunglasses', max: 80 }, { k: 'category', label: 'Group', type: 'select', options: ESSENTIAL_GROUPS }, { k: 'note', label: 'Note', ph: 'optional', max: 160 }],
  file: () => [{ k: 'title', label: 'Name', required: true, max: 80 }, [{ k: 'kind', label: 'Type', type: 'select', options: FILE_KINDS }, { k: 'date', label: 'Day', type: 'select', options: ['', ...ticketDays()], blank: 'Whole trip' }],
    { k: 'visibility', label: 'Who can see it', type: 'select', options: ['group', 'private'] }],
  packing: () => [{ k: 'item', label: 'Item', required: true, ph: 'e.g. Shorts', max: 60 }, [{ k: 'qty', label: 'How many I need', type: 'int', min: 1, max: 99, default: 1 }, { k: 'packed', label: 'Packed so far', type: 'int', min: 0, max: 99, default: 0 }], { k: 'category', label: 'Group', ph: 'Clothes', max: 30 }],
  outfit: () => [[{ k: 'date', label: 'Day', type: 'select', options: ['', ...sortedDays().map(d => d.date)], blank: 'General' }, { k: 'part', label: 'When', type: 'select', options: PARTS, blank: '—' }],
    { k: 'activity', label: 'Plan', ph: 'e.g. Pidurangala sunrise trek', max: 120 }, { k: 'count', label: 'Number of outfits', type: 'int', min: 0, max: 10, default: 1 },
    { k: 'outfit', label: 'What I’ll wear', type: 'textarea', ph: 'e.g. Grey tee, black shorts, trail shoes', max: 400 }, { k: 'packed', label: 'Packed', type: 'check' }],
};

// ================= views =================
const head = (kicker, title, action = '') => `<div class="page-head"><div><div class="kicker">${kicker}</div><h2>${title}</h2></div>${action}</div>`;
const addBtn = (fn, label) => `<button class="btn primary" onclick="${fn}">${I.plus}<span class="fab-label">${label}</span></button>`;
const subnav = (key, items, cur) => `<nav class="subnav" style="--n:${items.length}">${items.map(([v, ic, l, short]) => `<button class="${cur === v ? 'on' : ''}" onclick="UI.${key}='${v}';render()" aria-label="${l}"><span class="sn-ic">${ic}</span><span class="sn-l" ${short ? `data-short="${short}"` : ''}>${l}</span></button>`).join('')}</nav>`;
const seg = (key, items, cur) => `<div class="segmented">${items.map(([v, l]) => `<button class="${cur === v ? 'on' : ''}" onclick="UI.${key}='${v}';render()">${l}</button>`).join('')}</div>`;
const START = new Date('2026-12-28T15:55:00+05:30');

function countdownHTML() {
  const ms = START - Date.now(); if (ms <= 0) return '';
  const d = Math.floor(ms / 864e5), h = Math.floor(ms / 36e5) % 24, mi = Math.floor(ms / 6e4) % 60;
  return [[d, 'days'], [h, 'hrs'], [mi, 'min']].map(([n, l]) => `<div><b>${String(n).padStart(2, '0')}</b><small>${l}</small></div>`).join('');
}

// a palm frond drawn from code (stem + leaflets) – used as a silhouette in the hero
const FROND = (() => {
  const P = t => [(1 - t) * (1 - t) * 10 + 2 * (1 - t) * t * 80 + t * t * 190, (1 - t) * (1 - t) * 190 + 2 * (1 - t) * t * 120 + t * t * 40];
  let d = '';
  for (let k = 1; k <= 18; k++) {
    const t = k / 19, [x, y] = P(t), [x2, y2] = P(Math.min(1, t + .02)), ang = Math.atan2(y2 - y, x2 - x), len = 8 + 46 * Math.sin(Math.PI * Math.pow(t, .8));
    for (const sd of [-1, 1]) { const a = ang + sd * (Math.PI / 2.6), ex = x + Math.cos(a) * len, ey = y + Math.sin(a) * len + len * .35;
      d += `M${x.toFixed(1)},${y.toFixed(1)} Q${((x + ex) / 2).toFixed(1)},${((y + ey) / 2 - 8).toFixed(1)} ${ex.toFixed(1)},${ey.toFixed(1)} `; }
  }
  return `<svg class="frond" viewBox="0 0 200 200" aria-hidden="true"><path d="M10,190 Q80,120 190,40" stroke="currentColor" stroke-width="3" fill="none" stroke-linecap="round"/><path d="${d}" stroke="currentColor" stroke-width="3.2" fill="none" stroke-linecap="round"/></svg>`;
})();
const GULL = '<svg class="bird BIRD" viewBox="0 0 40 16" aria-hidden="true"><path d="M2 13 Q10 -1 20 10 Q30 -1 38 13"/></svg>';

// numbers roll up from 0 when you open a tab
function countUp(root) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  root.querySelectorAll('.stat b, .big-num, .countdown b').forEach(el => {
    const txt = el.textContent; const m = txt.match(/\d[\d,]*(?:\.\d+)?/); if (!m) return;
    const target = parseFloat(m[0].replace(/,/g, '')); if (!isFinite(target) || target === 0) return;
    const dec = (m[0].split('.')[1] || '').length, indian = txt.includes('₹'), pre = txt.slice(0, m.index), post = txt.slice(m.index + m[0].length);
    const f = n => n.toLocaleString(indian ? 'en-IN' : 'en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec });
    const t0 = performance.now(), dur = 800;
    const tick = now => { const p = Math.min(1, (now - t0) / dur); el.textContent = p < 1 ? pre + f(target * (1 - Math.pow(1 - p, 3))) + post : txt; if (p < 1) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  });
}
// tiny beach-confetti when you tick something off
function burst(rect) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2, em = ['🌴', '🐚', '✨', '🌊', '🍹', '⭐'];
  for (let i = 0; i < 12; i++) {
    const el = document.createElement('span'); el.className = 'confetti'; el.textContent = em[i % em.length];
    const a = Math.PI * 2 * i / 12 + Math.random() * .5, dist = 46 + Math.random() * 44;
    el.style.cssText = `left:${cx}px;top:${cy}px;--dx:${Math.cos(a) * dist}px;--dy:${Math.sin(a) * dist - 22}px;--r:${(Math.random() - .5) * 140}deg`;
    document.body.appendChild(el); setTimeout(() => el.remove(), 950);
  }
}
document.addEventListener('change', e => { const t = e.target; if (t.matches?.('input.check') && t.checked && !t.closest('dialog')) burst(t.getBoundingClientRect()); });

const views = {
  home() {
    const days = sortedDays(); const t = todayISO(); const di = days.findIndex(d => d.date === t); const todayDay = days[di];
    const m = money(); const mine = ME ? m.net[ME] : 0;
    const upcoming = C('todos').filter(x => !x.done).sort((a, b) => (a.due || '9').localeCompare(b.due || '9')).slice(0, 5);
    const myTodos = C('todos').filter(x => !x.done && x.assignee === ME).length;
    return `
    <section class="hero">
      <div class="aurora"><i></i><i></i><i></i></div>
      <div class="sun-orb"></div><div class="sparks"><i style="left:10%;--d:0s"></i><i style="left:26%;--d:1.6s"></i><i style="left:44%;--d:.8s"></i><i style="left:62%;--d:2.4s"></i><i style="left:78%;--d:1.2s"></i><i style="left:90%;--d:3s"></i></div>
      ${FROND}${GULL.replace('BIRD', 'b1')}${GULL.replace('BIRD', 'b2')}${GULL.replace('BIRD', 'b3')}
      <svg class="palm" viewBox="0 0 200 220" aria-hidden="true"><path d="M104 220c2-60 6-104 22-150" stroke="currentColor" stroke-width="7" fill="none" stroke-linecap="round"/><path d="M126 70c-26-22-62-20-86-2 28-6 54-2 86 2Zm0 0c-6-32-34-52-64-52 26 12 46 28 64 52Zm0 0c18-30 50-40 76-32-28 4-52 14-76 32Zm0 0c30-6 58 10 70 34-24-14-46-22-70-34Zm0 0c-30 2-52 26-56 52 14-22 32-38 56-52Z" fill="currentColor"/></svg>
      <div class="waves-anim" aria-hidden="true"><svg class="w1" viewBox="0 0 1200 120" preserveAspectRatio="none"><path d="M0,60 C100,20 200,20 300,60 S500,100 600,60 S800,20 900,60 S1100,100 1200,60 V120 H0Z"/></svg><svg class="w2" viewBox="0 0 1200 120" preserveAspectRatio="none"><path d="M0,60 C100,20 200,20 300,60 S500,100 600,60 S800,20 900,60 S1100,100 1200,60 V120 H0Z"/></svg><svg class="w3" viewBox="0 0 1200 120" preserveAspectRatio="none"><path d="M0,60 C100,20 200,20 300,60 S500,100 600,60 S800,20 900,60 S1100,100 1200,60 V120 H0Z"/></svg></div>
      <div class="hero-inner">
        <span class="glass-chip">🌴 Kottu Gang · Sri Lanka ’26</span>
        <h1>${todayDay ? `Day ${di + 1}.<br><em>${esc(todayDay.title)}.</em>` : 'Sun, sea,<br>surf &amp;<br><em>Sri Lanka.</em>'}</h1>
        ${todayDay ? `<p class="hero-sub">${esc(todayDay.route)}</p>` : countdownHTML() ? `<div class="countdown" id="countdown">${countdownHTML()}</div><p class="hero-sub">until wheels up · 28 Dec, 3:55 pm</p>` : '<p class="hero-sub">What a trip. 🌊</p>'}
        <div class="hero-foot">${avs(people())}<span>${days.length} days · ${C('stays').length} stays · ${new Set(days.map(d => d.town)).size} towns</span></div>
      </div>
    </section>
    <div class="stats">
      <div class="stat"><small>Trip spend</small><b>${fmt(m.total)}</b></div>
      <div class="stat"><small>${ME ? 'Your share' : 'Avg / person'}</small><b>${fmt(ME ? m.share[ME] : m.total / people().length)}</b></div>
      <div class="stat ${ME ? (mine >= 0 ? 'good' : 'warn') : ''}"><small>${ME ? (mine >= 0 ? 'You get back' : 'You owe') : 'Expenses'}</small><b>${ME ? fmt(Math.abs(mine)) : C('expenses').length}</b></div>
      <div class="stat"><small>Your to-dos</small><b>${myTodos}</b></div>
    </div>
    <div class="card"><div class="card-head"><h3>Your journey</h3><a href="#days" class="btn sm ghost">All days ${I.chev}</a></div>
      <div class="route-strip">${days.map(d => `<button class="route-stop ${d.date === t ? 'today' : ''} ${d.date < t ? 'past' : ''}" onclick="goDay('${d.id}')"><span class="em">${emo(d.town)}</span><b>${esc(d.town)}</b><small>${shortDate(d.date)}</small></button>`).join('')}</div>
    </div>
    <div class="grid home">
      <div class="card"><div class="card-head"><h3>Coming up</h3><a href="#lists" onclick="UI.listTab='todo'" class="btn sm ghost">To-dos ${I.chev}</a></div>
        ${upcoming.map(x => `<div class="li tap" onclick="editTodo('${x.id}')">${x.assignee ? av(x.assignee) : `<span class="av any">★</span>`}<div class="main"><div class="t">${esc(x.title)}</div><div class="sub">${x.due ? I.bell + ' ' + fmtDue(x.due) : 'No date'}</div></div></div>`).join('') || '<div class="empty">Nothing pending 🎉</div>'}
      </div>
    </div>`;
  },

  days() {
    const days = sortedDays();
    if (!UI.day || !days.find(d => d.id === UI.day)) UI.day = (days.find(d => d.date === todayISO()) || days[0]).id;
    const d = days.find(x => x.id === UI.day); const idx = days.indexOf(d);
    const evs = C('events').filter(e => e.dayId === d.id).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    const food = C('food').filter(f => f.town === d.town && (!f.date || f.date === d.date));
    const outfits = C('outfits').filter(o => o.date === d.date);
    const spent = C('expenses').filter(e => e.date === d.date && e.town !== 'Before trip').reduce((a, e) => a + Number(e.amount) * rateOf(e), 0);
    return `<div class="days-wrap">
      <div class="daychips" id="daychips">${days.map((x, i) => `<button class="daychip ${x.id === d.id ? 'on' : ''}" onclick="UI.day='${x.id}';render()"><span class="em">${emo(x.town)}</span><div><b>Day ${i + 1}</b><small>${dateLabel(x.date)}</small></div><span class="lbl">${esc(x.town)}</span></button>`).join('')}</div>
      <div>
        <div class="card day-card">
          <div class="row" style="align-items:flex-start"><div class="spacer"><small>Day ${idx + 1} · ${dateLabel(d.date)}${d.label ? ' · ' + esc(d.label) : ''}</small><div class="day-title">${emo(d.town)} ${esc(d.title)}</div></div>${canEdit('days', d) ? `<button class="icon-btn" onclick="editDay('${d.id}')" aria-label="Edit day">${I.edit}</button>` : ''}</div>
          <div class="muted" style="font-size:.9rem">${esc(d.route)}</div>
          <div class="row wrap" style="margin-top:10px;gap:6px"><span class="tag primary">${I.bed} ${esc(d.stay)}</span>${spent ? `<span class="tag accent">${I.wallet} ${fmt(spent)} spent</span>` : ''}</div>
          ${weatherHTML(d)}
          ${d.note ? `<div class="note">${esc(d.note)}</div>` : ''}
          <ul class="timeline">${evs.map(e => `<li class="${e.optional ? 'optional' : ''}">
            <div class="head"><div><div class="time">${esc(e.time)}</div><div class="title">${esc(e.title)} ${e.optional ? '<span class="tag">optional</span>' : ''}</div></div>
            ${canEdit('events', e) ? `<button class="icon-btn" onclick="editEvent('${e.id}')" aria-label="Edit stop">${I.edit}</button>` : ''}</div>
            ${e.details ? `<div class="details">${esc(e.details)}</div>` : ''}
            ${e.map ? `<a class="maplink" href="${mapsUrl(e.map)}" target="_blank" rel="noopener">${I.pin} Open in Maps</a>` : ''}</li>`).join('')}</ul>
          <button class="btn" onclick="addEvent('${d.id}')">${I.plus} Add stop</button>
        </div>
        ${ticketsCard(d.date)}
        <div class="card private"><div class="card-head"><h3>${I.shirt} Your outfits</h3><span class="tag">${I.lock} only you</span></div>
          ${outfits.map(outfitRow).join('') || '<div class="empty">No outfits planned for this day.</div>'}
          <button class="btn sm" onclick="addOutfit('${d.date}')">${I.plus} Add outfit</button>
        </div>
        <div class="card"><div class="card-head"><h3>🍛 Must-try in ${esc(d.town)}</h3><button class="btn sm" onclick="addFood('${esc(d.town)}','${d.date}')">${I.plus} Add</button></div>
          ${[...food].sort(foodSort).map(foodRow).join('') || '<div class="empty">No restaurants yet — add a must-try!</div>'}
        </div>
      </div></div>`;
  },

  stays() {
    const list = [...C('stays')].sort((a, b) => (a.checkIn || '9').localeCompare(b.checkIn || '9'));
    const nights = list.reduce((a, s) => a + Number(s.nights || 0), 0);
    return head(`${list.length} stays · ${nights} nights`, 'Where we sleep', addBtn('addStay()', 'Add stay')) + `<div class="grid stays">${list.map(s => {
      const link = safeUrl(s.link), map = safeUrl(s.map); const booked = !!s.bookedBy;
      return `<div class="card stay-card ${booked ? '' : 'unbooked'}">
        <div class="stay"><div class="datebox"><b>${s.checkIn ? D(s.checkIn).getDate() : '?'}</b><small>${s.checkIn ? D(s.checkIn).toLocaleDateString('en-GB', { month: 'short' }) : 'TBD'}</small></div>
          <div class="main"><div class="town">${emo(s.town)} ${esc(s.town)} · ${s.nights || 1} night${s.nights > 1 ? 's' : ''}</div><h3>${esc(s.name)}</h3></div>
          ${canEdit('stays', s) ? `<button class="icon-btn" onclick="editStay('${s.id}')" aria-label="Edit stay">${I.edit}</button>` : ''}</div>
        <div class="stay-meta">${booked ? `${av(s.bookedBy)}<span>Booked by <b>${esc(s.bookedBy)}</b>${s.via ? ' on ' + esc(s.via) : ''}</span>` : '<b class="neg">Not booked yet</b>'}</div>
        ${s.notes ? `<div class="note">${esc(s.notes)}</div>` : ''}
        <div class="links">${link ? `<a class="btn sm primary" href="${esc(link)}" target="_blank" rel="noopener">${I.ext} Open in ${esc(s.via || 'app')}</a>` : (canEdit('stays', s) ? `<button class="btn sm" onclick="editStay('${s.id}')">${I.plus} Add Airbnb / Agoda link</button>` : '')}
        ${map ? `<a class="btn sm" href="${esc(map)}" target="_blank" rel="noopener">${I.pin} Maps</a>` : ''}</div></div>`;
    }).join('')}</div>`;
  },

  eat() {
    const ts = UI.eatMode === 'see' ? [...new Set(sortedDays().map(d => d.town))] : towns();
    const filter = `<select class="filter" aria-label="Filter by place" onchange="UI.eatTown=this.value;render()"><option value="">All places</option>${ts.map(t => `<option ${t === UI.eatTown ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
    const sg = seg('eatMode', [['food', '🍛 Food'], ['see', '📸 Things to do'], ['map', '🗺️ Map']], UI.eatMode);
    if (UI.eatMode === 'map') return exploreMap(sg);
    if (UI.eatMode === 'food') {
      const list = C('food').filter(f => !UI.eatTown || f.town === UI.eatTown);
      const dayNo = date => sortedDays().findIndex(d => d.date === date) + 1;
      const keys = [...new Set(list.map(f => f.town + '|' + (f.date || '')))].map(k => { const [town, date] = k.split('|'); return { town, date }; })
        .sort((a, b) => (towns().indexOf(a.town) - towns().indexOf(b.town)) || a.date.localeCompare(b.date));
      const multi = t => new Set(list.filter(f => f.town === t).map(f => f.date || '')).size > 1;
      return head('Eat & explore', 'Must-try food', addBtn('addFood(UI.eatTown)', 'Add')) + `<div class="filters">${sg}${filter}</div>
        <div class="grid two">${keys.map(g => `<div class="card"><div class="card-head"><h3>${emo(g.town)} ${esc(g.town)}${g.date ? ` <span class="tag primary">Day ${dayNo(g.date)} · ${shortDate(g.date)}</span>` : multi(g.town) ? ' <span class="tag">Any day</span>' : ''}</h3><button class="btn sm ghost" onclick="addFood('${esc(g.town)}','${g.date}')" aria-label="Add">${I.plus}</button></div>${C('food').filter(f => f.town === g.town && (f.date || '') === g.date).sort(foodSort).map(foodRow).join('')}</div>`).join('')
        || `<div class="card empty-card"><div class="big">🍛</div><h3>No restaurants yet</h3><p class="muted">Add the places you want to eat at — with the dish to order.</p><button class="btn primary" onclick="addFood(UI.eatTown)">${I.plus} Add a restaurant</button></div>`}</div>`;
    }
    const items = thingsToDo().filter(x => !UI.eatTown || x.town === UI.eatTown);
    const extras = C('places').filter(p => !UI.eatTown || (p.area || '') === UI.eatTown);
    const byDay = sortedDays().map(d => ({ d, list: items.filter(x => x.date === d.date) })).filter(g => g.list.length);
    const done = items.filter(x => x.done).length;
    return head('From your itinerary', 'Things to do', addBtn('addPlace()', 'Idea')) + `<div class="filters">${sg}${filter}</div>
      <div class="card progress-card"><div class="row"><span class="spacer"><b>${done}</b> of ${items.length} done</span><b>${items.length ? Math.round(done / items.length * 100) : 0}%</b></div><div class="bar"><i style="width:${items.length ? done / items.length * 100 : 0}%"></i></div>
        <small class="muted" style="display:block;margin-top:8px">Built from the Days plan – edit a day and this list updates. Travel, check-ins and meals are left out.</small></div>
      <div class="grid two">${byDay.map(({ d, list }) => `<div class="card flush"><div class="card-head group-h"><h3>${emo(d.town)} ${dateLabel(d.date)}</h3><button class="btn sm ghost" onclick="goDay('${d.id}')">Day ${sortedDays().indexOf(d) + 1} ${I.chev}</button></div>
        ${list.map(x => `<div class="li ${x.done ? 'done' : ''}"><input type="checkbox" class="check" aria-label="Done" ${x.done ? 'checked' : ''} onchange="toggle('events','${x.eventId}','done',this.checked)">
          <div class="main"><div class="t">${esc(x.title)}${x.optional ? ' <span class="tag">optional</span>' : ''}</div><div class="sub">${esc(x.time)}${x.sub ? ' · ' + esc(x.sub) : ''}</div>
          ${x.map ? `<a class="maplink" href="${mapsUrl(x.map)}" target="_blank" rel="noopener">${I.pin} Open in Maps</a>` : ''}</div></div>`).join('')}</div>`).join('') || '<div class="empty">Nothing planned here.</div>'}</div>
      ${extras.length ? `<div class="card flush" style="margin-top:14px"><div class="card-head group-h"><h3>💡 Extra ideas</h3><small>not in the itinerary</small></div>${extras.map(p => `
        <div class="li ${p.visited ? 'done' : ''}"><input type="checkbox" class="check" aria-label="Done" ${p.visited ? 'checked' : ''} onchange="toggle('places','${p.id}','visited',this.checked)">
        <div class="main"><div class="t">${esc(p.name)} <span class="tag">${esc(p.area || '')}</span></div>${p.notes ? `<div class="sub">${esc(p.notes)}</div>` : ''}<div class="row wrap" style="gap:10px"><a class="maplink" href="${mapsUrl(p.name)}" target="_blank" rel="noopener">${I.pin} Open in Maps</a>${byTag(p)}</div></div>
        ${canEdit('places', p) ? `<button class="icon-btn" onclick="editPlace('${p.id}')" aria-label="Edit">${I.edit}</button>` : ''}</div>`).join('')}</div>` : ''}`;
  },

  money() {
    const tabs = subnav('moneyTab', [['overview', '📊', 'Overview'], ['daily', '📅', 'Daily'], ['cash', '💵', 'Cash']], UI.moneyTab);
    if (UI.moneyTab === 'daily') return tabs + head('Group spends', 'Daily spends', addBtn("openSpend(null,{})", 'Add')) + moneyDaily();
    if (UI.moneyTab === 'cash') return tabs + head('Cash wallet', 'Cash', addBtn('openWithdraw()', 'Withdrew')) + moneyCash();
    return tabs + moneyOverview();
  },

  _overview() {
    const ts = [...new Set(C('expenses').map(e => e.town).filter(Boolean))];
    const flt = e => (!UI.moneyTown || e.town === UI.moneyTown) && (!UI.moneyPerson || payersOf(e).some(x => x.p === UI.moneyPerson) || (e.split || []).includes(UI.moneyPerson));
    const all = money(TRUE), m = money(flt);
    const plan = UI.smart ? smartSettle(all.net) : all.direct;
    const list = C('expenses').filter(flt).sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.updatedAt || '').localeCompare(a.updatedAt || ''));
    const pays = [...C('payments')].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    const maxTown = Math.max(1, ...Object.values(all.byTown));
    const conv = UI.conv; const convINR = Number(conv.amt || 0) * (TODAY_RATES[conv.from] || 1);
    return head('Shared wallet', 'Money', addBtn('addExpense()', 'Add expense')) + `
    <div class="filters">${seg('cur', CURRENCIES.map(c => [c, `${SYM[c].trim()} ${c}`]), UI.cur)}<small class="muted">Totals shown in ${UI.cur} at today’s rate</small></div>
    <div class="stats">
      <div class="stat"><small>Total spend</small><b>${fmt(all.total)}</b></div>
      <div class="stat"><small>Avg / person</small><b>${fmt(all.total / people().length)}</b></div>
      <div class="stat"><small>${ME ? 'Your share' : 'Expenses'}</small><b>${ME ? fmt(all.share[ME]) : C('expenses').length}</b></div>
      <div class="stat ${ME ? (all.net[ME] >= 0 ? 'good' : 'warn') : ''}"><small>${ME ? (all.net[ME] >= 0 ? 'You get back' : 'You owe') : 'Payments'}</small><b>${ME ? fmt(Math.abs(all.net[ME])) : plan.length}</b></div>
    </div>
    <div class="grid money">
      <div class="stack">
        <div class="card settle-card"><div class="card-head"><h3>Settle up</h3>
          <label class="switch" title="Smart settle"><input type="checkbox" ${UI.smart ? 'checked' : ''} onchange="setSmart(this.checked)"><span></span>${I.zap} Smart</label></div>
          <p class="muted small">${UI.smart ? 'Smart settle: fewest payments. If you owe Vaibhav and Vaibhav owes Vibhu, you pay Vibhu directly.' : 'Direct: who owes whom from each expense, without combining.'}</p>
          ${plan.map(x => `<div class="settle"><div class="names">${av(x.from)} ${esc(x.from)} <span class="arrow">${I.arrow}</span> ${av(x.to)} ${esc(x.to)}</div><div class="amt">${fmt(x.amt)}</div>
            <button class="btn sm" onclick="recordPayment('${esc(x.from)}','${esc(x.to)}',${Math.round(x.amt)})">Pay</button></div>`).join('') || '<div class="empty">All settled 🎉</div>'}
          <button class="btn sm ghost" onclick="recordPayment()">${I.plus} Record a payment</button>
        </div>
        ${pays.length ? `<div class="card"><div class="card-head"><h3>Payments made</h3><small>${pays.length}</small></div>
          ${pays.map(x => `<div class="li tap" onclick="editPayment('${x.id}')">${av(x.from)}<div class="main"><div class="t">${esc(x.from)} paid ${esc(x.to)}</div><div class="sub">${dateLabel(x.date)}${x.note ? ' · ' + esc(x.note) : ''}</div></div><div class="amt pos">${fmt(Number(x.amount) * rateOf(x))}${x.currency !== 'INR' ? `<small>${fmtIn(x.amount, x.currency)}</small>` : ''}</div></div>`).join('')}</div>` : ''}
        <div class="card"><div class="card-head"><h3>Per person</h3></div>
          ${people().map(p => `<div class="li">${av(p, 'lg')}<div class="main"><div class="t">${esc(p)}${p === ME ? ' <span class="tag primary">you</span>' : ''}</div>
            <div class="sub">Paid ${fmt(all.paid[p])} · Share ${fmt(all.share[p])}${all.sent[p] || all.got[p] ? ` · Settled ${fmt(all.sent[p] - all.got[p])}` : ''}</div></div>
            <div class="amt ${all.net[p] >= 0 ? 'pos' : 'neg'}">${all.net[p] >= 0 ? '+' : '−'}${fmt(Math.abs(all.net[p]))}<small>${Math.abs(all.net[p]) < 1 ? 'settled' : all.net[p] >= 0 ? 'gets back' : 'owes'}</small></div></div>`).join('')}
        </div>
        <div class="card"><div class="card-head"><h3>${I.swap} Currency converter</h3><small>${TODAY_RATES.date ? 'rates of ' + esc(TODAY_RATES.date) : ''}</small></div>
          <div class="conv"><input type="number" inputmode="decimal" min="0" value="${esc(conv.amt)}" oninput="UI.conv.amt=this.value;renderConv()" aria-label="Amount">
            <select onchange="UI.conv.from=this.value;renderConv()" aria-label="From currency">${CURRENCIES.map(c => `<option ${c === conv.from ? 'selected' : ''}>${c}</option>`).join('')}</select></div>
          <div class="conv-out" id="conv-out">${convOut(convINR)}</div>
          <small class="muted">1 USD = ₹${(+TODAY_RATES.USD).toFixed(2)} · 1 LKR = ₹${(+TODAY_RATES.LKR).toFixed(4)} · 1 USD ≈ Rs ${Math.round(TODAY_RATES.USD / TODAY_RATES.LKR)}</small>
        </div>
        <div class="card"><div class="card-head"><h3>By place &amp; category</h3></div>
          ${Object.entries(all.byTown).sort((a, b) => b[1] - a[1]).map(([t, v]) => `<button class="bar-row tapable" onclick="breakdown('town','${esc(t)}')"><div class="row"><span class="spacer">${emo(t)} ${esc(t)}</span><b>${fmt(v)}</b>${I.chev}</div><div class="bar"><i style="width:${(v / maxTown * 100).toFixed(1)}%"></i></div></button>`).join('')}
          <div class="row wrap" style="gap:6px;margin-top:12px">${Object.entries(all.byCat).sort((a, b) => b[1] - a[1]).map(([c, v]) => `<button class="tag tapable" onclick="breakdown('cat','${esc(c)}')">${CAT[c] || '🧾'} ${esc(c)} · ${fmt(v)} ${I.chev}</button>`).join('')}</div><small class="muted" style="display:block;margin-top:8px">Tap a place or category to see what’s in it</small><div></div>
        </div>
      </div>
      <div class="stack">
        <div class="card"><div class="card-head"><h3>Expenses</h3><small>${list.length}</small></div>
          <div class="filters">
            <select class="filter" aria-label="Filter by place" onchange="UI.moneyTown=this.value;render()"><option value="">All places</option>${ts.map(t => `<option ${t === UI.moneyTown ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>
            <select class="filter" aria-label="Filter by person" onchange="UI.moneyPerson=this.value;render()"><option value="">Everyone</option>${people().map(p => `<option ${p === UI.moneyPerson ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select>
          </div>
          ${UI.moneyTown || UI.moneyPerson ? `<div class="note">Filtered total <b>${fmt(m.total)}</b>${UI.moneyPerson ? ` · ${esc(UI.moneyPerson)}'s share <b>${fmt(m.share[UI.moneyPerson])}</b>` : ''}</div>` : ''}
          ${list.map(e => { const sp = e.split || [], pay = payersOf(e); return `<div class="li tap" onclick="editExpense('${e.id}')"><div class="cat">${CAT[e.category] || '🧾'}</div>
            <div class="main"><div class="t">${esc(e.description)}</div>
            <div class="sub">${pay.length > 1 ? avs(pay.map(x => x.p)) + ' paid' : `${av(pay[0].p)} ${esc(pay[0].p)} paid`} · ${sp.length === people().length ? 'all ' + sp.length : avs(sp)}${e.splitMode === 'amount' ? ' <span class="tag">exact</span>' : ''}${e.method ? ' ' + methodTag(e.method) : ''}${e.town ? ' · ' + esc(e.town) : ''}${e.date && e.town !== 'Before trip' ? ' · ' + shortDate(e.date) : ''} · ${byTag(e)}</div>
            ${e.notes ? `<div class="sub">${esc(e.notes)}</div>` : ''}</div>
            <div class="amt">${fmt(Number(e.amount) * rateOf(e))}${e.currency !== UI.cur ? `<small>${fmtIn(e.amount, e.currency)}</small>` : ''}</div></div>`; }).join('') || '<div class="empty">No expenses.</div>'}
        </div>
      </div>
    </div>`;
  },

  activity() {
    if (!isAdmin()) { location.hash = '#home'; return ''; }
    setTimeout(loadActivity);
    return head(`${I.lock} Only you can see this`, 'Activity', '') + `
      <div class="filters"><div class="segmented">${[['', 'Everyone'], ...people().map(p => [p, p])].map(([v, l]) => `<button class="${(UI.actPerson || '') === v ? 'on' : ''}" onclick="UI.actPerson='${esc(v)}';render()">${l}</button>`).join('')}</div></div>
      <div class="card flush" id="act-list"><div class="empty">Loading…</div></div>
      <small class="muted">Shows sign-ins, app opens (at most one every 10 min), and every add, edit, tick, upload and delete. Private outfits, packing and “only me” tickets show as “private item”, never their contents.</small>`;
  },

  lists() {
    const t = UI.listTab;
    const tabs = subnav('listTab', [['todo', '✅', 'To-do'], ['tickets', '🎫', 'Tickets'], ['essentials', '🎒', 'Essentials', 'Carry'], ['packing', '🧳', 'Packing'], ['outfits', '👕', 'Outfits']], t);
    const body = { todo: listTodo, tickets: listTickets, essentials: listEssentials, packing: listPacking, outfits: listOutfits }[t]();
    return `${tabs}${body}`;
  },
};

const moneyOverview = () => views._overview();

// ---- Daily spends & cash: a simple group log (no person, no split) ----
const QUICK = [['🍛', 'Food'], ['🛺', 'Tuk-tuk'], ['🍹', 'Drinks'], ['☕', 'Coffee & snacks'], ['⛽', 'Fuel'], ['🎟️', 'Tickets'], ['🛍️', 'Shopping'], ['🏄', 'Activity'], ['💁', 'Tip'], ['🧾', 'Other']];
const quickIcon = w => (QUICK.find(([, l]) => l.toLowerCase() === String(w).toLowerCase()) || ['🧾'])[0];
const toLKR = (amt, cur, rateINR) => cur === 'LKR' ? Number(amt) : Number(amt) * (rateINR || TODAY_RATES[cur] || 1) / (TODAY_RATES.LKR || 0.29);
const rs = v => fmtIn(v, 'LKR');
const approxINR = lkr => fmtIn(lkr * (TODAY_RATES.LKR || 0.29), 'INR');
const lkrOf = x => toLKR(x.amount, x.currency, x.rateINR);
const spendRow = x => `<button class="li tap row-btn" onclick="openSpend('${x.id}')"><div class="cat">${quickIcon(x.what)}</div><div class="main"><div class="t">${esc(x.what)}</div><div class="sub">${methodTag(x.method)}</div></div>
  <div class="amt">${rs(lkrOf(x))}<small>${x.currency !== 'LKR' ? fmtIn(x.amount, x.currency) : '≈ ' + approxINR(lkrOf(x))}</small></div></button>`;
const methodTotals = arr => SPEND_METHODS.map(m => [m, arr.filter(x => x.method === m).reduce((a, x) => a + lkrOf(x), 0)]);

function moneyDaily() {
  const days = sortedDays();
  const dates = [...new Set([...days.map(d => d.date), ...C('spends').map(x => x.date)])].sort();
  if (!UI.spendDay || !dates.includes(UI.spendDay)) UI.spendDay = dates.includes(todayISO()) ? todayISO() : dates[0];
  const dayOf = dt => days.find(d => d.date === dt);
  const all = C('spends'); const list = all.filter(x => x.date === UI.spendDay).sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  const total = list.reduce((a, x) => a + lkrOf(x), 0); const tripTotal = all.reduce((a, x) => a + lkrOf(x), 0);
  const perDay = dates.map(dt => [dt, all.filter(x => x.date === dt).reduce((a, x) => a + lkrOf(x), 0)]); const maxDay = Math.max(1, ...perDay.map(x => x[1]));
  const d = dayOf(UI.spendDay);
  return `
  <div class="daychips">${perDay.map(([dt, t]) => `<button class="daychip ${dt === UI.spendDay ? 'on' : ''}" onclick="UI.spendDay='${dt}';render()"><span class="em">${emo(dayOf(dt)?.town)}</span><div><b>${shortDate(dt)}</b><small>${t ? rs(t) : '—'}</small></div></button>`).join('')}</div>
  <div class="card day-total">
    <small>${dateLabel(UI.spendDay)}${d ? ' · ' + emo(d.town) + ' ' + esc(d.town) : ''}</small>
    <div class="big-num">${rs(total)}</div><small>≈ ${approxINR(total)} · ${list.length} spend${list.length === 1 ? '' : 's'}</small>
    <div class="method-grid">${methodTotals(list).map(([m, v]) => `<div class="${METHOD[m].cls}"><small>${METHOD[m].icon} ${m.replace(' card', '')}</small><b>${rs(v)}</b></div>`).join('')}</div>
    <button class="btn primary add-big" onclick="openSpend(null,{date:'${UI.spendDay}'})">${I.plus} Add a spend</button>
  </div>
  <div class="card flush">${list.map(spendRow).join('') || '<div class="empty">Nothing logged for this day yet.</div>'}</div>
  <div class="card"><div class="card-head"><h3>Whole trip</h3><b>${rs(tripTotal)}</b></div>
    <div class="method-grid">${methodTotals(all).map(([m, v]) => `<div class="${METHOD[m].cls}"><small>${METHOD[m].icon} ${m.replace(' card', '')}</small><b>${rs(v)}</b></div>`).join('')}</div>
    ${perDay.some(x => x[1]) ? perDay.map(([dt, v]) => `<button class="bar-row tapable" onclick="UI.spendDay='${dt}';render();scrollTo(0,0)"><div class="row"><span class="spacer">${emo(dayOf(dt)?.town)} ${dateLabel(dt)}</span><b>${v ? rs(v) : '—'}</b></div><div class="bar"><i style="width:${(v / maxDay * 100).toFixed(1)}%"></i></div></button>`).join('') : ''}
  </div>`;
}

function moneyCash() {
  const W = C('cash').reduce((a, x) => a + lkrOf(x), 0), F = C('cash').reduce((a, x) => a + toLKR(x.fee || 0, x.currency, x.rateINR), 0);
  const cashSpends = C('spends').filter(x => x.method === 'Cash').sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  const S = cashSpends.reduce((a, x) => a + lkrOf(x), 0), L = W - S - F; const pct = W ? Math.min(100, (S + F) / W * 100) : 0;
  const wd = [...C('cash')].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  return `
  <div class="card cash-hero"><small>Cash left</small><div class="big-num ${L < 0 ? 'neg' : ''}">${rs(L)}</div><small>≈ ${approxINR(L)}</small>
    <div class="bar big"><i style="width:${pct.toFixed(1)}%"></i></div>
    <div class="cash-split"><div><small>Withdrawn</small><b>${rs(W)}</b></div><div><small>Spent in cash</small><b>${rs(S)}</b></div>${F ? `<div><small>ATM fees</small><b>${rs(F)}</b></div>` : ''}</div>
    <div class="two-btns"><button class="btn primary" onclick="openWithdraw()">🏧 Withdrew cash</button><button class="btn" onclick="openSpend(null,{method:'Cash'})">💵 Cash spend</button></div>
  </div>
  <div class="card flush"><h3 class="group-h">🏧 Withdrawals</h3>${wd.map(x => `<button class="li tap row-btn" onclick="openWithdraw('${x.id}')"><div class="cat">🏧</div><div class="main"><div class="t">${dateLabel(x.date)}</div><div class="sub">${x.note ? esc(x.note) : 'Cash withdrawn'}${Number(x.fee) ? ` · fee ${fmtIn(x.fee, x.currency)}` : ''}</div></div><div class="amt pos">${fmtIn(x.amount, x.currency)}</div></button>`).join('') || '<div class="empty">No cash withdrawn yet.</div>'}</div>
  <div class="card flush"><h3 class="group-h">💵 Cash spends</h3>${cashSpends.map(spendRow).join('') || '<div class="empty">No cash spends yet.</div>'}</div>`;
}

// ---- quick-entry sheets ----
function sheet({ title, body, onSave, onDelete, saveLabel = 'Save' }) {
  $('#modal-title').textContent = title; $('#modal-body').innerHTML = body + '<div class="ferr" data-err="_"></div>';
  const m = $('#modal'), saveBtn = $('#modal-save'), delBtn = $('#modal-delete');
  $('#modal-actions').hidden = false; saveBtn.hidden = false; saveBtn.disabled = false; saveBtn.textContent = saveLabel;
  delBtn.hidden = !onDelete; delBtn.textContent = 'Delete'; delBtn.onclick = () => { if (confirm('Delete this?')) { m.close(); onDelete(); } };
  $('#modal-cancel').textContent = 'Cancel'; $('#modal-cancel').onclick = () => m.close();
  $('#modal-body').onclick = e => { const b = e.target.closest('[data-pick]'); if (!b) return; const grp = b.dataset.pick;
    $('#modal-body').querySelectorAll(`[data-pick="${grp}"]`).forEach(x => x.classList.toggle('on', x === b));
    const input = $(`#modal-body [name="${grp}"]`); if (input) input.value = b.dataset.v; if (grp === 'what') $('#modal-body [name=what]').focus(); };
  $('#modal-form').onsubmit = async e => { e.preventDefault(); saveBtn.disabled = true; const err = await onSave(e.target); saveBtn.disabled = false; saveBtn.textContent = saveLabel; if (err) showErrors(err.fields || { _: err.message }); else m.close(); };
  m.showModal(); setTimeout(() => $('#modal-body [name=amount]')?.focus(), 60);
}
const amountRow = x => `<div class="amt-big"><input name="amount" type="number" inputmode="decimal" step="0.01" min="0" placeholder="0" value="${esc(x.amount ?? '')}" aria-label="Amount">
  <select name="currency" aria-label="Currency">${CURRENCIES.map(c => `<option ${c === (x.currency || 'LKR') ? 'selected' : ''}>${c}</option>`).join('')}</select></div><div class="ferr" data-err="amount"></div>`;
const dayPicker = x => { const opts = [...new Set([...sortedDays().map(d => d.date), todayISO(), x.date].filter(Boolean))].sort();
  return `<label class="field"><span>Day</span><select name="date">${opts.map(dt => `<option value="${dt}" ${dt === (x.date || UI.spendDay || todayISO()) ? 'selected' : ''}>${dateLabel(dt)}</option>`).join('')}</select></label>`; };
async function saveDoc(col, doc) { const { errors } = clean(col, doc, { people: people() }); if (Object.keys(errors).length) return { fields: errors }; return save(col, doc); }

function openSpend(id, pre = {}) {
  const x = id ? find('spends', id) : { method: ls.get('trip-method') || 'Cash', currency: 'LKR', date: UI.spendDay || todayISO(), ...pre };
  if (id && !canEdit('spends', x)) return toast(`Only ${byOf(x)} (who added it) or an admin can change this`, true);
  sheet({ title: id ? 'Edit spend' : 'Add a spend', saveLabel: id ? 'Save' : 'Add',
    body: `${amountRow(x)}
      <div class="pick-row three">${SPEND_METHODS.map(mt => `<button type="button" class="pick ${METHOD[mt].cls} ${mt === x.method ? 'on' : ''}" data-pick="method" data-v="${mt}">${METHOD[mt].icon}<span>${mt.replace(' card', '')}</span></button>`).join('')}</div>
      <input type="hidden" name="method" value="${esc(x.method || '')}"><div class="ferr" data-err="method"></div>
      <div class="chips">${QUICK.map(([ic, l]) => `<button type="button" class="chip ${l === x.what ? 'on' : ''}" data-pick="what" data-v="${l}">${ic} ${l}</button>`).join('')}</div>
      <label class="field"><input name="what" maxlength="60" placeholder="What for? (tap one above or type)" value="${esc(x.what || '')}"><div class="ferr" data-err="what"></div></label>
      ${dayPicker(x)}`,
    onDelete: id && canDel('spends', x) ? () => del('spends', id) : null,
    onSave: async f => { ls.set('trip-method', f.method.value); return saveDoc('spends', { ...(id ? x : {}), amount: f.amount.value === '' ? '' : Number(f.amount.value), currency: f.currency.value, method: f.method.value, what: f.what.value.trim(), date: f.date.value, ...(id && (x.currency !== f.currency.value || x.date !== f.date.value) ? { rateINR: undefined } : {}) }); } });
}
function openWithdraw(id) {
  const x = id ? find('cash', id) : { currency: 'LKR', date: todayISO() };
  if (id && !canEdit('cash', x)) return toast(`Only ${byOf(x)} (who added it) or an admin can change this`, true);
  sheet({ title: id ? 'Edit withdrawal' : 'Cash withdrawn', saveLabel: id ? 'Save' : 'Add',
    body: `${amountRow(x)}
      <div class="fields-2"><label class="field"><span>ATM fee</span><input name="fee" type="number" inputmode="decimal" min="0" placeholder="0" value="${esc(Number(x.fee) || '')}"><div class="ferr" data-err="fee"></div></label>${dayPicker(x).replace('<span>Day</span>', '<span>Date</span>')}</div>
      <label class="field"><input name="note" maxlength="80" placeholder="Note (optional) – e.g. Airport ATM" value="${esc(x.note || '')}"></label>`,
    onDelete: id && canDel('cash', x) ? () => del('cash', id) : null,
    onSave: f => saveDoc('cash', { ...(id ? x : {}), amount: f.amount.value === '' ? '' : Number(f.amount.value), currency: f.currency.value, fee: f.fee.value, date: f.date.value, note: f.note.value.trim(), ...(id && (x.currency !== f.currency.value || x.date !== f.date.value) ? { rateINR: undefined } : {}) }) });
}
Object.assign(window, { openSpend, openWithdraw });

// ---- Things to do, derived from the itinerary ----
const LOGISTICS = /\b(drive|driving|leave|leaving|arrive|arrival|check[ -]?in|check[ -]?out|breakfast|lunch|dinner|freshen|rest\b|travel to|straight to|airport|flight|depart|prepare|wake up|land in|photos and return)/i;
function thingsToDo() {
  const out = [];
  for (const d of sortedDays()) {
    const evs = C('events').filter(e => e.dayId === d.id && !LOGISTICS.test(e.title)).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    const groups = new Map(); // one entry per place (or per event if it has no place)
    for (const e of evs) { const key = (e.map || '').trim().toLowerCase() || 'e:' + e.id; if (!groups.has(key)) groups.set(key, []); groups.get(key).push(e); }
    for (const [, g] of groups) {
      const map = g[0].map || ''; const first = (map.split(/\s+/)[0] || '').toLowerCase();
      const named = g.find(e => first && e.title.toLowerCase().includes(first));
      let title = named ? named.title : (map && !/\b(atm|road)\b/i.test(map) ? map : g[0].title);
      title = title.replace(/^option \d+\s*·\s*/i, '').replace(/\s*·\s*optional$/i, '');
      const sub = g.map(e => e.title).filter(t => t !== title && !t.toLowerCase().startsWith(title.toLowerCase())).slice(0, 2).join(' · ');
      out.push({ date: d.date, town: d.town, title, sub, time: g[0].time, map, optional: g.every(e => e.optional), done: g.some(e => e.done), eventId: g[0].id });
    }
  }
  return out;
}

const convOut = inr => CURRENCIES.filter(c => c !== UI.conv.from).map(c => `<div><small>${c}</small><b>${fmtIn(inr / (TODAY_RATES[c] || 1), c)}</b></div>`).join('');
function openConverter() {
  const saveBtn = $('#modal-save'); $('#modal-title').textContent = 'Currency converter';
  const inr = Number(UI.conv.amt || 0) * (TODAY_RATES[UI.conv.from] || 1);
  $('#modal-body').innerHTML = `<div class="conv"><input type="number" inputmode="decimal" min="0" value="${esc(UI.conv.amt)}" oninput="UI.conv.amt=this.value;renderConv()" aria-label="Amount">
    <select onchange="UI.conv.from=this.value;renderConv()" aria-label="From currency">${CURRENCIES.map(c => `<option ${c === UI.conv.from ? 'selected' : ''}>${c}</option>`).join('')}</select></div>
    <div class="conv-out" id="conv-out">${convOut(inr)}</div>
    <small class="muted">1 USD = ₹${(+TODAY_RATES.USD).toFixed(2)} · 1 LKR = ₹${(+TODAY_RATES.LKR).toFixed(4)}${TODAY_RATES.date ? ' · rates of ' + esc(TODAY_RATES.date) : ''}</small>`;
  $('#modal-body').onclick = null; $('#modal-delete').hidden = true; saveBtn.hidden = true;
  $('#modal-actions').hidden = false; $('#modal-cancel').textContent = 'Close';
  $('#modal-cancel').onclick = () => { $('#modal').close(); saveBtn.hidden = false; saveBtn.textContent = 'Save'; };
  $('#modal-form').onsubmit = e => e.preventDefault();
  $('#modal').showModal();
}
window.openConverter = openConverter;
window.renderConv = () => { const inr = Number(UI.conv.amt || 0) * (TODAY_RATES[UI.conv.from] || 1); $('#conv-out').innerHTML = convOut(inr); };

// ---- lists ----
const isAdmin = () => !!DB?.me?.admin;
const byOf = d => d.createdBy || 'Varun';
const canTick = t => isAdmin() || [byOf(t), t.assignee].filter(Boolean).includes(ME);
const canEdit = (col, d) => isAdmin() || byOf(d) === ME || (col === 'todos' && d.assignee === ME) || (col === 'payments' && [d.from, d.to].includes(ME));
const canDel = (col, d) => isAdmin() || byOf(d) === ME || (col === 'payments' && [d.from, d.to].includes(ME));
const guard = (col, d, fn) => canEdit(col, d) ? fn() : toast(`Only ${byOf(d)} (who added it) or an admin can change this`, true);
const byTag = d => `<span class="by">by ${esc(byOf(d))}</span>`;
function listTodo() {
  const f = UI.todoFilter; const now = new Date();
  const list = C('todos').filter(t => f === 'all' || (f === 'open' && !t.done) || (f === 'mine' && !t.done && t.assignee === ME) || (f === 'done' && t.done))
    .sort((a, b) => (a.due || '9').localeCompare(b.due || '9'));
  return head('Shared with everyone', 'To-do', addBtn('addTodo()', 'Add')) + `
  <div class="filters">${seg('todoFilter', [['open', 'Open'], ['mine', 'Mine'], ['done', 'Done'], ['all', 'All']], f)}
  <a class="btn sm" href="/api/ics/all">${I.cal} Add all to Calendar</a></div>
  <div class="card flush">${list.map(t => {
    const overdue = t.due && !t.done && dueDate(t.due) < now; const ok = canTick(t); const by = [t.createdBy || 'Varun', t.assignee].filter((x, i, a) => x && a.indexOf(x) === i);
    return `<div class="li ${t.done ? 'done' : ''}"><input type="checkbox" class="check" aria-label="Done" ${t.done ? 'checked' : ''} ${ok ? '' : `disabled title="Only ${esc(by.join(' or '))} can tick this"`} onchange="toggle('todos','${t.id}','done',this.checked)">
      <div class="main tap" onclick="editTodo('${t.id}')"><div class="t">${esc(t.title)}</div>
      <div class="sub">${t.assignee ? av(t.assignee) + ' ' + esc(t.assignee) : 'Anyone'}${t.due ? ` · <span class="${overdue ? 'neg' : ''}">${overdue ? '⚠️ ' : ''}${fmtDue(t.due)}</span>` : ''} · <span class="muted">by ${esc(t.createdBy || 'Varun')}</span></div>
      ${t.notes ? `<div class="sub">${esc(t.notes)}</div>` : ''}</div>
      ${t.due && !t.done ? `<a class="icon-btn" href="/api/ics/${t.id}" title="Add to Calendar" aria-label="Add to Calendar">${I.cal}</a>` : ''}</div>`;
  }).join('') || '<div class="empty">Nothing here.</div>'}</div>
  <small class="muted">Anyone can add a to-do and assign it to anyone. Only the person it’s assigned to, or whoever added it, can tick it off. ${I.cal} adds a reminder to your phone’s Calendar.</small>`;
}
function listEssentials() {
  const list = [...C('essentials')].sort((a, b) => (a.id || '').localeCompare(b.id || '', undefined, { numeric: true }));
  const mineDone = list.filter(x => (x.packedBy || []).includes(ME)).length;
  const groups = [...ESSENTIAL_GROUPS.filter(g => list.some(x => (x.category || 'Essentials') === g))];
  const row = x => { const pk = x.packedBy || []; const me = pk.includes(ME);
    return `<div class="li ${me ? 'done' : ''}"><input type="checkbox" class="check" aria-label="I packed this" ${me ? 'checked' : ''} onchange="packEssential('${x.id}',this.checked)">
      <div class="main"><div class="t">${esc(x.title)}</div>${x.note ? `<div class="sub">${esc(x.note)}</div>` : ''}${pk.length ? `<div class="sub">${avs(pk)} ${pk.length}/${people().length} packed</div>` : ''}</div>
      ${canEdit('essentials', x) ? `<button class="icon-btn" onclick="editEssential('${x.id}')" aria-label="Edit">${I.edit}</button>` : ''}</div>`; };
  return head('Everyone should carry', 'Trip essentials', addBtn('addEssential()', 'Add')) + `
  <div class="card progress-card"><div class="row"><span class="spacer">You’ve packed <b>${mineDone}</b> of ${list.length}</span><b>${list.length ? Math.round(mineDone / list.length * 100) : 0}%</b></div><div class="bar"><i style="width:${list.length ? mineDone / list.length * 100 : 0}%"></i></div></div>
  <div class="grid two">${groups.map(g => { const items = list.filter(x => (x.category || 'Essentials') === g); const done = items.filter(x => (x.packedBy || []).includes(ME)).length;
    return `<div class="card flush"><div class="card-head group-h"><h3>${{ Clothing: '👕', Accessories: '🕶️', Essentials: '🧴', Documents: '🛂', Tech: '🔌', Other: '📦' }[g] || '📦'} ${esc(g)}</h3><span class="count-pill">${done}/${items.length}</span></div>${items.map(row).join('')}</div>`; }).join('') || '<div class="empty">Nothing yet.</div>'}</div>
  <small class="muted">Everyone sees this list and can add to it. Tick what <b>you</b> have packed; the avatars show who else has.</small>`;
}

// ---- tickets & documents (PDF / screenshots) ----
const KIND_ICON = { Flight: '✈️', Train: '🚆', Stay: '🛏️', Event: '🎉', Car: '🚗', ID: '🪪', Other: '📄' };
const fileUrl = f => `/api/files/${f.id}/raw`;
const kb = n => n > 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB';
function fileRow(f) {
  const thumb = f.mime === 'application/pdf' ? `<div class="thumb pdf">PDF</div>` : `<img class="thumb" src="${fileUrl(f)}" alt="" loading="lazy">`;
  return `<div class="li"><a href="${fileUrl(f)}" target="_blank" rel="noopener" class="thumb-link" aria-label="Open ${esc(f.title)}">${thumb}</a>
    <a class="main" href="${fileUrl(f)}" target="_blank" rel="noopener"><div class="t">${esc(f.title)}</div>
    <div class="sub">${av(f.owner)} ${esc(f.owner)} · ${fileDayText(f)} · ${kb(f.size)}${f.visibility === 'private' ? ` · <span class="tag">${I.lock} only me</span>` : ''}</div></a>
    ${canEdit('files', f) ? `<button class="icon-btn" onclick="editFile('${f.id}')" aria-label="Edit">${I.edit}</button>` : ''}</div>`;
}
const fileDates = f => f.dates?.length ? f.dates : (f.date ? [f.date] : []);
const TICKET_EXTRA_DAYS = ['2026-12-27'];   // travel day before the itinerary starts (Bangalore → Chennai)
const ticketDays = () => [...new Set([...TICKET_EXTRA_DAYS, ...sortedDays().map(d => d.date)])].sort();
function fileDayText(f) { const a = fileDates(f); return !a.length ? 'whole trip' : a.length > 2 ? `${a.length} days` : a.map(shortDate).join(' & '); }
function ticketsCard(date) {
  const list = C('files').filter(f => fileDates(f).includes(date));
  if (!list.length) return '';
  return `<div class="card"><div class="card-head"><h3>🎫 Tickets for today</h3><button class="btn sm" onclick="openUpload({date:'${date}'})">${I.plus} Upload</button></div>${list.map(fileRow).join('')}</div>`;
}
function listTickets() {
  const list = [...C('files')].sort((a, b) => (fileDates(a)[0] || '9').localeCompare(fileDates(b)[0] || '9') || a.title.localeCompare(b.title));
  const groups = FILE_KINDS.filter(k => list.some(f => f.kind === k));
  return head('Tickets & documents', 'Tickets', addBtn('openUpload()', 'Upload')) + (list.length
    ? `<div class="grid two">${groups.map(k => `<div class="card flush"><h3 class="group-h">${KIND_ICON[k]} ${esc(k)}</h3>${list.filter(f => f.kind === k).map(fileRow).join('')}</div>`).join('')}</div>
       <small class="muted">Tap a ticket to open it. On iPhone, use the share button there to save it to Files or Wallet.</small>`
    : `<div class="card empty-card"><div class="big">🎫</div><h3>All your tickets in one place</h3><p class="muted">Upload flight and train tickets, bookings or ID copies as a PDF or screenshot. Share with the group, or keep them just for you.</p><button class="btn primary" onclick="openUpload()">${I.plus} Upload a ticket</button></div>`);
}
// shrink big photos/screenshots so they fit (max 2400px, JPEG) – keeps text readable
async function shrinkImage(file) {
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); });
  const scale = Math.min(1, 2400 / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * scale); c.height = Math.round(img.naturalHeight * scale);
  const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(img, 0, 0, c.width, c.height);
  URL.revokeObjectURL(img.src);
  for (const q of [0.85, 0.75, 0.6]) { const b = await new Promise(r => c.toBlob(r, 'image/jpeg', q)); if (b && b.size <= MAX_FILE) return new File([b], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }); }
  throw new Error('Image is too big even after compressing');
}
function openUpload(pre = {}) {
  $('#modal-title').textContent = 'Upload a ticket';
  $('#modal-body').innerHTML = `
    <label class="field" data-field="file"><span>PDF or screenshot *</span>
      <label class="drop"><input type="file" name="file" accept="application/pdf,image/*"><span data-file-label>${I.plus} Choose a file</span></label>
      <small class="hint">PDF up to 1.8 MB. Photos & screenshots are shrunk automatically.</small><div class="ferr" data-err="file"></div></label>
    <label class="field" data-field="title"><span>Name *</span><input name="title" maxlength="80" placeholder="e.g. Chennai → Colombo flight" value="${esc(pre.title || '')}"><div class="ferr" data-err="title"></div></label>
    <div class="fields-1"><label class="field"><span>Type</span><select name="kind">${FILE_KINDS.map(k => `<option ${k === (pre.kind || 'Flight') ? 'selected' : ''}>${k}</option>`).join('')}</select></label>
      <div class="field"><span>Days <small class="muted">(pick any, or none = whole trip)</small></span><div class="chips" data-days>${ticketDays().map(d => `<label class="chip-pick"><input type="checkbox" name="dates" value="${d}" ${(pre.dates || (pre.date ? [pre.date] : [])).includes(d) ? 'checked' : ''}><span>${dateLabel(d)}</span></label>`).join('')}</div></div></div>
    <label class="field"><span>Who can see it</span><select name="visibility"><option value="group">Everyone in the group</option><option value="private">Only me</option></select></label>
    <div class="ferr" data-err="_"></div>`;
  const m = $('#modal'), saveBtn = $('#modal-save');
  $('#modal-actions').hidden = false; saveBtn.hidden = false; saveBtn.disabled = false; saveBtn.textContent = 'Upload'; $('#modal-delete').hidden = true;
  $('#modal-cancel').textContent = 'Cancel'; $('#modal-cancel').onclick = () => { m.close(); saveBtn.textContent = 'Save'; };
  $('#modal-body').onclick = null;
  const fileIn = $('#modal-body input[name=file]');
  fileIn.onchange = () => { const f = fileIn.files[0]; $('[data-file-label]').textContent = f ? `${f.name} · ${kb(f.size)}` : 'Choose a file';
    const t = $('#modal-body input[name=title]'); if (f && !t.value) t.value = f.name.replace(/\.\w+$/, '').replace(/[_-]+/g, ' ').slice(0, 80); };
  $('#modal-form').onsubmit = async e => {
    e.preventDefault(); const form = e.target; let f = fileIn.files[0]; const errors = {};
    if (!f) errors.file = 'Choose a PDF or screenshot';
    const metaDoc = { title: form.title.value.trim(), kind: form.kind.value, dates: [...form.querySelectorAll('input[name=dates]:checked')].map(x => x.value), date: (form.querySelector('input[name=dates]:checked') || {}).value || '', visibility: form.visibility.value };
    if (!metaDoc.title) errors.title = 'Give it a name';
    if (Object.keys(errors).length) return showErrors(errors);
    saveBtn.disabled = true; saveBtn.textContent = 'Uploading…';
    try {
      if (f.type.startsWith('image/') && (f.size > 900_000 || !['image/jpeg', 'image/png', 'image/webp'].includes(f.type))) f = await shrinkImage(f);
      if (f.size > MAX_FILE) throw Object.assign(new Error('PDF is too big (max 1.8 MB) – upload a screenshot instead'), { fields: { file: 'Too big (max 1.8 MB) – try a screenshot' } });
      const fd = new FormData(); fd.append('file', f); fd.append('meta', JSON.stringify(metaDoc));
      const r = await fetch('/api/files', { method: 'POST', body: fd, headers: AUTH.on ? {} : { 'X-User': ME || 'unknown' } });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw Object.assign(new Error(d.error || 'Upload failed'), { fields: d.fields });
      m.close(); saveBtn.textContent = 'Save'; await refresh(); toast(metaDoc.visibility === 'private' ? 'Uploaded · only you can see it' : 'Uploaded · shared with the group');
    } catch (err) { showErrors(err.fields || { _: err.message }); toast(err.message, true); }
    finally { saveBtn.disabled = false; if (m.open) saveBtn.textContent = 'Upload'; }
  };
  m.showModal();
}
window.openUpload = openUpload;

const STARTER = [['T-shirts', 6, 'Clothes'], ['Shirts', 3, 'Clothes'], ['Shorts', 4, 'Clothes'], ['Pants', 2, 'Clothes'], ['Swimwear', 2, 'Clothes'], ['Innerwear', 9, 'Clothes'], ['Socks', 6, 'Clothes'], ['Sleepwear', 2, 'Clothes'],
  ['Sneakers', 1, 'Shoes'], ['Flip-flops', 1, 'Shoes'], ['Sunglasses', 1, 'Accessories'], ['Cap', 1, 'Accessories'], ['Toiletry kit', 1, 'Personal'], ['Sunscreen', 1, 'Personal'], ['Perfume', 1, 'Personal'],
  ['Phone charger', 1, 'Tech'], ['Power bank', 1, 'Tech'], ['Travel adapter', 1, 'Tech'], ['Medicines', 1, 'Personal']];
const packKey = x => `${(x.category || 'Other').toLowerCase()}|${x.item.trim().toLowerCase()}`;
function packingDupes() { const g = {}; C('packing').forEach(x => (g[packKey(x)] ||= []).push(x)); return Object.values(g).filter(a => a.length > 1); }
function listPacking() {
  const list = C('packing'); const groups = [...new Set(list.map(x => x.category || 'Other'))];
  const tq = list.reduce((a, x) => a + x.qty, 0), tp = list.reduce((a, x) => a + Math.min(x.packed, x.qty), 0);
  const dupes = packingDupes();
  return head(`${I.lock} Only you can see this`, 'My packing', addBtn('addPacking()', 'Add')) + (list.length ? `
  ${dupes.length ? `<div class="card warn-card"><div class="row wrap"><span class="spacer">⚠️ ${dupes.length} item${dupes.length === 1 ? ' is' : 's are'} listed twice (e.g. ${esc(dupes[0][0].item)}).</span><button class="btn sm primary" onclick="mergePacking()">Merge duplicates</button></div></div>` : ''}
  <div class="card progress-card"><div class="row"><span class="spacer"><b>${tp}</b> of ${tq} things packed</span><b>${tq ? Math.round(tp / tq * 100) : 0}%</b></div><div class="bar"><i style="width:${tq ? tp / tq * 100 : 0}%"></i></div>
    <p class="muted small" style="margin-top:8px">You decide the numbers: tap <b>need&nbsp;✏️</b> to change how many you’re taking, or just keep tapping <b>+</b> to pack more.</p>
    <div class="row wrap" style="margin-top:6px"><button class="btn sm" onclick="repack()">${I.refresh} Unpacked – reset counts</button></div></div>
  <div class="grid two">${groups.map(g => `<div class="card flush"><h3 class="group-h">${esc(g)}</h3>${list.filter(x => (x.category || 'Other') === g).sort((a, b) => a.item.localeCompare(b.item)).map(x => {
    const full = x.packed >= x.qty;
    return `<div class="li ${full ? 'done' : ''}"><div class="main"><div class="t tap" onclick="editPacking('${x.id}')">${esc(x.item)}</div>
      <div class="sub">${full ? '✓ all packed' : `${x.qty - x.packed} still to pack`} · <button class="linkish" onclick="editPacking('${x.id}')">need ${x.qty} ✏️</button></div></div>
      <div class="stepper"><button onclick="stepPack('${x.id}',-1)" aria-label="One less" ${x.packed <= 0 ? 'disabled' : ''}>${I.minus}</button><span class="${full ? 'pos' : ''}">${x.packed}/${x.qty}</span><button onclick="stepPack('${x.id}',1)" aria-label="One more" ${x.packed >= 99 ? 'disabled' : ''}>${I.plus}</button></div></div>`;
  }).join('')}</div>`).join('')}</div>` : `<div class="card empty-card"><div class="big">🧳</div><h3>Your private packing list</h3><p class="muted">Track how many of each thing you’ve packed – handy when you unpack and repack at every stay. The ready list uses suggested amounts you can change.</p>
    <div class="row wrap" style="justify-content:center"><button class="btn primary" id="starter-btn" onclick="starterPacking()">Start with a ready list</button><button class="btn" onclick="addPacking()">${I.plus} Add my own</button></div></div>`);
}
function outfitRow(o) {
  return `<div class="li ${o.packed ? 'done' : ''}"><input type="checkbox" class="check" aria-label="Packed" title="Packed" ${o.packed ? 'checked' : ''} onchange="toggle('outfits','${o.id}','packed',this.checked)">
    <div class="main tap" onclick="editOutfit('${o.id}')"><div class="t">${o.part ? `<span class="tag accent">${esc(o.part)}</span> ` : ''}${esc(o.activity || 'Outfit')}</div>
    <div class="sub">${o.outfit ? '👕 ' + esc(o.outfit) : '<span class="muted">Tap to add what you’ll wear</span>'}</div></div>
    <span class="count-pill">${o.count}×</span></div>`;
}
function listOutfits() {
  const list = C('outfits'); const days = sortedDays(); const total = list.reduce((a, o) => a + (o.date ? o.count : 0), 0);
  const groups = [...days.map(d => ({ key: d.date, label: `${emo(d.town)} ${dateLabel(d.date)} · ${d.town}` })), { key: '', label: '📝 General notes' }];
  return head(`${I.lock} Only you can see this`, 'My outfits', addBtn('addOutfit()', 'Add')) + `
  <div class="card progress-card"><div class="row"><span class="spacer"><b>${total}</b> outfits planned across the trip</span><b>${list.filter(o => o.packed).length}/${list.length} packed</b></div></div>
  <div class="grid two">${groups.map(g => { const items = list.filter(o => (o.date || '') === g.key); if (!items.length && g.key === '') return '';
    const n = items.reduce((a, o) => a + o.count, 0);
    return `<div class="card flush"><div class="card-head group-h"><h3>${esc(g.label)}</h3>${g.key ? `<span class="count-pill">${n} outfit${n === 1 ? '' : 's'}</span>` : ''}</div>
      ${items.map(outfitRow).join('') || '<div class="empty">Nothing planned</div>'}
      <button class="btn sm ghost" onclick="addOutfit('${g.key}')">${I.plus} Add</button></div>`; }).join('')}</div>`;
}

// order inside a day: breakfast, lunch, dinner, dessert, then everything else; "Option 1/2/3" keeps its number order
const mealRank = f => { const t = `${f.notes || ''} ${f.mustTry || ''}`.toLowerCase();
  if (/breakfast|brunch/.test(t)) return 0; if (/lunch/.test(t)) return 1; if (/dinner/.test(t)) return 2; if (/dessert|ice ?cream|gelato|sweet/.test(t)) return 3; return 4; };
const optionNo = f => Number((String(f.notes || '').match(/option\s*(\d+)/i) || [])[1] || 0);
const foodSort = (a, b) => mealRank(a) - mealRank(b) || optionNo(a) - optionNo(b) || a.name.localeCompare(b.name);
function foodRow(f) {
  const link = safeUrl(f.link) || mapsUrl(f.name + ' ' + f.town);
  return `<div class="li ${f.tried ? 'done' : ''}"><input type="checkbox" class="check" aria-label="We went" title="We went" ${f.tried ? 'checked' : ''} onchange="toggle('food','${f.id}','tried',this.checked)">
    <div class="main"><div class="t">${esc(f.name)}</div>${f.mustTry ? `<div class="sub must">${I.star} ${esc(f.mustTry)}</div>` : ''}${f.notes ? `<div class="sub">${esc(f.notes)}</div>` : ''}
    <div class="row wrap" style="gap:10px"><a class="maplink" href="${esc(link)}" target="_blank" rel="noopener">${I.pin} Open in Maps</a>${byTag(f)}</div></div>
    ${canEdit('food', f) ? `<button class="icon-btn" onclick="editFood('${f.id}')" aria-label="Edit">${I.edit}</button>` : ''}</div>`;
}

// ---- breakdown sheet: tap a category or place in Money ----
function breakdown(kind, key) {
  const match = e => (kind === 'cat' ? (e.category || 'Other') : (e.town || 'Other')) === key;
  const items = C('expenses').filter(match).map(e => ({ e, inr: Number(e.amount) * rateOf(e) })).sort((a, b) => b.inr - a.inr);
  const m = money(match); const total = m.total || 1;
  const icon = kind === 'cat' ? (CAT[key] || '🧾') : emo(key);
  const shares = people().map(p => [p, m.share[p]]).filter(([, v]) => v > 0.5).sort((a, b) => b[1] - a[1]);
  $('#modal-title').innerHTML = `${icon} ${esc(key)} <span class="muted" style="font-family:var(--font);font-size:1rem">· ${fmt(m.total)}</span>`;
  $('#modal-body').innerHTML = `
    <div class="bd-sec">${items.length} expense${items.length === 1 ? '' : 's'}</div>
    ${items.map(({ e, inr }) => { const pay = payersOf(e); return `<button class="bd-item" onclick="document.getElementById('modal').close();editExpense('${e.id}')">
      <div class="row"><span class="spacer t">${kind === 'town' ? (CAT[e.category] || '🧾') + ' ' : ''}${esc(e.description)}</span><b>${fmt(inr)}</b></div>
      <div class="bar"><i style="width:${(inr / total * 100).toFixed(1)}%"></i></div>
      <div class="sub">${pay.length > 1 ? avs(pay.map(x => x.p)) + ' paid' : `${av(pay[0].p)} ${esc(pay[0].p)} paid`} · split ${(e.split || []).length === people().length ? 'all ' + people().length : esc((e.split || []).join(', '))} · ${Math.round(inr / total * 100)}%${e.currency !== 'INR' ? ` · ${fmtIn(e.amount, e.currency)}` : ''}</div></button>`; }).join('') || '<div class="empty">Nothing here.</div>'}
    <div class="bd-sec">Each person’s share</div>
    ${shares.map(([p, v]) => `<div class="li">${av(p)}<div class="main"><div class="t">${esc(p)}${p === ME ? ' <span class="tag primary">you</span>' : ''}</div><div class="bar"><i style="width:${(v / Math.max(...shares.map(x => x[1])) * 100).toFixed(1)}%"></i></div></div><div class="amt">${fmt(v)}</div></div>`).join('')}`;
  $('#modal-delete').hidden = true; $('#modal-save').hidden = true; $('#modal-cancel').textContent = 'Close';
  $('#modal-cancel').onclick = () => { $('#modal').close(); $('#modal-cancel').textContent = 'Cancel'; };
  $('#modal-body').onclick = null; $('#modal-form').onsubmit = e => e.preventDefault();
  $('#modal').showModal();
}
window.breakdown = breakdown;

// ================= actions =================
const find = (col, id) => C(col).find(x => x.id === id);
const form = (title, col, fieldsFn, doc, canDelete = true) => openForm({ title, col, fields: fieldsFn(), doc, onDelete: doc?.id && canDelete && canDel(col, doc) ? () => del(col, doc.id) : null });
Object.assign(window, {
  UI, render,
  goDay(id) { UI.day = id; location.hash = '#days'; },
  toggle(col, id, key, val) { save(col, { ...find(col, id), [key]: val }); },
  setSmart(v) { UI.smart = v; ls.set('trip-smart', v ? 'on' : 'off'); render(); },
  editDay: id => guard('days', find('days', id), () => form('Edit day', 'days', F.day, find('days', id), false)),
  addEvent: dayId => form('Add stop', 'events', F.event, { dayId, order: C('events').filter(e => e.dayId === dayId).length }),
  editEvent: id => guard('events', find('events', id), () => form('Edit stop', 'events', F.event, find('events', id))),
  addStay: () => form('Add stay', 'stays', F.stay, { nights: 1 }),
  editStay: id => guard('stays', find('stays', id), () => form('Edit stay', 'stays', F.stay, find('stays', id))),
  addFood: (town, date) => form('Add a must-try place', 'food', F.food, { town: town || '', date: date || '' }),
  editFood: id => guard('food', find('food', id), () => form('Edit restaurant', 'food', F.food, find('food', id))),
  addPlace: () => { const t = UI.eatTown && sortedDays().find(d => d.town === UI.eatTown); form('Add an idea to your trip', 'events', F.idea, { dayId: (t || sortedDays()[0]).id, order: 50 }, false); },
  editPlace: id => guard('places', find('places', id), () => form('Edit', 'places', F.place, find('places', id))),
  addExpense: (pre = {}) => form('Add expense', 'expenses', F.expense, { town: UI.moneyTown, currency: 'LKR', date: todayISO(), category: 'Food', paidBy: ME, method: '', ...pre }),

  editExpense: id => guard('expenses', find('expenses', id), () => form('Edit expense', 'expenses', F.expense, find('expenses', id))),
  recordPayment: (from, to, amtINR) => form('Record a payment', 'payments', F.payment, { from: from || ME || people()[0], to: to || people().find(p => p !== (from || ME)), amount: amtINR || '', currency: 'INR', date: todayISO() }),
  editPayment: id => guard('payments', find('payments', id), () => form('Edit payment', 'payments', F.payment, find('payments', id))),
  addTodo: () => form('Add to-do', 'todos', F.todo, { assignee: '' }),
  editTodo: id => { const t = find('todos', id); if (!canTick(t)) return toast(`Only ${[byOf(t), t.assignee].filter(Boolean).join(' or ')} or an admin can change this to-do`, true);
    form('Edit to-do', 'todos', () => [...F.todo(), { k: 'done', label: 'Done', type: 'check' }], t); },
  addEssential: () => form('Add essential', 'essentials', F.essential, { packedBy: [], category: 'Essentials' }),
  editEssential: id => guard('essentials', find('essentials', id), () => form('Edit essential', 'essentials', F.essential, find('essentials', id))),
  packEssential(id, on) { const x = find('essentials', id); const s = new Set(x.packedBy || []); on ? s.add(ME) : s.delete(ME); save('essentials', { ...x, packedBy: [...s] }); },
  editFile: id => guard('files', find('files', id), () => form('Edit ticket', 'files', F.file, (x => ({ ...x, date: fileDates(x)[0] || '' }))(find('files', id)))),
  addPacking: () => form('Add to my packing', 'packing', F.packing, { qty: 1, packed: 0, category: 'Clothes' }),
  editPacking: id => form('Edit item', 'packing', F.packing, find('packing', id)),
  stepPack(id, d) { const x = find('packing', id); const packed = Math.max(0, Math.min(99, x.packed + d));
    save('packing', { ...x, packed, qty: Math.max(x.qty, packed) }); }, // packing one more than planned just raises "need"
  async repack() { if (!confirm('Set every item back to 0 packed?')) return; for (const x of C('packing')) if (x.packed) await call('PUT', `/api/packing/${x.id}`, { ...x, packed: 0 }); refresh(); toast('Counts reset – happy repacking'); },
  async starterPacking() {
    if (UI._starting) return; UI._starting = true; const btn = $('#starter-btn'); if (btn) { btn.disabled = true; btn.textContent = 'Adding…'; }
    try { const have = new Set(C('packing').map(packKey));
      for (const [item, qty, category] of STARTER) if (!have.has(packKey({ item, category }))) await call('POST', '/api/packing', { item, qty, packed: 0, category });
      await refresh(); toast('Ready list added – these are suggestions, change the numbers to suit you');
    } finally { UI._starting = false; } },
  async mergePacking() {
    for (const grp of packingDupes()) {
      const [keep, ...rest] = grp; const qty = Math.max(...grp.map(x => x.qty)); const packed = Math.min(99, Math.max(...grp.map(x => x.packed)));
      await call('PUT', `/api/packing/${keep.id}`, { ...keep, qty: Math.max(qty, packed), packed });
      for (const x of rest) await call('DELETE', `/api/packing/${x.id}`);
    }
    await refresh(); toast('Duplicates merged');
  },
  addOutfit: date => form('Add outfit', 'outfits', F.outfit, { date: date || '', count: 1, part: '' }),
  editOutfit: id => form('Edit outfit', 'outfits', F.outfit, find('outfits', id)),
});

// ---- admin activity log ----
const ACT_ICON = { added: '➕', edited: '✏️', deleted: '🗑️', ticked: '✅', completed: '✅', reopened: '↩️', uploaded: '📎', 'signed in': '🔑', 'opened the app': '👀', 'changed exchange rates': '💱' };
const whenStr = t => { const d = new Date(t); const today = new Date().toDateString() === d.toDateString();
  return d.toLocaleString('en-GB', today ? { hour: 'numeric', minute: '2-digit' } : { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }); };
async function loadActivity() {
  const box = $('#act-list'); if (!box) return;
  try {
    const rows = await call('GET', '/api/activity/log?limit=200' + (UI.actPerson ? '&person=' + encodeURIComponent(UI.actPerson) : ''));
    let lastDay = '';
    box.innerHTML = rows.map(r => { const day = new Date(r.at).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' });
      const sep = day !== lastDay ? `<div class="act-day">${day}</div>` : ''; lastDay = day;
      return `${sep}<div class="li">${people().includes(r.who) ? av(r.who) : '<span class="av any">?</span>'}<div class="main"><div class="t">${ACT_ICON[r.action] || '•'} <b>${esc(r.who)}</b> ${esc(r.action)}${r.section ? ' ' + esc(r.section) : ''}</div>
        ${r.label ? `<div class="sub">${r.label === 'private item' ? `${I.lock} private item` : '“' + esc(r.label) + '”'}</div>` : ''}</div><small class="muted act-time">${whenStr(r.at)}</small></div>`; }).join('')
      || '<div class="empty">No activity yet.</div>';
  } catch (e) { box.innerHTML = `<div class="empty">Couldn’t load: ${esc(e.message)}</div>`; }
}

// ================= weather & sun (per day) =================
const WX = { data: {}, at: 0 };
try { const c = JSON.parse(ls.get('trip-weather') || 'null'); if (c?.data) { WX.data = c.data; WX.at = c.at || 0; } } catch {}
const hm = dt => dt.toLocaleTimeString('en-GB', { timeZone: 'Asia/Colombo', hour: '2-digit', minute: '2-digit', hour12: false });
function weatherHTML(d) {
  const g = TOWN_GEO[d.town]; if (!g) return '';
  const w = WX.data?.[d.town]?.[d.date], typ = TYPICAL[d.town], sun = sunTimes(d.date, g[0], g[1]);
  let main = '';
  if (w) { const [ic, lab] = wmo(w.code); main = `<span class="wx-ic">${ic}</span><div><b>${w.max}° <small>/ ${w.min}°</small></b><small>${lab}${w.pop != null ? ` · ${w.pop}% chance of rain` : ''}</small></div>`; }
  else if (typ) main = `<span class="wx-ic">🌡️</span><div><b>~${typ[0]}° <small>/ ${typ[1]}°</small></b><small>Typical late-December weather</small></div>`;
  return `<div class="wx"><div class="wx-l">${main}</div>${sun ? `<div class="wx-sun"><span>🌅 Sunrise <b>${hm(sun.rise)}</b></span><span>🌇 Sunset <b>${hm(sun.set)}</b></span></div>` : ''}</div>`;
}
async function loadWeather() {
  const towns = [...new Set(sortedDays().map(d => d.town).filter(t => TOWN_GEO[t]))]; if (!towns.length) return;
  if (Date.now() - WX.at < 3 * 3600e3 && towns.every(t => WX.data[t])) return;
  try {
    const lat = towns.map(t => TOWN_GEO[t][0]).join(','), lon = towns.map(t => TOWN_GEO[t][1]).join(',');
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=Asia%2FColombo&forecast_days=16`);
    if (!r.ok) return; let j = await r.json(); if (!Array.isArray(j)) j = [j];
    towns.forEach((t, i) => { const d = j[i]?.daily; if (!d) return;
      WX.data[t] = Object.fromEntries(d.time.map((dt, k) => [dt, { code: d.weather_code[k], max: Math.round(d.temperature_2m_max[k]), min: Math.round(d.temperature_2m_min[k]), pop: d.precipitation_probability_max[k] }])); });
    WX.at = Date.now(); ls.set('trip-weather', JSON.stringify({ at: WX.at, data: WX.data }));
    if (UI.tab === 'days' && !$('#modal').open) render();
  } catch {}
}
window.__wx = WX;

// ================= trip map (Leaflet is loaded only when you open the map) =================
const MAPS = { map: null, tiles: null, group: null, markers: {}, filter: 'all', view: null, viewFilter: null, gen: 0, loading: null };
const DAY_COLORS = ['#ff9d3d', '#ff6a55', '#e8456f', '#c2417a', '#e09b00', '#ff7a45', '#d63a6a', '#9b4dca', '#ff8a5c'];
const MAP_SKIP = /\bdrive\b|^(leave|leaving|travel to|arrive|wake up|land in|straight to)\b|check[ -]?(in|out)/i;
const tidy = t => String(t || '').replace(/^option \d+\s*·\s*/i, '');
const TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';   // free OpenStreetMap tiles (night mode darkens them with CSS)
function navUrl(p) {
  const q = String(p.q || '');
  if (/^https?:\/\//i.test(q)) return q;
  if (/^\s*-?\d+\.\d+\s*,\s*-?\d+\.\d+\s*$/.test(q)) return 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(q.replace(/\s/g, ''));
  return 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(q + ', Sri Lanka');
}
function mapData() {
  const days = sortedDays(), pins = [], stays = [];
  days.forEach((d, di) => {
    const groups = new Map();
    for (const e of C('events').filter(x => x.dayId === d.id).sort((a, b) => (a.order ?? 0) - (b.order ?? 0))) {
      const q = (e.map || '').trim(); if (!q) continue; const k = q.toLowerCase();
      if (!groups.has(k)) groups.set(k, []); groups.get(k).push(e);
    }
    let n = 0;
    for (const [k, g] of groups) {
      const live = g.filter(e => !MAP_SKIP.test(tidy(e.title))); if (!live.length) continue;   // skip drives, arrivals, check-ins
      const q = g[0].map.trim(), first = (q.split(/[\s,]+/)[0] || '').toLowerCase();
      const named = live.find(e => first && e.title.toLowerCase().includes(first)) || live[0];
      let geo = geoFromText(q) || PLACE_GEO[k]; const approx = !geo;
      if (!geo) { const t = TOWN_GEO[d.town] || [7.8, 80.7], a = (n + 1) * 2.1; geo = [t[0] + .006 * Math.sin(a), t[1] + .006 * Math.cos(a)]; }
      pins.push({ di, day: di + 1, dayId: d.id, n: ++n, title: tidy(named.title).replace(/\s*·\s*optional$/i, ''), time: named.time || '', q, lat: geo[0], lng: geo[1], approx, optional: live.every(e => e.optional) });
    }
  });
  for (const s of C('stays')) {
    const exact = geoFromText(s.map), geo = exact || TOWN_GEO[s.town]; if (!geo) continue;
    stays.push({ id: s.id, di: days.findIndex(d => d.date === s.checkIn), nights: Number(s.nights) || 1, title: s.name, town: s.town, q: safeUrl(s.map) || `${s.name}, ${s.town}`, lat: geo[0], lng: geo[1], approx: !exact });
  }
  return { days, pins, stays };
}
const stayFor = (stays, di) => stays.find(s => s.di >= 0 && s.di <= di && di < s.di + s.nights);
const staysForDay = (stays, di) => [stayFor(stays, di - 1), stayFor(stays, di)].filter((s, i, a) => s && a.indexOf(s) === i);
function routePts(data, di) {
  const pts = [], prev = stayFor(data.stays, di - 1), tonight = stayFor(data.stays, di);
  if (prev) pts.push([prev.lat, prev.lng]);
  data.pins.filter(p => p.di === di).forEach(p => pts.push([p.lat, p.lng]));
  if (tonight) pts.push([tonight.lat, tonight.lng]);
  return pts.filter((p, i) => !i || p[0] !== pts[i - 1][0] || p[1] !== pts[i - 1][1]);
}
function loadLeaflet() {
  if (window.L) return Promise.resolve();
  if (MAPS.loading) return MAPS.loading;
  const css = new Promise((res, rej) => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '/vendor/leaflet/leaflet.css'; l.onload = res; l.onerror = rej; document.head.appendChild(l); });
  const js = new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = '/vendor/leaflet/leaflet.js'; sc.onload = res; sc.onerror = rej; document.head.appendChild(sc); });
  return (MAPS.loading = Promise.all([css, js]).catch(er => { MAPS.loading = null; throw er; }));
}
// follow the roads (free OSRM service) – saved after the first time; dashed straight lines are the fallback
async function osrmRoute(pts) {
  const key = 'osrm:' + pts.map(p => p.map(v => v.toFixed(4)).join(',')).join(';'), hit = ls.get(key);
  if (hit) { try { return [JSON.parse(hit), true]; } catch {} }
  const r = await fetch(`https://router.project-osrm.org/route/v1/driving/${pts.map(p => p[1] + ',' + p[0]).join(';')}?overview=simplified&geometries=geojson`);
  if (!r.ok) throw new Error('route'); const j = await r.json(); if (j.code !== 'Ok') throw new Error('route');
  const line = j.routes[0].geometry.coordinates.map(c => [c[1], c[0]]); ls.set(key, JSON.stringify(line)); return [line, false];
}
async function upgradeRoutes(jobs, gen) {
  for (const j of jobs) {
    if (gen !== MAPS.gen || !MAPS.map) return;
    let cached = true;
    try { const [road, c] = await osrmRoute(j.pts); cached = c; if (gen !== MAPS.gen || !MAPS.map) return; j.line.setLatLngs(road); j.line.setStyle({ dashArray: null, opacity: .9 }); } catch {}
    if (!cached) await new Promise(r => setTimeout(r, 350));
  }
}
const pinIcon = (p, color) => L.divIcon({ className: 'pin-wrap', html: `<div class="pin ${p.approx ? 'approx' : ''}" style="--c:${color}"><b>${p.n}</b></div>`, iconSize: [30, 30], iconAnchor: [15, 15], popupAnchor: [0, -14] });
const stayIcon = () => L.divIcon({ className: 'pin-wrap', html: '<div class="pin stay">🛏️</div>', iconSize: [32, 32], iconAnchor: [16, 16], popupAnchor: [0, -14] });
const popupHTML = (title, sub, nav, extra = '') => `<div class="mp"><b>${esc(title)}</b><small>${esc(sub)}</small><a href="${esc(nav)}" target="_blank" rel="noopener">Navigate →</a>${extra}</div>`;
function drawMap(fit) {
  if (!MAPS.map) return;
  const data = mapData(), f = MAPS.filter, gen = ++MAPS.gen, show = di => f === 'all' || +f === di; MAPS.group.clearLayers(); MAPS.markers = {};
  const pts = [], jobs = [];
  data.days.forEach((d, di) => { if (!show(di)) return; const rp = routePts(data, di); if (rp.length < 2) return;
    const line = L.polyline(rp, { color: DAY_COLORS[di % DAY_COLORS.length], weight: 4, opacity: .8, dashArray: '6 9', lineCap: 'round' }).addTo(MAPS.group); jobs.push({ pts: rp, line }); });
  data.pins.filter(p => show(p.di)).forEach(p => {
    const m = L.marker([p.lat, p.lng], { icon: pinIcon(p, DAY_COLORS[p.di % DAY_COLORS.length]), zIndexOffset: 500 }).addTo(MAPS.group)
      .bindPopup(popupHTML(p.title, `Day ${p.day}${p.time ? ' · ' + p.time : ''}${p.approx ? ' · approx. location' : ''}`, navUrl(p), `<a href="#days" onclick="goDay('${p.dayId}')">Open day</a>`));
    MAPS.markers[p.dayId + ':' + p.n] = m; pts.push([p.lat, p.lng]); });
  data.stays.filter(s => f === 'all' || staysForDay(data.stays, +f).includes(s)).forEach(s => {
    L.marker([s.lat, s.lng], { icon: stayIcon() }).addTo(MAPS.group).bindPopup(popupHTML(s.title, `${s.town} · ${s.nights} night${s.nights > 1 ? 's' : ''}${s.approx ? ' · approx. location' : ''}`, navUrl(s))); pts.push([s.lat, s.lng]); });
  if (fit && pts.length) { if (pts.length === 1) MAPS.map.setView(pts[0], 13); else MAPS.map.fitBounds(L.latLngBounds(pts), { padding: [36, 36], maxZoom: 14 }); }
  upgradeRoutes(jobs, gen);
}
async function initMap() {
  const el = $('#trip-map'); if (!el) return;
  try { await loadLeaflet(); } catch { el.innerHTML = '<div class="map-fail">Couldn’t load the map. The list below still works.</div>'; return; }
  if ($('#trip-map') !== el || MAPS.map) return;   // you left the tab (or it's already drawn)
  MAPS.map = L.map(el, { scrollWheelZoom: false }).setView([7.6, 80.7], 7);
  MAPS.tiles = L.tileLayer(TILES, { maxZoom: 19, crossOrigin: true, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }).addTo(MAPS.map);
  let warned = false; MAPS.tiles.on('tileerror', () => { if (!warned) { warned = true; const n = $('#map-note'); if (n) n.hidden = false; } });
  MAPS.group = L.layerGroup().addTo(MAPS.map);
  const keep = MAPS.view && MAPS.viewFilter === MAPS.filter; drawMap(!keep);
  if (keep) MAPS.map.setView(MAPS.view.c, MAPS.view.z);
  setTimeout(() => MAPS.map?.invalidateSize(), 150);
}
function mapChipsHTML(days) {
  const chip = (v, em, a, b) => `<button class="mchip ${String(MAPS.filter) === String(v) ? 'on' : ''}" onclick="setMapFilter('${v}')"><span class="em">${em}</span><div><b>${a}</b><small>${b}</small></div></button>`;
  return chip('all', '🗺️', 'All days', `${days.length} days`) + days.map((d, i) => chip(i, emo(d.town), `Day ${i + 1}`, shortDate(d.date))).join('');
}
function mapListHTML() {
  const data = mapData(), f = MAPS.filter, { days, pins, stays } = data;
  const rows = days.map((d, di) => { if (!(f === 'all' || +f === di)) return ''; const ps = pins.filter(p => p.di === di); if (!ps.length) return '';
    return `<div class="card flush"><div class="card-head group-h"><h3>${emo(d.town)} Day ${di + 1} · ${esc(d.title)}</h3><button class="btn sm ghost" onclick="goDay('${d.id}')">Open ${I.chev}</button></div>
      ${ps.map(p => `<div class="li pin-row"><span class="pnum" style="--c:${DAY_COLORS[di % DAY_COLORS.length]}">${p.n}</span>
        <button class="main rowbtn" onclick="mapFocus('${p.dayId}:${p.n}')"><div class="t">${esc(p.title)}${p.optional ? ' <span class="tag">optional</span>' : ''}</div><div class="sub">${esc(p.time)}${p.approx ? (p.time ? ' · ' : '') + 'approx. location' : ''}</div></button>
        <a class="btn sm" href="${esc(navUrl(p))}" target="_blank" rel="noopener">${I.pin} Navigate</a></div>`).join('')}</div>`; }).join('');
  const st = stays.filter(s => f === 'all' || staysForDay(stays, +f).includes(s));
  return `<div class="grid two">${rows}</div>${st.length ? `<div class="card flush"><div class="card-head group-h"><h3>🛏️ Where we sleep</h3></div>${st.map(s => `<div class="li pin-row"><span class="pnum stay">🛏️</span>
    <div class="main"><div class="t">${esc(s.title)}</div><div class="sub">${esc(s.town)} · ${s.nights} night${s.nights > 1 ? 's' : ''}${s.approx ? ' · approx. location' : ''}</div></div><a class="btn sm" href="${esc(navUrl(s))}" target="_blank" rel="noopener">${I.pin} Navigate</a></div>`).join('')}</div>` : ''}`;
}
function exploreMap(sg) {
  const { days } = mapData(); setTimeout(initMap);
  return head('Eat & explore', 'Trip map', '') + `<div class="filters">${sg}</div>
    <div class="map-chips" id="map-chips">${mapChipsHTML(days)}</div>
    <div class="map-card"><div id="trip-map" class="trip-map" role="application" aria-label="Trip map"></div><div class="map-note" id="map-note" hidden>📶 Map tiles need signal – the pins and the list below still work offline.</div></div>
    <div id="map-list">${mapListHTML()}</div>
    <small class="muted">Routes follow the roads when you're online (dashed lines otherwise). Pins marked “approx.” sit near the town – put an exact place or a Google Maps link in a stop’s “Place for Google Maps” to pin it precisely.</small>`;
}
Object.assign(window, {
  setMapFilter(v) { MAPS.filter = v; MAPS.view = null; const { days } = mapData(); $('#map-chips').innerHTML = mapChipsHTML(days); $('#map-list').innerHTML = mapListHTML(); drawMap(true); },
  mapFocus(key) { const m = MAPS.markers[key]; if (!m || !MAPS.map) return; $('#trip-map')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); MAPS.map.flyTo(m.getLatLng(), Math.max(MAPS.map.getZoom(), 13), { duration: .6 }); setTimeout(() => m.openPopup(), 650); },
});

// ================= sign in (Google) =================
function showLogin(message = '') {
  if (document.body.classList.contains('locked') && !message) return;
  document.body.classList.add('locked'); DB = null;
  $('#view').innerHTML = `<section class="login"><div class="aurora"><i></i><i></i><i></i></div>
    <img src="icon-512.png" alt="" class="login-logo">
    <div class="kicker">Kottu Gang · 28 Dec – 5 Jan</div>
    <h1>Sun, sea,<br>surf &amp;<br><em>Sri Lanka.</em></h1>
    <p class="muted">Private to our group. Sign in with the Gmail Varun added to the trip.</p>
    <div id="gbtn" class="gbtn"></div><p id="login-msg" class="login-msg">${esc(message)}</p></section>`;
  const init = () => {
    google.accounts.id.initialize({ client_id: AUTH.clientId, callback: onGoogle, auto_select: true, ux_mode: 'popup', itp_support: true });
    google.accounts.id.renderButton($('#gbtn'), { theme: 'filled_black', size: 'large', shape: 'pill', text: 'signin_with', width: 280 });
  };
  if (window.google?.accounts?.id) init();
  else { const sc = document.createElement('script'); sc.src = 'https://accounts.google.com/gsi/client'; sc.async = true; sc.onload = init;
    sc.onerror = () => $('#login-msg').textContent = "Couldn't load Google sign-in. Check your connection."; document.head.appendChild(sc); }
}
async function onGoogle({ credential }) {
  $('#login-msg').textContent = 'Signing in…';
  try {
    const r = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ credential }) });
    const d = await r.json();
    if (!r.ok) { $('#login-msg').textContent = d.error || 'Sign-in failed'; window.google?.accounts.id.disableAutoSelect(); return; }
    location.reload();
  } catch (e) { $('#login-msg').textContent = 'Sign-in failed: ' + e.message; }
}
function accountSheet() {
  $('#modal-title').textContent = 'Signed in';
  $('#modal-body').innerHTML = `<div class="li" style="border:0">${av(ME, 'lg')}<div class="main"><div class="t">${esc(ME)} ${isAdmin() ? '<span class="tag primary">admin</span>' : ''}</div><div class="sub">${esc(AUTH.email)}</div></div></div>
    <p class="muted small" style="margin-top:8px">${isAdmin() ? 'As admin you can edit or delete anyone’s entries (but not their private outfits or packing).' : 'You can edit or delete what you added. Ask Varun (admin) to fix anything else.'}</p>${isAdmin() ? '<div class="bd-sec">Who has signed in</div><div id="activity"><div class="empty">Loading…</div></div>' : ''}`;
  $('#modal-delete').hidden = false; $('#modal-delete').textContent = 'Sign out'; $('#modal-save').hidden = true;
  $('#modal-delete').onclick = async () => { await fetch('/api/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' } }); try { await caches.delete('trip-data-v1'); } catch {} window.google?.accounts.id.disableAutoSelect(); location.reload(); };
  $('#modal-cancel').onclick = () => $('#modal').close(); $('#modal-body').onclick = null; $('#modal-form').onsubmit = e => e.preventDefault();
  $('#modal').showModal();
  if (isAdmin()) call('GET', '/api/activity').then(list => {
    const ago = t => { if (!t) return ''; const m = Math.round((Date.now() - Date.parse(t)) / 6e4); return m < 2 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' d ago'; };
    $('#activity').innerHTML = list.map(p => `<div class="li tap" onclick="UI.actPerson='${esc(p.name)}';$('#modal').close();location.hash='#activity';render()">${av(p.name)}<div class="main"><div class="t">${esc(p.name)}</div><div class="sub">${!p.invited ? 'email not added yet' : p.lastSeen ? `last active ${ago(p.lastSeen)}${p.edits ? ` · ${p.edits} edit${p.edits === 1 ? '' : 's'}` : ''}` : 'not signed in yet'}</div></div>
      <span class="${p.lastSeen ? 'mtag m-cash' : 'mtag'}">${p.lastSeen ? '✓ signed in' : '—'}</span></div>`).join('')
      + `<button type="button" class="btn add-big" style="margin-top:12px" onclick="UI.actPerson='';$('#modal').close();location.hash='#activity';render()">📜 View full activity log</button>`;
  }).catch(() => { $('#activity').innerHTML = '<div class="empty">Could not load</div>'; });
}
function pickMe() {
  if (AUTH.on) return accountSheet();
  $('#modal-title').textContent = 'Who are you?';
  $('#modal-body').innerHTML = `<p class="muted" style="margin-bottom:14px">So the app can show your share and your lists.</p><div class="who-grid">${people().map(p => `<button type="button" data-p="${esc(p)}">${av(p, 'lg')}${esc(p)}</button>`).join('')}</div>`;
  $('#modal-delete').hidden = true; $('#modal-save').hidden = true;
  $('#modal-body').onclick = e => { const p = e.target.closest('[data-p]')?.dataset.p; if (p) { ME = p; ls.set('trip-me', p); $('#modal').close(); refresh(); } };
  $('#modal-cancel').onclick = () => $('#modal').close(); $('#modal-form').onsubmit = e => e.preventDefault();
  $('#modal').showModal();
}

// ================= render & boot =================
function render() {
  if (!DB) return;
  let tab = location.hash.slice(1) || 'home';
  if (tab === 'todo') { UI.listTab = 'todo'; tab = 'lists'; }
  UI.tab = views[tab] ? tab : 'home';
  ls.set('trip-cur', UI.cur);
  document.querySelectorAll('.tabbar a').forEach(a => a.classList.toggle('on', a.dataset.tab === UI.tab));
  const meHTML = ME ? `${av(ME)}<span>${esc(ME)}</span>` : `<span class="av any">?</span><span>Who are you?</span>`;
  $('#me-btn').innerHTML = meHTML; $('#me-btn-side').innerHTML = meHTML;
  const same = UI.tab === UI._lastTab; const y = same ? scrollY : 0; UI._lastTab = UI.tab;
  const chipsX = $('#daychips')?.scrollLeft;
  if (MAPS.map) { MAPS.view = { c: MAPS.map.getCenter(), z: MAPS.map.getZoom() }; MAPS.viewFilter = MAPS.filter; MAPS.map.remove(); MAPS.map = null; MAPS.gen++; }
  const view = $('#view'); view.innerHTML = views[UI.tab]();
  if (!same) { view.classList.remove('enter'); void view.offsetWidth; view.classList.add('enter'); countUp(view); }
  scrollTo(0, y);
  const chips = $('#daychips');
  if (chips) { if (same && chipsX != null) chips.scrollLeft = chipsX; else chips.querySelector('.on')?.scrollIntoView({ inline: 'center', block: 'nearest' }); }
}
window.addEventListener('hashchange', render);
$('#me-btn').onclick = pickMe; $('#me-btn-side').onclick = pickMe;
// day / night switch: sunny by default, twilight night is optional
function paintTheme() {
  const t = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
  document.querySelectorAll('.theme-btn').forEach(b => { const side = !!b.closest('.side-foot'); b.textContent = t === 'dark' ? (side ? '☀️ Day mode' : '☀️') : (side ? '🌙 Night mode' : '🌙'); b.title = t === 'dark' ? 'Switch to day' : 'Switch to night'; });
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', t === 'dark' ? '#0e1a14' : '#f4faf1');
}
document.querySelectorAll('.theme-btn').forEach(b => b.onclick = () => { const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = t; ls.set('trip-theme', t); paintTheme(); });
paintTheme();
$('#modal').addEventListener('click', e => { if (e.target === $('#modal')) $('#modal').close(); });
setInterval(() => { const c = $('#countdown'); if (c) c.innerHTML = countdownHTML(); }, 30000);

(async function boot() {
  try { const c = await (await fetch('/api/config')).json(); AUTH.on = !!c.auth; AUTH.clientId = c.clientId || ''; } catch {}
  if (AUTH.on) { try { const me = await call('GET', '/api/me'); AUTH.email = me.email; if (ME && me.name && ME !== me.name) { try { await caches.delete('trip-data-v1'); } catch {} } ME = me.name; ls.set('trip-me', ME); } catch (e) { if (e.offline && !document.body.classList.contains('locked')) showOfflineEmpty(); return; } }
  await loadRates();
  try { await refresh(); } catch (e) { if (!document.body.classList.contains('locked')) { if (e.offline) showOfflineEmpty(); else $('#view').innerHTML = `<div class="empty">Can't reach the server: ${esc(e.message)}</div>`; } return; }
  if (!AUTH.on) { const q = new URLSearchParams(location.search).get('me'); if (q && people().includes(q)) { ME = q; ls.set('trip-me', q); history.replaceState(null, '', location.pathname + location.hash); refresh(); } else if (!ME) pickMe(); }
  call('POST', '/api/rates/refresh', {}).then(r => r.updated && refresh()).catch(() => {});
  loadWeather();
})();

// offline: save the app + data + tickets on this phone
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready)
    .then(async () => {
      // on the very first visit, wait until the new service worker is in charge so these requests get saved
      if (!navigator.serviceWorker.controller) await Promise.race([new Promise(r => navigator.serviceWorker.addEventListener('controllerchange', r, { once: true })), new Promise(r => setTimeout(r, 3000))]);
      ['/api/config', '/api/me', '/api/rates', '/api/state'].forEach(u => fetch(u).catch(() => {})); warmFiles();
    }).catch(() => {});
}
setInterval(poll, 3000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });

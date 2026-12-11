// Cloudflare Worker: serves /public (Workers Assets) and the /api/* JSON API backed by D1.
// Login: "Sign in with Google" -> Google ID token verified here -> signed session cookie.
// Only emails listed in PEOPLE_EMAILS get access.
import { verifyGoogleToken, makeSession, readSession, setCookie, clearCookie } from './auth.js';
import { clean, COLLECTIONS as COLS, PRIVATE, FILE_TYPES, MAX_FILE } from '../public/validate.js';

const COLLECTIONS = new Set(COLS);
const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers } });
const fail = (status, error, fields) => json({ error, fields }, status);

// "a@gmail.com=Varun, b@gmail.com=Vaibhav" -> { 'a@gmail.com': 'Varun', ... }
function emailMap(env) {
  const m = {};
  String(env.PEOPLE_EMAILS || '').split(',').forEach(p => { const [e, n] = p.split('=').map(s => s && s.trim()); if (e && n) m[e.toLowerCase()] = n; });
  return m;
}
// Auth is on as soon as a client ID or an email list is configured. With neither (local dev) the API is open.
const authOn = env => !!(env.GOOGLE_CLIENT_ID || Object.keys(emailMap(env)).length);
async function whoIs(req, env) {
  if (!authOn(env)) return { email: '', name: '', user: String(req.headers.get('X-User') || 'unknown').slice(0, 40), ok: true };
  const s = await readSession(req, env.SESSION_SECRET);
  const name = s ? emailMap(env)[s.email] : '';
  return { email: s?.email || '', name: name || '', user: name || '', ok: !!name };
}

// ---------- activity log (admin view) ----------
let activityReady = false;
async function ensureActivity(env) {
  if (activityReady) return;
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS activity (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, who TEXT NOT NULL, action TEXT NOT NULL, col TEXT, doc_id TEXT, label TEXT)').run();
  activityReady = true;
}
const SECTION = { days: 'day', events: 'itinerary stop', stays: 'stay', places: 'place', food: 'restaurant', expenses: 'expense', payments: 'payment', todos: 'to-do',
  essentials: 'essential', outfits: 'outfit', packing: 'packing item', files: 'ticket', spends: 'spend', cash: 'cash withdrawal' };
function labelOf(col, d) {
  if (!d) return '';
  if (PRIVATE.has(col) || (col === 'files' && d.visibility === 'private')) return 'private item';
  let name = col === 'payments' ? `${d.from} → ${d.to}` : (d.title || d.description || d.what || d.name || d.item || d.note || '');
  if (['expenses', 'spends', 'cash', 'payments'].includes(col) && d.amount) name += ` · ${d.currency || ''} ${Number(d.amount).toLocaleString('en-IN')}`;
  return String(name).slice(0, 140);
}
const logStmt = (env, who, action, col = '', id = '', label = '') =>
  env.DB.prepare('INSERT INTO activity (at, who, action, col, doc_id, label) VALUES (?, ?, ?, ?, ?, ?)').bind(new Date().toISOString(), who, action, col, id, label);
const TICKS = ['done', 'tried', 'visited', 'packed', 'packedBy'];
function actionOf(col, old, next) {
  if (!old) return 'added';
  const changed = Object.keys(next).filter(k => !['updatedAt', 'updatedBy', 'rateINR', 'rateDate'].includes(k) && JSON.stringify(next[k] ?? '') !== JSON.stringify(old[k] ?? ''));
  if (changed.length && changed.every(k => TICKS.includes(k))) {
    if (col === 'todos') return next.done ? 'completed' : 'reopened';
    return 'ticked';
  }
  return 'edited';
}

// ---------- who has signed in (admin view) ----------
async function markSeen(env, name, isLogin) {
  const now = new Date().toISOString(); const s = (await meta(env, 'seen:' + name)) || {};
  if (!isLogin && s.lastSeen && Date.now() - Date.parse(s.lastSeen) < 10 * 60e3) return; // at most one write per 10 min
  await env.DB.batch([setMeta(env, 'seen:' + name, { firstLogin: s.firstLogin || now, lastLogin: isLogin ? now : (s.lastLogin || s.firstLogin || now), lastSeen: now }),
    logStmt(env, name, isLogin ? 'signed in' : 'opened the app')]);
}

// ---------- storage ----------
async function meta(env, key) { const r = await env.DB.prepare('SELECT value FROM meta WHERE key = ?').bind(key).first(); return r ? JSON.parse(r.value) : null; }
const setMeta = (env, key, value) => env.DB.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(key, JSON.stringify(value));
const bump = env => env.DB.prepare(`INSERT INTO meta (key, value) VALUES ('version', '1') ON CONFLICT(key) DO UPDATE SET value = CAST(CAST(value AS INTEGER) + 1 AS TEXT)`);
async function getDoc(env, col, id) { const r = await env.DB.prepare('SELECT data FROM docs WHERE col = ? AND id = ?').bind(col, id).first(); return r ? JSON.parse(r.data) : null; }
const putStmt = (env, col, doc) => env.DB.prepare('INSERT INTO docs (col, id, data) VALUES (?, ?, ?) ON CONFLICT(col, id) DO UPDATE SET data = excluded.data').bind(col, doc.id, JSON.stringify(doc));

async function state(env, who) {
  const [{ results }, settings, version] = await Promise.all([env.DB.prepare('SELECT col, data FROM docs').all(), meta(env, 'settings'), meta(env, 'version')]);
  const collections = {}; COLLECTIONS.forEach(c => collections[c] = []);
  for (const r of results) {
    if (!COLLECTIONS.has(r.col)) continue;
    const d = JSON.parse(r.data);
    if (PRIVATE.has(r.col) && d.owner !== who.user) continue; // private lists are only ever sent to their owner
    if (r.col === 'files' && d.visibility === 'private' && d.owner !== who.user) continue; // "only me" uploads
    collections[r.col].push(d);
  }
  return { version: version || 0, settings, collections, me: { name: who.name || who.user, email: who.email, admin: admins(env).includes(who.user) } };
}

// ---------- exchange rates (INR per 1 unit), by day ----------
const today = () => new Date().toISOString().slice(0, 10);
async function fetchRates(day) { // day = 'YYYY-MM-DD' or 'latest'
  const urls = [`https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@${day}/v1/currencies/inr.json`,
    `https://${day}.currency-api.pages.dev/v1/currencies/inr.json`];
  for (const u of urls) {
    try {
      const r = await fetch(u, { cf: { cacheTtl: day === 'latest' ? 3600 : 86400 * 30 } });
      if (!r.ok) continue;
      const d = await r.json(); const x = d.inr;
      if (x?.usd > 0 && x?.lkr > 0) return { date: d.date, INR: 1, USD: Math.round(1e4 / x.usd) / 1e4, LKR: Math.round(1e6 / x.lkr) / 1e6 };
    } catch {}
  }
  return null;
}
async function ratesFor(env, date) {
  const t = today(); const day = date && date <= t ? date : 'latest';
  const key = day === 'latest' ? `rates:latest:${t}` : `rates:${day}`;
  let r = await meta(env, key);
  if (!r) { r = await fetchRates(day); if (r) await setMeta(env, key, r).run(); }
  if (!r) { const s = await meta(env, 'settings'); r = { date: 'fallback', ...(s?.rates || { INR: 1, USD: 90, LKR: 0.29 }) }; }
  return { ...r, provisional: !!date && date > t };
}
async function applyRate(env, doc) { // fill in the day's rate if the client didn't send one
  if (doc.currency === 'INR') { doc.rateINR = 1; doc.rateDate = doc.date; return; }
  if (!doc.rateINR) { const r = await ratesFor(env, doc.date); doc.rateINR = r[doc.currency]; doc.rateDate = r.date; }
}

// ---------- permissions ----------
// Everyone can add. Only the person who added something (or an admin) can edit/delete it.
// Exceptions: shared ticks (food "we went", places "done") anyone can toggle; to-dos the assignee can update;
// essentials: everyone ticks only themselves; payments: the two people involved. Private lists: owner only.
const creatorOf = d => d.createdBy || 'Varun'; // items created before tracking began were added by Varun
const admins = env => String(env.ADMINS || 'Varun').split(',').map(s => s.trim()).filter(Boolean);
const SHARED_TICKS = { food: ['tried'], places: ['visited'], events: ['done'] };
function checkWrite(col, old, who, isDelete, isAdmin) {
  if (PRIVATE.has(col)) return !old || old.owner === who.user ? null : "This is someone else's private list";
  if (col === 'files' && old && old.visibility === 'private' && old.owner !== who.user) return 'This file is private to its owner';
  if (!old || isAdmin) return null;
  const by = creatorOf(old), me = who.user, verb = isDelete ? 'delete' : 'change';
  if (col === 'todos') {
    if (isDelete) return me === by ? null : `Only ${by} (who added it) or an admin can delete this to-do`;
    return [by, old.assignee].includes(me) ? null : `Only ${[by, old.assignee].filter(Boolean).join(' or ')} can change this to-do`;
  }
  if (col === 'payments') return [by, old.from, old.to].includes(me) ? null : `Only ${old.from}, ${old.to} or an admin can ${verb} this payment`;
  if (col === 'essentials' && !isDelete) return null; // non-owners are limited to ticking themselves (see save)
  if (SHARED_TICKS[col] && !isDelete) return null;   // non-owners are limited to the tick (see save)
  return me === by ? null : `Only ${by} (who added it) or an admin can ${verb} this`;
}

async function save(env, col, id, input, who, isNew) {
  const old = isNew ? null : await getDoc(env, col, id);
  const settings = await meta(env, 'settings'); const ctx = { people: settings?.people || [] };
  const isAdmin = admins(env).includes(who.user);
  let merged = { ...(old || {}), ...input };
  const notOwner = old && !isAdmin && who.user !== creatorOf(old);
  if (notOwner && (col === 'essentials' || SHARED_TICKS[col])) {
    // someone else's entry: they may only flip the shared tick, nothing else
    const allowed = col === 'essentials' ? ['packedBy'] : SHARED_TICKS[col];
    const META = ['id', 'createdBy', 'updatedBy', 'updatedAt', 'owner'];
    const changed = Object.keys(input).filter(k => !META.includes(k) && !allowed.includes(k) && JSON.stringify(input[k] ?? '') !== JSON.stringify(old[k] ?? ''));
    if (changed.length) return fail(403, `Only ${creatorOf(old)} (who added it) or an admin can change this`);
    merged = { ...old }; allowed.forEach(k => { if (k in input) merged[k] = input[k]; });
  }
  if (col === 'essentials') { // you can only add/remove yourself from "packed by"
    const before = new Set(old?.packedBy || []); const want = new Set(merged.packedBy || []);
    if (want.has(who.user)) before.add(who.user); else before.delete(who.user);
    merged.packedBy = [...before];
  }
  if (col === 'files' && old) {
    Object.assign(merged, { mime: old.mime, size: old.size, fileName: old.fileName });
    // the simple edit form has one day box: only replace the day list if that box was changed
    const first = (old.dates && old.dates[0]) || old.date || '';
    if (!('dates' in input) && 'date' in input && input.date !== first) merged.dates = input.date ? [input.date] : [];
    else if (!('dates' in input)) merged.date = first;
  }
  const { doc, errors } = clean(col, merged, ctx);
  if (Object.keys(errors).length) return fail(422, Object.values(errors)[0], errors);
  const denied = checkWrite(col, old, who, false, isAdmin); if (denied) return fail(403, denied);
  if (['expenses', 'payments', 'spends', 'cash'].includes(col)) {
    const rd = String(input.rateDate ?? old?.rateDate ?? '');
    doc.rateDate = /^(\d{4}-\d{2}-\d{2}|manual)$/.test(rd) ? rd : '';
    if (old && (old.currency !== doc.currency || old.date !== doc.date) && (input.rateINR == null || input.rateINR === old.rateINR)) delete doc.rateINR; // re-fetch for new date/currency
    await applyRate(env, doc);
  }
  const final = { ...doc, id, createdBy: old ? creatorOf(old) : who.user, updatedBy: who.user, updatedAt: new Date().toISOString() };
  if (PRIVATE.has(col) || col === 'files') final.owner = old?.owner || who.user;
  await env.DB.batch([putStmt(env, col, final), bump(env), logStmt(env, who.user, actionOf(col, old, final), col, id, labelOf(col, final))]);
  return json(final, isNew ? 201 : 200);
}

async function refreshRates(env) { // replace provisional (future-dated) rates once that day has arrived
  const { results } = await env.DB.prepare(`SELECT col, data FROM docs WHERE col IN ('expenses','payments','spends','cash')`).all();
  const t = today(); const stmts = [];
  for (const r of results) {
    const d = JSON.parse(r.data);
    if (d.currency === 'INR' || d.rateDate === 'manual' || !d.date || d.date > t || (d.rateDate && d.rateDate >= d.date)) continue;
    const rate = await ratesFor(env, d.date); if (rate.date === 'fallback') continue;
    stmts.push(putStmt(env, r.col, { ...d, rateINR: rate[d.currency], rateDate: rate.date }));
  }
  if (stmts.length) await env.DB.batch([...stmts, bump(env)]);
  return json({ updated: stmts.length });
}

// ---------- uploads (tickets, screenshots) ----------
// Stored in D1: metadata as a normal doc in "files", bytes in the "blobs" table (≤ 1.8 MB each).
function sniff(b) { // trust the bytes, not the file name
  if (b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) return 'application/pdf';            // %PDF
  if (b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF) return 'image/jpeg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4E && b[3] === 0x47) return 'image/png';
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
  return '';
}
async function upload(req, env, who) {
  if (Number(req.headers.get('Content-Length') || 0) > MAX_FILE + 200_000) return fail(413, 'File is too big (max 1.8 MB)');
  let form; try { form = await req.formData(); } catch { return fail(400, 'Bad upload'); }
  const file = form.get('file');
  if (!file || typeof file === 'string') return fail(422, 'Choose a file', { file: 'Choose a file' });
  if (file.size > MAX_FILE) return fail(413, 'File is too big (max 1.8 MB) – try a screenshot instead', { file: 'Too big (max 1.8 MB)' });
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = sniff(bytes);
  if (!FILE_TYPES.includes(mime)) return fail(415, 'Only PDF, JPG, PNG or WebP files', { file: 'Only PDF or image files' });
  let meta = {}; try { meta = JSON.parse(String(form.get('meta') || '{}')); } catch {}
  const settings = await meta_(env);
  const { doc, errors } = clean('files', { ...meta, mime, size: bytes.length, fileName: String(file.name || 'file').slice(0, 120) }, { people: settings?.people || [] });
  if (Object.keys(errors).length) return fail(422, Object.values(errors)[0], errors);
  const id = crypto.randomUUID();
  const final = { ...doc, id, owner: who.user, createdBy: who.user, updatedBy: who.user, updatedAt: new Date().toISOString() };
  await env.DB.batch([env.DB.prepare('INSERT INTO blobs (id, data) VALUES (?, ?)').bind(id, bytes), putStmt(env, 'files', final), bump(env), logStmt(env, who.user, 'uploaded', 'files', id, labelOf('files', final))]);
  return json(final, 201);
}
const meta_ = env => meta(env, 'settings');
async function rawFile(env, who, id) {
  if (!/^[\w-]{1,64}$/.test(id || '')) return fail(400, 'Bad id');
  const d = await getDoc(env, 'files', id);
  if (!d || (d.visibility === 'private' && d.owner !== who.user)) return fail(404, 'Not found');
  const row = await env.DB.prepare('SELECT data FROM blobs WHERE id = ?').bind(id).first();
  if (!row) return fail(404, 'File missing');
  const ext = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[d.mime] || 'bin';
  const name = (d.title || 'file').replace(/[^\w .-]/g, '_') + '.' + ext;
  return new Response(new Uint8Array(row.data), { headers: {
    'Content-Type': d.mime, 'Content-Disposition': `inline; filename="${name}"`, 'Cache-Control': 'private, max-age=3600',
    'X-Content-Type-Options': 'nosniff',
    // images get a locked-down sandbox; PDFs need the browser's built-in viewer, which a sandbox would block
    ...(d.mime === 'application/pdf' ? {} : { 'Content-Security-Policy': "sandbox; default-src 'none'; img-src 'self'; style-src 'unsafe-inline'" }) } });
}

// ---------- calendar ----------
function ics(todos) {
  const esc = s => String(s || '').replace(/[\\;,]/g, m => '\\' + m).replace(/\n/g, '\\n');
  const stamp = d => d.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//srilanka-trip//EN', 'CALSCALE:GREGORIAN'];
  for (const t of todos) {
    const start = new Date(t.due + ':00+05:30'); if (isNaN(start)) continue;
    lines.push('BEGIN:VEVENT', `UID:${t.id}@srilanka-trip`, `DTSTAMP:${stamp(new Date())}`, `DTSTART:${stamp(start)}`, `DTEND:${stamp(new Date(start.getTime() + 18e5))}`,
      `SUMMARY:${esc('Trip: ' + t.title)}`, `DESCRIPTION:${esc((t.assignee ? 'For ' + t.assignee + '. ' : '') + (t.notes || ''))}`,
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(t.title)}`, 'TRIGGER:-PT0M', 'END:VALARM', 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

async function readBody(req) {
  const text = await req.text();
  if (text.length > 100_000) throw new Error('Request too large');
  const v = text ? JSON.parse(text) : {};
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('Bad request body');
  return v;
}

async function api(req, env, parts) {
  const m = req.method;
  await ensureActivity(env);
  // ---- public auth endpoints ----
  if (m === 'GET' && parts[0] === 'config') return json({ auth: authOn(env), clientId: env.GOOGLE_CLIENT_ID || '' });
  if (m === 'POST' && parts[0] === 'login') {
    const { credential } = await readBody(req);
    let g;
    try { g = await verifyGoogleToken(credential, env.GOOGLE_CLIENT_ID); } catch (e) { return fail(401, 'Sign-in failed: ' + e.message); }
    const name = emailMap(env)[g.email];
    if (!name) return fail(403, `${g.email} is not on the trip list. Ask Varun to add you.`);
    await markSeen(env, name, true);
    await env.DB.prepare('DELETE FROM activity WHERE id <= (SELECT max(id) - 3000 FROM activity)').run();
    return json({ email: g.email, name }, 200, { 'Set-Cookie': setCookie(await makeSession(g.email, env.SESSION_SECRET)) });
  }
  if (m === 'POST' && parts[0] === 'logout') return json({ ok: true }, 200, { 'Set-Cookie': clearCookie() });

  // ---- everything else needs a signed-in trip member ----
  const who = await whoIs(req, env);
  if (!who.ok) return json({ error: 'Please sign in', login: true }, 401);
  const isUpload = m === 'POST' && parts[0] === 'files' && !parts[1];
  if (m !== 'GET' && !isUpload && !(req.headers.get('Content-Type') || '').includes('application/json') && parts[0] !== 'logout') return fail(415, 'Expected JSON');
  if (isUpload) return upload(req, env, who);
  if (m === 'GET' && parts[0] === 'files' && parts[2] === 'raw') return rawFile(env, who, parts[1]);

  if (m === 'GET' && parts[0] === 'version') return json({ version: (await meta(env, 'version')) || 0 });
  if (m === 'GET' && parts[0] === 'state') { if (who.name) await markSeen(env, who.name, false); return json(await state(env, who)); }
  if (m === 'GET' && parts[0] === 'activity' && parts[1] === 'log') {
    if (!admins(env).includes(who.user)) return fail(403, 'Admins only');
    const q = new URL(req.url).searchParams; const person = q.get('person') || ''; const limit = Math.min(300, Math.max(1, Number(q.get('limit')) || 150));
    const sql = person ? 'SELECT at, who, action, col, label FROM activity WHERE who = ? ORDER BY id DESC LIMIT ?' : 'SELECT at, who, action, col, label FROM activity ORDER BY id DESC LIMIT ?';
    const { results } = await (person ? env.DB.prepare(sql).bind(person, limit) : env.DB.prepare(sql).bind(limit)).all();
    return json(results.map(r => ({ ...r, section: SECTION[r.col] || '' })));
  }
  if (m === 'GET' && parts[0] === 'activity') {
    if (!admins(env).includes(who.user)) return fail(403, 'Admins only');
    const people = (await meta(env, 'settings'))?.people || [];
    const { results } = await env.DB.prepare(`SELECT json_extract(data,'$.updatedBy') AS who, count(*) AS n, max(json_extract(data,'$.updatedAt')) AS last FROM docs GROUP BY who`).all();
    const invited = new Set(Object.values(emailMap(env)));
    return json(await Promise.all(people.map(async p => { const s = (await meta(env, 'seen:' + p)) || {}; const e = results.find(r => r.who === p) || {};
      return { name: p, invited: invited.has(p), firstLogin: s.firstLogin || null, lastLogin: s.lastLogin || null, lastSeen: [s.lastSeen, e.last].filter(Boolean).sort().pop() || null, edits: e.n || 0 }; })));
  }
  if (m === 'GET' && parts[0] === 'me') return json({ email: who.email, name: who.name || who.user });
  if (m === 'GET' && parts[0] === 'rates') {
    const date = new URL(req.url).searchParams.get('date') || '';
    if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) return fail(400, 'Bad date');
    return json(await ratesFor(env, date || today()));
  }
  if (m === 'POST' && parts[0] === 'rates' && parts[1] === 'refresh') return refreshRates(env);
  if (m === 'GET' && parts[0] === 'ics') {
    const s = await state(env, who);
    const todos = s.collections.todos.filter(t => t.due && !t.done && (parts[1] === 'all' || t.id === parts[1]));
    if (!todos.length) return fail(404, 'No reminder with a due date');
    return new Response(ics(todos), { headers: { 'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': `attachment; filename="${parts[1] === 'all' ? 'trip-reminders' : 'reminder'}.ics"` } });
  }
  if (m === 'PUT' && parts[0] === 'settings') {
    const body = await readBody(req); const cur = (await meta(env, 'settings')) || {};
    const rates = { ...cur.rates };
    for (const c of ['USD', 'LKR']) if (body.rates?.[c] != null) { const n = Number(body.rates[c]); if (!(n > 0 && n < 100000)) return fail(422, `Rate for ${c} must be a positive number`); rates[c] = n; }
    const settings = { ...cur, rates };
    await env.DB.batch([setMeta(env, 'settings', settings), bump(env), logStmt(env, who.user, 'changed exchange rates')]);
    return json(settings);
  }
  const [col, id] = parts;
  if (!COLLECTIONS.has(col)) return fail(404, 'Unknown section');
  if (id && !/^[\w-]{1,64}$/.test(id)) return fail(400, 'Bad id');
  if (m === 'POST' && !id) return save(env, col, crypto.randomUUID(), await readBody(req), who, true);
  if (m === 'PUT' && id) {
    if (!(await getDoc(env, col, id))) return fail(404, 'Not found – it may have been deleted');
    return save(env, col, id, await readBody(req), who, false);
  }
  if (m === 'DELETE' && id) {
    const old = await getDoc(env, col, id); if (!old) return json({ ok: true });
    const denied = checkWrite(col, old, who, true, admins(env).includes(who.user)); if (denied) return fail(403, denied);
    const stmts = [env.DB.prepare('DELETE FROM docs WHERE col = ? AND id = ?').bind(col, id), bump(env), logStmt(env, who.user, 'deleted', col, id, labelOf(col, old))];
    if (col === 'files') stmts.push(env.DB.prepare('DELETE FROM blobs WHERE id = ?').bind(id));
    await env.DB.batch(stmts);
    return json({ ok: true });
  }
  return fail(405, 'Method not allowed');
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname.startsWith('/api/')) {
      try { return await api(req, env, url.pathname.slice(5).split('/').filter(Boolean)); }
      catch (e) { return fail(400, e.message || 'Bad request'); }
    }
    return env.ASSETS.fetch(req);
  },
};

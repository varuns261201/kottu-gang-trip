// Shared input rules: used by the browser (instant feedback) and the Worker (real enforcement).
// clean(col, input, ctx) -> { doc, errors }  — doc contains only allowed, normalised fields.
// ctx = { people: [...names] }

export const CURRENCIES = ['INR', 'LKR', 'USD'];
export const CATEGORIES = ['Food', 'Stay', 'Transport', 'Fuel', 'Tickets', 'Activities', 'Party & entry', 'Drinks', 'Shopping', 'Flights', 'Other'];
export const SPEND_METHODS = ['Scapia card', 'DCB Niyo card', 'Cash'];
export const PLACE_TYPES = ['Viewpoint', 'Beach', 'Hike', 'Culture', 'Nature', 'Town', 'Activity', 'Other'];
export const PARTS = ['', 'Morning', 'Afternoon', 'Evening', 'Night', 'All day'];
export const ESSENTIAL_GROUPS = ['Clothing', 'Accessories', 'Essentials', 'Documents', 'Tech', 'Other'];
export const FILE_KINDS = ['Flight', 'Train', 'Stay', 'Event', 'Car', 'ID', 'Other'];
export const FILE_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
export const MAX_FILE = 1_800_000; // bytes – fits in one database row
export const MIN_DATE = '2026-01-01', MAX_DATE = '2027-12-31';
const MAX_AMOUNT = 10_000_000;

const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(new Date(s + 'T00:00:00Z')) && new Date(s + 'T00:00:00Z').toISOString().startsWith(s);
const isDateTime = s => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s) && isDate(s.slice(0, 10)) && +s.slice(11, 13) < 24 && +s.slice(14, 16) < 60;
const round2 = n => Math.round(n * 100) / 100;

function rules(ctx) {
  const people = ctx.people || [];
  const e = {};
  const R = {
    text: (max, { required = false, label } = {}) => (v, k) => {
      const s = String(v ?? '').replace(/\s+/g, ' ').trim();
      if (required && !s) return [null, `${label || k} is required`];
      if (s.length > max) return [null, `${label || k} must be at most ${max} characters`];
      return [s];
    },
    longText: max => (v, k) => { const s = String(v ?? '').trim(); return s.length > max ? [null, `${k} must be at most ${max} characters`] : [s]; },
    url: ({ label } = {}) => v => {
      const s = String(v ?? '').trim(); if (!s) return [''];
      if (s.length > 600) return [null, `${label} is too long`];
      try { const u = new URL(s); if (!['http:', 'https:'].includes(u.protocol)) throw 0; return [u.href]; }
      catch { return [null, `${label} must be a full link starting with https://`]; }
    },
    date: ({ required = false, label } = {}) => v => {
      const s = String(v ?? '').trim(); if (!s) return required ? [null, `${label} is required`] : [''];
      if (!isDate(s)) return [null, `${label} is not a valid date`];
      if (s < MIN_DATE || s > MAX_DATE) return [null, `${label} must be between 2026 and 2027`];
      return [s];
    },
    dates: ({ label } = {}) => v => {
      const a = (Array.isArray(v) ? v : []).map(x => String(x).trim()).filter(Boolean);
      if (a.length > 14) return [null, `${label}: too many days`];
      for (const x of a) if (!isDate(x) || x < MIN_DATE || x > MAX_DATE) return [null, `${label}: not a valid date`];
      return [[...new Set(a)].sort()];
    },
    datetime: ({ label } = {}) => v => {
      const s = String(v ?? '').trim().slice(0, 16); if (!s) return [''];
      if (!isDateTime(s)) return [null, `${label} is not a valid date/time`];
      if (s.slice(0, 10) < MIN_DATE || s.slice(0, 10) > MAX_DATE) return [null, `${label} must be between 2026 and 2027`];
      return [s];
    },
    int: (min, max, { label, def } = {}) => v => {
      if ((v === '' || v == null) && def != null) return [def];
      const n = Number(v); if (!Number.isInteger(n)) return [null, `${label} must be a whole number`];
      if (n < min || n > max) return [null, `${label} must be between ${min} and ${max}`];
      return [n];
    },
    money: ({ label, allowZero = false } = {}) => v => {
      const n = Number(v); if (v === '' || v == null || !Number.isFinite(n)) return [null, `${label} must be a number`];
      if (allowZero ? n < 0 : n <= 0) return [null, `${label} must be more than 0`];
      if (n > MAX_AMOUNT) return [null, `${label} is too large`];
      return [round2(n)];
    },
    oneOf: (list, { label, allowEmpty = false, def } = {}) => v => {
      const s = String(v ?? '') || def || ''; if (allowEmpty && !s) return [''];
      return list.includes(s) ? [s] : [null, `${label} must be one of: ${list.filter(Boolean).join(', ')}`];
    },
    person: ({ label, allowEmpty = false } = {}) => v => {
      const s = String(v ?? ''); if (allowEmpty && !s) return [''];
      return people.includes(s) ? [s] : [null, `${label}: pick a person from the trip`];
    },
    people: ({ label, min = 1 } = {}) => v => {
      const arr = [...new Set((Array.isArray(v) ? v : []).map(String))];
      if (arr.some(p => !people.includes(p))) return [null, `${label}: unknown person`];
      if (arr.length < min) return [null, `${label}: pick at least ${min}`];
      return [arr];
    },
    bool: () => v => [v === true || v === 'true' || v === 'on'],
    rate: () => v => {
      if (v === '' || v == null) return [null];
      const n = Number(v); if (!Number.isFinite(n) || n <= 0 || n > 100000) return [null, 'Exchange rate must be a positive number'];
      return [Math.round(n * 1e6) / 1e6];
    },
  };
  return R;
}

const SCHEMAS = {
  days: R => ({ title: R.text(80, { required: true, label: 'Title' }), route: R.text(160, { label: 'Route' }), town: R.text(40, { label: 'Town' }),
    stay: R.text(80, { label: 'Stay' }), note: R.longText(1000), label: R.text(40, { label: 'Label' }), date: R.date({ required: true, label: 'Date' }) }),
  events: R => ({ dayId: R.text(64, { required: true, label: 'Day' }), order: R.int(0, 999, { label: 'Order', def: 0 }), time: R.text(40, { label: 'Time' }),
    title: R.text(100, { required: true, label: 'What' }), details: R.longText(1000), map: R.text(120, { label: 'Map place' }), optional: R.bool(), done: R.bool() }),
  stays: R => ({ town: R.text(40, { required: true, label: 'Town' }), name: R.text(80, { required: true, label: 'Name' }),
    checkIn: R.date({ label: 'Check-in' }), nights: R.int(1, 30, { label: 'Nights', def: 1 }),
    link: R.url({ label: 'Airbnb / Agoda link' }), map: R.url({ label: 'Google Maps link' }),
    bookedBy: R.person({ label: 'Booked by', allowEmpty: true }), via: R.text(30, { label: 'Booked via' }), notes: R.longText(1000) }),
  food: R => ({ town: R.text(40, { required: true, label: 'Town' }), date: R.date({ label: 'Day' }), name: R.text(80, { required: true, label: 'Name' }),
    mustTry: R.text(120, { label: 'Must try' }), link: R.url({ label: 'Link' }), notes: R.longText(1000), tried: R.bool() }),
  places: R => ({ name: R.text(80, { required: true, label: 'Place' }), area: R.text(40, { label: 'Area' }),
    category: R.oneOf(PLACE_TYPES, { label: 'Type', def: 'Other' }), notes: R.longText(1000), visited: R.bool() }),
  expenses: R => ({ description: R.text(100, { required: true, label: 'What for' }), amount: R.money({ label: 'Amount' }),
    currency: R.oneOf(CURRENCIES, { label: 'Currency', def: 'INR' }), rateINR: R.rate(),
    payers: v => [v], splitMode: R.oneOf(['equal', 'amount'], { label: 'Split type', def: 'equal' }), split: R.people({ label: 'Split between' }), shares: v => [v],
    town: R.text(40, { label: 'Place' }), date: R.date({ required: true, label: 'Date' }),
    category: R.oneOf(CATEGORIES, { label: 'Category', def: 'Other' }), notes: R.longText(500) }),
  // simple group log: no person, no split – just what, how much, and how it was paid
  spends: R => ({ what: R.text(60, { required: true, label: 'What for' }), amount: R.money({ label: 'Amount' }), currency: R.oneOf(CURRENCIES, { label: 'Currency', def: 'LKR' }),
    rateINR: R.rate(), date: R.date({ required: true, label: 'Day' }), method: R.oneOf(SPEND_METHODS, { label: 'Paid with' }) }),
  cash: R => ({ amount: R.money({ label: 'Amount' }), currency: R.oneOf(CURRENCIES, { label: 'Currency', def: 'LKR' }), rateINR: R.rate(),
    date: R.date({ required: true, label: 'Date' }),
    fee: v => { if (v === '' || v == null) return [0]; const n = Number(v); return Number.isFinite(n) && n >= 0 && n < 1e6 ? [Math.round(n * 100) / 100] : [null, 'Fee must be 0 or more']; },
    note: R.text(80, { label: 'Note' }) }),
  payments: R => ({ from: R.person({ label: 'From' }), to: R.person({ label: 'To' }), amount: R.money({ label: 'Amount' }),
    currency: R.oneOf(CURRENCIES, { label: 'Currency', def: 'INR' }), rateINR: R.rate(), date: R.date({ required: true, label: 'Date' }), note: R.text(120, { label: 'Note' }) }),
  todos: R => ({ title: R.text(120, { required: true, label: 'To-do' }), assignee: R.person({ label: 'Who', allowEmpty: true }),
    due: R.datetime({ label: 'Remind me' }), notes: R.longText(500), done: R.bool() }),
  essentials: R => ({ title: R.text(80, { required: true, label: 'Item' }), note: R.text(160, { label: 'Note' }), category: R.oneOf(ESSENTIAL_GROUPS, { label: 'Group', def: 'Essentials' }),
    packedBy: R.people({ label: 'Packed by', min: 0 }) }),
  files: R => ({ title: R.text(80, { required: true, label: 'Name' }), kind: R.oneOf(FILE_KINDS, { label: 'Type', def: 'Other' }), date: R.date({ label: 'Day' }), dates: R.dates({ label: 'Days' }),
    visibility: R.oneOf(['group', 'private'], { label: 'Who can see it', def: 'group' }), fileName: R.text(120, { label: 'File name' }),
    mime: R.oneOf(FILE_TYPES, { label: 'File type' }), size: R.int(1, MAX_FILE, { label: 'File size' }) }),
  outfits: R => ({ date: R.date({ label: 'Day' }), part: R.oneOf(PARTS, { label: 'Time of day', allowEmpty: true }), activity: R.text(120, { label: 'Plan' }),
    count: R.int(0, 10, { label: 'Outfits', def: 1 }), outfit: R.longText(400), packed: R.bool() }),
  packing: R => ({ item: R.text(60, { required: true, label: 'Item' }), qty: R.int(1, 99, { label: 'Quantity', def: 1 }),
    packed: R.int(0, 99, { label: 'Packed', def: 0 }), category: R.text(30, { label: 'Category' }) }),
};
export const COLLECTIONS = Object.keys(SCHEMAS);
export const PRIVATE = new Set(['outfits', 'packing']);

export function clean(col, input = {}, ctx = {}) {
  const schema = SCHEMAS[col]; if (!schema) return { doc: null, errors: { _: 'Unknown section' } };
  const R = rules(ctx); const fields = schema(R); const doc = {}; const errors = {};
  for (const [k, fn] of Object.entries(fields)) {
    const [val, err] = fn(input[k], k);
    if (err) errors[k] = err; else if (val !== null && val !== undefined) doc[k] = val;
  }
  // ---- cross-field rules ----
  if (col === 'expenses' && !errors.amount) {
    const total = doc.amount; const people = ctx.people || [];
    // payers: [{p, amt}] must be trip members and add up to the total
    let payers = Array.isArray(input.payers) ? input.payers : (input.paidBy ? [{ p: input.paidBy, amt: total }] : []);
    payers = payers.map(x => ({ p: String(x?.p ?? ''), amt: round2(Number(x?.amt)) })).filter(x => x.amt !== 0 || payers.length === 1);
    if (!payers.length) errors.payers = 'Pick who paid';
    else if (payers.some(x => !people.includes(x.p))) errors.payers = 'Paid by: pick a person from the trip';
    else if (payers.some(x => !Number.isFinite(x.amt) || x.amt <= 0)) errors.payers = 'Each payer amount must be more than 0';
    else if (new Set(payers.map(x => x.p)).size !== payers.length) errors.payers = 'Each person can only be listed once as a payer';
    else if (Math.abs(payers.reduce((a, x) => a + x.amt, 0) - total) > 0.01) errors.payers = `Payer amounts must add up to ${total}`;
    else { doc.payers = payers; doc.paidBy = payers.slice().sort((a, b) => b.amt - a.amt)[0].p; }
    if (doc.splitMode === 'amount' && !errors.split) {
      const sh = {}; let sum = 0;
      for (const p of doc.split) { const n = round2(Number(input.shares?.[p])); if (!Number.isFinite(n) || n < 0) { errors.shares = `Enter a valid amount for ${p}`; break; } sh[p] = n; sum += n; }
      if (!errors.shares && Math.abs(sum - total) > 0.01) errors.shares = `Split amounts must add up to ${total} (now ${round2(sum)})`;
      if (!errors.shares) doc.shares = sh;
    } else delete doc.shares;
    if (doc.currency === 'INR') doc.rateINR = 1;
  }
  if (col === 'payments' && !errors.from && !errors.to && doc.from === doc.to) errors.to = 'From and To must be different people';
  if (col === 'payments' && doc.currency === 'INR') doc.rateINR = 1;
  if (col === 'packing' && doc.packed > doc.qty) doc.packed = doc.qty;
  return { doc, errors };
}

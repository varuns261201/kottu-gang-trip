// Turns data/db.json (the data you've been editing locally) into SQL for D1.
// Usage: node worker/export-data.js  -> writes worker/data.sql
const fs = require('fs');
const path = require('path');
const file = path.join(__dirname, '..', 'data', 'db.json');
const db = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : require('../seed.cjs')();
const q = s => "'" + String(s).replace(/'/g, "''") + "'";
const lines = ['DELETE FROM docs;', 'DELETE FROM meta;'];
for (const [col, docs] of Object.entries(db.collections)) for (const d of docs) lines.push(`INSERT INTO docs (col, id, data) VALUES (${q(col)}, ${q(d.id)}, ${q(JSON.stringify(d))});`);
lines.push(`INSERT INTO meta (key, value) VALUES ('settings', ${q(JSON.stringify(db.settings))});`);
lines.push(`INSERT INTO meta (key, value) VALUES ('version', ${q(String(db.version || 1))});`);
fs.writeFileSync(path.join(__dirname, 'data.sql'), lines.join('\n') + '\n');
const n = Object.values(db.collections).reduce((a, c) => a + c.length, 0);
console.log(`Wrote worker/data.sql with ${n} records (version ${db.version}).`);

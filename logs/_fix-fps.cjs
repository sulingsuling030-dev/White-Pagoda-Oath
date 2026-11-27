const fs = require('fs');
const path = require('path');
const p = path.join(__dirname, '..', 'scripts', 'verify-backup.mjs');
let s = fs.readFileSync(p, 'utf8');
const oldS = "const fps = { events: 'fp-events', unlocks: 'fp-unlocks', characters: 'fp-characters', locations: 'fp-locations', calendar: 'fp-calendar', combats: 'fp-combats' };";
const newS = "const fps = { events: 'fp-events', unlocks: 'fp-unlocks', characters: 'fp-characters', locations: 'fp-locations', calendar: 'fp-calendar', combats: 'fp-combats', labels: 'fp-labels', chats: 'fp-chats' };";
const n = s.split(oldS).length - 1;
if (n !== 1) { console.log('MATCH COUNT = ' + n); process.exit(1); }
fs.writeFileSync(p, s.replace(oldS, newS));
console.log('REPLACED OK');

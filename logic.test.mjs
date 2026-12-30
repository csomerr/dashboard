// Run with: node logic.test.mjs
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import * as L from './logic.js';

const T = '2026-12-29'; // a Tuesday
assert.equal(L.addDays('2026-12-31', 1), '2027-01-01');
assert.equal(L.addDays('2027-03-27', 2), '2027-03-29'); // over the clock change
assert.equal(L.weekStart(T), '2026-12-28');
assert.equal(L.weekStart('2027-01-03'), '2026-12-28'); // Sunday belongs to the week before
assert.equal(L.relDate('2026-12-28', T), '1 day overdue');
assert.equal(L.fmtDate(T), 'Tue 29 Dec 2026');

for (const [text, pence] of [['4.5', 450], ['£1,200.50', 120050], ['19.99', 1999], ['1,50', null], ['-5', null], ['0', null], ['', null], ['abc', null], ['1.234', null]])
  assert.equal(L.parsePence(text), pence, text);

const s = L.fresh('2026-12-28');
const task = (id, x) => ({ id, title: id, due: null, goalId: null, waiting: false, who: '', followUp: null, done: null, ...x });
s.tasks = [
  task('late', { due: '2026-12-01' }), task('day7', { due: '2027-01-05' }), task('day8', { due: '2027-01-06' }),
  task('chase', { due: '2027-02-01', waiting: true, who: 'Sam', followUp: '2026-12-30' }),
  task('ticked-today', { due: T, done: T }), task('old', { due: '2026-12-01', done: '2026-12-02' }), task('top', { due: T }), task('undated'),
];
s.top3[T] = ['top'];
assert.deepEqual(L.upcoming(s, T).map(x => x.item.id), ['late', 'ticked-today', 'chase', 'day7']);

const g = { id: 'g', title: 'G', finished: 'f', next: 'n', deadline: '2027-01-01', touched: '2026-12-22', status: 'active', finishedOn: null };
s.goals = [g];
assert.equal(L.isStale(g, T), true);
assert.equal(L.isStale({ ...g, touched: '2026-12-23' }, T), false);
assert.equal(L.isStale({ ...g, status: 'parked' }, T), false);

s.habits = [{ id: 'h', name: 'Gym', target: 3, removed: false }];
for (const d of ['2026-12-27', '2026-12-28', '2027-01-03'])
  s.days[d] = { sleep: 7.5, exercise: true, energy: 3, habits: ['h'], spend: [{ id: 'x', cat: 'fun', pence: 450 }], checkedIn: true };
assert.equal(L.habitCount(s, 'h', T), 2);

// Backup reminder starts on Sunday and stays until a backup is made
assert.equal(L.backupDue(s, '2027-01-02'), false);
assert.equal(L.backupDue(s, '2027-01-03'), true);
assert.equal(L.backupDue(s, '2027-01-05'), true);
assert.equal(L.backupDue({ ...s, lastBackup: '2027-01-03' }, '2027-01-09'), false);
assert.equal(L.backupDue({ ...s, lastBackup: '2027-01-03' }, '2027-01-10'), true);

const file = () => JSON.parse(JSON.stringify({ app: 'life-dashboard', exported: T, ...s }));
assert.deepEqual(L.checkBackup(file()), { ...s, lastBackup: T });
for (const spoil of [f => { f.app = 'x'; }, f => { f.v = 2; }, f => { delete f.tasks; }, f => { f.tasks[0].due = '2026-02-31'; },
  f => { f.days[T] = {}; }, f => { f.goals[0].status = 'x'; }, f => { f.days['2026-12-28'].spend[0].pence = '4'; }, f => { f.top3.x = []; }]) {
  const f = file(); spoil(f);
  assert.throws(() => L.checkBackup(f), Error, String(spoil));
}
assert.throws(() => L.checkBackup(null));

const cal = L.ics(L.eventsFor({ ...s.tasks[3], title: 'Chase, please; ' + '£'.repeat(60) }, T), new Date(2026, 11, 29, 14, 5));
assert.equal(cal.match(/BEGIN:VEVENT/g).length, 2);
assert.match(cal, /DTSTART:20261230T090000\r\n/);
assert.match(cal, /TRIGGER:PT0M/);
assert.ok(cal.replaceAll('\r\n ', '').includes('Chase\\, please\\; ££'));
assert.ok(cal.split('\r\n').every(l => Buffer.byteLength(l) <= 75));
assert.match(L.ics(L.eventsFor(s.tasks[6], T), new Date(2026, 11, 29, 14, 5)), /DTSTART:20261229T150000/);
assert.equal(L.eventsFor(s.tasks[0], T).length, 0);

// Every app file must be in the offline list
const sw = readFileSync(new URL('sw.js', import.meta.url), 'utf8');
for (const f of readdirSync(new URL('.', import.meta.url), { recursive: true }))
  if (/^(icons\/.*|[^/]*\.(html|css|js|webmanifest))$/.test(f) && f !== 'sw.js') assert.ok(sw.includes(`'${f}'`), `${f} missing from sw.js`);
console.log('All checks passed');

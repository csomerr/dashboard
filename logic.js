// The app's rules: dates, money, reminders, backups. No screen code here, so it can be tested on its own.

export const MAX_GOALS = 3;
const STALE_DAYS = 7;

export const fresh = today => ({
  v: 1,
  started: today,
  lastBackup: null,
  goals: [],
  tasks: [],
  habits: [],
  days: {},
  top3: {},
  categories: [
    { id: 'groceries', name: 'Groceries' },
    { id: 'eating-out', name: 'Eating out' },
    { id: 'transport', name: 'Transport' },
    { id: 'bills', name: 'Bills' },
    { id: 'home', name: 'Home' },
    { id: 'health', name: 'Health' },
    { id: 'fun', name: 'Fun' },
    { id: 'other', name: 'Other' },
  ],
});

// Dates are kept as "2026-12-31" text. Arithmetic uses UTC so clock changes can't shift a day.
const pad = n => String(n).padStart(2, '0');
export const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const utc = s => new Date(s + 'T00:00:00Z');
export const addDays = (s, n) => {
  const d = utc(s);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export const diffDays = (a, b) => Math.round((utc(b) - utc(a)) / 864e5);
export const weekStart = s => addDays(s, -((utc(s).getUTCDay() + 6) % 7)); // Monday
export const fmtDate = (s, opts = { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) =>
  new Intl.DateTimeFormat('en-GB', { ...opts, timeZone: 'UTC' }).format(utc(s)).replace(',', '');

export const relDate = (s, today) => {
  const n = diffDays(today, s);
  if (n < 0) return n === -1 ? '1 day overdue' : `${-n} days overdue`;
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  return fmtDate(s);
};

// Money is kept in whole pence, so totals never pick up rounding errors.
export const parsePence = text => {
  const t = text.replace(/[£\s]/g, '');
  if (!/^(\d{1,7}|\d{1,3}(,\d{3}){1,2})(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(Number(t.replace(/,/g, '')) * 100) || null;
};
export const fmtMoney = p => new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' }).format(p / 100);

// A waiting task needs attention on whichever comes first: its follow-up or its due date.
export const taskDate = t => [t.due, t.waiting ? t.followUp : null].filter(Boolean).sort()[0] ?? null;
export const byDate = (a, b) => (taskDate(a) ?? '9999').localeCompare(taskDate(b) ?? '9999');
export const activeGoals = s => s.goals.filter(g => g.status === 'active');
export const isStale = (g, today) => g.status === 'active' && diffDays(g.touched, today) >= STALE_DAYS;

// Overdue or due in the next 7 days. Things ticked today stay visible so a mis-tap can be undone.
export const upcoming = (s, today) => {
  const limit = addDays(today, 7);
  const picked = s.top3[today] ?? [];
  return [
    ...s.tasks
      .filter(t => (!t.done || t.done === today) && !picked.includes(t.id) && taskDate(t) && taskDate(t) <= limit)
      .map(t => ({ kind: 'task', date: taskDate(t), item: t })),
    ...activeGoals(s).filter(g => g.deadline <= limit).map(g => ({ kind: 'goal', date: g.deadline, item: g })),
  ].sort((a, b) => a.date.localeCompare(b.date));
};

export const habitCount = (s, id, date) => {
  const monday = weekStart(date);
  return Array.from({ length: 7 }, (_, i) => s.days[addDays(monday, i)]).filter(d => d?.habits.includes(id)).length;
};

// Due from each Sunday until a backup is made.
export const backupDue = (s, today) => (s.lastBackup ?? s.started) < addDays(weekStart(addDays(today, 1)), -1);

// Throws a plain-English error unless this is a complete, usable backup.
export const checkBackup = data => {
  const isText = x => typeof x === 'string';
  const isDate = x => isText(x) && /^\d{4}-\d\d-\d\d$/.test(x) && !isNaN(utc(x)) && addDays(x, 0) === x;
  const orNull = f => x => x === null || f(x);
  const oneOf = (...xs) => x => xs.includes(x);
  const isBool = oneOf(true, false);
  const listOf = f => x => Array.isArray(x) && x.every(f);
  const isObj = x => x !== null && typeof x === 'object' && !Array.isArray(x);
  const shape = fields => x => isObj(x) && Object.entries(fields).every(([k, f]) => f(x[k]));
  const byDay = f => x => isObj(x) && Object.entries(x).every(([k, v]) => isDate(k) && f(v));
  const between = (lo, hi) => x => typeof x === 'number' && x >= lo && x <= hi;

  if (!isObj(data) || data.app !== 'life-dashboard') throw new Error("That isn't a backup from this app.");
  if (data.v !== 1) throw new Error('That backup was made by a different version of the app.');
  const ok = shape({
    exported: isDate,
    started: isDate,
    goals: listOf(shape({
      id: isText, title: isText, finished: isText, next: isText, deadline: isDate, touched: isDate,
      status: oneOf('active', 'parked', 'finished'), finishedOn: orNull(isDate),
    })),
    tasks: listOf(shape({
      id: isText, title: isText, due: orNull(isDate), goalId: orNull(isText), waiting: isBool,
      who: isText, followUp: orNull(isDate), done: orNull(isDate),
    })),
    habits: listOf(shape({ id: isText, name: isText, target: oneOf(1, 2, 3, 4, 5, 6, 7), removed: isBool })),
    categories: listOf(shape({ id: isText, name: isText })),
    top3: byDay(listOf(isText)),
    days: byDay(shape({
      sleep: orNull(between(0, 24)), exercise: orNull(isBool), energy: orNull(oneOf(1, 2, 3, 4, 5)),
      habits: listOf(isText), checkedIn: isBool,
      spend: listOf(shape({ id: isText, cat: isText, pence: x => Number.isSafeInteger(x) && x > 0 })),
    })),
  })(data);
  if (!ok) throw new Error('That backup file is damaged or incomplete.');
  const { app, exported, ...state } = data;
  return { ...state, lastBackup: exported };
};

// Calendar events for a task or goal. Dates already gone are left out.
export const eventsFor = (item, today) =>
  (item.deadline
    ? [{ id: item.id + '-goal', date: item.deadline, title: `Goal deadline: ${item.title}` }]
    : [
        item.due && { id: item.id + '-due', date: item.due, title: `Due: ${item.title}` },
        item.waiting && item.followUp &&
          { id: item.id + '-follow', date: item.followUp, title: `Follow up with ${item.who}: ${item.title}` },
      ].filter(Boolean)
  ).filter(e => e.date >= today);

const fold = line => { // calendar files allow at most 75 bytes per line
  let out = '', size = 0;
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length;
    if (size + n > 74) { out += '\r\n '; size = 1; }
    out += ch;
    size += n;
  }
  return out;
};

export const ics = (events, now) => {
  const text = s => s.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, ' ');
  const stamp = now.toISOString().replace(/[-:]|\.\d+/g, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Life Dashboard//EN', 'METHOD:PUBLISH'];
  for (const e of events) {
    // 9am, or the next full hour when it is for today and 9am has gone.
    const hour = e.date === iso(now) ? Math.min(23, Math.max(9, now.getHours() + 1)) : 9;
    const start = `${e.date.replaceAll('-', '')}T${pad(hour)}`;
    lines.push(
      'BEGIN:VEVENT', `UID:${e.id}-${e.date}@life-dashboard`, `DTSTAMP:${stamp}`,
      `DTSTART:${start}0000`, `DTEND:${start}1500`, `SUMMARY:${text(e.title)}`,
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${text(e.title)}`, 'TRIGGER:PT0M', 'END:VALARM',
      'END:VEVENT');
  }
  return [...lines, 'END:VCALENDAR', ''].map(fold).join('\r\n');
};

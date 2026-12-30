import {
  MAX_GOALS, fresh, iso, addDays, diffDays, fmtDate, relDate, parsePence, fmtMoney, taskDate, byDate,
  activeGoals, isStale, upcoming, habitCount, backupDue, checkBackup, eventsFor, ics,
} from './logic.js';

const KEY = 'life-dashboard';
const $ = s => document.querySelector(s);
const main = $('#main'), sheet = $('#sheet');
const esc = x => String(x ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const now = () => iso(new Date());

/* ---------- Saving ---------- */

const load = () => {
  const raw = localStorage.getItem(KEY);
  if (!raw) return fresh(now());
  try {
    return { ...fresh(now()), ...JSON.parse(raw) };
  } catch {
    localStorage.setItem(KEY + '-unreadable', raw); // never overwrite data we couldn't read
    alert('Your saved data could not be read. Restore your latest backup from the Backup button.');
    return fresh(now());
  }
};

const save = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    return true;
  } catch {
    alert("Your phone couldn't save that change. Make a backup now, then free up some storage.");
    return false;
  }
};

let state = load();
const ui = { tab: 'today', date: now(), checkDate: now(), amount: '', error: '', pickDate: '', pending: null };

const task = id => state.tasks.find(t => t.id === id);
const goal = id => state.goals.find(g => g.id === id);
const habits = () => state.habits.filter(h => !h.removed);
const day = date => (state.days[date] ??=
  { sleep: null, exercise: null, energy: null, habits: [], spend: [], checkedIn: false });
const top3 = date => (state.top3[date] ?? []).map(task).filter(Boolean);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/* ---------- Pieces of screen ---------- */

const icon = {
  today: '<path d="M4 11 12 4l8 7v9H4z"/><path d="m9 14 2 2 4-4"/>',
  goals: '<path d="M6 21V4h12l-3 4 3 4H6"/>',
  tasks: '<path d="m4 6 1.5 1.5L8 5M4 12l1.5 1.5L8 11M4 18l1.5 1.5L8 17M12 6h8M12 12h8M12 18h8"/>',
  calendar: '<path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M12 12.5v5M9.5 15h5"/>',
};
const svg = name => `<svg viewBox="0 0 24 24" aria-hidden="true">${icon[name]}</svg>`;

const tick = (act, id, on, label) =>
  `<button class="tick" role="checkbox" aria-checked="${on}" aria-label="${esc(label)}" data-act="${act}" data-id="${esc(id)}"><span>✓</span></button>`;

const calButton = item => eventsFor(item, now()).length
  ? `<button class="icon" data-act="calendar" data-id="${esc(item.id)}" aria-label="Add to calendar: ${esc(item.title)}">${svg('calendar')}</button>` : '';

const when = (label, date) =>
  `<span class="small ${date < now() ? 'late' : 'soft'}">${label === 'Due' && date < now() ? '' : esc(label)} ${relDate(date, now())}</span>`;

const taskRow = t => `<li class="row ${t.done ? 'done' : ''}">
  ${tick('toggleTask', t.id, !!t.done, `Done: ${t.title}`)}
  <button class="body" data-act="editTask" data-id="${esc(t.id)}">
    <span class="title">${esc(t.title)}</span>
    ${t.done ? `<span class="small soft">Done ${fmtDate(t.done)}</span>` : `
      ${t.waiting ? when(`Waiting on ${t.who}, follow up`, t.followUp) : ''}
      ${t.due ? when('Due', t.due) : ''}`}
    ${t.goalId && goal(t.goalId) ? `<span class="small soft">Goal: ${esc(goal(t.goalId).title)}</span>` : ''}
  </button>
  ${t.done ? '' : calButton(t)}
</li>`;

const goalRow = g => `<li class="row">
  <span class="icon">${svg('goals')}</span>
  <button class="body" data-act="tab" data-id="goals"><span class="title">${esc(g.title)}</span>${when('Goal deadline', g.deadline)}</button>
  ${calButton(g)}
</li>`;

const rows = items => `<ul class="rows">${items.join('')}</ul>`;

/* ---------- Today ---------- */

const todayView = () => {
  const t = now(), picks = top3(t), due = upcoming(state, t);
  const needsInstall = /iPhone|iPad/.test(navigator.userAgent) && !navigator.standalone;
  return `
  <header><h1>${fmtDate(t, { weekday: 'long', day: 'numeric', month: 'long' })}</h1>
    <button class="link" data-act="backupSheet">Backup</button></header>
  ${needsInstall ? `<div class="notice"><strong>Add this to your home screen before you enter anything.</strong>
    Tap Share, then Add to Home Screen. Safari and the home screen app keep separate data.</div>` : ''}
  ${backupDue(state, t) ? `<div class="notice"><strong>Weekly backup due.</strong> Your data is only on this phone.
    <button class="btn wide" data-act="backup">Save a backup</button></div>` : ''}
  <section class="top3">
    <div class="head"><h2>Top 3 today</h2>${picks.length ? `<button class="link" data-act="pick" data-id="${t}">Change</button>` : ''}</div>
    ${picks.length ? rows(picks.map(taskRow))
      : `<p class="soft">Choose the three things that matter most.</p>
         <div class="buttons"><button class="btn" data-act="pick" data-id="${t}">Choose top 3</button></div>`}
  </section>
  <section><h2 class="head">Overdue and next 7 days</h2>
    ${due.length ? rows(due.map(d => d.kind === 'task' ? taskRow(d.item) : goalRow(d.item)))
      : `<p class="empty">Nothing ${picks.length ? 'else ' : ''}due by ${fmtDate(addDays(t, 7))}.</p>`}
  </section>
  <section><div class="head"><h2>Habits</h2><button class="link" data-act="habitSheet">${habits().length ? 'Edit' : 'Add a habit'}</button></div>
    ${habits().length ? rows(habits().map(h => {
      const n = habitCount(state, h.id, t), on = !!state.days[t]?.habits.includes(h.id);
      return `<li class="row">${tick('toggleHabit', h.id, on, h.name)}
        <span class="body"><span class="title">${esc(h.name)}</span>
        <span class="small soft">${n} of ${h.target} this week${n >= h.target ? ', target met' : ''}</span></span></li>`;
    })) : '<p class="empty">No habits yet. Give each one a target of 1 to 7 days a week.</p>'}
  </section>
  <div class="bar"><button class="btn primary wide" data-act="openCheckin">${state.days[t]?.checkedIn ? "Edit today's check-in" : 'Daily check-in'}</button></div>`;
};

/* ---------- Daily check-in ---------- */

const sleepShown = date => state.days[date]?.sleep
  ?? Object.keys(state.days).sort().reverse().map(d => state.days[d].sleep).find(s => s !== null) ?? 8;

const option = (act, id, on, label) =>
  `<button class="opt" aria-pressed="${on}" data-act="${act}" data-id="${esc(id)}">${esc(label)}</button>`;

const checkinView = () => {
  const date = ui.checkDate, t = now(), d = state.days[date] ?? { habits: [], spend: [] }, next = addDays(date, 1);
  const sleep = sleepShown(date), picks = top3(next);
  const catName = id => state.categories.find(c => c.id === id)?.name ?? 'Other';
  return `
  <header><h1>Daily check-in</h1><button class="link" data-act="tab" data-id="today">Close</button></header>
  <div class="options">
    ${option('checkDate', addDays(t, -1), date !== t, 'Yesterday')}${option('checkDate', t, date === t, 'Today')}</div>
  <section><div class="head"><h2><label for="sleep">Sleep the night before</label></h2><output for="sleep" id="sleep-out">${sleep} hours</output></div>
    <input type="range" id="sleep" min="0" max="14" step="0.5" value="${sleep}" aria-valuetext="${sleep} hours"></section>
  <section><h2>Did you exercise?</h2><div class="options">
    ${option('exercise', 'yes', d.exercise === true, 'Yes')}${option('exercise', 'no', d.exercise === false, 'No')}</div></section>
  <section><h2>Energy</h2><div class="options">${[1, 2, 3, 4, 5].map(n => option('energy', n, d.energy === n, n)).join('')}</div>
    <div class="scale small soft"><span>Low</span><span>High</span></div></section>
  <section><h2>Habits done</h2>${habits().length
    ? `<div class="wrap">${habits().map(h => option('checkHabit', h.id, d.habits.includes(h.id), h.name)).join('')}</div>`
    : '<p class="soft">No habits yet. You can add some on the Today screen.</p>'}</section>
  <section><h2><label for="amount">Any spending?</label></h2>
    <p class="soft small">Type an amount, then tap what it was for.</p>
    <input class="text" id="amount" inputmode="decimal" autocomplete="off" placeholder="£0.00" value="${esc(ui.amount)}">
    ${ui.error ? `<p class="error" role="alert">${esc(ui.error)}</p>` : ''}
    <div class="wrap">${state.categories.map(c => `<button class="opt" data-act="addSpend" data-id="${esc(c.id)}">${esc(c.name)}</button>`).join('')}</div>
    ${d.spend.length ? `<br>${rows(d.spend.map(s => `<li class="row"><span class="body">${esc(catName(s.cat))}: <strong>${fmtMoney(s.pence)}</strong></span>
      <button class="link danger" data-act="removeSpend" data-id="${esc(s.id)}" aria-label="Remove ${esc(catName(s.cat))} ${fmtMoney(s.pence)}">Remove</button></li>`))}` : ''}</section>
  <section><div class="head"><h2>${date === t ? "Tomorrow's" : "Today's"} top 3</h2>
    <button class="link" data-act="pick" data-id="${next}">${picks.length ? 'Change' : 'Choose'}</button></div>
    ${picks.length ? rows(picks.map((p, i) => `<li class="row"><span class="icon">${i + 1}</span><span class="body">${esc(p.title)}</span></li>`))
      : '<p class="empty">Not chosen yet.</p>'}</section>
  <div class="bar"><button class="btn primary wide" data-act="finishCheckin">Finish check-in</button></div>`;
};

/* ---------- Goals ---------- */

const goalCard = g => `<li class="card">
  <h2>${esc(g.title)}</h2>
  ${isStale(g, now()) ? `<p class="flag">Untouched for ${diffDays(g.touched, now())} days</p>` : ''}
  <dl>
    <div><dt>Next action</dt><dd class="next">${esc(g.next)}</dd></div>
    <div><dt>Finished means</dt><dd>${esc(g.finished)}</dd></div>
    <div><dt>${g.status === 'finished' ? 'Finished on' : 'Deadline'}</dt><dd>${g.status === 'finished' ? fmtDate(g.finishedOn)
      : `${fmtDate(g.deadline)}${g.deadline < now() ? ` <span class="late">(${relDate(g.deadline, now())})</span>` : ''}`}</dd></div>
  </dl>
  <div class="buttons">${g.status === 'active' ? `
    <button class="btn primary" data-act="finishGoal" data-id="${esc(g.id)}">Finish</button>
    <button class="btn" data-act="parkGoal" data-id="${esc(g.id)}">Park</button>`
    : `<button class="btn" data-act="resumeGoal" data-id="${esc(g.id)}">Make active</button>`}
    <button class="btn" data-act="editGoal" data-id="${esc(g.id)}">Edit</button></div>
  ${g.status === 'active' && eventsFor(g, now()).length
    ? `<div class="buttons"><button class="btn" data-act="calendar" data-id="${esc(g.id)}">Add to calendar</button></div>` : ''}
</li>`;

const goalsView = () => {
  const active = activeGoals(state), of = s => state.goals.filter(g => g.status === s);
  const more = (label, list) => list.length
    ? `<section><details data-key="${label}"><summary>${label} (${list.length})</summary><ul>${list.map(goalCard).join('')}</ul></details></section>` : '';
  return `<header><h1>Goals</h1><span class="soft">${active.length} of ${MAX_GOALS} active</span></header>
  ${active.length ? `<ul>${active.map(goalCard).join('')}</ul>`
    : '<p class="empty">No active goals. Start with one thing you want to finish.</p>'}
  ${more('Parked', of('parked'))}${more('Finished', of('finished'))}
  <div class="bar"><button class="btn primary wide" data-act="newGoal">Add a goal</button></div>`;
};

/* ---------- Tasks ---------- */

const tasksView = () => {
  const open = state.tasks.filter(t => !t.done).sort(byDate);
  const late = open.filter(t => taskDate(t) && taskDate(t) < now()), rest = open.filter(t => !late.includes(t));
  const done = state.tasks.filter(t => t.done).sort((a, b) => b.done.localeCompare(a.done));
  const group = (label, list) => list.length ? `<section><h2 class="head">${label}</h2>${rows(list.map(taskRow))}</section>` : '';
  return `<header><h1>Tasks</h1><span class="soft">${open.length} to do</span></header>
  ${open.length ? '' : '<p class="empty">Nothing to do. Add a task as soon as you think of it.</p>'}
  ${group('Overdue', late)}${group('To do', rest.filter(t => !t.waiting))}${group('Waiting on someone', rest.filter(t => t.waiting))}
  ${done.length ? `<section><details data-key="done"><summary>Done (${done.length})</summary>${rows(done.map(taskRow))}</details></section>` : ''}
  <div class="bar"><button class="btn primary wide" data-act="newTask">Add a task</button></div>`;
};

/* ---------- Drawing ---------- */

const views = { today: todayView, checkin: checkinView, goals: goalsView, tasks: tasksView };

// Redrawing replaces every button, so put keyboard and VoiceOver focus back where it was.
const draw = (el, html) => {
  const f = el.contains(document.activeElement) ? document.activeElement : null;
  const back = f?.id ? `#${f.id}` : f?.dataset.act
    ? `[data-act="${f.dataset.act}"]${f.dataset.id ? `[data-id="${CSS.escape(f.dataset.id)}"]` : ''}` : null;
  const opened = [...el.querySelectorAll('details[open]')].map(d => d.dataset.key);
  el.innerHTML = html;
  el.querySelectorAll('details').forEach(d => { d.open = opened.includes(d.dataset.key); });
  if (back) el.querySelector(back)?.focus({ preventScroll: true });
};

const render = () => {
  draw(main, views[ui.tab]());
  const stale = state.goals.some(g => isStale(g, now()));
  draw($('#nav'), [['today', 'Today'], ['goals', 'Goals'], ['tasks', 'Tasks']].map(([id, name]) =>
    `<button data-act="tab" data-id="${id}" ${ui.tab === id || (id === 'today' && ui.tab === 'checkin') ? 'aria-current="page"' : ''}
      ${id === 'goals' && stale ? 'aria-label="Goals, one needs attention"' : ''}>
      ${svg(id)}${name}${id === 'goals' && stale ? '<span class="dot"></span>' : ''}</button>`).join(''));
};

const go = tab => { ui.tab = tab; ui.amount = ui.error = ''; render(); scrollTo(0, 0); main.focus({ preventScroll: true }); };
const commit = () => { save(); render(); };

let toastTimer;
const toast = text => {
  $('#toast').textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('#toast').textContent = ''; }, 3500);
};

/* ---------- Pop-up sheets ---------- */

const openSheet = (title, body) => {
  draw(sheet, `<div class="head"><h2 id="sheet-title">${esc(title)}</h2><button class="link" data-act="closeSheet">Close</button></div>${body}`);
  if (!sheet.open) { sheet.showModal(); sheet.scrollTop = 0; }
};

const field = (label, name, value, attrs = '', hint = '') =>
  `<label class="field">${label}${hint ? `<small>${hint}</small>` : ''}<input name="${name}" value="${esc(value)}" ${attrs}></label>`;
const TEXT = 'required maxlength="200" pattern=".*\\S.*" title="Please fill this in" autocomplete="off"';

const formEnd = (item, del) => `<div class="buttons">
  ${item ? `<button type="button" class="btn danger" data-act="${del}" data-id="${esc(item.id)}">Delete</button>` : ''}
  <button class="btn primary">Save</button></div></form>`;

const goalForm = g => openSheet(g ? 'Edit goal' : 'New goal', `<form data-form="goal" data-id="${esc(g?.id)}">
  ${field('Goal', 'title', g?.title, TEXT)}
  ${field('What does "finished" look like?', 'finished', g?.finished, TEXT, 'Something you could answer yes or no to.')}
  ${field('Deadline', 'deadline', g?.deadline, 'type="date" required')}
  ${field('One next action', 'next', g?.next, TEXT, 'The smallest step that moves it forward.')}
  ${formEnd(g, 'deleteGoal')}`);

const taskForm = t => {
  const goals = state.goals.filter(g => g.status === 'active' || g.id === t?.goalId);
  openSheet(t ? 'Edit task' : 'New task', `<form data-form="task" data-id="${esc(t?.id)}">
  ${field('Task', 'title', t?.title, TEXT)}
  ${field('Due date (optional)', 'due', t?.due, 'type="date"')}
  ${goals.length ? `<label class="field">Goal (optional)<select name="goalId"><option value="">None</option>
    ${goals.map(g => `<option value="${esc(g.id)}" ${g.id === t?.goalId ? 'selected' : ''}>${esc(g.title)}</option>`).join('')}</select></label>` : ''}
  <label class="switch">Waiting on someone<input type="checkbox" name="waiting" ${t?.waiting ? 'checked' : ''}></label>
  <fieldset id="waiting" ${t?.waiting ? '' : 'hidden disabled'}>
    ${field('Who?', 'who', t?.who, TEXT)}
    ${field('Follow up on', 'followUp', t?.followUp ?? addDays(now(), 7), 'type="date" required')}
  </fieldset>
  ${formEnd(t, 'deleteTask')}`);
};

const habitSheet = () => openSheet('Habits', `
  ${habits().length ? rows(habits().map(h => `<li class="row"><button class="body" data-act="editHabit" data-id="${esc(h.id)}">
    <span class="title">${esc(h.name)}</span><span class="small soft">${plural(h.target, 'day')} a week. Tap to edit</span></button></li>`)) : ''}
  <div class="buttons"><button class="btn primary" data-act="newHabit">Add a habit</button></div>`);

const habitForm = h => openSheet(h ? 'Edit habit' : 'New habit', `<form data-form="habit" data-id="${esc(h?.id)}">
  ${field('Habit', 'name', h?.name, TEXT)}
  <fieldset><legend class="switch">Days a week</legend><div class="options">${[1, 2, 3, 4, 5, 6, 7].map(n =>
    `<label class="opt"><input type="radio" name="target" value="${n}" ${n === (h?.target ?? 7) ? 'checked' : ''}>${n}</label>`).join('')}</div></fieldset>
  ${formEnd(h, 'deleteHabit')}`);

const pickSheet = () => {
  const date = ui.pickDate, ids = top3(date).map(t => t.id), full = ids.length >= 3;
  const list = state.tasks.filter(t => !t.done || ids.includes(t.id)).sort(byDate);
  openSheet(`Top 3 for ${relDate(date, now())}`, `
  <p class="soft">${full ? 'All three chosen. Tap one to swap it out.' : `${ids.length} of 3 chosen.`}</p>
  ${full ? '' : `<form data-form="pickNew">${field('Type a new task', 'title', '', TEXT)}
    <div class="buttons"><button class="btn">Add to top 3</button></div></form>`}
  ${list.length ? `<ul class="rows">${list.map(t => `<li class="row"><button class="body opt" data-act="togglePick" data-id="${esc(t.id)}"
    aria-pressed="${ids.includes(t.id)}" ${full && !ids.includes(t.id) ? 'disabled' : ''}><span class="title">${esc(t.title)}</span>
    ${taskDate(t) ? `<span class="small">${relDate(taskDate(t), now())}</span>` : ''}</button></li>`).join('')}</ul>` : ''}
  <div class="buttons"><button class="btn primary" data-act="closeSheet">Done</button></div>`);
};

// Shown when a fourth goal is attempted. ui.pending says what to carry on with once there is room.
const fullSheet = () => openSheet('You already have 3 active goals', `
  <p>Finish or park one to make room.</p>
  ${activeGoals(state).map(g => `<div class="card"><strong>${esc(g.title)}</strong><div class="buttons">
    <button class="btn primary" data-act="finishGoal" data-id="${esc(g.id)}">Finish</button>
    <button class="btn" data-act="parkGoal" data-id="${esc(g.id)}">Park</button></div></div>`).join('')}`);

const withRoom = then => {
  if (activeGoals(state).length < MAX_GOALS) return then();
  ui.pending = then;
  fullSheet();
};
const roomMade = () => {
  commit();
  const then = ui.pending;
  ui.pending = null;
  if (then) then();
};

const backupSheet = () => openSheet('Backup', `
  <p>${state.lastBackup ? `Last backup: ${fmtDate(state.lastBackup)}.` : 'You haven\'t made a backup yet.'}</p>
  <p class="soft">Your data is only on this phone. The backup file can be read by anyone who opens it, so keep it somewhere private.</p>
  <div class="buttons"><button class="btn primary" data-act="backup">Save a backup</button></div>
  <label class="field">Restore from a backup<small>This replaces everything in the app now.</small>
    <input type="file" id="restore" accept=".json,application/json"></label>`);

/* ---------- Files ---------- */

const download = file => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
};

const backup = async () => {
  const t = now();
  const file = new File([JSON.stringify({ app: KEY, exported: t, ...state }, null, 1)], `life-dashboard-backup-${t}.json`, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
    } catch (e) {
      if (e.name === 'AbortError') return; // cancelled, so it doesn't count as backed up
      download(file);
    }
  } else download(file);
  state.lastBackup = t;
  if (sheet.open) sheet.close();
  commit();
  toast('Backup made. Check you can see the file.');
};

const restore = async input => {
  try {
    let data;
    try { data = JSON.parse(await input.files[0].text()); } catch { throw new Error("That file couldn't be read as a backup."); }
    const restored = checkBackup(data);
    if (!confirm(`Replace everything in the app with the backup from ${fmtDate(restored.lastBackup)}? It has ${plural(restored.goals.length, 'goal')}, ${plural(restored.tasks.length, 'task')} and ${plural(Object.keys(restored.days).length, 'day')} of entries.`)) return;
    const before = state;
    state = { ...fresh(now()), ...restored };
    if (!save()) { state = before; return; }
    sheet.close();
    go('today');
    toast('Backup restored.');
  } catch (e) {
    alert(`${e.message} Nothing has been changed.`);
  } finally {
    input.value = '';
  }
};

/* ---------- What each button does ---------- */

const flip = (list, id) => list.includes(id) ? list.filter(x => x !== id) : [...list, id];
const newTask = fields => {
  const t = { id: crypto.randomUUID(), title: '', due: null, goalId: null, waiting: false, who: '', followUp: null, done: null, ...fields };
  state.tasks.push(t);
  return t;
};

const actions = {
  tab: go,
  closeSheet: () => sheet.close(),

  toggleTask: id => {
    const t = task(id);
    t.done = t.done ? null : now();
    if (t.done && goal(t.goalId)) goal(t.goalId).touched = now();
    commit();
  },
  newTask: () => taskForm(),
  editTask: id => taskForm(task(id)),
  deleteTask: id => {
    if (!confirm(`Delete "${task(id).title}"?`)) return;
    state.tasks = state.tasks.filter(t => t.id !== id);
    for (const d in state.top3) state.top3[d] = state.top3[d].filter(x => x !== id);
    sheet.close();
    commit();
  },

  newGoal: () => withRoom(() => goalForm()),
  editGoal: id => goalForm(goal(id)),
  finishGoal: id => {
    const g = goal(id);
    if (!confirm(`Is this true? "${g.finished}"`)) return;
    Object.assign(g, { status: 'finished', finishedOn: now(), touched: now() });
    if (sheet.open) sheet.close();
    toast(`Finished: ${g.title}`);
    roomMade();
  },
  parkGoal: id => {
    goal(id).status = 'parked';
    if (sheet.open) sheet.close();
    roomMade();
  },
  resumeGoal: id => withRoom(() => {
    Object.assign(goal(id), { status: 'active', finishedOn: null, touched: now() });
    commit();
  }),
  deleteGoal: id => {
    if (!confirm(`Delete "${goal(id).title}"? Its tasks will stay in your list.`)) return;
    state.goals = state.goals.filter(g => g.id !== id);
    state.tasks.forEach(t => { if (t.goalId === id) t.goalId = null; });
    sheet.close();
    commit();
  },

  habitSheet: () => habits().length ? habitSheet() : habitForm(),
  newHabit: () => habitForm(),
  editHabit: id => habitForm(state.habits.find(h => h.id === id)),
  deleteHabit: id => {
    const h = state.habits.find(x => x.id === id);
    if (!confirm(`Delete "${h.name}"? Days you've already ticked are kept for your progress history.`)) return;
    h.removed = true;
    sheet.close();
    commit();
  },
  toggleHabit: id => { const d = day(now()); d.habits = flip(d.habits, id); commit(); },

  openCheckin: () => { ui.checkDate = now(); go('checkin'); },
  checkDate: date => { ui.checkDate = date; render(); },
  exercise: v => { day(ui.checkDate).exercise = v === 'yes'; commit(); },
  energy: n => { day(ui.checkDate).energy = Number(n); commit(); },
  checkHabit: id => { const d = day(ui.checkDate); d.habits = flip(d.habits, id); commit(); },
  addSpend: cat => {
    const pence = parsePence(ui.amount);
    ui.error = pence ? '' : 'Type an amount first, like 4.50.';
    if (pence) {
      day(ui.checkDate).spend.push({ id: crypto.randomUUID(), cat, pence });
      ui.amount = '';
    }
    commit();
  },
  removeSpend: id => { const d = day(ui.checkDate); d.spend = d.spend.filter(s => s.id !== id); commit(); },
  finishCheckin: () => {
    if (ui.amount.trim()) {
      ui.error = 'Tap a category for this amount, or clear it.';
      render();
      $('#amount').focus();
      return;
    }
    const sleep = sleepShown(ui.checkDate);
    Object.assign(day(ui.checkDate), { sleep, checkedIn: true });
    save();
    go('today');
    toast('Check-in saved.');
  },

  pick: date => { ui.pickDate = date; pickSheet(); },
  togglePick: id => {
    const ids = flip(top3(ui.pickDate).map(t => t.id), id);
    if (ids.length > 3) return;
    state.top3[ui.pickDate] = ids;
    commit();
    pickSheet();
  },

  calendar: id => {
    const item = task(id) ?? goal(id);
    download(new File([ics(eventsFor(item, now()), new Date())], 'reminder.ics', { type: 'text/calendar' }));
  },
  backupSheet,
  backup,
};

const forms = {
  goal: (f, id) => {
    const fields = { title: f.title.trim(), finished: f.finished.trim(), deadline: f.deadline, next: f.next.trim(), touched: now() };
    if (id) Object.assign(goal(id), fields);
    else state.goals.push({ id: crypto.randomUUID(), status: 'active', finishedOn: null, ...fields });
  },
  task: (f, id) => {
    const waiting = !!f.waiting;
    const fields = {
      title: f.title.trim(), due: f.due || null, goalId: f.goalId || null, waiting,
      who: waiting ? f.who.trim() : '', followUp: waiting ? f.followUp : null,
    };
    if (id) Object.assign(task(id), fields);
    else newTask(fields);
  },
  habit: (f, id) => {
    const fields = { name: f.name.trim(), target: Number(f.target) };
    if (id) Object.assign(state.habits.find(h => h.id === id), fields);
    else state.habits.push({ id: crypto.randomUUID(), removed: false, ...fields });
  },
  pickNew: f => { state.top3[ui.pickDate] = [...top3(ui.pickDate).map(t => t.id), newTask({ title: f.title.trim() }).id]; },
};

document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (b) actions[b.dataset.act](b.dataset.id);
});

document.addEventListener('submit', e => {
  e.preventDefault();
  const { form, id } = e.target.dataset;
  forms[form](Object.fromEntries(new FormData(e.target)), id);
  if (form === 'pickNew') pickSheet(); else sheet.close();
  commit();
});

document.addEventListener('input', e => {
  if (e.target.id === 'amount') ui.amount = e.target.value;
  if (e.target.id === 'sleep') {
    day(ui.checkDate).sleep = Number(e.target.value);
    $('#sleep-out').textContent = `${e.target.value} hours`;
    e.target.setAttribute('aria-valuetext', `${e.target.value} hours`);
  }
  if (e.target.name === 'waiting') $('#waiting').hidden = $('#waiting').disabled = !e.target.checked;
});

document.addEventListener('change', e => {
  if (e.target.id === 'sleep') save();
  if (e.target.id === 'restore' && e.target.files[0]) restore(e.target);
});

// Closing the "3 active goals" sheet without choosing abandons the fourth goal.
sheet.addEventListener('close', () => { if (activeGoals(state).length >= MAX_GOALS) ui.pending = null; });

// iPhones keep apps asleep for days, so redraw if the date has changed since.
document.addEventListener('visibilitychange', () => {
  if (document.hidden || ui.date === now()) return;
  ui.date = now();
  if (ui.checkDate < addDays(now(), -1)) ui.checkDate = now();
  render();
});
addEventListener('storage', e => { if (e.key === KEY) { state = load(); render(); } });

render();
navigator.serviceWorker?.register('sw.js');
navigator.storage?.persist?.();

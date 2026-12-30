# Life Dashboard

A personal dashboard for goals, tasks, habits and daily check-ins. It installs to a phone's home screen and works offline.

Everything you enter stays in the browser storage on your own phone. None of it is in this repository, and backup files should never be added to it.

- `index.html`, `style.css`: the page and how it looks
- `app.js`: the screens and buttons
- `logic.js`: rules for dates, money, reminders and backups
- `sw.js`: keeps a copy on the phone for offline use. Change `VERSION` in it whenever any file changes
- `logic.test.mjs`: checks for the rules. Run with `node logic.test.mjs`

To try it on a computer, run `python3 -m http.server` in this folder and open http://localhost:8000

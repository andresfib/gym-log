# Gym log

A gym log for the iPhone that needs no app store, account or server. It is a web page you add to
your Home Screen. It works offline, and your log stays on your phone.

- **Calendar:** logged and planned workouts, one entry per workout on each day.
- **Programs:** each program holds several workouts, and each workout holds sets of one or more
  exercises with reps or time, and weight if needed.
- **Logging:** reps come from the program and weight from last time. Tick a round to start the rest
  timer.
- **Exercises:** max weight, max reps and history of everything you have done, with instructions.
- **Backup:** one file you save where you like, such as iCloud Drive, and can restore or combine.

## Put it on your iPhone

Open <https://andresfib.github.io/gym-log/> in Safari, tap Share, then Add to Home Screen. Log from the Home Screen app,
because it keeps its own log, separate from the page in Safari. Deleting the app deletes the log, so
save a backup now and then.

## Work on it

There are no dependencies to install. You need Node 22 and Python 3.

```sh
npm start        # the app at http://localhost:8000, without offline support
npm test
npm run build    # makes dist/, the folder to host, with offline support
```

| File                | What it does                                            |
| ------------------- | ------------------------------------------------------- |
| `app/js/model.js`   | The log's data, calculations, backup format and merging |
| `app/js/store.js`   | Saves the log in the browser's IndexedDB                |
| `app/js/views.js`   | Builds each screen                                      |
| `app/js/actions.js` | What each button and field does                         |
| `app/js/main.js`    | Starts the app, redraws, saves, and handles updates     |
| `app/sw.js`         | Keeps the app available offline                         |

Every push to `main` is tested and published to GitHub Pages. Phones offer the new version the next
time the app opens.

Each program and workout entry is saved as a separate record with the time it last changed, and
deletions are recorded too. Backups are combined record by record with the newest winning, so sync
between devices can be added later without changing the format.

## Credits

- Exercise names and instructions: [free-exercise-db](https://github.com/yuhonas/free-exercise-db),
  released into the public domain. Its photos are not used, because their copyright is unclear.
- More exercises, with our own instructions, are in `scripts/own-exercises.json`.
- Fonts: [Barlow](https://github.com/jpt/barlow), under the [SIL Open Font License](app/fonts/OFL.txt).

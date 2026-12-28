# Health Log

A personal health logger that runs as one static page (installable to the iPhone home screen).

- **Today**: level and streak, daily quests, a quick check-in, trackers for junk food, alcohol and movement, loose ends to fill in, food totals and the next session. "Log spasm" is in the top bar of every tab.
- **Train** (plan.js): 5 sessions a week (treadmill incline or elliptical every session, McGill Big 3 in descending pyramids, neutral-spine core strength twice a week), 3 phases, stretching, flare mode and single recovery days. Every set is logged as reps × kg, reps × seconds or metres × kg. Apple Health import (steps, active energy, exercise minutes, resting HR, HRV, workouts) through an iOS Shortcut that copies "key: value" lines to the clipboard.
- **Food** (food.js): calories and macros by meal, library with favourites, search, barcode scanning (bundled ZXing, Apache-2.0, in vendor/), custom foods, weight log. Optional photo estimates (photo.js), with your own Anthropic API key or by copy and paste through the Claude app; you check every number before it is saved.
- **Progress** (calendar.js): month calendar of the trackers, 60-day trends, all entries.
- **Trophies** (game.js, gameui.js): XP, levels, streaks and trophies, worked out from the log each time and never stored. Rules put safety first: a flare day with a check-in earns as much as the best training day, symptom and mood scores never change points, and there are no points for eating less. Can be hidden in Settings.
- **Full check-in**: function rating, tap-on-body maps for psoriasis and pain, back and inflammatory details, mood, sleep, weekly PHQ-2 and GAD-2.

## Data and privacy

Entries are stored in the browser's localStorage on the device (key `backlog.v1`, kept from the original Back Log so older entries carry over). This repository holds no personal data. Use Export CSV or Backup (JSON) in Settings to keep copies; Restore accepts backups from every earlier version and only adds what is missing.

What leaves the device, and only when you use the feature:

- Food search: the words or barcode, to USDA FoodData Central and Open Food Facts.
- Photo estimates with your own key: the photo and your note, to Anthropic. The key stays on that device and is not in sync or backups.
- Sync (sync.js): one file, encrypted on the device with your passphrase (PBKDF2-SHA256 + AES-256-GCM), in a private Dropbox app folder. Dropbox only sees ciphertext.

The page's Content-Security-Policy lists every host it may contact.

## Code

Plain HTML, CSS and JavaScript, no build step. index.html holds the page and shared helpers, today.js the Today screen, app.css all styles. sw.js keeps the app working offline: when a file is added, add it to `SHELL` there. For every release, bump `CACHE` and the matching `?v=` numbers in sw.js and index.html, so a new page never loads old scripts. Tests are in tests/ and run with Node's built-in test runner.

Food data: built-in Canadian Nutrient File 2015 (data/cnf.json, Health Canada; © His Majesty the King in Right of Canada, reproduced for non-commercial personal use; converted from the CNF CSV files to per-100 g values with household portions), a short list of common foods, USDA FoodData Central, and Open Food Facts (ODbL) for packaged products and barcodes.

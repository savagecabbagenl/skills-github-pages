# Health Log

A personal health logger that runs as one static page (installable to the iPhone home screen).

- Daily check-in: function rating (0–10), tap-on-body maps for psoriasis (mild/moderate/severe) and pain (1–10) by location, plus back and inflammatory details.
- Workout plan (plan.js): 5 sessions a week (treadmill incline or elliptical every session, McGill Big 3 in descending pyramids, neutral-spine core strength twice a week), 3 phases, flare mode.
- Workouts: gym sets × reps × kg, other activities, effort, back response; Apple Health import (steps, active energy, exercise minutes, resting HR, HRV, workouts) via an iOS Shortcut that copies "key: value" lines to the clipboard.
- Food: calorie and macro log by meal, search via USDA FoodData Central (generic foods) and Open Food Facts (packaged foods), barcode scanning with the camera (bundled ZXing, Apache-2.0, in vendor/), custom foods, goals. Only search words or barcodes are sent to those services.
- Spasm episodes, history, 60-day trends and most frequent spots.

Optional sync (sync.js): data is encrypted on the device with a passphrase (PBKDF2-SHA256 + AES-256-GCM) and stored as one file in a private Dropbox app folder; Dropbox only sees ciphertext.

All entries are stored in the browser's localStorage on the device (key `backlog.v1`, kept from the original Back Log so older entries carry over). Nothing is sent anywhere, and this repository holds no personal data. Use Export CSV or Backup (JSON) to keep copies.

Food data: built-in Canadian Nutrient File 2015 (data/cnf.json, Health Canada; © His Majesty the King in Right of Canada, reproduced for non-commercial personal use; converted from the CNF CSV files to per-100 g values with household portions), a short list of common foods, USDA FoodData Central, and Open Food Facts (ODbL) for packaged products and barcodes.

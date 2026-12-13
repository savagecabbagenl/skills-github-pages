# Health Log

A personal health logger that runs as one static page (installable to the iPhone home screen).

- Daily check-in: function rating (0–10), tap-on-body maps for psoriasis (mild/moderate/severe) and pain (1–10) by location, plus back and inflammatory details.
- Workouts: gym sets × reps × kg, other activities, effort, back response; Apple Health import (steps, active energy, exercise minutes, resting HR, HRV, workouts) via an iOS Shortcut that copies "key: value" lines to the clipboard.
- Spasm episodes, history, 60-day trends and most frequent spots.

All entries are stored in the browser's localStorage on the device (key `backlog.v1`, kept from the original Back Log so older entries carry over). Nothing is sent anywhere, and this repository holds no personal data. Use Export CSV or Backup (JSON) to keep copies.

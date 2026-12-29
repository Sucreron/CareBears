CareTrack — Setup & Installation Guide (v8, rebuilt from v5)
=============================================================

This is a fresh build starting from CareTrack v5, with these additions:
1. Add / Archive / Delete patients
2. Equipment photo picker now allows camera OR photo gallery
3. Add / remove equipment per patient (fully custom)
4. Custom "Reading Fields" per equipment (Date & Time are automatic but
   editable/backdateable; you define the rest, e.g. Temperature °C, Notes,
   Reason for use)
4.1 Separate "Machine Settings" tab per equipment, for recording device
    configuration (distinct from daily readings)
5. Edit function (pencil icon) on every logged reading, dose, and entry
6. Usage chart auto-adapts to whichever numeric fields exist on the
   equipment currently selected
7. "Export to Google Sheet" button sends that equipment's history to a
   new tab in your shared Sheet; "Download CSV" works offline as backup
8. Visual injection-site tracker using your uploaded diagram, with
   tappable zones, red dots for today's injections, and full history below
   (resets visually each day, history is never lost)

Also included from earlier: custom tabs with auto-assigned pastel colour
and icon, dose tick/cross with auto timestamp, Dose Watch panel showing
time-since-last-dose with escalation notes, caregiver name attribution,
and a basic Activity Log.

--------------------------------------------------------------
PART 1 — Google Sheet backend (one-time setup)
--------------------------------------------------------------
1. Go to https://sheets.google.com and create a new blank spreadsheet.
   Name it e.g. "CareTrack Data".
2. In the Sheet, click Extensions -> Apps Script.
3. Delete any placeholder code in Code.gs, then paste in the entire
   contents of the Code.gs file included in this package.
4. In that pasted code, find this line near the top:
      const API_KEY = 'CHANGE_ME_TO_A_SECRET_KEY';
   Replace the text inside the quotes with your own secret word or
   phrase (anything you like) — you'll re-enter this exact value in the
   app later, so keep it somewhere safe.
5. Save the project (Ctrl+S / Cmd+S).
6. Click Deploy -> New deployment.
   - Click the gear icon next to "Select type" and choose "Web app".
   - Execute as: Me
   - Who has access: Anyone with the link
   - Click Deploy, then Authorize access (click Advanced -> Go to
     [project name] (unsafe) -> Allow — this warning is normal for your
     own personal script).
7. Copy the Web App URL shown (ends in /exec). You'll need this and your
   API key in Part 4.
   Note: this version does NOT require a manual "setup" function — all
   the needed sheet tabs (patients, equipmentDefs, equipmentLogs, etc.)
   are created automatically the first time the app syncs.

--------------------------------------------------------------
PART 2 — Hosting the app on GitHub Pages
--------------------------------------------------------------
1. Create a free account at github.com if needed.
2. Click "+" (top right) -> New repository. Name it e.g. "caretrack-app".
   Set it to Public (required for free GitHub Pages). Create repository.
3. On the repo page, use "Add file -> Upload files" (or drag-and-drop)
   and upload every file from this package EXCEPT Code.gs:
     index.html, app.js, sync.js, style.css, sw.js, manifest.json,
     body-map.png, and the icons folder (icon-192.png, icon-512.png,
     icon-maskable-192.png, icon-maskable-512.png)
   Commit the changes.
4. Go to repo Settings -> Pages (left sidebar). Under "Build and
   deployment", set Source: Deploy from a branch, Branch: main,
   Folder: / (root). Save.
5. Wait 1-2 minutes, refresh that Pages settings screen — a green banner
   will show your live URL, e.g.
   https://your-username.github.io/caretrack-app/

--------------------------------------------------------------
PART 3 — Installing on phones
--------------------------------------------------------------
Android (Chrome):
  Open the https:// URL from Part 2 in Chrome. Tap the "Install app"
  banner if shown, or the 3-dot menu -> Install app.

iPhone (Safari):
  Open the same URL in Safari. Tap Share -> Add to Home Screen.

On first open, the app will ask for the caregiver's name — this is used
to attribute every log entry (visible in history and the Activity Log).

--------------------------------------------------------------
PART 4 — Connecting the app to your shared Google Sheet
--------------------------------------------------------------
1. Open the installed app, tap the gear icon (Settings, top right).
2. Paste in:
   - Google Sheet Sync URL: the .../exec URL from Part 1, step 7
   - API Key: the exact value you set in Code.gs
3. Tap Save. The sync status line under the patient selector should
   turn green within a few seconds and show "Last pulled [time]".
4. Repeat Parts 3-4 on every caregiver's phone, using the SAME URL and
   API key, so everyone shares the same data.

--------------------------------------------------------------
PART 5 — Using the app
--------------------------------------------------------------
- Patients: use the dropdown to switch; "+ Patient" to add; "Archive"
  to hide a patient without deleting data; "Delete" permanently removes
  a patient (requires typing their name to confirm).
- Condition tab: tap "+ Add New" tile to define new equipment — give it
  a name, optional photo (camera or gallery), and the fields you want
  recorded each time (e.g. Temperature °C, Notes, Reason). Use
  "Machine Settings" to record device configuration separately from
  daily readings. Every reading auto-stamps date/time but both are
  editable for backdating forgotten entries. Tap the pencil icon on any
  past reading to correct it.
- Medication tab: pre-loaded with the standard oral/injection/rectum
  list on first use (you can edit or delete any of them). Tap
  Taken/Not Taken to log a dose — date/time is automatic. The Dose
  Watch panel at the top shows time-since-last-dose and flags red once
  the "check effect after" window you set has passed.
- Injections tab: tap a blue zone on the body map to log where and
  which medication was injected; today's dots show on the picture, full
  history is listed below.
- Custom tabs: "+ Tab" lets you add entirely new tracked categories
  (e.g. Wound Care, Mood) with their own colour, icon, and fields.
- Export: each equipment's detail view has "Export to Google Sheet"
  (creates a new tab in your shared Sheet) and "Download CSV" (works
  offline, opens in Excel).
- Activity Log: the clipboard icon (top right) shows who logged what
  and when, for this patient.

--------------------------------------------------------------
TROUBLESHOOTING
--------------------------------------------------------------
- Sync stays red / "Not connected": double-check the API key in
  Settings matches Code.gs exactly, and that the URL ends in /exec.
- App looks like an old version after updating files on GitHub: fully
  close the app (swipe away from recent apps, don't just background it)
  and reopen; GitHub Pages can also take a minute to redeploy after a
  commit.
- "App cannot be installed" on Android: the site must be loaded over
  https:// (not opened as local files) — GitHub Pages provides this
  automatically once set up per Part 2.
- Install option missing from Chrome menu: refresh the page once or
  twice, or fully close and reopen Chrome, then check again.

This is a prototype for your family/clinical team to trial. Please have
your palliative doctor colleagues review all medication information,
dosages, and escalation logic before relying on it for real patient care.

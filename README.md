# DakMitra

**Multi-Office Diary, Dispatch, Verbal Directions & Official Circulars Portal**  
Built cleanly from scratch for **Samagra Shiksha · DIET Saru, District Chamba (H.P.)** and 15 Block BPO/BEEO pilot offices — completely independent from any existing website.

---

## Architecture (Zero Hosting Cost)

| Layer | Technology |
| --- | --- |
| Frontend & PWA | Static HTML / Vanilla CSS / Vanilla JS (`index.html`, `styles.css`, `app.js`, `sw.js`, `manifest.webmanifest`) |
| Database | Single Google Sheet with **13 normalized tabs** (`apps-script/Config.gs`) |
| File Storage | Google Drive organized by Office → Interventions (`apps-script/Database.gs`) |
| Backend API | Google Apps Script V8 Web App (`executeAs: USER_DEPLOYING`, `access: ANYONE_ANONYMOUS`) |
| Auth | Sign in with Google (GIS ID token verified server-side via `tokeninfo`), multi-office sessions |
| AI OCR & Drafting | Google Gemini API (configurable primary + fallback models, human verification & approval gates) |

---

## Key Features

1. **Sign in with Google & Multi-Office Switcher** — One Google account may belong to multiple offices (e.g., DPO Chamba + DIET Saru) and switch seamlessly from the top bar.
2. **Per-Office Inward (Diary) Register** — Camera/PDF scan upload, manual Diary No., automatic duplicate blocker scoped per `(OfficeId, Year)`, and auto-filing inside each intervention's Drive folder.
3. **Interventions** — Each intervention belongs to one office with a Coordinator, Assistant, and dedicated Drive folder.
4. **Verbal Directions (3-Tap Mobile Capture)** — Tap *Who*, speak/type *What*, tap *Due* chip (`Today`, `Tomorrow`, `In 3 days`, `Next week`).
5. **Outward (Dispatch) Register & Multi-Office Tracking** — Manual Dispatch No. (duplicate-blocked), send to multiple BPO/BEEO offices, track `Sent → Received → Replied → Accepted | Returned`, highlight overdue replies.
6. **Full-Text Search Including Scanned OCR Text** — Search across diary/dispatch/ref numbers, dates, sender/recipient, subject, intervention, and extracted Hindi/English scan text with highlighted snippets.
7. **AI OCR Pre-Fill (Human-Checked)** — Extracts metadata and readable text from scans; never marks verified until a human confirms.
8. **AI Drafting in All 6 HP Office Manual Formats** — `Letter`, `Office Memorandum`, `Office Order`, `D.O. Letter`, `U.O. Note`, `Endorsement` — every draft requires explicit human approval before dispatch.
9. **Coloured Office Letterhead → A4 PDF** — Customizable primary/accent colors, titles, address, and optional logo per office, with live preview and crisp A4 print/PDF export.
10. **Phone-First PWA** — Bottom nav bar on mobile, installable home-screen icon, offline shell cache (`sw.js`), and standalone Public Circulars view with `Copy link` + `WhatsApp` share.

---

## Quick Setup (Go Live with Google Sheets)

1. **Create a new Apps Script project** at <https://script.google.com> and name it `DakMitra`.
2. Copy the files from `apps-script/` into the project (or push using `clasp` after copying `.clasp.json.example` → `.clasp.json`).
3. Run **`initializeWorkspace()`** once from the Apps Script editor.
   - Creates the `DakMitra — Chamba` Drive folder tree, master 13-tab Google Sheet, 32 pilot offices (`DPO Chamba`, `DIET Saru`, and BPO+BEEO pairs for all 15 Chamba educational blocks: Banikhet, Bharmour, Chamba, Chowari, Garola, Gehra, Hardaspura, Kalhel, Kiani, Mehla, Pangi, Salooni, Sihunta, Sundla, Tissa), default categories, and your Admin membership.
4. **Configure Sign in with Google** (free OAuth 2.0 Web Client ID):
   - In Google Cloud Console → **APIs & Services → Credentials → Create OAuth client ID → Web application**.
   - Add **Authorized JavaScript origins** (e.g., `https://atulchamba.github.io`).
   - Save the Client ID as **`GOOGLE_CLIENT_ID`** in Apps Script **Project Settings → Script Properties** (and optionally in `site-config.js` → `GOOGLE_CLIENT_ID` for instant button render).
5. *(Optional AI OCR & Drafting)* In **Project Settings → Script Properties**, add:
   - `GEMINI_API_KEY`: your Gemini API key (starts with `AQ.` or `AIza`)
   - `GEMINI_MODEL` *(optional)*: defaults to `gemini-3.8-flash`
6. Deploy as **Web app** (`Execute as: Me`, `Who has access: Anyone`). Copy the `/exec` URL.
7. Paste that `/exec` URL into `site-config.js` → `API_URL`. (Leaving `API_URL` empty keeps **Demo Preview Mode** active.)
8. Run **`installAllTriggers()`** once in Apps Script to enable:
   - 5-minute atomic public feed warm-up
   - 10-minute Drive Scan Inbox auto-ingestion (AI OCR pre-fill, held for human check)
   - Daily 9 AM IST overdue & verbal-direction email digest
   - Nightly 2 AM IST incremental Google Drive backup (with continuation triggers)
9. *(Optional CI sync)* Copy `.clasp.json.example` → `.clasp.json`, add GitHub secret `CLASPRC_JSON` and variable `DEPLOYMENT_ID` (plus optional `AUTO_DEPLOY=true`) to activate `.github/workflows/apps-script.yml`.

## Local Preview & Verification

```bash
node tests/verify.js
python3 -m http.server 8765
```
Open `http://localhost:8765`. In Demo mode, click **Sign in with Google** → **Continue with Google (Demo)** to explore as `demo@dakmitra.in` (member of both `DPO Chamba` and `DIET Saru`).

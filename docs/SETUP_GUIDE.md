# DakMitra Setup Guide (Plain-English, One Step at a Time)

This guide explains how to connect and maintain your live **DakMitra** portal for **Samagra Shiksha / DIET Saru, Chamba** and all **15 Block BPO & BEEO offices** at **zero monthly cost**.

---

## 1. Sync the Latest Backend to Google Apps Script
Whenever new code is pushed to GitHub (`main`), run these two commands on your office PC inside your `DakMitra` folder:

```powershell
git pull
npx @google/clasp@3.4.1 push --force
```

Then publish the new version:
1. Open [script.google.com/home](https://script.google.com/home) and open **DakMitra**.
2. Click **Deploy** (top right) → **Manage deployments**.
3. Click the **Edit** (pencil) icon next to your active Web App deployment.
4. Change **Version** to **New version**.
5. Click **Deploy**.
   - **What you should see:** A confirmation box showing the same `/exec` URL. Your live site automatically uses the updated backend immediately.

*(All new Sheet tabs — `Documents`, `CategoryRequests`, `Likes`, `LetterActions`, `LetterHistory`, `DiaryRegister`, `DespatchRegister`, `LetterSources`, `Addressees`, `Directory`, and `Blocks` — are created automatically on first use. Your existing `Offices`, `People`, `Interventions`, and `Memberships` rows are never deleted.)*

---

## 2. Check Private Script Properties (Secrets)
In Apps Script → **Project Settings** (gear icon) → **Script Properties**, confirm these values exist (never commit them to GitHub):

| Property | What it is |
| --- | --- |
| `DATABASE_ID` | ID of your master Google Sheet (`1petuJV6L4k3rvaJIGScP-Zvc6zoOD_OsXPg7djD54y8`) |
| `ROOT_FOLDER_ID` | ID of the root Drive folder (`DakMitra — Chamba`) |
| `PUBLIC_FOLDER_ID` | Public Circulars folder |
| `PRIVATE_FOLDER_ID` | Internal Records folder |
| `INBOX_FOLDER_ID` | Scan Inbox folder (only for **non-confidential** files!) |
| `BACKUPS_FOLDER_ID` | Backups folder (keeps the last 7 database snapshot folders) |
| `GOOGLE_CLIENT_ID` | Google OAuth 2.0 Web Client ID for **Sign in with Google** |
| `GEMINI_API_KEY` | Gemini API key (starts with `AQ.` or `AIza...`) |
| `OWNER_EMAIL` | Your Google account email (`atulchamba@gmail.com`) — unlocks **Owner tools** |
| `SHOW_UPLOADER_PUBLIC` | Optional: `TRUE` (default) or `FALSE` to hide uploader name/email on public cards |

---

## 3. Install Automatic Background Timers
1. Sign in to DakMitra with the **OWNER_EMAIL** Google account.
2. Open **Staff & Offices** → click **Owner tools**.
3. Click **Install all timers**.
   - **What you should see:** Toast message confirming all timers are active:
     - **Every 5 minutes:** Refreshes the cached public feed.
     - **Every 10 minutes:** Checks **Scan Inbox** (non-confidential files only).
     - **Every 15 minutes:** Applies `Visible from / until` expiry to Drive links and syncs Directory access.
     - **Daily at 8 AM (IST):** Sends one combined reminder email per coordinator for overdue letters (repeated every 3 days) and unsent emails.
     - **Daily at 2 AM (IST):** Backs up the database & changed files and prunes older snapshots (keeping the last 7 copies).

---

## 4. What Data Is Sent to Google Gemini (AI)
- **AI OCR / Fill (Inward or Upload):** Only runs when a staff member triggers it on a **non-confidential** scan/PDF/image (up to 3 MB). Only that file's content and the existing list of office categories/interventions are sent.
- **AI Letter Drafting & `↩ Reply`:** Sends only the user's bullet points, selected format/language, and (if chosen) the selected reference letter text/file.
- **Never sent:** Passwords, session tokens, Google Sheet IDs, or private staff phone/email lists.
- **Human check required:** AI never publishes a document or sends a letter automatically.

---

## 5. Adding DakMitra to Phones (Android & iPhone)
- **Android (Chrome):** Open [atulchamba.github.io/DakMitra](https://atulchamba.github.io/DakMitra/), tap **⋮** → **Install app** (or **Add to Home screen**). It opens full screen without the address bar.
- **iPhone (Safari):** Open the link → tap **Share** → **Add to Home Screen**.
- **In-app browser note:** If someone opens a link inside WhatsApp, Facebook, or Instagram, Google blocks sign-in. DakMitra detects this and shows a reminder to tap **⋮ → Open in Chrome**.

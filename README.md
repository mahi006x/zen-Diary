# Zen Diary

A calm, privacy-focused, offline-first journaling and mood-tracking web app built with Firebase Hosting, Firebase Authentication, Cloud Firestore, Google Calendar sync, and an in-app AI Diary Assistant.

**Live App:** [https://diary-7a332.web.app/](https://diary-7a332.web.app/)

---

## Live Routes

* **Landing Page:** [https://diary-7a332.web.app/](https://diary-7a332.web.app/)
* **Login / Register:** [https://diary-7a332.web.app/login.html](https://diary-7a332.web.app/login.html)
* **Diary Workspace:** [https://diary-7a332.web.app/app.html](https://diary-7a332.web.app/app.html)

---

## Key Features

* **Dedicated Landing Page (`public/index.html`):** Clean overview of features, workflow, and privacy architecture with direct **Login**, **Get Started**, or **Open Diary** (when already signed in) actions.
* **Authentication & Role Protection (`public/login.html`, `public/auth.js`):** Email/password login, registration, password reset, and Google Sign-In powered by Firebase Authentication (`onAuthStateChanged` session lifecycle).
* **Dashboard & Mood Analytics:** Recent diary entries and monthly writing frequency charts via **Chart.js**.
* **Interactive Calendar (`FullCalendar`):** Browse entries by month, week, or list, and click any date to create an entry for that day.
* **AI Diary Assistant (`public/js/assistant.js`):**
  * **Local Mode (Private & Offline):** Summarize entries and search/fetch entries by keyword, tag, mood, or date right in the browser.
  * **Gemini Diary Chat (BYOK):** Paste a Google Gemini API key to unlock Gemini Chat, create or update diary entries by **voice** (Web Speech API) or **text**, and generate AI summaries—synchronized locally and to Firestore.
* **Encrypted Offline Cache & Cloud Sync (`public/js/crypto.js`, `public/js/storage.js`):** Per-user Web Crypto `AES-GCM` localStorage caching combined with Cloud Firestore persistence and automatic sync.
* **Google Calendar Sync (`public/js/calendar-sync.js`):** Sync entries and moods to your primary Google Calendar using Google Identity Services + `gapi`, including automatic updates and stale event recovery.
* **Browser Reminders (`public/js/reminders.js`):** Schedule local notification reminders on diary entries.
* **Data Portability & Theming:** Export all entries in JSON or TXT formats anytime, and switch between light and dark themes.

---

## Project Structure

```text
.
├── .firebaserc                  # Default Firebase project alias
├── firebase.json                # Firebase Hosting & Firestore config
├── firestore.rules              # Role-based & UID-isolated Firestore security rules
├── firestore.indexes.json       # Composite Firestore index for entries (uid, date)
├── README.md
└── public/
    ├── index.html               # Public landing page
    ├── login.html               # Login, registration, and password reset
    ├── app.html                 # Authenticated diary workspace
    ├── auth.js                  # Auth form handlers & query-mode routing
    ├── firebase-config.js       # Firebase initialization & offline persistence
    ├── favicon.svg              # App icon
    ├── style.css                # Light/dark theme & responsive styles
    └── js/
        ├── app.js               # Main controller, routing, voice input & event wiring
        ├── assistant.js         # AI Diary Assistant (Local + optional Gemini Chat)
        ├── calendar-sync.js     # Google Calendar API v3 sync service
        ├── crypto.js            # Web Crypto AES-GCM encryption helper
        ├── landing.js           # Landing page session & CTA handler
        ├── reminders.js         # Browser Notification scheduling
        ├── storage.js           # Firestore + encrypted localStorage sync
        ├── ui.js                # Toasts, confirm modal, HTML escaping, theme
        └── views.js             # Dashboard, list, detail, form, calendar, settings
```

---

## Security Architecture

* **Firestore Rules (`firestore.rules`):**
  * Users can create only their own `/users/{userId}` document with `role == 'user'` (blocking client-side role escalation) and cannot update or delete user profiles from the client.
  * `/entries/{entryId}` reads, creates, updates, and deletes require `request.auth != null` and strictly enforce `request.auth.uid == resource.data.uid` / `request.resource.data.uid`.
* **XSS Protection:** All user-generated diary fields, tags, admin user fields, and assistant responses are escaped with `escapeHtml()` before rendering.
* **Encrypted Local Cache:** Cached entries and optional Gemini API keys stored in `localStorage` are encrypted per user with Web Crypto `AES-GCM`.

---

## Local Development & Deployment

### Prerequisites
* [Node.js](https://nodejs.org/)
* Firebase CLI (`npm install -g firebase-tools`)

### Deploy to Firebase
```bash
firebase login
firebase deploy --only hosting,firestore:rules,firestore:indexes
```

---

## License
Available under the MIT License.

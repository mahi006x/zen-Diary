# Zen Diary

Zen Diary is a privacy-focused, offline-first journaling and mood-tracking web application built on Firebase Hosting, Firebase Authentication, and Cloud Firestore, with optional Google Calendar sync and an in-app AI Diary Assistant.

---

## Key Features

* **Landing Page (`public/index.html`):** Dedicated public overview with quick links to Login, Register, or Open Diary when signed in.
* **Interactive Dashboard (`public/app.html`):** Recent entries and monthly writing activity charts powered by **Chart.js**.
* **Calendar View:** Browse entries by month, week, or list via **FullCalendar**, and click any date to create an entry for that day.
* **AI Diary Assistant (`public/js/assistant.js`):**
  * **Local Mode (Private):** Summarize entries and fetch entries by keyword, tag, mood, or date completely in-browser.
  * **Gemini Chat Mode (Optional):** Paste a Google Gemini API key to create or update diary entries by voice (Web Speech API) or text, and generate AI summaries—synchronized locally and to Firestore.
* **Encrypted Offline Cache & Cloud Sync (`public/js/crypto.js`, `public/js/storage.js`):** Per-user Web Crypto `AES-GCM` localStorage caching paired with Cloud Firestore persistence and automatic sync.
* **Google Calendar Sync (`public/js/calendar-sync.js`):** Sync diary entries and moods to your primary Google Calendar via Google Identity Services + `gapi`.
* **Browser Reminders (`public/js/reminders.js`):** Schedule local notification reminders on entries.
* **Data Portability:** Export all entries anytime as JSON or TXT, and switch seamlessly between light and dark themes.

---

## Project Structure

```text
.
├── firebase.json                # Firebase Hosting & Firestore configuration
├── firestore.rules              # Role-based & UID-isolated Firestore security rules
├── firestore.indexes.json       # Composite Firestore index for entries (uid, date)
└── public/
    ├── index.html               # Public landing page
    ├── login.html               # Login, registration, and password reset
    ├── app.html                 # Main authenticated diary SPA
    ├── auth.js                  # Auth form handlers & session flow
    ├── firebase-config.js       # Firebase initialization & offline persistence
    ├── favicon.svg              # App icon
    ├── style.css                # Light/dark theme & responsive styles
    └── js/
        ├── app.js               # Main controller, routing, and event wiring
        ├── assistant.js         # AI Diary Assistant (Local + optional Gemini)
        ├── calendar-sync.js     # Google Calendar API v3 sync service
        ├── crypto.js            # Web Crypto AES-GCM encryption helper
        ├── landing.js           # Landing page theme & session CTA handler
        ├── reminders.js         # Browser Notification scheduling
        ├── storage.js           # Firestore + encrypted localStorage sync
        ├── ui.js                # Toasts, confirm modal, HTML escaping, theme
        └── views.js             # Dashboard, list, detail, form, calendar, settings
```

---

## Setup & Deployment

### Prerequisites
* [Node.js](https://nodejs.org/)
* Firebase CLI (`npm install -g firebase-tools`)
* A Firebase project with **Authentication** (Email/Password & Google Sign-In) and **Cloud Firestore** enabled

### 1. Configure Firebase & Google Calendar (If Forking)
* Update `public/firebase-config.js` and `.firebaserc` with your own Firebase project settings.
* *(Optional)* Update the OAuth Client ID and restricted Calendar API key in `public/js/calendar-sync.js` with credentials from Google Cloud Console.

### 2. Deploy Rules, Indexes, and Hosting
```bash
firebase login
firebase deploy --only hosting,firestore:rules,firestore:indexes
```

---

## Security Architecture

* **Firestore Rules (`firestore.rules`):**
  * Users can only create their own `/users/{userId}` document with `role == 'user'` (preventing client-side role escalation) and cannot update or delete user profiles from the client.
  * `/entries/{entryId}` reads, creates, updates, and deletes require `request.auth != null` and strictly enforce `request.auth.uid == resource.data.uid` / `request.resource.data.uid`.
* **XSS Protection:** All user-generated diary fields, tags, and assistant outputs are HTML-escaped via `escapeHtml()` before rendering.

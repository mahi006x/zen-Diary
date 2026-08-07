# Zen Diary 📓✨

Zen Diary is a secure, user-centric, and serverless Single Page Application (SPA) designed for self-reflection, journaling, and mood tracking. It integrates Firestore for real-time cloud database storage, Firebase Authentication for secure access, local obfuscated browser caching for offline-first resilience, and Google Calendar for interactive schedule syncing.

---

## 🚀 Key Features

*   📊 **Interactive Dashboard:** View recent entries and check your writing trends and mood frequency with visual graphs powered by **Chart.js**.
*   📅 **Calendar Integration:** Interactive diary logging with **FullCalendar**. Select any date to write historical logs or view existing entries right on the grid.
*   🔒 **Local Obfuscation & Security:** Journal contents are obfuscated before caching in local storage. Cloud Firestore databases are secured with robust role-based access rules.
*   🔄 **Google Calendar Sync:** Sync your daily entries and moods directly to your Google Calendar using OAuth 2.0. Updates and deletes sync automatically.
*   🔔 **Browser Reminders:** Set a date and time for entry reminders, scheduled locally using the HTML5 Notification API.
*   🌓 **Theme Customization:** Seamless transition between light and dark modes with persistent system-matching configurations.
*   💾 **Data Portability:** Single-click exports in JSON and TXT formats so you always retain full ownership of your data.
*   📶 **Offline Mode:** Displays connection changes dynamically and caches data locally to prevent data loss when internet connectivity is interrupted.

---

## 🛠 Tech Stack

*   **Frontend:** Vanilla ES6 Javascript, HTML5, CSS3 Variables (Modern layout & theming).
*   **Libraries:** Chart.js, FullCalendar.js.
*   **Backend Services:** Firebase Authentication (Email/Password, Google Sign-In) & Cloud Firestore.
*   **Integrations:** Google APIs (Client `gapi` & Identity Services).

---

## 📋 Prerequisites & Setup

To run Zen Diary locally or deploy it to your own Firebase Hosting, you will need:
*   [Node.js](https://nodejs.org/) installed.
*   A Firebase Account.
*   A Google Cloud Developer Console Account (for Google Calendar Sync).

### 1. Clone the Project
```bash
git clone <your-repo-url>
cd zen-diary
```

### 2. Firebase Configuration
1. Go to the [Firebase Console](https://console.firebase.google.com/) and create a new project.
2. Enable **Firestore Database** and **Authentication** (specifically Email/Password and Google Sign-in providers).
3. Create a Web App within your Firebase project settings to get your configuration credentials.
4. Replace the credentials in `public/firebase-config.js` with your own configuration:
   ```javascript
   const firebaseConfig = {
     apiKey: "YOUR_API_KEY",
     authDomain: "YOUR_AUTH_DOMAIN",
     projectId: "YOUR_PROJECT_ID",
     storageBucket: "YOUR_STORAGE_BUCKET",
     messagingSenderId: "YOUR_MESSAGING_SENDER_ID",
     appId: "YOUR_APP_ID"
   };
   ```

### 3. Google Calendar API Sync Setup (Optional)
To enable syncing to Google Calendar:
1. Go to the [Google Cloud Console](https://console.cloud.google.com/).
2. Select your Firebase project from the dropdown.
3. Enable the **Google Calendar API** under "APIs & Services".
4. Set up an **OAuth Consent Screen** (User type: External, add `calendar.events` scope).
5. Create credentials for an **OAuth 2.0 Client ID** (Web application).
   * Add Authorized JavaScript origins: `http://localhost:5000` (for local development) and your Firebase Hosting URL.
6. Generate an **API Key** and restrict it to the Google Calendar API.
7. Open `public/script.js` and input your API key and Client ID in the `googleApiService` configuration:
   ```javascript
   googleApiService: {
       API_KEY: 'YOUR_GOOGLE_API_KEY',
       CLIENT_ID: 'YOUR_GOOGLE_CLIENT_ID',
       ...
   }
   ```

### 4. Firestore Security Rules
Make sure to apply the security rules defined in `firestore.rules` to protect your user data and prevent unauthorized edits or role escalation:
```bash
firebase deploy --only firestore:rules
```

### 5. Running Locally
Use the Firebase CLI to test the application locally:
```bash
# Install Firebase CLI globally if you haven't already
npm install -g firebase-tools

# Login to your Firebase account
firebase login

# Start the local development server
firebase serve
```
Open `http://localhost:5000` in your web browser.

### 6. Deployment
Deploy your application directly to Firebase Hosting:
```bash
firebase deploy
```

---

## 🔒 Security Architecture

*   **Role-Based Access Control (RBAC):** Users are assigned a default role of `user`. An `admin` user is granted read access to the global list of users to manage accounts.
*   **Security Rules (`firestore.rules`):** Checks database inputs on the server-side to verify that the logged-in user matches the owner (`uid`) of the resource before executing any Read/Update/Delete action. Role modifications from the client-side are blocked (`allow update, delete: if false`).

---

## 📄 License
This project is open-source and available under the [MIT License](LICENSE).

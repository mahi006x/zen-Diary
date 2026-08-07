// This script runs first to protect the main application.
// It checks for a valid session and redirects to the login page if one is not found.
const SESSION_STORAGE_KEY = 'zenDiarySession';
if (!sessionStorage.getItem(SESSION_STORAGE_KEY)) {
    // Use replace so the user can't click "back" to get into the app.
    window.location.replace('/login.html');
}
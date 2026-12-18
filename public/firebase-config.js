// Your web app's Firebase configuration
// For Firebase JS SDK v7.20.0 and later, measurementId is optional
const firebaseConfig = {
  apiKey: "AIzaSyDknWIRtWkyh6ZhBePCrCPcaZS6qmC6btU",
  authDomain: "diary-7a332.firebaseapp.com",
  projectId: "diary-7a332",
  storageBucket: "diary-7a332.firebasestorage.app",
  messagingSenderId: "424980309285",
  appId: "1:424980309285:web:d6b20bd7e799d59d86a6cc",
  measurementId: "G-1EY8CXC02J"
};

// Initialize Firebase
firebase.initializeApp(firebaseConfig);

// Initialize Firebase Authentication and make it available globally
const auth = firebase.auth();

// Initialize Cloud Firestore and make it available globally
const db = firebase.firestore();

// Enable offline persistence so reads/writes work seamlessly when offline
db.enablePersistence({ synchronizeTabs: true }).catch((err) => {
  if (err.code !== 'failed-precondition' && err.code !== 'unimplemented') {
    console.warn('Firestore offline persistence unavailable:', err);
  }
});

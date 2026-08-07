document.addEventListener('DOMContentLoaded', () => {
    const loginForm = document.getElementById('login-form');
    const registerForm = document.getElementById('register-form');
    const loginView = document.getElementById('login-view');
    const registerView = document.getElementById('register-view');
    const forgotPasswordView = document.getElementById('forgot-password-view');
    const showRegisterBtn = document.getElementById('show-register');
    const showLoginBtn = document.getElementById('show-login');
    const showForgotPasswordBtn = document.getElementById('show-forgot-password');
    const backToLoginBtn = document.getElementById('back-to-login');
    const loginError = document.getElementById('login-error');
    const registerError = document.getElementById('register-error');
    const forgotPasswordForm = document.getElementById('forgot-password-form');
    const googleSignInBtn = document.getElementById('google-signin-btn');

    const SESSION_STORAGE_KEY = 'zenDiarySession';

    // --- UTILITY FUNCTIONS ---
    const showError = (element, message) => {
        if (element) {
            element.textContent = message;
            element.style.display = 'block';
            element.parentElement.style.display = 'block'; // Ensure form is visible
        }
    };

    // --- EVENT HANDLERS ---
    if (registerForm) {
        registerForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const email = document.getElementById('register-email').value.trim();
            const password = document.getElementById('register-password').value;
            const confirmPassword = document.getElementById('confirm-password').value;

            if (password !== confirmPassword) {
                return showError(registerError, 'Passwords do not match.');
            }
            if (password.length < 6) {
                return showError(registerError, 'Password must be at least 6 characters long.');
            }

            try {
                const userCredential = await auth.createUserWithEmailAndPassword(email, password);
                // Add user to the 'users' collection in Firestore
                await db.collection('users').doc(userCredential.user.uid).set({
                    email: userCredential.user.email,
                    role: 'user', // Default role
                    createdAt: firebase.firestore.FieldValue.serverTimestamp()
                });
                alert('Registration successful! Please log in.');
                showLoginView();
            } catch (error) {
                showError(registerError, error.message);
            }
        });
    }

    if (loginForm) {
        loginForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const email = document.getElementById('login-email').value.trim();
            const password = document.getElementById('login-password').value;

            try {
                const userCredential = await auth.signInWithEmailAndPassword(email, password);
                const user = userCredential.user;

                // Check if a user document exists in Firestore, and create one if it doesn't.
                // This prevents the logout loop on the main page.
                const userDocRef = db.collection('users').doc(user.uid);
                const userDoc = await userDocRef.get();
                if (!userDoc.exists) {
                    await userDocRef.set({
                        email: user.email,
                        role: 'user',
                        createdAt: firebase.firestore.FieldValue.serverTimestamp()
                    });
                }

                // Create a session for the user
                sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify({ email: user.email, uid: user.uid }));
                window.location.href = '/index.html'; // Redirect to the main app
            } catch (error) {
                showError(loginError, error.message);
            }
        });
    }

    if (googleSignInBtn) {
        googleSignInBtn.addEventListener('click', async () => {
            const provider = new firebase.auth.GoogleAuthProvider();
            try {
                const result = await auth.signInWithPopup(provider);
                const user = result.user;

                // If the user is new, create a document for them in the 'users' collection
                if (result.additionalUserInfo.isNewUser) {
                    await db.collection('users').doc(user.uid).set({
                        email: user.email,
                        role: 'user',
                        createdAt: firebase.firestore.FieldValue.serverTimestamp()
                    });
                }
                // Create a session for the user
                sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify({
                    email: user.email,
                    uid: user.uid
                }));
                window.location.href = '/index.html'; // Redirect to the main app
            } catch (error) {
                showError(loginError, error.message);
            }
        });
    }

    if (forgotPasswordForm) {
        forgotPasswordForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const email = document.getElementById('forgot-email').value.trim();
            if (email) {
                try {
                    await auth.sendPasswordResetEmail(email);
                    alert(`A password reset link has been sent to ${email}.`);
                    showLoginView();
                } catch (error) {
                    alert(error.message);
                }
            }
        });
    }

    // Redirect if already logged in
    // If a session exists and the user is on the login page, redirect them to the main app.
    if (sessionStorage.getItem(SESSION_STORAGE_KEY) && window.location.pathname.includes('login.html')) {
        window.location.href = '/index.html';
    }

    // --- VIEW SWITCHING ---
    function showLoginView() {
        loginView.style.display = 'block';
        registerView.style.display = 'none';
        forgotPasswordView.style.display = 'none';
    }

    function showRegisterView() {
        loginView.style.display = 'none';
        registerView.style.display = 'block';
        forgotPasswordView.style.display = 'none';
    }

    function showForgotPasswordView() {
        loginView.style.display = 'none';
        registerView.style.display = 'none';
        forgotPasswordView.style.display = 'block';
    }

    if (showRegisterBtn && showLoginBtn && showForgotPasswordBtn && backToLoginBtn) {
        showRegisterBtn.addEventListener('click', (e) => { e.preventDefault(); showRegisterView(); });
        showLoginBtn.addEventListener('click', (e) => { e.preventDefault(); showLoginView(); });
        backToLoginBtn.addEventListener('click', (e) => { e.preventDefault(); showLoginView(); });
        showForgotPasswordBtn.addEventListener('click', (e) => { e.preventDefault(); showForgotPasswordView(); });
    }
});
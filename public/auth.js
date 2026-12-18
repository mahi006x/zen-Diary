document.addEventListener('DOMContentLoaded', () => {
    const loginForm = document.getElementById('login-form');
    const registerForm = document.getElementById('register-form');
    const forgotPasswordForm = document.getElementById('forgot-password-form');
    const loginView = document.getElementById('login-view');
    const registerView = document.getElementById('register-view');
    const forgotPasswordView = document.getElementById('forgot-password-view');
    const showRegisterBtn = document.getElementById('show-register');
    const showLoginBtn = document.getElementById('show-login');
    const showForgotPasswordBtn = document.getElementById('show-forgot-password');
    const backToLoginBtn = document.getElementById('back-to-login');
    const authStatus = document.getElementById('auth-status');
    const loginError = document.getElementById('login-error');
    const registerError = document.getElementById('register-error');
    const forgotError = document.getElementById('forgot-error');
    const googleSignInBtn = document.getElementById('google-signin-btn');

    const SESSION_STORAGE_KEY = 'zenDiarySession';
    let isSubmittingAuth = false;

    const AUTH_ERROR_MESSAGES = {
        'auth/invalid-email': 'Please enter a valid email address.',
        'auth/user-disabled': 'This account has been disabled.',
        'auth/user-not-found': 'No account found with that email.',
        'auth/wrong-password': 'Incorrect password. Please try again.',
        'auth/invalid-credential': 'Invalid email or password.',
        'auth/invalid-login-credentials': 'Invalid email or password.',
        'auth/email-already-in-use': 'An account with this email already exists.',
        'auth/weak-password': 'Password must be at least 6 characters long.',
        'auth/too-many-requests': 'Too many attempts. Please wait a moment and try again.',
        'auth/popup-closed-by-user': 'Google sign-in was cancelled.',
        'auth/network-request-failed': 'Network error. Check your internet connection.',
    };

    function getFriendlyError(error) {
        if (error?.code && AUTH_ERROR_MESSAGES[error.code]) {
            return AUTH_ERROR_MESSAGES[error.code];
        }
        return error?.message || 'An unexpected error occurred. Please try again.';
    }

    function clearMessages() {
        [authStatus, loginError, registerError, forgotError].forEach((el) => {
            if (el) {
                el.textContent = '';
                el.style.display = 'none';
            }
        });
    }

    function showBanner(element, message) {
        if (!element) return;
        element.textContent = message;
        element.style.display = 'block';
    }

    function setButtonBusy(button, busy, busyLabel, defaultLabel) {
        if (!button) return;
        button.disabled = busy;
        const labelTarget = button.querySelector('span') || button;
        labelTarget.textContent = busy ? busyLabel : defaultLabel;
    }

    async function ensureUserDocument(user) {
        const userDocRef = db.collection('users').doc(user.uid);
        const userDoc = await userDocRef.get();
        if (!userDoc.exists) {
            await userDocRef.set({
                email: user.email || '',
                role: 'user',
                createdAt: firebase.firestore.FieldValue.serverTimestamp(),
            });
        }
    }

    function completeLogin(user) {
        sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify({
            email: user.email,
            uid: user.uid,
        }));
        window.location.replace('/app.html');
    }

    function showLoginView() {
        clearMessages();
        loginView.style.display = 'block';
        registerView.style.display = 'none';
        forgotPasswordView.style.display = 'none';
    }

    function showRegisterView() {
        clearMessages();
        loginView.style.display = 'none';
        registerView.style.display = 'block';
        forgotPasswordView.style.display = 'none';
    }

    function showForgotPasswordView() {
        clearMessages();
        loginView.style.display = 'none';
        registerView.style.display = 'none';
        forgotPasswordView.style.display = 'block';
    }

    // Redirect already-authenticated users cleanly unless a registration/login flow is mid-flight
    auth.onAuthStateChanged((user) => {
        if (user && !isSubmittingAuth) {
            completeLogin(user);
        }
    });

    if (registerForm) {
        registerForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            clearMessages();
            const submitBtn = document.getElementById('register-submit-btn');
            const email = document.getElementById('register-email').value.trim();
            const password = document.getElementById('register-password').value;
            const confirmPassword = document.getElementById('confirm-password').value;

            if (password !== confirmPassword) {
                return showBanner(registerError, 'Passwords do not match.');
            }
            if (password.length < 6) {
                return showBanner(registerError, 'Password must be at least 6 characters long.');
            }

            isSubmittingAuth = true;
            setButtonBusy(submitBtn, true, 'Creating Account...', 'Register');
            try {
                const userCredential = await auth.createUserWithEmailAndPassword(email, password);
                await ensureUserDocument(userCredential.user);
                // Sign out so Firebase Auth matches the login view prompt
                await auth.signOut();
                registerForm.reset();
                showLoginView();
                showBanner(authStatus, 'Account created successfully! Please log in.');
            } catch (error) {
                showBanner(registerError, getFriendlyError(error));
            } finally {
                isSubmittingAuth = false;
                setButtonBusy(submitBtn, false, 'Creating Account...', 'Register');
            }
        });
    }

    if (loginForm) {
        loginForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            clearMessages();
            const submitBtn = document.getElementById('login-submit-btn');
            const email = document.getElementById('login-email').value.trim();
            const password = document.getElementById('login-password').value;

            isSubmittingAuth = true;
            setButtonBusy(submitBtn, true, 'Logging in...', 'Login');
            try {
                const userCredential = await auth.signInWithEmailAndPassword(email, password);
                await ensureUserDocument(userCredential.user);
                completeLogin(userCredential.user);
            } catch (error) {
                showBanner(loginError, getFriendlyError(error));
                isSubmittingAuth = false;
                setButtonBusy(submitBtn, false, 'Logging in...', 'Login');
            }
        });
    }

    if (googleSignInBtn) {
        googleSignInBtn.addEventListener('click', async () => {
            clearMessages();
            const provider = new firebase.auth.GoogleAuthProvider();
            isSubmittingAuth = true;
            setButtonBusy(googleSignInBtn, true, 'Signing in...', 'Sign in with Google');
            try {
                const result = await auth.signInWithPopup(provider);
                await ensureUserDocument(result.user);
                completeLogin(result.user);
            } catch (error) {
                showBanner(loginError, getFriendlyError(error));
                isSubmittingAuth = false;
                setButtonBusy(googleSignInBtn, false, 'Signing in...', 'Sign in with Google');
            }
        });
    }

    if (forgotPasswordForm) {
        forgotPasswordForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            clearMessages();
            const submitBtn = document.getElementById('forgot-submit-btn');
            const email = document.getElementById('forgot-email').value.trim();
            if (!email) return;

            setButtonBusy(submitBtn, true, 'Sending...', 'Send Reset Link');
            try {
                await auth.sendPasswordResetEmail(email);
                forgotPasswordForm.reset();
                showLoginView();
                showBanner(authStatus, `Password reset link sent to ${email}.`);
            } catch (error) {
                showBanner(forgotError, getFriendlyError(error));
            } finally {
                setButtonBusy(submitBtn, false, 'Sending...', 'Send Reset Link');
            }
        });
    }

    if (showRegisterBtn && showLoginBtn && showForgotPasswordBtn && backToLoginBtn) {
        showRegisterBtn.addEventListener('click', (e) => { e.preventDefault(); showRegisterView(); });
        showLoginBtn.addEventListener('click', (e) => { e.preventDefault(); showLoginView(); });
        backToLoginBtn.addEventListener('click', (e) => { e.preventDefault(); showLoginView(); });
        showForgotPasswordBtn.addEventListener('click', (e) => { e.preventDefault(); showForgotPasswordView(); });
    }

    const initialMode = new URLSearchParams(window.location.search).get('mode');
    if (initialMode === 'register') {
        showRegisterView();
    } else if (initialMode === 'forgot') {
        showForgotPasswordView();
    }
});

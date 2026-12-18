import { ui } from './ui.js';

document.addEventListener('DOMContentLoaded', () => {
    ui.initTheme();

    const yearEl = document.getElementById('landing-year');
    if (yearEl) {
        yearEl.textContent = String(new Date().getFullYear());
    }

    // If the visitor already has an active Firebase session, update CTAs to open the diary directly
    if (typeof auth !== 'undefined') {
        auth.onAuthStateChanged((user) => {
            if (!user) return;

            const navLoginBtn = document.getElementById('nav-login-btn');
            const navCtaBtn = document.getElementById('nav-cta-btn');
            const heroPrimaryCta = document.getElementById('hero-primary-cta');
            const heroSecondaryCta = document.getElementById('hero-secondary-cta');
            const bottomCtaBtn = document.getElementById('bottom-cta-btn');
            const bottomLoginBtn = document.getElementById('bottom-login-btn');

            if (navLoginBtn) navLoginBtn.style.display = 'none';
            if (navCtaBtn) {
                navCtaBtn.textContent = 'Open Diary';
                navCtaBtn.href = '/app.html';
            }
            if (heroPrimaryCta) {
                heroPrimaryCta.textContent = 'Open My Diary';
                heroPrimaryCta.href = '/app.html';
            }
            if (heroSecondaryCta) {
                heroSecondaryCta.style.display = 'none';
            }
            if (bottomCtaBtn) {
                bottomCtaBtn.textContent = 'Open My Diary';
                bottomCtaBtn.href = '/app.html';
            }
            if (bottomLoginBtn) {
                bottomLoginBtn.style.display = 'none';
            }
        });
    }
});

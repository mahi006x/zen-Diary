import { ui } from './js/ui.js';

document.addEventListener('DOMContentLoaded', () => {
    ui.initTheme();

    const themeToggleBtn = document.getElementById('landing-theme-toggle');
    const themeIcon = document.getElementById('landing-theme-icon');
    const yearEl = document.getElementById('landing-year');

    if (yearEl) {
        yearEl.textContent = String(new Date().getFullYear());
    }

    function renderThemeIcon() {
        if (!themeIcon) return;
        const isDark = document.documentElement.classList.contains('dark');
        themeIcon.innerHTML = isDark
            ? `<svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5" /><line x1="12" y1="1" x2="12" y2="3" /><line x1="12" y1="21" x2="12" y2="23" /><line x1="4.22" y1="4.22" x2="5.64" y2="5.64" /><line x1="18.36" y1="18.36" x2="19.78" y2="19.78" /><line x1="1" y1="12" x2="3" y2="12" /><line x1="21" y1="12" x2="23" y2="12" /><line x1="4.22" y1="19.78" x2="5.64" y2="18.36" /><line x1="18.36" y1="5.64" x2="19.78" y2="4.22" /></svg>`
            : `<svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" /></svg>`;
    }

    renderThemeIcon();
    themeToggleBtn?.addEventListener('click', () => {
        ui.toggleTheme();
        renderThemeIcon();
    });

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

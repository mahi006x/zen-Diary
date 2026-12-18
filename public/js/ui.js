const HTML_ESCAPE_MAP = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
};

export function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, char => HTML_ESCAPE_MAP[char]);
}

export function formatLocalDateFromYmd(ymd) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || '').trim());
    if (!match) {
        return new Date().toISOString();
    }
    const year = Number(match[1]);
    const monthIndex = Number(match[2]) - 1;
    const day = Number(match[3]);
    // Use local noon so timezone offsets never shift the calendar day backward/forward.
    return new Date(year, monthIndex, day, 12, 0, 0).toISOString();
}

export const ui = {
    showToast(message, type = 'info', durationMs = 4000) {
        const container = document.getElementById('toast-container');
        if (!container) return;

        const toast = document.createElement('div');
        toast.className = `toast toast-${type}`;
        toast.setAttribute('role', 'status');

        const textSpan = document.createElement('span');
        textSpan.textContent = message;

        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'toast-close';
        closeBtn.setAttribute('aria-label', 'Dismiss notification');
        closeBtn.textContent = '×';

        const removeToast = () => {
            toast.classList.add('toast-leaving');
            setTimeout(() => toast.remove(), 250);
        };

        closeBtn.addEventListener('click', removeToast);
        toast.appendChild(textSpan);
        toast.appendChild(closeBtn);
        container.appendChild(toast);

        if (durationMs > 0) {
            setTimeout(removeToast, durationMs);
        }
    },

    confirm({ title = 'Confirm Action', message, confirmText = 'Confirm', danger = false } = {}) {
        const modal = document.getElementById('confirm-modal');
        const titleEl = document.getElementById('confirm-modal-title');
        const messageEl = document.getElementById('confirm-modal-message');
        const okBtn = document.getElementById('confirm-modal-ok');
        const cancelBtn = document.getElementById('confirm-modal-cancel');

        if (!modal || !titleEl || !messageEl || !okBtn || !cancelBtn) {
            return Promise.resolve(false);
        }

        titleEl.textContent = title;
        messageEl.textContent = message;
        okBtn.textContent = confirmText;
        okBtn.className = danger ? 'btn btn-danger' : 'btn btn-primary';
        modal.classList.remove('hidden');
        okBtn.focus();

        return new Promise((resolve) => {
            const cleanup = (result) => {
                modal.classList.add('hidden');
                okBtn.removeEventListener('click', onOk);
                cancelBtn.removeEventListener('click', onCancel);
                modal.removeEventListener('click', onBackdrop);
                document.removeEventListener('keydown', onKeydown);
                resolve(result);
            };

            const onOk = () => cleanup(true);
            const onCancel = () => cleanup(false);
            const onBackdrop = (e) => {
                if (e.target === modal) cleanup(false);
            };
            const onKeydown = (e) => {
                if (e.key === 'Escape') cleanup(false);
            };

            okBtn.addEventListener('click', onOk);
            cancelBtn.addEventListener('click', onCancel);
            modal.addEventListener('click', onBackdrop);
            document.addEventListener('keydown', onKeydown);
        });
    },

    initTheme() {
        const storedTheme = localStorage.getItem('theme');
        const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
        const isDark = storedTheme === 'dark' || (!storedTheme && prefersDark);
        document.documentElement.classList.toggle('dark', isDark);
        return isDark ? 'dark' : 'light';
    },

    toggleTheme() {
        document.documentElement.classList.toggle('dark');
        const isDark = document.documentElement.classList.contains('dark');
        localStorage.setItem('theme', isDark ? 'dark' : 'light');
        return isDark ? 'dark' : 'light';
    },

    showSidebar() {
        document.querySelector('.sidebar')?.classList.add('visible');
        document.querySelector('.sidebar-overlay')?.classList.add('visible');
    },

    hideSidebar() {
        document.querySelector('.sidebar')?.classList.remove('visible');
        document.querySelector('.sidebar-overlay')?.classList.remove('visible');
    },

    updateConnectionStatus() {
        const offlineIndicator = document.getElementById('offline-indicator');
        if (!offlineIndicator) return;
        offlineIndicator.style.transform = navigator.onLine ? 'translateY(100%)' : 'translateY(0)';
    },

    hideAppLoader() {
        const appLoader = document.getElementById('app-loader');
        if (!appLoader) return;
        appLoader.style.opacity = '0';
        setTimeout(() => {
            appLoader.style.display = 'none';
        }, 350);
    },
};

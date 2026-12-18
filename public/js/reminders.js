// Browsers clamp setTimeout delays to a signed 32-bit integer (~24.8 days).
const MAX_TIMEOUT_MS = 2147483647;

export const reminderService = {
    scheduledReminders: new Map(),

    isSupported() {
        return typeof window !== 'undefined' && 'Notification' in window;
    },

    getPermission() {
        return this.isSupported() ? Notification.permission : 'unsupported';
    },

    async requestPermission() {
        if (!this.isSupported()) {
            return 'unsupported';
        }
        return Notification.requestPermission();
    },

    schedule(entry) {
        if (!this.isSupported() || this.getPermission() !== 'granted') {
            return;
        }
        if (!entry?.reminderEnabled || !entry?.reminderDateTime) {
            this.cancel(entry?.id);
            return;
        }

        this.cancel(entry.id);

        const targetTime = new Date(entry.reminderDateTime).getTime();
        if (Number.isNaN(targetTime)) {
            return;
        }

        const scheduleRemaining = () => {
            const remaining = targetTime - Date.now();
            if (remaining <= 0) {
                this.scheduledReminders.delete(entry.id);
                return;
            }

            if (remaining > MAX_TIMEOUT_MS) {
                const timeoutId = setTimeout(scheduleRemaining, MAX_TIMEOUT_MS);
                this.scheduledReminders.set(entry.id, timeoutId);
                return;
            }

            const timeoutId = setTimeout(() => {
                const preview = entry.content.length > 100
                    ? `${entry.content.substring(0, 100)}...`
                    : entry.content;
                new Notification(`Reminder: ${entry.title}`, {
                    body: preview,
                    icon: '/favicon.svg',
                });
                this.scheduledReminders.delete(entry.id);
            }, remaining);

            this.scheduledReminders.set(entry.id, timeoutId);
        };

        scheduleRemaining();
    },

    cancel(entryId) {
        if (entryId && this.scheduledReminders.has(entryId)) {
            clearTimeout(this.scheduledReminders.get(entryId));
            this.scheduledReminders.delete(entryId);
        }
    },

    cancelAll() {
        this.scheduledReminders.forEach(timeoutId => clearTimeout(timeoutId));
        this.scheduledReminders.clear();
    },
};

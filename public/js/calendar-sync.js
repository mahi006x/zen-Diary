const DISCOVERY_DOCS = ['https://www.googleapis.com/discovery/v1/apis/calendar/v3/rest'];
const SCOPES = 'https://www.googleapis.com/auth/calendar.events';

// Public OAuth Client ID & restricted API key for Google Calendar client-side sync
const GOOGLE_API_KEY = 'AIzaSyCATIW2x0Ue7PVLDA-oY0Gi1qz44GzIMAY';
const GOOGLE_CLIENT_ID = '424980309285-3duae5dljjb9iso7f30hovfkpgcu25km.apps.googleusercontent.com';

export function toLocalYmd(dateInput) {
    const d = new Date(dateInput);
    if (Number.isNaN(d.getTime())) {
        const now = new Date();
        return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    }
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function addOneDayYmd(ymd) {
    const [y, m, d] = ymd.split('-').map(Number);
    const next = new Date(y, m - 1, d + 1, 12, 0, 0);
    return toLocalYmd(next);
}

export function buildCalendarEventResource(entry) {
    const startDate = toLocalYmd(entry.date);
    const endDate = addOneDayYmd(startDate);
    return {
        summary: `${entry.mood || ''} ${entry.title}`.trim(),
        description: entry.content || '',
        start: { date: startDate },
        end: { date: endDate },
    };
}

export const googleCalendarService = {
    gapiInited: false,
    initPromise: null,
    tokenClient: null,
    tokenExpiresAt: 0,

    async ensureGapiClient() {
        if (this.gapiInited && gapi.client?.calendar?.events) return true;
        if (this.initPromise) return this.initPromise;

        this.initPromise = new Promise((resolve) => {
            const attemptInit = (retries = 20) => {
                if (typeof gapi !== 'undefined') {
                    gapi.load('client', async () => {
                        try {
                            await gapi.client.init({
                                apiKey: GOOGLE_API_KEY,
                                discoveryDocs: DISCOVERY_DOCS,
                            });
                            if (!gapi.client?.calendar?.events) {
                                throw new Error('Calendar discovery API did not load.');
                            }
                            this.gapiInited = true;
                            resolve(true);
                        } catch (error) {
                            console.error('Failed to initialize gapi client:', error);
                            this.initPromise = null;
                            resolve(false);
                        }
                    });
                    return;
                }
                if (retries <= 0) {
                    this.initPromise = null;
                    resolve(false);
                    return;
                }
                setTimeout(() => attemptInit(retries - 1), 300);
            };
            attemptInit();
        });

        return this.initPromise;
    },

    hasActiveToken() {
        if (typeof gapi === 'undefined' || !gapi.client?.calendar?.events) return false;
        const token = gapi.client.getToken?.();
        if (!token?.access_token) return false;
        return this.tokenExpiresAt === 0 || Date.now() < this.tokenExpiresAt - 30000;
    },

    async requestSync({ onAuthorized, onError }) {
        if (!navigator.onLine) {
            onError('You are offline. Connect to the internet to sync with Google Calendar.');
            return;
        }

        const gapiReady = await this.ensureGapiClient();
        if (!gapiReady || typeof google === 'undefined' || !google.accounts?.oauth2) {
            onError('Google Calendar scripts are still loading or blocked. Please try again.');
            return;
        }

        this.tokenClient = google.accounts.oauth2.initTokenClient({
            client_id: GOOGLE_CLIENT_ID,
            scope: SCOPES,
            callback: async (tokenResponse) => {
                if (tokenResponse?.error || !tokenResponse?.access_token) {
                    const reason = tokenResponse?.error_description || tokenResponse?.error || 'Authorization cancelled.';
                    onError(`Google authorization failed: ${reason}`);
                    return;
                }

                gapi.client.setToken({ access_token: tokenResponse.access_token });
                const expiresInSec = Number(tokenResponse.expires_in) || 3600;
                this.tokenExpiresAt = Date.now() + expiresInSec * 1000;

                try {
                    await onAuthorized();
                } catch (error) {
                    onError(error?.message || 'Calendar sync failed.');
                }
            },
            error_callback: (err) => {
                const msg = err?.message || err?.type || 'Popup blocked or closed.';
                onError(`Google sign-in could not complete: ${msg}`);
            },
        });

        if (this.hasActiveToken()) {
            this.tokenClient.requestAccessToken({ prompt: '' });
        } else {
            this.tokenClient.requestAccessToken({ prompt: 'consent' });
        }
    },

    async syncSingleEntry(entry, onEntryLinked) {
        if (!this.hasActiveToken()) {
            return { status: 'skipped' };
        }

        const resource = buildCalendarEventResource(entry);

        if (entry.googleCalendarEventId) {
            try {
                await gapi.client.calendar.events.update({
                    calendarId: 'primary',
                    eventId: entry.googleCalendarEventId,
                    resource,
                });
                return { status: 'updated', eventId: entry.googleCalendarEventId };
            } catch (error) {
                const status = error?.status || error?.result?.error?.code;
                // If the event was deleted remotely on Google Calendar, recreate and re-link it
                if (status !== 404 && status !== 410) {
                    throw error;
                }
            }
        }

        const response = await gapi.client.calendar.events.insert({
            calendarId: 'primary',
            resource,
        });
        const newEventId = response.result?.id;
        if (newEventId && onEntryLinked) {
            await onEntryLinked(entry.id, newEventId);
        }
        return { status: 'created', eventId: newEventId };
    },

    async syncEntries(entries, onEntryLinked) {
        let updatedCount = 0;
        let createdCount = 0;
        let failedCount = 0;

        for (const entry of entries) {
            try {
                const res = await this.syncSingleEntry(entry, onEntryLinked);
                if (res.status === 'updated') updatedCount++;
                else if (res.status === 'created') createdCount++;
            } catch (error) {
                console.error('Error syncing entry to Google Calendar:', entry.title, error);
                failedCount++;
            }
        }

        return { createdCount, updatedCount, failedCount };
    },

    async deleteEvent(eventId) {
        if (!eventId || !this.hasActiveToken()) return;
        try {
            await gapi.client.calendar.events.delete({
                calendarId: 'primary',
                eventId,
            });
        } catch (error) {
            const status = error?.status || error?.result?.error?.code;
            if (status !== 404 && status !== 410) {
                console.warn('Could not delete Google Calendar event:', error);
            }
        }
    },
};

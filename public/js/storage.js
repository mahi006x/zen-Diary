import { cryptoService } from './crypto.js';

const ENTRIES_COLLECTION = 'entries';
const STORAGE_PREFIX = 'zenDiaryEntries_';
const USER_CACHE_PREFIX = 'zenDiaryUser_';

function sortEntriesDesc(entries) {
    return [...entries].sort((a, b) => new Date(b.date) - new Date(a.date));
}

function normalizeEntry(raw, idFallback = null) {
    const id = String(raw.id || idFallback || Date.now());
    return {
        id,
        uid: raw.uid || '',
        title: String(raw.title || ''),
        content: String(raw.content || ''),
        tags: Array.isArray(raw.tags) ? raw.tags.map(t => String(t).trim()).filter(Boolean) : [],
        mood: raw.mood || '😊',
        date: raw.date ? new Date(raw.date).toISOString() : new Date().toISOString(),
        reminderEnabled: Boolean(raw.reminderEnabled),
        reminderDateTime: raw.reminderEnabled && raw.reminderDateTime ? String(raw.reminderDateTime) : null,
        googleCalendarEventId: raw.googleCalendarEventId || null,
        updatedAt: raw.updatedAt || null,
    };
}

function toFirestoreDoc(entry) {
    return {
        uid: entry.uid,
        title: entry.title,
        content: entry.content,
        tags: entry.tags,
        mood: entry.mood,
        date: entry.date,
        reminderEnabled: entry.reminderEnabled,
        reminderDateTime: entry.reminderDateTime,
        googleCalendarEventId: entry.googleCalendarEventId,
        updatedAt: new Date().toISOString(),
    };
}

export const storageService = {
    async loadLocalEntries(uid) {
        const key = `${STORAGE_PREFIX}${uid}`;
        try {
            const encryptedData = localStorage.getItem(key);
            if (!encryptedData) return [];
            const json = await cryptoService.decrypt(encryptedData, uid);
            const parsed = JSON.parse(json);
            if (!Array.isArray(parsed)) return [];
            return sortEntriesDesc(parsed.map(item => normalizeEntry(item)));
        } catch (error) {
            console.error('Error loading cached entries from localStorage:', error);
            localStorage.removeItem(key);
            return [];
        }
    },

    async saveLocalEntries(uid, entries) {
        const key = `${STORAGE_PREFIX}${uid}`;
        try {
            const sorted = sortEntriesDesc(entries.map(item => normalizeEntry(item)));
            const encrypted = await cryptoService.encrypt(JSON.stringify(sorted), uid);
            localStorage.setItem(key, encrypted);
        } catch (error) {
            console.error('Error saving entries to localStorage:', error);
        }
    },

    cacheUserProfile(uid, profile) {
        try {
            localStorage.setItem(`${USER_CACHE_PREFIX}${uid}`, JSON.stringify(profile));
        } catch (error) {
            console.warn('Could not cache user profile:', error);
        }
    },

    getCachedUserProfile(uid) {
        try {
            const raw = localStorage.getItem(`${USER_CACHE_PREFIX}${uid}`);
            return raw ? JSON.parse(raw) : null;
        } catch {
            return null;
        }
    },

    async loadEntries(uid) {
        const localEntries = await this.loadLocalEntries(uid);

        try {
            const snapshot = await db
                .collection(ENTRIES_COLLECTION)
                .where('uid', '==', uid)
                .get();

            const remoteMap = new Map();
            snapshot.docs.forEach((doc) => {
                remoteMap.set(doc.id, normalizeEntry({ ...doc.data(), id: doc.id }, doc.id));
            });

            // Migrate or push any local-only entries (e.g., legacy localStorage entries or offline drafts)
            const localOnly = localEntries.filter(entry => !remoteMap.has(entry.id));
            if (localOnly.length > 0 && navigator.onLine) {
                const batch = db.batch();
                localOnly.forEach((entry) => {
                    const normalized = normalizeEntry({ ...entry, uid }, entry.id);
                    const docRef = db.collection(ENTRIES_COLLECTION).doc(normalized.id);
                    batch.set(docRef, toFirestoreDoc(normalized), { merge: true });
                    remoteMap.set(normalized.id, normalized);
                });
                await batch.commit();
            } else if (localOnly.length > 0) {
                localOnly.forEach((entry) => {
                    remoteMap.set(entry.id, normalizeEntry({ ...entry, uid }, entry.id));
                });
            }

            const merged = sortEntriesDesc(Array.from(remoteMap.values()));
            await this.saveLocalEntries(uid, merged);
            return { entries: merged, fromCacheOnly: snapshot.metadata.fromCache };
        } catch (error) {
            console.warn('Could not fetch remote entries, using local cache:', error);
            return { entries: localEntries, fromCacheOnly: true };
        }
    },

    async saveEntry(uid, entryData, existingId = null) {
        const collection = db.collection(ENTRIES_COLLECTION);
        const docRef = existingId ? collection.doc(existingId) : collection.doc();
        const entry = normalizeEntry({ ...entryData, uid, id: docRef.id }, docRef.id);

        // Queue Firestore write; do not hang the UI while offline because persistence syncs later.
        const writePromise = docRef.set(toFirestoreDoc(entry), { merge: true });
        if (navigator.onLine) {
            try {
                await Promise.race([
                    writePromise,
                    new Promise((resolve) => setTimeout(resolve, 4000)),
                ]);
            } catch (error) {
                console.warn('Firestore write deferred/failed:', error);
            }
        } else {
            writePromise.catch((err) => console.warn('Offline Firestore write queued error:', err));
        }

        return entry;
    },

    async deleteEntry(id) {
        const deletePromise = db.collection(ENTRIES_COLLECTION).doc(id).delete();
        if (navigator.onLine) {
            try {
                await Promise.race([
                    deletePromise,
                    new Promise((resolve) => setTimeout(resolve, 4000)),
                ]);
            } catch (error) {
                console.warn('Firestore delete deferred/failed:', error);
            }
        } else {
            deletePromise.catch((err) => console.warn('Offline Firestore delete queued error:', err));
        }
    },

    async clearAllEntries(uid, currentEntries) {
        const localKey = `${STORAGE_PREFIX}${uid}`;
        localStorage.removeItem(localKey);

        try {
            const snapshot = await db
                .collection(ENTRIES_COLLECTION)
                .where('uid', '==', uid)
                .get();

            const docRefs = snapshot.docs.map(doc => doc.ref);
            if (docRefs.length === 0 && currentEntries.length > 0) {
                currentEntries.forEach(entry => {
                    docRefs.push(db.collection(ENTRIES_COLLECTION).doc(entry.id));
                });
            }

            const CHUNK_SIZE = 400;
            for (let i = 0; i < docRefs.length; i += CHUNK_SIZE) {
                const batch = db.batch();
                docRefs.slice(i, i + CHUNK_SIZE).forEach(ref => batch.delete(ref));
                const commitPromise = batch.commit();
                if (navigator.onLine) {
                    await Promise.race([
                        commitPromise,
                        new Promise((resolve) => setTimeout(resolve, 5000)),
                    ]);
                }
            }
        } catch (error) {
            console.warn('Firestore batch clear error:', error);
        }
    },
};

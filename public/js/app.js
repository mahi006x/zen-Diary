import { storageService } from './storage.js';
import { reminderService } from './reminders.js';
import { googleCalendarService } from './calendar-sync.js';
import { assistantService } from './assistant.js';
import { ui } from './ui.js';
import { MOODS, formatAssistantMarkup, views as viewRenderer } from './views.js';

const SESSION_STORAGE_KEY = 'zenDiarySession';

const VIEW_TITLES = {
    'dashboard': 'Dashboard',
    'all-entries': 'All Entries',
    'calendar': 'Calendar',
    'assistant': 'AI Assistant',
    'admin': 'Admin',
    'entry-detail-view': 'Entry Details',
    'entry-form-view': 'Diary Entry',
    'settings': 'Settings',
};

document.addEventListener('DOMContentLoaded', () => {
    const state = {
        entries: [],
        currentView: 'dashboard',
        previousView: 'all-entries',
        selectedEntry: null,
        entryToEdit: null,
        prefillDate: null,
        theme: ui.initTheme(),
        currentUser: null,
        initialized: false,
        isLoggingOut: false,
        hasGeminiKey: false,
        useLocalAssistantMode: false,
        assistantMessages: [],
    };

    let voiceRecognition = null;
    let mediaRecorder = null;
    let mediaStream = null;
    let audioChunks = [];
    let recordingTimer = null;
    let recordingSeconds = 0;
    let shouldSubmitRecordedAudio = false;
    let isListeningVoice = false;

    const mainContent = document.querySelector('.main-content');
    const viewSections = document.querySelectorAll('.view');
    const viewTitle = document.querySelector('.view-title');
    const entryForm = document.getElementById('entry-form');

    // Inject hidden entry-date input used by entry form
    const entryDateInput = document.createElement('input');
    entryDateInput.type = 'hidden';
    entryDateInput.id = 'entry-date';
    entryForm?.prepend(entryDateInput);

    function navigateTo(viewId, params = {}) {
        if (viewId !== state.currentView && viewId !== 'entry-detail-view' && viewId !== 'entry-form-view') {
            state.previousView = state.currentView;
        }
        state.currentView = viewId;

        if (viewId === 'entry-detail-view') {
            state.selectedEntry = params.id
                ? state.entries.find(e => e.id === params.id) || null
                : (params.entry || null);
        } else if (viewId === 'entry-form-view') {
            state.entryToEdit = params.id
                ? state.entries.find(e => e.id === params.id) || null
                : null;
            state.prefillDate = params.prefillDate || null;
        } else {
            state.entryToEdit = null;
            state.prefillDate = null;
        }

        viewSections.forEach(section => section.classList.remove('active'));
        document.getElementById(viewId)?.classList.add('active');

        document.querySelectorAll('.nav-item').forEach(item => item.classList.remove('active'));
        document.querySelector(`.nav-item[data-view="${viewId}"]`)?.classList.add('active');

        if (viewTitle) {
            if (viewId === 'entry-form-view') {
                viewTitle.textContent = state.entryToEdit ? 'Edit Entry' : 'New Entry';
            } else {
                viewTitle.textContent = VIEW_TITLES[viewId] || 'Zen Diary';
            }
        }

        if (mainContent) mainContent.scrollTop = 0;
        ui.hideSidebar();
        updateUI();
    }

    function updateUI() {
        switch (state.currentView) {
            case 'dashboard':
                viewRenderer.renderDashboard(state);
                break;
            case 'all-entries':
                viewRenderer.populateTagFilter(state.entries);
                viewRenderer.renderEntryList(state);
                break;
            case 'entry-detail-view':
                viewRenderer.renderEntryDetail(state.selectedEntry);
                break;
            case 'entry-form-view':
                viewRenderer.renderEntryForm(state);
                break;
            case 'calendar':
                viewRenderer.renderCalendar(state, {
                    onEventClick: entry => navigateTo('entry-detail-view', { id: entry.id }),
                    onDateClick: dateStr => navigateTo('entry-form-view', { prefillDate: dateStr }),
                });
                break;
            case 'assistant':
                viewRenderer.renderAssistant(state);
                break;
            case 'admin':
                viewRenderer.renderAdminPanel(state);
                break;
            case 'settings':
                viewRenderer.renderSettings(reminderService, state.hasGeminiKey);
                break;
        }
    }

    async function loadUserProfile(firebaseUser) {
        const userDocRef = db.collection('users').doc(firebaseUser.uid);
        try {
            const userDoc = await userDocRef.get();
            if (userDoc.exists) {
                const profile = {
                    uid: firebaseUser.uid,
                    email: firebaseUser.email,
                    ...userDoc.data(),
                };
                storageService.cacheUserProfile(firebaseUser.uid, profile);
                return profile;
            }

            // Ensure profile exists if missing (e.g., older Google Auth user)
            const newProfile = {
                email: firebaseUser.email || '',
                role: 'user',
                createdAt: firebase.firestore.FieldValue.serverTimestamp(),
            };
            await userDocRef.set(newProfile);
            const profile = { uid: firebaseUser.uid, email: firebaseUser.email, role: 'user' };
            storageService.cacheUserProfile(firebaseUser.uid, profile);
            return profile;
        } catch (error) {
            console.warn('Could not fetch user profile from Firestore, checking cache:', error);
            const cached = storageService.getCachedUserProfile(firebaseUser.uid);
            if (cached) {
                return { uid: firebaseUser.uid, email: firebaseUser.email, ...cached };
            }
            return { uid: firebaseUser.uid, email: firebaseUser.email || '', role: 'user' };
        }
    }

    async function handleFormSubmit(e) {
        e.preventDefault();
        const formError = document.getElementById('form-error');
        const title = document.getElementById('entry-title').value.trim();
        const content = document.getElementById('entry-content').value.trim();
        const tagsRaw = document.getElementById('entry-tags').value;
        const reminderEnabled = document.getElementById('reminder-enabled').checked;
        const reminderDateTime = document.getElementById('reminder-datetime').value;
        const existingId = document.getElementById('entry-id').value || null;
        const selectedMood = document.querySelector('#mood-picker .selected')?.dataset.mood || MOODS[0];

        if (!title || !content) {
            formError.textContent = 'Title and content are required.';
            formError.style.display = 'block';
            return;
        }

        if (reminderEnabled && !reminderDateTime) {
            formError.textContent = 'Please select a date and time for the reminder.';
            formError.style.display = 'block';
            return;
        }

        if (reminderEnabled && new Date(reminderDateTime).getTime() <= Date.now()) {
            formError.textContent = 'Reminder time must be in the future.';
            formError.style.display = 'block';
            return;
        }

        formError.style.display = 'none';

        const existingEntry = existingId ? state.entries.find(item => item.id === existingId) : null;
        const entryPayload = {
            title,
            content,
            tags: tagsRaw.split(',').map(tag => tag.trim()).filter(Boolean),
            mood: selectedMood,
            date: existingEntry ? existingEntry.date : entryDateInput.value,
            reminderEnabled,
            reminderDateTime: reminderEnabled ? reminderDateTime : null,
            googleCalendarEventId: existingEntry?.googleCalendarEventId || null,
        };

        const savedEntry = await storageService.saveEntry(state.currentUser.uid, entryPayload, existingId);

        if (existingId) {
            state.entries = state.entries.map(item => (item.id === existingId ? savedEntry : item));
        } else {
            state.entries = [savedEntry, ...state.entries];
        }
        state.entries.sort((a, b) => new Date(b.date) - new Date(a.date));
        await storageService.saveLocalEntries(state.currentUser.uid, state.entries);

        if (savedEntry.reminderEnabled) {
            reminderService.schedule(savedEntry);
        } else {
            reminderService.cancel(savedEntry.id);
        }

        if (savedEntry.googleCalendarEventId && googleCalendarService.hasActiveToken()) {
            try {
                await googleCalendarService.syncSingleEntry(savedEntry, linkEntryToCalendarEvent);
            } catch (error) {
                console.warn('Could not update linked Google Calendar event:', error);
            }
        }

        ui.showToast(existingId ? 'Entry updated.' : 'Entry saved.', 'success');
        navigateTo('all-entries');
    }

    async function linkEntryToCalendarEvent(entryId, eventId) {
        const idx = state.entries.findIndex(e => e.id === entryId);
        if (idx > -1) {
            state.entries[idx] = { ...state.entries[idx], googleCalendarEventId: eventId };
            await storageService.saveLocalEntries(state.currentUser.uid, state.entries);
            await storageService.saveEntry(state.currentUser.uid, state.entries[idx], entryId);
        }
    }

    async function deleteEntryById(entryId) {
        const entryToDelete = state.entries.find(e => e.id === entryId);
        if (!entryToDelete) return;

        const confirmed = await ui.confirm({
            title: 'Delete Entry',
            message: `Delete "${entryToDelete.title}"? This action cannot be undone.`,
            confirmText: 'Delete',
            danger: true,
        });
        if (!confirmed) return;

        reminderService.cancel(entryToDelete.id);

        if (entryToDelete.googleCalendarEventId) {
            await googleCalendarService.deleteEvent(entryToDelete.googleCalendarEventId);
        }

        state.entries = state.entries.filter(e => e.id !== entryId);
        await storageService.saveLocalEntries(state.currentUser.uid, state.entries);
        await storageService.deleteEntry(entryId);

        state.entryToEdit = null;
        state.selectedEntry = null;
        ui.showToast('Entry deleted.', 'info');
        navigateTo('all-entries');
    }

    function exportData(format) {
        if (state.entries.length === 0) {
            ui.showToast('No entries to export.', 'warning');
            return;
        }

        let dataStr;
        let mimeType;
        let filename;

        if (format === 'json') {
            dataStr = JSON.stringify(state.entries, null, 2);
            mimeType = 'application/json';
            filename = 'zen_diary_export.json';
        } else {
            dataStr = state.entries.map(entry => (
                `Title: ${entry.title}\nDate: ${new Date(entry.date).toLocaleString()}\nMood: ${entry.mood}\nTags: ${(entry.tags || []).join(', ')}\n\n${entry.content}\n---------------------------------------\n`
            )).join('\n');
            mimeType = 'text/plain';
            filename = 'zen_diary_export.txt';
        }

        const blob = new Blob([dataStr], { type: mimeType });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
        ui.showToast(`Exported entries as ${format.toUpperCase()}.`, 'success');
    }

    async function clearAllData() {
        if (state.entries.length === 0) {
            ui.showToast('There are no entries to delete.', 'info');
            return;
        }

        const confirmed = await ui.confirm({
            title: 'Clear All Diary Data',
            message: 'Are you absolutely sure you want to permanently delete ALL diary entries from your account and this device? This cannot be undone.',
            confirmText: 'Delete All',
            danger: true,
        });
        if (!confirmed) return;

        reminderService.cancelAll();

        if (googleCalendarService.hasActiveToken()) {
            ui.showToast('Cleaning up synced Google Calendar events...', 'info');
            for (const entry of state.entries) {
                if (entry.googleCalendarEventId) {
                    await googleCalendarService.deleteEvent(entry.googleCalendarEventId);
                }
            }
        }

        await storageService.clearAllEntries(state.currentUser.uid, state.entries);
        state.entries = [];
        ui.showToast('All your diary entries have been deleted.', 'success');
        updateUI();
    }

    async function handleLogout() {
        state.isLoggingOut = true;
        reminderService.cancelAll();
        sessionStorage.removeItem(SESSION_STORAGE_KEY);
        try {
            await auth.signOut();
        } catch (error) {
            console.error('Error signing out:', error);
        }
        window.location.replace('/index.html');
    }

    async function applyAssistantMutation(mutation) {
        if (!mutation || !state.currentUser) return [];

        if (mutation.type === 'create') {
            const savedEntry = await storageService.saveEntry(state.currentUser.uid, mutation.payload, null);
            state.entries = [savedEntry, ...state.entries].sort((a, b) => new Date(b.date) - new Date(a.date));
            await storageService.saveLocalEntries(state.currentUser.uid, state.entries);
            viewRenderer.populateTagFilter(state.entries);
            ui.showToast('Diary entry created and synchronized locally.', 'success');
            return [savedEntry];
        }

        if (mutation.type === 'update') {
            const existing = state.entries.find(e => e.id === mutation.targetEntryId);
            if (!existing) return [];

            const updatedPayload = {
                ...existing,
                ...mutation.payload,
                reminderEnabled: existing.reminderEnabled,
                reminderDateTime: existing.reminderDateTime,
                googleCalendarEventId: existing.googleCalendarEventId,
            };
            const savedEntry = await storageService.saveEntry(state.currentUser.uid, updatedPayload, existing.id);
            state.entries = state.entries
                .map(item => (item.id === existing.id ? savedEntry : item))
                .sort((a, b) => new Date(b.date) - new Date(a.date));
            await storageService.saveLocalEntries(state.currentUser.uid, state.entries);
            viewRenderer.populateTagFilter(state.entries);
            if (savedEntry.googleCalendarEventId && googleCalendarService.hasActiveToken()) {
                try {
                    await googleCalendarService.syncSingleEntry(savedEntry, linkEntryToCalendarEvent);
                } catch (error) {
                    console.warn('Could not update linked Google Calendar event:', error);
                }
            }
            ui.showToast('Diary entry updated and synchronized locally.', 'success');
            return [savedEntry];
        }

        return [];
    }

    function formatDuration(seconds) {
        const mins = Math.floor(seconds / 60);
        const secs = String(seconds % 60).padStart(2, '0');
        return `${mins}:${secs}`;
    }

    function blobToBase64(blob) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => {
                const dataUrl = String(reader.result || '');
                const commaIdx = dataUrl.indexOf(',');
                resolve(commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : '');
            };
            reader.onerror = () => reject(new Error('Could not read recorded audio.'));
            reader.readAsDataURL(blob);
        });
    }

    function pickSupportedAudioMimeType() {
        if (typeof MediaRecorder === 'undefined') return '';
        const candidates = [
            'audio/webm;codecs=opus',
            'audio/webm',
            'audio/mp4',
            'audio/ogg;codecs=opus',
        ];
        return candidates.find(type => MediaRecorder.isTypeSupported(type)) || '';
    }

    function resetVoiceUI() {
        isListeningVoice = false;
        if (recordingTimer) {
            clearInterval(recordingTimer);
            recordingTimer = null;
        }
        const voiceBtn = document.getElementById('assistant-voice-btn');
        const voiceStatus = document.getElementById('assistant-voice-status');
        if (voiceBtn) {
            voiceBtn.classList.remove('recording');
            voiceBtn.setAttribute('aria-pressed', 'false');
        }
        voiceStatus?.classList.add('hidden');
    }

    function stopVoiceRecognition({ submitAudio = false } = {}) {
        if (mediaRecorder && mediaRecorder.state !== 'inactive') {
            shouldSubmitRecordedAudio = submitAudio;
            try {
                mediaRecorder.stop();
            } catch {
                resetVoiceUI();
            }
            return;
        }

        if (mediaStream) {
            mediaStream.getTracks().forEach(track => track.stop());
            mediaStream = null;
        }

        if (voiceRecognition && isListeningVoice) {
            try {
                voiceRecognition.stop();
            } catch {
                // Ignore stop errors if already stopped
            }
        }
        resetVoiceUI();
    }

    async function handleVoiceAudioSubmit(audioBase64, mimeType, durationSec) {
        if (!state.currentUser || !audioBase64) return;

        const sendBtn = document.getElementById('assistant-send-btn');
        const voiceBtn = document.getElementById('assistant-voice-btn');
        const userMsgIdx = state.assistantMessages.length;

        state.assistantMessages.push({ role: 'user', text: `Voice note (${formatDuration(durationSec)})` });
        state.assistantMessages.push({ role: 'assistant', text: 'Listening & structuring your diary entry...', entries: [], usedGemini: true });
        if (sendBtn) sendBtn.disabled = true;
        if (voiceBtn) voiceBtn.disabled = true;
        viewRenderer.renderAssistant(state);

        try {
            const reply = await assistantService.askAudio({
                audioBase64,
                mimeType,
                entries: state.entries,
                uid: state.currentUser.uid,
            });
            if (reply.transcript) {
                state.assistantMessages[userMsgIdx] = {
                    role: 'user',
                    text: `"${reply.transcript}"`,
                };
            }
            const mutatedEntries = reply.mutation
                ? await applyAssistantMutation(reply.mutation)
                : [];
            state.assistantMessages[userMsgIdx + 1] = {
                role: 'assistant',
                text: reply.text,
                entries: mutatedEntries.length > 0 ? mutatedEntries : reply.entries,
                usedGemini: true,
            };
        } catch (error) {
            state.assistantMessages[userMsgIdx + 1] = {
                role: 'assistant',
                text: `Could not process voice note: ${error.message}`,
                entries: [],
                usedGemini: false,
            };
            ui.showToast(error.message, 'error');
        } finally {
            if (sendBtn) sendBtn.disabled = false;
            if (voiceBtn) voiceBtn.disabled = false;
            viewRenderer.renderAssistant(state);
        }
    }

    async function startAudioRecordingForGemini() {
        const voiceBtn = document.getElementById('assistant-voice-btn');
        const voiceStatus = document.getElementById('assistant-voice-status');
        const voiceLabel = document.getElementById('assistant-voice-label');

        try {
            mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        } catch (error) {
            ui.showToast('Microphone access was denied or unavailable.', 'error');
            return;
        }

        const chosenMime = pickSupportedAudioMimeType();
        audioChunks = [];
        recordingSeconds = 0;
        shouldSubmitRecordedAudio = false;

        try {
            mediaRecorder = chosenMime
                ? new MediaRecorder(mediaStream, { mimeType: chosenMime })
                : new MediaRecorder(mediaStream);
        } catch (error) {
            mediaStream.getTracks().forEach(t => t.stop());
            mediaStream = null;
            ui.showToast('Could not initialize audio recorder.', 'error');
            return;
        }

        mediaRecorder.ondataavailable = (event) => {
            if (event.data && event.data.size > 0) {
                audioChunks.push(event.data);
            }
        };

        mediaRecorder.onstop = async () => {
            const elapsed = recordingSeconds;
            const submitFlag = shouldSubmitRecordedAudio;
            const recordedMime = (mediaRecorder.mimeType || chosenMime || 'audio/webm').split(';')[0];
            const blob = new Blob(audioChunks, { type: recordedMime });

            if (mediaStream) {
                mediaStream.getTracks().forEach(track => track.stop());
                mediaStream = null;
            }
            mediaRecorder = null;
            audioChunks = [];
            resetVoiceUI();

            if (!submitFlag || blob.size === 0) return;

            try {
                const audioBase64 = await blobToBase64(blob);
                await handleVoiceAudioSubmit(audioBase64, recordedMime, elapsed);
            } catch (error) {
                ui.showToast(error.message, 'error');
            }
        };

        isListeningVoice = true;
        voiceBtn?.classList.add('recording');
        voiceBtn?.setAttribute('aria-pressed', 'true');
        voiceStatus?.classList.remove('hidden');
        if (voiceLabel) voiceLabel.textContent = 'Recording voice... 0:00 (click Stop & Send when done)';

        recordingTimer = setInterval(() => {
            recordingSeconds++;
            if (voiceLabel) {
                voiceLabel.textContent = `Recording voice... ${formatDuration(recordingSeconds)} (click Stop & Send when done)`;
            }
            if (recordingSeconds >= 120) {
                stopVoiceRecognition({ submitAudio: true });
            }
        }, 1000);

        mediaRecorder.start(250);
    }

    function toggleVoiceRecognition() {
        if (isListeningVoice) {
            stopVoiceRecognition({ submitAudio: true });
            return;
        }

        // Prefer native audio recording -> Gemini multimodal when Gemini API key is active
        if (state.hasGeminiKey && navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined') {
            startAudioRecordingForGemini();
            return;
        }

        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SpeechRecognition) {
            ui.showToast('Voice input requires microphone access or Chrome/Edge speech recognition.', 'warning');
            return;
        }

        const inputEl = document.getElementById('assistant-input');
        const voiceBtn = document.getElementById('assistant-voice-btn');
        const voiceStatus = document.getElementById('assistant-voice-status');
        const voiceLabel = document.getElementById('assistant-voice-label');
        const baseText = inputEl?.value ? `${inputEl.value.trim()} ` : '';
        let finalizedText = '';

        voiceRecognition = new SpeechRecognition();
        voiceRecognition.lang = navigator.language || 'en-US';
        voiceRecognition.interimResults = true;
        voiceRecognition.continuous = true;

        voiceRecognition.onstart = () => {
            isListeningVoice = true;
            voiceBtn?.classList.add('recording');
            voiceBtn?.setAttribute('aria-pressed', 'true');
            voiceStatus?.classList.remove('hidden');
            if (voiceLabel) voiceLabel.textContent = 'Listening (speech-to-text)...';
        };

        voiceRecognition.onresult = (event) => {
            let interimText = '';
            for (let i = event.resultIndex; i < event.results.length; i++) {
                const piece = event.results[i][0].transcript;
                if (event.results[i].isFinal) {
                    finalizedText += piece;
                } else {
                    interimText += piece;
                }
            }
            if (inputEl) {
                inputEl.value = `${baseText}${finalizedText}${interimText}`.trimStart();
            }
        };

        voiceRecognition.onerror = (event) => {
            if (event.error !== 'aborted') {
                ui.showToast(`Voice recognition error: ${event.error}`, 'error');
            }
            resetVoiceUI();
        };

        voiceRecognition.onend = () => {
            resetVoiceUI();
        };

        try {
            voiceRecognition.start();
        } catch {
            resetVoiceUI();
            ui.showToast('Could not start voice dictation.', 'error');
        }
    }

    async function handleAssistantQuery(queryText) {
        const trimmed = String(queryText || '').trim();
        if (!trimmed || !state.currentUser) return;

        stopVoiceRecognition();

        const inputEl = document.getElementById('assistant-input');
        const sendBtn = document.getElementById('assistant-send-btn');

        state.assistantMessages.push({ role: 'user', text: trimmed });
        state.assistantMessages.push({ role: 'assistant', text: 'Thinking...', entries: [], usedGemini: state.hasGeminiKey });
        if (inputEl) inputEl.value = '';
        if (sendBtn) sendBtn.disabled = true;
        viewRenderer.renderAssistant(state);

        try {
            const reply = await assistantService.ask({
                query: trimmed,
                entries: state.entries,
                uid: state.currentUser.uid,
            });
            const mutatedEntries = reply.mutation
                ? await applyAssistantMutation(reply.mutation)
                : [];
            state.assistantMessages[state.assistantMessages.length - 1] = {
                role: 'assistant',
                text: reply.text,
                entries: mutatedEntries.length > 0 ? mutatedEntries : reply.entries,
                usedGemini: reply.usedGemini,
            };
        } catch (error) {
            state.assistantMessages[state.assistantMessages.length - 1] = {
                role: 'assistant',
                text: `Sorry, something went wrong: ${error.message}`,
                entries: [],
                usedGemini: false,
            };
        } finally {
            if (sendBtn) sendBtn.disabled = false;
            viewRenderer.renderAssistant(state);
        }
    }

    async function handleSummarizeSelectedEntry() {
        const entry = state.selectedEntry;
        const summaryBox = document.getElementById('detail-ai-summary');
        const summarizeBtn = document.getElementById('detail-summarize-btn');
        if (!entry || !summaryBox || !state.currentUser) return;

        if (summarizeBtn) {
            summarizeBtn.disabled = true;
            summarizeBtn.textContent = 'Summarizing...';
        }
        summaryBox.classList.remove('hidden');
        summaryBox.textContent = 'Generating summary...';

        try {
            const { text } = await assistantService.summarizeEntry({
                entry,
                uid: state.currentUser.uid,
            });
            summaryBox.innerHTML = formatAssistantMarkup(text);
        } catch (error) {
            summaryBox.textContent = 'Could not generate summary.';
            ui.showToast(error.message, 'error');
        } finally {
            if (summarizeBtn) {
                summarizeBtn.disabled = false;
                summarizeBtn.textContent = 'Summarize';
            }
        }
    }

    function bindEvents() {
        window.addEventListener('online', () => {
            ui.updateConnectionStatus();
            if (state.currentUser) {
                storageService.loadEntries(state.currentUser.uid).then(({ entries }) => {
                    state.entries = entries;
                    updateUI();
                });
            }
        });
        window.addEventListener('offline', ui.updateConnectionStatus);

        document.querySelector('.sidebar-nav')?.addEventListener('click', (e) => {
            const logoutBtn = e.target.closest('#logout-btn');
            if (logoutBtn) {
                e.preventDefault();
                handleLogout();
                return;
            }
            const navItem = e.target.closest('.nav-item[data-view]');
            if (navItem) {
                e.preventDefault();
                navigateTo(navItem.dataset.view);
            }
        });

        // Delegated clicks inside main content (entry cards, navigation buttons, detail view buttons)
        document.addEventListener('click', (e) => {
            const card = e.target.closest('.entry-card[data-id], .assistant-entry-chip[data-id]');
            if (card) {
                navigateTo('entry-detail-view', { id: card.dataset.id });
                return;
            }
            const promptChip = e.target.closest('.prompt-chip[data-prompt]');
            if (promptChip) {
                handleAssistantQuery(promptChip.dataset.prompt);
                return;
            }
            const navTrigger = e.target.closest('button[data-view]');
            if (navTrigger) {
                navigateTo(navTrigger.dataset.view);
                return;
            }
            if (e.target.id === 'detail-edit-btn' && state.selectedEntry) {
                navigateTo('entry-form-view', { id: state.selectedEntry.id });
            } else if (e.target.id === 'detail-summarize-btn' && state.selectedEntry) {
                handleSummarizeSelectedEntry();
            } else if (e.target.id === 'detail-back-btn') {
                navigateTo(state.previousView || 'all-entries');
            } else if (e.target.id === 'detail-delete-btn' && state.selectedEntry) {
                deleteEntryById(state.selectedEntry.id);
            }
        });

        // Keyboard accessibility for entry cards
        document.addEventListener('keydown', (e) => {
            if (e.key !== 'Enter' && e.key !== ' ') return;
            const card = e.target.closest('.entry-card[data-id]');
            if (card) {
                e.preventDefault();
                navigateTo('entry-detail-view', { id: card.dataset.id });
            }
        });

        document.getElementById('add-entry-fab')?.addEventListener('click', () => {
            navigateTo('entry-form-view');
        });

        document.getElementById('search-input')?.addEventListener('input', () => {
            viewRenderer.renderEntryList(state);
        });
        document.getElementById('tag-filter')?.addEventListener('change', () => {
            viewRenderer.renderEntryList(state);
        });

        entryForm?.addEventListener('submit', handleFormSubmit);
        document.getElementById('cancel-btn')?.addEventListener('click', () => {
            if (state.entryToEdit) {
                navigateTo('entry-detail-view', { id: state.entryToEdit.id });
            } else {
                navigateTo('dashboard');
            }
        });
        document.getElementById('delete-btn')?.addEventListener('click', () => {
            const id = document.getElementById('entry-id').value;
            if (id) deleteEntryById(id);
        });

        document.getElementById('mood-picker')?.addEventListener('click', (e) => {
            const button = e.target.closest('.mood-option');
            if (button) {
                viewRenderer.renderMoodPicker(button.dataset.mood);
            }
        });

        const reminderCheckbox = document.getElementById('reminder-enabled');
        const reminderOptionsDiv = document.getElementById('reminder-options');
        reminderCheckbox?.addEventListener('change', () => {
            reminderOptionsDiv?.classList.toggle('hidden', !reminderCheckbox.checked);
        });

        document.getElementById('enable-notifications-btn')?.addEventListener('click', async () => {
            await reminderService.requestPermission();
            viewRenderer.renderSettings(reminderService, state.hasGeminiKey);
        });

        document.getElementById('theme-toggle-btn')?.addEventListener('click', () => {
            state.theme = ui.toggleTheme();
            viewRenderer.renderSettings(reminderService, state.hasGeminiKey);
            if (state.currentView === 'dashboard') {
                viewRenderer.renderChart(state.entries);
            } else if (state.currentView === 'calendar') {
                updateUI();
            }
        });

        document.getElementById('assistant-inline-key-form')?.addEventListener('submit', async (e) => {
            e.preventDefault();
            const inlineInput = document.getElementById('assistant-inline-key-input');
            const keyVal = inlineInput?.value.trim() || '';
            if (!keyVal) {
                ui.showToast('Please paste your Gemini API key first.', 'warning');
                return;
            }
            await assistantService.saveApiKey(state.currentUser.uid, keyVal);
            state.hasGeminiKey = true;
            state.useLocalAssistantMode = false;
            if (inlineInput) inlineInput.value = '';
            viewRenderer.renderAssistant(state);
            ui.showToast('Gemini API key saved! Gemini Chat is ready.', 'success');
            document.getElementById('assistant-input')?.focus();
        });

        document.getElementById('assistant-use-local-btn')?.addEventListener('click', () => {
            state.useLocalAssistantMode = true;
            viewRenderer.renderAssistant(state);
            document.getElementById('assistant-input')?.focus();
        });

        document.getElementById('assistant-voice-btn')?.addEventListener('click', toggleVoiceRecognition);
        document.getElementById('assistant-voice-send-btn')?.addEventListener('click', () => stopVoiceRecognition({ submitAudio: true }));
        document.getElementById('assistant-voice-cancel-btn')?.addEventListener('click', () => stopVoiceRecognition({ submitAudio: false }));

        document.getElementById('assistant-form')?.addEventListener('submit', (e) => {
            e.preventDefault();
            const input = document.getElementById('assistant-input');
            if (input) handleAssistantQuery(input.value);
        });

        document.getElementById('save-gemini-key-btn')?.addEventListener('click', async () => {
            const input = document.getElementById('gemini-api-key-input');
            const keyVal = input?.value.trim() || '';
            if (!keyVal) {
                ui.showToast('Please enter a Gemini API key first.', 'warning');
                return;
            }
            await assistantService.saveApiKey(state.currentUser.uid, keyVal);
            state.hasGeminiKey = true;
            state.useLocalAssistantMode = false;
            if (input) input.value = '';
            viewRenderer.renderSettings(reminderService, state.hasGeminiKey);
            ui.showToast('Gemini API key saved securely on this device.', 'success');
        });

        document.getElementById('clear-gemini-key-btn')?.addEventListener('click', async () => {
            await assistantService.saveApiKey(state.currentUser.uid, '');
            state.hasGeminiKey = false;
            state.useLocalAssistantMode = false;
            const input = document.getElementById('gemini-api-key-input');
            if (input) input.value = '';
            viewRenderer.renderSettings(reminderService, state.hasGeminiKey);
            ui.showToast('Gemini API key cleared.', 'info');
        });

        document.getElementById('export-json-btn')?.addEventListener('click', () => exportData('json'));
        document.getElementById('export-txt-btn')?.addEventListener('click', () => exportData('txt'));
        document.getElementById('clear-data-btn')?.addEventListener('click', clearAllData);

        document.getElementById('google-calendar-sync-btn')?.addEventListener('click', (e) => {
            if (state.entries.length === 0) {
                ui.showToast('No diary entries to sync yet.', 'info');
                return;
            }

            const syncBtn = e.currentTarget;
            const labelSpan = syncBtn.querySelector('span') || syncBtn;
            const setBusy = (busy) => {
                syncBtn.disabled = busy;
                labelSpan.textContent = busy ? 'Syncing...' : 'Sync Now';
            };

            setBusy(true);
            googleCalendarService.requestSync({
                onAuthorized: async () => {
                    ui.showToast('Syncing entries with Google Calendar...', 'info');
                    try {
                        const { createdCount, updatedCount, failedCount } = await googleCalendarService.syncEntries(
                            state.entries,
                            linkEntryToCalendarEvent
                        );
                        const summary = `Sync complete: ${createdCount} created, ${updatedCount} updated${failedCount ? `, ${failedCount} failed` : ''}.`;
                        ui.showToast(summary, failedCount ? 'warning' : 'success');
                    } finally {
                        setBusy(false);
                    }
                },
                onError: (msg) => {
                    setBusy(false);
                    ui.showToast(msg, 'error');
                },
            });
        });

        document.querySelector('.sidebar-open-btn')?.addEventListener('click', ui.showSidebar);
        document.querySelector('.sidebar-close-btn')?.addEventListener('click', ui.hideSidebar);
        document.querySelector('.sidebar-overlay')?.addEventListener('click', ui.hideSidebar);
    }

    function injectAdminNavIfNeeded() {
        const sidebarNav = document.querySelector('.sidebar-nav');
        if (!sidebarNav || state.currentUser?.role !== 'admin') return;
        if (sidebarNav.querySelector('.nav-item[data-view="admin"]')) return;

        const adminLink = document.createElement('a');
        adminLink.href = '#';
        adminLink.className = 'nav-item';
        adminLink.dataset.view = 'admin';
        adminLink.setAttribute('role', 'button');
        adminLink.innerHTML = `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg><span>Admin</span>`;
        sidebarNav.appendChild(adminLink);
    }

    bindEvents();
    ui.updateConnectionStatus();

    auth.onAuthStateChanged(async (firebaseUser) => {
        if (!firebaseUser) {
            if (state.isLoggingOut) return;
            reminderService.cancelAll();
            sessionStorage.removeItem(SESSION_STORAGE_KEY);
            window.location.replace('/login.html');
            return;
        }

        if (state.initialized && state.currentUser?.uid === firebaseUser.uid) {
            return;
        }

        state.initialized = true;
        state.currentUser = await loadUserProfile(firebaseUser);
        sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify({
            uid: firebaseUser.uid,
            email: firebaseUser.email,
        }));

        const { entries, fromCacheOnly } = await storageService.loadEntries(firebaseUser.uid);
        state.entries = entries;
        state.entries.forEach(entry => reminderService.schedule(entry));
        state.hasGeminiKey = Boolean(await assistantService.loadApiKey(firebaseUser.uid));

        injectAdminNavIfNeeded();
        googleCalendarService.ensureGapiClient();

        const yearEl = document.getElementById('copyright-year');
        if (yearEl) {
            yearEl.textContent = String(new Date().getFullYear());
        }

        ui.hideAppLoader();
        navigateTo(state.currentView);

        if (fromCacheOnly && !navigator.onLine) {
            ui.showToast('Offline mode: showing cached diary entries.', 'info');
        }
    });
});

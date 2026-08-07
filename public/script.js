import { cryptoService } from './crypto.js';


document.addEventListener('DOMContentLoaded', () => {
    // --- STATE MANAGEMENT ---
    const state = {
        entries: [],
        currentView: 'dashboard',
        entryToEdit: null,
        theme: 'light',
        currentUser: null,
    };
    const SESSION_STORAGE_KEY = 'zenDiarySession';
    const MOODS = ['😊', '😐', '😢', '😠', '😮', '😎'];
    let LOCAL_STORAGE_KEY = 'zenDiaryEntries'; // Will be made user-specific
    let diaryChart = null;
    let calendar = null;

    // --- DOM ELEMENT REFERENCES ---
    const appLoader = document.getElementById('app-loader');
    const mainContent = document.querySelector('.main-content');
    const views = document.querySelectorAll('.view');
    const navItems = document.querySelectorAll('.nav-item');
    const viewTitle = document.querySelector('.view-title');
    const sidebar = document.querySelector('.sidebar');
    const sidebarOverlay = document.querySelector('.sidebar-overlay');
    
    // Dashboard
    const dashboardContent = document.getElementById('dashboard-content');

    // Entry List
    const entryListContainer = document.getElementById('entry-list-container');
    const searchInput = document.getElementById('search-input');
    const tagFilter = document.getElementById('tag-filter');

    // Calendar
    const calendarContainer = document.getElementById('calendar-container');
    const offlineIndicator = document.getElementById('offline-indicator');

    // Admin
    const userListContainer = document.getElementById('user-list-container');

    // Entry Form
    const entryForm = document.getElementById('entry-form');
    const entryIdInput = document.getElementById('entry-id');
    // Create a hidden input to hold the selected date for new entries
    const entryDateInput = document.createElement('input');
    entryDateInput.type = 'hidden';
    entryDateInput.id = 'entry-date';
    const entryTitleInput = document.getElementById('entry-title');
    const entryContentInput = document.getElementById('entry-content');
    const entryTagsInput = document.getElementById('entry-tags');
    const moodPicker = document.getElementById('mood-picker');
    const reminderEnabledCheckbox = document.getElementById('reminder-enabled');
    const reminderOptionsDiv = document.getElementById('reminder-options');
    const formError = document.getElementById('form-error');
    const saveBtnText = document.getElementById('save-btn-text');
    const deleteBtn = document.getElementById('delete-btn');
    const cancelBtn = document.getElementById('cancel-btn');

    // Settings
    const themeToggleBtn = document.getElementById('theme-toggle-btn');
    const themeIcon = document.getElementById('theme-icon');
    const themeText = document.getElementById('theme-text');
    const notificationStatus = document.getElementById('notification-permission-status');
    const enableNotificationsBtn = document.getElementById('enable-notifications-btn');
    const exportJsonBtn = document.getElementById('export-json-btn');
    const exportTxtBtn = document.getElementById('export-txt-btn');
    const clearDataBtn = document.getElementById('clear-data-btn');
    const googleCalendarSyncBtn = document.getElementById('google-calendar-sync-btn');

    // Buttons
    const addEntryFab = document.getElementById('add-entry-fab');
    const sidebarOpenBtn = document.querySelector('.sidebar-open-btn');
    const sidebarCloseBtn = document.querySelector('.sidebar-close-btn');

    // --- LOCAL STORAGE SERVICE ---
    const storageService = {
        loadEntries: () => {
            try {
                const encryptedData = localStorage.getItem(LOCAL_STORAGE_KEY);
                if (!encryptedData) return [];
                const json = cryptoService.decrypt(encryptedData);
                const entries = JSON.parse(json);
                return entries.sort((a, b) => new Date(b.date) - new Date(a.date));
            } catch (error) {
                console.error('Error loading entries from localStorage', error);
                localStorage.removeItem(LOCAL_STORAGE_KEY); // Clear corrupted data
                return [];
            }
        },

        saveEntries: (entries) => {
            try {
                const json = JSON.stringify(entries);
                const encryptedData = cryptoService.encrypt(json);
                localStorage.setItem(LOCAL_STORAGE_KEY, encryptedData);
            } catch (error) {
                console.error('Error saving entries to localStorage', error);
                alert('Could not save your diary entry.');
            }
        }
    };

    // --- GOOGLE CALENDAR API SERVICE ---
    const googleApiService = {
        // IMPORTANT: Replace with your credentials from Google Cloud Console
        API_KEY: 'YOUR_GOOGLE_API_KEY',
        CLIENT_ID: 'YOUR_GOOGLE_CLIENT_ID',
        DISCOVERY_DOCS: ["https://www.googleapis.com/discovery/v1/apis/calendar/v3/rest"],
        SCOPES: "https://www.googleapis.com/auth/calendar.events",
        gapiInited: false,
        tokenClient: null,

        initClient: () => {
            gapi.load('client', async () => {
                await gapi.client.init({
                    apiKey: googleApiService.API_KEY,
                    discoveryDocs: googleApiService.DISCOVERY_DOCS,
                });
                googleApiService.gapiInited = true;
            });
        },

        handleAuthClick: () => {
            if (googleApiService.API_KEY === 'YOUR_GOOGLE_API_KEY' || googleApiService.CLIENT_ID === 'YOUR_GOOGLE_CLIENT_ID') {
                alert('Google Calendar Sync is not configured. Please add API Key and Client ID.');
                return;
            }

            googleApiService.tokenClient = google.accounts.oauth2.initTokenClient({
                client_id: googleApiService.CLIENT_ID,
                scope: googleApiService.SCOPES,
                callback: async (tokenResponse) => {
                    if (tokenResponse.error) {
                        throw (tokenResponse);
                    }
                    await googleApiService.syncEntries();
                },
            });

            // If the user has not granted access before, request it.
            // Otherwise, gapi.client.getToken() will be null and the request will be made.
            if (gapi.client.getToken() === null) {
                googleApiService.tokenClient.requestAccessToken({prompt: 'consent'});
            } else {
                googleApiService.tokenClient.requestAccessToken({prompt: ''});
            }
        },

        syncEntries: async () => {
            alert('Starting sync with Google Calendar...');
            let syncedCount = 0;
            let createdCount = 0;

            for (const entry of state.entries) {
                const event = {
                    'summary': `${entry.mood} ${entry.title}`,
                    'description': entry.content,
                    'start': {
                        'date': new Date(entry.date).toISOString().split('T')[0],
                    },
                    'end': {
                        'date': new Date(entry.date).toISOString().split('T')[0],
                    },
                };

                try {
                    if (entry.googleCalendarEventId) {
                        // Entry exists, update it
                        await gapi.client.calendar.events.update({ 'calendarId': 'primary', 'eventId': entry.googleCalendarEventId, 'resource': event });
                        syncedCount++;
                    } else {
                        // New entry, insert it and save the new event ID
                        const response = await gapi.client.calendar.events.insert({ 'calendarId': 'primary', 'resource': event });
                        const newEventId = response.result.id;
                        if (newEventId) {
                            // Update the entry in the state and save it back to localStorage
                            const entryIndex = state.entries.findIndex(e => e.id === entry.id);
                            state.entries[entryIndex].googleCalendarEventId = newEventId;
                            storageService.saveEntries(state.entries);
                            createdCount++;
                        }
                    }
                } catch (error) {
                    console.error('Error syncing entry:', entry.title, error);
                }
            }
            alert(`Sync complete! ${createdCount} entries created, ${syncedCount} entries updated.`);
        }
    };

    // --- REMINDER SERVICE ---
    const reminderService = {
        permission: Notification.permission,
        scheduledReminders: new Map(),

        requestPermission: async () => {
            reminderService.permission = await Notification.requestPermission();
            updateUI();
        },

        schedule: (entry) => {
            if (reminderService.permission !== 'granted' || !entry.reminderEnabled || !entry.reminderDateTime) {
                return;
            }

            // Clear any existing reminder for this entry
            reminderService.cancel(entry.id);

            const reminderTime = new Date(entry.reminderDateTime).getTime();
            const now = new Date().getTime();
            const delay = reminderTime - now;

            if (delay > 0) {
                const timeoutId = setTimeout(() => {
                    new Notification(`Reminder: ${entry.title}`, {
                        body: entry.content.substring(0, 100) + '...',
                        icon: '/favicon.ico', // Optional: Add an icon
                    });
                    reminderService.scheduledReminders.delete(entry.id);
                }, delay);
                reminderService.scheduledReminders.set(entry.id, timeoutId);
            }
        },

        cancel: (entryId) => {
            if (reminderService.scheduledReminders.has(entryId)) {
                clearTimeout(reminderService.scheduledReminders.get(entryId));
                reminderService.scheduledReminders.delete(entryId);
            }
        }
    };

    // --- VIEW & ROUTING ---
    function navigateTo(viewId, params = {}) {
        state.currentView = viewId;
        // Correctly handle editing an entry vs. creating a new one with a pre-filled date
        if (params && params.id) {
            state.entryToEdit = state.entries.find(e => e.id === params.id);
        } else {
            state.entryToEdit = null;
        }
        state.prefillDate = params.prefillDate || null;

        views.forEach(view => view.classList.remove('active'));
        document.getElementById(viewId).classList.add('active');

        navItems.forEach(item => item.classList.remove('active'));
        document.querySelector(`.nav-item[data-view="${viewId}"]`)?.classList.add('active');

        const title = viewId.replace('-', ' ').replace(/\b\w/g, l => l.toUpperCase());
        viewTitle.textContent = title;
        mainContent.scrollTop = 0; // Scroll to top on view change

        hideSidebar();
        updateUI();
    }

    function updateUI() {
        switch (state.currentView) {
            case 'dashboard':
                renderDashboard();
                break;
            case 'all-entries':
                renderEntryList();
                break;
            case 'entry-form-view':
                renderEntryForm();
                break;
            case 'calendar':
                renderCalendar();
                break;
            case 'admin':
                renderAdminPanel();
                break;
            case 'settings':
                 renderSettings();
                 break;
        }
    }

    // --- RENDERING FUNCTIONS ---
    function renderDashboard() {
        if (state.entries.length === 0) {
            dashboardContent.innerHTML = `
                <div class="card empty-state">
                    <h3>Your diary is empty</h3>
                    <p>Start by writing your first entry.</p>
                    <button type="button" class="btn btn-primary" data-view="entry-form-view">Create New Entry</button>
                </div>
            `;
            return;
        }

        const recentEntries = state.entries.slice(0, 3);
        const recentEntriesHtml = recentEntries.map(entry => renderEntryCard(entry)).join('');

        dashboardContent.innerHTML = `
            <div class="dashboard-section">
                <h3>Recent Entries</h3>
                <div class="entry-grid">
                    ${recentEntriesHtml}
                </div>
                ${state.entries.length > 3 ? `
                <div class="view-all-btn" data-view="all-entries">
                    <button data-view="all-entries">View All Entries</button>
                </div>` : ''}
            </div>
            <div class="dashboard-section">
                <h3>Your Activity</h3>
                <div class="card">
                    <canvas id="entryChart"></canvas>
                </div>
            </div>
        `;
        renderChart();
    }
    
    function renderEntryList() {
        const searchTerm = searchInput.value.toLowerCase();
        const selectedTag = tagFilter.value;

        const filteredEntries = state.entries.filter(entry => {
            const matchesSearch = searchTerm === '' ||
                entry.title.toLowerCase().includes(searchTerm) ||
                entry.content.toLowerCase().includes(searchTerm);
            
            const matchesTag = selectedTag === '' || entry.tags.includes(selectedTag);

            return matchesSearch && matchesTag;
        });

        if (filteredEntries.length === 0) {
            entryListContainer.innerHTML = `
                <div class="card empty-state" style="grid-column: 1 / -1;">
                    <h3>No entries found</h3>
                    <p>Try adjusting your search or filters, or create a new entry.</p>
                </div>
            `;
        } else {
            entryListContainer.innerHTML = filteredEntries.map(entry => renderEntryCard(entry)).join('');
        }

        populateTagFilter();
    }

    function renderEntryForm() {
        const entry = state.entryToEdit;
        if (entry) {
            entryIdInput.value = entry.id;
            entryDateInput.value = entry.date; // Store date for updates
            entryTitleInput.value = entry.title;
            entryContentInput.value = entry.content;
            entryTagsInput.value = entry.tags.join(', ');
            renderMoodPicker(entry.mood);
            reminderEnabledCheckbox.checked = entry.reminderEnabled || false;
            reminderOptionsDiv.classList.toggle('hidden', !reminderEnabledCheckbox.checked);
            if (entry.reminderDateTime) {
                document.getElementById('reminder-datetime').value = entry.reminderDateTime;
            }
            saveBtnText.textContent = 'Update';
            deleteBtn.style.display = 'inline-flex';
        } else {
            entryForm.reset();
            entryIdInput.value = '';
            // Use the pre-filled date from the calendar click, or default to now
            entryDateInput.value = state.prefillDate || new Date().toISOString();
            renderMoodPicker(MOODS[0]);
            saveBtnText.textContent = 'Save';
            reminderEnabledCheckbox.checked = false;
            reminderOptionsDiv.classList.add('hidden');
            deleteBtn.style.display = 'none';
        }
        formError.style.display = 'none';
    }

    function renderCalendar() {
        if (calendar) {
            calendar.destroy();
        }

        const calendarEvents = state.entries.map(entry => ({
            id: entry.id,
            title: `${entry.mood} ${entry.title}`,
            start: entry.date,
            allDay: true,
            extendedProps: {
                entry: entry
            }
        }));

        calendar = new FullCalendar.Calendar(calendarContainer, {
            initialView: 'dayGridMonth',
            headerToolbar: {
                left: 'prev,next today',
                center: 'title',
                right: 'dayGridMonth,timeGridWeek,listWeek'
            },
            events: calendarEvents,
            eventClick: function(info) {
                const entry = state.entries.find(e => e.id === info.event.id);
                if (entry) {
                    navigateTo('entry-form-view', entry);
                }
            },
            dateClick: function(info) {
                // When a date is clicked, pass the date to the form view
                navigateTo('entry-form-view', { prefillDate: info.dateStr });
            },
            // Theming for light/dark mode
            eventColor: getComputedStyle(document.documentElement).getPropertyValue('--accent-primary').trim(),
        });

        calendar.render();
    }

    async function renderAdminPanel() {
        if (state.currentUser?.role !== 'admin') {
            userListContainer.innerHTML = `<p>You do not have permission to view this page.</p>`;
            return;
        }

        userListContainer.innerHTML = `<p>Loading users...</p>`;
        try {
            const snapshot = await db.collection('users').orderBy('createdAt', 'desc').get();
            const users = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));

            const userListHtml = users.map(user => `
                <div class="setting-item">
                    <div>
                        <h4>${user.email}</h4>
                        <p>Role: ${user.role} | UID: ${user.id}</p>
                    </div>
                </div>
            `).join('');
            userListContainer.innerHTML = userListHtml;
        } catch (error) {
            console.error("Error fetching users:", error);
            userListContainer.innerHTML = `<p>Could not load user list.</p>`;
        }
    }

    function renderSettings() {
        const currentTheme = document.documentElement.classList.contains('dark') ? 'dark' : 'light';
        if (currentTheme === 'dark') {
            themeIcon.innerHTML = `<svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5" /><line x1="12" y1="1" x2="12" y2="3" /><line x1="12" y1="21" x2="12" y2="23" /><line x1="4.22" y1="4.22" x2="5.64" y2="5.64" /><line x1="18.36" y1="18.36" x2="19.78" y2="19.78" /><line x1="1" y1="12" x2="3" y2="12" /><line x1="21" y1="12" x2="23" y2="12" /><line x1="4.22" y1="19.78" x2="5.64" y2="18.36" /><line x1="18.36" y1="5.64" x2="19.78" y2="4.22" /></svg>`;
            themeText.textContent = 'Light Mode';
        } else {
            themeIcon.innerHTML = `<svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" /></svg>`;
            themeText.textContent = 'Dark Mode';
        }

        // Update notification setting UI
        switch (reminderService.permission) {
            case 'granted':
                notificationStatus.textContent = 'Browser notifications are enabled.';
                enableNotificationsBtn.textContent = 'Enabled';
                enableNotificationsBtn.disabled = true;
                break;
            case 'denied':
                notificationStatus.textContent = 'Notifications are blocked by your browser.';
                enableNotificationsBtn.textContent = 'Blocked';
                enableNotificationsBtn.disabled = true;
                break;
            default: // 'default'
                notificationStatus.textContent = 'Enable browser notifications for reminders.';
                enableNotificationsBtn.textContent = 'Enable';
                enableNotificationsBtn.disabled = false;
        }
    }
    
    function renderMoodPicker(selectedMood) {
        moodPicker.innerHTML = MOODS.map(mood => `
            <button type="button" class="mood-option ${mood === selectedMood ? 'selected' : ''}" data-mood="${mood}" aria-label="Mood ${mood}">
                ${mood}
            </button>
        `).join('');
    }

    function renderEntryCard(entry) {
        const date = new Date(entry.date).toLocaleDateString('en-US', {
            weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
        });
        const snippet = entry.content.substring(0, 100) + (entry.content.length > 100 ? '...' : '');
        const tagsHtml = entry.tags.length > 0
            ? `<div class="entry-card-tags">${entry.tags.map(tag => `<span class="tag">${tag}</span>`).join('')}</div>`
            : '';

        return `
            <article class="entry-card" data-id="${entry.id}" tabindex="0" role="button" aria-label="View entry titled ${entry.title}">
                <div class="entry-card-content">
                    <div class="entry-card-header">
                        <h4>${entry.title}</h4>
                        <span class="entry-card-mood">${entry.mood}</span>
                    </div>
                    <p class="entry-card-date">${date}</p>
                    <p class="entry-card-snippet">${snippet}</p>
                </div>
                ${tagsHtml}
            </article>
        `;
    }

    function renderChart() {
        const chartCanvas = document.getElementById('entryChart');
        if (!chartCanvas) return;

        const data = {};
        state.entries.forEach(entry => {
            const date = new Date(entry.date);
            const monthYear = date.toLocaleString('default', { month: 'short', year: '2-digit' });
            data[monthYear] = (data[monthYear] || 0) + 1;
        });

        const sortedData = Object.entries(data)
            .map(([name, count]) => ({ name, count, date: new Date(name) }))
            .sort((a, b) => a.date - b.date)
            .slice(-12);

        const isDarkMode = document.documentElement.classList.contains('dark');
        const gridColor = isDarkMode ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.1)';
        const tickColor = isDarkMode ? '#9ca3af' : '#6b7280';
        const accentColor = getComputedStyle(document.documentElement).getPropertyValue('--accent-primary').trim();

        if (diaryChart) {
            diaryChart.destroy();
        }

        diaryChart = new Chart(chartCanvas, {
            type: 'bar',
            data: {
                labels: sortedData.map(d => d.name),
                datasets: [{
                    label: 'Entries',
                    data: sortedData.map(d => d.count),
                    backgroundColor: accentColor,
                    borderRadius: 4,
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                scales: {
                    y: {
                        beginAtZero: true,
                        ticks: { color: tickColor, stepSize: 1 },
                        grid: { color: gridColor },
                    },
                    x: {
                        ticks: { color: tickColor },
                        grid: { display: false },
                    }
                },
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        backgroundColor: isDarkMode ? '#1f2937' : '#ffffff',
                        titleColor: isDarkMode ? '#f9fafb' : '#1f2937',
                        bodyColor: isDarkMode ? '#f9fafb' : '#1f2937',
                        borderColor: gridColor,
                        borderWidth: 1
                    }
                }
            }
        });
    }

    function populateTagFilter() {
        const allTags = new Set();
        state.entries.forEach(entry => entry.tags.forEach(tag => allTags.add(tag)));
        const currentVal = tagFilter.value;
        tagFilter.innerHTML = '<option value="">Filter by tag</option>';
        Array.from(allTags).sort().forEach(tag => {
            const option = document.createElement('option');
            option.value = tag;
            option.textContent = tag;
            tagFilter.appendChild(option);
        });
        tagFilter.value = currentVal;
    }
    
    // --- EVENT HANDLERS ---
    async function handleNavClick(e) {
        // Check for the logout button FIRST to prevent navigation errors
        const logoutButton = e.target.closest('#logout-btn');
        if (logoutButton) {
            handleLogout();
            return; // Stop the function here
        }

        // If it wasn't a logout, proceed with normal navigation
        const target = e.target.closest('.nav-item');
        if (target) {
            navigateTo(target.dataset.view);
        }
    }

    async function handleFormSubmit(e) {
        e.preventDefault();
        const date = entryDateInput.value;
        const title = entryTitleInput.value.trim();
        const content = entryContentInput.value.trim();

        if (!title || !content) {
            formError.textContent = 'Title and content are required.';
            formError.style.display = 'block';
            return;
        }
        formError.style.display = 'none';

        const id = entryIdInput.value;
        const selectedMood = moodPicker.querySelector('.selected')?.dataset.mood || MOODS[0];
        const reminderEnabled = reminderEnabledCheckbox.checked;
        const reminderDateTime = document.getElementById('reminder-datetime').value;

        const entryData = {
            title,
            content,
            tags: entryTagsInput.value.split(',').map(tag => tag.trim()).filter(Boolean),
            mood: selectedMood,
            reminderEnabled: reminderEnabled,
            reminderDateTime: reminderEnabled ? reminderDateTime : null,
        };

        // --- Local Storage CRUD ---
        if (reminderEnabled && !reminderDateTime) {
            return alert('Please select a date and time for the reminder.');
        }

        if (id) { // Update existing entry
            state.entries = state.entries.map(e => e.id === id ? { ...e, ...entryData } : e);
        } else { // Add new entry
            // Use the date from the hidden input
            const newEntry = { ...entryData, id: Date.now().toString(), date: new Date(date).toISOString(), uid: state.currentUser.uid };
            state.entries.push(newEntry);
        }
        
        storageService.saveEntries(state.entries);
        updateUI(); // Manually trigger UI update
        /*
        if (id) {
            await firestoreService.updateEntry(id, entryData);
        } else {
            const entryWithUser = { ...entryData, date: new Date().toISOString(), uid: state.currentUser.uid };
            await firestoreService.addEntry(entryWithUser);
        }
        
        */
        navigateTo('all-entries');
    }

    async function handleContentClick(e) {
        const card = e.target.closest('.entry-card[data-id]');
        if (card) {
            const entry = state.entries.find(e => e.id === card.dataset.id);
            if (entry) {
                navigateTo('entry-form-view', entry);
            }
        }

        const navButton = e.target.closest('button[data-view], div[data-view]');
        if (navButton) {
            navigateTo(navButton.dataset.view);
        }
    }

    async function handleDeleteClick() {
        if (confirm('Are you sure you want to delete this entry?')) {
            const entryToDelete = state.entries.find(e => e.id === entryIdInput.value);

            // Cancel any scheduled reminder
            reminderService.cancel(entryToDelete.id);

            // If synced to Google Calendar, try to delete it there first.
            if (entryToDelete?.googleCalendarEventId && gapi.client.getToken()) {
                try {
                    await gapi.client.calendar.events.delete({ 'calendarId': 'primary', 'eventId': entryToDelete.googleCalendarEventId });
                } catch (error) {
                    console.error("Could not delete Google Calendar event. It may have been deleted manually.", error);
                }
            }

            // --- Local Storage Delete ---
            state.entries = state.entries.filter(e => e.id !== entryIdInput.value);
            storageService.saveEntries(state.entries);
            updateUI();
            state.entryToEdit = null;
            navigateTo('all-entries');
        }
    }

    // --- SETTINGS HANDLERS ---
    function toggleTheme() {
        document.documentElement.classList.toggle('dark');
        const isDark = document.documentElement.classList.contains('dark');
        localStorage.setItem('theme', isDark ? 'dark' : 'light');
        renderSettings();
        if (state.currentView === 'dashboard') {
            renderChart();
        }
        if (state.currentView === 'calendar') {
            renderChart();
        }
    }

    function exportData(format) {
        if (state.entries.length === 0) {
            alert("No entries to export.");
            return;
        }

        let dataStr, mimeType, filename;

        if (format === 'json') {
            dataStr = JSON.stringify(state.entries, null, 2);
            mimeType = 'application/json';
            filename = 'zen_diary_export.json';
        } else {
            dataStr = state.entries.map(entry => {
                return `Title: ${entry.title}\nDate: ${new Date(entry.date).toLocaleString()}\nMood: ${entry.mood}\nTags: ${entry.tags.join(', ')}\n\n${entry.content}\n---------------------------------------\n`;
            }).join('\n');
            mimeType = 'text/plain';
            filename = 'zen_diary_export.txt';
        }

        const blob = new Blob([dataStr], { type: mimeType });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }
    
    async function clearAllData() {
        if (confirm('Are you absolutely sure you want to delete ALL diary entries? This action cannot be undone.')) {
            // Cancel all scheduled reminders
            state.entries.forEach(entry => reminderService.cancel(entry.id));

            // If authenticated with Google, try to delete all associated calendar events.
            if (gapi.client.getToken()) {
                alert("Attempting to delete associated Google Calendar events. This may take a moment.");
                for (const entry of state.entries) {
                    if (entry.googleCalendarEventId) {
                        try {
                            await gapi.client.calendar.events.delete({ 'calendarId': 'primary', 'eventId': entry.googleCalendarEventId });
                        } catch (error) {
                            // Ignore errors here, as the event might already be gone.
                        }
                    }
                }
            }
            storageService.saveEntries([]); // Clear local storage
            state.entries = [];
            alert('All your diary entries have been deleted from the cloud.');
            updateUI();
        }
    }

    function handleLogout() {
        sessionStorage.removeItem(SESSION_STORAGE_KEY);
        window.location.href = '/login.html'; // Correctly redirect to the login page
    }

    function handleConnectionChange() {
        if (navigator.onLine) {
            offlineIndicator.style.transform = 'translateY(100%)';
        } else {
            offlineIndicator.style.transform = 'translateY(0)';
        }
    }


    // --- SIDEBAR ---
    function showSidebar() {
        sidebar.classList.add('visible');
        sidebarOverlay.classList.add('visible');
    }

    function hideSidebar() {
        sidebar.classList.remove('visible');
        sidebarOverlay.classList.remove('visible');
    }

    // --- INITIALIZATION ---
    async function init() {
        const sessionUser = JSON.parse(sessionStorage.getItem(SESSION_STORAGE_KEY));

        // Fetch user role from Firestore
        try {
            const userDoc = await db.collection('users').doc(sessionUser.uid).get();
            if (userDoc.exists) {
                state.currentUser = { ...sessionUser, ...userDoc.data() };
            } else {
                // This case might happen if a user was deleted from Firestore but not Auth
                throw new Error("User profile not found in database.");
            }
        } catch (error) {
            console.error("Could not fetch user role, logging out.", error);
            handleLogout();
            return;
        }

        LOCAL_STORAGE_KEY = `zenDiaryEntries_${state.currentUser.uid}`;

        // Theme
        const storedTheme = localStorage.getItem('theme');
        const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
        if (storedTheme === 'dark' || (!storedTheme && prefersDark)) {
            document.documentElement.classList.add('dark');
        }
        
        // Load entries from localStorage
        state.entries = storageService.loadEntries();
        // Schedule any reminders from the loaded entries
        state.entries.forEach(entry => {
            reminderService.schedule(entry);
        });

        // Conditionally add Admin link to sidebar
        if (state.currentUser?.role === 'admin') {
            const adminLink = document.createElement('a');
            adminLink.href = '#';
            adminLink.className = 'nav-item';
            adminLink.dataset.view = 'admin';
            adminLink.setAttribute('role', 'button');
            adminLink.innerHTML = `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg><span>Admin</span>`;
            document.querySelector('.sidebar-nav').appendChild(adminLink);
        }
        
        // Event Listeners
        window.addEventListener('online', handleConnectionChange);
        entryForm.prepend(entryDateInput); // Add the hidden date input to the form
        window.addEventListener('offline', handleConnectionChange);
        document.querySelector('.sidebar-nav').addEventListener('click', handleNavClick);
        document.addEventListener('click', handleContentClick);
        
        addEntryFab.addEventListener('click', () => navigateTo('entry-form-view'));
        
        searchInput.addEventListener('input', renderEntryList);
        tagFilter.addEventListener('change', renderEntryList);
        
        entryForm.addEventListener('submit', handleFormSubmit);
        cancelBtn.addEventListener('click', () => {
            // If we were editing, it's better to go back to the list view
            // to see the entry we just decided not to edit.
            const targetView = state.entryToEdit ? 'all-entries' : 'dashboard';
            navigateTo(targetView);
        });
        deleteBtn.addEventListener('click', handleDeleteClick);
        moodPicker.addEventListener('click', (e) => {
            const button = e.target.closest('.mood-option');
            if(button) {
                renderMoodPicker(button.dataset.mood);
            }
        });
        
        reminderEnabledCheckbox.addEventListener('change', () => {
            reminderOptionsDiv.classList.toggle('hidden', !reminderEnabledCheckbox.checked);
        });
        enableNotificationsBtn.addEventListener('click', reminderService.requestPermission);
        themeToggleBtn.addEventListener('click', toggleTheme);
        exportJsonBtn.addEventListener('click', () => exportData('json'));
        exportTxtBtn.addEventListener('click', () => exportData('txt'));
        clearDataBtn.addEventListener('click', clearAllData);
        googleCalendarSyncBtn.addEventListener('click', googleApiService.handleAuthClick);

        // Mobile sidebar
        sidebarOpenBtn.addEventListener('click', showSidebar);
        sidebarCloseBtn.addEventListener('click', hideSidebar);
        sidebarOverlay.addEventListener('click', hideSidebar);
        
        // Initial render
        googleApiService.initClient(); // Initialize Google API client on load
        handleConnectionChange(); // Set initial connection status
        if (appLoader) {
            appLoader.style.opacity = '0';
            setTimeout(() => appLoader.style.display = 'none', 500);
        }
        navigateTo(state.currentView);
    }

    init();
});

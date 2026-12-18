import { escapeHtml, formatLocalDateFromYmd } from './ui.js';
import { toLocalYmd } from './calendar-sync.js';

export const MOODS = ['😊', '😐', '😢', '😠', '😮', '😎'];

export function formatAssistantMarkup(rawText) {
    const escaped = escapeHtml(rawText || '');
    const applyInline = (line) => line
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        .replace(/_(.+?)_/g, '<em>$1</em>');

    const lines = escaped.split('\n');
    const chunks = [];
    let listItems = [];

    const flushList = () => {
        if (listItems.length > 0) {
            chunks.push(`<ul>${listItems.map(item => `<li>${item}</li>`).join('')}</ul>`);
            listItems = [];
        }
    };

    lines.forEach((line) => {
        const trimmed = line.trim();
        if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
            listItems.push(applyInline(trimmed.slice(2)));
        } else {
            flushList();
            if (trimmed === '') {
                chunks.push('<br>');
            } else {
                chunks.push(`<p>${applyInline(trimmed)}</p>`);
            }
        }
    });
    flushList();

    return chunks.join('');
}

let diaryChart = null;
let calendarInstance = null;

function renderEntryCard(entry) {
    const formattedDate = new Date(entry.date).toLocaleDateString('en-US', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
    });
    const rawSnippet = entry.content.length > 100
        ? `${entry.content.substring(0, 100)}...`
        : entry.content;

    const safeTitle = escapeHtml(entry.title);
    const safeMood = escapeHtml(entry.mood || MOODS[0]);
    const safeSnippet = escapeHtml(rawSnippet);
    const safeId = escapeHtml(entry.id);

    const tagsHtml = entry.tags && entry.tags.length > 0
        ? `<div class="entry-card-tags">${entry.tags.map(tag => `<span class="tag">${escapeHtml(tag)}</span>`).join('')}</div>`
        : '';

    return `
        <article class="entry-card" data-id="${safeId}" tabindex="0" role="button" aria-label="View entry titled ${safeTitle}">
            <div class="entry-card-content">
                <div class="entry-card-header">
                    <h4>${safeTitle}</h4>
                    <span class="entry-card-mood">${safeMood}</span>
                </div>
                <p class="entry-card-date">${escapeHtml(formattedDate)}</p>
                <p class="entry-card-snippet">${safeSnippet}</p>
            </div>
            ${tagsHtml}
        </article>
    `;
}

export const views = {
    renderDashboard(state) {
        const dashboardContent = document.getElementById('dashboard-content');
        if (!dashboardContent) return;

        if (state.entries.length === 0) {
            if (diaryChart) {
                diaryChart.destroy();
                diaryChart = null;
            }
            dashboardContent.innerHTML = `
                <div class="card empty-state">
                    <h3>Your diary is empty</h3>
                    <p>Start by writing your first entry.</p>
                    <button type="button" class="btn btn-primary" data-view="entry-form-view">Create New Entry</button>
                </div>
            `;
            return;
        }

        const recentEntriesHtml = state.entries.slice(0, 3).map(renderEntryCard).join('');

        dashboardContent.innerHTML = `
            <div class="dashboard-section">
                <h3>Recent Entries</h3>
                <div class="entry-grid">
                    ${recentEntriesHtml}
                </div>
                ${state.entries.length > 3 ? `
                <div class="view-all-btn">
                    <button type="button" data-view="all-entries">View All Entries</button>
                </div>` : ''}
            </div>
            <div class="dashboard-section">
                <h3>Your Activity</h3>
                <div class="card chart-card">
                    <canvas id="entryChart"></canvas>
                </div>
            </div>
        `;
        this.renderChart(state.entries);
    },

    renderChart(entries) {
        const chartCanvas = document.getElementById('entryChart');
        if (!chartCanvas || typeof Chart === 'undefined') return;

        const monthCounts = new Map();
        entries.forEach((entry) => {
            const d = new Date(entry.date);
            if (Number.isNaN(d.getTime())) return;
            const sortKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
            const label = d.toLocaleString('default', { month: 'short', year: '2-digit' });
            const existing = monthCounts.get(sortKey);
            monthCounts.set(sortKey, {
                label,
                count: (existing ? existing.count : 0) + 1,
            });
        });

        const sortedData = Array.from(monthCounts.entries())
            .sort((a, b) => a[0].localeCompare(b[0]))
            .slice(-12)
            .map(([, val]) => val);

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
                labels: sortedData.map(d => d.label),
                datasets: [{
                    label: 'Entries',
                    data: sortedData.map(d => d.count),
                    backgroundColor: accentColor,
                    borderRadius: 4,
                }],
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
                    },
                },
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        backgroundColor: isDarkMode ? '#1f2937' : '#ffffff',
                        titleColor: isDarkMode ? '#f9fafb' : '#1f2937',
                        bodyColor: isDarkMode ? '#f9fafb' : '#1f2937',
                        borderColor: gridColor,
                        borderWidth: 1,
                    },
                },
            },
        });
    },

    populateTagFilter(entries) {
        const tagFilter = document.getElementById('tag-filter');
        if (!tagFilter) return;

        const allTags = new Set();
        entries.forEach(entry => (entry.tags || []).forEach(tag => allTags.add(tag)));
        const currentVal = tagFilter.value;
        tagFilter.innerHTML = '<option value="">Filter by tag</option>';

        Array.from(allTags).sort().forEach((tag) => {
            const option = document.createElement('option');
            option.value = tag;
            option.textContent = tag;
            tagFilter.appendChild(option);
        });

        tagFilter.value = allTags.has(currentVal) ? currentVal : '';
    },

    renderEntryList(state) {
        const entryListContainer = document.getElementById('entry-list-container');
        const searchInput = document.getElementById('search-input');
        const tagFilter = document.getElementById('tag-filter');
        if (!entryListContainer) return;

        const searchTerm = (searchInput?.value || '').trim().toLowerCase();
        const selectedTag = tagFilter?.value || '';

        const filteredEntries = state.entries.filter((entry) => {
            const matchesSearch = searchTerm === ''
                || entry.title.toLowerCase().includes(searchTerm)
                || entry.content.toLowerCase().includes(searchTerm)
                || (entry.tags || []).some(tag => tag.toLowerCase().includes(searchTerm));
            const matchesTag = selectedTag === '' || (entry.tags || []).includes(selectedTag);
            return matchesSearch && matchesTag;
        });

        if (filteredEntries.length === 0) {
            entryListContainer.innerHTML = `
                <div class="card empty-state" style="grid-column: 1 / -1;">
                    <h3>No entries found</h3>
                    <p>Try adjusting your search or filters, or create a new entry.</p>
                </div>
            `;
            return;
        }

        entryListContainer.innerHTML = filteredEntries.map(renderEntryCard).join('');
    },

    renderEntryDetail(entry) {
        const container = document.getElementById('entry-detail-content');
        if (!container) return;

        if (!entry) {
            container.innerHTML = `
                <div class="card empty-state">
                    <h3>Entry not found</h3>
                    <p>This diary entry may have been deleted.</p>
                    <button type="button" class="btn btn-primary" data-view="all-entries">Back to All Entries</button>
                </div>
            `;
            return;
        }

        const formattedDate = new Date(entry.date).toLocaleDateString('en-US', {
            weekday: 'long',
            year: 'numeric',
            month: 'long',
            day: 'numeric',
        });

        const safeTags = (entry.tags || []).map(tag => `<span class="tag">${escapeHtml(tag)}</span>`).join('');
        const safeContentHtml = escapeHtml(entry.content).replace(/\n/g, '<br>');
        const reminderHtml = entry.reminderEnabled && entry.reminderDateTime
            ? `<p class="detail-reminder">Reminder: ${escapeHtml(new Date(entry.reminderDateTime).toLocaleString())}</p>`
            : '';

        container.innerHTML = `
            <article class="card entry-detail-card">
                <div class="entry-detail-header">
                    <div>
                        <p class="entry-card-date">${escapeHtml(formattedDate)}</p>
                        <h2 class="entry-detail-title">${escapeHtml(entry.title)}</h2>
                    </div>
                    <span class="entry-detail-mood" aria-label="Mood">${escapeHtml(entry.mood || MOODS[0])}</span>
                </div>
                ${reminderHtml}
                <div id="detail-ai-summary" class="detail-ai-summary hidden"></div>
                <div class="entry-detail-body">${safeContentHtml}</div>
                ${safeTags ? `<div class="entry-detail-tags">${safeTags}</div>` : ''}
                <div class="form-actions">
                    <div class="form-actions-main">
                        <button type="button" id="detail-edit-btn" class="btn btn-primary">Edit</button>
                        <button type="button" id="detail-summarize-btn" class="btn">Summarize</button>
                        <button type="button" id="detail-back-btn" class="btn">Back</button>
                    </div>
                    <button type="button" id="detail-delete-btn" class="btn btn-danger">Delete</button>
                </div>
            </article>
        `;
    },

    renderMoodPicker(selectedMood) {
        const moodPicker = document.getElementById('mood-picker');
        if (!moodPicker) return;

        moodPicker.innerHTML = MOODS.map(mood => `
            <button type="button" class="mood-option ${mood === selectedMood ? 'selected' : ''}" data-mood="${mood}" aria-label="Mood ${mood}">
                ${mood}
            </button>
        `).join('');
    },

    renderEntryForm(state) {
        const entryForm = document.getElementById('entry-form');
        const entryIdInput = document.getElementById('entry-id');
        const entryDateInput = document.getElementById('entry-date');
        const entryTitleInput = document.getElementById('entry-title');
        const entryContentInput = document.getElementById('entry-content');
        const entryTagsInput = document.getElementById('entry-tags');
        const reminderEnabledCheckbox = document.getElementById('reminder-enabled');
        const reminderOptionsDiv = document.getElementById('reminder-options');
        const reminderDatetimeInput = document.getElementById('reminder-datetime');
        const formError = document.getElementById('form-error');
        const saveBtnText = document.getElementById('save-btn-text');
        const deleteBtn = document.getElementById('delete-btn');

        const entry = state.entryToEdit;
        if (entry) {
            entryIdInput.value = entry.id;
            entryDateInput.value = entry.date;
            entryTitleInput.value = entry.title;
            entryContentInput.value = entry.content;
            entryTagsInput.value = (entry.tags || []).join(', ');
            this.renderMoodPicker(entry.mood || MOODS[0]);
            reminderEnabledCheckbox.checked = Boolean(entry.reminderEnabled);
            reminderOptionsDiv.classList.toggle('hidden', !reminderEnabledCheckbox.checked);
            reminderDatetimeInput.value = entry.reminderEnabled && entry.reminderDateTime
                ? entry.reminderDateTime
                : '';
            saveBtnText.textContent = 'Update';
            deleteBtn.style.display = 'inline-flex';
        } else {
            entryForm.reset();
            entryIdInput.value = '';
            entryDateInput.value = state.prefillDate
                ? formatLocalDateFromYmd(state.prefillDate)
                : new Date().toISOString();
            this.renderMoodPicker(MOODS[0]);
            saveBtnText.textContent = 'Save';
            reminderEnabledCheckbox.checked = false;
            reminderOptionsDiv.classList.add('hidden');
            reminderDatetimeInput.value = '';
            deleteBtn.style.display = 'none';
        }

        if (formError) {
            formError.style.display = 'none';
        }
    },

    renderCalendar(state, { onEventClick, onDateClick }) {
        const calendarContainer = document.getElementById('calendar-container');
        if (!calendarContainer || typeof FullCalendar === 'undefined') return;

        if (calendarInstance) {
            calendarInstance.destroy();
            calendarInstance = null;
        }

        const calendarEvents = state.entries.map(entry => ({
            id: entry.id,
            title: `${entry.mood || ''} ${entry.title}`.trim(),
            start: toLocalYmd(entry.date),
            allDay: true,
        }));

        calendarInstance = new FullCalendar.Calendar(calendarContainer, {
            initialView: 'dayGridMonth',
            headerToolbar: {
                left: 'prev,next today',
                center: 'title',
                right: 'dayGridMonth,timeGridWeek,listWeek',
            },
            events: calendarEvents,
            eventClick: (info) => {
                const entry = state.entries.find(e => e.id === info.event.id);
                if (entry) onEventClick(entry);
            },
            dateClick: (info) => {
                onDateClick(info.dateStr);
            },
            eventColor: getComputedStyle(document.documentElement).getPropertyValue('--accent-primary').trim(),
        });

        calendarInstance.render();
    },

    async renderAdminPanel(state) {
        const userListContainer = document.getElementById('user-list-container');
        if (!userListContainer) return;

        if (state.currentUser?.role !== 'admin') {
            userListContainer.innerHTML = `<p>You do not have permission to view this page.</p>`;
            return;
        }

        userListContainer.innerHTML = `<p>Loading users...</p>`;
        try {
            const snapshot = await db.collection('users').orderBy('createdAt', 'desc').get();
            const users = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));

            if (users.length === 0) {
                userListContainer.innerHTML = `<p>No users found.</p>`;
                return;
            }

            userListContainer.innerHTML = users.map(user => `
                <div class="setting-item">
                    <div>
                        <h4>${escapeHtml(user.email || 'Unknown')}</h4>
                        <p>Role: ${escapeHtml(user.role || 'user')} | UID: ${escapeHtml(user.id)}</p>
                    </div>
                </div>
            `).join('');
        } catch (error) {
            console.error('Error fetching users:', error);
            userListContainer.innerHTML = `<p>Could not load user list.</p>`;
        }
    },

    renderAssistant(state) {
        const messagesEl = document.getElementById('assistant-messages');
        const badgeEl = document.getElementById('assistant-mode-badge');
        const keyGate = document.getElementById('assistant-key-gate');
        const workspace = document.getElementById('assistant-chat-workspace');
        if (!messagesEl) return;

        const showWorkspace = Boolean(state.hasGeminiKey || state.useLocalAssistantMode);
        keyGate?.classList.toggle('hidden', showWorkspace);
        workspace?.classList.toggle('hidden', !showWorkspace);

        if (badgeEl) {
            if (state.hasGeminiKey) {
                badgeEl.textContent = 'Gemini AI Connected';
            } else if (state.useLocalAssistantMode) {
                badgeEl.textContent = 'Local Mode (Private)';
            } else {
                badgeEl.textContent = 'API Key Required';
            }
            badgeEl.classList.toggle('connected', Boolean(state.hasGeminiKey));
        }

        if (!showWorkspace) return;

        const messages = state.assistantMessages || [];
        if (messages.length === 0) {
            messagesEl.innerHTML = `
                <div class="assistant-msg assistant">
                    <div class="assistant-msg-text">
                        <p>Hi! You can <strong>create</strong> or <strong>update</strong> diary entries by text or voice, or <strong>summarize</strong> and <strong>fetch</strong> past entries.</p>
                        <p>Try saying or typing: <em>"Add entry: Today I went for a walk and felt grateful"</em>, <em>"Update my latest entry: ..."</em>, or <em>"Summarize my last 5 entries"</em>.</p>
                    </div>
                </div>
            `;
            return;
        }

        messagesEl.innerHTML = messages.map((msg) => {
            if (msg.role === 'user') {
                return `<div class="assistant-msg user"><div class="assistant-msg-text">${escapeHtml(msg.text)}</div></div>`;
            }

            const entriesHtml = msg.entries && msg.entries.length > 0
                ? `<div class="assistant-entry-list">${msg.entries.map((entry) => {
                    const dateStr = new Date(entry.date).toLocaleDateString();
                    return `
                        <button type="button" class="assistant-entry-chip" data-id="${escapeHtml(entry.id)}">
                            <div class="assistant-entry-chip-top">
                                <span>${escapeHtml(entry.mood || '😊')} ${escapeHtml(entry.title)}</span>
                                <span class="assistant-entry-chip-date">${escapeHtml(dateStr)}</span>
                            </div>
                        </button>
                    `;
                }).join('')}</div>`
                : '';

            const sourceTag = msg.usedGemini ? 'Gemini AI' : 'Local Assistant';
            return `
                <div class="assistant-msg assistant">
                    <div class="assistant-msg-text">${formatAssistantMarkup(msg.text)}</div>
                    ${entriesHtml}
                    <span class="assistant-msg-meta">${sourceTag}</span>
                </div>
            `;
        }).join('');

        messagesEl.scrollTop = messagesEl.scrollHeight;
    },

    renderSettings(reminderService, hasGeminiKey = false) {
        const geminiStatus = document.getElementById('gemini-key-status');
        if (geminiStatus) {
            geminiStatus.textContent = hasGeminiKey
                ? 'Gemini API key is saved locally (encrypted). Generative AI summaries are active.'
                : 'Using built-in private local assistant. Add a Gemini API key to enable generative AI summaries.';
        }
        const themeIcon = document.getElementById('theme-icon');
        const themeText = document.getElementById('theme-text');
        const notificationStatus = document.getElementById('notification-permission-status');
        const enableNotificationsBtn = document.getElementById('enable-notifications-btn');

        const isDark = document.documentElement.classList.contains('dark');
        if (themeIcon && themeText) {
            themeIcon.innerHTML = isDark
                ? `<svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5" /><line x1="12" y1="1" x2="12" y2="3" /><line x1="12" y1="21" x2="12" y2="23" /><line x1="4.22" y1="4.22" x2="5.64" y2="5.64" /><line x1="18.36" y1="18.36" x2="19.78" y2="19.78" /><line x1="1" y1="12" x2="3" y2="12" /><line x1="21" y1="12" x2="23" y2="12" /><line x1="4.22" y1="19.78" x2="5.64" y2="18.36" /><line x1="18.36" y1="5.64" x2="19.78" y2="4.22" /></svg>`
                : `<svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" /></svg>`;
            themeText.textContent = isDark ? 'Light Mode' : 'Dark Mode';
        }

        if (!notificationStatus || !enableNotificationsBtn) return;

        const btnSpan = enableNotificationsBtn.querySelector('span') || enableNotificationsBtn;
        switch (reminderService.getPermission()) {
            case 'granted':
                notificationStatus.textContent = 'Browser notifications are enabled.';
                btnSpan.textContent = 'Enabled';
                enableNotificationsBtn.disabled = true;
                break;
            case 'denied':
                notificationStatus.textContent = 'Notifications are blocked by your browser.';
                btnSpan.textContent = 'Blocked';
                enableNotificationsBtn.disabled = true;
                break;
            case 'unsupported':
                notificationStatus.textContent = 'Notifications are not supported in this browser.';
                btnSpan.textContent = 'Unsupported';
                enableNotificationsBtn.disabled = true;
                break;
            default:
                notificationStatus.textContent = 'Enable browser notifications for reminders.';
                btnSpan.textContent = 'Enable';
                enableNotificationsBtn.disabled = false;
        }
    },
};

import { cryptoService } from './crypto.js';

const GEMINI_KEY_STORAGE_PREFIX = 'zenDiaryGeminiKey_';
const GEMINI_MODEL = 'gemini-3.5-flash-lite';
const VALID_MOODS = ['😊', '😐', '😢', '😠', '😮', '😎'];

const GEMINI_RESPONSE_SCHEMA = {
    type: 'OBJECT',
    properties: {
        action: { type: 'STRING', enum: ['create_entry', 'update_entry', 'answer'] },
        transcript: { type: 'STRING', nullable: true },
        reply: { type: 'STRING' },
        entry: {
            type: 'OBJECT',
            nullable: true,
            properties: {
                targetEntryId: { type: 'STRING', nullable: true },
                title: { type: 'STRING' },
                content: { type: 'STRING' },
                mood: { type: 'STRING', enum: VALID_MOODS },
                tags: { type: 'ARRAY', items: { type: 'STRING' } },
                date: { type: 'STRING', nullable: true },
            },
            required: ['title', 'content', 'mood', 'tags'],
        },
    },
    required: ['action', 'reply'],
};

function sanitizeMood(rawMood, fallback = '😊') {
    if (VALID_MOODS.includes(rawMood)) return rawMood;
    const text = String(rawMood || '').toLowerCase();
    for (const [emoji, words] of Object.entries(MOOD_SYNONYMS)) {
        if (words.some(w => text.includes(w))) return emoji;
    }
    return VALID_MOODS.includes(fallback) ? fallback : '😊';
}

function parseGeminiJson(rawText) {
    const cleaned = String(rawText || '')
        .trim()
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();
    return JSON.parse(cleaned);
}

const MOOD_SYNONYMS = {
    '😊': ['happy', 'joy', 'joyful', 'glad', 'good', 'great', 'cheerful', 'excited', 'grateful', '😊'],
    '😐': ['neutral', 'okay', 'ok', 'fine', 'average', 'calm', 'normal', '😐'],
    '😢': ['sad', 'down', 'upset', 'unhappy', 'cry', 'crying', 'lonely', 'depressed', 'blue', '😢'],
    '😠': ['angry', 'mad', 'frustrated', 'annoyed', 'upset', 'furious', 'stressed', '😠'],
    '😮': ['surprised', 'amazed', 'shocked', 'unexpected', 'wow', '😮'],
    '😎': ['cool', 'relaxed', 'chill', 'confident', 'peaceful', 'proud', '😎'],
};

const MONTH_NAMES = {
    january: 0, jan: 0,
    february: 1, feb: 1,
    march: 2, mar: 2,
    april: 3, apr: 3,
    may: 4,
    june: 5, jun: 5,
    july: 6, jul: 6,
    august: 7, aug: 7,
    september: 8, sep: 8, sept: 8,
    october: 9, oct: 9,
    november: 10, nov: 10,
    december: 11, dec: 11,
};

const STOP_WORDS = new Set([
    'a', 'about', 'all', 'an', 'and', 'any', 'are', 'as', 'at', 'be', 'been', 'but', 'by',
    'can', 'could', 'day', 'days', 'diary', 'did', 'do', 'does', 'entries', 'entry', 'fetch',
    'find', 'for', 'from', 'get', 'give', 'had', 'has', 'have', 'here', 'how', 'i', 'in',
    'into', 'is', 'it', 'its', 'journal', 'last', 'latest', 'list', 'look', 'lookup', 'me',
    'month', 'months', 'my', 'newest', 'note', 'notes', 'of', 'oldest', 'on', 'open', 'or',
    'overview', 'past', 'please', 'recap', 'recent', 'search', 'show', 'some', 'summarise',
    'summarize', 'summary', 'tag', 'tagged', 'tags', 'tell', 'that', 'the', 'their', 'them',
    'these', 'this', 'those', 'thoughts', 'to', 'today', 'was', 'week', 'weeks', 'were',
    'what', 'when', 'where', 'which', 'with', 'write', 'wrote', 'year', 'yesterday', 'you',
]);

function detectIntent(query) {
    const lower = query.toLowerCase();
    if (/\b(summari[sz]e|summary|recap|overview|digest|highlights?|tl;dr|trends?|themes?)\b/.test(lower)) {
        return 'summarize';
    }
    return 'fetch';
}

function extractMoodFilter(query) {
    const lower = query.toLowerCase();
    for (const [emoji, words] of Object.entries(MOOD_SYNONYMS)) {
        if (query.includes(emoji)) return emoji;
        for (const word of words) {
            if (word === emoji) continue;
            if (new RegExp(`\\b${word}\\b`, 'i').test(lower)) {
                return emoji;
            }
        }
    }
    return null;
}

function extractDateRange(query, now = new Date()) {
    const lower = query.toLowerCase();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

    if (/\btoday\b/.test(lower)) {
        return { start: startOfToday, end: endOfToday, label: 'today' };
    }
    if (/\byesterday\b/.test(lower)) {
        const start = new Date(startOfToday);
        start.setDate(start.getDate() - 1);
        const end = new Date(endOfToday);
        end.setDate(end.getDate() - 1);
        return { start, end, label: 'yesterday' };
    }
    if (/\bthis week\b/.test(lower)) {
        const start = new Date(startOfToday);
        start.setDate(start.getDate() - start.getDay());
        return { start, end: endOfToday, label: 'this week' };
    }
    if (/\blast week\b|\bpast week\b|\bpast 7 days\b|\blast 7 days\b/.test(lower)) {
        const start = new Date(startOfToday);
        start.setDate(start.getDate() - 7);
        return { start, end: endOfToday, label: 'the past 7 days' };
    }
    if (/\bthis month\b/.test(lower)) {
        const start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
        return { start, end: endOfToday, label: 'this month' };
    }
    if (/\blast month\b/.test(lower)) {
        const start = new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0, 0);
        const end = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);
        return { start, end, label: 'last month' };
    }
    if (/\bpast 30 days\b|\blast 30 days\b/.test(lower)) {
        const start = new Date(startOfToday);
        start.setDate(start.getDate() - 30);
        return { start, end: endOfToday, label: 'the past 30 days' };
    }
    if (/\bthis year\b/.test(lower)) {
        const start = new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0);
        return { start, end: endOfToday, label: 'this year' };
    }

    const isoDateMatch = /\b(\d{4}-\d{2}-\d{2})\b/.exec(lower);
    if (isoDateMatch) {
        const [y, m, d] = isoDateMatch[1].split('-').map(Number);
        const start = new Date(y, m - 1, d, 0, 0, 0, 0);
        const end = new Date(y, m - 1, d, 23, 59, 59, 999);
        return { start, end, label: isoDateMatch[1] };
    }

    for (const [name, monthIdx] of Object.entries(MONTH_NAMES)) {
        const monthRegex = new RegExp(`\\b${name}(?:\\s+(\\d{4}))?\\b`, 'i');
        const match = monthRegex.exec(lower);
        if (match) {
            const year = match[1] ? Number(match[1]) : now.getFullYear();
            const start = new Date(year, monthIdx, 1, 0, 0, 0, 0);
            const end = new Date(year, monthIdx + 1, 0, 23, 59, 59, 999);
            return { start, end, label: `${name} ${year}` };
        }
    }

    return null;
}

function extractLimit(query) {
    const match = /\b(?:last|past|recent|top|first)\s+(\d+)\b/i.exec(query);
    if (match) {
        return Math.min(Math.max(Number(match[1]), 1), 25);
    }
    if (/\b(latest|newest|most recent)\b/i.test(query)) {
        return 1;
    }
    return null;
}

function extractKeywords(query, moodFilter) {
    const moodWords = moodFilter ? new Set(MOOD_SYNONYMS[moodFilter] || []) : new Set();
    const cleaned = query
        .toLowerCase()
        .replace(/[^\w\s-]/g, ' ')
        .split(/\s+/)
        .filter(Boolean)
        .filter(token => !STOP_WORDS.has(token))
        .filter(token => !(token in MONTH_NAMES))
        .filter(token => !/^\d+$/.test(token))
        .filter(token => !moodWords.has(token));
    return Array.from(new Set(cleaned));
}

function extractFirstSentence(text, maxLength = 150) {
    const trimmed = String(text || '').trim().replace(/\s+/g, ' ');
    if (!trimmed) return '';
    const sentenceMatch = /^(.+?[.!?])(?:\s|$)/.exec(trimmed);
    const candidate = sentenceMatch ? sentenceMatch[1] : trimmed;
    if (candidate.length <= maxLength) return candidate;
    return `${candidate.slice(0, maxLength - 3).trim()}...`;
}

export const assistantService = {
    async loadApiKey(uid) {
        try {
            const encrypted = localStorage.getItem(`${GEMINI_KEY_STORAGE_PREFIX}${uid}`);
            if (!encrypted) return '';
            return await cryptoService.decrypt(encrypted, uid);
        } catch (error) {
            console.warn('Could not read saved Gemini API key:', error);
            return '';
        }
    },

    async saveApiKey(uid, apiKey) {
        const key = `${GEMINI_KEY_STORAGE_PREFIX}${uid}`;
        const trimmed = String(apiKey || '').trim();
        if (!trimmed) {
            localStorage.removeItem(key);
            return;
        }
        const encrypted = await cryptoService.encrypt(trimmed, uid);
        localStorage.setItem(key, encrypted);
    },

    retrieveEntries(entries, query) {
        const intent = detectIntent(query);
        const moodFilter = extractMoodFilter(query);
        const dateRange = extractDateRange(query);
        const explicitLimit = extractLimit(query);
        const keywords = extractKeywords(query, moodFilter);
        const isOldest = /\boldest\b/i.test(query);

        let pool = [...entries];

        if (dateRange) {
            pool = pool.filter((entry) => {
                const time = new Date(entry.date).getTime();
                return time >= dateRange.start.getTime() && time <= dateRange.end.getTime();
            });
        }

        if (moodFilter) {
            pool = pool.filter(entry => entry.mood === moodFilter);
        }

        if (keywords.length > 0) {
            const phrase = keywords.join(' ');
            const scored = pool.map((entry) => {
                const titleLower = entry.title.toLowerCase();
                const contentLower = entry.content.toLowerCase();
                const tagsLower = (entry.tags || []).map(t => t.toLowerCase());
                let score = 0;

                if (keywords.length > 1 && (titleLower.includes(phrase) || contentLower.includes(phrase))) {
                    score += 8;
                }

                keywords.forEach((kw) => {
                    if (tagsLower.some(t => t === kw || t.includes(kw))) score += 6;
                    if (titleLower.includes(kw)) score += 5;
                    if (contentLower.includes(kw)) score += 2;
                });

                return { entry, score };
            }).filter(item => item.score > 0);

            scored.sort((a, b) => b.score - a.score || new Date(b.entry.date) - new Date(a.entry.date));
            pool = scored.map(item => item.entry);
        } else {
            pool.sort((a, b) => (
                isOldest
                    ? new Date(a.date) - new Date(b.date)
                    : new Date(b.date) - new Date(a.date)
            ));
        }

        const defaultLimit = intent === 'summarize' ? 10 : 6;
        const limit = explicitLimit || defaultLimit;
        const matched = pool.slice(0, limit);

        return {
            intent,
            moodFilter,
            dateRange,
            keywords,
            matched,
            totalMatches: pool.length,
        };
    },

    buildLocalSummary(retrieval, query) {
        const { intent, moodFilter, dateRange, keywords, matched, totalMatches } = retrieval;

        if (matched.length === 0) {
            const criteria = [];
            if (moodFilter) criteria.push(`mood ${moodFilter}`);
            if (dateRange) criteria.push(dateRange.label);
            if (keywords.length > 0) criteria.push(`keywords "${keywords.join(', ')}"`);
            const detail = criteria.length > 0 ? ` matching ${criteria.join(' and ')}` : '';
            return `I couldn't find any diary entries${detail}. Try broadening your dates or keywords.`;
        }

        if (intent === 'fetch' && keywords.length > 0 && matched.length > 0) {
            return `Found ${totalMatches} matching ${totalMatches === 1 ? 'entry' : 'entries'}${dateRange ? ` from ${dateRange.label}` : ''}. Click any entry below to read it in full.`;
        }

        const dates = matched.map(e => new Date(e.date)).sort((a, b) => a - b);
        const rangeText = dates.length === 1
            ? dates[0].toLocaleDateString()
            : `${dates[0].toLocaleDateString()} – ${dates[dates.length - 1].toLocaleDateString()}`;

        const moodCounts = new Map();
        const tagCounts = new Map();
        matched.forEach((entry) => {
            const mood = entry.mood || '😊';
            moodCounts.set(mood, (moodCounts.get(mood) || 0) + 1);
            (entry.tags || []).forEach((tag) => {
                tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1);
            });
        });

        const moodLine = Array.from(moodCounts.entries())
            .sort((a, b) => b[1] - a[1])
            .map(([mood, count]) => `${mood} (${count})`)
            .join(', ');

        const topTags = Array.from(tagCounts.entries())
            .sort((a, b) => b[1] - a[1])
            .slice(0, 5)
            .map(([tag]) => `#${tag}`)
            .join(', ');

        const highlights = matched.slice(0, 5).map((entry) => {
            const dateStr = new Date(entry.date).toLocaleDateString();
            const snippet = extractFirstSentence(entry.content, 130);
            return `- **${entry.title}** (${dateStr}): ${snippet}`;
        }).join('\n');

        const lines = [
            `**Summary of ${matched.length}${totalMatches > matched.length ? ` of ${totalMatches}` : ''} ${matched.length === 1 ? 'entry' : 'entries'}** (${rangeText})`,
            `Moods: ${moodLine}`,
        ];
        if (topTags) {
            lines.push(`Top tags: ${topTags}`);
        }
        lines.push('', '**Key highlights:**', highlights);

        if (query && intent === 'fetch') {
            lines.unshift(`Here are ${matched.length} ${matched.length === 1 ? 'entry' : 'entries'} matching your request:`);
        }

        return lines.join('\n');
    },

    summarizeSingleEntryLocal(entry) {
        const sentences = String(entry.content || '')
            .replace(/\s+/g, ' ')
            .split(/(?<=[.!?])\s+/)
            .map(s => s.trim())
            .filter(Boolean);

        const wordCount = String(entry.content || '').trim().split(/\s+/).filter(Boolean).length;
        const takeaway = sentences.slice(0, 2).join(' ') || entry.content.slice(0, 180);
        const tagsPart = entry.tags?.length ? `Tags: ${entry.tags.join(', ')}` : 'No tags';

        return [
            `**Quick Summary** (${wordCount} words • Mood ${entry.mood || '😊'} • ${tagsPart})`,
            takeaway,
        ].join('\n');
    },

    parseLocalMutation(query, entries) {
        const trimmed = String(query || '').trim();

        const createMatch = /^(?:add|create|write|save|new)\s+(?:a\s+)?(?:diary\s+)?entry(?:\s+titled\s+["']([^"']+)["'])?[:\s-]+([\s\S]+)$/i.exec(trimmed);
        if (createMatch) {
            const rawTitle = createMatch[1]?.trim();
            const content = createMatch[2].trim();
            if (!content) return null;

            const mood = extractMoodFilter(trimmed) || '😊';
            const title = rawTitle || content.split(/\s+/).slice(0, 6).join(' ').replace(/[.,!?]+$/, '');
            const tagMatch = /\btags?[:\s]+([a-z0-9,\s-]+)$/i.exec(content);
            const tags = tagMatch
                ? tagMatch[1].split(',').map(t => t.trim().toLowerCase()).filter(Boolean)
                : [];

            return {
                type: 'create',
                payload: {
                    title: title || 'Quick Entry',
                    content,
                    mood,
                    tags,
                    date: new Date().toISOString(),
                },
            };
        }

        const updateMatch = /^(?:update|edit|append(?:\s+to)?)\s+(?:my\s+)?(?:(latest|last|most recent)\s+)?(?:diary\s+)?entry(?:\s+["']([^"']+)["'])?[:\s-]+([\s\S]+)$/i.exec(trimmed);
        if (updateMatch && entries.length > 0) {
            const targetTitle = updateMatch[2]?.trim().toLowerCase();
            const newDetails = updateMatch[3].trim();
            if (!newDetails) return null;

            const sorted = [...entries].sort((a, b) => new Date(b.date) - new Date(a.date));
            const target = targetTitle
                ? sorted.find(e => e.title.toLowerCase().includes(targetTitle))
                : sorted[0];
            if (!target) return null;

            const mood = extractMoodFilter(newDetails) || target.mood || '😊';
            return {
                type: 'update',
                targetEntryId: target.id,
                payload: {
                    title: target.title,
                    content: `${target.content}\n\n${newDetails}`,
                    mood,
                    tags: target.tags || [],
                    date: target.date,
                },
            };
        }

        return null;
    },

    async callGemini(promptText, contextEntries, apiKey, { structured = false, audio = null } = {}) {
        const trimmedContext = contextEntries.slice(0, 15).map((entry) => {
            const date = new Date(entry.date).toISOString().split('T')[0];
            const tags = (entry.tags || []).join(', ') || 'none';
            const body = entry.content.slice(0, 1200);
            return `[ID: ${entry.id}] Date: ${date} | Mood: ${entry.mood || '😊'} | Tags: ${tags} | Title: ${entry.title}\n${body}`;
        }).join('\n---\n');

        const systemInstruction = structured
            ? [
                'You are the multilingual Gemini AI Diary Assistant inside Zen Diary.',
                'The user may speak or type in ANY language or mixed/transliterated language (such as Hindi, Telugu, Hinglish, Tenglish, Tamil, Spanish, or English).',
                'Regardless of the input language, ALWAYS understand their full intent, emotions, events, people, and details, and ALWAYS write all output fields ("entry.title", "entry.content", "entry.tags", and "reply") in clear, natural, properly structured English.',
                'Decide the action from the user\'s text or voice audio and respond with structured JSON:',
                '1) "create_entry": Choose this whenever the user explicitly asks to add/write/create/save/log/record an entry OR naturally shares personal events, thoughts, reflections, or feelings from their day in any language (even if they do not say "add entry").',
                '   - Translate and structure the entry into polished, readable English: a concise descriptive English "title", well-structured English "content" (organized into clear sentences and paragraphs separated by blank lines when covering multiple thoughts, staying 100% faithful to what was said without inventing details), the best mood emoji from [😊, 😐, 😢, 😠, 😮, 😎], 1-3 short lowercase English "tags", and "date" as YYYY-MM-DD only if a specific date/day was mentioned (otherwise null).',
                '2) "update_entry": Choose this when the user asks (in any language) to edit, update, append to, or modify an existing entry. Set "targetEntryId" to the matching [ID: ...] from the provided entries and return the full updated English "title", "content", "mood", and "tags".',
                '3) "answer": Choose this when the user asks (in any language) to summarize, search, fetch, list, or answer questions about existing entries. Set "entry" to null and answer in clear English using ONLY facts present in the provided entries.',
                'If audio is provided, set "transcript" to the faithful English translation (or verbatim English if already English) of what the user said. Always provide a helpful English "reply" confirming the structured entry or answering the question.',
            ].join(' ')
            : [
                'You are the built-in AI Diary Assistant inside Zen Diary.',
                'Your job is to summarize the user\'s diary entries or help them find and reflect on specific entries in clear English.',
                'Only use facts, dates, moods, tags, and details present in the provided diary entries.',
                'Never invent entries or details. Keep responses concise, empathetic, and structured with clear bullet points when summarizing.',
                'Reference entry titles and dates directly when helpful.',
            ].join(' ');

        const todayStr = new Date().toISOString().split('T')[0];
        const requestLabel = audio
            ? (promptText || 'Listen to the user voice recording in whatever language or mixed language they speak, understand their intent, translate to English, and perform the right diary action with a properly structured English output.')
            : promptText;

        const userMessage = contextEntries.length > 0
            ? `Today's date: ${todayStr}\nUser request: ${requestLabel}\n\nExisting diary entries:\n${trimmedContext}`
            : `Today's date: ${todayStr}\nUser request: ${requestLabel}\n\nNo existing diary entries matched.`;

        const userParts = [{ text: userMessage }];
        if (audio?.data && audio?.mimeType) {
            userParts.push({
                inlineData: {
                    mimeType: audio.mimeType,
                    data: audio.data,
                },
            });
        }

        const generationConfig = {
            maxOutputTokens: 2048,
            thinkingConfig: { thinkingLevel: 'minimal' },
        };
        if (structured) {
            generationConfig.responseMimeType = 'application/json';
            generationConfig.responseSchema = GEMINI_RESPONSE_SCHEMA;
        }

        const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`;
        const response = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                systemInstruction: {
                    parts: [{ text: systemInstruction }],
                },
                contents: [
                    { role: 'user', parts: userParts },
                ],
                generationConfig,
            }),
        });

        if (!response.ok) {
            const errorPayload = await response.json().catch(() => ({}));
            const msg = errorPayload?.error?.message || `Gemini API returned status ${response.status}`;
            throw new Error(msg);
        }

        const data = await response.json();
        const text = data?.candidates?.[0]?.content?.parts
            ?.map(part => part.text || '')
            .join('')
            .trim();

        if (!text) {
            throw new Error('Gemini returned an empty response.');
        }

        return text;
    },

    buildMutationFromGemini(parsed, entries) {
        if (!parsed || typeof parsed !== 'object') return null;

        if (parsed.action === 'create_entry' && parsed.entry?.content) {
            const rawDate = parsed.entry.date;
            let isoDate = new Date().toISOString();
            if (rawDate && /^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
                const [y, m, d] = rawDate.split('-').map(Number);
                isoDate = new Date(y, m - 1, d, 12, 0, 0).toISOString();
            }
            return {
                type: 'create',
                payload: {
                    title: String(parsed.entry.title || 'Diary Entry').trim(),
                    content: String(parsed.entry.content).trim(),
                    mood: sanitizeMood(parsed.entry.mood, '😊'),
                    tags: Array.isArray(parsed.entry.tags)
                        ? parsed.entry.tags.map(t => String(t).trim().toLowerCase()).filter(Boolean)
                        : [],
                    date: isoDate,
                },
            };
        }

        if (parsed.action === 'update_entry' && parsed.entry) {
            const targetId = parsed.entry.targetEntryId;
            const titleHint = String(parsed.entry.title || '').trim().toLowerCase();
            const existing = entries.find(e => e.id === targetId)
                || (titleHint ? entries.find(e => e.title.toLowerCase() === titleHint) : null)
                || entries[0];

            if (!existing) return null;

            return {
                type: 'update',
                targetEntryId: existing.id,
                payload: {
                    title: String(parsed.entry.title || existing.title).trim(),
                    content: String(parsed.entry.content || existing.content).trim(),
                    mood: sanitizeMood(parsed.entry.mood, existing.mood || '😊'),
                    tags: Array.isArray(parsed.entry.tags)
                        ? parsed.entry.tags.map(t => String(t).trim().toLowerCase()).filter(Boolean)
                        : (existing.tags || []),
                    date: existing.date,
                },
            };
        }

        return null;
    },

    formatMutationReply(parsedReply, mutation) {
        if (!mutation) return String(parsedReply || '');
        const { payload, type } = mutation;
        const verb = type === 'create' ? 'Created' : 'Updated';
        const tagsText = payload.tags?.length ? payload.tags.map(t => `#${t}`).join(', ') : 'none';
        const dateText = new Date(payload.date).toLocaleDateString();
        const previewContent = payload.content.length > 400
            ? `${payload.content.slice(0, 400).trim()}...`
            : payload.content;
        return [
            String(parsedReply || `${verb} your diary entry.`),
            '',
            `- **Title:** ${payload.title}`,
            `- **Mood:** ${payload.mood}  •  **Date:** ${dateText}`,
            `- **Tags:** ${tagsText}`,
            '',
            previewContent,
        ].join('\n');
    },

    async askAudio({ audioBase64, mimeType, entries, uid }) {
        const apiKey = await this.loadApiKey(uid);
        if (!apiKey) {
            throw new Error('Please save your Gemini API key to send voice audio.');
        }
        if (!navigator.onLine) {
            throw new Error('You are offline. Connect to the internet to process voice with Gemini.');
        }

        const contextPool = entries.slice(0, 12);
        const rawResponse = await this.callGemini(
            null,
            contextPool,
            apiKey,
            {
                structured: true,
                audio: { data: audioBase64, mimeType },
            }
        );

        let parsed;
        try {
            parsed = parseGeminiJson(rawResponse);
        } catch {
            parsed = { action: 'answer', transcript: null, reply: rawResponse, entry: null };
        }

        const mutation = this.buildMutationFromGemini(parsed, entries);
        const transcript = parsed.transcript ? String(parsed.transcript).trim() : null;
        const matchedFromTranscript = !mutation && transcript
            ? this.retrieveEntries(entries, transcript).matched
            : [];

        return {
            transcript,
            text: this.formatMutationReply(parsed.reply || rawResponse, mutation),
            entries: mutation ? [] : matchedFromTranscript,
            usedGemini: true,
            mutation,
        };
    },

    async ask({ query, entries, uid }) {
        const retrieval = this.retrieveEntries(entries, query);
        const apiKey = await this.loadApiKey(uid);

        if (apiKey && navigator.onLine) {
            try {
                // Include matched entries plus top recent entries so updates by title/recency always resolve
                const contextMap = new Map();
                retrieval.matched.forEach(e => contextMap.set(e.id, e));
                entries.slice(0, 10).forEach(e => {
                    if (!contextMap.has(e.id)) contextMap.set(e.id, e);
                });
                const contextPool = Array.from(contextMap.values()).slice(0, 15);

                const rawResponse = await this.callGemini(query, contextPool, apiKey, { structured: true });
                let parsed;
                try {
                    parsed = parseGeminiJson(rawResponse);
                } catch {
                    parsed = { action: 'answer', reply: rawResponse, entry: null };
                }

                const mutation = this.buildMutationFromGemini(parsed, entries);
                return {
                    text: this.formatMutationReply(parsed.reply || rawResponse, mutation),
                    entries: mutation ? [] : retrieval.matched,
                    usedGemini: true,
                    mutation,
                };
            } catch (error) {
                console.warn('Gemini call failed, falling back to local assistant:', error);
                const localMutation = this.parseLocalMutation(query, entries);
                if (localMutation) {
                    return {
                        text: localMutation.type === 'create'
                            ? `Created diary entry **"${localMutation.payload.title}"** locally.\n\n_(Gemini AI unavailable: ${error.message})_`
                            : `Updated diary entry **"${localMutation.payload.title}"** locally.\n\n_(Gemini AI unavailable: ${error.message})_`,
                        entries: [],
                        usedGemini: false,
                        mutation: localMutation,
                        warning: error.message,
                    };
                }
                const fallback = this.buildLocalSummary(retrieval, query);
                return {
                    text: `${fallback}\n\n_(Gemini AI unavailable: ${error.message})_`,
                    entries: retrieval.matched,
                    usedGemini: false,
                    mutation: null,
                    warning: error.message,
                };
            }
        }

        const localMutation = this.parseLocalMutation(query, entries);
        if (localMutation) {
            return {
                text: localMutation.type === 'create'
                    ? `Created diary entry **"${localMutation.payload.title}"** and synchronized it locally.`
                    : `Updated diary entry **"${localMutation.payload.title}"** and synchronized it locally.`,
                entries: [],
                usedGemini: false,
                mutation: localMutation,
            };
        }

        return {
            text: this.buildLocalSummary(retrieval, query),
            entries: retrieval.matched,
            usedGemini: false,
            mutation: null,
        };
    },

    async summarizeEntry({ entry, uid }) {
        const apiKey = await this.loadApiKey(uid);
        if (apiKey && navigator.onLine) {
            try {
                const text = await this.callGemini(
                    'Provide a concise 2-3 sentence summary and key emotional takeaway of this diary entry.',
                    [entry],
                    apiKey
                );
                return { text, usedGemini: true };
            } catch (error) {
                console.warn('Gemini single-entry summary failed, using local summary:', error);
            }
        }
        return { text: this.summarizeSingleEntryLocal(entry), usedGemini: false };
    },
};

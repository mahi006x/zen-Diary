const APP_SALT = 'zen-diary-local-cache-v2';
const keyCache = new Map();

function bytesToBase64(bytes) {
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
        binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
    }
    return btoa(binary);
}

function base64ToBytes(base64) {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
}

async function getDerivedKey(secret) {
    if (keyCache.has(secret)) {
        return keyCache.get(secret);
    }
    const encoder = new TextEncoder();
    const keyMaterial = await window.crypto.subtle.importKey(
        'raw',
        encoder.encode(secret),
        { name: 'PBKDF2' },
        false,
        ['deriveKey']
    );
    const key = await window.crypto.subtle.deriveKey(
        {
            name: 'PBKDF2',
            salt: encoder.encode(APP_SALT),
            iterations: 100000,
            hash: 'SHA-256',
        },
        keyMaterial,
        { name: 'AES-GCM', length: 256 },
        false,
        ['encrypt', 'decrypt']
    );
    keyCache.set(secret, key);
    return key;
}

export const cryptoService = {
    async encrypt(text, secret = 'default') {
        const encoder = new TextEncoder();
        const plainBytes = encoder.encode(text);

        if (window.crypto?.subtle) {
            try {
                const key = await getDerivedKey(secret);
                const iv = window.crypto.getRandomValues(new Uint8Array(12));
                const cipherBuffer = await window.crypto.subtle.encrypt(
                    { name: 'AES-GCM', iv },
                    key,
                    plainBytes
                );
                return `v2:${bytesToBase64(iv)}:${bytesToBase64(new Uint8Array(cipherBuffer))}`;
            } catch (error) {
                console.warn('Web Crypto encryption failed, falling back to UTF-8 Base64:', error);
            }
        }

        return `v1:${bytesToBase64(plainBytes)}`;
    },

    async decrypt(payload, secret = 'default') {
        if (!payload || typeof payload !== 'string') {
            return '';
        }

        const decoder = new TextDecoder();

        if (payload.startsWith('v2:')) {
            if (!window.crypto?.subtle) {
                throw new Error('Web Crypto API is required to decrypt v2 payloads.');
            }
            const parts = payload.split(':');
            if (parts.length !== 3) {
                throw new Error('Malformed encrypted payload.');
            }
            const iv = base64ToBytes(parts[1]);
            const cipherBytes = base64ToBytes(parts[2]);
            const key = await getDerivedKey(secret);
            const plainBuffer = await window.crypto.subtle.decrypt(
                { name: 'AES-GCM', iv },
                key,
                cipherBytes
            );
            return decoder.decode(plainBuffer);
        }

        if (payload.startsWith('v1:')) {
            return decoder.decode(base64ToBytes(payload.slice(3)));
        }

        // Legacy fallback: plain UTF-8 Base64 written by the original crypto.js
        return decoder.decode(base64ToBytes(payload));
    },
};

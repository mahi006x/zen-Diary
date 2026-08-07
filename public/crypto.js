// NOTE: This is Base64 encoding, not true encryption or hashing.
// It's for obfuscation, not real security. In a production app,
// use a proper library like bcrypt or the Web Crypto API.
export const cryptoService = {
    encrypt: (text) => {
        try {
            // btoa is a simple way to encode, simulating a one-way process for this example.
            return btoa(unescape(encodeURIComponent(text)));
        } catch (error) {
            console.error('Encryption failed', error);
            return text;
        }
    },
    decrypt: (data) => {
        // This part is for diary entries, not for password verification.
        return decodeURIComponent(escape(atob(data)));
    },
};
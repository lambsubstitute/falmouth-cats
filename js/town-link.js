// Where the shared town lives, and whether this visitor has the family link.
// Without a server address or a code, the game is the one-player one.

// The deployed server, e.g. 'wss://falmouth-cats.example.workers.dev'. Empty: one player only.
const LIVE = 'wss://falmouth-cats.falmouth-cats-server.workers.dev';

const LOCAL = /^(localhost|127\.|192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(location.hostname);
export const TOWN_URL = LOCAL ? `ws://${location.hostname === 'localhost' ? '127.0.0.1' : location.hostname}:8787` : LIVE;

// This copy talks to a test server on someone's computer, not to the family's town.
export const TEST_COPY = LOCAL;

// The family link ends in #k=code. Remembered, so a bookmark without it still works.
const CODE_KEY = 'falmouthCats.code', PHONE_KEY = 'falmouthCats.phone';
const read = (k) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
const write = (k, v) => { try { localStorage.setItem(k, v); } catch { /* blocked storage: works until the page closes */ } };

const given = /[#&]k=([\w-]+)/.exec(location.hash)?.[1];
export const CODE = given || read(CODE_KEY);
// Only once the server has accepted it, so a mistyped link can't replace a good one.
export const rememberCode = () => write(CODE_KEY, CODE);

// Says "same phone as before" to the server, so you get your character back after a reload.
export const PHONE = read(PHONE_KEY) || Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
write(PHONE_KEY, PHONE);

export const connectTown = () => new WebSocket(TOWN_URL, ['falmouth', CODE]);

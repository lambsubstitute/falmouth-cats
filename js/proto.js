// Shared by the game and the town server (server/). Bump PROTO whenever the
// messages change, so a page left open on an old version is told to refresh.
export const PROTO = 2;
export const BEAT_MS = 8000;      // a still player says "still here" this often
export const SEND_MS = 250;       // a moving player sends where they are this often

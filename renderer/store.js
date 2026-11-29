// State shared between screens, and the one hook screens use to ask the app to redraw itself.
export const store = {
  prefs: null,
  platform: '',
  weakMaster: false,
  sandbox: true, // false when the app runs without Chromium's sandbox; the lock screen says so
  lockNote: '', // a line shown on the lock screen, e.g. "Locked after 5 minutes of inactivity."
};

export const app = {
  route: async () => {}, // replaced in app.js
};

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

'use strict';
// Electron's entry point. The app itself is ES modules (main.js); this two-line CommonJS file only starts it,
// because test tooling (Playwright) and some Electron utilities expect a CommonJS entry to attach to.
import('./main.js').catch((err) => {
  console.error(err);
  process.exit(1);
});

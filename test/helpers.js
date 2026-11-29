import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// scrypt N=2^14 keeps tests fast; one dedicated test checks the real default (N=2^17).
export const FAST = { alg: 'scrypt', N: 1 << 14, r: 8, p: 1 };

export const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'vaultkeep-test-'));
export const rm = (dir) => fs.rmSync(dir, { recursive: true, force: true });

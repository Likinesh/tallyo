import { existsSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = resolve(repoRoot, 'apps/desktop/dist-electron');
const allowedRoot = resolve(repoRoot, 'apps/desktop');

if (!output.startsWith(`${allowedRoot}\\`)) {
  throw new Error(`Refusing to clean unexpected path: ${output}`);
}

if (existsSync(output)) rmSync(output, { recursive: true, force: true });

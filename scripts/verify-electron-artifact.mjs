import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const artifact = resolve(process.argv[2] ?? 'apps/desktop/release/win-unpacked');
const executable = join(artifact, 'Tallyo.exe');
const resources = join(artifact, 'resources');
const asar = join(resources, 'app.asar');

function fail(message) {
  console.error(`Electron artifact verification failed: ${message}`);
  process.exitCode = 1;
}

if (!existsSync(artifact) || !statSync(artifact).isDirectory()) {
  fail(`artifact directory does not exist: ${artifact}`);
} else if (!existsSync(executable)) {
  fail(`executable is missing: ${executable}`);
} else if (!existsSync(asar)) {
  fail(`ASAR is missing: ${asar}`);
} else {
  const asarText = readFileSync(asar).toString('utf8');
  const forbidden = [
    'local-http-bridge',
    'AUTH_SECRET=',
    'DATABASE_URL=',
    "script-src 'self' 'unsafe-eval'",
    "style-src 'self' 'unsafe-inline'",
  ];
  const required = [
    "default-src 'self'",
    "script-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
    "object-src 'none'",
    "frame-src 'none'",
    'https://tallyo-livid.vercel.app',
  ];
  const findings = forbidden.filter((needle) => asarText.includes(needle));
  const missing = required.filter((needle) => !asarText.includes(needle));
  const hash = createHash('sha256').update(readFileSync(executable)).digest('hex');
  const topLevel = readdirSync(artifact).sort();

  if (findings.length > 0) {
    fail(`forbidden packaged content found: ${findings.join(', ')}`);
  } else if (missing.length > 0) {
    fail(`required packaged security markers are missing: ${missing.join(', ')}`);
  } else {
    console.log(`Artifact: ${artifact}`);
    console.log(`Executable SHA-256: ${hash}`);
    console.log(`ASAR bytes: ${statSync(asar).size}`);
    console.log(`Top-level files: ${topLevel.join(', ')}`);
  }
}

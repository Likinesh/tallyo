import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const artifact = resolve(process.argv[2] ?? 'apps/desktop/release/win-unpacked');
const releaseDir = dirname(artifact);
const executable = join(artifact, 'Tallyo.exe');
const resources = join(artifact, 'resources');
const asar = join(resources, 'app.asar');
const appUpdateYml = join(resources, 'app-update.yml');

function fail(message) {
  console.error(`Electron artifact verification failed: ${message}`);
  process.exitCode = 1;
}

function sha256File(filePath) {
  return createHash('sha256').update(readFileSync(filePath)).digest('hex');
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
    'startLocalBridgeServer',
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

  if (findings.length > 0) {
    fail(`forbidden packaged content found: ${findings.join(', ')}`);
  } else if (missing.length > 0) {
    fail(`required packaged security markers are missing: ${missing.join(', ')}`);
  } else {
    if (existsSync(appUpdateYml)) {
      const updateCfg = readFileSync(appUpdateYml, 'utf8');
      if (!updateCfg.includes('provider: github') || !updateCfg.includes('owner: Likinesh')) {
        fail('app-update.yml does not target expected GitHub release feed (Likinesh/tallyo)');
      }
    }

    const hash = sha256File(executable);
    const topLevel = readdirSync(artifact).sort();

    // Verify NSIS installer & generate deterministic SHA256SUMS.txt across release files
    const releaseFiles = readdirSync(releaseDir)
      .filter(
        (name) =>
          /^Tallyo Setup .+\.exe$/.test(name) ||
          name.endsWith('.blockmap') ||
          name === 'latest.yml',
      )
      .sort();

    const installerName = releaseFiles.find((name) => /^Tallyo Setup .+\.exe$/.test(name));
    if (!installerName) {
      fail(`NSIS installer executable is missing in ${releaseDir}`);
    } else {
      const checksumLines = releaseFiles.map(
        (name) => `${sha256File(join(releaseDir, name))}  ${name}`,
      );
      checksumLines.push(`${hash}  win-unpacked/Tallyo.exe`);
      const checksumPath = join(releaseDir, 'SHA256SUMS.txt');
      writeFileSync(checksumPath, `${checksumLines.join('\n')}\n`, 'utf8');

      console.log(`Artifact: ${artifact}`);
      console.log(`Installer: ${join(releaseDir, installerName)}`);
      console.log(`Executable SHA-256: ${hash}`);
      console.log(`Checksums written: ${checksumPath}`);
      console.log(`ASAR bytes: ${statSync(asar).size}`);
      console.log(`Top-level files: ${topLevel.join(', ')}`);
    }
  }
}

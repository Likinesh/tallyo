import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { startLocalBridgeServer } from '../main/local-http-bridge.js';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe('local browser RPC bridge', () => {
  it('requires the per-run capability and permits loopback origins only', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tallyo-rpc-'));
    tempDirs.push(dir);
    const bridge = await startLocalBridgeServer({ vaultPath: join(dir, 'rpc.vault') });
    const url = `http://127.0.0.1:${bridge.port}/rpc`;
    const body = JSON.stringify({ method: 'settings.getAll', args: [] });

    try {
      const missing = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
      });
      expect(missing.status).toBe(401);

      const preflight = await fetch(url, {
        method: 'OPTIONS',
        headers: {
          Origin: 'http://localhost:5173',
          'Access-Control-Request-Method': 'POST',
          'Access-Control-Request-Headers': 'content-type, x-tallyo-rpc-capability',
        },
      });
      expect(preflight.status).toBe(204);

      const incompletePreflight = await fetch(url, {
        method: 'OPTIONS',
        headers: {
          Origin: 'http://localhost:5173',
          'Access-Control-Request-Method': 'POST',
          'Access-Control-Request-Headers': 'content-type',
        },
      });
      expect(incompletePreflight.status).toBe(401);

      const forbiddenOrigin = await fetch(url, {
        method: 'POST',
        headers: {
          Origin: 'https://evil.example',
          'Content-Type': 'application/json',
          'X-Tallyo-RPC-Capability': bridge.capability,
        },
        body,
      });
      expect(forbiddenOrigin.status).toBe(403);

      const allowed = await fetch(url, {
        method: 'POST',
        headers: {
          Origin: 'http://127.0.0.1:5173',
          'Content-Type': 'application/json',
          'X-Tallyo-RPC-Capability': bridge.capability,
        },
        body,
      });
      expect(allowed.status).toBe(200);
      expect((await allowed.json()).ok).toBe(true);
    } finally {
      await bridge.close();
    }
  });
});

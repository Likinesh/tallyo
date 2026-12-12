import { describe, expect, it } from 'vitest';
import type { SyncError } from '@tallyo/core';
import { createHttpSyncTransport } from '../client-sync.js';

function response(body: string, init?: ResponseInit): Response {
  return new Response(body, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });
}

describe('HTTP sync transport boundaries', () => {
  it('does not expose an error response body', async () => {
    const transport = createHttpSyncTransport({
      baseUrl: 'https://sync.example.test',
      deviceId: 'device-1',
      getAuthToken: async () => 'token',
      fetchImpl: async () => response('{"secret":"private server detail"}', { status: 500 }),
    });

    await expect(transport.pull(0)).rejects.toMatchObject({
      message: 'Sync request failed (500).',
    });
    await expect(transport.pull(0)).rejects.not.toThrow('private server detail');
  });

  it('rejects oversized success responses before parsing JSON', async () => {
    const transport = createHttpSyncTransport({
      baseUrl: 'https://sync.example.test',
      deviceId: 'device-1',
      getAuthToken: async () => 'token',
      fetchImpl: async () =>
        response('{"accepted":[],"rejected":[],"serverSeq":0,"conflictsResolved":0}', {
          headers: { 'Content-Length': String(16 * 1024 * 1024 + 1) },
        }),
    });

    await expect(transport.push([])).rejects.toEqual(
      expect.objectContaining<Partial<SyncError>>({
        message: 'Sync response exceeded the permitted size.',
      }),
    );
  });

  it('reports invalid JSON without including parser details', async () => {
    const transport = createHttpSyncTransport({
      baseUrl: 'https://sync.example.test',
      deviceId: 'device-1',
      getAuthToken: async () => 'token',
      fetchImpl: async () => response('{not-json'),
    });

    await expect(transport.pull(0)).rejects.toMatchObject({
      message: 'Sync response was invalid JSON.',
    });
  });
});

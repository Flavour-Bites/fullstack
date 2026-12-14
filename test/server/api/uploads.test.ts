import { describe, it, expect } from 'vitest';
import http from 'node:http';
import { createApp } from '../../../src/server/core/createServer';
import { imageUploadSchema } from '../../../src/server/modules/uploads/uploads.schemas';

describe('Upload body limit & schema validation', () => {
  it('allows >1MB JSON payloads on /api/uploads/image without 413', async () => {
    const app = await createApp();
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

    try {
      const address = server.address();
      if (!address || typeof address === 'string') {
        throw new Error('Expected numeric server port');
      }

      const payload = JSON.stringify({
        fileName: 'photo.jpg',
        mimeType: 'image/jpeg',
        size: 1_500_000,
        dataBase64: 'A'.repeat(1_500_000),
      });

      const res = await fetch(`http://127.0.0.1:${address.port}/api/uploads/image`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
      });

      // Should reach CSRF/auth (403/401) rather than failing at global express.json() with 413
      expect(res.status).not.toBe(413);
      expect([401, 403]).toContain(res.status);
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve())),
      );
    }
  });

  it('rejects dataBase64 whose decoded byte size exceeds 10MB even if size is spoofed', () => {
    const over10MbBase64 = 'A'.repeat(Math.ceil((10 * 1024 * 1024 + 100) * 4 / 3));
    const result = imageUploadSchema.safeParse({
      fileName: 'huge.jpg',
      mimeType: 'image/jpeg',
      size: 100,
      dataBase64: over10MbBase64,
    });

    expect(result.success).toBe(false);
  });
});

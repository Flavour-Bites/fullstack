import { describe, it, expect } from 'vitest';
import express, { type Request as ExpressRequest, type Response as ExpressResponse } from 'express';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApp } from '../../../src/server/core/createServer';
import { jsonBodyParser, uploadImageJsonParser } from '../../../src/server/platform/middleware/jsonBodyParser';
import { errorHandler } from '../../../src/server/platform/middleware/errorHandler';
import { imageUploadSchema } from '../../../src/server/modules/uploads/uploads.schemas';
import { IMAGE_UPLOAD_PATH, MAX_IMAGE_BYTES, MAX_IMAGE_UPLOAD_JSON_BYTES } from '../../../src/shared/constants/uploads';

function createTestApp() {
  const app = express();
  app.use(jsonBodyParser);

  const echoBody = (req: ExpressRequest, res: ExpressResponse) => {
    res.json({ success: true, bodyBytes: JSON.stringify(req.body).length });
  };

  app.post(IMAGE_UPLOAD_PATH, uploadImageJsonParser, echoBody);
  app.post('/api/other', echoBody);
  app.use(errorHandler);

  return app;
}

async function withHttpServer(app: express.Express, run: (port: number) => Promise<void>): Promise<void> {
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

  try {
    const address = server.address() as AddressInfo;
    await run(address.port);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
  }
}

async function withServer(run: (port: number) => Promise<void>): Promise<void> {
  await withHttpServer(createTestApp(), run);
}

async function postJson(port: number, path: string, body: string) {
  return fetch(`http://127.0.0.1:${port}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
  });
}

describe('upload JSON body parsing', () => {
  const largePayload = JSON.stringify({
    fileName: 'photo.jpg',
    mimeType: 'image/jpeg',
    size: 1_500_000,
    dataBase64: 'A'.repeat(1_500_000),
  });

  it('bypasses the global 1MB parser for the upload route in the real app', async () => {
    const app = await createApp();

    await withHttpServer(app, async (port) => {
      const res = await postJson(port, IMAGE_UPLOAD_PATH, largePayload);

      expect(res.status).not.toBe(413);
      expect([401, 403]).toContain(res.status);
    });
  });

  it('accepts >1MB JSON bodies on the upload route', async () => {
    await withServer(async (port) => {
      const res = await postJson(port, IMAGE_UPLOAD_PATH, largePayload);
      expect(res.status).toBe(200);
    });
  });

  it('accepts >1MB JSON bodies on the upload route with a trailing slash', async () => {
    await withServer(async (port) => {
      const res = await postJson(port, `${IMAGE_UPLOAD_PATH}/`, largePayload);
      expect(res.status).toBe(200);
    });
  });

  it('keeps the default 1MB limit on every other route', async () => {
    await withServer(async (port) => {
      const res = await postJson(port, '/api/other', largePayload);
      const body = await res.json();

      expect(res.status).toBe(413);
      expect(body.code).toBe('PAYLOAD_TOO_LARGE');
      expect(body.error).toBe('Request payload is too large.');
    });
  });

  it('accepts a JSON body carrying the maximum image size', async () => {
    await withServer(async (port) => {
      const body = JSON.stringify({
        fileName: 'photo.jpg',
        mimeType: 'image/jpeg',
        size: MAX_IMAGE_BYTES,
        dataBase64: 'A'.repeat(Math.ceil((MAX_IMAGE_BYTES * 4) / 3)),
      });
      const res = await postJson(port, IMAGE_UPLOAD_PATH, body);
      expect(res.status).toBe(200);
    });
  });

  it('rejects upload JSON bodies above the derived limit', async () => {
    await withServer(async (port) => {
      const body = `{"dataBase64":"${'A'.repeat(MAX_IMAGE_UPLOAD_JSON_BYTES)}"}`;
      const res = await postJson(port, IMAGE_UPLOAD_PATH, body);
      expect(res.status).toBe(413);
    });
  });
});

describe('imageUploadSchema decoded size validation', () => {
  const baseInput = {
    fileName: 'photo.jpg',
    mimeType: 'image/jpeg',
    size: 100,
  };

  it('rejects dataBase64 whose decoded byte size exceeds 10MB even if size is spoofed', () => {
    const over10MbBase64 = 'A'.repeat(Math.ceil(((MAX_IMAGE_BYTES + 1) * 4) / 3));
    const result = imageUploadSchema.safeParse({
      ...baseInput,
      dataBase64: over10MbBase64,
    });

    expect(result.success).toBe(false);
  });

  it('accepts a data URL whose decoded bytes are within the limit', () => {
    const result = imageUploadSchema.safeParse({
      ...baseInput,
      dataBase64: `data:image/jpeg;base64,${'A'.repeat(1_500_000)}`,
    });

    expect(result.success).toBe(true);
  });
});

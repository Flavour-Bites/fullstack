import { describe, it, expect, vi, beforeEach } from 'vitest';
import { oidcCallbackSchema } from '@server/modules/auth/auth.schemas.js';
import { authController, getTelegramRedirectUri } from '@server/api/controllers/auth.controller.js';
import { authService } from '@server/modules/auth/auth.service.js';
import { env } from '@server/platform/config/env.js';

vi.mock('@server/modules/auth/auth.service.js', () => ({
  authService: {
    initiateOidcFlow: vi.fn(),
    handleOidcCallback: vi.fn(),
    finalizeTelegramLogin: vi.fn(),
    telegramPasswordLogin: vi.fn(),
    authCookieOptions: { httpOnly: true, sameSite: 'lax', secure: false, maxAge: 999 },
  },
}));


function mockReq(overrides: any = {}) {
  return {
    headers: {},
    cookies: {},
    query: {},
    body: {},
    protocol: 'http',
    get: (key: string) => (key === 'host' ? 'localhost:3000' : undefined),
    user: { userId: 'usr_123', role: 'customer' },
    ...overrides,
  } as any;
}

function mockRes() {
  const res: any = {};
  res.cookie = vi.fn(() => res);
  res.clearCookie = vi.fn(() => res);
  res.json = vi.fn(() => res);
  res.redirect = vi.fn(() => res);
  res.status = vi.fn(() => res);
  return res;
}

describe('oidcCallbackSchema validation', () => {
  it('accepts valid code and state', () => {
    const result = oidcCallbackSchema.safeParse({
      code: 'auth_code_123',
      state: 'state_xyz',
    });
    expect(result.success).toBe(true);
  });

  it('rejects missing code', () => {
    const result = oidcCallbackSchema.safeParse({
      state: 'state_xyz',
    });
    expect(result.success).toBe(false);
  });

  it('rejects missing state', () => {
    const result = oidcCallbackSchema.safeParse({
      code: 'auth_code_123',
    });
    expect(result.success).toBe(false);
  });
});

describe('getTelegramRedirectUri', () => {
  it('uses forwarded host and proto from reverse proxy when present', () => {
    const req = mockReq({
      headers: {
        'x-forwarded-host': 'flavour-bites-8k5k.onrender.com',
        'x-forwarded-proto': 'https',
      },
      get: (header: string) => {
        if (header === 'x-forwarded-host') return 'flavour-bites-8k5k.onrender.com';
        if (header === 'x-forwarded-proto') return 'https';
        return undefined;
      },
    });

    const uri = getTelegramRedirectUri(req);
    expect(uri).toBe('https://flavour-bites-8k5k.onrender.com/api/auth/telegram/callback');
  });

  it('falls back to env.APP_URL when on localhost', () => {
    const req = mockReq({
      get: (header: string) => (header === 'host' ? 'localhost:3000' : undefined),
    });

    const uri = getTelegramRedirectUri(req);
    expect(uri).toBe(`${env.APP_URL}/api/auth/telegram/callback`);
  });
});

describe('authController.initiateTelegramLogin', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('passes dynamic redirectUri from request host to initiateOidcFlow', async () => {
    vi.mocked(authService.initiateOidcFlow).mockResolvedValueOnce({
      authorizationUrl: 'https://oauth.telegram.org/auth?client_id=123',
      state: 'state_jwt',
    });

    const req = mockReq({
      get: (header: string) => {
        if (header === 'x-forwarded-host') return 'flavour-bites-8k5k.onrender.com';
        if (header === 'x-forwarded-proto') return 'https';
        return undefined;
      },
    });
    const res = mockRes();

    await authController.initiateTelegramLogin(req, res, vi.fn());

    expect(authService.initiateOidcFlow).toHaveBeenCalledWith(
      'https://flavour-bites-8k5k.onrender.com/api/auth/telegram/callback'
    );
  });

  it('redirects to Telegram authorizationUrl', async () => {
    vi.mocked(authService.initiateOidcFlow).mockResolvedValueOnce({
      authorizationUrl: 'https://oauth.telegram.org/auth?client_id=123',
      state: 'state_jwt',
    });

    const req = mockReq();
    const res = mockRes();

    await authController.initiateTelegramLogin(req, res, vi.fn());

    expect(res.redirect).toHaveBeenCalledWith('https://oauth.telegram.org/auth?client_id=123');
  });

  it('returns JSON authorizationUrl when requested via JSON Accept header', async () => {
    vi.mocked(authService.initiateOidcFlow).mockResolvedValueOnce({
      authorizationUrl: 'https://oauth.telegram.org/auth?client_id=123',
      state: 'state_jwt',
    });

    const req = mockReq({ headers: { accept: 'application/json' } });
    const res = mockRes();

    await authController.initiateTelegramLogin(req, res, vi.fn());

    expect(res.json).toHaveBeenCalledWith({
      success: true,
      authorizationUrl: 'https://oauth.telegram.org/auth?client_id=123',
    });
  });
});

describe('authController.handleTelegramCallback', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('handles callback, sets auth_token cookie, and redirects', async () => {
    vi.mocked(authService.handleOidcCallback).mockResolvedValueOnce({
      success: true,
      token: 'jwt_app_token',
      user: { id: 'usr_1', name: 'User' } as any,
    });

    const req = mockReq({
      method: 'GET',
      query: { code: 'c_123', state: 's_123' },
    });
    const res = mockRes();

    await authController.handleTelegramCallback(req, res, vi.fn());

    expect(res.cookie).toHaveBeenCalledWith('auth_token', 'jwt_app_token', expect.any(Object));
    expect(res.redirect).toHaveBeenCalledWith(`${env.FRONTEND_URL.replace(/\/+$/, '')}/`);
  });

  it('redirects to auth view with needsPassword and telegramId when password required', async () => {
    vi.mocked(authService.handleOidcCallback).mockResolvedValueOnce({
      success: true,
      needsPassword: true,
      telegramId: 'tg_12345',
    });

    const req = mockReq({
      method: 'GET',
      query: { code: 'c_123', state: 's_123' },
    });
    const res = mockRes();

    await authController.handleTelegramCallback(req, res, vi.fn());

    expect(res.redirect).toHaveBeenCalledWith(
      `${env.FRONTEND_URL.replace(/\/+$/, '')}/auth?needsPassword=true&telegramId=tg_12345`
    );
  });
});

describe('authController.finalizeTelegram', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns the user without exposing the token in JSON', async () => {
    vi.mocked(authService.finalizeTelegramLogin).mockResolvedValueOnce({
      success: true,
      token: 'jwt_app_token',
      user: { id: 'usr_1', name: 'User' } as any,
    });

    const req = mockReq({ body: { telegramId: '12345', password: 'correct' } });
    const res = mockRes();

    await authController.finalizeTelegram(req, res, vi.fn());

    expect(authService.finalizeTelegramLogin).toHaveBeenCalledWith('12345', 'correct');
    expect(res.json).toHaveBeenCalledWith({
      success: true,
      user: { id: 'usr_1', name: 'User' },
    });
  });

  it('sets auth_token cookie on success', async () => {
    vi.mocked(authService.finalizeTelegramLogin).mockResolvedValueOnce({
      success: true,
      token: 'jwt_app_token',
      user: { id: 'usr_1', name: 'User' } as any,
    });

    const req = mockReq({ body: { telegramId: '12345', password: 'correct' } });
    const res = mockRes();

    await authController.finalizeTelegram(req, res, vi.fn());

    expect(res.cookie).toHaveBeenCalledWith('auth_token', 'jwt_app_token', expect.any(Object));
  });
});

describe('authController.handleTelegramCallback (POST)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('sets the auth cookie and omits the token from JSON', async () => {
    vi.mocked(authService.handleOidcCallback).mockResolvedValueOnce({
      success: true,
      token: 'jwt_app_token',
      user: { id: 'usr_1', name: 'User' } as any,
    });

    const req = mockReq({
      method: 'POST',
      body: { code: 'c_123', state: 's_123' },
    });
    const res = mockRes();

    await authController.handleTelegramCallback(req, res, vi.fn());

    expect(res.cookie).toHaveBeenCalledWith('auth_token', 'jwt_app_token', expect.any(Object));
    expect(res.json).toHaveBeenCalledWith({
      success: true,
      user: { id: 'usr_1', name: 'User' },
    });
  });
});

describe('authController.telegramPasswordLogin', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('sets the auth cookie and omits the token from JSON', async () => {
    vi.mocked(authService.telegramPasswordLogin).mockResolvedValueOnce({
      success: true,
      token: 'jwt_app_token',
      user: { id: 'usr_1', name: 'User' } as any,
    });

    const req = mockReq({ body: { telegramId: '12345', password: 'correct' } });
    const res = mockRes();

    await authController.telegramPasswordLogin(req, res, vi.fn());

    expect(res.cookie).toHaveBeenCalledWith('auth_token', 'jwt_app_token', expect.any(Object));
    expect(res.json).toHaveBeenCalledWith({
      success: true,
      user: { id: 'usr_1', name: 'User' },
    });
  });
});

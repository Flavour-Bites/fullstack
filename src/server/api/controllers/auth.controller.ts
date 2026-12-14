import { Request, Response } from 'express';
import { authService } from '../../modules/auth/auth.service';
import { asyncHandler } from '../../platform/middleware/asyncHandler';
import { ValidationError } from '../../platform/errors/index';
import { env, isLocalhostUrl } from '../../platform/config/env';
import { oidcCallbackSchema } from '../../modules/auth/auth.schemas';
import type { LoginResponse } from '../../modules/auth/auth.types';

type PublicLoginResponse = Omit<LoginResponse, 'token'>;

function withoutToken(result: LoginResponse): PublicLoginResponse {
  const response = { ...result };
  delete response.token;
  return response;
}

export function getTelegramRedirectUri(req: Request): string {
  const forwardedHost = req.get('x-forwarded-host');
  const host = forwardedHost || req.get('host');
  const proto = req.get('x-forwarded-proto') || (req.secure ? 'https' : (req.protocol || 'https'));

  if (host && !isLocalhostUrl(`http://${host}`)) {
    return `${proto}://${host}/api/auth/telegram/callback`;
  }

  return `${env.APP_URL}/api/auth/telegram/callback`;
}

export const authController = {
  initiateTelegramLogin: asyncHandler(async (req: Request, res: Response) => {
    const redirectUri = getTelegramRedirectUri(req);

    const { authorizationUrl } = await authService.initiateOidcFlow(redirectUri);

    if (req.headers.accept?.includes('application/json') || req.xhr) {
      res.json({ success: true, authorizationUrl });
    } else {
      res.redirect(authorizationUrl);
    }
  }),

  handleTelegramCallback: asyncHandler(async (req: Request, res: Response) => {
    const source = req.method === 'GET' ? req.query : req.body;
    const parsed = oidcCallbackSchema.safeParse(source);
    if (!parsed.success) {
      throw new ValidationError('Missing or invalid Telegram authorization code.');
    }
    const { code, state } = parsed.data;
    const redirectUri = getTelegramRedirectUri(req);

    const result = await authService.handleOidcCallback({
      code,
      state,
      redirectUri,
    });

    if (result.token) {
      res.cookie('auth_token', result.token, authService.authCookieOptions);
    }

    if (req.method === 'GET') {
      const frontendBase = (() => {
        let url = env.FRONTEND_URL;
        while (url.endsWith('/')) url = url.slice(0, -1);
        return url;
      })();
      const telegramIdParam = result.telegramId ? `&telegramId=${encodeURIComponent(result.telegramId)}` : '';
      const redirectTarget = result.needsPassword
        ? `${frontendBase}/auth?needsPassword=true${telegramIdParam}`
        : `${frontendBase}/`;
      res.redirect(redirectTarget);
    } else {
      res.json(withoutToken(result));
    }
  }),

  finalizeTelegram: asyncHandler(async (req: Request, res: Response) => {
    const { telegramId, password } = req.body;
    const result = await authService.finalizeTelegramLogin(telegramId, password);
    if (result.token) {
      res.cookie('auth_token', result.token, authService.authCookieOptions);
    }
    res.json(withoutToken(result));
  }),

  setPassword: asyncHandler(async (req: Request, res: Response) => {
    await authService.setPassword(req.user!.userId, req.body.password);
    res.json({ success: true });
  }),

  verifyPassword: asyncHandler(async (req: Request, res: Response) => {
    const valid = await authService.verifyUserPassword(req.user!.userId, req.body.password);
    res.json({ success: true, valid });
  }),

  telegramPasswordLogin: asyncHandler(async (req: Request, res: Response) => {
    const { telegramId, password } = req.body;
    const result = await authService.telegramPasswordLogin(telegramId, password);
    if (result.token) {
      res.cookie('auth_token', result.token, authService.authCookieOptions);
    }
    res.json(withoutToken(result));
  }),

  logout: asyncHandler(async (_req: Request, res: Response) => {
    res.clearCookie('auth_token', authService.authCookieOptions);
    res.json({ success: true });
  }),

  me: asyncHandler(async (req: Request, res: Response) => {
    const user = await authService.getCurrentUser(req.user!.userId);
    res.json({ success: true, user });
  }),

  updateProfile: asyncHandler(async (req: Request, res: Response) => {
    const user = await authService.updateProfile(req.user!.userId, req.body);
    res.json({ success: true, user });
  }),
};

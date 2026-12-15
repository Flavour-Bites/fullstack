import rateLimit, { type Store, type IncrementResponse, type Options } from 'express-rate-limit';
import { FIFTEEN_MINUTES_MS, ONE_MINUTE_MS, ONE_HOUR_MS } from '../../../shared/constants/index';
import { env } from './env';
import { getRedisStore } from '../integrations/redis/redisClient';

class RedisRateLimitStore implements Store {
  private windowMs = FIFTEEN_MINUTES_MS;
  readonly prefix: string;

  constructor(prefix: string) {
    this.prefix = prefix;
  }

  init(options: Options): void {
    this.windowMs = options.windowMs;
  }

  private fullKey(key: string): string {
    return `rl:${this.prefix}:${key}`;
  }

  async increment(key: string): Promise<IncrementResponse> {
    const store = getRedisStore();
    const fullKey = this.fullKey(key);
    const now = Date.now();
    const raw = await store.get(fullKey);

    let totalHits = 1;
    let resetMs = now + this.windowMs;

    if (raw) {
      try {
        const parsed = JSON.parse(raw) as { totalHits: number; resetMs: number };
        if (parsed.resetMs > now) {
          totalHits = parsed.totalHits + 1;
          resetMs = parsed.resetMs;
        }
      } catch {
        // Ignore malformed entry and start a fresh window
      }
    }

    const ttlSeconds = Math.max(1, Math.ceil((resetMs - now) / 1000));
    await store.set(fullKey, JSON.stringify({ totalHits, resetMs }), ttlSeconds);

    return { totalHits, resetTime: new Date(resetMs) };
  }

  async decrement(key: string): Promise<void> {
    const store = getRedisStore();
    const fullKey = this.fullKey(key);
    const raw = await store.get(fullKey);
    if (!raw) return;

    try {
      const parsed = JSON.parse(raw) as { totalHits: number; resetMs: number };
      const ttlSeconds = Math.max(1, Math.ceil((parsed.resetMs - Date.now()) / 1000));
      const nextHits = Math.max(0, parsed.totalHits - 1);
      await store.set(fullKey, JSON.stringify({ totalHits: nextHits, resetMs: parsed.resetMs }), ttlSeconds);
    } catch {
      // Ignore malformed entry
    }
  }

  async resetKey(key: string): Promise<void> {
    await getRedisStore().del(this.fullKey(key));
  }
}

function createStore(prefix: string): Store | undefined {
  return env.REDIS_URL ? new RedisRateLimitStore(prefix) : undefined;
}

export const authLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES_MS,
  max: 10,
  store: createStore('auth'),
  message: { success: false, error: 'Too many tries. Please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

export const passwordVerifyLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES_MS,
  max: 5,
  store: createStore('pw'),
  message: { success: false, error: 'Too many password attempts. Please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

export const chatLimiter = rateLimit({
  windowMs: ONE_MINUTE_MS,
  max: 20,
  store: createStore('chat'),
  message: { success: false, error: 'Too many messages. Please slow down.' },
  standardHeaders: true,
  legacyHeaders: false,
});

export const recoveryLimiter = rateLimit({
  windowMs: ONE_HOUR_MS,
  max: 3,
  store: createStore('recovery'),
  message: { success: false, error: 'Too many recovery requests. Please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

// Baseline per-IP limit for authenticated and resource-expensive endpoints.
// Applied (first middleware) on every route that authenticates or touches the
// database so no authorization-gated or data-heavy handler can be hammered
// into a DoS. Sensitive flows (login, password verify, chat, recovery) keep
// their tighter dedicated limiters, which stack on top of this one.
export const apiLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES_MS,
  max: 300,
  store: createStore('api'),
  message: { success: false, error: 'Too many requests. Please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

// Public contact form: unauthenticated and CPU/IO-light, but a vector for
// spam. A modest per-IP cap keeps the fan-out to Telegram bounded.
export const contactLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES_MS,
  max: 20,
  store: createStore('contact'),
  message: { success: false, error: 'Too many messages. Please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

import { createClient, type RedisClientType } from 'redis';
import { env } from '../../config/env';

export interface KeyValueStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds?: number): Promise<void>;
  del(key: string): Promise<void>;
}

const MEMORY_STORE_MAX_ENTRIES = 10_000;
const REDIS_CONNECT_TIMEOUT_MS = 2_000;
const REDIS_RECONNECT_ATTEMPTS = 3;
const REDIS_RECONNECT_BASE_DELAY_MS = 100;

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

class MemoryStore implements KeyValueStore {
  private values = new Map<string, { value: string; expiresAt: number | null }>();

  async get(key: string) {
    const entry = this.values.get(key);
    if (!entry) return null;
    if (entry.expiresAt !== null && entry.expiresAt <= Date.now()) {
      this.values.delete(key);
      return null;
    }
    return entry.value;
  }

  async set(key: string, value: string, ttlSeconds?: number) {
    if (this.values.size >= MEMORY_STORE_MAX_ENTRIES && !this.values.has(key)) {
      this.evict();
    }
    this.values.set(key, {
      value,
      expiresAt: ttlSeconds ? Date.now() + ttlSeconds * 1000 : null,
    });
  }

  async del(key: string) {
    this.values.delete(key);
  }

  private evict() {
    // Remove expired entries first
    const now = Date.now();
    for (const [k, v] of this.values) {
      if (v.expiresAt !== null && v.expiresAt <= now) {
        this.values.delete(k);
      }
    }
    // If still over limit, remove oldest entries (first 10%)
    if (this.values.size >= MEMORY_STORE_MAX_ENTRIES) {
      const keysToDelete = Array.from(this.values.keys()).slice(0, Math.floor(MEMORY_STORE_MAX_ENTRIES * 0.1));
      for (const k of keysToDelete) {
        this.values.delete(k);
      }
    }
  }
}

export class RedisStore implements KeyValueStore {
  private readonly client: RedisClientType;
  private connectPromise: Promise<void> | null = null;
  private connectionErrorLogged = false;

  constructor(redisUrl = env.REDIS_URL) {
    if (!redisUrl) {
      throw new Error('REDIS_URL is not configured.');
    }

    this.client = createClient({
      url: redisUrl,
      disableOfflineQueue: true,
      socket: {
        connectTimeout: REDIS_CONNECT_TIMEOUT_MS,
        reconnectStrategy: (retries) => {
          if (retries >= REDIS_RECONNECT_ATTEMPTS) return false;
          return Math.min(REDIS_RECONNECT_BASE_DELAY_MS * 2 ** retries, 1_000);
        },
      },
    });

    this.client.on('error', (error) => {
      if (!this.connectionErrorLogged) {
        console.warn(`[Redis] Connection error: ${errorMessage(error)}`);
        this.connectionErrorLogged = true;
      }
    });

    this.client.on('ready', () => {
      if (this.connectionErrorLogged) {
        console.info('[Redis] Connection restored.');
      }
      this.connectionErrorLogged = false;
    });
  }

  private async ensureConnected() {
    if (this.client.isReady) return;
    if (this.connectPromise) return this.connectPromise;
    if (this.client.isOpen) {
      throw new Error('Redis client is reconnecting.');
    }

    this.connectPromise = this.client.connect()
      .then(() => undefined)
      .finally(() => {
        this.connectPromise = null;
      });
    return this.connectPromise;
  }

  private async execute<T>(command: (client: RedisClientType) => Promise<T>): Promise<T> {
    await this.ensureConnected();
    return command(this.client);
  }

  async get(key: string) {
    return this.execute((client) => client.get(key) as Promise<string | null>);
  }

  async set(key: string, value: string, ttlSeconds?: number) {
    await this.execute((client) => (
      ttlSeconds
        ? client.set(key, value, { expiration: { type: 'EX', value: ttlSeconds } })
        : client.set(key, value)
    ));
  }

  async del(key: string) {
    await this.execute((client) => client.del(key));
  }

  destroy() {
    this.client.destroy();
  }
}

let redisInstance: KeyValueStore | null = null;

export function getRedisStore() {
  if (!redisInstance) {
    if (env.REDIS_URL) {
      redisInstance = new RedisStore();
    } else {
      console.warn('[Redis] REDIS_URL not set. Using in-memory store. Conversation state will NOT persist across restarts or scale across replicas.');
      redisInstance = new MemoryStore();
    }
  }
  return redisInstance;
}

export function setRedisStoreForTests(store: KeyValueStore | null) {
  redisInstance = store;
}

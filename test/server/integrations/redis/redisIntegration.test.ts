import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { RedisStore } from '@server/platform/integrations/redis/redisClient.js';

const redisUrl = process.env.TEST_REDIS_URL;
const describeWithRedis = redisUrl ? describe : describe.skip;
const store = redisUrl ? new RedisStore(redisUrl) : null;
const keys: string[] = [];

function testKey(name: string) {
  const key = `fb:test:${randomUUID()}:${name}`;
  keys.push(key);
  return key;
}

describeWithRedis('RedisStore integration', () => {
  afterAll(async () => {
    if (!store) return;

    try {
      if (keys.length > 0) {
        await Promise.all(keys.map((key) => store.del(key)));
      }
    } finally {
      store.destroy();
    }
  });

  it('sets, gets, and deletes a value', async () => {
    const key = testKey('basic');

    await store!.set(key, 'value');
    expect(await store!.get(key)).toBe('value');

    await store!.del(key);
    expect(await store!.get(key)).toBeNull();
  });

  it('expires values with a TTL', async () => {
    const key = testKey('ttl');

    await store!.set(key, 'expiring', 1);
    expect(await store!.get(key)).toBe('expiring');

    await new Promise((resolve) => setTimeout(resolve, 1_100));
    expect(await store!.get(key)).toBeNull();
  });

  it('keeps concurrent commands isolated', async () => {
    const entries = Array.from({ length: 64 }, (_, index) => (
      [testKey(`concurrent-${index}`), `value-${index}`] as const
    ));

    await Promise.all(entries.map(([key, value]) => store!.set(key, value)));
    const values = await Promise.all(entries.map(([key]) => store!.get(key)));

    expect(values).toEqual(entries.map(([, value]) => value));
  });
});

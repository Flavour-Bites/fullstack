import { Request, Response } from 'express';
import { getPrisma, env } from '../../platform/config/index';
import { getRedisStore } from '../../platform/integrations/redis/redisClient';

export const healthController = {
  getHealth: async (_req: Request, res: Response) => {
    const dbStart = Date.now();
    let dbOk = false;
    let dbService: Record<string, unknown>;

    try {
      const prisma = getPrisma();
      await prisma.$queryRaw`SELECT 1`;
      dbOk = true;
      dbService = { status: 'connected', latencyMs: Date.now() - dbStart };
    } catch (err: any) {
      dbService = { status: 'disconnected', error: err?.message || 'Database query failed' };
    }

    let redisOk = true;
    let redisService: Record<string, unknown> = { status: 'not_configured' };

    if (env.REDIS_URL) {
      const redisStart = Date.now();
      try {
        await getRedisStore().get('health:ping');
        redisService = { status: 'connected', latencyMs: Date.now() - redisStart };
      } catch (err: any) {
        redisOk = false;
        redisService = { status: 'disconnected', error: err?.message || 'Redis check failed' };
      }
    }

    const healthy = dbOk && redisOk;
    res.status(healthy ? 200 : 503).json({
      status: healthy ? 'ok' : 'degraded',
      timestamp: new Date().toISOString(),
      uptime: Math.floor(process.uptime()),
      environment: env.NODE_ENV,
      services: {
        database: dbService,
        redis: redisService,
      },
    });
  },
};

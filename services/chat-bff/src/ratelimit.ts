import type Redis from "ioredis";

// Rate limit por ventana fija de 60s usando INCR + EXPIRE en Redis.
// Sencillo y suficiente para anti-abuso; si se necesita precisión, migrar a
// sliding window. NÚCLEO CRÍTICO — ver CLAUDE.md.

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
}

export async function checkRateLimit(
  redis: Redis,
  key: string,
  limitPerMin: number,
  now: number,
): Promise<RateLimitResult> {
  const window = Math.floor(now / 60);
  const redisKey = `rl:${key}:${window}`;
  const count = await redis.incr(redisKey);
  if (count === 1) await redis.expire(redisKey, 65);
  return { allowed: count <= limitPerMin, remaining: Math.max(0, limitPerMin - count) };
}

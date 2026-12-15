import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';
import type { Redis as RedisType } from 'ioredis';

interface MemoryEntry {
  kind: 'string' | 'set';
  str?: string;
  set?: Set<string>;
  expiresAt: number | null;
}

/**
 * Minimal in-memory Redis subset for serverless / single-container deployments
 * (`REDIS_MODE=memory`). Supports string keys with EX/TTL, counters (`incr`/`hit`),
 * and sets (`sadd`/`sismember`) without opening TCP sockets.
 */
class InMemoryRedisClient {
  private readonly store = new Map<string, MemoryEntry>();

  private readValid(key: string): MemoryEntry | null {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (entry.expiresAt !== null && Date.now() >= entry.expiresAt) {
      this.store.delete(key);
      return null;
    }
    return entry;
  }

  async ping(): Promise<'PONG'> {
    return 'PONG';
  }

  async get(key: string): Promise<string | null> {
    const entry = this.readValid(key);
    return entry?.kind === 'string' ? (entry.str ?? null) : null;
  }

  async set(key: string, value: string, mode?: string, ttlSeconds?: number): Promise<'OK'> {
    const expiresAt = mode === 'EX' && typeof ttlSeconds === 'number' ? Date.now() + ttlSeconds * 1000 : null;
    this.store.set(key, { kind: 'string', str: String(value), expiresAt });
    return 'OK';
  }

  async ttl(key: string): Promise<number> {
    const entry = this.readValid(key);
    if (!entry) return -2;
    if (entry.expiresAt === null) return -1;
    return Math.max(0, Math.ceil((entry.expiresAt - Date.now()) / 1000));
  }

  async expire(key: string, ttlSeconds: number): Promise<number> {
    const entry = this.readValid(key);
    if (!entry) return 0;
    entry.expiresAt = Date.now() + ttlSeconds * 1000;
    return 1;
  }

  async incr(key: string): Promise<number> {
    const entry = this.readValid(key);
    const current = entry?.kind === 'string' ? parseInt(entry.str ?? '0', 10) || 0 : 0;
    const next = current + 1;
    this.store.set(key, {
      kind: 'string',
      str: String(next),
      expiresAt: entry?.expiresAt ?? null,
    });
    return next;
  }

  async sadd(key: string, ...members: string[]): Promise<number> {
    const entry = this.readValid(key);
    const set = entry?.kind === 'set' && entry.set ? entry.set : new Set<string>();
    let added = 0;
    for (const m of members) {
      if (!set.has(m)) {
        set.add(m);
        added++;
      }
    }
    this.store.set(key, { kind: 'set', set, expiresAt: entry?.expiresAt ?? null });
    return added;
  }

  async sismember(key: string, member: string): Promise<number> {
    const entry = this.readValid(key);
    if (entry?.kind !== 'set' || !entry.set) return 0;
    return entry.set.has(member) ? 1 : 0;
  }

  duplicate(): this {
    return this;
  }

  async quit(): Promise<'OK'> {
    this.store.clear();
    return 'OK';
  }
}

/**
 * Shared Redis connection factory. Used by: BullMQ queues, WS adapter,
 * session/OTP rate limiting and cache. When `REDIS_MODE=memory`, uses an
 * in-memory store with zero TCP connections (for Vercel serverless deployments).
 */
@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger('Redis');
  readonly isMemoryMode: boolean;
  readonly connection: RedisType;
  readonly subscriber: RedisType;

  constructor(url: string, mode: 'redis' | 'memory' = 'redis') {
    this.isMemoryMode = mode === 'memory';
    if (this.isMemoryMode) {
      const mem = new InMemoryRedisClient() as unknown as RedisType;
      this.connection = mem;
      this.subscriber = mem;
      this.logger.warn('REDIS_MODE=memory active — using in-memory store (BullMQ queues & Socket.IO Redis adapter disabled)');
      return;
    }

    this.connection = new Redis(url, {
      lazyConnect: false,
      maxRetriesPerRequest: 3,
      retryStrategy: (times) => Math.min(times * 200, 2000),
    });
    this.subscriber = new Redis(url, {
      lazyConnect: false,
      maxRetriesPerRequest: null,
    });
    for (const r of [this.connection, this.subscriber]) {
      r.on('error', (e) => this.logger.warn(`Redis error: ${e.message}`));
    }
  }

  /** Cache-aside helper with JSON (de)serialization. */
  async cacheGet<T>(key: string): Promise<T | null> {
    const raw = await this.connection.get(key);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  async cacheSet(key: string, value: unknown, ttlSeconds: number): Promise<void> {
    await this.connection.set(key, JSON.stringify(value), 'EX', ttlSeconds);
  }

  /** Fixed-window counter (rate limits). Returns current count and increments. */
  async hit(key: string, windowSeconds: number): Promise<number> {
    const count = await this.connection.incr(key);
    if (count === 1) await this.connection.expire(key, windowSeconds);
    return count;
  }

  async onModuleDestroy(): Promise<void> {
    if (this.isMemoryMode) {
      await this.connection.quit().catch(() => undefined);
      return;
    }
    await Promise.all([this.connection.quit(), this.subscriber.quit()]).catch(() => undefined);
  }
}

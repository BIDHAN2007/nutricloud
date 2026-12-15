import { Logger } from '@nestjs/common';
import { type MessageMappingProperties } from '@nestjs/websockets';
import { DefaultEventsMap, Server, type Socket } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import type { Redis as RedisType } from 'ioredis';
import { RealtimeService } from './realtime.service.js';

export interface WsHandshakeAuth {
  token?: string;
}

/**
 * WS gateway: hospital-scoped rooms + authorization.
 * A socket may ONLY join `hospital:{id}` after presenting a valid access
 * token whose session hospitalId matches. `user:{id}` rooms deliver personal
 * notifications. All events are server-emitted; clients cannot join other
 * hospitals' rooms (enforced here, plus by the Redis adapter sharding).
 */
export class RealtimeGateway {
  private readonly logger = new Logger('RealtimeGateway');

  constructor(
    private readonly io: Server,
    private readonly realtime: RealtimeService,
    private readonly pubClient: RedisType,
    private readonly subClient: RedisType,
    private readonly verifyToken: (token: string) => { userId: string; hospitalId: string | null; role: string; sessionId: string } | null,
    private readonly isSessionRevoked: (sessionId: string) => Promise<boolean> = async () => false
  ) {
    this.io.adapter(createAdapter(pubClient, subClient));
    this.io.use((socket, next) => void this.handleHandshake(socket, next));
    this.io.on('connection', (socket) => this.handleConnection(socket));
    this.realtime.attach(this.io);
    this.logger.log('Gateway initialized with Redis adapter');
  }

  private async handleHandshake(socket: Socket, next: (err?: Error) => void): Promise<void> {
    const auth = (socket.handshake.auth ?? {}) as WsHandshakeAuth;
    const header = socket.handshake.headers?.authorization;
    const token = auth.token ?? (typeof header === 'string' && header.startsWith('Bearer ') ? header.slice(7) : undefined);
    if (!token) {
      next(new Error('UNAUTHENTICATED: token required'));
      return;
    }
    const user = this.verifyToken(token);
    if (!user) {
      next(new Error('UNAUTHENTICATED: invalid token'));
      return;
    }
    // V2.4 (audit A2): revoked sessions are rejected at the handshake too —
    // logout/logout-all/password-reset now disconnects realtime immediately.
    if (await this.isSessionRevoked(user.sessionId)) {
      next(new Error('UNAUTHENTICATED: session revoked'));
      return;
    }
    (socket.data as Record<string, unknown>).user = user;
    next();
  }

  private handleConnection(socket: Socket): void {
    const user = (socket.data as { user?: { userId: string; hospitalId: string | null; role: string; sessionId: string } }).user;
    if (!user) {
      socket.disconnect(true);
      return;
    }
    socket.join(`user:${user.userId}`);
    if (user.hospitalId) {
      socket.join(`hospital:${user.hospitalId}`);
      this.logger.debug(`Socket ${socket.id} joined hospital:${user.hospitalId} (user ${user.userId})`);
    } else {
      this.logger.debug(`Platform user ${user.userId} connected (no hospital room)`);
    }

    socket.on('hospital:subscribe', (payload: { hospitalId?: string }, ack?: (r: unknown) => void) => {
      // Cross-tenant joins are impossible: hospitalId comes from the verified
      // token, never from the payload.
      const requested = payload?.hospitalId;
      if (requested && requested !== user.hospitalId) {
        ack?.({ ok: false, error: 'TENANT_VIOLATION' });
        return;
      }
      ack?.({ ok: true, room: user.hospitalId ? `hospital:${user.hospitalId}` : null });
    });

    socket.on('activity:recent', (_p: unknown, ack?: (r: unknown) => void) => {
      ack?.({ ok: true, note: 'Activity events are pushed by the server; no history replay on join.' });
    });
  }
}

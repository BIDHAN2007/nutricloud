import { Logger } from '@nestjs/common';
import type { Server } from 'socket.io';

/**
 * Realtime hub. Wraps the Socket.IO server; all emits are hospital-room scoped:
 * `hospital:{hospitalId}`. The gateway joins authenticated sockets to their
 * hospital room + a personal room; NO cross-hospital emits exist.
 */
export class RealtimeService {
  private readonly logger = new Logger('Realtime');
  private io: Server | null = null;

  attach(io: Server): void {
    this.io = io;
    this.logger.log('Socket.IO server attached');
  }

  private room(hospitalId: string): string {
    return `hospital:${hospitalId}`;
  }

  async emitToHospital(hospitalId: string, event: string, payload: unknown): Promise<void> {
    if (!this.io) return;
    this.io.to(this.room(hospitalId)).emit(event, payload);
  }

  async emitToUser(userId: string, event: string, payload: unknown): Promise<void> {
    if (!this.io) return;
    this.io.to(`user:${userId}`).emit(event, payload);
  }

  async pushActivity(hospitalId: string, entry: { kind: string; text: string; at: string }): Promise<void> {
    if (!this.io) return;
    this.io.to(this.room(hospitalId)).emit('activity:feed', entry);
  }

  async broadcastStats(hospitalId: string, stats: unknown): Promise<void> {
    if (!this.io) return;
    this.io.to(this.room(hospitalId)).emit('dashboard:stats', stats);
  }
}

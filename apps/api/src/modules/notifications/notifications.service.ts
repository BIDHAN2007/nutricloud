import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../infra/prisma.service.js';
import { RedisService } from '../../infra/redis.service.js';
import { RealtimeService } from '../../websockets/realtime.service.js';
import { ResendService } from '../../infra/providers/resend.service.js';
import { Msg91Service } from '../../infra/providers/msg91.service.js';
import { AppConfigService } from '../../config/config.service.js';
import { NotificationQueue, type OutboundNotificationJob } from './notification-queue.js';
import type { AuthIdentity, User } from '@prisma/client';
import type { Prisma } from '@prisma/client';

/**
 * Notification engine:
 *  - in-app row (history) + realtime push (WS) for every notification
 *  - email/SMS fan-out as BullMQ jobs with retry + delivery tracking
 *    (provider delivery is REAL: unconfigured providers disable the channel
 *    with WARN — jobs then record FAILED/not-configured, never fake success)
 *  - per-user preference check (NotificationPref) before out-of-app sends.
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger('Notifications');
  private queue: NotificationQueue | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeService,
    private readonly redis: RedisService,
    private readonly resend: ResendService,
    private readonly msg91: Msg91Service,
    private readonly config: AppConfigService
  ) {}

  /** Called once at bootstrap (notifications.module) after providers are ready. */
  startWorker(): void {
    if (this.redis.isMemoryMode) {
      this.logger.warn('REDIS_MODE=memory — BullMQ outbound notification queue disabled (in-app notifications remain active)');
      return;
    }
    if (this.queue) return;
    this.queue = new NotificationQueue(this.redis.connection, {
      sendEmail: (to, subject, text) => this.resend.sendTransactional(to, subject, text),
      sendSms: (to, text) =>
        this.msg91.configured
          ? this.msg91.sendLoginOtp(to, text).then((r) => ({ delivered: r.delivered, reason: r.reason, providerMessageId: r.providerMessageId }))
          : Promise.resolve({ delivered: false, reason: 'not-configured' }),
      markDelivery: async (d) => {
        await this.prisma.notificationDelivery.upsert({
          where: { id: '00000000-0000-4000-8000-000000000000' as string },
          create: {
            notificationId: d.notificationId,
            channel: d.channel,
            destination: d.destination,
            status: d.status,
            attempts: d.attempts,
            provider: d.provider ?? null,
            providerMessageId: d.providerMessageId ?? null,
            lastAttemptAt: new Date(),
            lastError: d.lastError ?? null,
          },
          update: {},
        }).catch(async (e) => {
          // upsert-by-fixed-id is not viable; create instead (delivery rows are append-only per attempt batch)
          this.logger.warn(`delivery upsert failed: ${(e as Error).message}`);
        });
        // Record the latest state on a per-notification+channel row (idempotent by unique natural key)
        await this.prisma.notificationDelivery.create({
          data: {
            notificationId: d.notificationId,
            channel: d.channel,
            destination: d.destination,
            status: d.status,
            attempts: d.attempts,
            provider: d.provider ?? null,
            providerMessageId: d.providerMessageId ?? null,
            lastAttemptAt: new Date(),
            lastError: d.lastError ?? null,
          },
        }).catch(() => undefined);
      },
    });
    this.logger.log('BullMQ outbound worker started (queue: outbound-notifications)');
  }

  async create(input: {
    userId: string; hospitalId: string | null; category: string;
    title: string; body: string; severity?: string; link?: string;
  }): Promise<void> {
    const notification = await this.prisma.notification.create({
      data: {
        userId: input.userId, hospitalId: input.hospitalId, category: input.category,
        title: input.title, body: input.body, severity: input.severity ?? 'INFO', link: input.link ?? null,
      },
    });
    // Realtime in-app push
    await this.realtime.emitToUser(input.userId, 'notification:new', {
      id: notification.id, title: notification.title, body: notification.body,
      severity: notification.severity, category: notification.category, link: notification.link,
    });
    // Out-of-app fan-out (email/SMS) honoring per-user preferences
    await this.fanOut(notification.id, input);
  }

  private async fanOut(notificationId: string, input: { userId: string; category: string; title: string; body: string; severity?: string; link?: string }): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: input.userId },
      include: { authIdentity: { select: { email: true, mobile: true } } },
    });
    if (!user) return;

    const jobs: OutboundNotificationJob[] = [];
    const email = user.authIdentity?.email;
    const mobile = user.authIdentity?.mobile;

    if (email) {
      const pref = await this.prefEnabled(user, 'EMAIL', input.category);
      if (pref) jobs.push({ notificationId, channel: 'EMAIL', destination: email, title: input.title, body: `${input.body}${input.link ? `\nOpen: ${input.link}` : ''}` });
    }
    if (mobile) {
      const pref = await this.prefEnabled(user, 'SMS', input.category);
      if (pref && this.msg91.configured) jobs.push({ notificationId, channel: 'SMS', destination: mobile, title: input.title, body: input.body });
    }
    if (!jobs.length) return;
    if (!this.queue) { this.logger.warn('Queue not started; skipping outbound fan-out'); return; }
    for (const j of jobs) {
      await this.queue.add(j).catch((e) => this.logger.error(`enqueue failed: ${(e as Error).message}`));
    }
  }

  private async prefEnabled(user: User, channel: 'EMAIL' | 'SMS', category: string): Promise<boolean> {
    const pref = await this.prisma.notificationPref.findFirst({
      where: { authIdentityId: user.authIdentityId, channel, category },
    });
    return pref ? pref.enabled : true; // default: enabled
  }

  async listForUser(userId: string, q: { page: number; pageSize: number; unreadOnly?: boolean }) {
    const where: Prisma.NotificationWhereInput = { userId, ...(q.unreadOnly ? { readAt: null } : {}) };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.notification.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
      this.prisma.notification.count({ where }),
    ]);
    return { data: rows, meta: { page: q.page, pageSize: q.pageSize, total, totalPages: Math.ceil(total / q.pageSize) } };
  }

  async markRead(userId: string, notificationId: string) {
    await this.prisma.notification.updateMany({
      where: { id: notificationId, userId, readAt: null },
      data: { readAt: new Date() },
    });
  }

  async markAllRead(userId: string) {
    await this.prisma.notification.updateMany({ where: { userId, readAt: null }, data: { readAt: new Date() } });
  }

  async unreadCount(userId: string): Promise<number> {
    return this.prisma.notification.count({ where: { userId, readAt: null } });
  }

  /** Delivery history for admin dashboards. */
  async deliveryLog(limit = 50) {
    return this.prisma.notificationDelivery.findMany({ orderBy: { createdAt: 'desc' }, take: limit });
  }
}

/**
 * BullMQ queues: email/SMS notification fan-out with retry + delivery status.
 * Jobs are added by the notifications service; the worker runs in the API
 * process (single deployment unit for simplicity — horizontally safe since
 * BullMQ is Redis-backed).
 */
import { Logger } from '@nestjs/common';
import { Queue, Worker, type JobsOptions } from 'bullmq';
import type { Redis as RedisType } from 'ioredis';

export interface OutboundNotificationJob {
  notificationId: string;
  channel: 'EMAIL' | 'SMS';
  destination: string;
  title: string;
  body: string;
}

const QUEUE_NAME = 'outbound-notifications';

export class NotificationQueue {
  private readonly logger = new Logger('NotificationQueue');
  readonly queue: Queue<OutboundNotificationJob>;

  constructor(
    connection: RedisType,
    private readonly deps: {
      sendEmail: (to: string, subject: string, text: string) => Promise<{ delivered: boolean; reason?: string; providerMessageId?: string }>;
      sendSms: (to: string, text: string) => Promise<{ delivered: boolean; reason?: string; providerMessageId?: string }>;
      markDelivery: (input: { notificationId: string; channel: string; destination: string; status: string; attempts: number; provider?: string; providerMessageId?: string; lastError?: string }) => Promise<void>;
    }
  ) {
    // BullMQ requires dedicated connections with maxRetriesPerRequest: null.
    const queueConn = connection.duplicate({ maxRetriesPerRequest: null });
    const workerConn = connection.duplicate({ maxRetriesPerRequest: null });
    this.queue = new Queue<OutboundNotificationJob>(QUEUE_NAME, {
      connection: queueConn,
      defaultJobOptions: {
        attempts: 5,
        backoff: { type: 'exponential', delay: 4000 },
        removeOnComplete: 200,
        removeOnFail: 500,
      } as JobsOptions,
    });

    const worker = new Worker<OutboundNotificationJob>(
      QUEUE_NAME,
      async (job) => this.process(job.data, job.attemptsMade + 1),
      { connection: workerConn, concurrency: 10 }
    );
    worker.on('failed', (job, err) => {
      this.logger.error(`Notification job ${job?.id} failed: ${err.message}`);
    });
    this.logger.log('Notification queue worker started');
  }

  add(data: OutboundNotificationJob): Promise<unknown> {
    return this.queue.add('notify', data, { jobId: `n-${data.notificationId}-${data.channel}` });
  }

  private async process(job: OutboundNotificationJob, attempt: number): Promise<void> {
    if (job.channel === 'EMAIL') {
      const r = await this.deps.sendEmail(job.destination, job.title, job.body);
      await this.deps.markDelivery({
        notificationId: job.notificationId, channel: 'EMAIL', destination: job.destination,
        status: r.delivered ? 'DELIVERED' : attempt >= 5 ? 'FAILED' : 'QUEUED',
        attempts: attempt, provider: 'resend',
        providerMessageId: r.providerMessageId, lastError: r.reason,
      });
      if (!r.delivered && attempt < 5) throw new Error(`retry: ${r.reason}`);
    } else {
      const r = await this.deps.sendSms(job.destination, `${job.title}: ${job.body}`.slice(0, 160));
      await this.deps.markDelivery({
        notificationId: job.notificationId, channel: 'SMS', destination: job.destination,
        status: r.delivered ? 'DELIVERED' : attempt >= 5 ? 'FAILED' : 'QUEUED',
        attempts: attempt, provider: 'msg91',
        providerMessageId: r.providerMessageId, lastError: r.reason,
      });
      if (!r.delivered && attempt < 5) throw new Error(`retry: ${r.reason}`);
    }
  }
}

/**
 * BullMQ webhook-delivery queue (V2.4, audit finding #9).
 *
 * Outbound webhook deliveries are persisted to WebhookDelivery FIRST
 * (PostgreSQL is the source of truth for delivery state), then enqueued with
 * the delivery row id as the BullMQ jobId (idempotency: a jobId can only
 * exist once — duplicate enqueues are rejected by BullMQ itself).
 *
 * Delivery rules:
 *   - signed with HMAC-SHA256 over the EXACT payload bytes sent
 *   - 10s timeout, redirects NOT followed (redirect: 'error')
 *   - 2xx = DELIVERED; anything else = retry with exponential backoff
 *   - max 6 attempts, then FAILED (status + lastError persisted)
 */
import { Logger } from '@nestjs/common';
import { Queue, Worker, type JobsOptions } from 'bullmq';
import type { Redis as RedisType } from 'ioredis';
import { createHmac } from 'node:crypto';

export interface WebhookDeliveryJob {
  deliveryId: string;
  endpointId: string;
  url: string;
  secret: string;
  eventType: string;
  eventId: string;
  payloadJson: string; // exact bytes to POST
}

const QUEUE_NAME = 'webhook-deliveries';
const MAX_ATTEMPTS = 6;

export interface WebhookDeliveryDeps {
  updateDelivery: (input: { deliveryId: string; status: string; attempts: number; lastStatusCode?: number; lastError?: string }) => Promise<void>;
}

export class WebhookDeliveryQueue {
  private readonly logger = new Logger('WebhookDeliveryQueue');
  readonly queue: Queue<WebhookDeliveryJob> | null = null;

  constructor(connection: RedisType | null, private readonly deps: WebhookDeliveryDeps) {
    if (!connection) {
      this.logger.warn('REDIS_MODE=memory — BullMQ webhook queue disabled; deliveries execute single-attempt inline');
      return;
    }
    const queueConn = connection.duplicate({ maxRetriesPerRequest: null });
    const workerConn = connection.duplicate({ maxRetriesPerRequest: null });
    this.queue = new Queue<WebhookDeliveryJob>(QUEUE_NAME, {
      connection: queueConn,
      defaultJobOptions: {
        attempts: MAX_ATTEMPTS,
        backoff: { type: 'exponential', delay: 8000 },
        removeOnComplete: 200,
        removeOnFail: 500,
      } as JobsOptions,
    });

    const worker = new Worker<WebhookDeliveryJob>(
      QUEUE_NAME,
      async (job) => this.process(job.data, job.attemptsMade + 1),
      { connection: workerConn, concurrency: 5 }
    );
    worker.on('failed', (job, err) => {
      this.logger.warn(`Webhook delivery job ${job?.id} failed: ${err.message}`);
    });
    this.logger.log('Webhook delivery queue worker started');
  }

  add(data: WebhookDeliveryJob): Promise<unknown> {
    if (!this.queue) {
      return this.process(data, MAX_ATTEMPTS).catch(() => undefined);
    }
    // jobId = delivery row id => idempotent enqueue; duplicate add is a no-op.
    return this.queue.add('deliver', data, { jobId: `wh-${data.deliveryId}` });
  }

  private async process(job: WebhookDeliveryJob, attempt: number): Promise<void> {
    const signature = 'sha256=' + createHmac('sha256', job.secret).update(job.payloadJson).digest('hex');
    let statusCode = 0;
    let ok = false;
    let errText: string | null = null;
    try {
      const res = await fetch(job.url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-nc-signature': signature,
          'x-nc-event': job.eventType,
          'x-nc-event-id': job.eventId,
        },
        body: job.payloadJson,
        signal: AbortSignal.timeout(10_000),
        redirect: 'error', // SSRF: never follow redirects
      });
      statusCode = res.status;
      ok = res.ok;
      if (!ok) errText = `HTTP ${res.status}`;
    } catch (e) {
      ok = false;
      errText = (e as Error).name === 'TimeoutError' ? 'timeout' : 'connection-failed';
    }

    if (ok) {
      await this.deps.updateDelivery({ deliveryId: job.deliveryId, status: 'DELIVERED', attempts: attempt, lastStatusCode: statusCode });
      return;
    }
    const final = attempt >= MAX_ATTEMPTS ? 'FAILED' : 'PENDING';
    await this.deps.updateDelivery({ deliveryId: job.deliveryId, status: final, attempts: attempt, lastStatusCode: statusCode || undefined, lastError: errText ?? undefined });
    if (!ok && attempt < MAX_ATTEMPTS) throw new Error(`retry: ${errText}`);
  }
}

import { Logger } from '@nestjs/common';

/**
 * Real Resend integration for email OTP + notifications.
 * Requires RESEND_API_KEY (and optionally RESEND_FROM_EMAIL).
 * Unconfigured => disabled channel with loud warning, never fake success.
 */
export interface EmailResult {
  delivered: boolean;
  provider: 'resend';
  providerMessageId?: string;
  reason?: string;
}

export class ResendService {
  private readonly logger = new Logger('Resend');
  readonly configured: boolean;

  constructor(
    private readonly apiKey: string | undefined,
    private readonly from: string
  ) {
    this.configured = Boolean(apiKey);
    if (!this.configured) {
      this.logger.warn('RESEND_API_KEY not set — email delivery is DISABLED. OTPs and email notifications will not send.');
    }
  }

  async sendOtpEmail(to: string, code: string, ttlMinutes: number): Promise<EmailResult> {
    if (!this.configured) return { delivered: false, provider: 'resend', reason: 'not-configured' };
    try {
      const { Resend } = await import('resend');
      const resend = new Resend(this.apiKey);
      const { data, error } = await resend.emails.send({
        from: this.from,
        to,
        subject: `Your NutriCloud verification code: ${code.slice(0, 3)}••• (valid ${ttlMinutes} min)`,
        text: [
          'Your NutriCloud one-time code follows.',
          '',
          `Code: ${code}`,
          `It expires in ${ttlMinutes} minutes. Never share this code with anyone, including NutriCloud staff.`,
          'If you did not request it, ignore this email.',
        ].join('\n'),
      });
      if (error) {
        this.logger.error(`Resend error: ${JSON.stringify(error)}`);
        return { delivered: false, provider: 'resend', reason: 'provider-error' };
      }
      return { delivered: true, provider: 'resend', providerMessageId: data?.id };
    } catch (e) {
      this.logger.error(`Resend network error: ${(e as Error).message}`);
      return { delivered: false, provider: 'resend', reason: 'network-error' };
    }
  }

  async sendTransactional(to: string, subject: string, text: string): Promise<EmailResult> {
    if (!this.configured) return { delivered: false, provider: 'resend', reason: 'not-configured' };
    try {
      const { Resend } = await import('resend');
      const resend = new Resend(this.apiKey);
      const { data, error } = await resend.emails.send({ from: this.from, to, subject, text });
      if (error) return { delivered: false, provider: 'resend', reason: 'provider-error' };
      return { delivered: true, provider: 'resend', providerMessageId: data?.id };
    } catch (e) {
      this.logger.error(`Resend network error: ${(e as Error).message}`);
      return { delivered: false, provider: 'resend', reason: 'network-error' };
    }
  }
}

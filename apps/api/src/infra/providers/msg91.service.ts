import { Logger } from '@nestjs/common';

/**
 * Real MSG91 integration (Indian mobile OTP). Uses MSG91's Flow API.
 * Requires MSG91_AUTH_KEY + MSG91_TEMPLATE_ID_MOBILE_LOGIN env vars.
 * When not configured, send() resolves to { delivered: false, reason } and the
 * auth service logs a loud warning — it NEVER pretends an OTP was delivered.
 */
export interface SmsResult {
  delivered: boolean;
  provider: 'msg91';
  providerMessageId?: string;
  reason?: string;
}

export class Msg91Service {
  private readonly logger = new Logger('Msg91');
  readonly configured: boolean;

  constructor(
    private readonly authKey: string | undefined,
    private readonly templateId: string | undefined
  ) {
    this.configured = Boolean(authKey && templateId);
    if (!this.configured) {
      this.logger.warn('MSG91 not configured — mobile OTP delivery is DISABLED. Set MSG91_AUTH_KEY and MSG91_TEMPLATE_ID_MOBILE_LOGIN.');
    }
  }

  /**
   * Sends the OTP via MSG91 flow endpoint. The OTP is generated server-side
   * and hashed; MSG91 only transports it (template variable `otp`).
   */
  async sendLoginOtp(mobile: string, otp: string): Promise<SmsResult> {
    if (!this.configured) {
      return { delivered: false, provider: 'msg91', reason: 'not-configured' };
    }
    try {
      const res = await fetch('https://api.msg91.com/v5/flow/', {
        method: 'POST',
        headers: {
          authkey: this.authKey!,
          'content-type': 'application/json',
          accept: 'application/json',
        },
        body: JSON.stringify({
          template_id: this.templateId!,
          short_url: '0',
          recipients: [
            { mobiles: `91${mobile}`, VAR_OTP: otp, VAR_VALIDITY: '5 minutes' },
          ],
        }),
      });
      const body = (await res.json().catch(() => ({}))) as { type?: string; message?: string; request_id?: string };
      if (res.ok && body.type === 'success') {
        return { delivered: true, provider: 'msg91', providerMessageId: body.request_id };
      }
      this.logger.error(`MSG91 send failed: HTTP ${res.status} ${JSON.stringify(body)}`);
      return { delivered: false, provider: 'msg91', reason: `http-${res.status}` };
    } catch (e) {
      this.logger.error(`MSG91 network error: ${(e as Error).message}`);
      return { delivered: false, provider: 'msg91', reason: 'network-error' };
    }
  }
}

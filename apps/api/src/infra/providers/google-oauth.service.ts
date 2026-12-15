import { OAuth2Client } from 'google-auth-library';
import { Logger } from '@nestjs/common';

export interface GoogleIdentity {
  googleSubject: string;
  email: string;
  emailVerified: boolean;
  name?: string;
}

/**
 * Google OAuth (Sign-In ID token flow). The web app obtains an ID token from
 * Google (GSI button) and posts it here; we verify it against GOOGLE_CLIENT_ID.
 * Unconfigured => disabled with warning. Verification failures always reject.
 */
export class GoogleOAuthService {
  private readonly logger = new Logger('GoogleOAuth');
  readonly configured: boolean;
  private client: OAuth2Client | null = null;
  private readonly clientId: string | undefined;

  constructor(clientId: string | undefined) {
    this.clientId = clientId;
    this.configured = Boolean(clientId);
    if (this.configured) {
      this.client = new OAuth2Client(clientId!);
    } else {
      this.logger.warn('GOOGLE_CLIENT_ID not set — Google login is DISABLED.');
    }
  }

  /** Verifies a Google ID token. Returns null on ANY failure. */
  async verifyIdToken(idToken: string): Promise<GoogleIdentity | null> {
    if (!this.configured || !this.client) {
      this.logger.warn('Google login attempted while unconfigured — rejecting.');
      return null;
    }
    try {
      // V2.4 (audit A4): audience is PINNED to our GOOGLE_CLIENT_ID — tokens
      // minted for any other Google app are rejected (prevents cross-app
      // token confusion).
      const ticket = await this.client.verifyIdToken({ idToken, audience: this.clientId });
      const payload = ticket.getPayload();
      if (!payload?.sub || !payload.email) return null;
      return {
        googleSubject: payload.sub,
        email: payload.email.toLowerCase(),
        emailVerified: Boolean(payload.email_verified),
        name: payload.name,
      };
    } catch (e) {
      this.logger.warn(`Google ID token rejected: ${(e as Error).message}`);
      return null;
    }
  }
}

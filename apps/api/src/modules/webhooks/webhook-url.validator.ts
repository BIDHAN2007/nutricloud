import { Injectable, Logger } from '@nestjs/common';

/**
 * SSRF protection for outbound webhook destinations (V2.4, audit #4).
 *
 * Validates the URL BEFORE any fetch is made:
 *   - https only
 *   - hostname must be a public DNS name (literal IPs / localhost / .internal rejected)
 *   - DNS resolution must yield ONLY global (non-private) IPv4/IPv6 addresses
 *   - delivery fetches never follow redirects (redirect: 'error') + 10s timeout
 *
 * Documented limitation (SECURITY.md): the DNS check resolves at validation
 * time; Node fetch re-resolves at connect time. Full connection pinning needs
 * a custom undici Agent (roadmap). Cloud metadata IPs and RFC1918 ranges are
 * rejected by the pre-check; the combination of https-only + no redirects +
 * no credentials materially reduces the SSRF surface for V2.4.
 */

const PRIVATE_V4_CIDRS = [
  '0.0.0.0/8', '10.0.0.0/8', '100.64.0.0/10', '127.0.0.0/8', '169.254.0.0/16',
  '172.16.0.0/12', '192.0.0.0/24', '192.0.2.0/24', '192.168.0.0/16',
  '198.18.0.0/15', '198.51.100.0/24', '203.0.113.0/24', '224.0.0.0/4',
  '240.0.0.0/4', '255.255.255.255/32',
];

interface CidrRule { prefix: bigint; bits: number; size: number }

function v4ToInt(ip: string): bigint {
  const parts = ip.split('.');
  return ((BigInt(parts[0]) << 24n) | (BigInt(parts[1]) << 16n) | (BigInt(parts[2]) << 8n) | BigInt(parts[3])) & 0xffffffffn;
}

function v6ToBigInt(ip: string): bigint {
  // Normalize IPv4-mapped tail (::ffff:a.b.c.d) into hex groups first.
  let addr = ip.toLowerCase();
  const mapped = addr.match(/^(.*:)(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) {
    const oct = mapped[2].split('.').map(Number);
    const hex = [((oct[0] << 8) | oct[1]).toString(16), ((oct[2] << 8) | oct[3]).toString(16)];
    addr = mapped[1] + hex.join(':');
  }
  let head: string[] = [], tail: string[] = [];
  if (addr.includes('::')) {
    const [h, t] = addr.split('::');
    head = h ? h.split(':') : [];
    tail = t ? t.split(':') : [];
  } else {
    head = addr.split(':');
  }
  const missing = 8 - head.length - tail.length;
  const groups = [...head, ...Array(Math.max(missing, 0)).fill('0'), ...tail];
  if (groups.length !== 8) throw new Error(`bad ipv6: ${ip}`);
  let n = 0n;
  for (const g of groups) n = (n << 16n) | BigInt('0x' + (g === '' ? '0' : g));
  return n;
}

function parseCidr(cidr: string): CidrRule {
  const [addr, bitsStr] = cidr.split('/');
  const isV6 = addr.includes(':');
  return {
    prefix: isV6 ? v6ToBigInt(addr) : v4ToInt(addr),
    bits: parseInt(bitsStr, 10),
    size: isV6 ? 128 : 32,
  };
}

function ipInCidr(ip: string, rule: CidrRule): boolean {
  const ipInt = ip.includes(':') ? v6ToBigInt(ip) : v4ToInt(ip);
  const size = ip.includes(':') ? 128 : 32;
  if (size !== rule.size) return false;
  const shift = BigInt(size - rule.bits);
  const mask = ((1n << BigInt(rule.bits)) - 1n) << shift;
  return (ipInt & mask) === rule.prefix;
}

export interface UrlValidationResult {
  ok: boolean;
  reason?: string;
  hostname?: string;
}

@Injectable()
export class WebhookUrlValidator {
  private readonly logger = new Logger('WebhookUrlValidator');
  private readonly privateRules = PRIVATE_V4_CIDRS.map(parseCidr);

  /**
   * DNS-resolves the hostname and verifies every resolved address is a
   * public, globally routable IP. Returns ok:false with a client-safe reason
   * (never echoes the resolved address back).
   */
  async validate(url: string): Promise<UrlValidationResult> {
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      return { ok: false, reason: 'Invalid URL' };
    }
    if (parsed.protocol !== 'https:') {
      return { ok: false, reason: 'Only https:// webhook URLs are accepted' };
    }
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (!host) return { ok: false, reason: 'Invalid URL' };

    const isLiteralIp = /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(':');
    if (isLiteralIp) {
      return { ok: false, reason: 'Direct IP webhook destinations are not allowed' };
    }
    if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.internal') || host.endsWith('.local')) {
      return { ok: false, reason: 'Internal hostname not allowed' };
    }

    try {
      const dns = await import('node:dns/promises');
      const addrs = await dns.lookup(host, { all: true, verbatim: true });
      if (!addrs.length) {
        return { ok: false, reason: 'Hostname does not resolve' };
      }
      for (const a of addrs) {
        if (this.isPrivateIp(a.address)) {
          this.logger.warn(`Webhook destination rejected: resolves to a non-routable address`);
          return { ok: false, reason: 'Hostname resolves to a non-routable address' };
        }
      }
      return { ok: true, hostname: host };
    } catch {
      return { ok: false, reason: 'Hostname does not resolve' };
    }
  }

  isPrivateIp(ip: string): boolean {
    if (ip.includes(':')) {
      const n = v6ToBigInt(ip);
      // IPv4-mapped IPv6 (::ffff:a.b.c.d): unwrap and test as IPv4 — otherwise
      // a mapped metadata address (::ffff:169.254.169.254) would slip through.
      // Layout: 80 zero bits, then 0xffff, then the 32-bit IPv4.
      const top32 = n >> 96n;
      const bits48to32 = (n >> 32n) & 0xffffn;
      if (top32 === 0n && (n >> 64n) === 0n && bits48to32 === 0xffffn) {
        const v4 = [Number((n >> 24n) & 0xffn), Number((n >> 16n) & 0xffn), Number((n >> 8n) & 0xffn), Number(n & 0xffn)].join('.');
        return this.privateRules.some((r) => ipInCidr(v4, r));
      }
      // ::1 loopback, :: unspecified, fc00::/7 ULA, fe80::/10 link-local,
      // ff00::/8 multicast, 2001:db8::/32 documentation.
      const firstByte = n >> 120n; // top 8 bits
      return (
        n === 0n ||
        n === 1n ||
        firstByte === 0xfcn || // fc00::/7 lower half
        firstByte === 0xfdn || // fc00::/7 upper half
        (firstByte === 0xfen && ((n >> 112n) & 0xffn) >= 0x80n) || // fe80::/10
        firstByte === 0xffn || // ff00::/8 multicast
        top32 === 0x20010db8n // 2001:db8::/32 docs
      );
    }
    return this.privateRules.some((r) => ipInCidr(ip, r));
  }
}

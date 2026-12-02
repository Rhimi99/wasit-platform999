import type { Context } from 'hono';
import { getConnInfo } from '@hono/node-server/conninfo';
import { env } from '../env';
import { logger } from '../observability/logger';
import { parseCidrList, ipInCidr, toAddress, type Cidr } from './cidr';

/**
 * Trusted client-IP resolution — the single source of truth for "which address
 * is this request from".
 *
 * The raw socket peer is the only value a direct client cannot forge. Forwarded
 * headers (`X-Forwarded-For`, `X-Real-IP`) are attacker-controlled unless the
 * request provably arrived from a proxy *we* operate, so they are ignored unless
 * an operator explicitly allowlists that proxy's network (`TRUSTED_PROXY_CIDRS`)
 * and declares how many proxies sit in front (`TRUSTED_PROXY_HOPS`).
 *
 * Trust is granted per network, never inferred: loopback, RFC1918 and ULA are
 * **not** trusted implicitly, because on a shared host or a flat private network
 * they would let a co-tenant forge client addresses. With the default empty
 * allowlist, nothing is trusted and the socket peer always wins.
 *
 * Every consumer that needs an address — rate limiting, audit records — must go
 * through here so no two parts of the system disagree about the client.
 *
 * `CF-Connecting-IP` is never read here. It is a Cloudflare header, and the API
 * never talks to Cloudflare: nginx does, restores the visitor into `$remote_addr`
 * with `real_ip`, and then writes a single-entry chain. Reading the Cloudflare
 * header at this layer would let any client that reaches the API port forge its
 * own address.
 */

/** Bucket key used when no address can be established safely (fail-closed). */
export const UNKNOWN_CLIENT_KEY = 'unknown';

/**
 * Counters that make a proxy misconfiguration visible instead of silent.
 *
 * The dangerous failure is not a forged header — it is a *correct* deployment
 * that forgets `TRUSTED_PROXY_HOPS`, so every request looks like it came from
 * nginx: per-IP limits collapse into one shared bucket and a containment action
 * targets the proxy itself. These counters (reported on `/api/health/channels`)
 * show that forwarded headers arrive and are being ignored.
 */
interface ClientIpCounters {
  forwardedSeen: number;
  forwardedIgnored: number;
  chainRejected: number;
}

const counters: ClientIpCounters = { forwardedSeen: 0, forwardedIgnored: 0, chainRejected: 0 };

/** Test seam: forget the counters. */
export function resetClientIpDiagnostics(): void {
  counters.forwardedSeen = 0;
  counters.forwardedIgnored = 0;
  counters.chainRejected = 0;
}

export interface ClientIpDiagnostics extends ClientIpCounters {
  /** `forwarded` only when the configured chain is actually usable. */
  mode: 'socket' | 'forwarded';
  hops: number;
  trustedProxies: number;
}

export function clientIpDiagnostics(): ClientIpDiagnostics {
  return {
    ...counters,
    mode: env.TRUSTED_PROXY_HOPS > 0 ? 'forwarded' : 'socket',
    hops: env.TRUSTED_PROXY_HOPS,
    trustedProxies: trustedProxyCidrs().length,
  };
}

/**
 * The subset of the diagnostics that is safe on an unauthenticated endpoint.
 *
 * `/api/health/channels` is public, so it must not describe the network layout
 * (how many proxies are declared, how many networks are allowlisted) nor leak
 * traffic volume through monotonic counters. What an operator actually needs
 * from outside is: is the forwarded chain in use, and are headers arriving
 * while being ignored — a forgotten `TRUSTED_PROXY_HOPS`. Those are booleans.
 */
export interface PublicClientIpDiagnostics {
  mode: 'socket' | 'forwarded';
  forwardedHeadersSeen: boolean;
  forwardedHeadersIgnored: boolean;
  chainRejected: boolean;
}

export function publicClientIpDiagnostics(): PublicClientIpDiagnostics {
  return {
    mode: env.TRUSTED_PROXY_HOPS > 0 ? 'forwarded' : 'socket',
    forwardedHeadersSeen: counters.forwardedSeen > 0,
    forwardedHeadersIgnored: counters.forwardedIgnored > 0,
    chainRejected: counters.chainRejected > 0,
  };
}

/**
 * Whether an address is one of the proxies this deployment declared.
 *
 * Containment uses this: blocking a declared proxy would refuse every visitor
 * behind it, so the block is refused instead of silently taking the platform
 * down. It is deliberately *only* the explicit allowlist — never a private or
 * loopback range, which are legitimate client addresses in a lab or a LAN.
 */
export function isConfiguredTrustedProxy(address: string | null | undefined): boolean {
  const canonical = canonicalIp(address ?? null);
  if (!canonical) return false;
  return isTrustedPeer(canonical);
}

// Bounds so a hostile header cannot cost unbounded work or memory.
const MAX_FORWARDED_LENGTH = 2048;
const MAX_HOPS = 20;

/**
 * Whether a token is an address the rest of the system can actually parse.
 *
 * A character-class check is not enough: `:::::` and `1:2:3:4:5:6:7:8:9` look
 * like IPv6 to a regex but are not addresses, and accepting them would let a
 * malformed chain through instead of failing closed and would turn an arbitrary
 * string into a rate-limit bucket key and an audit value.
 */
export function isIpLiteral(value: string): boolean {
  return toAddress(value) !== null;
}

/** The real TCP peer address, or null when the runtime exposes none. */
export function socketAddress(c: Context): string | null {
  try {
    const address = getConnInfo(c).remote.address;
    return address ? address : null;
  } catch {
    return null;
  }
}

/**
 * Canonical form of an address for use as a bucket key and an audit value.
 *
 * One address must yield one string, whichever spelling reached us: an
 * IPv4-mapped IPv6 address (`::ffff:1.2.3.4`) becomes its IPv4 form, and an
 * IPv6 address is rendered in RFC 5952 form (lowercase, no leading zeros,
 * longest zero run compressed). Otherwise `2001:DB8::1`, `2001:0db8:0000::1`
 * and `2001:db8::1` would be three identities for one client.
 *
 * Returns null for anything that is not an address, so callers fail closed
 * instead of storing the raw token.
 */
export function canonicalIp(address: string | null): string | null {
  if (!address) return null;
  const parsed = toAddress(address);
  if (!parsed) return null;
  if (parsed.v4 !== null) return formatIpv4(parsed.v4);
  return formatIpv6(parsed.v6);
}

function formatIpv4(value: bigint): string {
  return [value >> 24n, (value >> 16n) & 0xffn, (value >> 8n) & 0xffn, value & 0xffn].map(String).join('.');
}

function formatIpv6(value: bigint): string {
  const groups: number[] = [];
  for (let shift = 112n; shift >= 0n; shift -= 16n) {
    groups.push(Number((value >> shift) & 0xffffn));
  }
  let bestStart = -1;
  let bestLength = 0;
  for (let i = 0; i < groups.length; ) {
    if (groups[i] !== 0) {
      i += 1;
      continue;
    }
    let end = i;
    while (end < groups.length && groups[end] === 0) end += 1;
    if (end - i > bestLength) {
      bestStart = i;
      bestLength = end - i;
    }
    i = end;
  }
  const hex = groups.map((group) => group.toString(16));
  // RFC 5952 §4.2.2: a single zero group is written as `0`, never compressed.
  if (bestLength < 2) return hex.join(':');
  return `${hex.slice(0, bestStart).join(':')}::${hex.slice(bestStart + bestLength).join(':')}`;
}

// The allowlist is rebuilt whenever the raw setting changes, so tests that
// override the env pick up the new value without an explicit reset.
let cachedRaw: string | undefined;
let cachedCidrs: Cidr[] = [];

function trustedProxyCidrs(): Cidr[] {
  const raw = env.TRUSTED_PROXY_CIDRS;
  if (raw !== cachedRaw) {
    const { cidrs, invalid } = parseCidrList(raw);
    cachedRaw = raw;
    cachedCidrs = cidrs;
    if (invalid.length > 0) {
      logger.warn('ignoring invalid TRUSTED_PROXY_CIDRS entries', { invalid });
    }
  }
  return cachedCidrs;
}

/**
 * Whether an address is an explicitly allowlisted proxy. With no configured
 * networks this is always false — no implicit loopback/private trust.
 */
export function isTrustedPeer(address: string): boolean {
  const cidrs = trustedProxyCidrs();
  if (cidrs.length === 0) return false;
  return cidrs.some((cidr) => ipInCidr(address, cidr));
}

/**
 * Parses an `X-Forwarded-For` header into ordered hop addresses, or null when it
 * is absent, oversized, too long, or contains anything that is not an IP
 * literal. A malformed chain is never partially trusted.
 */
export function parseForwardedFor(raw: string | undefined): string[] | null {
  if (!raw || raw.length > MAX_FORWARDED_LENGTH) return null;
  const parts = raw.split(',').map((part) => part.trim());
  if (parts.length === 0 || parts.length > MAX_HOPS) return null;
  if (!parts.every(isIpLiteral)) return null;
  return parts;
}

/**
 * Resolves the address to attribute this request to.
 *
 * - `TRUSTED_PROXY_HOPS=0` (default): the socket peer, and nothing else. A
 *   direct client cannot influence its own address.
 * - `TRUSTED_PROXY_HOPS=N>0`: the forwarded chain is consulted **only** when the
 *   socket peer matches a configured `TRUSTED_PROXY_CIDRS` network. The client
 *   is then the entry `N` from the right (everything the client prepended is
 *   discarded). A short or malformed chain yields null rather than a guess.
 * - A declared proxy hop with an empty allowlist trusts nothing: the socket peer
 *   is used, so a misconfiguration cannot silently enable header trust.
 *
 * Returns null when no trustworthy address exists; callers must fail closed.
 */
export function resolveClientIp(c: Context): string | null {
  const socket = socketAddress(c);
  const hops = env.TRUSTED_PROXY_HOPS;

  const carriesForwarding =
    c.req.header('x-forwarded-for') !== undefined ||
    c.req.header('x-real-ip') !== undefined ||
    c.req.header('cf-connecting-ip') !== undefined;
  if (carriesForwarding) counters.forwardedSeen += 1;

  if (hops <= 0) {
    if (carriesForwarding) counters.forwardedIgnored += 1;
    return canonicalIp(socket);
  }
  // Not a proxy we declared → this is the direct client; never read the chain.
  if (!socket || !isTrustedPeer(socket)) {
    if (carriesForwarding) counters.forwardedIgnored += 1;
    return canonicalIp(socket);
  }

  const forwarded = parseForwardedFor(c.req.header('x-forwarded-for'));
  if (forwarded === null || forwarded.length < hops) {
    counters.chainRejected += 1;
    return null;
  }
  // Right-to-left: the rightmost entries were appended by our own proxies; the
  // client sits `hops` entries in from the right.
  return canonicalIp(forwarded[forwarded.length - hops] ?? null);
}

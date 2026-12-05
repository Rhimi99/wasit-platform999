import { describe, it, expect } from 'vitest';
import { Hono } from 'hono';
import { securityHeaders } from '../src/middleware/security-headers.js';
import { env, cookieSecure } from '../src/lib/env.js';

/**
 * Security headers (WCDC hardening).
 *
 * Database-free: the middleware only sets response headers, so a throwaway Hono
 * app exercises it directly.
 */

function app() {
  const a = new Hono();
  a.use('*', securityHeaders);
  a.get('/', (c) => c.text('ok'));
  return a;
}

async function headersFor(url = 'https://wasit.example/') {
  const res = await app().fetch(new Request(url));
  return { res, csp: res.headers.get('content-security-policy') ?? '' };
}

describe('security headers', () => {
  it('sets the baseline headers on every response', async () => {
    const { res } = await headersFor();
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('x-frame-options')).toBe('DENY');
    expect(res.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
    expect(res.headers.get('permissions-policy')).toContain('camera=()');
  });

  it('closes the CSP gaps a bare default-src leaves open', async () => {
    const { csp } = await headersFor();
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("form-action 'self'");
  });

  it('sends HSTS only where the cookie is Secure and the request is not local', async () => {
    const { res } = await headersFor();
    if (cookieSecure) {
      expect(res.headers.get('strict-transport-security')).toBe('max-age=31536000; includeSubDomains');
    } else {
      expect(res.headers.get('strict-transport-security')).toBeNull();
    }

    const local = await headersFor('http://localhost:3000/');
    expect(local.res.headers.get('strict-transport-security')).toBeNull();
  });

  it('widens nothing outside development', async () => {
    const { csp } = await headersFor();
    if (env.NODE_ENV !== 'development') {
      expect(csp).not.toContain('localhost');
      expect(csp).not.toContain('unsafe-eval');
    }
  });
});

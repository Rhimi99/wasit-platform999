/**
 * Boot-configuration probe for P0-02: imports the environment module (which
 * validates secrets for a deployed tier at module evaluation) and then runs the
 * rate-limit boot gate exactly as `src/index.ts` does, minus `serve()`.
 *
 * Running it in a child process proves the real behaviour — `process.exit(1)`
 * and its stderr — instead of simulating the guard inside the test runner.
 */
import '../../src/lib/env.js';
import { assertRateLimitConfigOrExit } from '../../src/lib/rate-limit/boot.js';

assertRateLimitConfigOrExit();

// eslint-disable-next-line no-console
console.log('BOOT_CONFIG_OK');

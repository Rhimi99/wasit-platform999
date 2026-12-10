/**
 * WASIT — Developer Agent Phase 1: guarded read-only repository access.
 *
 * Standalone prototype (zero dependencies, plain ESM) so it can be evaluated
 * without touching the project, its database or its packages.
 *
 * Design rule: the guard is the *only* path to the filesystem. There is no
 * "write" export at all — the module surface itself is the capability boundary,
 * so a caller cannot accidentally get more than reading.
 */

import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';

export const DEFAULT_MAX_BYTES = 64 * 1024;
export const DEFAULT_MAX_LINES = 400;
export const DEFAULT_RATE = { limit: 60, windowMs: 60_000 };
export const DEFAULT_MAX_RESULTS = 50;
export const DEFAULT_MAX_SCANNED_FILES = 2_000;

/** Directory or file names that are never readable, at any depth. */
export const DENY_SEGMENTS = new Set([
  '.git',
  '.hg',
  '.svn',
  'node_modules',
  'backups',
  'pgdata',
  'pgdata-rescue-copy',
  'test-results',
  'logs',
  '.ssh',
  '.gnupg',
  '.aws',
  '.kube',
  '.cache',
  'dist',
  'build',
  'coverage',
]);

/** File-name patterns that are never readable (secrets, keys, dumps, media blobs). */
export const DENY_FILE_PATTERNS = [
  /^\.env(\..*)?$/i,
  /\.pem$/i,
  /\.key$/i,
  /\.p12$/i,
  /\.pfx$/i,
  /\.jks$/i,
  /^id_(rsa|dsa|ecdsa|ed25519)(\.pub)?$/i,
  /^\.npmrc$/i,
  /^\.pypirc$/i,
  /^\.netrc$/i,
  /^credentials?$/i,
  /^secrets?\.(json|ya?ml|toml)$/i,
  /\.(dump|sql|sqlite|sqlite3|db)$/i,
  /\.(bundle|pack|idx)$/i,
  /\.(pcap|pcapng)$/i,
  /\.(png|jpe?g|gif|webp|ico|mp4|mov|mp3|wav|pdf|zip|gz|tar|7z|woff2?|ttf)$/i,
];

export class RepoAccessError extends Error {
  constructor(code, message, { path: relPath = null } = {}) {
    super(message);
    this.name = 'RepoAccessError';
    this.code = code;
    this.path = relPath;
  }
}

function sha256(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

function isInside(root, candidate) {
  const rel = path.relative(root, candidate);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function hasNul(buf) {
  const end = Math.min(buf.length, 8192);
  for (let i = 0; i < end; i += 1) if (buf[i] === 0) return true;
  return false;
}

/**
 * @param {object} options
 * @param {string[]} options.roots       Absolute, already-real paths the reader may serve.
 * @param {(entry: object) => void} [options.audit]  Sink for every decision (allow and deny).
 * @param {() => number} [options.clock]
 */
export function createRepoReader(options) {
  const roots = (options.roots ?? []).map((r) => path.resolve(r));
  if (roots.length === 0) throw new Error('createRepoReader requires at least one root');
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  const maxLines = options.maxLines ?? DEFAULT_MAX_LINES;
  const rate = options.rate ?? DEFAULT_RATE;
  const maxResults = options.maxResults ?? DEFAULT_MAX_RESULTS;
  const maxScannedFiles = options.maxScannedFiles ?? DEFAULT_MAX_SCANNED_FILES;
  const audit = options.audit ?? (() => {});
  const clock = options.clock ?? (() => Date.now());

  /** @type {number[]} */
  let hits = [];
  const counters = { reads: 0, denied: 0, bytes: 0 };

  function record(entry) {
    audit({ ts: new Date(clock()).toISOString(), ...entry });
  }

  function deny(code, message, relPath, extra = {}) {
    counters.denied += 1;
    record({ tool: 'repo.read', decision: 'deny', code, path: relPath, ...extra });
    throw new RepoAccessError(code, message, { path: relPath });
  }

  function checkRate() {
    const now = clock();
    hits = hits.filter((t) => now - t < rate.windowMs);
    if (hits.length >= rate.limit) {
      deny('RATE_LIMITED', `Read rate limit reached (${rate.limit} per ${rate.windowMs} ms)`, null);
    }
    hits.push(now);
  }

  function checkShape(input) {
    if (typeof input !== 'string' || input.trim() === '') {
      deny('INVALID_PATH', 'A non-empty relative path is required', null);
    }
    if (input.includes('\0')) deny('INVALID_PATH', 'NUL byte in path', input);
    if (path.isAbsolute(input) || /^[a-zA-Z]:[\\/]/.test(input)) {
      deny('ABSOLUTE_PATH', 'Absolute paths are not accepted', input);
    }
    const normalised = path.posix.normalize(input.replaceAll('\\', '/'));
    if (normalised === '..' || normalised.startsWith('../') || normalised.includes('/../')) {
      deny('PATH_TRAVERSAL', 'Path traversal is not allowed', input);
    }
    return normalised;
  }

  function checkDenyList(rel) {
    const segments = rel.split('/').filter(Boolean);
    for (const segment of segments) {
      if (DENY_SEGMENTS.has(segment.toLowerCase())) {
        deny('DENIED_PATH', `Path segment "${segment}" is not readable`, rel);
      }
    }
    const base = segments.at(-1) ?? '';
    for (const pattern of DENY_FILE_PATTERNS) {
      if (pattern.test(base)) deny('DENIED_FILE', `File "${base}" is not readable`, rel);
    }
  }

  async function resolveSafe(rel) {
    checkDenyList(rel);
    let found = null;
    for (const root of roots) {
      const candidate = path.resolve(root, rel);
      if (!isInside(root, candidate)) {
        deny('OUTSIDE_ROOT', 'Path escapes the allowed roots', rel);
      }
      try {
        const lst = await fs.lstat(candidate);
        if (lst.isSymbolicLink()) {
          deny('SYMLINK_DENIED', 'Symbolic links are not followed', rel);
        }
        found = { root, candidate };
        break;
      } catch (err) {
        if (err?.code !== 'ENOENT') throw err;
      }
    }
    if (!found) deny('NOT_FOUND', 'File not found in the allowed roots', rel);

    const real = await fs.realpath(found.candidate);
    if (!isInside(found.root, real)) deny('SYMLINK_ESCAPE', 'Resolved path escapes the allowed root', rel);
    return { ...found, real };
  }

  async function readFile(input, opts = {}) {
    const rel = checkShape(input);
    checkRate();
    const { real } = await resolveSafe(rel);

    const stat = await fs.stat(real);
    if (!stat.isFile()) deny('NOT_A_FILE', 'Only regular files can be read', rel);
    if (stat.size > maxBytes) {
      deny('FILE_TOO_LARGE', `File is ${stat.size} bytes; limit is ${maxBytes}`, rel, { size: stat.size });
    }

    const buf = await fs.readFile(real);
    if (hasNul(buf)) deny('BINARY_FILE', 'Binary content is not readable', rel);

    const all = buf.toString('utf8').split('\n');
    const offset = Math.max(0, Number(opts.offset ?? 0));
    const limit = Math.min(maxLines, Math.max(1, Number(opts.limit ?? maxLines)));
    const slice = all.slice(offset, offset + limit);
    const truncated = offset + limit < all.length;

    counters.reads += 1;
    counters.bytes += buf.length;
    const digest = sha256(buf);
    record({
      tool: 'repo.read',
      decision: 'allow',
      path: rel,
      bytes: buf.length,
      lines: slice.length,
      totalLines: all.length,
      truncated,
      sha256: digest,
    });

    return {
      path: rel,
      content: slice.join('\n'),
      lines: slice.length,
      totalLines: all.length,
      offset,
      truncated,
      bytes: buf.length,
      sha256: digest,
    };
  }

  async function listDir(input = '.') {
    const rel = input === '.' ? '.' : checkShape(input);
    checkRate();
    const target = rel === '.' ? roots[0] : (await resolveSafe(rel)).real;
    const entries = await fs.readdir(target, { withFileTypes: true });
    const visible = entries
      .filter((e) => !DENY_SEGMENTS.has(e.name.toLowerCase()))
      .filter((e) => !DENY_FILE_PATTERNS.some((p) => p.test(e.name)))
      .map((e) => ({ name: e.name, type: e.isDirectory() ? 'dir' : e.isSymbolicLink() ? 'symlink' : 'file' }))
      .sort((a, b) => a.name.localeCompare(b.name));
    record({ tool: 'repo.list', decision: 'allow', path: rel, count: visible.length });
    return visible;
  }

  async function search(pattern, opts = {}) {
    const source = typeof pattern === 'string' ? pattern : String(pattern);
    const re = new RegExp(source, opts.flags ?? 'i');
    const glob = opts.glob ? new RegExp(opts.glob) : null;
    const limit = Math.min(maxResults, opts.maxResults ?? maxResults);
    checkRate();

    const results = [];
    let scanned = 0;
    const walk = async (dir, depth) => {
      if (results.length >= limit || scanned >= maxScannedFiles || depth > (opts.maxDepth ?? 8)) return;
      let entries;
      try {
        entries = await fs.readdir(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        if (results.length >= limit || scanned >= maxScannedFiles) return;
        const name = entry.name;
        const full = path.join(dir, name);
        if (DENY_SEGMENTS.has(name.toLowerCase())) continue;
        if (entry.isSymbolicLink()) continue;
        if (entry.isDirectory()) {
          await walk(full, depth + 1);
          continue;
        }
        if (!entry.isFile()) continue;
        if (DENY_FILE_PATTERNS.some((p) => p.test(name))) continue;
        const rel = path.relative(roots[0], full).split(path.sep).join('/');
        if (glob && !glob.test(rel)) continue;
        scanned += 1;
        let buf;
        try {
          const st = await fs.stat(full);
          if (st.size > maxBytes) continue;
          buf = await fs.readFile(full);
        } catch {
          continue;
        }
        if (hasNul(buf)) continue;
        const lines = buf.toString('utf8').split('\n');
        for (let i = 0; i < lines.length && results.length < limit; i += 1) {
          if (re.test(lines[i])) {
            results.push({ path: rel, line: i + 1, text: lines[i].trim().slice(0, 240) });
          }
        }
      }
    };
    await walk(roots[0], 0);
    record({ tool: 'repo.search', decision: 'allow', pattern: source, results: results.length, scanned });
    return { results, scanned, truncated: results.length >= limit };
  }

  return {
    readFile,
    listDir,
    search,
    stats: () => ({ ...counters, roots: [...roots], maxBytes, maxLines, rate }),
  };
}

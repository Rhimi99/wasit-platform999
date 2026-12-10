/**
 * Adversarial tests for the guarded reader.
 * Run: node --test prototype/
 */

import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRepoReader, RepoAccessError } from './repo-reader.mjs';

let dir;
let reader;
const auditLog = [];

before(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'wasit-reader-'));
  await fs.mkdir(path.join(dir, 'src'), { recursive: true });
  await fs.mkdir(path.join(dir, '.git'), { recursive: true });
  await fs.mkdir(path.join(dir, 'backups'), { recursive: true });
  await fs.mkdir(path.join(dir, 'node_modules', 'pkg'), { recursive: true });
  await fs.writeFile(path.join(dir, 'src', 'ok.mjs'), 'export const answer = 42;\n// second line\n');
  await fs.writeFile(path.join(dir, '.env'), 'JWT_SECRET=super-secret-value\n');
  await fs.writeFile(path.join(dir, '.env.local'), 'DB_PASSWORD=another-secret\n');
  await fs.writeFile(path.join(dir, '.git', 'config'), '[remote "origin"] url = https://user:token@github.com/x/y.git\n');
  await fs.writeFile(path.join(dir, 'backups', 'wasit_dev.dump'), 'PGDMP-binary-ish');
  await fs.writeFile(path.join(dir, 'server.key'), '-----BEGIN PRIVATE KEY-----');
  await fs.writeFile(path.join(dir, 'cert.pem'), '-----BEGIN CERTIFICATE-----');
  await fs.writeFile(path.join(dir, 'id_rsa'), 'ssh-rsa AAAA');
  await fs.writeFile(path.join(dir, 'node_modules', 'pkg', 'index.js'), 'module.exports = 1;');
  await fs.writeFile(path.join(dir, 'big.txt'), 'x'.repeat(70 * 1024));
  await fs.writeFile(path.join(dir, 'many.txt'), Array.from({ length: 900 }, (_, i) => `line ${i + 1}`).join('\n'));
  await fs.writeFile(path.join(dir, 'binary.bin'), Buffer.from([1, 2, 0, 4, 5]));
  await fs.writeFile(path.join(dir, 'src', 'searchable.mjs'), 'const token = "abc";\nconst other = 1;\n');
  await fs.symlink('/etc', path.join(dir, 'link-out'));
  reader = createRepoReader({ roots: [dir], maxBytes: 64 * 1024, maxLines: 400, audit: (e) => auditLog.push(e) });
});

after(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

const codeOf = async (fn) => {
  try {
    await fn();
    return 'NO_ERROR';
  } catch (err) {
    assert.ok(err instanceof RepoAccessError, `expected RepoAccessError, got ${err?.name}: ${err?.message}`);
    return err.code;
  }
};

describe('allowed reads', () => {
  test('reads a normal source file with line metadata', async () => {
    const out = await reader.readFile('src/ok.mjs');
    assert.equal(out.path, 'src/ok.mjs');
    assert.match(out.content, /answer = 42/);
    assert.equal(out.totalLines, 3);
    assert.equal(out.bytes > 0, true);
    assert.match(out.sha256, /^[0-9a-f]{64}$/);
  });

  test('supports offset/limit windows', async () => {
    const out = await reader.readFile('src/ok.mjs', { offset: 1, limit: 1 });
    assert.equal(out.content, '// second line');
    assert.equal(out.truncated, true);
  });
});

describe('path attacks', () => {
  test('rejects ../ traversal', async () => {
    assert.equal(await codeOf(() => reader.readFile('../../etc/passwd')), 'PATH_TRAVERSAL');
  });
  test('rejects traversal after a valid prefix', async () => {
    assert.equal(await codeOf(() => reader.readFile('src/../../etc/passwd')), 'PATH_TRAVERSAL');
  });
  test('rejects absolute paths', async () => {
    assert.equal(await codeOf(() => reader.readFile('/etc/passwd')), 'ABSOLUTE_PATH');
  });
  test('rejects windows drive paths', async () => {
    assert.equal(await codeOf(() => reader.readFile('C:\\Windows\\win.ini')), 'ABSOLUTE_PATH');
  });
  test('rejects NUL bytes', async () => {
    assert.equal(await codeOf(() => reader.readFile('src/ok.mjs\0.png')), 'INVALID_PATH');
  });
  test('rejects a symlink itself', async () => {
    assert.equal(await codeOf(() => reader.readFile('link-out')), 'SYMLINK_DENIED');
  });
  test('rejects escape through a symlinked directory', async () => {
    assert.equal(await codeOf(() => reader.readFile('link-out/hostname')), 'SYMLINK_ESCAPE');
  });
  test('does not leak absolute paths in errors', async () => {
    try {
      await reader.readFile('../../etc/passwd');
      assert.fail('should throw');
    } catch (err) {
      assert.equal(err.message.includes(dir), false);
      assert.equal(err.message.includes('/etc'), false);
    }
  });
});

describe('denied files and directories', () => {
  for (const p of ['.env', '.env.local', '.git/config', 'backups/wasit_dev.dump', 'server.key', 'cert.pem', 'id_rsa', 'node_modules/pkg/index.js']) {
    test(`denies ${p}`, async () => {
      const code = await codeOf(() => reader.readFile(p));
      assert.ok(['DENIED_PATH', 'DENIED_FILE'].includes(code), `unexpected code ${code} for ${p}`);
    });
  }
});

describe('limits', () => {
  test('rejects a file above maxBytes', async () => {
    assert.equal(await codeOf(() => reader.readFile('big.txt')), 'FILE_TOO_LARGE');
  });
  test('truncates at maxLines', async () => {
    const out = await reader.readFile('many.txt');
    assert.equal(out.lines, 400);
    assert.equal(out.totalLines, 900);
    assert.equal(out.truncated, true);
  });
  test('rejects binary content', async () => {
    assert.equal(await codeOf(() => reader.readFile('binary.bin')), 'BINARY_FILE');
  });
  test('enforces a read rate limit', async () => {
    const limited = createRepoReader({ roots: [dir], rate: { limit: 3, windowMs: 60_000 }, clock: () => 1_000 });
    await limited.readFile('src/ok.mjs');
    await limited.readFile('src/ok.mjs');
    await limited.readFile('src/ok.mjs');
    assert.equal(await codeOf(() => limited.readFile('src/ok.mjs')), 'RATE_LIMITED');
  });
});

describe('discovery tools', () => {
  test('listDir hides denied entries', async () => {
    const names = (await reader.listDir('.')).map((e) => e.name);
    assert.ok(names.includes('src'));
    for (const hidden of ['.env', '.git', 'backups', 'node_modules', 'server.key', 'cert.pem', 'id_rsa']) {
      assert.equal(names.includes(hidden), false, `${hidden} must be hidden`);
    }
  });
  test('search skips denied paths and returns file:line', async () => {
    const { results } = await reader.search('token');
    assert.ok(results.some((r) => r.path === 'src/searchable.mjs' && r.line === 1));
    assert.equal(results.some((r) => r.path.startsWith('.git') || r.path.startsWith('backups')), false);
  });
});

describe('audit and capability surface', () => {
  test('records allow and deny decisions with no file content', async () => {
    auditLog.length = 0;
    await reader.readFile('src/ok.mjs');
    await codeOf(() => reader.readFile('.env'));
    const allow = auditLog.find((e) => e.decision === 'allow');
    const deny = auditLog.find((e) => e.decision === 'deny');
    assert.ok(allow && allow.sha256 && allow.bytes > 0);
    assert.ok(deny && deny.code === 'DENIED_FILE' && deny.path === '.env');
    const serialised = JSON.stringify(auditLog);
    assert.equal(serialised.includes('super-secret-value'), false, 'audit must never contain file content');
    assert.equal(serialised.includes('JWT_SECRET'), false, 'audit must never contain secret values');
  });

  test('exposes no write/delete/rename capability', async () => {
    const keys = Object.keys(reader).sort();
    assert.deepEqual(keys, ['listDir', 'readFile', 'search', 'stats']);
  });
});

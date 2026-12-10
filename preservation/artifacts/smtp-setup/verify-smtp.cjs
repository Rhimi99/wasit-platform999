#!/usr/bin/env node
/**
 * Verify the Gmail SMTP configuration WITHOUT sending any message.
 *
 * Uses the same nodemailer configuration the server builds in
 * src/lib/mail/smtp.ts (host/port/secure/auth) and calls transporter.verify(),
 * which only opens the connection, negotiates STARTTLS, authenticates and quits.
 *
 *   node /workspace/smtp-setup/verify-smtp.cjs
 */
const fs = require('fs');
const path = require('path');

const SERVER = '/workspace/project/wasit-platform999/packages/server';
const ENV_FILE = process.env.ENV_FILE || path.join(SERVER, '.env');

const { createRequire } = require('module');
const serverRequire = createRequire(path.join(SERVER, 'package.json'));
const dotenv = serverRequire('dotenv');
const nodemailer = serverRequire('nodemailer');

if (fs.existsSync(ENV_FILE)) dotenv.config({ path: ENV_FILE, override: false });

const host = process.env.SMTP_HOST || '';
const port = Number(process.env.SMTP_PORT || 587);
const secure = String(process.env.SMTP_SECURE || 'false') === 'true';
const user = process.env.SMTP_USER || '';
const pass = process.env.SMTP_PASSWORD || process.env.SMTP_APP_PASSWORD || '';

if (!host) {
  console.error('FAIL: SMTP_HOST is empty');
  process.exit(2);
}
if (!user || !pass) {
  console.error('FAIL: SMTP_USER / SMTP_PASSWORD not configured yet (nothing was sent)');
  process.exit(2);
}

const redact = (s) => String(s).replace(/(?<=.{2}).(?=.*@)/g, '•');
console.log(`target: ${host}:${port} secure=${secure} user=${redact(user)}`);

const transport = nodemailer.createTransport({
  host,
  port,
  secure,
  auth: { user, pass },
  logger: false,
  debug: false,
  connectionTimeout: 20000,
  greetingTimeout: 20000,
  socketTimeout: 20000,
  tls: { minVersion: 'TLSv1.2' },
});

const started = Date.now();
transport
  .verify()
  .then(() => {
    console.log(`VERIFY: OK (${Date.now() - started} ms) — STARTTLS + auth accepted, no message sent`);
    process.exit(0);
  })
  .catch((err) => {
    console.error(`VERIFY: FAIL after ${Date.now() - started} ms — ${err.code || ''} ${err.response || err.message}`);
    process.exit(1);
  });

import { env } from '../env';
import type { DB } from '../../db/client';
import { writeAudit } from '../audit';
import { resolveSmsTransport } from './resolve';
import type { SmsMessage } from './port';
import { maskPhone } from './log';

/**
 * Sends a transactional SMS and records the attempt in the audit log.
 *
 * Delivery failures are logged and audited but never thrown: a transient
 * gateway outage must not fail a verification request that has already been
 * persisted, otherwise the user is locked out with no recourse. The audit row
 * is the durable signal that a message needs to be re-sent.
 *
 * The message body (which contains the one-time code) is never written to the
 * audit trail — only the masked destination — so verification codes do not
 * accumulate in the audit log.
 */
export async function sendSms(db: DB, message: SmsMessage): Promise<void> {
  const transport = resolveSmsTransport();
  try {
    await transport.send(message);
    await writeAudit(
      db,
      { actorId: null, actorType: 'SYSTEM' },
      {
        action: 'SMS.SENT',
        entityType: 'SMS',
        after: { to: maskPhone(message.to) },
        metadata: { transport: transport.id, environment: env.NODE_ENV },
      },
    );
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error(`[sms] delivery failed via ${transport.id}:`, (err as Error).message);
    await writeAudit(
      db,
      { actorId: null, actorType: 'SYSTEM' },
      {
        action: 'SMS.FAILED',
        entityType: 'SMS',
        after: { to: maskPhone(message.to) },
        metadata: { transport: transport.id, error: (err as Error).message },
      },
    );
  }
}
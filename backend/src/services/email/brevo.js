import { createMailpitSender } from './mailpit.js';

const endpoint = 'https://api.brevo.com/v3/smtp/email';
const address = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;

function validAddress(value) {
  return typeof value === 'string' && address.test(value);
}

// Keep development mailbox handling in the caller. No credentials are needed
// unless the deployment explicitly opts in to real delivery.
export function createEmailSender(sendLocal, env = process.env, request = globalThis.fetch) {
  const provider = env.EMAIL_PROVIDER?.trim() || 'local';
  if (provider === 'local') return sendLocal;
  if (provider === 'mailpit') return createMailpitSender(env, request);
  if (provider !== 'brevo') throw new Error('Unknown EMAIL_PROVIDER');

  const staging = env.APP_ENV === 'staging';
  if ((!staging && env.APP_ENV !== 'production') || env.NODE_ENV !== 'production') {
    throw new Error('Brevo requires a staging or production deployment with NODE_ENV=production');
  }

  const key = env.BREVO_API_KEY?.trim();
  const email = env.EMAIL_FROM_ADDRESS?.trim();
  const name = env.EMAIL_FROM_NAME?.trim() || 'Orvexa';
  if (!key || /\s/.test(key) || !validAddress(email) || /[\r\n]/.test(name)) {
    throw new Error('Check BREVO_API_KEY, EMAIL_FROM_ADDRESS and EMAIL_FROM_NAME');
  }

  const allowed = new Set((env.EMAIL_STAGING_RECIPIENTS || '')
    .split(',').map(item => item.trim().toLowerCase()).filter(Boolean));
  if (staging && (!allowed.size || ![...allowed].every(validAddress))) {
    throw new Error('Set EMAIL_STAGING_RECIPIENTS to approved test addresses');
  }

  return async ({ to, subject, text }) => {
    if (!validAddress(to) || typeof subject !== 'string' || !subject.trim() ||
        /[\r\n]/.test(subject) || typeof text !== 'string' || !text.trim()) {
      throw new Error('Invalid transactional email');
    }
    if (staging && !allowed.has(to.toLowerCase())) {
      return { sent: false, reason: 'Recipient excluded by staging policy' };
    }

    // Never log request bodies, tokens, provider responses or raw fetch errors.
    // Retrying an ambiguous timeout could send a duplicate recovery message.
    let status;
    try {
      const response = await request(endpoint, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(5000),
        headers: { 'api-key': key, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          sender: { name, email },
          to: [{ email: to }],
          subject,
          textContent: text,
        }),
      });
      status = response.status;
      if (status === 201) {
        const { messageId } = await response.json();
        if (typeof messageId === 'string' && messageId.trim()) {
          return { sent: true, messageId };
        }
      } else {
        await response.body?.cancel();
      }
    } catch {
      // Only the HTTP status is safe to surface.
    }
    const reason = status ? 'HTTP ' + status : 'network error or timeout';
    console.error('Brevo email delivery failed:', reason);
    throw new Error('Brevo email delivery failed (' + reason + ')');
  };
}

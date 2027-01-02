import { mkdir, appendFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

// Local email testing is permitted only in development.
const isLocalDevelopment =
  process.env.NODE_ENV === 'development' &&
  process.env.APP_ENV === 'development' &&
  !process.env.RENDER;

const mailboxPath = resolve(
  process.env.EMAIL_TEST_MAILBOX_PATH ||
  '.local-mailbox/test-emails.jsonl'
);

/**
 * Save an email to the local test mailbox.
 * No real email provider or external network is used.
 */
export const sendEmail = async ({ to, subject, text }) => {
  if (!isLocalDevelopment) {
    return { sent: false, reason: 'Local email testing is disabled.' };
  }

  if (
    typeof to !== 'string' ||
    typeof subject !== 'string' ||
    typeof text !== 'string' ||
    !to.trim() ||
    !subject.trim() ||
    !text.trim()
  ) {
    throw new Error('Invalid local email message.');
  }

  const message = {
    to: to.trim(),
    subject: subject.trim(),
    text,
    sentAt: new Date().toISOString(),
  };

  await mkdir(dirname(mailboxPath), {
    recursive: true,
    mode: 0o700,
  });

  await appendFile(
    mailboxPath,
    JSON.stringify(message) + '\n',
    { encoding: 'utf8', mode: 0o600 }
  );

  return { sent: true };
};
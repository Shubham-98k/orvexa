// The API and inbox share one loopback port. Never forward auth links to a redirect.
export function createMailpitSender(env, request) {
  if (env.NODE_ENV !== 'development' || env.APP_ENV !== 'development' || env.RENDER) {
    throw new Error('Mailpit is only available in local development');
  }

  return async ({ to, subject, text }) => {
    const response = await request('http://127.0.0.1:8025/api/v1/send', {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(3000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        From: { Name: 'Orvexa', Email: 'noreply@orvexa.test' },
        To: [{ Email: to }],
        Subject: subject,
        Text: text,
      }),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error('Mailpit rejected the message (HTTP ' + response.status + ')');
    }
    const { ID } = await response.json();
    if (!ID) throw new Error('Missing Mailpit message ID');
    return { sent: true, messageId: ID };
  };
}

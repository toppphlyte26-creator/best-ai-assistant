import nodemailer from 'nodemailer';

export const emailProvider = () => process.env.EMAIL_PROVIDER || 'brevo';
export function emailConfigured() {
  const names = emailProvider() === 'yahoo'
    ? ['YAHOO_SMTP_USER', 'YAHOO_SMTP_APP_PASSWORD']
    : emailProvider() === 'brevo' ? ['BREVO_API_KEY', 'EMAIL_FROM'] : [];
  return names.length > 0 && names.every(name => !!process.env[name]);
}

// Yahoo must send as the authenticated mailbox, never an unverified custom domain.
// SMTP does not promise idempotency: do not automatically retry ambiguous sends.
export async function sendYahooNotification({ to, subject, text, leadId }) {
  if (emailProvider() !== 'yahoo' || !emailConfigured()) throw new Error('Email setup incomplete.');
  const user = process.env.YAHOO_SMTP_USER;
  const transport = nodemailer.createTransport({
    host: 'smtp.mail.yahoo.com', port: 465, secure: true,
    auth: { user, pass: process.env.YAHOO_SMTP_APP_PASSWORD },
    connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000,
    dnsTimeout: 10000, logger: false, debug: false,
    disableFileAccess: true, disableUrlAccess: true
  });
  try {
    const result = await transport.sendMail({
      from: { name: 'BEST AI HELPER', address: user }, to: [{ address: to }],
      subject, text,
      // A stable Message-ID assists investigation; it is NOT deduplication.
      messageId: `<lead-${leadId}@${user.split('@').pop()}>`,
      signal: AbortSignal.timeout(20000)
    });
    if (!result.accepted?.some(address => String(address).toLowerCase() === to.toLowerCase())
      || result.rejected?.length) throw new Error('Email not accepted.');
  } finally {
    transport.close();
  }
}

// Use only allowlisted library error codes, never provider text or recipient data.
export function yahooFailureMessage(error) {
  const category = {
    EAUTH: 'Yahoo SMTP authentication was rejected. Check the mailbox username and Yahoo app password, not the normal login password.',
    ETIMEDOUT: 'Yahoo SMTP connection timed out. This does not establish a bad password; check provider availability and network access.',
    ECONNECTION: 'Yahoo SMTP connection could not be established. Check provider availability and network access.',
    ESOCKET: 'Yahoo SMTP connection could not be established. Check TLS/network availability; do not disable certificate verification.',
    EENVELOPE: 'Yahoo SMTP sender or recipient was rejected. Check mailbox sending restrictions and the verified recipient.'
  };
  const code = typeof error?.code === 'string' ? error.code : '';
  const guidance = Object.hasOwn(category, code) ? category[code]
    : 'Yahoo did not confirm acceptance. Check the mailbox app password and sending restrictions.';
  return guidance + ' Delivery may be ambiguous; check your inbox before retrying.';
}

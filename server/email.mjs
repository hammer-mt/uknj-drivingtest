import { config } from '../site.config.mjs';

export const emailReady = () => Boolean(config.resendKey && config.emailFrom);

export async function sendEmail({ to, subject, text }) {
  if (!emailReady()) return false;
  const res = await fetch(`${config.resendApiBase}/emails`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.resendKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: config.emailFrom, to: [to], subject, text, ...(config.supportEmail ? { reply_to: config.supportEmail } : {}) }),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`email send failed: ${res.status}`);
  return true;
}

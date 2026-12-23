/* A small email sender with a swappable provider. For now the console 
provider prints the email in the terminal in development, keeps it 
in memory during tests, or logs only a safe warning without the 
content in production. It also builds the two emails: confirm your 
address (24 hours) and reset your password (60 minutes, single use). */

import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';

// ---------- The shape of an email, and of anything that can send one ----------

// One plain-text email.
export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
}

// An "email provider" is anything that knows how to deliver an email (for example a company
// like SendGrid or Resend). Every provider has the same single function, so we can swap the
// provider later without touching the rest of the code.
export interface EmailProvider {
  send(message: EmailMessage): Promise<void>;
}

// ---------- The provider we use for now: the "console" provider ----------

// Emails sent while running the automatic tests are kept here, so a test can read the link.
const testOutbox: EmailMessage[] = [];
export const getTestOutbox = (): readonly EmailMessage[] => testOutbox;
export const clearTestOutbox = (): void => {
  testOutbox.length = 0;
};

// Does not send anything over the internet. What it does depends on where we run:
// tests       : keeps the email in memory (testOutbox) and prints nothing
// development : prints the whole email in the terminal, so you can click the link yourself
// production  : prints only a warning WITHOUT the email, because the links inside an email are
//               secret keys and must never end up in log files
class ConsoleEmailProvider implements EmailProvider {
  async send(message: EmailMessage): Promise<void> {
    if (env.NODE_ENV === 'test') {
      testOutbox.push(message);
      return;
    }
    if (env.isProd) {
      logger.warn('An email was not sent because no email provider is set up yet.');
      return;
    }
    logger.info(
      `DEV EMAIL (not really sent)\nTo: ${message.to}\nSubject: ${message.subject}\n\n${message.text}`,
    );
  }
}

let provider: EmailProvider = new ConsoleEmailProvider();

// Lets us plug in a real provider later (and lets tests plug in a fake one).
export function setEmailProvider(next: EmailProvider): void {
  provider = next;
}

// Sends an email. It NEVER throws: if the provider fails we log the problem (without the email
// itself) and carry on, because a broken email service must not break sign-up or password reset.
// Returns true when the provider accepted the message.
export async function sendEmail(message: EmailMessage): Promise<boolean> {
  try {
    await provider.send(message);
    return true;
  } catch (err) {
    logger.error({ err }, 'Sending an email failed');
    return false;
  }
}

// ---------- The emails themselves ----------

const PRODUCT_NAME = 'Review Defender';

// The address of our website, used to build the links inside emails.
// The first address in CORS_ORIGINS is the website.
const webBaseUrl = (): string => env.corsOrigins[0] ?? 'http://localhost:3000';

interface Recipient {
  name: string;
  email: string;
}

// "Please confirm your email address", sent after sign-up.
export function sendVerificationEmail(
  to: Recipient,
  token: string,
  validForHours = 24,
): Promise<boolean> {
  const link = `${webBaseUrl()}/verify-email?token=${encodeURIComponent(token)}`;
  return sendEmail({
    to: to.email,
    subject: `Confirm your email address for ${PRODUCT_NAME}`,
    text: [
      `Hi ${to.name},`,
      '',
      `Welcome to ${PRODUCT_NAME}. Please confirm your email address by opening this link:`,
      '',
      link,
      '',
      `The link works for ${validForHours} hours. If you did not create an account, you can ignore this message.`,
    ].join('\n'),
  });
}

// "Reset your password", sent when someone says they forgot it.
export function sendPasswordResetEmail(
  to: Recipient,
  token: string,
  validForMinutes = 60,
): Promise<boolean> {
  const link = `${webBaseUrl()}/reset-password?token=${encodeURIComponent(token)}`;
  return sendEmail({
    to: to.email,
    subject: `Reset your ${PRODUCT_NAME} password`,
    text: [
      `Hi ${to.name},`,
      '',
      'We received a request to reset your password. Open this link to choose a new one:',
      '',
      link,
      '',
      `The link works for ${validForMinutes} minutes and can be used only once.`,
      'If you did not ask for this, ignore this message. Your password stays the same.',
    ].join('\n'),
  });
}

// "You have been invited", sent to the person an owner wants to add to the team.
// We do not know the invited person's name yet, so the greeting is just "Hi,".
export function sendInvitationEmail(
  to: { email: string },
  inviterName: string,
  organizationName: string,
  token: string,
  validForDays = 7,
): Promise<boolean> {
  const link = `${webBaseUrl()}/accept-invite?token=${encodeURIComponent(token)}`;

  return sendEmail({
    to: to.email,
    subject: `Invitation to join ${organizationName} on ${PRODUCT_NAME}`,
    text: [
      'Hi,',
      '',
      `${inviterName} has invited you to join ${organizationName} on ${PRODUCT_NAME}.`,
      '',
      'Open this link to accept the invitation and choose your password:',
      '',
      link,
      '',
      `The invitation works for ${validForDays} days and can be used only once.`,
      'If you were not expecting it, you can ignore this message.',
    ].join('\n'),
  });
}

/**
 * Sends one test email through the same path the app uses (lib/email/mailer.ts)
 * and prints the outcome. It writes one row to email_log in whichever
 * Supabase project .env.local points at.
 *
 *   npm run email:test -- you@example.com
 */
import { initEnv } from "./lib/load-env";

initEnv([
  "NEXT_PUBLIC_SUPABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
  "RESEND_API_KEY",
  "EMAIL_FROM",
]);

async function main() {
  const to = process.argv[2];
  if (!to) {
    console.error("Usage: npm run email:test -- you@example.com");
    process.exit(1);
  }
  // Imported after the environment is loaded.
  const { sendMail } = await import("../lib/email/mailer");
  const result = await sendMail("test", { email: to }, { from: process.env.EMAIL_FROM ?? "" });
  console.log(result);
  process.exit(result.ok ? 0 : 1);
}

void main();

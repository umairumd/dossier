/**
 * Sends one test email through the same path the app uses (lib/email/send.ts)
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
  const { sendEmail } = await import("../lib/email/send");
  const siteUrl = process.env.SITE_URL || process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
  const result = await sendEmail({
    to,
    type: "test",
    priority: "essential",
    subject: "Dossier email is working",
    content: {
      preview: "A test message from your Dossier setup.",
      heading: "Email is connected",
      paragraphs: [
        "This is a test message from Dossier. If you can read it, the sending domain and the API key are set up correctly.",
        `It was sent from ${process.env.EMAIL_FROM}.`,
      ],
      button: { label: "Open Dossier", url: siteUrl },
    },
  });
  console.log(result);
  process.exit(result.ok ? 0 : 1);
}

void main();

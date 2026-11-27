import { getSiteUrl } from "../helpers/site-url";
import { createAdminClient } from "../supabase/admin";
import { composeEmail, type EmailData, type EmailType, type MailRecipient } from "./catalog";
import { sendEmails, type SendEmailResult } from "./send";

// How the app sends an email: name one from the catalog, say who it is for,
// give it its data. Server only (not a "use server" file).
//
//   after(() => sendMail("invite", { email, name, profileId }, { link, inviter, days }, { organizationId }));
//
// Neither function throws.

type AdminClient = ReturnType<typeof createAdminClient>;

export interface MailOptions {
  organizationId?: string | null;
  /** Pass it when you already have it, to save a lookup. */
  organizationName?: string | null;
}

async function organizationNameFor(admin: AdminClient, options: MailOptions): Promise<string | null> {
  if (options.organizationName !== undefined) return options.organizationName?.trim() || null;
  if (!options.organizationId) return null;
  const { data } = await admin.from("organizations").select("name").eq("id", options.organizationId).maybeSingle();
  return (data?.name as string | undefined)?.trim() || null;
}

/** Sends one catalog email to one person. */
export async function sendMail<T extends EmailType>(
  type: T,
  recipient: MailRecipient,
  data: EmailData<T>,
  options: MailOptions = {},
): Promise<SendEmailResult> {
  try {
    const organizationName = await organizationNameFor(createAdminClient(), options);
    const [result] = await sendEmails([
      composeEmail(type, recipient, data, {
        site: getSiteUrl(),
        organizationId: options.organizationId,
        organizationName,
      }),
    ]);
    return result;
  } catch (error) {
    console.error(`[email] Could not send "${type}":`, error);
    return { ok: false, status: "failed", error: "Unexpected error." };
  }
}

export interface PersonToMail {
  id: string;
  full_name: string | null;
}

export interface MailToPeopleResult {
  sent: number;
  /** Already sent before, over the day's cap, or no address on file. */
  skipped: number;
  failed: number;
}

/** Above this, nobody is emailed: one post must not spend the whole day's allowance. */
export const DEFAULT_MAX_RECIPIENTS = 40;

/** Looks up everyone's address in one query. */
async function emailsFor(admin: AdminClient, ids: string[]): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  const { data, error } = await admin.rpc("account_emails", { p_ids: ids });
  if (!error) {
    for (const row of (data ?? []) as { id: string; email: string | null }[]) {
      if (row.email) found.set(row.id, row.email);
    }
    return found;
  }
  // Before the account_lookups migration is run the function doesn't exist: resolve
  // each profile's account and ask one at a time.
  const { data: profiles } = await admin.from("profiles").select("id, user_id").in("id", ids);
  await Promise.all(
    ((profiles ?? []) as { id: string; user_id: string | null }[]).map(async (profile) => {
      if (!profile.user_id) return;
      const { data: account } = await admin.auth.admin.getUserById(profile.user_id);
      if (account?.user?.email) found.set(profile.id, account.user.email);
    }),
  );
  return found;
}

/**
 * Sends the same catalog email to several people in one go. `data` can be a
 * function when each person's email differs.
 */
export async function sendMailToPeople<T extends EmailType>(
  type: T,
  people: PersonToMail[],
  data: EmailData<T> | ((person: PersonToMail) => EmailData<T>),
  options: MailOptions & { maxRecipients?: number } = {},
): Promise<MailToPeopleResult> {
  const outcome: MailToPeopleResult = { sent: 0, skipped: 0, failed: 0 };
  const unique = [...new Map(people.map((person) => [person.id, person])).values()];
  if (unique.length === 0) return outcome;
  if (unique.length > (options.maxRecipients ?? DEFAULT_MAX_RECIPIENTS)) {
    return { ...outcome, skipped: unique.length };
  }

  try {
    const admin = createAdminClient();
    const [organizationName, emails] = await Promise.all([
      organizationNameFor(admin, options),
      emailsFor(admin, unique.map((person) => person.id)),
    ]);
    const site = getSiteUrl();
    const reachable = unique.filter((person) => emails.has(person.id));
    outcome.skipped += unique.length - reachable.length;

    const results = await sendEmails(
      reachable.map((person) =>
        composeEmail(
          type,
          { email: emails.get(person.id) as string, name: person.full_name, profileId: person.id },
          typeof data === "function" ? (data as (person: PersonToMail) => EmailData<T>)(person) : data,
          { site, organizationId: options.organizationId, organizationName },
        ),
      ),
    );
    for (const result of results) {
      if (result.status === "sent") outcome.sent += 1;
      else if (result.status === "failed" || result.status === "invalid") outcome.failed += 1;
      else outcome.skipped += 1;
    }
  } catch (error) {
    console.error(`[email] Could not send "${type}" to a group:`, error);
  }
  return outcome;
}

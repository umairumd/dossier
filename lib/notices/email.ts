import { firstName as firstNameOf } from "@/lib/helpers/text";
import { sendEmail } from "@/lib/email/send";
import { getSiteUrl } from "@/lib/helpers/site-url";
import type { createAdminClient } from "@/lib/supabase/admin";

// Email for a notice that needs acknowledging. Server only (not a "use
// server" file): the caller has already checked who may post and to whom.
//
// Only notices that ask for "I understand" are emailed, to stay inside the
// free email allowance: everything else shows in the app. Each person gets a
// notice at most once (dedupeKey), and these are "normal" priority, so on a
// day that has hit the cap they are skipped while invitations still go out.

type AdminClient = ReturnType<typeof createAdminClient>;

/** Above this, nobody is emailed: a company-wide post would spend the day's allowance. */
const MAX_RECIPIENTS = 40;

export async function emailNoticeRecipients(
  admin: AdminClient,
  params: {
    noticeId: string;
    kind: "announcement" | "personal";
    title: string;
    authorName: string;
    organizationId: string;
    recipients: { id: string; full_name: string | null }[];
  },
): Promise<void> {
  const { recipients } = params;
  if (recipients.length === 0 || recipients.length > MAX_RECIPIENTS) return;

  const { data: organization } = await admin
    .from("organizations")
    .select("name")
    .eq("id", params.organizationId)
    .maybeSingle();
  const organizationName = (organization?.name as string | undefined)?.trim() || undefined;
  const site = getSiteUrl().replace(/\/$/, "");
  const url = `${site}/announcements#notice-${params.noticeId}`;
  const personal = params.kind === "personal";

  await Promise.all(
    recipients.map(async (person) => {
      try {
        const { data } = await admin.auth.admin.getUserById(person.id);
        const email = data?.user?.email;
        if (!email) return;
        await sendEmail({
          to: email,
          type: "notice_ack",
          priority: "normal",
          organizationId: params.organizationId,
          profileId: person.id,
          dedupeKey: `notice_ack:${params.noticeId}:${person.id}`,
          subject: personal
            ? `${params.authorName} sent you a notice on Dossier`
            : `Please read: ${params.title}`,
          content: {
            preview: "Open Dossier to read it and confirm you've seen it.",
            heading: personal ? "You have a new notice" : params.title,
            paragraphs: [
              `Hi ${firstNameOf(person.full_name ?? "") || "there"},`,
              personal
                ? `${params.authorName} sent you a notice and asked you to confirm you've read it.`
                : `${params.authorName} posted an announcement and asked everyone it was sent to to confirm they've read it.`,
            ],
            button: { label: "Read and confirm", url },
            note: "You'll need to be signed in to Dossier. This reminder is sent once.",
            organization: organizationName,
          },
        });
      } catch (error) {
        console.error("[notice email] Could not email a recipient:", error);
      }
    }),
  );
}

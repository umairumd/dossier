import { sendMailToPeople, type PersonToMail } from "@/lib/email/mailer";

// Email for a notice that needs acknowledging. Server only (not a "use
// server" file): the caller has already checked who may post and to whom.
//
// Only notices that ask for "I understand" are emailed, to stay inside the
// free email allowance: everything else shows in the app. Each person gets a
// notice at most once, and on a day that has hit the cap these are skipped
// while invitations still go out. What the email says is in
// lib/email/catalog.ts ("notice_ack").

export async function emailNoticeRecipients(params: {
  noticeId: string;
  kind: "announcement" | "personal";
  title: string;
  authorName: string;
  organizationId: string;
  recipients: PersonToMail[];
}): Promise<void> {
  await sendMailToPeople(
    "notice_ack",
    params.recipients,
    { noticeId: params.noticeId, kind: params.kind, title: params.title, authorName: params.authorName },
    { organizationId: params.organizationId },
  );
}

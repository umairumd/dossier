import assert from "node:assert/strict";
import { matchesHandbookAudience, type AudiencePerson } from "../lib/handbook/audience";
import { buildCompletionTrend } from "../lib/helpers/completion-trend";
import { formatInCount, partitionReporters } from "../lib/helpers/report-stats";
import { generateTempPassword } from "../lib/helpers/temp-password";
import { firstName } from "../lib/helpers/text";
import { EMAILS, composeEmail, type EmailType } from "../lib/email/catalog";
import { renderEmailHtml, renderEmailText } from "../lib/email/layout";
import { INVITE_CONTINUES_PER_HOUR, invitationState, withinContinueLimit } from "../lib/invites/state";
import { nextWindow } from "../lib/links/limit";
import { emailEntry, errorEntry, linkEntry, sortEntries, type EmailLogRow } from "../lib/system-log/entries";
import { extractOutline } from "../lib/handbook/format";
import { isJoinDay, reportingStart } from "../lib/reports/join-day";
import { memberReportStatus } from "../lib/reports/submission-status";
import { formatKind, numberText, serialToText } from "../lib/storage/sheets";
import {
  MAX_FILE_BYTES,
  KEPT_FROM_CLEANUP,
  checkCleanupRule,
  checkUpload,
  cleanupCutoff,
  cleanupRuleLabel,
  fileKind,
  fitsUnderLimit,
  isStaffDocumentLabel,
  objectKey,
  orgLimitBytes,
  ownerLabel,
  percentUsed,
  safeFileName,
  storageLevel,
} from "../lib/storage/rules";
import { presignUrl } from "../lib/storage/sigv4";
import { RESET_REQUESTS_PER_HOUR, canRequestReset, resetState } from "../lib/resets/state";

// The rules that decide who sees what and how people are counted. These run
// in CI on every push (npm run check), so a change that quietly widens an
// audience or miscounts a team fails before it reaches the live site.

// --- Who an announcement or handbook page reaches -------------------------

const person = (over: Partial<AudiencePerson> = {}): AudiencePerson => ({
  id: "p1",
  role: "member",
  designation: "Graphic Designer",
  employment_type: "full_time",
  is_remote: false,
  department_ids: ["marketing"],
  is_supervisor: false,
  ...over,
});
const policy = (audiences: { kind: string; value: string | null }[]) =>
  ({ kind: "policy", jdDesignation: null, audiences }) as Parameters<typeof matchesHandbookAudience>[1];

assert.equal(matchesHandbookAudience(person(), policy([])), false, "no audience reaches nobody");
assert.equal(matchesHandbookAudience(person(), policy([{ kind: "everyone", value: null }])), true);
assert.equal(
  matchesHandbookAudience(person(), policy([{ kind: "department", value: "marketing" }])),
  true,
  "own department",
);
assert.equal(
  matchesHandbookAudience(person(), policy([{ kind: "department", value: "seo" }])),
  false,
  "another department stays out",
);
assert.equal(
  matchesHandbookAudience(
    person(),
    policy([
      { kind: "department", value: "seo" },
      { kind: "department", value: "marketing" },
    ]),
  ),
  true,
  "the same kind widens",
);
assert.equal(
  matchesHandbookAudience(
    person(),
    policy([
      { kind: "department", value: "marketing" },
      { kind: "role", value: "manager" },
    ]),
  ),
  false,
  "different kinds narrow: managers in Marketing only",
);
assert.equal(
  matchesHandbookAudience(
    person({ id: "p9", department_ids: [] }),
    policy([
      { kind: "department", value: "marketing" },
      { kind: "profile", value: "p9" },
    ]),
  ),
  true,
  "a named person is added on top",
);
assert.equal(
  matchesHandbookAudience(person({ is_remote: true }), policy([{ kind: "work_location", value: "remote" }])),
  true,
);
assert.equal(
  matchesHandbookAudience(person(), policy([{ kind: "work_location", value: "remote" }])),
  false,
);
assert.equal(
  matchesHandbookAudience(person({ is_supervisor: true }), policy([{ kind: "role", value: "supervisor" }])),
  true,
  "supervisors match the supervisor role rule",
);
assert.equal(
  matchesHandbookAudience(person({ designation: "  graphic designer " }), {
    kind: "jd",
    jdDesignation: "Graphic Designer",
    audiences: [],
  }),
  true,
  "a job description reaches its own designation, ignoring case and spaces",
);
assert.equal(
  matchesHandbookAudience(person({ designation: null }), { kind: "jd", jdDesignation: null, audiences: [] }),
  false,
  "no designation never matches an empty job description",
);

// --- Who is counted as expected, missing or away ---------------------------

const day = partitionReporters([
  { id: "a", hasReport: true },
  { id: "b", hasReport: false },
  { id: "c", hasReport: false, attendanceStatus: "leave" },
  { id: "d", hasReport: true, attendanceStatus: "half_leave" },
]);
assert.equal(day.submitted.length, 2, "a report filed on half leave still counts");
assert.equal(day.missing.length, 1);
assert.equal(day.away.length, 1, "leave with no report is away, not missing");
assert.equal(day.expected, 3);

const offDay = partitionReporters([{ id: "a", hasReport: false }], { orgOffDay: true });
assert.equal(offDay.expected, 0, "nobody is expected on a day off");
assert.equal(formatInCount(0, 0, 1, { orgOffDay: true }), "Day off");
assert.equal(formatInCount(3, 5, 0), "3 of 5 in");

// --- Completion history ----------------------------------------------------

const trend = buildCompletionTrend(
  14,
  new Map([["2026-11-13", new Set(["a", "b", "c"])]]),
  2,
  [1, 2, 3, 4, 5],
  "Asia/Karachi",
);
assert.ok(trend.length > 0 && trend.length <= 10, "weekends are skipped");
assert.ok(
  trend.every((point) => point.completionPercentage >= 0 && point.completionPercentage <= 100),
  "completion never goes above 100%",
);

// --- Small helpers people see every day -----------------------------------

assert.equal(firstName("Raveeha Sajid"), "Raveeha");
assert.equal(firstName("M. Umair Masood"), "Umair", "initials are not a first name");
assert.equal(firstName(""), "");
assert.equal(firstName(null), "");

const passwords = new Set(Array.from({ length: 50 }, () => generateTempPassword()));
assert.equal(passwords.size, 50, "temporary passwords do not repeat");
for (const password of passwords) {
  assert.match(password, /^[a-z0-9]{4}(-[a-z0-9]{4}){3}$/i, "temporary password shape");
}

// --- Invitation links --------------------------------------------------------

const NOW = new Date("2026-11-20T12:00:00Z");
const liveLink = { expiresAt: "2026-11-25T12:00:00Z", revokedAt: null };
const waiting = { hasOnboarded: false, isActive: true, archivedAt: null };

assert.equal(invitationState(liveLink, waiting, NOW), "valid");
assert.equal(
  invitationState(liveLink, { ...waiting, hasOnboarded: true }, NOW),
  "finished",
  "every link stops once the person has finished setting up",
);
assert.equal(
  invitationState({ ...liveLink, expiresAt: "2026-11-20T11:59:59Z" }, waiting, NOW),
  "expired",
);
assert.equal(
  invitationState({ ...liveLink, revokedAt: "2026-11-19T00:00:00Z" }, waiting, NOW),
  "revoked",
);
assert.equal(
  invitationState(liveLink, { ...waiting, isActive: false }, NOW),
  "closed",
  "a deactivated account cannot be joined",
);
assert.equal(
  invitationState(
    { expiresAt: "2026-11-01T00:00:00Z", revokedAt: "2026-11-02T00:00:00Z" },
    { ...waiting, hasOnboarded: true },
    NOW,
  ),
  "finished",
  "an old link opened after joining says sign in, not expired",
);

assert.equal(withinContinueLimit({ startedAt: null, count: 0 }, NOW), true);
assert.equal(
  withinContinueLimit({ startedAt: "2026-11-20T11:30:00Z", count: INVITE_CONTINUES_PER_HOUR }, NOW),
  false,
  "a link cannot be hammered",
);
assert.equal(
  withinContinueLimit({ startedAt: "2026-11-20T10:59:00Z", count: INVITE_CONTINUES_PER_HOUR }, NOW),
  true,
  "the limit resets after an hour",
);

assert.deepEqual(
  nextWindow({ startedAt: "2026-11-20T11:30:00Z", count: 4 }, NOW),
  { startedAt: "2026-11-20T11:30:00Z", count: 5 },
  "an attempt inside the hour is counted",
);
assert.deepEqual(
  nextWindow({ startedAt: "2026-11-20T10:00:00Z", count: 9 }, NOW),
  { startedAt: NOW.toISOString(), count: 1 },
  "a new hour starts the count again",
);

// --- Password reset links ----------------------------------------------------

const liveReset = { expiresAt: "2026-11-20T12:30:00Z", usedAt: null };
const activePerson = { isActive: true, archivedAt: null };

assert.equal(resetState(liveReset, activePerson, NOW), "valid");
assert.equal(
  resetState({ ...liveReset, usedAt: "2026-11-20T11:50:00Z" }, activePerson, NOW),
  "used",
  "a link stops once a new password has been saved",
);
assert.equal(resetState({ ...liveReset, expiresAt: "2026-11-20T12:00:00Z" }, activePerson, NOW), "expired");
assert.equal(
  resetState(liveReset, { isActive: false, archivedAt: null }, NOW),
  "closed",
  "a deactivated account cannot reset its way back in",
);
assert.equal(
  resetState(liveReset, { isActive: true, archivedAt: "2026-11-01T00:00:00Z" }, NOW),
  "closed",
  "nor can an archived one",
);
assert.equal(canRequestReset(RESET_REQUESTS_PER_HOUR - 1), true);
assert.equal(canRequestReset(RESET_REQUESTS_PER_HOUR), false, "reset emails to one account are limited");

// --- Every email in the catalog ----------------------------------------------

const ESCAPED_HREF = /href="([^"]*)"/g;
for (const type of Object.keys(EMAILS) as EmailType[]) {
  const email = composeEmail(
    type,
    { email: "Person@Example.com", name: "<b>Sara</b> Khan", profileId: "p1" },
    EMAILS[type].sample as never,
    { site: "https://example.com/", organizationId: "o1", organizationName: "Acme & Sons" },
  );
  assert.equal(email.type, type);
  assert.ok(email.subject.length > 0 && email.subject.length <= 300, `${type}: subject length`);
  assert.ok(!/[\r\n]/.test(email.subject), `${type}: subject is one line`);
  assert.ok(email.content.heading.length > 0, `${type}: has a heading`);
  assert.ok(email.content.paragraphs.length > 0, `${type}: says something`);
  assert.ok((email.dedupeKey?.length ?? 0) <= 200, `${type}: dedupe key fits email_log`);
  assert.equal(email.priority, EMAILS[type].priority);

  const html = renderEmailHtml(email.content);
  assert.ok(!html.includes("<b>Sara"), `${type}: names are escaped`);
  assert.ok(html.includes("Acme &amp; Sons"), `${type}: footer names the organization`);
  for (const match of html.matchAll(ESCAPED_HREF)) {
    assert.match(match[1], /^https:\/\/example\.com\//, `${type}: links stay on the site`);
  }
  assert.ok(!html.includes("example.com//"), `${type}: no doubled slash in links`);
  assert.ok(renderEmailText(email.content).includes(email.content.heading), `${type}: has a plain-text version`);
}

const invite = composeEmail("invite", { email: "a@b.co", name: "Sara Khan" }, EMAILS.invite.sample, { site: "https://example.com" });
assert.ok(invite.content.paragraphs[0] === "Hi Sara,", "emails greet people by first name");
assert.equal(invite.dedupeKey, undefined, "an invitation can be sent again");
assert.equal(
  composeEmail("invite", { email: "a@b.co" }, EMAILS.invite.sample, { site: "https://example.com" }).content.paragraphs[0],
  "Hi there,",
);
assert.equal(invite.priority, "essential", "invitations are never held back by the daily cap");
assert.equal(EMAILS.password_reset.priority, "essential", "nor are password resets");
assert.equal(EMAILS.notice_ack.priority, "normal", "announcements give way when the day's allowance is spent");
const ack = (profileId: string) =>
  composeEmail("notice_ack", { email: "a@b.co", profileId }, EMAILS.notice_ack.sample, { site: "https://example.com" }).dedupeKey;
assert.equal(ack("p1"), ack("p1"), "the same notice to the same person is one email");
assert.notEqual(ack("p1"), ack("p2"));

// --- System log --------------------------------------------------------------

const logged = (over: Partial<EmailLogRow> = {}): EmailLogRow => ({
  id: "e1",
  recipient: "sara@example.com",
  type: "invite",
  priority: "essential",
  subject: "You're invited",
  status: "sent",
  provider_id: "re_123",
  error: null,
  dedupe_key: null,
  created_at: "2026-11-20T11:00:00Z",
  updated_at: "2026-11-20T11:00:01Z",
  ...over,
});
assert.equal(emailEntry(logged(), NOW).status, "ok");
assert.equal(emailEntry(logged(), NOW).title, "Invitation to sara@example.com");
assert.equal(emailEntry(logged({ status: "failed", error: "Timed out reaching Resend." }), NOW).status, "problem");
assert.equal(
  emailEntry(logged({ status: "skipped_cap" }), NOW).status,
  "held",
  "an email held back by the daily allowance is not a failure",
);
assert.equal(emailEntry(logged({ status: "skipped_config" }), NOW).status, "problem");
assert.equal(
  emailEntry(logged({ status: "sending", created_at: "2026-11-20T11:59:00Z" }), NOW).status,
  "pending",
  "an email sent a moment ago is still on its way",
);
assert.equal(
  emailEntry(logged({ status: "sending" }), NOW).status,
  "problem",
  "an email still 'sending' an hour later never got an answer",
);
assert.ok(
  emailEntry(logged({ status: "failed", error: "API key is invalid" }), NOW).explanation.includes("RESEND_API_KEY"),
  "a refused key says which setting to check",
);
assert.equal(emailEntry(logged({ type: "leave_decided" }), NOW).title, "Leave decided to sara@example.com");
const failure = errorEntry({
  id: "s1",
  source: "/reports",
  method: "GET",
  route_type: "render",
  message: "boom",
  digest: "123",
  count: 4,
  first_seen_at: "2026-11-20T09:00:00Z",
  last_seen_at: "2026-11-20T11:30:00Z",
});
assert.equal(failure.status, "problem");
assert.equal(failure.statusLabel, "Error · 4×");
const stuckLink = linkEntry({
  id: "i1",
  link: "invitation",
  personName: "Sara Khan",
  lastFailure: "Too many attempts in an hour",
  continueCount: 0,
  at: "2026-11-20T11:45:00Z",
  expiresAt: "2026-11-25T12:00:00Z",
});
assert.equal(stuckLink.statusLabel, "Too many tries");
assert.deepEqual(
  sortEntries([emailEntry(logged(), NOW), failure, stuckLink]).map((entry) => entry.kind),
  ["link", "error", "email"],
  "the system log is newest first",
);

// --- The day someone joins ---------------------------------------------------

// 20:30 UTC on the 19th is already the 20th in Karachi.
const lateJoiner = { created_at: "2026-11-17T05:00:00Z", onboarded_at: "2026-11-19T20:30:00Z" };
assert.equal(isJoinDay(lateJoiner, "2026-11-20", "Asia/Karachi"), true, "the join day is the day setup was finished");
assert.equal(isJoinDay(lateJoiner, "2026-11-19", "Asia/Karachi"), false);
assert.equal(isJoinDay(lateJoiner, "2026-11-17", "Asia/Karachi"), false, "not the day the invitation was sent");
assert.equal(reportingStart(lateJoiner, "Asia/Karachi"), "2026-11-21", "reports are expected from the day after joining");
assert.equal(
  reportingStart({ created_at: "2026-11-17T05:00:00Z", onboarded_at: null }, "Asia/Karachi"),
  "2026-11-18",
  "accounts from before onboarded_at fall back to when they were created",
);
assert.equal(reportingStart({ created_at: "2026-11-30T12:00:00Z" }, "Asia/Karachi"), "2026-12-01", "month ends roll over");
assert.equal(isJoinDay(null, "2026-11-20", "Asia/Karachi"), false);
assert.equal(reportingStart(null, "Asia/Karachi"), null);

const newJoiner = partitionReporters([
  { id: "new", hasReport: false, joinedToday: true },
  { id: "old", hasReport: false },
  { id: "keen", hasReport: true, joinedToday: true },
]);
assert.deepEqual(newJoiner.missing.map((member) => member.id), ["old"], "nobody is missing on the day they join");
assert.equal(newJoiner.expected, 2, "a first-day report still counts when it is sent");

// --- Absent, holidays and the status each person shows -----------------------

const absentee = partitionReporters([
  { id: "absent", hasReport: false, attendanceStatus: "absent" },
  { id: "late", hasReport: false, attendanceStatus: "late_minor" },
  { id: "came-in", hasReport: true, attendanceStatus: "absent" },
]);
assert.deepEqual(absentee.missing.map((member) => member.id), ["late"], "someone marked absent is not missing a report");
assert.deepEqual(absentee.away.map((member) => member.id), ["absent"]);
assert.equal(absentee.expected, 2, "a report sent by someone marked absent still counts");

// A past working day, so nothing depends on the time the checks run.
const pastDeadline = { deadlineHourUtc: 12, deadlineHourLocal: 17, timezone: "Asia/Karachi", workingDays: [1, 2, 3, 4, 5] };
const PAST_DAY = "2026-10-07";
const statusOf = (member: Parameters<typeof memberReportStatus>[0]) => memberReportStatus(member, pastDeadline, PAST_DAY);
assert.equal(statusOf({ submittedAt: null }), "missed");
assert.equal(statusOf({ submittedAt: null, attendanceStatus: "absent" }), "absent", "absent is not Missed");
assert.equal(statusOf({ submittedAt: null, attendanceStatus: "holiday" }), "off", "a holiday is a day off, not Missed");
assert.equal(statusOf({ submittedAt: null, attendanceStatus: "weekly_off" }), "off");
assert.equal(statusOf({ submittedAt: null, isOnLeave: true, attendanceStatus: "leave" }), "on_leave");
assert.equal(statusOf({ submittedAt: null, joinedToday: true }), "pending", "the day someone joins is never Missed");
assert.equal(
  statusOf({ submittedAt: "2026-10-07T04:00:00.000Z", attendanceStatus: "holiday" }),
  "on_time",
  "a report sent on a holiday still shows as sent",
);

// --- "On this page" ---------------------------------------------------------

assert.deepEqual(
  extractOutline("# Title\n\n## One\n\ntext\n\n### Detail\n\n## Two\n").map((item) => item.text),
  ["One", "Two"],
  "the list is the h2s",
);
assert.deepEqual(
  extractOutline("# Day 1\n\ntext\n\n# Day 2\n\n# Day 3\n").map((item) => item.text),
  ["Day 1", "Day 2", "Day 3"],
  "a document written with only h1s still gets a list",
);
assert.equal(
  new Set(extractOutline("## Same\n\n## Same\n").map((item) => item.id)).size,
  2,
  "two headings with the same words get different ids",
);

// --- File storage ------------------------------------------------------------

const upload = (over: Partial<Parameters<typeof checkUpload>[0]> = {}) =>
  checkUpload({ name: "brief.pdf", contentType: "application/pdf", sizeBytes: 200_000, ...over });
assert.equal(upload(), null);
assert.equal(upload({ sizeBytes: MAX_FILE_BYTES + 1 }), "too_big");
assert.equal(upload({ sizeBytes: 0 }), "empty");
assert.equal(upload({ name: "clip.mp4", contentType: "video/mp4" }), "type", "no video");
assert.equal(upload({ name: "page.html", contentType: "text/html" }), "type", "nothing a browser would run");
assert.equal(upload({ name: "logo.svg", contentType: "image/svg+xml" }), "type", "SVG can carry scripts");
assert.equal(
  upload({ name: "setup.exe", contentType: "image/png" }),
  "extension",
  "a program cannot be passed off as a picture",
);
assert.equal(upload({ name: "Photo.JPG", contentType: "image/jpeg" }), null, "extensions are not case sensitive");

assert.equal(safeFileName("Q3 report (final).pdf"), "Q3-report-final.pdf");
assert.equal(safeFileName("../../etc/passwd"), "passwd", "a name cannot climb out of its folder");
assert.equal(safeFileName("  .pdf"), "file.pdf");
assert.ok(safeFileName(`${"a".repeat(300)}.docx`).length <= 80);

const key = objectKey({
  organizationId: "org-1",
  ownerType: "task",
  fileId: "file-1",
  name: "My brief.pdf",
  now: new Date("2026-11-20T12:00:00Z"),
});
assert.equal(key, "org/org-1/task/2026/11/file-1/My-brief.pdf", "files are grouped by organization, kind and month");

assert.equal(orgLimitBytes(undefined), 9 * 1024 ** 3, "9 GB unless set: 1 GB under R2's free 10 GB");
assert.equal(orgLimitBytes("2"), 2 * 1024 ** 3);
assert.equal(orgLimitBytes("nonsense"), 9 * 1024 ** 3);
assert.equal(fitsUnderLimit(4.9 * 1024 ** 3, 200 * 1024 ** 2, 5 * 1024 ** 3), false, "uploads stop at the limit");
assert.equal(fitsUnderLimit(1 * 1024 ** 3, 10 * 1024 ** 2, 5 * 1024 ** 3), true);

// Running out of room: owners hear at 80% and 95%, uploads stop at 100%.
const limit = 5 * 1024 ** 3;
assert.equal(storageLevel(0.5 * limit, limit), "ok");
assert.equal(storageLevel(0.8 * limit, limit), "warning", "the first notice is at 80%");
assert.equal(storageLevel(0.95 * limit, limit), "critical");
assert.equal(storageLevel(limit, limit), "full");
assert.equal(storageLevel(10, 0), "full", "no limit set means no room, not unlimited");
assert.equal(percentUsed(limit * 2, limit), 100, "never shown above 100%");
assert.equal(fileKind("image/webp"), "image");
assert.equal(fileKind("text/csv"), "sheet");
assert.equal(fileKind("application/msword"), "document");
assert.equal(ownerLabel("handbook_doc"), "Handbook");
assert.ok(KEPT_FROM_CLEANUP.includes("staff_document"), "a clean-up never removes contracts or IDs");
assert.equal(isStaffDocumentLabel("Contract"), true);
assert.equal(isStaffDocumentLabel("Anything"), false);
assert.equal(ownerLabel("safety_copy"), "Safety copy", "a new kind still reads as words");

// Free up space: a clean-up always has a rule, and never means "everything".
assert.equal(checkCleanupRule({ keepMonths: 0, minBytes: 0 }), null, "no rule is not a clean-up");
assert.deepEqual(checkCleanupRule({ keepMonths: 1, minBytes: 0 }), { keepMonths: 1, minBytes: 0 });
assert.deepEqual(checkCleanupRule({ keepMonths: 0, minBytes: 5 * 1024 ** 2 }), { keepMonths: 0, minBytes: 5 * 1024 ** 2 });
assert.equal(checkCleanupRule({ keepMonths: 7, minBytes: 0 }), null, "only the offered choices");
assert.equal(checkCleanupRule({ keepMonths: "x", minBytes: 0 }), null);
assert.equal(cleanupCutoff(0), null);
assert.equal(cleanupCutoff(1, new Date("2026-11-19T10:00:00Z"))?.toISOString(), "2026-10-19T10:00:00.000Z");
assert.equal(
  cleanupCutoff(1, new Date("2026-03-31T10:00:00Z"))?.toISOString(),
  "2026-02-28T10:00:00.000Z",
  "a month back from the 31st is the end of the shorter month",
);
assert.equal(cleanupRuleLabel({ keepMonths: 3, minBytes: 5 * 1024 ** 2 }), "older than 3 months, larger than 5.0 MB");
assert.equal(cleanupRuleLabel({ keepMonths: 1, minBytes: 0 }), "older than 1 month");
assert.equal(cleanupCutoff(12, new Date("2026-11-19T10:00:00Z"))?.toISOString(), "2025-11-19T10:00:00.000Z");

// AWS's own published example of a signed link: if this matches, the signing
// is right, and R2 accepts the same signature.
const signed = presignUrl(
  { accessKeyId: "AKIAIOSFODNN7EXAMPLE", secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY" },
  {
    method: "GET",
    host: "examplebucket.s3.amazonaws.com",
    path: "/test.txt",
    region: "us-east-1",
    expiresSeconds: 86400,
    now: new Date("2013-05-24T00:00:00Z"),
  },
);
assert.ok(
  signed.endsWith("X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404"),
  "signed links match AWS's published example",
);
assert.ok(signed.includes("X-Amz-Credential=AKIAIOSFODNN7EXAMPLE%2F20130524%2Fus-east-1%2Fs3%2Faws4_request"));

// --- Spreadsheet viewer: numbers, dates and times read as people expect ----
assert.equal(formatKind("h:mm"), "time");
assert.equal(formatKind("h:mm AM/PM"), "time", "AM/PM is not a month");
assert.equal(formatKind("[h]:mm:ss"), "time");
assert.equal(formatKind("dd/mm/yyyy h:mm"), "datetime");
assert.equal(formatKind("mmm-yy"), "date");
assert.equal(formatKind("0.0"), null);
assert.equal(serialToText(0.3930555, "time"), "9:26", "a time alone is not 1899-12-30");
assert.equal(serialToText(0.3958333, "time"), "9:30");
assert.equal(serialToText(46345, "date"), "2026-11-19");
assert.equal(numberText("1.0"), "1", "whole numbers lose the .0");
assert.equal(numberText("0.1000000000004"), "0.1");
assert.equal(numberText("Total"), "Total");

console.log("check-rules: ok");

import assert from "node:assert/strict";
import { matchesHandbookAudience, type AudiencePerson } from "../lib/handbook/audience";
import { buildCompletionTrend } from "../lib/helpers/completion-trend";
import { formatInCount, partitionReporters } from "../lib/helpers/report-stats";
import { generateTempPassword } from "../lib/helpers/temp-password";
import { firstName } from "../lib/helpers/text";
import { INVITE_CONTINUES_PER_HOUR, invitationState, withinContinueLimit } from "../lib/invites/state";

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

console.log("check-rules: ok");

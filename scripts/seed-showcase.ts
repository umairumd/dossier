#!/usr/bin/env npx tsx
/**
 * A fictional organization for README screenshots: "Northwind Studio".
 *
 *   npx tsx scripts/seed-showcase.ts [--owner you@example.com]
 *       Creates the organization, adds that existing account as an owner
 *       (without --owner: the one owner of HIRING_ORGANIZATION_ID's organization)
 *       (under a fictional name, so no real name shows in screenshots) and
 *       fills every page: people, buddies, reports, attendance, leave, tasks,
 *       announcements, handbook, hiring, careers site, clients, invoices and
 *       a proposal.
 *
 *   npx tsx scripts/seed-showcase.ts --remove --confirm northwind-studio
 *       Deletes it again: the demo accounts, the owner's Northwind profile
 *       (not the account), and the organization with everything in it.
 *
 * Safe on the live project by design:
 * - Writes with the service role only. No invitations, emails, notification
 *   emails, AI review or CV parsing run.
 * - Demo accounts use @northwind-demo.test (not routable) and a random
 *   password per run that is never printed or stored: nobody signs in as them.
 * - --remove works on one organization only (slug northwind-studio, name
 *   Northwind Studio) and refuses if any account in it is neither a demo
 *   address nor an account that also belongs to another organization (whose
 *   account is kept, only its Northwind profile goes).
 *
 * Uses .env.local like the other scripts (SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY).
 */

import { randomBytes, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { initEnv } from "./lib/load-env";
import { randomAvatar, type AvatarConfig } from "../lib/mascot/avatar";
import { ACCESSORIES, type AccessoryId } from "../lib/mascot/catalog";
import { ensureLeaveBalanceRecord, firstOfMonthContaining } from "../lib/helpers/leave-balance";

initEnv(["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"]);

const admin = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const ORG_NAME = "Northwind Studio";
const ORG_SLUG = "northwind-studio";
const DOMAIN = "northwind-demo.test";
// The studio runs on the clock of the computer seeding it, which is also the
// browser's clock: the app shows times in the viewer's timezone, so the two
// must match for "submitted 2:14 PM, due 5:00 PM" to read right. Seed (and take
// screenshots) on a weekday afternoon. SHOWCASE_TZ overrides the zone.
const TIMEZONE = process.env.SHOWCASE_TZ || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
const hourIn = (zone: string) => Number(new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", hourCycle: "h23" }).format(new Date()));

/* ------------------------------------------------------------------ helpers */

function fail(step: string, message?: string): never {
  console.error(`✗ ${step}: ${message ?? "unknown error"}`);
  process.exit(1);
}

function must<T>(step: string, result: { data: T | null; error: { message: string } | null }): T {
  if (result.error) fail(step, result.error.message);
  return result.data as T;
}

// Seeded, so a re-run after --remove gives the same studio.
let seed = 20261129;
function rand(): number {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
}
const pick = <T,>(list: readonly T[]): T => list[Math.floor(rand() * list.length)];
const chance = (p: number) => rand() < p;

/** YYYY-MM-DD in the studio's timezone. */
function localDate(date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}
function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
const weekday = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay();
/** Minutes the studio's zone is ahead of UTC at a moment. */
function offsetMinutes(moment: Date): number {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: TIMEZONE, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(moment).map((p) => [p.type, p.value]));
  const asUtc = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute));
  return Math.round((asUtc - moment.getTime()) / 60000);
}
/** A wall-clock time in the studio's zone on a date, as an ISO timestamp. */
function at(iso: string, hh: number, mm: number): string {
  const guess = Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)), hh, mm);
  return new Date(guess - offsetMinutes(new Date(guess)) * 60000).toISOString();
}
/** Minutes ago, as an ISO timestamp. */
const ago = (minutes: number) => new Date(Date.now() - minutes * 60000).toISOString();

const TODAY = localDate();
const PERIOD = TODAY.slice(0, 7);
// Monday to Friday, plus today's weekday when seeding on a weekend, so the
// screenshots always show a working day (today's reports, streaks, Home).
// SHOWCASE_WEEK="0,1,2,3,4" sets the week instead (here Sunday to Thursday).
const WORKING_DAYS = process.env.SHOWCASE_WEEK
  ? [...new Set(process.env.SHOWCASE_WEEK.split(",").map(Number).filter((d) => d >= 0 && d <= 6))].sort()
  : [...new Set([1, 2, 3, 4, 5, weekday(TODAY)])].sort();
const isWorkday = (iso: string) => WORKING_DAYS.includes(weekday(iso));
const NOW = new Date().toISOString();

/** The last n working days up to and including today (today only if it is one). */
function workdays(n: number): string[] {
  const out: string[] = [];
  let day = TODAY;
  while (out.length < n) {
    if (isWorkday(day)) out.unshift(day);
    day = addDays(day, -1);
  }
  return out;
}

/**
 * A bulk insert sends one column list for all rows, and a key missing from a
 * row becomes null (not the column default). Every row gets every key here.
 */
function sameKeys<T extends Record<string, unknown>>(rows: T[], defaults: Record<string, unknown>): Record<string, unknown>[] {
  const keys = new Set([...Object.keys(defaults), ...rows.flatMap((r) => Object.keys(r))]);
  return rows.map((r) => Object.fromEntries([...keys].map((k) => [k, k in r ? r[k] : (defaults[k] ?? null)])));
}

async function allUsers(): Promise<{ id: string; email?: string }[]> {
  const users: { id: string; email?: string }[] = [];
  for (let page = 1; page <= 50; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) fail("list accounts", error.message);
    users.push(...data.users.map((u) => ({ id: u.id, email: u.email })));
    if (data.users.length < 200) break;
  }
  return users;
}

/* --------------------------------------------------------------- the studio */

type Dept = "Design" | "Development" | "Marketing" | "Client Services";
const DEPARTMENTS: Dept[] = ["Design", "Development", "Marketing", "Client Services"];

interface Person {
  key: string;
  name: string;
  designation: string;
  role: "owner" | "admin" | "member";
  dept?: Dept;
  manages?: Dept;
  remote?: boolean;
  partTime?: boolean;
  since: string;
  birthday?: string;
  askMe?: string;
  /** Items earned or awarded (starter items need no row). */
  unlocked: AccessoryId[];
  wears: AccessoryId[];
  /** How reliably they report (0–1). */
  diligence: number;
}

const OWNER: Person = {
  key: "owner", name: "Jordan Hale", designation: "Founder", role: "owner", since: "2023-04-01", askMe: "Brand strategy, pricing",
  unlocked: ["sprout", "beanie", "sunglasses", "headphones", "bowtie", "crown", "gradCap"], wears: ["crown", "sunglasses"], diligence: 0.95,
};

const PEOPLE: Person[] = [
  { key: "priya", name: "Priya Nair", designation: "Operations Lead", role: "admin", dept: "Client Services", manages: "Client Services", since: "2023-06-01", askMe: "Hiring, leave, invoices",
    unlocked: ["sprout", "beanie", "headphones", "halo", "gradCap"], wears: ["halo"], diligence: 1 },
  { key: "leo", name: "Leo Martins", designation: "Design Lead", role: "member", dept: "Design", manages: "Design", since: "2023-09-01", askMe: "Figma, type, motion",
    unlocked: ["sprout", "beanie", "sunglasses", "tiger", "gradCap"], wears: ["tiger", "sunglasses"], diligence: 0.9 },
  { key: "aisha", name: "Aisha Rahman", designation: "UI Designer", role: "member", dept: "Design", since: "2024-08-01", askMe: "Design systems",
    unlocked: ["sprout", "beanie", "strawberry", "nightWitchHat"], wears: ["nightWitchHat"], diligence: 0.95 },
  { key: "tom", name: "Tom Becker", designation: "Motion Designer", role: "member", dept: "Design", since: "2025-02-01",
    unlocked: ["sprout"], wears: ["scarf"], diligence: 0.8 },
  { key: "sofia", name: "Sofia Petrova", designation: "Engineering Lead", role: "member", dept: "Development", manages: "Development", since: "2023-07-01", askMe: "Next.js, Postgres",
    unlocked: ["sprout", "beanie", "headphones", "cow", "bowtie"], wears: ["headphones", "cow"], diligence: 0.95 },
  { key: "daniel", name: "Daniel Okafor", designation: "Frontend Developer", role: "member", dept: "Development", since: "2024-03-01",
    unlocked: ["sprout", "beanie", "sunglasses"], wears: ["sunglasses"], diligence: 0.85 },
  { key: "mei", name: "Mei Lin", designation: "Backend Developer", role: "member", dept: "Development", remote: true, since: "2024-11-01", askMe: "APIs, data",
    unlocked: ["sprout", "watermelon", "headphones"], wears: ["watermelon"], diligence: 0.9 },
  { key: "hannah", name: "Hannah Wright", designation: "Marketing Lead", role: "member", dept: "Marketing", manages: "Marketing", since: "2023-10-01",
    unlocked: ["sprout", "beanie", "bowtie", "sunglasses"], wears: ["bowtie"], diligence: 0.9 },
  { key: "omar", name: "Omar Haddad", designation: "Social Media Manager", role: "member", dept: "Marketing", since: "2024-05-01", askMe: "TikTok, reels",
    unlocked: ["sprout", "beanie"], wears: ["beanie"], diligence: 0.85 },
  { key: "chloe", name: "Chloe Dubois", designation: "Content Writer", role: "member", dept: "Marketing", partTime: true, remote: true, since: "2025-06-01",
    unlocked: ["sprout"], wears: ["flower"], diligence: 0.75 },
  { key: "ethan", name: "Ethan Brooks", designation: "Account Manager", role: "member", dept: "Client Services", since: "2024-09-01",
    unlocked: ["sprout", "beanie", "strawberry"], wears: ["bow"], diligence: 0.85 },
];

const WORK: Record<string, { done: string[]; next: string[]; blockers: string[] }> = {
  Design: {
    done: [
      "Finished the homepage hero for Harbor & Pine and handed it to development with specs.",
      "Built the November social templates in Figma: 12 post layouts and 4 story frames.",
      "Reworked the Lumen Health booking flow after Friday's feedback; two screens instead of four.",
      "Exported the Atlas Outdoor icon set and wrote usage notes for the dev team.",
      "Ran a design review with Leo on the new pricing page; tightened spacing and type scale.",
      "Animated the Harbor & Pine logo sting for reels (3 versions, 6s each).",
      "Updated the component library: buttons, inputs and cards now match the new tokens.",
    ],
    next: ["Start the Atlas product page layouts.", "Prepare the December template set.", "Review motion drafts with the client on Thursday.", "Clean up the shared Figma library."],
    blockers: ["Waiting on final product photos from Atlas.", "Need copy for the Lumen landing page before I can lay it out."],
  },
  Development: {
    done: [
      "Shipped the Harbor & Pine menu page with the new CMS fields; Lighthouse 98 on mobile.",
      "Fixed the booking form timezone bug for Lumen Health and added tests around it.",
      "Set up preview deployments for the Atlas Outdoor store.",
      "Migrated the image pipeline to AVIF; pages are about 30% lighter.",
      "Paired with Daniel on the checkout refactor, merged the first half.",
      "Wrote the API for store stock levels and documented the endpoints.",
      "Cleaned up analytics events and checked them against the tracking plan.",
    ],
    next: ["Finish the checkout refactor.", "Add search to the Atlas catalogue.", "Load-test the booking API.", "Review open pull requests."],
    blockers: ["Staging database is slow since the last restore.", "Need payment provider keys for the Atlas test store."],
  },
  Marketing: {
    done: [
      "Scheduled next week's posts for Harbor & Pine across Instagram and TikTok.",
      "Wrote three blog drafts for Lumen Health on winter wellbeing.",
      "Reported October results for Atlas: reach up 22%, cost per click down 14%.",
      "Planned the December content calendar with the design team.",
      "Replied to comments and DMs on all client channels; flagged two for the account team.",
      "Briefed the motion team on the reels series for the coffee launch.",
      "Researched competitor campaigns for the Atlas winter sale.",
    ],
    next: ["Draft captions for the December posts.", "Set up the winter sale ad sets.", "Send the monthly report to Lumen.", "Shoot list for the coffee launch."],
    blockers: ["Ad account access for Lumen still pending.", "Waiting for approval on the reels script."],
  },
  "Client Services": {
    done: [
      "Weekly check-in with Harbor & Pine: happy with the menu page, asked for a loyalty card idea.",
      "Sent the Atlas proposal for the winter campaign and walked them through pricing.",
      "Chased the Lumen invoice and confirmed payment date.",
      "Onboarded the new Lumen marketing contact and shared the brand guide.",
      "Prepared the monthly report pack for all three clients.",
      "Updated the client guides with new contacts and posting rules.",
      "Interviewed two candidates for the design role with Leo.",
    ],
    next: ["Follow up on the Atlas proposal.", "Plan the Q1 review meetings.", "Send December invoices.", "Update the onboarding checklist."],
    blockers: ["Atlas hasn't confirmed the campaign budget yet."],
  },
  Leadership: {
    done: [
      "Reviewed the pipeline with Priya; two proposals out, one likely to close this week.",
      "Approved the December content plans for all clients.",
      "1:1s with Leo and Sofia: hiring plan for Q1 and the design system work.",
      "Signed off the new pricing page and the Atlas proposal.",
      "Met Harbor & Pine's owner about a second location launch.",
    ],
    next: ["Close the Atlas winter campaign.", "Finish the Q1 plan.", "Review the hiring shortlist."],
    blockers: [],
  },
};

/* --------------------------------------------------------------------- seed */

async function seedAll(ownerEmail: string | null) {
  const existing = must("look for the organization", await admin.from("organizations").select("id").eq("slug", ORG_SLUG).maybeSingle());
  if (existing) fail("create", `"${ORG_SLUG}" already exists. Run --remove --confirm ${ORG_SLUG} first.`);

  const users = await allUsers();
  let ownerUser: { id: string; email?: string } | undefined;
  if (ownerEmail) {
    ownerUser = users.find((u) => u.email?.toLowerCase() === ownerEmail.toLowerCase());
  } else {
    // The owner of the organization this deployment hires for (yours).
    const home = (process.env.HIRING_ORGANIZATION_ID ?? "").trim();
    if (!home) fail("find the owner", "pass --owner <email> (HIRING_ORGANIZATION_ID is not set)");
    const owners = must("read owners", await admin.from("profiles").select("user_id").eq("organization_id", home).eq("role", "owner").eq("is_active", true)) as { user_id: string }[];
    if (owners.length !== 1) fail("find the owner", `found ${owners.length} owners; pass --owner <email>`);
    ownerUser = users.find((u) => u.id === owners[0].user_id);
  }
  if (!ownerUser) fail("find the owner", "no such account");
  if (users.some((u) => u.email?.endsWith(`@${DOMAIN}`))) fail("create", `accounts @${DOMAIN} already exist. Run --remove first.`);

  const hour = hourIn(TIMEZONE);
  if (hour < 10 || hour >= 16) console.warn(`! It's ${hour}:00 in ${TIMEZONE}. Screenshots look most natural when this runs on a weekday between 10:00 and 16:00.`);
  console.log(`Creating ${ORG_NAME}…`);
  const org = must("create the organization", await admin.from("organizations").insert({ name: ORG_NAME, slug: ORG_SLUG, created_by: ownerUser.id }).select("id").single()) as { id: string };
  const orgId = org.id;

  must("save settings", await admin.from("organization_settings").insert({
    organization_id: orgId,
    org_name: ORG_NAME,
    timezone: TIMEZONE,
    // The app counts days ISO-style: Monday 1 … Sunday 7.
    working_days: WORKING_DAYS.map((d) => (d === 0 ? 7 : d)).sort(),
    report_deadline_hour_local: 17,
    attendance_grace_minutes: 15,
    fine_late_amount: 0,
    fine_very_late_amount: 0,
    fine_uninformed_amount: 0,
    billing: {
      businessName: ORG_NAME,
      address: "Unit 4, Canal Works\nManchester M4 6BF\nUnited Kingdom",
      email: `hello@${DOMAIN}`,
      phone: "",
      website: "northwind-demo.test",
      taxId: "",
      terms: "Payment due within 14 days. Thank you for working with us.",
      invoicePrefix: "NW",
      numberStyle: "year",
      defaultDueDays: 14,
      showBankDetails: false,
      accounts: [],
    },
  }).select("organization_id"));

  // People: the owner's account gets a Northwind profile; everyone else a demo account.
  const ids: Record<string, string> = {};
  const ownerProfileId = randomUUID();
  must("add the owner", await admin.from("profiles").insert({
    id: ownerProfileId, user_id: ownerUser.id, organization_id: orgId, role: "owner", full_name: OWNER.name, designation: OWNER.designation,
    has_onboarded: true, onboarded_at: at(OWNER.since, 9, 0), contract_start: OWNER.since, ask_me_about: OWNER.askMe ?? null, client_access: "all",
  }).select("id"));
  ids.owner = ownerProfileId;

  for (const person of PEOPLE) {
    const { data, error } = await admin.auth.admin.createUser({
      email: `${person.key}@${DOMAIN}`,
      password: randomBytes(24).toString("base64url"),
      email_confirm: true,
      user_metadata: { full_name: person.name },
    });
    if (error || !data.user) fail(`create ${person.name}`, error?.message);
    // The signup trigger made a profile with the account's id; it joins Northwind here.
    must(`set up ${person.name}`, await admin.from("profiles").update({
      organization_id: orgId,
      role: person.role,
      full_name: person.name,
      designation: person.designation,
      is_remote: Boolean(person.remote),
      employment_type: person.partTime ? "part_time" : "full_time",
      has_onboarded: true,
      onboarded_at: at(person.since, 9, 30),
      contract_start: person.since,
      ask_me_about: person.askMe ?? null,
      client_access: person.role === "admin" ? "all" : "assigned",
      last_seen_at: ago(5 + Math.floor(rand() * 240)),
    }).eq("id", data.user.id).select("id"));
    ids[person.key] = data.user.id;
  }
  const everyone = [OWNER, ...PEOPLE];
  // Personal details (07700 900xxx is the UK range reserved for fiction).
  must("add personal details", await admin.from("profile_personal_details").insert(everyone.map((person, i) => ({
    profile_id: ids[person.key], organization_id: orgId, phone: `07700 900${String(100 + i).padStart(3, "0")}`, home_city: "Manchester",
    emergency_contact_name: `${pick(["Sam", "Alex", "Robin", "Jamie", "Chris"])} ${person.name.split(" ")[1]}`, emergency_contact_relationship: pick(["Partner", "Parent", "Sibling"]),
    emergency_contact_phone: `07700 900${String(500 + i).padStart(3, "0")}`,
  }))).select("profile_id"));
  console.log(`  ${everyone.length} people (clock: ${TIMEZONE})`);

  // Buddies: a random face each, wearing what they've unlocked.
  for (const person of everyone) {
    const avatar: AvatarConfig = randomAvatar(rand);
    avatar.accessories = {};
    for (const item of person.wears) avatar.accessories[ACCESSORIES[item].slot] = item;
    must(`dress ${person.name}`, await admin.from("profiles").update({ avatar }).eq("id", ids[person.key]).select("id"));
    if (person.unlocked.length) {
      must(`unlock items for ${person.name}`, await admin.from("avatar_unlocks").insert(person.unlocked.map((item) => ({
        profile_id: ids[person.key],
        item_id: item,
        source: ACCESSORIES[item].unlock.some((r) => r.kind === "grant") ? "grant" : "auto",
        granted_by: ACCESSORIES[item].unlock.some((r) => r.kind === "grant") ? ids.owner : null,
        reason: ACCESSORIES[item].unlock.some((r) => r.kind === "grant") ? "For the Halloween campaign everyone loved." : null,
        unlocked_at: at(addDays(TODAY, -Math.floor(rand() * 120) - 3), 12, 0),
        seen_at: NOW,
      }))).select("profile_id"));
    }
  }

  // Departments, managers, supervisors.
  const deptIds: Record<string, string> = {};
  for (const name of DEPARTMENTS) {
    const dept = must(`create ${name}`, await admin.from("departments").insert({ name, organization_id: orgId }).select("id").single()) as { id: string };
    deptIds[name] = dept.id;
  }
  for (const person of PEOPLE) {
    if (person.dept) must("assign departments", await admin.from("profile_departments").insert({ profile_id: ids[person.key], department_id: deptIds[person.dept] }).select("profile_id"));
    if (person.manages) must("assign managers", await admin.from("department_managers").insert({ profile_id: ids[person.key], department_id: deptIds[person.manages] }).select("profile_id"));
  }
  for (const person of PEOPLE) {
    const lead = PEOPLE.find((p) => p.manages && p.manages === person.dept && p.key !== person.key);
    const supervisor = lead ? ids[lead.key] : person.manages ? ids.owner : null;
    if (supervisor) must("assign supervisors", await admin.from("member_supervisors").insert({ member_id: ids[person.key], supervisor_id: supervisor }).select("member_id"));
  }

  // Shifts and leave years, so Attendance has its usual shape.
  for (const person of everyone) {
    must("assign shifts", await admin.from("shift_assignments").insert({ org_id: orgId, profile_id: ids[person.key], shift_type: "fulltime", effective_from: person.since, created_by: ids.owner }).select("id"));
    await ensureLeaveBalanceRecord(admin, ids[person.key], orgId, firstOfMonthContaining(person.since)).catch(() => null);
  }

  // The default report template (as a new organization gets).
  const template = must("create the report template", await admin.from("report_templates").insert({
    organization_id: orgId, name: "Daily report", description: "Used by everyone without a template of their own or their department's.", is_default: true, created_by: ids.owner,
  }).select("id").single()) as { id: string };
  must("add template fields", await admin.from("template_fields").insert([
    { template_id: template.id, key: "content", label: "Accomplishments", placeholder: "What did you work on today?", field_type: "textarea", is_required: true, is_preview: true, field_order: 0 },
    { template_id: template.id, key: "blockers", label: "Blockers", placeholder: "Anything in your way?", field_type: "textarea", is_required: false, is_preview: false, field_order: 1 },
    { template_id: template.id, key: "additional_notes", label: "Tomorrow's plan", placeholder: "What are you planning for tomorrow?", field_type: "textarea", is_required: false, is_preview: false, field_order: 2 },
  ]).select("id"));

  // Three weeks of reports and attendance.
  const days = workdays(15);
  const leaveDays: Record<string, string> = { tom: days[6], mei: days[10] };
  const reports: Record<string, unknown>[] = [];
  const attendance: Record<string, unknown>[] = [];
  for (const person of everyone) {
    const pool = WORK[person.key === "owner" ? "Leadership" : (person.dept as string)];
    for (const day of days) {
      const isToday = day === TODAY;
      if (leaveDays[person.key] === day) {
        attendance.push({ org_id: orgId, profile_id: ids[person.key], date: day, status: "leave", check_in_time: null, source: "manual", recorded_by: ids.priya, fine_amount: 0, leave_deducted: 1 });
        continue;
      }
      if (person.partTime && weekday(day) === 5) continue;
      // Today: about half have reported so far, the owner included.
      const reports_today = isToday ? person.key === "owner" || chance(0.55) : chance(person.diligence);
      if (reports_today) {
        const late = !isToday && chance(0.06);
        const hh = late ? 17 : 15 + Math.floor(rand() * 2);
        const content = [pick(pool.done), chance(0.6) ? pick(pool.done) : null].filter(Boolean).join("\n");
        const blockers = pool.blockers.length && chance(0.2) ? pick(pool.blockers) : "";
        const next = pick(pool.next);
        reports.push({
          author_id: ids[person.key], report_date: day, content, blockers, additional_notes: next, template_id: template.id,
          field_responses: { content, blockers, additional_notes: next },
          submitted_at: isToday ? ago(10 + Math.floor(rand() * 200)) : at(day, hh, late ? 20 + Math.floor(rand() * 30) : Math.floor(rand() * 55)),
          created_at: isToday ? ago(5) : at(day, hh, 0),
        });
      }
      if (isToday && !reports_today && chance(0.3)) continue; // not in yet
      const status = person.remote ? "work_from_home" : chance(0.08) ? "late_minor" : "present";
      attendance.push({
        org_id: orgId, profile_id: ids[person.key], date: day, status,
        check_in_time: person.remote ? null : status === "late_minor" ? `09:${20 + Math.floor(rand() * 9)}:00` : `08:${45 + Math.floor(rand() * 14)}:00`,
        source: person.remote ? "report" : "qr", recorded_by: null, fine_amount: 0, leave_deducted: 0,
      });
    }
  }
  must("add reports", await admin.from("daily_reports").insert(reports).select("id"));
  must("add attendance", await admin.from("attendance_records").insert(attendance).select("id"));
  must("add leave", await admin.from("leave_requests").insert([
    { org_id: orgId, profile_id: ids.tom, date: leaveDays.tom, type: "full_day", informed: true, status: "approved", notes: "Family wedding", reviewed_by: ids.priya, reviewed_at: at(addDays(leaveDays.tom, -3), 10, 0), requested_at: at(addDays(leaveDays.tom, -5), 9, 0) },
    { org_id: orgId, profile_id: ids.mei, date: leaveDays.mei, type: "full_day", informed: true, status: "approved", notes: "Dentist", reviewed_by: ids.priya, reviewed_at: at(addDays(leaveDays.mei, -2), 10, 0), requested_at: at(addDays(leaveDays.mei, -4), 9, 0) },
    { org_id: orgId, profile_id: ids.omar, date: addDays(TODAY, isWorkday(addDays(TODAY, 3)) ? 3 : 4), type: "half_day_pm", informed: true, status: "pending", notes: "Moving flat", reviewed_by: null, reviewed_at: null, requested_at: at(addDays(TODAY, -1), 16, 0) },
  ]).select("id"));
  console.log(`  ${reports.length} reports, ${attendance.length} attendance days`);

  // A few reactions and comments on recent reports.
  const recent = must("read reports", await admin.from("daily_reports").select("id, author_id, report_date").in("author_id", Object.values(ids)).gte("report_date", days[10])) as { id: string; author_id: string }[];
  const reactions = recent.filter(() => chance(0.35)).flatMap((r) => [ids.owner, ids.priya, ids.leo].filter((p) => p !== r.author_id && chance(0.6)).map((p) => ({ report_id: r.id, profile_id: p })));
  if (reactions.length) must("add reactions", await admin.from("report_reactions").insert(reactions).select("report_id"));
  const comments = ["Great progress, thanks!", "Nice one. Can you share the link in the channel?", "Let's talk about this in the 1:1.", "Love this, the client will too."];
  const commented = recent.filter(() => chance(0.12)).map((r) => ({ report_id: r.id, author_id: r.author_id === ids.owner ? ids.priya : ids.owner, body: pick(comments) }));
  if (commented.length) must("add comments", await admin.from("report_comments").insert(commented).select("id"));

  // Announcements.
  const notices = must("add announcements", await admin.from("notices").insert([
    { organization_id: orgId, kind: "announcement", title: "Studio closed on 25–26 December", body_md: "The studio is closed for Christmas and Boxing Day. Client emails get an out-of-office reply; urgent issues go to Priya.", created_by: ids.priya, requires_ack: true, pinned_until: addDays(TODAY, 20), published_at: at(addDays(TODAY, -2), 10, 15) },
    { organization_id: orgId, kind: "announcement", title: "Welcome Chloe to the marketing team", body_md: "Chloe joins us part-time as a content writer, working remotely from Lyon. Say hello in the channel!", created_by: ids.owner, requires_ack: false, pinned_until: null, published_at: at(addDays(TODAY, -9), 9, 40) },
    { organization_id: orgId, kind: "announcement", title: "New: client guides are live", body_md: "Every client now has a Guide with rules, brand and contacts. Please read the briefing before working on a client.", created_by: ids.owner, requires_ack: false, pinned_until: null, published_at: at(addDays(TODAY, -5), 14, 0) },
  ]).select("id, requires_ack")) as { id: string; requires_ack: boolean }[];
  must("set notice audiences", await admin.from("notice_audiences").insert(notices.map((n) => ({ notice_id: n.id, kind: "everyone", value: null }))).select("id"));
  const receipts = notices.flatMap((n) => PEOPLE.filter(() => chance(0.7)).map((p) => ({ notice_id: n.id, profile_id: ids[p.key], seen_at: NOW, acknowledged_at: n.requires_ack && chance(0.7) ? NOW : null })));
  must("add receipts", await admin.from("notice_receipts").insert(receipts).select("notice_id"));

  // Handbook.
  const docRows: Record<string, unknown>[] = [
    { organization_id: orgId, kind: "guide", title: "Start here: how we work", slug: "start-here", summary: "Hours, tools, reports and who to ask.", start_here: true, version: 1, owner_id: ids.priya, created_by: ids.priya, published_by: ids.priya, published_at: at("2026-09-01", 10, 0),
      body_md: "## Welcome to Northwind\n\nWe're a small studio for brands that care about craft. This page covers the basics.\n\n### Hours\nCore hours are 10:00–16:00 London time. Remote teammates overlap at least four hours.\n\n### Daily report\nWrite a short report before 17:00: what you did, what's blocking you, and tomorrow's plan.\n\n### Tools\n- Dossier for reports, tasks and clients\n- Figma for design\n- GitHub for code\n\n### Who to ask\nPriya for leave and operations, your lead for everything about your work." },
    { organization_id: orgId, kind: "policy", title: "Leave and time off", slug: "leave-policy", summary: "25 days a year plus bank holidays.", version: 2, requires_ack: true, owner_id: ids.priya, created_by: ids.priya, published_by: ids.priya, published_at: at("2026-10-01", 10, 0),
      body_md: "## Leave\n\n- 25 days a year, plus UK bank holidays.\n- Request leave in Dossier at least a week ahead (two days for a half day).\n- Sick? Message your lead before 10:00 and log it when you're back." },
    { organization_id: orgId, kind: "sop", title: "Publishing a client post", slug: "publishing-client-posts", summary: "From draft to live, with approvals.", version: 1, owner_id: ids.hannah, created_by: ids.hannah, published_by: ids.hannah, published_at: at("2026-10-14", 10, 0),
      body_md: "1. Draft the caption and visual from the client's guide.\n2. Move the task to Review; your lead checks brand and tone.\n3. Send to the client and move it to With the client.\n4. When approved, schedule it and move it to Done.\n5. Log the link in the task." },
    { organization_id: orgId, kind: "jd", title: "UI Designer", slug: "ui-designer", summary: "What the role does and how we measure it.", version: 1, jd_designation: "UI Designer", owner_id: ids.leo, created_by: ids.leo, published_by: ids.leo, published_at: at("2026-08-20", 10, 0),
      body_md: "## The role\nDesign interfaces and marketing pages for our clients, from first sketch to developer handoff.\n\n## You'll be great if\n- You care about type, spacing and detail\n- You can explain your choices to a client\n- You keep Figma files tidy for the next person" },
  ];
  const docs = must("add handbook pages", await admin.from("handbook_docs").insert(sameKeys(docRows, { start_here: false, requires_ack: false, jd_designation: null })).select("id")) as { id: string }[];
  must("set handbook audiences", await admin.from("handbook_doc_audiences").insert(docs.map((d) => ({ doc_id: d.id, kind: "everyone", value: null }))).select("id"));

  // Tasks on the department boards.
  const taskRows = [
    { title: "Design system: document the new tokens", dept: "Design", owner: "aisha", status: "in_progress", priority: "high", due: 2, steps: ["Colours", "Type scale", "Spacing", "Publish to the library"], doneSteps: 2 },
    { title: "Motion guidelines for client reels", dept: "Design", owner: "tom", status: "todo", priority: "normal", due: 6 },
    { title: "Portfolio case study: Harbor & Pine", dept: "Design", owner: "leo", status: "in_progress", priority: "normal", due: 9 },
    { title: "Upgrade the studio site to the new framework", dept: "Development", owner: "daniel", status: "in_progress", priority: "normal", due: 4, steps: ["Upgrade packages", "Fix type errors", "Deploy preview"], doneSteps: 1 },
    { title: "Set up error alerts for client sites", dept: "Development", owner: "sofia", status: "done", priority: "high", due: -3 },
    { title: "Staging database is slow", dept: "Development", owner: "mei", status: "blocked", priority: "urgent", due: 1, blocked: "Waiting for the hosting provider to resize the instance." },
    { title: "Q1 content plan for the studio's own channels", dept: "Marketing", owner: "hannah", status: "todo", priority: "normal", due: 12 },
    { title: "Write 3 LinkedIn posts about the Atlas launch", dept: "Marketing", owner: "chloe", status: "in_progress", priority: "normal", due: 3 },
    { title: "Monthly reports pack for all clients", dept: "Client Services", owner: "ethan", status: "todo", priority: "high", due: 2 },
    { title: "Update the onboarding checklist", dept: "Client Services", owner: "priya", status: "done", priority: "low", due: -6 },
    { title: "Book the team Christmas lunch", dept: null, owner: "priya", status: "todo", priority: "low", due: 10 },
  ];
  for (const [i, t] of taskRows.entries()) {
    const task = must(`add task ${t.title}`, await admin.from("tasks").insert({
      organization_id: orgId, title: t.title, status: t.status, priority: t.priority, owner_id: ids[t.owner], department_id: t.dept ? deptIds[t.dept] : null,
      due_date: addDays(TODAY, t.due), blocked_reason: t.blocked ?? null, position: i + 1, created_by: t.owner === "priya" ? ids.owner : ids.priya,
      done_at: t.status === "done" ? at(addDays(TODAY, t.due), 15, 0) : null, created_at: at(addDays(TODAY, -10 + i), 10, 0),
    }).select("id").single()) as { id: string };
    if (t.steps) must("add steps", await admin.from("task_steps").insert(t.steps.map((title, n) => ({ task_id: task.id, title, done: n < (t.doneSteps ?? 0), position: n + 1 }))).select("id"));
    must("add task event", await admin.from("task_updates").insert({ task_id: task.id, author_id: t.owner === "priya" ? ids.owner : ids.priya, kind: "event", body: "created this task", meta: { event: "created" } }).select("id"));
  }

  // Hiring and the careers site.
  must("save the careers site", await admin.from("hiring_site").insert({
    organization_id: orgId,
    updated_by: ids.priya,
    settings: {
      brandName: ORG_NAME,
      mainSiteUrl: null,
      colors: { primary: "#0F766E", onPrimary: "#FFFFFF", background: "#FFFFFF", surface: "#EEF7F5", text: "#14201E", muted: "#55625F", heroFrom: "#14B8A6", heroTo: "#0F3D3A", onHero: "#FFFFFF" },
      hero: { eyebrow: "Careers", headline: "Make things people love", accent: "Design, development & marketing roles", intro: "Northwind is a small studio in Manchester working with brands that care about craft. Pick a role below: applying takes about five minutes." },
      perksTitle: "Why Northwind",
      perks: [
        { title: "Work that ships", text: "Real client projects from your first week, reviewed by people who care." },
        { title: "Four-day Fridays", text: "Fridays finish at 13:00, every week." },
        { title: "Remote-friendly", text: "Studio in Manchester, teammates across Europe." },
      ],
      links: [],
      seo: { title: "Careers at Northwind Studio", description: "Open roles at Northwind Studio, a design and marketing studio in Manchester." },
    },
  }).select("organization_id"));

  const openings = must("add roles", await admin.from("hiring_openings").insert([
    { organization_id: orgId, title: "Senior Product Designer", slug: "senior-product-designer", work_type: "remote", position_types: ["full_time"], status: "open", draft_questions: [], created_by: ids.priya,
      description: "Lead design on client products from discovery to launch. You'll work with our developers and account team, and help shape the studio's design system." },
    { organization_id: orgId, title: "Marketing Intern", slug: "marketing-intern", work_type: "onsite", position_types: ["internship"], status: "open", draft_questions: [], created_by: ids.priya,
      description: "Six months in the studio learning social, content and paid campaigns on real client accounts, with a mentor." },
  ]).select("id, title")) as { id: string; title: string }[];
  const [designer, intern] = openings;
  const applicants = [
    { o: designer, name: "Nadia Kowalski", city: "Kraków", stage: "interviewed", rating: 9, score: 88, rec: "interview", star: true, salary: 4200, when: "In a month" },
    { o: designer, name: "Samuel Achebe", city: "Leeds", stage: "shortlisted", rating: 8, score: 81, rec: "interview", star: true, salary: 4000, when: "Within 2 weeks" },
    { o: designer, name: "Lucía Moreno", city: "Valencia", stage: "shortlisted", rating: 7, score: 76, rec: "interview", salary: 3800, when: "In a month" },
    { o: designer, name: "Henrik Larsen", city: "Copenhagen", stage: "reviewed", rating: 6, score: 64, rec: "review", salary: 4800, when: "Immediately" },
    { o: designer, name: "Grace Liu", city: "London", stage: "applied", score: 72, rec: "review", salary: 4100, when: "Within 2 weeks" },
    { o: designer, name: "Marco Bianchi", city: "Milan", stage: "rejected", rating: 3, score: 38, rec: "reject", salary: 5200, when: "In 2 months" },
    { o: intern, name: "Amelia Turner", city: "Manchester", stage: "interviewed", rating: 8, score: 79, rec: "interview", star: true, salary: 1400, when: "January" },
    { o: intern, name: "Yusuf Demir", city: "Salford", stage: "shortlisted", rating: 7, score: 74, rec: "interview", salary: 1300, when: "Immediately" },
    { o: intern, name: "Isla Murray", city: "Stockport", stage: "second_priority", rating: 6, score: 61, rec: "review", salary: 1400, when: "January" },
    { o: intern, name: "Kwame Mensah", city: "Manchester", stage: "reviewed", score: 58, rec: "review", salary: 1200, when: "Within 2 weeks" },
    { o: intern, name: "Sofia Rossi", city: "Bolton", stage: "applied", score: 66, rec: "review", salary: 1300, when: "January" },
    { o: intern, name: "Ben Carter", city: "Oldham", stage: "applied", salary: 1200, when: "Immediately" },
  ];
  must("add applicants", await admin.from("hiring_applications").insert(applicants.map((a, i) => ({
    organization_id: orgId, opening_id: a.o.id, source: "form", stage: a.stage, rating: a.rating ?? null,
    position_type: a.o === intern ? "internship" : "full_time", applied_role: a.o.title,
    full_name: a.name, email: `${a.name.toLowerCase().replace(/[^a-z]+/g, ".")}@applicants.${DOMAIN}`, city: a.city,
    channel: pick(["LinkedIn", "Careers site", "Referral", "Instagram"]), expected_salary: a.salary, start_when: a.when,
    answers: {}, ai_score: a.score ?? null, ai_recommendation: a.rec ?? null,
    submitted_at: at(addDays(TODAY, -2 - i * 2), 10 + (i % 7), (i * 7) % 60),
    starred_at: a.star ? NOW : null, starred_by: a.star ? ids.priya : null,
    opened_at: a.stage === "applied" ? null : NOW, opened_by: a.stage === "applied" ? null : ids.priya,
  }))).select("id"));
  console.log(`  2 roles, ${applicants.length} applicants`);

  // Clients.
  interface ClientSeed {
    name: string; contact: string; location: string; currency: string; services: string[]; summary: string; industry: string; started: string; scores: number[];
    crew: [string, "lead" | "member", string][];
    colors: [string, string, string][]; fonts: [string, string][]; voice: string;
    rules: [string, string, boolean][];
    service: { name: string; type: string; amount: number; plan: string; qty: number; discipline: string; assignee: string };
  }
  const clientsSeed: ClientSeed[] = [
    { name: "Harbor & Pine Coffee", contact: "Ruth Ellison", location: "Manchester, UK", currency: "GBP", services: ["Social media", "Website"], summary: "Independent coffee roaster with two cafés.", industry: "Food & drink", started: "2025-03-01", scores: [5, 5, 4, 4],
      crew: [["ethan", "lead", "account"], ["omar", "member", "social"], ["aisha", "member", "design"], ["daniel", "member", "dev"]],
      colors: [["#1F3A33", "Pine", "Primary"], ["#C8A27A", "Crema", "Accent"], ["#F6F1EA", "Oat", "Background"]], fonts: [["Fraunces", "Headings"], ["Inter", "Body"]],
      voice: "Warm, local and a little playful. Talk like a barista who knows your order.",
      rules: [["Never show coffee in paper cups: the cafés only use ceramic and reusable cups.", "everyone", true], ["Posts go out at 7:30 or 12:00, when the cafés are busiest.", "social", false]],
      service: { name: "Social media management", type: "social", amount: 1200, plan: "Instagram & TikTok posts", qty: 12, discipline: "social", assignee: "omar" } },
    { name: "Lumen Health Clinics", contact: "Dr. Anika Shah", location: "Leeds, UK", currency: "GBP", services: ["Paid ads", "Content"], summary: "Three private physiotherapy clinics in West Yorkshire.", industry: "Healthcare", started: "2025-09-01", scores: [4, 4, 3, 3],
      crew: [["priya", "lead", "account"], ["hannah", "member", "ads"], ["chloe", "member", "content"]],
      colors: [["#2563EB", "Lumen blue", "Primary"], ["#E0F2FE", "Sky", "Background"]], fonts: [["Manrope", "Headings and body"]],
      voice: "Calm, clear and reassuring. Plain English, never clinical jargon.",
      rules: [["No before/after photos of patients, ever.", "everyone", true], ["Every ad links to the booking page, not the homepage.", "ads", false]],
      service: { name: "Paid ads and content", type: "ads", amount: 1800, plan: "Blog articles", qty: 4, discipline: "content", assignee: "chloe" } },
    { name: "Atlas Outdoor Co.", contact: "Mason Reed", location: "Denver, USA", currency: "USD", services: ["Website", "SEO"], summary: "Outdoor gear brand moving its store to a new platform.", industry: "Retail", started: "2026-06-01", scores: [5, 4, 5, 4],
      crew: [["sofia", "lead", "dev"], ["mei", "member", "dev"], ["leo", "member", "design"], ["ethan", "member", "account"]],
      colors: [["#B45309", "Canyon", "Primary"], ["#1C1917", "Basalt", "Text"], ["#FAFAF9", "Snow", "Background"]], fonts: [["Archivo", "Headings"], ["Source Sans 3", "Body"]],
      voice: "Confident and outdoorsy. Short sentences, real places, no hype.",
      rules: [["Product photos must show the gear in use outdoors, not on white.", "design", true]],
      service: { name: "Store rebuild and SEO", type: "web", amount: 6500, plan: "Store pages", qty: 6, discipline: "dev", assignee: "mei" } },
  ];

  const clientIds: string[] = [];
  for (const c of clientsSeed) {
    const values = c.scores;
    const score = Math.round(((values.reduce((a, b) => a + b, 0) / values.length - 1) / 4) * 100);
    const status = score >= 70 ? "healthy" : score >= 45 ? "watch" : "at_risk";
    const client = must(`add ${c.name}`, await admin.from("clients").insert({
      organization_id: orgId, name: c.name, status: "active", contact_name: c.contact, email: `${c.contact.toLowerCase().replace(/[^a-z]+/g, ".").replace(/^\.|\.$/g, "")}@clients.${DOMAIN}`,
      location: c.location, currency: c.currency, services: [...c.services], summary: c.summary, started_on: c.started, created_by: ids.owner,
      health_score: score, health_status: status, health_updated_at: at(addDays(TODAY, -4), 11, 0), last_activity_at: NOW, briefing_updated_at: at(addDays(TODAY, -6), 10, 0),
      created_at: at(c.started, 10, 0),
    }).select("id").single()) as { id: string };
    const clientId = client.id;
    clientIds.push(clientId);

    must("add crew", await admin.from("client_managers").insert(c.crew.map(([key, role, discipline]) => ({ client_id: clientId, profile_id: ids[key], role, discipline, vault: role === "lead", invoices: key === "priya" }))).select("client_id"));
    must("add contact", await admin.from("client_contacts").insert({ organization_id: orgId, client_id: clientId, name: c.contact, role: "Owner", email: `${c.contact.toLowerCase().replace(/[^a-z]+/g, ".").replace(/^\.|\.$/g, "")}@clients.${DOMAIN}`, preferred_channel: "email", approves: ["content", "invoices"], is_primary: true, position: 1 }).select("id"));
    must("add channels", await admin.from("client_channels").insert([
      { organization_id: orgId, client_id: clientId, platform: "website", handle: null, url: `https://${c.name.toLowerCase().replace(/[^a-z]+/g, "")}.example`, position: 1 },
      { organization_id: orgId, client_id: clientId, platform: "instagram", handle: c.name.toLowerCase().replace(/[^a-z]+/g, ""), url: null, position: 2 },
    ]).select("id"));
    must("add brand", await admin.from("client_brand").insert({ client_id: clientId, organization_id: orgId, version: 1, updated_by: ids.owner, data: {
      colors: c.colors.map(([hex, name, role]) => ({ hex, name, role })), fonts: c.fonts.map(([name, usage]) => ({ name, usage, url: null })),
      voice: { summary: c.voice, do: [], dont: [], notes: null }, imagery: null, links: [], assets: [],
    } }).select("client_id"));
    must("add rules", await admin.from("client_rules").insert(c.rules.map(([body, discipline, pinned], i) => ({ organization_id: orgId, client_id: clientId, body, discipline, pinned, position: i + 1, created_by: ids.owner }))).select("id"));
    must("add guide sections", await admin.from("client_sections").insert([
      { client_id: clientId, section: "business", version: 1, updated_by: ids.owner, content: { about: c.summary, industry: c.industry } },
    ]).select("id"));

    const s = c.service;
    const service = must("add service", await admin.from("client_services").insert({ organization_id: orgId, client_id: clientId, name: s.name, type: s.type, status: "active", starts_on: c.started, lead_id: ids[c.crew[0][0]], position: 1, created_by: ids.owner }).select("id").single()) as { id: string };
    must("add price", await admin.from("client_service_prices").insert({ service_id: service.id, client_id: clientId, amount: s.amount, currency: c.currency, cycle: s.type === "web" ? "project" : "monthly", invoice_label: s.name }).select("service_id"));
    const plan = must("add plan", await admin.from("client_deliverable_plans").insert({ organization_id: orgId, client_id: clientId, service_id: service.id, title: s.plan, quantity: s.qty, cadence: "monthly", discipline: s.discipline, assignee_id: ids[s.assignee], active: true, position: 1 }).select("id").single()) as { id: string };

    // This month's deliverables, spread across the board.
    const stages = ["delivered", "approved", "client_review", "changes", "internal_review", "in_progress", "in_progress", "todo", "todo", "todo", "todo", "todo"] as const;
    const count = Math.min(s.qty, 8);
    const deliverables = Array.from({ length: count }, (_, i) => {
      const stage = stages[Math.min(i, stages.length - 1)];
      const status = stage === "todo" ? "todo" : stage === "delivered" || stage === "approved" ? "done" : "in_progress";
      return {
        organization_id: orgId, title: `${s.plan.replace(/s$/, "")} ${i + 1} · ${new Date(`${PERIOD}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" })}`,
        status, stage, priority: "normal", labels: [], owner_id: i === count - 1 ? null : ids[i % 3 === 2 ? c.crew[1][0] : s.assignee],
        due_date: addDays(TODAY, -8 + i * 3), position: i + 1, created_by: ids.owner, client_id: clientId, service_id: service.id, plan_id: plan.id,
        period: PERIOD, plan_seq: i + 1, revisions: stage === "changes" ? 1 : 0, done_at: status === "done" ? at(addDays(TODAY, -6 + i), 15, 0) : null,
      };
    });
    must("add deliverables", await admin.from("tasks").insert(deliverables).select("id"));

    // Feedback and the timeline.
    must("add feedback", await admin.from("client_feedback").insert({ organization_id: orgId, client_id: clientId, entry_date: addDays(TODAY, -4), author_id: ids[c.crew[0][0]],
      scores: { responsiveness: values[0], satisfaction: values[1], payment: values[2], scope: values[3], highlights: "Happy with the last round of work.", concerns: "" }, notes: "" }).select("id"));
    const note = must("add update", await admin.from("client_notes").insert({ organization_id: orgId, client_id: clientId, author_id: ids[c.crew[0][0]], kind: "meeting",
      body: c.name.includes("Coffee") ? "Monthly call with Ruth: loves the new menu page. Wants a loyalty card concept before the second café opens in February."
        : c.name.includes("Lumen") ? "Anika asked to pause the knee-pain ads over Christmas and push the January new-year campaign instead."
        : "Mason confirmed the store launch for mid-January. Photos for the winter range arrive next week.",
      pinned: c.name.includes("Coffee"), created_at: at(addDays(TODAY, -1), 14, 30) }).select("id").single()) as { id: string };
    must("add timeline", await admin.from("client_events").insert(sameKeys([
      { organization_id: orgId, client_id: clientId, type: "client.created", kind: "client", importance: "milestone", actor_id: ids.owner, actor_name: OWNER.name, data: { status: "active", currency: c.currency }, created_at: at(c.started, 10, 0) },
      { organization_id: orgId, client_id: clientId, type: "deliverables.created", kind: "work", importance: "normal", actor_id: null, actor_name: null, data: { count, period: PERIOD }, created_at: at(`${PERIOD}-01`, 6, 0) },
      { organization_id: orgId, client_id: clientId, type: "deliverable.approved", kind: "work", importance: "milestone", actor_id: ids[c.crew[0][0]], actor_name: PEOPLE.find((p) => p.key === c.crew[0][0])?.name, entity_type: "task", data: { title: deliverables[1]?.title ?? s.plan, from: "client_review", to: "approved" }, created_at: at(addDays(TODAY, -3), 16, 10) },
      { organization_id: orgId, client_id: clientId, type: "note.posted", kind: "note", importance: "normal", actor_id: ids[c.crew[0][0]], actor_name: PEOPLE.find((p) => p.key === c.crew[0][0])?.name, entity_type: "note", entity_id: note.id, data: { kind: "meeting" }, created_at: at(addDays(TODAY, -1), 14, 30) },
      { organization_id: orgId, client_id: clientId, type: "rule.added", kind: "brand", importance: "normal", actor_id: ids.owner, actor_name: OWNER.name, data: { body: c.rules[0][0], discipline: c.rules[0][1] }, created_at: at(addDays(TODAY, -6), 10, 0) },
    ], { entity_type: null, entity_id: null, sensitive: false })).select("id"));
  }
  console.log(`  ${clientsSeed.length} clients with crew, guides, services and this month's work`);

  // Invoices (one paid, one sent) and a proposal.
  const [harbor, lumen, atlas] = clientIds;
  const year = TODAY.slice(0, 4);
  const invoices = [
    { client: harbor, number: `NW-${year}-014`, currency: "GBP", status: "paid", issue: addDays(TODAY, -24), items: [["Social media management · October", 1, 1200], ["Menu page design and build", 1, 950]], paid: addDays(TODAY, -12) },
    { client: lumen, number: `NW-${year}-015`, currency: "GBP", status: "sent", issue: addDays(TODAY, -5), items: [["Paid ads management · November", 1, 1800], ["Blog articles", 4, 120]] },
  ];
  for (const inv of invoices) {
    const subtotal = inv.items.reduce((sum, [, q, p]) => sum + Number(q) * Number(p), 0);
    const tax = Math.round(subtotal * 0.2 * 100) / 100;
    const row = must(`add invoice ${inv.number}`, await admin.from("invoices").insert({
      organization_id: orgId, client_id: inv.client, number: inv.number, currency: inv.currency, status: inv.status, issue_date: inv.issue, due_date: addDays(inv.issue, 14),
      subtotal, discount_amount: 0, tax_rate: 20, tax_amount: tax, total: subtotal + tax, notes: "Thank you for your business.",
      sent_at: at(inv.issue, 11, 0), send_count: 1, paid_at: inv.paid ? at(inv.paid, 9, 30) : null, created_by: ids.priya, period: null,
    }).select("id").single()) as { id: string };
    must("add invoice lines", await admin.from("invoice_items").insert(inv.items.map(([description, quantity, unit], i) => ({ invoice_id: row.id, position: i + 1, description, quantity, unit_price: unit, amount: Number(quantity) * Number(unit) }))).select("id"));
    must("add invoice events", await admin.from("client_events").insert({ organization_id: orgId, client_id: inv.client, type: inv.status === "paid" ? "invoice.paid" : "invoice.sent", kind: "money", importance: inv.status === "paid" ? "milestone" : "normal", actor_id: ids.priya, actor_name: "Priya Nair", entity_type: "invoice", entity_id: row.id, data: { number: inv.number, total: `${inv.currency} ${(subtotal + tax).toFixed(2)}` }, sensitive: false, created_at: at(inv.paid ?? inv.issue, 11, 0) }).select("id"));
  }
  const block = () => randomUUID();
  must("add proposal", await admin.from("client_documents").insert({
    organization_id: orgId, client_id: atlas, kind: "proposal", title: "Winter campaign 2026", status: "sent", version: 1, created_by: ids.priya, sent_at: at(addDays(TODAY, -3), 15, 0), send_count: 1,
    blocks: [
      { id: block(), type: "heading", text: "Winter campaign for Atlas Outdoor" },
      { id: block(), type: "paragraph", text: "A six-week campaign around the new store launch: a landing page, paid social and a weekly email, built around real trips with the winter range." },
      { id: block(), type: "list", items: ["Landing page for the winter range", "Paid social on Instagram and Meta", "Six weekly emails", "Weekly results report"] },
      { id: block(), type: "pricing", currency: "USD", rows: [{ label: "Landing page design and build", amount: 3200 }, { label: "Paid social management (6 weeks)", amount: 2400 }, { label: "Email design and copy", amount: 1200 }], note: "Ad spend is billed separately at cost." },
    ],
  }).select("id"));
  console.log("  2 invoices and a proposal");

  console.log(`\n✓ ${ORG_NAME} is ready. Switch to it from the account menu (Organizations).`);
  console.log(`  Remove it with: npx tsx scripts/seed-showcase.ts --remove --confirm ${ORG_SLUG}`);
}

/* ------------------------------------------------------------------- remove */

async function removeAll() {
  const org = must("look for the organization", await admin.from("organizations").select("id, name, slug").eq("slug", ORG_SLUG).maybeSingle()) as { id: string; name: string; slug: string } | null;
  if (!org) {
    console.log(`Nothing to remove: no organization "${ORG_SLUG}".`);
    return;
  }
  if (org.name !== ORG_NAME) fail("remove", `the organization at "${ORG_SLUG}" is called "${org.name}", not "${ORG_NAME}". Not touching it.`);
  const orgId = org.id;

  const profiles = must("read profiles", await admin.from("profiles").select("id, user_id, full_name").eq("organization_id", orgId)) as { id: string; user_id: string; full_name: string }[];
  const deleteAccounts: string[] = [];
  const keepAccounts: string[] = [];
  for (const p of profiles) {
    const { data, error } = await admin.auth.admin.getUserById(p.user_id);
    if (error || !data.user) fail("read an account", error?.message);
    const others = must("check memberships", await admin.from("profiles").select("id").eq("user_id", p.user_id).neq("organization_id", orgId)) as { id: string }[];
    if (data.user.email?.endsWith(`@${DOMAIN}`) && others.length === 0) deleteAccounts.push(p.user_id);
    else if (others.length > 0) keepAccounts.push(p.user_id);
    else fail("remove", `${p.full_name} has a real account that belongs only to this organization. Not removing anything.`);
  }

  // The kept accounts (the owner) leave Northwind; their last-used organization moves back.
  for (const userId of keepAccounts) {
    const { data } = await admin.auth.admin.getUserById(userId);
    const meta = (data.user?.app_metadata ?? {}) as Record<string, unknown>;
    if (meta.active_org === orgId) {
      const other = must("find another membership", await admin.from("profiles").select("id, organization_id").eq("user_id", userId).neq("organization_id", orgId).limit(1).maybeSingle()) as { id: string; organization_id: string } | null;
      await admin.auth.admin.updateUserById(userId, { app_metadata: { ...meta, active_org: other?.organization_id ?? null, active_profile: other?.id ?? null } });
    }
  }

  // Profiles go first (their reports, attendance, leave, unlocks… cascade), then
  // the departments, the demo accounts, and the organization with everything else.
  must("remove profiles", await admin.from("profiles").delete().eq("organization_id", orgId).select("id"));
  must("remove departments", await admin.from("departments").delete().eq("organization_id", orgId).select("id"));
  for (const userId of deleteAccounts) {
    const { error } = await admin.auth.admin.deleteUser(userId);
    if (error) fail("delete a demo account", error.message);
  }
  must("remove the organization", await admin.from("organizations").delete().eq("id", orgId).select("id"));

  const left = must("check", await admin.from("organizations").select("id").eq("id", orgId).maybeSingle());
  const strays = (await allUsers()).filter((u) => u.email?.endsWith(`@${DOMAIN}`));
  if (left || strays.length) fail("check", `still there: ${left ? "the organization" : ""} ${strays.length ? `${strays.length} demo accounts` : ""}`);
  console.log(`✓ Removed ${ORG_NAME}: ${deleteAccounts.length} demo accounts deleted, ${keepAccounts.length} real account kept (its Northwind profile removed).`);
}

/* --------------------------------------------------------------------- main */

const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? (args[i + 1] ?? "") : null;
};

if (args.includes("--remove")) {
  if (flag("--confirm") !== ORG_SLUG) fail("remove", `add --confirm ${ORG_SLUG} to delete the demo organization`);
  removeAll().catch((e) => fail("remove", e instanceof Error ? e.message : String(e)));
} else {
  seedAll(flag("--owner") || null).catch((e) => fail("seed", e instanceof Error ? e.message : String(e)));
}

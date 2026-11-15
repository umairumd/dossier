/**
 * Temporary accounts for checking the member and manager views.
 *
 *   npm run test-accounts -- create    two accounts and a "QA Test" department
 *   npm run test-accounts -- delete    removes them again
 *
 * It works on whichever Supabase project .env.local points at. The accounts
 * are real rows there: they show up in rosters and counts until deleted, so
 * delete them when the check is done.
 *
 * Sign-in details are written to _handoff/tmp/test-accounts.json (ignored by
 * git) and are not printed.
 */
import { randomBytes } from "node:crypto";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { initEnv } from "./lib/load-env";

initEnv(["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"]);

const DEPARTMENT = "QA Test";
const OUT_DIR = resolve(__dirname, "../_handoff/tmp");
const OUT_FILE = resolve(OUT_DIR, "test-accounts.json");
const ACCOUNTS = [
  { email: "qa-manager@dossier.test", fullName: "Test Manager", role: "manager", designation: "Test account" },
  { email: "qa-member@dossier.test", fullName: "Test Member", role: "member", designation: "Test account" },
] as const;

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { autoRefreshToken: false, persistSession: false },
});

function fail(step: string, message: string | undefined): never {
  console.error(`Failed to ${step}: ${message ?? "unknown error"}`);
  process.exit(1);
}

async function findUserIds(): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  for (let page = 1; page <= 20; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) fail("list accounts", error.message);
    for (const user of data.users) {
      if (user.email && ACCOUNTS.some((account) => account.email === user.email)) found.set(user.email, user.id);
    }
    if (data.users.length < 200) break;
  }
  return found;
}

async function remove() {
  const ids = await findUserIds();
  await admin.from("departments").delete().eq("name", DEPARTMENT);
  for (const [email, id] of ids) {
    const { error } = await admin.auth.admin.deleteUser(id);
    if (error) fail(`delete ${email}`, error.message);
    console.log(`Deleted ${email}`);
  }
  rmSync(OUT_FILE, { force: true });
  console.log(ids.size === 0 ? "No test accounts found." : "Test accounts and the QA Test department are gone.");
}

async function create() {
  if ((await findUserIds()).size > 0) {
    console.error("Test accounts already exist. Run: npm run test-accounts -- delete");
    process.exit(1);
  }
  const { data: org, error: orgError } = await admin
    .from("organizations")
    .select("id")
    .order("created_at")
    .limit(1)
    .maybeSingle();
  if (orgError || !org) fail("find the organization", orgError?.message);

  const created: { email: string; password: string; role: string; id: string }[] = [];
  for (const account of ACCOUNTS) {
    const password = `${randomBytes(18).toString("base64url")}aA1!`;
    const { data, error } = await admin.auth.admin.createUser({
      email: account.email,
      password,
      email_confirm: true,
      user_metadata: { full_name: account.fullName },
    });
    if (error || !data.user) fail(`create ${account.email}`, error?.message);
    const { error: profileError } = await admin
      .from("profiles")
      .update({
        full_name: account.fullName,
        role: account.role,
        designation: account.designation,
        organization_id: org.id,
        has_onboarded: true,
        is_reporting: true,
      })
      .eq("id", data.user.id);
    if (profileError) fail(`set up ${account.email}`, profileError.message);
    created.push({ email: account.email, password, role: account.role, id: data.user.id });
  }

  const manager = created.find((account) => account.role === "manager")!;
  const { data: department, error: departmentError } = await admin
    .from("departments")
    .insert({ name: DEPARTMENT, organization_id: org.id, manager_id: manager.id })
    .select("id")
    .single();
  if (departmentError || !department) fail("create the QA Test department", departmentError?.message);
  const { error: linkError } = await admin
    .from("profile_departments")
    .insert(created.map((account) => ({ profile_id: account.id, department_id: department.id })));
  if (linkError) fail("add them to the department", linkError.message);

  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(
    OUT_FILE,
    JSON.stringify(created.map(({ email, password, role }) => ({ email, password, role })), null, 2),
  );
  console.log(`Created ${created.map((account) => account.email).join(" and ")}.`);
  console.log("Sign-in details are in _handoff/tmp/test-accounts.json.");
  console.log("Remove them with: npm run test-accounts -- delete");
}

const command = process.argv[2];
if (command === "create") void create();
else if (command === "delete") void remove();
else {
  console.error("Usage: npm run test-accounts -- create | delete");
  process.exit(1);
}

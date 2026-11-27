// The people who run Dossier itself, as opposed to owners of one
// organization in it. They see what belongs to no organization: server
// errors and platform emails (error alerts, tests) in the System log, and the
// shared daily email allowance.
//
// PLATFORM_ADMIN_EMAILS is a comma-separated list of account emails. While
// it is unset, every owner and admin counts (callers check that role first),
// which is how Dossier behaved with a single organization. Set it once other
// companies sign up, so their owners see only their own organization.
// Server only.

export function isPlatformOperator(email: string | null | undefined): boolean {
  const list = (process.env.PLATFORM_ADMIN_EMAILS ?? "")
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
  if (list.length === 0) return true;
  if (!email) return false;
  return list.includes(email.trim().toLowerCase());
}

/** Shared destination for a notification. The nav bell and the hero list both use this. */
export function resolveNotificationUrl(
  type: string,
  entityType: string | null,
  entityId: string | null,
): string | null {
  if (entityType === "employee" && entityId) return `/people/${entityId}`;
  if (entityType === "client" && entityId) return `/clients/${entityId}`;
  if (entityType === "client_activity" && entityId) return `/clients/${entityId}/activity`;
  if (entityType === "client_work" && entityId) return `/clients/${entityId}/work`;
  if (entityType === "client_profile" && entityId) return `/clients/${entityId}/guide`;
  if (entityType === "client_brand" && entityId) return `/clients/${entityId}/guide#brand`;
  if (entityType === "leave_request" && entityId) return `/attendance`;
  if (entityType === "report" && entityId) return `/reports?view=${entityId}`;
  if (entityType === "handbook_doc" && entityId) return `/handbook/${entityId}`;
  if (entityType === "notice" && entityId) return `/announcements#notice-${entityId}`;
  if (entityType === "task" && entityId) return `/tasks?task=${entityId}`;
  if (entityType === "handbook") return "/handbook";
  if (type === "item_awarded" && entityId) return `/settings?buddy=open&wear=${entityId}`;
  if (entityType === "team_report" && entityId) {
    return `/reports/all?report=${entityId}`;
  }

  switch (type) {
    case "leave_approved":
    case "leave_rejected":
    case "leave_request_submitted":
    case "leave_balance_adjusted":
      return "/attendance";
    case "report_commented":
    case "report_reaction":
      return entityId ? `/reports?view=${entityId}` : "/reports";
    case "report_deadline":
      return "/?hero=report";
    case "employee_invited":
    case "employee_onboarded":
    case "employee_deactivated":
    case "employee_archived":
      return entityId ? `/people/${entityId}` : "/people";
    case "attendance_fine":
      return "/attendance";
    case "shift_assigned":
    case "template_assigned":
    case "supervisor_assigned":
      return "/attendance";
    case "birthday":
      return "/people/birthdays";
    case "birthday_wish":
      return "/";
    case "profile_updated":
      return "/settings";
    default:
      return null;
  }
}

/** Verb on the hero row. The bell itself has no verb; it uses the same URL. */
export function notificationActionLabel(type: string): string {
  if (type === "report_commented" || type === "team_report_commented") {
    return "Reply";
  }
  if (
    type === "leave_approved" ||
    type === "leave_rejected" ||
    type === "leave_request_submitted"
  ) {
    return "View";
  }
  if (type === "birthday") return "Send wishes";
  if (type === "item_awarded") return "Try it on";
  if (type === "notice_posted") return "Read";
  if (type === "task_commented" || type === "client_mention") return "Reply";
  if (type === "client_rule" || type === "client_briefing") return "Read";
  if (type.startsWith("task_")) return "Open task";
  if (type === "handbook_published" || type === "handbook_reminder") return "Read";
  return "Open";
}

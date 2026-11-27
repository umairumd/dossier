// What someone does on a client. Set per crew seat (Bushra is Design on
// Caremark), used for briefings, rules and deliverable plans.

export const DISCIPLINES = ["design", "social", "dev", "ads", "content", "account"] as const;
export type Discipline = (typeof DISCIPLINES)[number];

/** Rules can also be for everyone on the crew. */
export const RULE_AUDIENCES = ["everyone", ...DISCIPLINES] as const;
export type RuleAudience = (typeof RULE_AUDIENCES)[number];

export const DISCIPLINE_LABEL: Record<RuleAudience, string> = {
  everyone: "Everyone",
  design: "Design",
  social: "Social",
  dev: "Development",
  ads: "Ads",
  content: "Content",
  account: "Account / PM",
};

export function isDiscipline(value: unknown): value is Discipline {
  return typeof value === "string" && (DISCIPLINES as readonly string[]).includes(value);
}

export function isRuleAudience(value: unknown): value is RuleAudience {
  return typeof value === "string" && (RULE_AUDIENCES as readonly string[]).includes(value);
}

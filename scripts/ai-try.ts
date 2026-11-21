/**
 * Tries AI summaries on real reports, without saving anything.
 *
 * By default, one summary per person: a weekly summary for each week, and
 * with more than 7 days one summary of the whole period built from that
 * person's weekly summaries. Then the department's blockers, word for word
 * from the reports (no AI). This is how the app will do it.
 *
 * --team instead tries the earlier department-wide summary.
 *
 * Prints what the model reads, its reply, the checked summary (what the app
 * would save) and the tokens used. Nothing is written to the database.
 *
 *   npm run ai:try                                lists departments
 *   npm run ai:try -- "Marketing"                 last 7 days
 *   npm run ai:try -- "Marketing" --days 28       four weeks, then the month
 *   npm run ai:try -- "Marketing" --dry           the input only, no AI call
 *   npm run ai:try -- "Marketing" --model @cf/openai/gpt-oss-120b
 *   npm run ai:try -- "Marketing" --quiet         hide the input text
 *   npm run ai:try -- "Marketing" --person "Wasif" one person only
 *   npm run ai:try -- "Marketing" --team          the department-wide summary
 *   npm run ai:try -- "Marketing" --extract       each report read into work items, totals in code
 */
import { createClient } from "@supabase/supabase-js";
import { initEnv } from "./lib/load-env";
import type { FieldSnapshotEntry } from "../types/template";

initEnv(["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"]);

const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const AWAY = ["leave", "half_leave", "holiday", "absent"];
const DAY = 24 * 60 * 60 * 1000;
const iso = (date: Date) => date.toISOString().slice(0, 10);

function flag(args: string[], name: string): string | null {
  const at = args.indexOf(name);
  return at >= 0 ? (args[at + 1] ?? null) : null;
}

async function main() {
  const args = process.argv.slice(2);
  const dry = args.includes("--dry");
  const quiet = args.includes("--quiet");
  const team = args.includes("--team");
  const onlyPerson = flag(args, "--person");
  const extract = args.includes("--extract");
  const days = Math.max(1, Math.min(35, Number(flag(args, "--days")) || 7));
  const model = flag(args, "--model");
  if (model) process.env.CF_AI_MODEL = model;
  const name = args.find((arg, index) => !arg.startsWith("--") && !["--days", "--model", "--person"].includes(args[index - 1]));

  const { data: departments } = await supabase.from("departments").select("id, name").order("name");
  if (!name) {
    console.log("Departments:\n" + (departments ?? []).map((d) => `  ${d.name}`).join("\n"));
    console.log('\nRun: npm run ai:try -- "Department name"');
    return;
  }
  const department = (departments ?? []).find((d) => d.name.toLowerCase().includes(name.toLowerCase()));
  if (!department) throw new Error(`No department matches "${name}".`);

  const end = new Date();
  const start = new Date(end.getTime() - (days - 1) * DAY);
  const from = iso(start);
  const to = iso(end);

  const { data: members } = await supabase.from("profile_departments").select("profile_id").eq("department_id", department.id);
  const ids = (members ?? []).map((m) => m.profile_id as string);
  if (ids.length === 0) throw new Error("That department has nobody in it.");

  const [{ data: people }, { data: reports }, { data: away }, { data: done }, { data: overdue }] = await Promise.all([
    supabase.from("profiles").select("id, full_name, designation").in("id", ids),
    supabase
      .from("daily_reports")
      .select("author_id, report_date, template_id, field_responses, field_snapshot, content, blockers, additional_notes")
      .in("author_id", ids)
      .gte("report_date", from)
      .lte("report_date", to),
    supabase.from("attendance_records").select("profile_id, date, status").in("profile_id", ids).in("status", AWAY).gte("date", from).lte("date", to),
    supabase.from("tasks").select("title, owner_id, done_at").in("owner_id", ids).gte("done_at", start.toISOString()).is("archived_at", null),
    supabase.from("tasks").select("title, owner_id, due_date").in("owner_id", ids).lt("due_date", to).neq("status", "done").is("archived_at", null),
  ]);

  const roleOf = new Map((people ?? []).map((p) => [((p.full_name as string) || "Someone"), (p.designation as string | null) ?? null]));
  const nameOf = new Map((people ?? []).map((p) => [p.id as string, (p.full_name as string) || "Someone"]));

  // The questions as written, with the purposes set on the template today.
  const templateIds = [...new Set((reports ?? []).map((r) => r.template_id).filter(Boolean))] as string[];
  const { data: fields } = templateIds.length
    ? await supabase.from("template_fields").select("template_id, key, label, field_type, unit, purpose").in("template_id", templateIds)
    : { data: [] };
  const byTemplate = new Map<string, Record<string, FieldSnapshotEntry>>();
  for (const field of fields ?? []) {
    const map = byTemplate.get(field.template_id) ?? {};
    map[field.key] = { label: field.label, type: field.field_type, unit: field.unit, purpose: field.purpose ?? null };
    byTemplate.set(field.template_id, map);
  }

  const text = await import("../lib/ai/report-text");
  const { runModel, isAiConfigured, isQuotaError } = await import("../lib/ai/cloudflare");

  const allReports = (reports ?? []).map((r) => {
    const current = r.template_id ? byTemplate.get(r.template_id) : undefined;
    const snapshot = (r.field_snapshot as Record<string, FieldSnapshotEntry> | null) ?? current ?? {};
    return {
      author: nameOf.get(r.author_id) ?? "Someone",
      date: r.report_date as string,
      responses: r.field_responses as Record<string, unknown> | null,
      questions: text.withCurrentPurposes(snapshot, current),
      legacy: { content: r.content, blockers: r.blockers, notes: r.additional_notes },
    };
  });
  const awayAll = (away ?? []).map((a) => ({ date: a.date as string, text: `${nameOf.get(a.profile_id) ?? "Someone"} (${String(a.status).replace("_", " ")}, ${a.date})` }));
  const authors = [...new Set([...nameOf.values()])];

  let tokensIn = 0;
  let tokensOut = 0;
  const ask = async (system: string, input: string, label: string, authors: string[]) => {
    if (!quiet) console.log(`\n=== ${label}: WHAT THE MODEL READS (about ${Math.round(input.length / 4)} tokens) ===\n\n${input}`);
    if (dry) return null;
    if (!isAiConfigured()) throw new Error("Add CF_AI_TOKEN to .env.local first.");
    const started = Date.now();
    const result = await runModel({ system, user: input, maxTokens: 1500 });
    if (!result.ok) {
      console.log(`\n=== ${label}: FAILED ===\n${result.error}`);
      return null;
    }
    tokensIn += result.reply.tokensIn ?? 0;
    tokensOut += result.reply.tokensOut ?? 0;
    const summary = text.readSummary(result.reply.text, authors);
    console.log(`\n=== ${label}: SUMMARY (${result.reply.model}, ${((Date.now() - started) / 1000).toFixed(1)}s) ===\n`);
    if (!summary) {
      console.log("Could not be read as a summary. Raw reply:\n" + result.reply.text);
      return null;
    }
    console.log(text.summaryAsText(summary));
    return summary;
  };

  // Weeks, oldest first.
  const weeks: { from: string; to: string }[] = [];
  for (let at = start.getTime(); at <= end.getTime(); at += 7 * DAY) {
    weeks.push({ from: iso(new Date(at)), to: iso(new Date(Math.min(at + 6 * DAY, end.getTime()))) });
  }

  if (extract) {
    const people = [...new Set(allReports.map((r) => r.author))]
      .filter((person) => !onlyPerson || person.toLowerCase().includes(onlyPerson.toLowerCase()))
      .sort();
    const startedAll = Date.now();
    for (const person of people) {
      console.log(`\n================ ${person}${roleOf.get(person) ? ` · ${roleOf.get(person)}` : ""} ================`);
      const mine = allReports.filter((r) => r.author === person).sort((a, b) => a.date.localeCompare(b.date));
      const byDate = new Map<string, import("../lib/ai/report-text").WorkItem[]>();
      for (const report of mine) {
        // The day's own answers only: no routine folding, no other days.
        const input = text.reportsAsText({
          scope: `Person: ${person}${roleOf.get(person) ? `\nROLE: ${roleOf.get(person)}` : ""}`,
          periodLabel: report.date,
          reports: [report],
          away: [],
          tasksDone: [],
          tasksOverdue: [],
        });
        if (dry) {
          console.log(`\n${input}`);
          continue;
        }
        const result = await runModel({ system: text.EXTRACT_INSTRUCTIONS, user: input, maxTokens: 900 });
        if (!result.ok) {
          console.log(`${report.date}: FAILED ${result.error}`);
          if (isQuotaError(result.error)) {
            console.log("\nToday's free Workers AI allowance is used up. It resets at midnight UTC. Stopping here.");
            process.exit(1);
          }
          continue;
        }
        tokensIn += result.reply.tokensIn ?? 0;
        tokensOut += result.reply.tokensOut ?? 0;
        const items = text.readExtraction(result.reply.text);
        if (!items) {
          console.log(`${report.date}: could not be read: ${result.reply.text.slice(0, 200)}`);
          continue;
        }
        byDate.set(report.date, items);
        if (!quiet) {
          console.log(`${report.date}: ${items.map((i) => `${i.client}/${i.kind}/${i.count ?? "-"}/${i.action}`).join("  ")}`);
        }
      }
      if (dry) continue;
      for (const week of weeks) {
        const items = [...byDate].filter(([date]) => date >= week.from && date <= week.to).flatMap(([, list]) => list);
        if (items.length === 0) continue;
        console.log(`\n--- Week ${week.from} to ${week.to} (worked out in code) ---`);
        console.log(text.totalsByClient(items).map(text.clientTotalText).join("\n"));
      }
      if (weeks.length > 1) {
        console.log(`\n--- Whole period ${from} to ${to} (worked out in code) ---`);
        console.log(text.totalsByClient([...byDate.values()].flat()).map(text.clientTotalText).join("\n"));
      }
    }
    if (!dry) console.log(`\nTokens used in total: ${tokensIn} in, ${tokensOut} out · ${((Date.now() - startedAll) / 1000).toFixed(0)}s.`);
    return;
  }

  if (!team) {
    type PersonSummary = import("../lib/ai/report-text").PersonPeriodSummary;
    const askPerson = async (system: string, input: string, label: string): Promise<PersonSummary | null> => {
      if (!quiet) console.log(`\n--- ${label}: WHAT THE MODEL READS (about ${Math.round(input.length / 4)} tokens) ---\n${input}`);
      if (dry) return null;
      if (!isAiConfigured()) throw new Error("Add CF_AI_TOKEN to .env.local first.");
      const started = Date.now();
      const result = await runModel({ system, user: input, maxTokens: 900 });
      if (!result.ok) {
        console.log(`\n--- ${label}: FAILED: ${result.error}`);
        if (isQuotaError(result.error)) {
          console.log("\nToday's free Workers AI allowance is used up. It resets at midnight UTC. Stopping here.");
          process.exit(1);
        }
        return null;
      }
      tokensIn += result.reply.tokensIn ?? 0;
      tokensOut += result.reply.tokensOut ?? 0;
      const summary = text.readPersonSummary(result.reply.text);
      console.log(`\n--- ${label} (${((Date.now() - started) / 1000).toFixed(1)}s) ---`);
      console.log(summary ? text.personSummaryAsText(summary) : `Could not be read. Raw reply:\n${result.reply.text}`);
      return summary;
    };

    const people = [...new Set(allReports.map((r) => r.author))]
      .filter((person) => !onlyPerson || person.toLowerCase().includes(onlyPerson.toLowerCase()))
      .sort();
    const startedAll = Date.now();
    for (const person of people) {
      console.log(`\n================ ${person} ================`);
      const mine = allReports.filter((r) => r.author === person);
      const weeklyMine: { label: string; summary: PersonSummary }[] = [];
      for (const week of weeks) {
        const inWeek = mine.filter((r) => r.date >= week.from && r.date <= week.to);
        if (inWeek.length === 0) continue;
        const input = text.reportsAsText({
          scope: `Person: ${person}${roleOf.get(person) ? `\nROLE: ${roleOf.get(person)}` : ""}\nDEPARTMENT: ${department.name}`,
          periodLabel: `${week.from} to ${week.to}`,
          reports: inWeek,
          away: awayAll.filter((a) => a.text.startsWith(person) && a.date >= week.from && a.date <= week.to).map((a) => a.text),
          tasksDone: [],
          tasksOverdue: [],
        });
        const summary = await askPerson(text.PERSON_INSTRUCTIONS, input, `Week ${week.from} to ${week.to} (${inWeek.length} reports)`);
        if (summary) weeklyMine.push({ label: `${week.from} to ${week.to}`, summary });
      }
      // One person's month is small enough to read whole, which keeps the detail
      // that a summary of summaries loses.
      if (weeklyMine.length > 1) {
        await askPerson(
          text.PERSON_MONTH_INSTRUCTIONS,
          text.reportsAsText({
            scope: `Person: ${person}${roleOf.get(person) ? `\nROLE: ${roleOf.get(person)}` : ""}\nDEPARTMENT: ${department.name}`,
            periodLabel: `${from} to ${to}`,
            reports: mine,
            away: awayAll.filter((a) => a.text.startsWith(person)).map((a) => a.text),
            tasksDone: [],
            tasksOverdue: [],
          }),
          `Whole period, from ${mine.length} reports`,
        );
      }
    }

    const blockers = text.blockersFromReports(allReports);
    console.log(`\n================ Blockers, as written (no AI) ================`);
    console.log(blockers.length ? blockers.map((b) => `${b.date} · ${b.author}: ${b.text}`).join("\n\n") : "None reported.");
    if (!dry) {
      console.log(`\nTokens used in total: ${tokensIn} in, ${tokensOut} out · ${((Date.now() - startedAll) / 1000).toFixed(0)}s for ${people.length} people.`);
    }
    return;
  }

  const weekly: { label: string; summary: import("../lib/ai/report-text").PeriodSummary }[] = [];
  for (const week of weeks) {
    const inWeek = allReports.filter((r) => r.date >= week.from && r.date <= week.to);
    if (inWeek.length === 0) continue;
    const input = text.reportsAsText({
      scope: `Department: ${department.name}`,
      periodLabel: `${week.from} to ${week.to}`,
      reports: inWeek,
      away: awayAll.filter((a) => a.date >= week.from && a.date <= week.to).map((a) => a.text),
      tasksDone: (done ?? [])
        .filter((t) => iso(new Date(t.done_at)) >= week.from && iso(new Date(t.done_at)) <= week.to)
        .map((t) => `"${t.title}" (${nameOf.get(t.owner_id) ?? "someone"})`),
      tasksOverdue: week.to === to ? (overdue ?? []).map((t) => `"${t.title}" (${nameOf.get(t.owner_id) ?? "someone"}, due ${t.due_date})`) : [],
      openBlockers: [],
    });
    // Only people who reported this week can be named this week.
    const summary = await ask(text.SUMMARY_INSTRUCTIONS, input, `WEEK ${week.from} to ${week.to} (${inWeek.length} reports)`, [
      ...new Set(inWeek.map((r) => r.author)),
    ]);
    if (summary) {
      weekly.push({ label: `${week.from} to ${week.to}`, summary });
    }
  }

  if (weeks.length > 1 && weekly.length > 1) {
    const input = text.monthAsText({
      scope: `Department: ${department.name}`,
      periodLabel: `${from} to ${to}`,
      weeks: weekly,
      away: awayAll.map((a) => a.text),
    });
    await ask(text.MONTH_INSTRUCTIONS, input, `WHOLE PERIOD ${from} to ${to}, from ${weekly.length} weekly summaries`, authors);
  }

  if (!dry) console.log(`\nTokens used in total: ${tokensIn} in, ${tokensOut} out.`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});

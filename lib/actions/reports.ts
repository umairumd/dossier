"use server";

import { firstName } from "@/lib/helpers/text";
import { cache } from "react";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getCommentsForReports } from "@/lib/supabase/queries/report-comments";
import { createAdminClient } from "@/lib/supabase/admin";
import { getOrgAdminIds, notifyGrouped } from "@/lib/notifications/grouped";
import { createNotification } from "@/lib/notifications/create";
import { todayInTimezone } from "@/lib/helpers/dates";
import { logActivity } from "@/lib/helpers/activity-log";
import {
  getDeadlineContext,
  getOrganizationSettings,
} from "@/lib/supabase/queries/organization-settings";
import { getTodayReport, searchReports } from "@/lib/supabase/queries/reports";
import type {
  DailyReport,
  ReportComment,
  SubmitReportResult,
} from "@/types/report";
import { ALREADY_SUBMITTED_ERROR } from "@/lib/reports/constants";
import { getSubmissionStatus } from "@/lib/reports/submission-status";
import { syncMyUnlocks } from "@/lib/actions/avatar";
import { finishReportSave, hasFileAnswers } from "@/lib/reports/files";

type SubmitReportInput = {
  templateId: string;
  fieldResponses: Record<string, unknown>;
  content?: string;
  blockers?: string;
  additionalNotes?: string;
};

type UpdateReportInput = {
  fieldResponses: Record<string, unknown>;
  content?: string;
  blockers?: string;
  additionalNotes?: string;
};

const UNIQUE_VIOLATION = "23505";

export async function submitDailyReport(
  input: SubmitReportInput,
): Promise<SubmitReportResult> {
  if (!input.templateId || input.fieldResponses === undefined) {
    return { success: false, error: "No template provided." };
  }

  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      success: false,
      error: "You must be signed in to submit a report.",
    };
  }

  const settings = await getOrganizationSettings();
  const reportDate = todayInTimezone(settings.timezone);

  const { data: inserted, error } = await supabase
    .from("daily_reports")
    .insert({
      author_id: user.id,
      report_date: reportDate,
      content: input.content ?? "",
      blockers: input.blockers ?? "",
      additional_notes: input.additionalNotes ?? "",
      template_id: input.templateId,
      field_responses: input.fieldResponses,
    })
    .select("id")
    .single();

  if (error) {
    // The (author_id, report_date) unique constraint is the actual source
    // of truth for "one report per day" — this just turns that database
    // guarantee into a readable message instead of a generic failure.
    if (error.code === UNIQUE_VIOLATION) {
      return {
        success: false,
        error: ALREADY_SUBMITTED_ERROR,
      };
    }

    return {
      success: false,
      error: "Something went wrong. Please try again.",
    };
  }

  // Remote employees: auto-mark present for the report day.
  // Attendance is secondary — never fail the report submission.
  try {
    const { data: profile } = await supabase
      .from("profiles")
      .select("is_remote, organization_id, full_name")
      .eq("id", user.id)
      .maybeSingle();

    if (profile?.organization_id && inserted?.id) {
      // Files and the question snapshot, before the page reloads.
      const save = () =>
        finishReportSave({
          reportId: inserted.id,
          authorId: user.id,
          organizationId: profile.organization_id,
          templateId: input.templateId,
          responses: input.fieldResponses,
        });
      // With files, wait: the report must keep them. Without, the question
      // snapshot is written after the answer is sent, so submitting stays quick.
      if (hasFileAnswers(input.fieldResponses)) await save();
      else after(save);
    }

    if (profile?.organization_id) {
      void logActivity({
        orgId: profile.organization_id,
        eventType: "report_submitted",
        actorId: user.id,
        actorName: profile.full_name ?? undefined,
        targetId: user.id,
        targetName: profile.full_name ?? undefined,
        entityType: "report",
        entityId: inserted?.id,
        metadata: { reportDate },
      });
    }

    if (profile?.is_remote && profile.organization_id) {
      const adminClient = createAdminClient();
      // ignoreDuplicates: never overwrite an existing row (e.g. an
      // HR-recorded leave / half_leave / holiday) when a report is submitted.
      const { error: attendanceUpsertError } = await adminClient
        .from("attendance_records")
        .upsert(
          {
            profile_id: user.id,
            org_id: profile.organization_id,
            date: reportDate,
            status: "present",
            fine_amount: 0,
            leave_deducted: 0,
            source: "report",
            recorded_by: user.id,
          },
          { onConflict: "org_id,profile_id,date", ignoreDuplicates: true },
        );

      if (attendanceUpsertError) {
        console.error(
          "Failed to auto-record remote attendance:",
          attendanceUpsertError,
        );
      }
    }
  } catch (attendanceError) {
    console.error("Failed to auto-record remote attendance:", attendanceError);
  }

  revalidatePath("/");

  const onTime =
    getSubmissionStatus(
      new Date().toISOString(),
      settings.reportDeadlineHourUtc,
      getDeadlineContext(settings),
      reportDate,
    ) === "on_time";

  const unlocked = await syncMyUnlocks();

  return { success: true, onTime, unlocked };
}

export async function updateDailyReport(
  reportDate: string,
  input: UpdateReportInput,
): Promise<SubmitReportResult> {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      success: false,
      error: "You must be signed in to update a report.",
    };
  }

  if (input.fieldResponses === undefined) {
    return { success: false, error: "No field responses provided." };
  }

  const settings = await getOrganizationSettings();
  const today = todayInTimezone(settings.timezone);

  if (reportDate !== today) {
    return {
      success: false,
      error: "You can only edit today's report.",
    };
  }

  const { data: updated, error } = await supabase
    .from("daily_reports")
    .update({
      content: input.content ?? "",
      blockers: input.blockers ?? "",
      additional_notes: input.additionalNotes ?? "",
      field_responses: input.fieldResponses,
    })
    .eq("author_id", user.id)
    .eq("report_date", reportDate)
    .select("id, template_id");

  if (error) {
    return {
      success: false,
      error: "Couldn't update your report. Please try again.",
    };
  }

  if (!updated || updated.length === 0) {
    return {
      success: false,
      error: "No report found for today.",
    };
  }

  const { data: author } = await supabase
    .from("profiles")
    .select("organization_id")
    .eq("id", user.id)
    .maybeSingle();
  if (author?.organization_id) {
    const save = () =>
      finishReportSave({
        reportId: updated[0].id as string,
        authorId: user.id,
        organizationId: author.organization_id as string,
        templateId: (updated[0].template_id as string | null) ?? null,
        responses: input.fieldResponses,
      });
    // With files, wait: the report must keep them. Without, the question
    // snapshot is written after the answer is sent, so submitting stays quick.
    if (hasFileAnswers(input.fieldResponses)) await save();
    else after(save);
  }

  revalidatePath("/");
  revalidatePath("/reports");

  return { success: true };
}

export async function loadTodayReport(): Promise<DailyReport | null> {
  return getTodayReport();
}

export async function searchMyReports(query: string): Promise<DailyReport[]> {
  return searchReports(query);
}

export const getReportComments = cache(
  async (reportId: string): Promise<ReportComment[]> => {
    const byReport = await getCommentsForReports([reportId]);
    return byReport[reportId] ?? [];
  },
);

export async function addReportComment(
  reportId: string,
  body: string,
): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: "You must be signed in to comment." };
  }

  const trimmed = body.trim();
  if (!trimmed) {
    return { success: false, error: "Comment cannot be empty." };
  }

  const { data: report, error: reportError } = await supabase
    .from("daily_reports")
    .select("id, author_id")
    .eq("id", reportId)
    .maybeSingle();

  if (reportError || !report) {
    return { success: false, error: "Report not found." };
  }

  const { data: inserted, error } = await supabase
    .from("report_comments")
    .insert({
      report_id: reportId,
      author_id: user.id,
      body: trimmed,
    })
    .select("id")
    .single();

  if (error || !inserted) {
    return {
      success: false,
      error: "Couldn't post your comment. Please try again.",
    };
  }

  try {
    const adminClient = createAdminClient();
    const [{ data: commenter }, { data: author }] = await Promise.all([
      adminClient
        .from("profiles")
        .select("organization_id, full_name")
        .eq("id", user.id)
        .maybeSingle(),
      adminClient
        .from("profiles")
        .select("full_name")
        .eq("id", report.author_id)
        .maybeSingle(),
    ]);

    const orgId = commenter?.organization_id;
    const actorName = commenter?.full_name ?? "Someone";

    if (orgId) {
      // Every new comment notifies — entityId stays the report for deep
      // links (/reports?view=…). No per-report dedup.
      if (user.id !== report.author_id) {
        await createNotification({
          orgId,
          profileId: report.author_id,
          type: "report_commented",
          title: `${actorName} commented on your report`,
          body: trimmed.length > 120 ? `${trimmed.slice(0, 117)}...` : trimmed,
          entityType: "report",
          entityId: reportId,
        });
      }

      // Admins follow every conversation, and so does anyone who already
      // commented on this report (the author replying reaches them this
      // way): one grouped row per report so a busy thread doesn't flood
      // the bell.
      const authorFirst = firstName(author?.full_name) || "someone";
      const preview =
        trimmed.length > 100 ? `${trimmed.slice(0, 97)}...` : trimmed;
      const [adminIds, { data: earlier }] = await Promise.all([
        getOrgAdminIds(adminClient, orgId, [user.id, report.author_id]),
        adminClient
          .from("report_comments")
          .select("author_id")
          .eq("report_id", reportId)
          .neq("author_id", user.id)
          .neq("author_id", report.author_id)
          .limit(200),
      ]);
      await notifyGrouped(adminClient, {
        orgId,
        recipientIds: [...new Set([...adminIds, ...(earlier ?? []).map((row) => row.author_id)])],
        type: "team_report_commented",
        entityType: "team_report",
        entityId: reportId,
        title: (count) =>
          count === 1
            ? `${actorName} commented on ${authorFirst}'s report`
            : `${count} new comments on ${authorFirst}'s report`,
        body: (count) =>
          count === 1 ? preview : `Latest from ${actorName}: ${preview}`,
      });

      void logActivity({
        orgId,
        eventType: "report_commented",
        actorId: user.id,
        actorName,
        targetId: report.author_id,
        targetName: author?.full_name ?? undefined,
        entityType: "report",
        entityId: reportId,
        metadata: {
          commentId: inserted.id,
          preview: trimmed.slice(0, 120),
        },
      });
    }
  } catch (sideEffectError) {
    console.error(
      "[report-comment] Failed to notify/log after comment:",
      sideEffectError,
    );
  }

  revalidatePath("/reports");
  revalidatePath("/reports/team");
  revalidatePath("/", "layout");
  return { success: true };
}

export async function deleteReportComment(
  commentId: string,
): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      success: false,
      error: "You must be signed in to delete a comment.",
    };
  }

  const { data: comment, error: fetchError } = await supabase
    .from("report_comments")
    .select("id, author_id, report_id")
    .eq("id", commentId)
    .maybeSingle();

  if (fetchError || !comment) {
    return { success: false, error: "Comment not found." };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  const role = profile?.role;
  const isOwnerOrAdmin = role === "owner" || role === "admin";
  const isAuthor = comment.author_id === user.id;

  if (!isAuthor && !isOwnerOrAdmin) {
    return {
      success: false,
      error: "You don't have permission to delete this comment.",
    };
  }

  const adminClient = createAdminClient();
  const { error: deleteError } = await adminClient
    .from("report_comments")
    .delete()
    .eq("id", commentId);

  if (deleteError) {
    return {
      success: false,
      error: "Couldn't delete the comment. Please try again.",
    };
  }

  revalidatePath("/reports");
  revalidatePath("/reports/team");
  return { success: true };
}

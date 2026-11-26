-- Whoever can see a report can comment on it, the author included. "Can
-- see" is the daily_reports SELECT policy itself: the subquery runs under
-- the caller's own RLS, so supervisors, managers, admins, owners and the
-- author all pass, and nobody else does.
DROP POLICY IF EXISTS report_comments_manager_read ON public.report_comments;
DROP POLICY IF EXISTS report_comments_author_read ON public.report_comments;
DROP POLICY IF EXISTS report_comments_manager_insert ON public.report_comments;

CREATE POLICY report_comments_select_when_report_visible
  ON public.report_comments FOR SELECT
  USING (
    EXISTS (SELECT 1 FROM public.daily_reports dr WHERE dr.id = report_id)
  );

CREATE POLICY report_comments_insert_when_report_visible
  ON public.report_comments FOR INSERT
  WITH CHECK (
    author_id = auth.uid()
    AND EXISTS (SELECT 1 FROM public.daily_reports dr WHERE dr.id = report_id)
  );

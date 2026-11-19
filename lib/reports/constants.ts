export const ALREADY_SUBMITTED_ERROR =
  "You've already submitted a report for today.";

/** Rows per page in every report history list. */
export const REPORT_PAGE_SIZE = 10;

/**
 * File questions in report templates. While false, only owners and admins
 * see them in their own report form; everyone else's form leaves them out.
 * Turn on once the feature has been reviewed.
 */
export const REPORT_FILES_FOR_EVERYONE = false;

/**
 * Files one report can carry. 25 while only owners and admins are trying
 * file questions; it goes back to 5 by itself when they open to everyone.
 */
export const MAX_REPORT_FILES = REPORT_FILES_FOR_EVERYONE ? 5 : 25;

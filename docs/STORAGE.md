# Dossier — File storage

The base for attachments, saved exports and safety copies. Added Nov 2026.
Tasks are the first place that takes files; the rest plug in the same way.

## How it works

Files live in a private Cloudflare R2 bucket. The database only keeps a
record of each one (`public.files`).

| Step | Where | What happens |
|---|---|---|
| Rules | `lib/storage/rules.ts` | What may be stored: types, size, the organization's limit |
| The bucket | `lib/storage/r2.ts`, `sigv4.ts` | Signed links to upload, open and delete; no SDK |
| Records | `lib/storage/files.ts` | A file's life: pending, uploaded, attached, removed |
| Permission | `lib/storage/owners.ts` | Which things take files, who may add and who may open |
| Browser | `lib/storage/client.ts`, `lib/actions/files.ts` | `uploadFile()` and the server actions behind it |

1. The browser asks the server for an upload link. The server checks the
   person, the file and the limits, records it as **pending** and returns a
   link that works for 10 minutes for that one file and type.
2. The browser sends the file straight to R2. It never passes through Vercel.
3. The browser says it is done. The server looks at what actually arrived
   (size) and marks it **uploaded**, or deletes it if it is too big.
4. When the task, report or notice is saved, its files are marked
   **attached**. Attached files are kept as long as the thing they belong to.
5. Opening a file asks the server, which checks the person may see the thing
   it belongs to and returns a link that works for 5 minutes.

## Limits (what keeps this free)

| Limit | Value | Where |
|---|---|---|
| One file | 10 MB | `MAX_FILE_BYTES` |
| Kinds | images, PDF, Word, Excel, PowerPoint, text, CSV | `ALLOWED_TYPES` |
| Not allowed | video, audio, HTML, SVG, archives, programs | |
| Organization total | 9 GB (`STORAGE_ORG_LIMIT_GB` to change) | `orgLimitBytes` |
| Upload links per person | 40 an hour | `UPLOADS_PER_HOUR` |
| Never attached | removed after 24 hours | `UNATTACHED_AFTER_HOURS` |

Large PNG and JPEG pictures are scaled to 1600 px and saved as WebP in the
browser before upload. R2's free tier is 10 GB of storage, 1 million writes
and 10 million reads a month, with no charge for downloads; the 9 GB limit
stays inside it and leaves 1 GB for safety copies and saved exports. When the limit is reached uploads stop with a message.
Nothing is ever billed silently.

## A file's life

- **Kept:** while the thing it belongs to exists, including when archived.
- **Removed with its owner:** call `deleteFilesFor(admin, type, ids)` where
  that thing is deleted for good.
- **Removed nightly:** uploads never attached (someone started a comment and
  left), and deletes that could not reach the bucket. This runs inside the
  existing `/api/cron/tasks` job, so it needs no extra cron slot.
- **A deleted person:** their files stay with the task or report they belong
  to; only the "uploaded by" is cleared.

## Files page (Manage > Files)

A slim storage bar at the top (used, limit, percent) with a **Free up
space** button. The window it opens holds the clean-up, what is using the
space by place and by month, the safety copy and the limits. The file list
fills the rest of the page.

Owners and admins only. It shows how full storage is, what is using the
room, and every file (largest first) with who added it and where it belongs.
Files can be searched, filtered (images, documents, not attached), sorted
and removed, up to 100 at a time. Before the bucket is connected the page
says so and lists nothing.

The rules when space runs short:

| Rule | Detail |
|---|---|
| Nothing attached is deleted automatically | Only an owner or admin removes files, on this page |
| Every removal is recorded | Activity shows who removed what and how much it freed (`files_removed`) |
| Removing is permanent | The file disappears from the task, report or notice it was on |
| Early notice | Owners are emailed at 80% and again at 95%, once a month per level |
| Full | At 100% new uploads stop with a message; stored files keep working |
| Changing the limit | Set `STORAGE_ORG_LIMIT_GB` in Vercel; above 10 GB R2 charges $0.015 per GB a month |

### Free up space

Removes files in bulk by rule, after showing how many files and how much
room the rule covers:

| Choice | Options |
|---|---|
| Keep | the last 1, 2, 3, 6 or 12 months, or any age |
| Size | any size, only over 1 MB, only over 5 MB |

At least one of the two must be set, so it is never "delete everything".
Handbook files are never part of a clean-up (`KEPT_FROM_CLEANUP`): a
handbook page needs its pictures for as long as it exists. One run removes
up to 500 files and says when more are left. The run is written to Activity
once, with the rule used. Needs migration `20261123000003_storage_cleanup.sql`.

The warning email is `storage_warning` in `lib/email/catalog.ts`, sent by
`lib/storage/alerts.ts` from the nightly `/api/cron/tasks` job. The levels
are `STORAGE_WARN_AT` and `STORAGE_CRITICAL_AT` in `lib/storage/rules.ts`.

## Setup (once)

1. **Cloudflare → R2 → Create bucket.** Name it `dossier-files`. Location
   automatic. Leave public access **off**.
2. **Bucket → Settings → CORS policy.** Paste:

```json
[
  {
    "AllowedOrigins": ["https://my.inomadigital.com", "http://localhost:3000", "http://localhost:3001"],
    "AllowedMethods": ["PUT", "GET", "HEAD"],
    "AllowedHeaders": ["content-type"],
    "MaxAgeSeconds": 3600
  }
]
```

3. **R2 → Manage API tokens → Create API token.** Permission **Object Read &
   Write**, limited to the `dossier-files` bucket. Copy the Access Key ID and
   the Secret Access Key (shown once).
4. **Vercel → Environment Variables** (Production and Preview), and
   `.env.local` for local work:
   - `R2_ACCOUNT_ID`: the account id on the R2 overview page
   - `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`: from step 3
   - `R2_BUCKET`: `dossier-files`
5. Run migrations `20261123000001_files.sql`, `20261123000002_files_removed_event.sql` and `20261123000003_storage_cleanup.sql`.
6. **Cloudflare → Billing → Notifications.** Add a usage alert as a backstop.

Without the four `R2_` settings the app behaves exactly as before.

## Stable file addresses

The bucket's own links last minutes, so anything written down points at
`/api/files/<id>` instead (`app/api/files/[id]/route.ts`). Each request
checks the person may open the file (`lib/storage/access.ts`) and sends
them to a fresh link. Signed out, not allowed and not found all answer 404.
Handbook pictures are Markdown images with this address; files on an
announcement are links to it.

## Viewing and uploading

Files open inside Dossier (`components/shared/file-viewer.tsx`), with next
and previous when there are several:

| Kind | How it is shown |
|---|---|
| Pictures, PDF | As the browser draws them |
| Text | As text |
| Word (.docx) | Drawn in the browser by `docx-preview`; links only open web pages |
| Excel (.xlsx), CSV | Read in the browser (`lib/storage/sheets.ts`) into a table with sheet tabs; first 500 rows and 50 columns |
| PowerPoint, .doc, .xls, .ppt | Download only |

Nothing is sent to an outside viewer: the file is fetched from its
short-lived link (the bucket's CORS rule allows GET) and read in the page.
Every file has a Download button. Links made for viewing open in the page
(`inline`); links made for downloading save the file (`?download=1` on
`/api/files/<id>`).

What makes opening quick:

- Links for every file on a page come in one request as soon as the files
  appear (`getFileLinks`), and are reused for four minutes.
- Links are signed as of the start of a five-minute window, so the address
  stays the same and the browser keeps its copy (`LINK_WINDOW_SECONDS`).
- The viewer prepares the next and previous file while one is open.
- The Word and spreadsheet readers start loading when such a file appears.
- Pictures get a small preview (400 px WebP, at most 300 KB) made in the
  browser at upload and stored beside them (`<key>.preview.webp`,
  `files.has_preview`). Lists and the viewer show it at once and sharpen to
  the full picture. Previews are deleted with their picture and are not
  counted against the limit. Needs migration `20261126000001_file_previews.sql`.

Uploads show a progress bar per file (`components/shared/upload-progress.tsx`,
`uploadFile(..., { onProgress })`).

## Files on daily reports

A template question of type **Files** lets people attach up to 5 files to
their report (25 while only owners and admins use it). While `REPORT_FILES_FOR_EVERYONE` (lib/reports/constants.ts)
is false, only owners and admins see the question in their own form;
everyone else's form leaves it out, and the server refuses their uploads.
Files are tied to the report when it is submitted or saved
(`lib/reports/files.ts`); one taken off while editing is deleted on save.

## Staff documents

Contracts, IDs, offer letters, certificates and bank details, on a person's
profile (Team Members > the person > Staff documents). Each has a label.

- Only owners and admins can add, see, open or remove them. The person
  cannot see their own, and neither can their manager. This is checked in
  `lib/storage/owners.ts` and again in `lib/actions/admin/staff-documents.ts`.
- Pictures are stored as given, not shrunk, so a scan stays readable.
- No clean-up by age or size ever removes them (`KEPT_FROM_CLEANUP`).
- They are deleted when the person is permanently deleted.
- They appear on Manage > Files, which the same people see.

Needs migration `20261124000001_file_labels.sql`.

## Nightly safety copy

Every night the tasks cron job writes each database table to the bucket as
compressed JSON under `backups/<date>/`, with a `manifest.json` listing the
tables, row counts and sizes. Thirty days are kept. Manage > Files shows
the date and size of the latest one.

- It is a second copy for emergencies, not a one-click restore. To use one,
  download the files from the bucket in Cloudflare; putting rows back is
  done by hand.
- Not included: sign-in accounts (Supabase keeps emails and passwords in its
  own tables), the email and error logs, and the files in the bucket.
- The copies are not counted against the organization's limit; the 1 GB
  between that limit and R2's free 10 GB is their room.

Needs migration `20261124000002_safety_copy.sql`.

## Plugging a feature in

Example: attachments on tasks.

1. `lib/storage/owners.ts`: `"task"` is already in `FileOwnerType`. Add:

```ts
task: {
  maxFiles: 10,
  canAttach: async (me, taskId) => (taskId ? canWorkOnThisTask(me, taskId) : true),
  canRead: async (me, taskId) => canSeeThisTask(me, taskId),
},
```

2. In the task form, `uploadFile("task", taskId, file)` from
   `lib/storage/client.ts`, and keep the returned ids.
3. When the task is saved: `attachFiles(admin, { fileIds, ownerType: "task", ownerId, uploadedBy, organizationId })`.
4. Where tasks are loaded: `listFilesFor(admin, "task", taskIds)`.
5. To open one: `getFileLink(fileId)` from `lib/actions/files.ts`.
6. Where a task is deleted for good: `deleteFilesFor(admin, "task", [taskId])`.

## Where files exist in the app

Decided Nov 2026. A place takes files only if the file is part of the work
and someone will look for it there later.

| Place | Status | Who adds | Who opens | Limit | Kept |
|---|---|---|---|---|---|
| Tasks | Built | Anyone who can see the task | The same people | 20 a task | With the task, archived too |
| Staff documents | Built | Owners and admins | Owners and admins only | 30 a person | With the person; never in a clean-up |
| Handbook pages | Built | Owners and admins, in the editor | Anyone signed in to the organization | Pictures only | Until removed by hand; never in a clean-up |
| Announcements and notices | Built | Whoever posts it, while writing | Whoever can see the notice | 5 a notice | With the notice |
| Daily reports | Built, owners and admins only for now | The author, through a "Files" question in the template | Whoever can read the report | 5 a report (25 during the owner and admin trial) | With the report |
| Nightly safety copy | Built | The system | Owners, from Cloudflare | 30 days | Rolling |
| Saved exports | Later | The system, when an export is made | Owners and admins | | 12 months |

Tasks keep their files in one list on the task. A comment does not carry
its own files: adding one shows in the task's activity ("attached brief.pdf"),
which keeps one place to look and one place to remove.

Not places for files, on purpose:

- **Profile photos**: people have a buddy, not a photo.
- **Leave requests**: leave is a manual email process.
- **Chat, video and audio**: not what Dossier is for, and they fill storage fastest.
- **Files while writing a new task**: one form can create a task for several
  people, and a file can only belong to one. Add files after it is created.


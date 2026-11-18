# Dossier — File storage

The base for attachments, saved exports and safety copies. Added Nov 2026.
Nothing uses it yet: this is the part that everything later plugs into.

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

## Files page (Activity > Files)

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

## Planned plugs, in order

| # | What | Needs |
|---|---|---|
| 1 | Nightly safety copy of the main tables, 30 days kept | `putObject`, a cron step |
| 2 | Attachments on tasks and task comments | owners entry, a small uploader in the task window |
| 3 | Images uploaded in the Handbook editor; copy in externally linked ones | owners entry, editor button |
| 4 | Attachments on daily reports and announcements | owners entries |
| 5 | Saved copies of monthly exports | `putObject` after an export is made |
| 6 | Old log entries moved out of the database | `putObject`, a cron step |

Not planned: video, profile photos, and staff documents (contracts, IDs)
until who may see them and how long they are kept has been decided.

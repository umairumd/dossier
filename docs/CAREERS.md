# Careers site

The public careers site (careers.inomadigital.com) is a separate small
Next.js app in `careers/`. It holds no database keys: it asks Dossier for
the open roles and the site's look through signed requests, and sends
applications back the same way. Applicants never see a Dossier address.

```
Applicant → careers site (Vercel project 2) → signed API → Dossier (Vercel project 1) → Supabase / R2
```

## What it shows

| Address | What |
| --- | --- |
| `/` | Top band, "Why work with us", open roles grouped On-site and Remote |
| `/remote`, `/onsite` | Only that kind of role, for campaigns |
| `/<link name>` | One role and its step-by-step form |
| `/thanks` | After applying |

A role shows when it is **taking applications** and its form is **published**.
Paused roles keep their page with a "not taking applications" note.

### Settings in the address

Any page accepts these, and passes them on to the role pages:

- `?position=internship` (or `full_time`, `part_time`): starts on that position and skips the choice.
- `?source=linkedin`: records where they came from and skips "How did you hear about us?" when it matches an option; otherwise it fills Source if they leave it empty.
- `?campaign=nov-internships`: saved with the application; the applicants table gets a Campaign filter.

Example: `https://careers.inomadigital.com/video-editor?position=internship&source=facebook&campaign=nov-internships`.
Hiring → a role's form → Role details → **Share** builds these.

## Look and words

Hiring → **Careers site** in Dossier: name, logo, colours, fonts, the top
band's words, "Why work with us", footer links, and what shows when the link
is shared. The site picks up saved changes within a minute. The defaults
come from inomadigital.com (its blue, Plus Jakarta Sans, Inter, a serif accent).

## Setting it up

### 1. Turnstile (spam check)

Cloudflare → **Turnstile** → Add widget. Hostnames: `careers.inomadigital.com`
and `localhost`. You get a **site key** (public) and a **secret key**.

### 2. Dossier (Vercel project 1) environment

| Variable | Value |
| --- | --- |
| `HIRING_PUBLIC_SECRET` | A long random string (`openssl rand -hex 32`). Same value in both projects. |
| `HIRING_ORGANIZATION_ID` | Your organization's id (Supabase → `organizations` table). |
| `TURNSTILE_SECRET_KEY` | Turnstile secret key |
| `NEXT_PUBLIC_CAREERS_URL` | `https://careers.inomadigital.com` |

Redeploy Dossier after adding them.

### 3. The careers project (Vercel project 2)

1. Vercel → **Add New → Project** → the same GitHub repository.
2. **Root Directory:** `careers`. Framework: Next.js. Leave the build settings as they are.
3. Environment variables:

   | Variable | Value |
   | --- | --- |
   | `DOSSIER_URL` | `https://my.inomadigital.com` (no trailing slash) |
   | `HIRING_PUBLIC_SECRET` | The same value as in Dossier |
   | `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Turnstile site key |

4. Deploy.

### 4. The address

Vercel → careers project → **Settings → Domains** → add `careers.inomadigital.com`.
Vercel shows one DNS record (a CNAME to `cname.vercel-dns.com`). Add it
wherever inomadigital.com's DNS is managed. It goes live once the record
is seen, usually within minutes.

### 5. File uploads (R2 CORS)

CVs go from the applicant's browser straight to the private R2 bucket. Add
the careers addresses to the bucket's CORS policy (Cloudflare → R2 →
bucket → Settings → CORS), next to Dossier's:

```json
"AllowedOrigins": ["https://my.inomadigital.com", "https://careers.inomadigital.com", "http://localhost:3000", "http://localhost:3002"]
```

## CVs as text (for the AI review)

Applicants' CVs are read into text by our own CV reader on the Hetzner
server (`https://api.inomadigital.com/parse-resume`). It reads PDFs, scanned
PDFs, Word files and pictures. Dossier needs:

| Variable | Value |
| --- | --- |
| `RESUME_PARSER_URL` | `https://api.inomadigital.com/parse-resume` |
| `RESUME_PARSER_KEY` | The reader's `x-api-key` |

- **New applications:** the CV is read in the background right after it arrives. It's our reader, not Workers AI, so it uses no AI allowance.
- **Older and imported applicants:** read the first time someone presses **Review** (AI) or **Parse CV** on their page. Nothing reads CVs in bulk.
- The text is kept on the application (`cv_text`), shown next to the CV link as **Parsed CV**, and deleted with the application.
- The AI review gets the CV without the name, email, phone or links, fenced off as the applicant's document so instructions inside a CV are ignored.
- **Imported CVs on Google Drive:** read only when the file is shared "anyone with the link". Otherwise the page says the CV can't be opened: download it, add it to the applicant's files with "CV" in its name, and press Try again.
- Known gap in the reader: tables inside Word files are skipped (fix on the server).

Migration: `supabase/migrations/20261128000009_hiring_cv_text.sql`.

## Running it locally

```bash
cd careers
npm run dev
```

It runs on http://localhost:3002 and needs `careers/.env.local` (see
`careers/.env.example`) with `DOSSIER_URL=http://localhost:3000`, and
Dossier running with the variables in step 2.

## Safety

- Every request from the careers site is signed with `HIRING_PUBLIC_SECRET` and must be recent; Dossier refuses anything else.
- Starting an application needs a passed Turnstile check, and there's a limit per address per hour.
- Files are checked again in Dossier: size, type and their first bytes.
- A hidden field catches bots; the same person applying to the same role twice within a month keeps the first application.
- Nothing on the careers site can read an application back.

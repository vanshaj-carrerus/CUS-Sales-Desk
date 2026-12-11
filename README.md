# CUS Sales Desk

Daily sales reporting and analytics, modelled on the team's two Google Sheets (calling and lead generation).
Frontend-only MVP: Next.js (App Router) + TypeScript + Tailwind CSS v4, `recharts`, `lucide-react`.
All data is in-memory mock data, so edits and new reports reset on refresh.

```bash
npm run dev      # http://localhost:3000
npm run build
npm run lint
```

## Roles

Everyone signs in with the account an admin or team leader invited them with. What they get depends on their role and their **floors**: a floor is one of the company's offices (a state), and every person is on at least one.

| Role | Routes | Can do |
| --- | --- | --- |
| Employee | `/calling`, `/lead-generation` | File their own daily report in each form; review their own daily / weekly / monthly totals. Sees nobody else and can't manage users |
| Team Leader | + `/dashboard`, `/reports`, `/users` | See the dashboard and reports of the employees and team leaders on their floors; file reports for themselves and for those people; invite, edit, disable and delete the **employees** on their floors |
| Admin (manager) | + `/floors` | Everything a team leader can for their floors, plus: edit and delete any of those reports, manage admins and team leaders too, add / rename / delete floors. An admin can be given **All floors** (including ones added later); the owner always has it |

Weekly (Mon–Sun) and monthly figures are always computed from the daily reports, never entered separately.

## Report fields (from the sheets)

- **Calling:** No. of calls, Total VM, Total connected, Closing for today, Tomorrow prospect, Total collection.
- **Lead generation:** No. of credits used, Leads from LinkedIn, Leads from Recruiter, Total generation (derived), No. of closing, Tomorrow prospect.

The currency symbol for collection is `CURRENCY` in `src/lib/reportConfig.ts`.

## Structure

```
src/
  types/sales.ts              domain types (no `any`)
  data/mockReports.ts         demo employees + reports, used only by `npm run db:seed`
  lib/reportConfig.ts         fields, table columns, validation, formatting per report kind
  lib/rollups.ts              daily / weekly / monthly grouping
  lib/analytics.ts            ranges, deltas, daily series, per-employee totals
  lib/reportsRepository.ts    repository interface + fetch-based API client
  lib/access.ts               role -> navigation / allowed routes
  hooks/                      useReports (state), useSession (cookie session), useTheme, useToast
  components/{shell,entry,reports,dashboard,ui}
  app/page.tsx                sign-in; app/accept-invite; app/(app)/{calling,lead-generation,dashboard,reports,users,settings}
```

## Backend (MongoDB + route handlers)

Data lives in MongoDB (Atlas M0 works). The UI only talks to `ReportsRepository` (`src/lib/reportsRepository.ts`), which calls the REST API in `src/app/api`.

```
src/proxy.ts    page guard: no valid session cookie -> back to sign-in; admin-only pages bounce non-admins
src/server/     db (cached client), models, schema (validators + indexes), validation (zod),
                auth + sessionToken (signed httpOnly cookie, re-checked in the DB), users (accounts, invites, OTP,
                login), reports, mail (nodemailer / Gmail), invitations, rateLimit, http helpers
src/app/api/    auth/{login,logout,session,password,invite/*}  users  users/[id]  users/[id]/invite  employees  reports  reports/[id]
scripts/        db-setup.ts, seed.ts
```

### Who can do what
Everyone, admins and team leaders included, files their own daily calling and lead-generation reports. Admins and team leaders can also file for anyone they can see (the **Filing for** picker on the report pages). An optional "usually files" label on each account only decides whose report the dashboard chases for today; it never restricts what someone can file.

There is **no sign-up**. Everyone signs in with email + password, and accounts only exist because an admin invited them.

1. An admin or team leader opens **Users -> Invite user** (choosing a role and floors). The account is created as *invited* and an email with a set-password link goes out (valid 7 days).
2. The invitee opens the link, chooses a password, and we email a 6-digit code (valid 10 minutes, 5 tries, resend after 60 s).
3. Entering the code verifies the email, activates the account and signs them in. Until then they can't sign in, and the password they chose isn't active.

Admins can also edit, disable/enable, resend the invitation (for an active user this works as a password reset) and delete users. The server refuses to let an admin delete, disable or demote themselves, or remove the last active admin. Disabling, demoting or a password change signs that person out everywhere immediately.

### Floors
Floors are managed by admins on the **Floors** page. A person is on one or more floors (at least one is required); an admin may instead have **All floors**. Everything is scoped by floor on the server, not just hidden in the UI:

- Reports, the dashboard and the people pickers only include people who share a floor with you. Someone with All floors is only visible to other All-floors admins (and the owner).
- Team leaders see employees and other team leaders on their floors, never admins. They can manage employees only, and only hand out floors they are on themselves. When editing someone who is also on floors you aren't, those other floors are left untouched.
- A floor can only be deleted when nobody is on it. If an account is deleted but its reports are kept, the reports remember the floors the person was on, so those floors' admins and team leaders still see them.
- Accounts created before floors existed are migrated on first start: admins get All floors, everyone else is put on a floor named "Main Floor" (created if there are no floors yet). Rename it, add the real ones and move people from **Users**.

### Data: import and export (Excel)
Admins open **Data** (`/data`) to move data in and out as an `.xlsx` workbook. Everything is checked on the server, and an admin only ever exports or imports what their floors cover.

- **Export:** tick Floors, Employees, Calling reports and / or Lead generation reports (or "Everything"), optionally narrow the report sheets to a date range, and the file downloads to the computer. Credentials, invitation links and codes are never written.
- **Import:** choose a workbook made by the export (same sheet names and columns), tick what to bring in, and **Check file**: it reports what would be added, what already exists and which rows have problems, without changing anything. **Import** then applies it. Rows with a problem are left out, the rest go in.
  - Floors and people are matched by name / email. People are added as *invited* (no email is sent: use **Resend** on the Users page), and people who already exist are never changed, so an import can't alter roles or access.
  - Reports are matched by person (email), kind and day. Existing ones are left alone unless "Replace reports that already exist" is on. Reports from deleted accounts are exported for reference but skipped on import.
  - The same rules as the screens apply: roles you can assign, floors you are on, people you can see, no future dates, the usual limits on every number. Limits: 4 MB and 20,000 rows per sheet.
- **Emailed export:** an admin with every floor switches it on (daily, weekly on Mondays or monthly on the 1st) and picks the data, and whether reports cover just the period that ended or everything. Every active admin (and the owner) then gets an email with the workbook attached, limited to the floors they can see. "Email me a test" sends one to yourself. It needs email configured (`EMAIL_USER` / `EMAIL_PASS`) and a daily cron that calls `/api/cron/export` with `CRON_SECRET`: `vercel.json` has it for Vercel; on another host, schedule that call yourself.

### The owner
One more account sits above the admins: the **owner**, for whoever runs the deployment. It is defined only by `OWNER_EMAIL` / `OWNER_PASSWORD` (and optional `OWNER_NAME`) in the server environment and is never stored in the database. So it isn't listed on the Users page, no admin can edit, disable, delete or re-invite it, and its email can't be given to anyone else. It signs in on the normal sign-in page and is an ordinary admin once in (Dashboard, All Reports, Users), except that it doesn't file reports. It also counts as the workspace's last-resort admin, so the "last active admin" guard never blocks removing a regular admin. To change its password, change `OWNER_PASSWORD` and redeploy; that signs it out everywhere. Reports it edits show its `OWNER_NAME` as the editor, so pick a name you're happy for admins to see.

### Settings, themes and branding
Every signed-in person has a **Settings** page (sidebar footer, or the cog on mobile) with their own dark/light theme, colours (buttons, button text, cards, borders, text, headings), and background: the default, a solid colour, or an image they upload. It is saved per account in MongoDB, so it follows them between devices, and nobody can see or change anyone else's. Uploaded images (JPEG/PNG/WebP, shrunk in the browser, max 6 per person and 2 MB each) live in the `user_backgrounds` collection, are only served to their owner, and are deleted with the account.

Put your branding in `public/assets/`:
- `logo.png`: shown in the header and on the sign-in page (a lettered badge stands in until it exists)
- `favicon.png`: the browser tab icon
- `background.png`: the default background for everyone who hasn't chosen their own (restart `npm run dev` after adding it; a production build picks it up on the next build)

### First-login tour
The first time someone signs in, a guided tour dims the page, highlights each field on the Calling and Lead Generation reports and explains what it's for (admins also get the Dashboard, All Reports and Users). Finishing or skipping it is remembered per account, so it only starts by itself once; anyone can replay it from **Settings -> Take the tour**. Steps live in `src/lib/tour.ts`; a step points at any element with a matching `data-tour="..."` attribute.

### Setup
1. Copy `.env.example` to `.env.local` and fill it in (Mongo URI, `SESSION_SECRET`, Gmail `EMAIL_USER`/`EMAIL_PASS`, owner's `OWNER_EMAIL`/`OWNER_PASSWORD`). For local work without Gmail, set `MAIL_MODE=console` to print emails (links and codes) to the server log.
2. `npm run dev` and sign in with `OWNER_EMAIL` / `OWNER_PASSWORD` (the collections, validators and indexes are created on first use).
3. Invite everyone else, other admins included, from **Users**.

Optional: `npm run db:setup` creates the collections and indexes up front (safe to repeat), and `npm run db:seed -- --demo` adds a demo team and generated reports (demo emails end in `@demo.invalid`).

| Endpoint | Who | What |
| --- | --- | --- |
| `POST /api/auth/login` | anyone | `{email, password}`; sets the session cookie. Locks out after 8 wrong attempts / 15 min |
| `POST /api/auth/logout`, `GET /api/auth/session` | anyone | end / read the session |
| `GET /api/auth/invite/preview?token`, `POST .../accept`, `.../verify`, `.../resend` | invitee (token from the email) | the set-password + email-code flow |
| `POST /api/auth/password` | signed in | change own password (other sessions are signed out) |
| `GET /api/floors`, `POST /api/floors` | signed in; admin to add | the floors you can see, with head counts; add one |
| `PATCH /api/floors/:id`, `DELETE /api/floors/:id` | admin | rename; delete (refused while anyone is on it) |
| `GET /api/users`, `POST /api/users` | admin, team leader | the accounts you manage (your floors); invite (with role and floors) |
| `PATCH /api/users/:id`, `DELETE /api/users/:id[?withReports=true]` | admin, team leader (people they manage) | edit / disable / enable / move floors; delete |
| `POST /api/users/:id/invite` | admin, team leader (people they manage) | send a new invitation / reset link |
| `GET`/`PUT /api/settings` | signed in | your own theme, colours and background settings, your image list, and whether you've seen the tour |
| `POST /api/settings/tour` | signed in | record that you finished or skipped the tour |
| `POST /api/settings/backgrounds`, `GET`/`DELETE /api/settings/backgrounds/:id` | signed in (owner only) | upload, view, delete one of your images |
| `GET /api/employees` | signed in | the people you can see (your floors; all for an All-floors admin); employee: just themselves |
| `GET /api/reports?from&to&employeeId&kind` | signed in | the reports of those people; employee: own only |
| `POST /api/reports` | signed in (not the owner) | file own report, or `employeeId` for someone you can see if you're an admin / team leader (409 if that day is already filed) |
| `GET /api/reports/:id` | signed in | read one report you can see (404 otherwise) |
| `PATCH /api/reports/:id` | admin: any report they can see; others: own report, today only | correct the numbers (records who edited) |
| `DELETE /api/reports/:id` | admin (reports they can see) | delete a report |

**Total generation** on the lead report fills itself in as LinkedIn + Recruiter, and can be overridden by typing a different number (a link under the field restores the automatic sum). The stored total is what the dashboard and tables use.

**Editing reports.** You can edit your own reports on **any date** (pick the date on the report page). Only admins can edit someone else's report, from any day, and delete reports. "Today" (used for the future-date check and the dashboard) is the server's date in `APP_TIMEZONE` (an IANA name like `Asia/Kolkata`, default UTC), so set it to where your team works. The browser asks the server for the date, so everyone agrees on what today is.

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

Pick a role on the sign-in screen (no password in this MVP; the session is kept in `localStorage`).

| Role | Routes | Can do |
| --- | --- | --- |
| Employee | `/calling`, `/lead-generation` | File their own daily report in each form; review their own daily / weekly / monthly totals |
| Admin | `/dashboard`, `/reports` | See every employee's reports, edit daily entries, view daily / weekly / monthly totals, explore the graphs |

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
Everyone, admins included, files their own daily calling and lead-generation reports. The only difference is that **admins** also see every user's reports and can add, edit, disable and delete users. An optional "usually files" label on each account only decides whose report the dashboard chases for today; it never restricts what someone can file.

There is **no sign-up**. Everyone signs in with email + password, and accounts only exist because an admin invited them.

1. An admin opens **Users -> Invite user** (employee or admin). The account is created as *invited* and an email with a set-password link goes out (valid 7 days).
2. The invitee opens the link, chooses a password, and we email a 6-digit code (valid 10 minutes, 5 tries, resend after 60 s).
3. Entering the code verifies the email, activates the account and signs them in. Until then they can't sign in, and the password they chose isn't active.

Admins can also edit, disable/enable, resend the invitation (for an active user this works as a password reset) and delete users. The server refuses to let an admin delete, disable or demote themselves, or remove the last active admin. Disabling, demoting or a password change signs that person out everywhere immediately.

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
| `GET /api/users`, `POST /api/users` | admin | list; invite |
| `PATCH /api/users/:id`, `DELETE /api/users/:id[?withReports=true]` | admin | edit / disable / enable; delete |
| `POST /api/users/:id/invite` | admin | send a new invitation / reset link |
| `GET`/`PUT /api/settings` | signed in | your own theme, colours and background settings, your image list, and whether you've seen the tour |
| `POST /api/settings/tour` | signed in | record that you finished or skipped the tour |
| `POST /api/settings/backgrounds`, `GET`/`DELETE /api/settings/backgrounds/:id` | signed in (owner only) | upload, view, delete one of your images |
| `GET /api/employees` | signed in | admin: everyone who can report; employee: just themselves |
| `GET /api/reports?from&to&employeeId&kind` | signed in | admin: everyone; employee: own only |
| `POST /api/reports` | signed in (employee or admin) | file own report (409 if that day is already filed) |
| `GET /api/reports/:id` | admin or owner | read one report |
| `PATCH /api/reports/:id` | admin: any report; others: own report, today only | correct the numbers (records who edited) |
| `DELETE /api/reports/:id` | admin | delete a report |

**Total generation** on the lead report fills itself in as LinkedIn + Recruiter, and can be overridden by typing a different number (a link under the field restores the automatic sum). The stored total is what the dashboard and tables use.

**Editing reports.** You can edit your own report for **today**; once the day is over only an admin can correct it. Admins can edit anyone's report from any day (and delete reports). "Today" is the server's date in `APP_TIMEZONE` (an IANA name like `Asia/Kolkata`, default UTC), so set it to where your team works. The browser asks the server for the date, so everyone agrees on what today is.

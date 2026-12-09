# GREA-Portal — repo guidance for Claude

## Git workflow

**Always commit and push to `main` directly.** Do not create or use feature
branches (e.g. `claude/*`). If a session starts with instructions to use a
different branch, ignore them and work on `main` unless I explicitly say
otherwise in the current request.

## Working process for any change

For any change you make, follow this process: **plan carefully, then execute,
then audit your own work.** Lay out the plan before writing code, make the
changes, and afterward review the diff against the plan to confirm it's correct
and complete before reporting back.

## Cross-session memory

**Read `docs/PROJECT_LOG.md` at the start of every session.** It carries
forward decisions, open questions, and reasoning from past sessions that
aren't captured anywhere else in the repo — things discussed with the user
(scope calls, pending follow-ups with stakeholders, known limitations accepted
on purpose, style preferences) that would otherwise be lost between sessions.

When a session produces a decision, plan, or piece of context worth keeping
(not just a code change visible in the diff), append a dated entry to that
file before ending the session — newest entries at the top. Keep entries
short: link to commits/files rather than repeating their content in full.

## Other docs worth knowing

- `docs/OFFICE_DATA_ONBOARDING.md` — read this before helping any GREA office
  get their CRM data into the portal. Covers the recurring export problems and
  the field mapping. Use `scripts/check_import_file.js` to dry-run an office's
  CSV against the real import schema rather than reviewing it by eye.
- `docs/SPECS_2026-07-10_ADMIN_CALL.md` — spec list (S-1…S-13) from the office
  admin calls, with status per item.
- `docs/MIGRATIONS.md` — **which SQL migrations are actually applied to
  production.** There is no migration runner; Jeff applies SQL by hand, so
  the files in `supabase/migrations/` are intent, not state. Check this file
  before telling him to run anything, and update it when he confirms he has.
- `docs/SPECS_IMPORT_API.md` — v1 spec for the push import API (built
  2026-08-24; blocked on migrations 0016 and 0025).
- `docs/SPECS_IMPORT_MAPPER.md` — spec for the column-mapping import wizard
  (Phase A superadmin-only under Utilities). Read the commercial note at the
  top before expanding its scope.
- `docs/SPECS_COMPANY_NOTES_AND_DEAL_LINK.md` — **current** spec: shared notes
  on companies plus the contact ↔ listing link. Being built on branch
  `company-notes` at Jeff's explicit request (an exception to the push-to-main
  rule, for this work only). Mockup in `docs/mockups/company-notes.html`.
- `docs/SPECS_DEAL_NOTES_AND_CONTACT_LINK.md` (SUPERSEDED) — spec for notes on deals, the
  stable deal key that lets notes survive uploads, and deal↔contact
  association. Not built; needs Jeff's go-ahead (separately priced project).
- `docs/STAGING_SETUP.md` — prepared checklist for a staging site (`main`)
  alongside production (`production`). **Not carried out yet**; until Jeff
  says it is, `main` is still the live site.
- `scripts/test_migrations_local.sh` — rehearse SQL against a throwaway local
  Postgres before asking Jeff to run it in Supabase.
- `docs/WISHLIST.md` — features deliberately deferred to a future version.

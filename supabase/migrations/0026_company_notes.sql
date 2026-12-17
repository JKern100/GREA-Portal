-- ============================================================
-- 0026_company_notes.sql
--
-- Shared notes on companies (docs/SPECS_COMPANY_NOTES_AND_DEAL_LINK.md).
--
-- A note belongs to a COMPANY, network-wide: not to a contact row, a deal or
-- an office. Contacts are deleted and re-inserted on every upload, so a note
-- points at a `company_key` computed from the company name by
-- src/lib/companies/companyKey.ts. Uploads never touch this table.
--
-- Additive and idempotent. The app works whether or not this has been
-- applied: without the table, the notes sections simply do not appear.
-- ============================================================

create table if not exists public.company_notes (
  id uuid primary key default uuid_generate_v4(),
  company_key text not null check (char_length(company_key) >= 3),
  -- The company name as shown when the note was written. Used to title a
  -- company that has notes but no loaded contacts.
  company_name text not null check (char_length(btrim(company_name)) >= 1),
  body text not null check (char_length(body) between 1 and 1000),
  -- Optional: the person at the company this note is about. Free text.
  regarding_name text check (regarding_name is null or char_length(regarding_name) <= 120),
  author_id uuid references public.profiles(id) on delete set null,
  author_name text not null default '',
  author_office_id uuid references public.offices(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists company_notes_key_idx
  on public.company_notes (company_key, created_at desc);
create index if not exists company_notes_recent_idx
  on public.company_notes (created_at desc);

alter table public.company_notes enable row level security;

-- Read: every signed-in user, all offices. Cross-office visibility is the
-- purpose of the feature.
drop policy if exists company_notes_read on public.company_notes;
create policy company_notes_read on public.company_notes
  for select using (auth.role() = 'authenticated');

-- No INSERT / UPDATE / DELETE policies, deliberately. All writes go through
-- server routes using the service role (src/app/api/company-notes), which
-- decide who may add, edit, move and delete. That keeps the author and
-- timestamp unspoofable.

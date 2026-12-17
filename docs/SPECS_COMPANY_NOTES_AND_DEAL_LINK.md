# Company notes and contact ↔ listing link

*Status: **BUILT on branch `company-notes`, not merged.** Awaiting Jeff's testing on the Vercel preview and Tiffany's sign-off · written 2026-12-09 · Owner: Jeff*

> **To try it:** apply `supabase/migrations/0026_company_notes.sql` in the
> Supabase SQL editor (it only adds an empty table), then open the branch's
> Vercel preview. Without the table the notes sections stay hidden and the
> pipeline link still works.

Replaces `SPECS_DEAL_NOTES_AND_CONTACT_LINK.md`, which put notes on pipeline
deals. A call with Cory Sams on 2026-12-09 (she, Vic and Ken Weller are the
source of the request) established what is actually wanted. Mockup:
`docs/mockups/company-notes.html`.

> **Commercial:** new work, outside the original build and monthly support.
> Being re-scoped and priced with Tiffany. Tagging/mentions (Phase 2 below)
> is not included.

## What they want, in their words

Two teams (affordable housing, student housing) each plan to keep in touch
with roughly their top 100 national and regional companies, with *someone*
from the team touching each one every month. After a conference or a pitch
they need a shared record: who met whom, what was sent, what to follow up.
Today that lives in cc'd emails. The goal is that offices "present as a team"
and stop double-contacting the same people.

- Notes are short: one or two sentences.
- Each shows who wrote it and when. Newest first.
- Anything older than a couple of years is noise.
- When you open a company or person, it should show if another office has an
  active listing or valuation with them (secondary, but wanted).
- Later: tag a colleague in a note and see a feed of your mentions.

---

## Part 1 · Notes on companies

### 1.1 What a note belongs to

**A note belongs to a company, network-wide.** Not to a person, not to a
deal, and not to any one office.

Why company and not person: a company has different people for different
regions, and the question being asked is "who at GREA has touched this
company?". It also removes the duplicate-name problem entirely (two people
called Tom Smith share a company note anyway). A note can say which person it
is about (1.3).

Why this is simpler than notes on deals: a company note does not depend on any
office's upload. Offices can replace their contacts every month and the notes
are untouched. There is nothing to re-attach.

### 1.2 Recognising the same company

Notes attach to a **company key** computed from the company name
(`src/lib/companies/companyKey.ts`):

1. lowercase; `&` becomes `and`
2. drop a leading "the"
3. drop trailing legal words, repeatedly: inc, incorporated, llc, lp, llp,
   ltd, limited, corp, corporation, co, company, plc, pllc
4. keep letters and digits only

So "The Michaels Organization, LLC", "Michaels Organization" and
"MICHAELS ORGANIZATION INC." are one company. Meaningful words (Group,
Partners, Properties, Capital, Organization) are **not** dropped: "Michaels"
alone is a different key, on purpose. Merging by guesswork would put one
company's notes on another.

Placeholders are not companies and cannot carry notes: Individual, (No value),
N/A, TBD, Unknown, Private, Confidential, and anything under 3 characters.

**When names genuinely differ** ("Michaels" vs "Michaels Organization") the
notes split. Remedy in v1: a superadmin action **Move notes…** that moves all
notes from one company to another. A proper alias list is a later refinement.

Email was discussed on the call as an identifier. It is not available: contact
emails are removed on import under the name-and-company-only sharing policy.

### 1.3 What a note contains

| Field | Source | Shown as |
|---|---|---|
| Text | Typed, plain text, 1–1,000 characters | The note |
| Author | The signed-in user, captured automatically | Name + office badge |
| When | Captured automatically | "Dec 3, 2026" with exact time on hover; "edited" if changed |
| Regarding (optional) | Pick one of the company's loaded contacts, or type a name | "re: Mary Okafor" |

Nothing else in v1. No categories, no attachments, no formatting.

### 1.4 Where notes appear

- **Contacts page, company card (expanded).** A Notes section below the
  contacts: an add box, then notes newest first. Shows the latest 5, with
  "Show all N". Notes older than two years sit under a collapsed "Older
  notes" line.
- **Card header (collapsed).** A small indicator: note count and how long
  since the last one ("4 notes · last touch 6d ago"). This is the "has anyone
  touched them lately" signal the business plans need.
- **Contact view** (grouped by person). Same Notes section, labelled with the
  company it belongs to.
- **Filter** on the Contacts page: "With notes".
- **A company nobody has loaded.** Cory's point: people will not upload their
  whole database, yet they met these companies. A **+ Company note** button
  lets a user type a company name (with suggestions from loaded companies) and
  add a note. Such companies appear as a card marked "No contacts loaded".

### 1.5 Who can do what

| Action | Who |
|---|---|
| Read | Every signed-in user, all offices. That is the purpose |
| Add | Every signed-in user |
| Edit / delete own note | The author |
| Move own note to another company | The author |
| Delete or move any note; move all of a company's notes | Superadmin |

**Moving a note.** Each note has a Move action beside Edit and Delete: pick
the correct company from a search box (loaded companies and note-only
companies) and the note moves there, keeping its author and original date.
This fixes a note filed under the wrong company. The company-level **Move
notes…** (superadmin) moves every note at once, for a company split under two
names.

A superadmin who is impersonating someone cannot add notes (it would sign the
note with the wrong name).

Reading is enforced in the database. All writes go through server routes,
so author and time cannot be faked.

**To confirm with Tiffany:** notes are visible to all offices, including on a
company where an office has marked its own contact confidential. The contact
stays hidden; the notes do not.

### 1.6 Database (`supabase/migrations/0026_company_notes.sql`)

```sql
create table public.company_notes (
  id uuid primary key default uuid_generate_v4(),
  company_key text not null,
  company_name text not null,          -- as displayed when the note was written
  body text not null check (char_length(body) between 1 and 1000),
  regarding_name text,
  author_id uuid references public.profiles(id) on delete set null,
  author_name text not null default '',
  author_office_id uuid references public.offices(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
```

Additive only. The live site works whether or not it has been applied; without
it, the notes sections simply do not appear.

---

## Part 2 · Contact ↔ listing link

Derived when a page loads, nothing stored, nothing new for offices to upload
(`src/lib/deals/contactMatch.ts`, already written and tested).

A contact is linked to a deal when:

| Signal | Deal | Contact |
|---|---|---|
| Company | Seller or Buyer | Company (same company key as 1.2) |
| Person | Seller or Buyer | Contact name |
| Listing | Deal name or address | Listing |

- **On a company / contact card:** "In the pipeline" lists each linked deal:
  name, office, stage, and whether they are the seller or buyer.
- **On a deal:** "Known contacts" lists each linked contact, with the office
  and GREA broker who holds the relationship.
- Confidential records stay hidden from other offices.
- A deal with no Seller or Buyer shows "No seller or buyer loaded for this
  deal", so an empty result does not look like a fault.

Matches only appear where offices load Seller / Buyer on deals or Listing on
contacts.

---

## Changes after Jeff's testing (2026-12-17)

Built on the branch to match the client spec (`docs/client/2026-12-company-notes-spec.html`):

- **One company per card.** Contacts grouping (both Company and Contact modes)
  now compares companies with `companyGroupKey` (= `companyKey`, or the literal
  text for placeholders) instead of fuzzy matching. Fuzzy grouping had put
  "MCZ Development" and "DEL Development" on the "Michaels Development" card.
  Search itself stays fuzzy; variants show as separate cards.
- **No Company dropdown** in the note box: the card is the company. "Regarding"
  therefore lists only that company's people.
- **Clearer fields:** "Regarding" has its label above a bordered box.
- **Upload warning:** the import core warns when no deal in a pipeline file has
  a usable Seller or Buyer (manual upload, mapper and API all show it).

## Not in this release

- **Phase 2:** tag a colleague (`@name`) and a feed of your mentions.
- "Not touched in 30 days" views and monthly-touch reporting per team.
- Notes on deals; attachments; edit history; private notes; email alerts.
- Company alias list (v1 has Move notes instead).

## What was built (2026-12-09)

| Piece | Where |
|---|---|
| Company key | `src/lib/companies/companyKey.ts` |
| Two-way contact ↔ deal matching | `src/lib/deals/contactMatch.ts` |
| Tests (24) | `node scripts/test_company_matching.js` |
| Migration + local rehearsal (8 checks) | `supabase/migrations/0026_company_notes.sql`, `supabase/local/tests/0026_company_notes_test.sql` |
| Routes: add, edit, move, delete, move all | `src/app/api/company-notes/**`, helpers in `src/lib/companies/notesServer.ts` |
| Notes panel, summary, pipeline links, new-note modal | `src/components/contacts/CompanyNotes.tsx` |
| Contacts page wiring, "With notes", note-only companies, `?q=&group=` links | `src/components/contacts/ContactsView.tsx`, `src/app/(app)/contacts/page.tsx` |
| Known contacts on a deal, "View notes" link, `?deal=` links | `src/components/pipeline/DealDetailModal.tsx`, `PipelineView.tsx`, `src/app/(app)/pipeline/page.tsx` |
| Help text | `src/components/PageHelp.tsx` |

Not verified in a browser against real data: this environment has no access
to the Supabase project. Typecheck, lint, production build and all tests pass.

## Build order on the branch

1. Company key + tests; migration, rehearsed locally.
2. Server routes: add, edit, delete, move.
3. Notes section on the Contacts page; + Company note; filter.
4. Contact ↔ listing link on cards and on the deal screen.
5. Help text; guide note for admins.

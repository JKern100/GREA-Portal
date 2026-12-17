import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { companyKey } from "@/lib/companies/companyKey";
import { cleanBody, cleanCompanyName, cleanRegarding, requireNoteActor } from "@/lib/companies/notesServer";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * POST /api/company-notes — add a note to a company.
 * Body: { companyName, body, regardingName? }
 *
 * Any signed-in user may add a note (spec §1.5). Author, office and time are
 * taken from the session, never from the request.
 */
export async function POST(request: Request) {
  const auth = await requireNoteActor();
  if ("error" in auth) return auth.error;
  const { actor } = auth;

  const payload = (await request.json().catch(() => ({}))) as Record<string, unknown>;

  const companyName = cleanCompanyName(payload.companyName);
  const key = companyKey(companyName);
  if (!key) {
    return NextResponse.json(
      { ok: false, error: "That isn't a company name the portal can file a note under. Use the company's actual name." },
      { status: 422 }
    );
  }
  const body = cleanBody(payload.body);
  if (body.error) return NextResponse.json({ ok: false, error: body.error }, { status: 422 });
  const regarding = cleanRegarding(payload.regardingName);
  if (regarding.error) return NextResponse.json({ ok: false, error: regarding.error }, { status: 422 });

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("company_notes")
    .insert({
      company_key: key,
      company_name: companyName,
      body: body.value,
      regarding_name: regarding.value,
      author_id: actor.id,
      author_name: actor.name || actor.email,
      author_office_id: actor.office_id
    })
    .select("*")
    .single();

  if (error) {
    const missing = /relation .*company_notes.* does not exist|could not find the table/i.test(error.message);
    return NextResponse.json(
      { ok: false, error: missing ? "Notes aren't switched on yet (database update pending)." : error.message },
      { status: missing ? 503 : 500 }
    );
  }
  return NextResponse.json({ ok: true, note: data });
}

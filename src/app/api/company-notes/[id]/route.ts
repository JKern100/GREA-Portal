import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { companyKey } from "@/lib/companies/companyKey";
import { cleanBody, cleanCompanyName, cleanRegarding, requireNoteActor } from "@/lib/companies/notesServer";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

async function loadNote(id: string) {
  const admin = createAdminClient();
  const { data } = await admin.from("company_notes").select("*").eq("id", id).maybeSingle();
  return data as { id: string; author_id: string | null } | null;
}

/**
 * PATCH /api/company-notes/:id
 * Body: { body?, regardingName? }   edit — the author only
 *       { moveToCompany }           move — the author or a superadmin
 *
 * A move keeps the original author and date, and does not mark the note as
 * edited.
 */
export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  const auth = await requireNoteActor();
  if ("error" in auth) return auth.error;
  const { actor } = auth;

  const note = await loadNote(params.id);
  if (!note) return NextResponse.json({ ok: false, error: "That note no longer exists." }, { status: 404 });

  const isAuthor = !!note.author_id && note.author_id === actor.id;
  const isSuperadmin = actor.role === "superadmin";
  const payload = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const admin = createAdminClient();

  if ("moveToCompany" in payload) {
    if (!isAuthor && !isSuperadmin) {
      return NextResponse.json({ ok: false, error: "Only the note's author can move it." }, { status: 403 });
    }
    const name = cleanCompanyName(payload.moveToCompany);
    const key = companyKey(name);
    if (!key) return NextResponse.json({ ok: false, error: "Choose a real company to move the note to." }, { status: 422 });
    const { data, error } = await admin
      .from("company_notes")
      .update({ company_key: key, company_name: name })
      .eq("id", note.id)
      .select("*")
      .single();
    if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, note: data });
  }

  if (!isAuthor) {
    return NextResponse.json({ ok: false, error: "Only the note's author can edit it." }, { status: 403 });
  }
  const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if ("body" in payload) {
    const body = cleanBody(payload.body);
    if (body.error) return NextResponse.json({ ok: false, error: body.error }, { status: 422 });
    update.body = body.value;
  }
  if ("regardingName" in payload) {
    const regarding = cleanRegarding(payload.regardingName);
    if (regarding.error) return NextResponse.json({ ok: false, error: regarding.error }, { status: 422 });
    update.regarding_name = regarding.value;
  }
  const { data, error } = await admin.from("company_notes").update(update).eq("id", note.id).select("*").single();
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, note: data });
}

/** DELETE /api/company-notes/:id — the author or a superadmin. */
export async function DELETE(_request: Request, { params }: { params: { id: string } }) {
  const auth = await requireNoteActor();
  if ("error" in auth) return auth.error;
  const { actor } = auth;

  const note = await loadNote(params.id);
  if (!note) return NextResponse.json({ ok: true, id: params.id });
  const isAuthor = !!note.author_id && note.author_id === actor.id;
  if (!isAuthor && actor.role !== "superadmin") {
    return NextResponse.json({ ok: false, error: "Only the note's author can delete it." }, { status: 403 });
  }
  const { error } = await createAdminClient().from("company_notes").delete().eq("id", note.id);
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, id: note.id });
}

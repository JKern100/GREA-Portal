import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { companyKey } from "@/lib/companies/companyKey";
import { cleanCompanyName, requireNoteActor } from "@/lib/companies/notesServer";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * POST /api/company-notes/move-all — superadmin only.
 * Body: { fromKey, toCompany }
 *
 * Moves every note filed under one company to another, for a company whose
 * notes split under two names ("Michaels" vs "Michaels Organization").
 * Authors and dates are kept.
 */
export async function POST(request: Request) {
  const auth = await requireNoteActor();
  if ("error" in auth) return auth.error;
  if (auth.actor.role !== "superadmin") {
    return NextResponse.json({ ok: false, error: "Only a superadmin can move all of a company's notes." }, { status: 403 });
  }

  const payload = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const fromKey = typeof payload.fromKey === "string" ? payload.fromKey : "";
  const toName = cleanCompanyName(payload.toCompany);
  const toKey = companyKey(toName);
  if (!fromKey) return NextResponse.json({ ok: false, error: "Missing the company to move from." }, { status: 422 });
  if (!toKey) return NextResponse.json({ ok: false, error: "Choose a real company to move the notes to." }, { status: 422 });
  if (toKey === fromKey) {
    return NextResponse.json({ ok: false, error: "Those are already the same company." }, { status: 422 });
  }

  const { data, error } = await createAdminClient()
    .from("company_notes")
    .update({ company_key: toKey, company_name: toName })
    .eq("company_key", fromKey)
    .select("*");
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, notes: data ?? [] });
}

/**
 * Server-side helpers shared by the company-notes routes.
 *
 * All writes to `company_notes` go through these routes using the service
 * role; the table has no write policies (migration 0026). That is what keeps
 * the author and timestamp of a note unspoofable.
 */

import { NextResponse } from "next/server";
import { getCurrentProfile, getRealProfile } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/fetchAll";
import { rateLimit } from "@/lib/rateLimit";
import type { CompanyNote, Profile } from "@/lib/types";

export const NOTE_MAX = 1000;
export const REGARDING_MAX = 120;

export type NoteActor = Profile;

/**
 * The signed-in user allowed to write notes, or an error response.
 *
 * A superadmin who is impersonating someone is refused: the note would be
 * signed with the wrong person's name.
 */
export async function requireNoteActor(): Promise<{ actor: NoteActor } | { error: NextResponse }> {
  const real = await getRealProfile();
  if (!real) return { error: NextResponse.json({ ok: false, error: "Please sign in again." }, { status: 401 }) };
  const effective = await getCurrentProfile();
  if (effective && effective.id !== real.id) {
    return {
      error: NextResponse.json(
        { ok: false, error: "Stop impersonating before adding or changing notes, so they carry your own name." },
        { status: 403 }
      )
    };
  }
  if (!rateLimit(`company-notes:${real.id}`, 60, 10 * 60 * 1000)) {
    return {
      error: NextResponse.json({ ok: false, error: "Too many changes in a short time. Try again in a few minutes." }, { status: 429 })
    };
  }
  return { actor: real };
}

export function cleanBody(raw: unknown): { value?: string; error?: string } {
  const v = typeof raw === "string" ? raw.replace(/\r\n/g, "\n").trim() : "";
  if (!v) return { error: "The note is empty." };
  if (v.length > NOTE_MAX) return { error: `Notes are limited to ${NOTE_MAX.toLocaleString()} characters.` };
  return { value: v };
}

export function cleanRegarding(raw: unknown): { value: string | null; error?: string } {
  if (raw == null) return { value: null };
  const v = typeof raw === "string" ? raw.replace(/\s+/g, " ").trim() : "";
  if (!v) return { value: null };
  if (v.length > REGARDING_MAX) return { value: null, error: `"Regarding" is limited to ${REGARDING_MAX} characters.` };
  return { value: v };
}

export function cleanCompanyName(raw: unknown): string {
  return typeof raw === "string" ? raw.replace(/\s+/g, " ").trim().slice(0, 200) : "";
}

/**
 * Load every note for a page. Returns null when the notes table does not
 * exist yet (migration 0026 not applied), so pages can hide the feature
 * instead of failing.
 */
export async function loadCompanyNotes(): Promise<CompanyNote[] | null> {
  const supabase = createClient();
  const { data, error } = await fetchAll<CompanyNote>((from, to) =>
    supabase
      .from("company_notes")
      .select("*")
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(from, to)
  );
  if (error) return null;
  return data;
}

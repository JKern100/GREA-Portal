"use client";

/**
 * Shared notes on a company, and the pipeline deals linked to it.
 * See docs/SPECS_COMPANY_NOTES_AND_DEAL_LINK.md.
 *
 * Everything here is presentational plus calls to /api/company-notes; the
 * caller owns the list of notes and is told about every change.
 */

import { useMemo, useState } from "react";
import { companyKey } from "@/lib/companies/companyKey";
import { describeSignals, type DealLink } from "@/lib/deals/contactMatch";
import { officeBadgeStyle } from "@/lib/officeColor";
import type { CompanyNote, DealRecord, Office, Profile } from "@/lib/types";

export const NOTE_MAX = 1000;
const SHOW_FIRST = 5;
const OLD_AFTER_DAYS = 730; // "a couple of years" — older notes fold away
const STALE_AFTER_DAYS = 30; // last touch older than this shows amber

const DAY = 24 * 60 * 60 * 1000;

export function formatNoteDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export function formatNoteDateTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit"
  });
}

export function daysAgo(iso: string, now = Date.now()): number {
  return Math.max(0, Math.floor((now - new Date(iso).getTime()) / DAY));
}

export function lastTouchLabel(iso: string, now = Date.now()): string {
  const d = daysAgo(iso, now);
  if (d === 0) return "today";
  if (d === 1) return "yesterday";
  return `${d} days ago`;
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

function wasEdited(n: CompanyNote): boolean {
  return new Date(n.updated_at).getTime() - new Date(n.created_at).getTime() > 60 * 1000;
}

async function callApi(url: string, method: string, body?: unknown) {
  const res = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok || json.ok === false) throw new Error((json.error as string) || `Request failed (${res.status}).`);
  return json;
}

// ---------------------------------------------------------------------------
// Header summary: "6 notes · last touch 6 days ago"
// ---------------------------------------------------------------------------

export function NotesSummary({ notes }: { notes: CompanyNote[] }) {
  if (notes.length === 0) {
    return <div style={{ fontSize: 12, color: "var(--gray-500)", fontStyle: "italic", marginTop: 6 }}>No notes yet</div>;
  }
  const latest = notes.reduce((a, b) => (a.created_at > b.created_at ? a : b));
  const stale = daysAgo(latest.created_at) > STALE_AFTER_DAYS;
  return (
    <div
      title={`Most recent note ${formatNoteDateTime(latest.created_at)} by ${latest.author_name}`}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        fontSize: 12,
        fontWeight: 600,
        marginTop: 6,
        padding: "2px 9px",
        borderRadius: 12,
        color: stale ? "#9a5b00" : "var(--navy)",
        background: stale ? "#fff4e0" : "#eef2fb",
        border: `1px solid ${stale ? "#f5dfb5" : "#d9e2f5"}`
      }}
    >
      💬 {notes.length} note{notes.length === 1 ? "" : "s"} · last touch {lastTouchLabel(latest.created_at)}
    </div>
  );
}

// ---------------------------------------------------------------------------
// "In the pipeline" — deals linked to a company or contact
// ---------------------------------------------------------------------------

const sectionHead: React.CSSProperties = {
  margin: "0 0 10px",
  fontSize: 12,
  textTransform: "uppercase",
  letterSpacing: 0.5,
  color: "var(--gray-600)",
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  fontWeight: 700
};

const rowBox: React.CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  gap: 10,
  padding: "8px 12px",
  border: "1px solid var(--gray-200)",
  borderRadius: 8,
  marginBottom: 6,
  background: "#fcfcfd"
};

function stageClass(d: DealRecord): string {
  return d.stage === "Closed" && d.sub_status === "Lost" ? "stage-closed-lost" : `stage-${d.stage.toLowerCase()}`;
}

export function PipelineLinks({
  links,
  officeById
}: {
  links: DealLink<DealRecord>[];
  officeById: Record<string, Office>;
}) {
  if (links.length === 0) return null;
  return (
    <div style={{ borderTop: "1px solid var(--gray-100)", padding: "16px 24px 14px" }}>
      <div style={sectionHead}>
        <span>In the pipeline</span>
        <span style={{ fontWeight: 600, textTransform: "none", letterSpacing: 0, color: "var(--gray-500)" }}>
          {links.length} deal{links.length === 1 ? "" : "s"}
        </span>
      </div>
      {links.map(({ deal, signals }) => {
        const office = officeById[deal.office_id];
        return (
          <a
            key={deal.id}
            href={`/pipeline?deal=${encodeURIComponent(deal.id)}`}
            style={{ ...rowBox, textDecoration: "none", color: "inherit" }}
            title="Open this deal in the Pipeline"
          >
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 700, color: "var(--navy)", fontSize: 14 }}>{deal.deal_name}</div>
              <div style={{ fontSize: 11, color: "var(--gray-600)" }}>{describeSignals(signals)}</div>
            </div>
            <div style={{ display: "flex", gap: 6, alignItems: "center", flexShrink: 0 }}>
              {office && (
                <span className={`office-badge ${office.code.toLowerCase()}`} style={officeBadgeStyle(office)}>
                  {office.code}
                </span>
              )}
              <span className={`stage-badge ${stageClass(deal)}`}>{deal.stage}</span>
            </div>
          </a>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// The notes panel
// ---------------------------------------------------------------------------

interface CompanyOption {
  key: string;
  name: string;
}

interface PanelProps {
  /** Every company name on the card (a loosely grouped card can hold variants). */
  companyNames: string[];
  /** Notes for those companies, any order. */
  notes: CompanyNote[];
  /** People on the card, offered in "Regarding". */
  regardingOptions: string[];
  /** Every company the user could move a note to, for the Move picker. */
  allCompanies: string[];
  profile: Profile;
  officeById: Record<string, Office>;
  onChange: (change: { upsert?: CompanyNote[]; removeIds?: string[] }) => void;
}

export function CompanyNotesPanel({
  companyNames,
  notes,
  regardingOptions,
  allCompanies,
  profile,
  officeById,
  onChange
}: PanelProps) {
  const isSuperadmin = profile.role === "superadmin";
  const impersonating = !!profile._impersonatedBy;

  // Distinct companies on this card that can carry notes. The first is the
  // one most of the card's contacts use; it is the default for a new note.
  const companies = useMemo<CompanyOption[]>(() => {
    const counts = new Map<string, { name: string; n: number }>();
    for (const name of companyNames) {
      const key = companyKey(name);
      if (!key) continue;
      const cur = counts.get(key);
      if (cur) cur.n++;
      else counts.set(key, { name, n: 1 });
    }
    return [...counts.entries()].sort((a, b) => b[1].n - a[1].n).map(([key, v]) => ({ key, name: v.name }));
  }, [companyNames]);

  const [draft, setDraft] = useState("");
  const [regarding, setRegarding] = useState("");
  const [regardingOther, setRegardingOther] = useState("");
  const [target, setTarget] = useState<string>(companies[0]?.key ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [showOld, setShowOld] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [movingId, setMovingId] = useState<string | null>(null);
  const [moveDraft, setMoveDraft] = useState("");
  const [moveAllFrom, setMoveAllFrom] = useState<string | null>(null);
  const [moveAllTo, setMoveAllTo] = useState("");

  const sorted = useMemo(() => [...notes].sort((a, b) => b.created_at.localeCompare(a.created_at)), [notes]);
  const now = Date.now();
  const recent = sorted.filter((n) => daysAgo(n.created_at, now) <= OLD_AFTER_DAYS);
  const old = sorted.filter((n) => daysAgo(n.created_at, now) > OLD_AFTER_DAYS);
  const visible = showAll ? recent : recent.slice(0, SHOW_FIRST);

  const datalistId = useMemo(() => `companies-${Math.random().toString(36).slice(2, 9)}`, []);

  if (companies.length === 0) {
    return (
      <div style={{ borderTop: "1px solid var(--gray-100)", padding: "14px 24px", fontSize: 12, color: "var(--gray-500)" }}>
        Notes can&apos;t be added here because this card has no real company name (for example &quot;Individual&quot;).
      </div>
    );
  }

  const targetName = companies.find((c) => c.key === target)?.name ?? companies[0].name;
  const regardingValue = regarding === "__other" ? regardingOther.trim() : regarding;

  async function add() {
    setBusy(true);
    setError(null);
    try {
      const json = await callApi("/api/company-notes", "POST", {
        companyName: targetName,
        body: draft,
        regardingName: regardingValue || null
      });
      onChange({ upsert: [json.note as CompanyNote] });
      setDraft("");
      setRegarding("");
      setRegardingOther("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function saveEdit(n: CompanyNote) {
    setBusy(true);
    setError(null);
    try {
      const json = await callApi(`/api/company-notes/${n.id}`, "PATCH", { body: editDraft });
      onChange({ upsert: [json.note as CompanyNote] });
      setEditingId(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(n: CompanyNote) {
    if (!window.confirm("Delete this note? This can't be undone.")) return;
    setBusy(true);
    setError(null);
    try {
      await callApi(`/api/company-notes/${n.id}`, "DELETE");
      onChange({ removeIds: [n.id] });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function move(n: CompanyNote) {
    setBusy(true);
    setError(null);
    try {
      const json = await callApi(`/api/company-notes/${n.id}`, "PATCH", { moveToCompany: moveDraft });
      onChange({ upsert: [json.note as CompanyNote] });
      setMovingId(null);
      setMoveDraft("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function moveAll(fromKey: string) {
    if (!window.confirm(`Move every note on this company to "${moveAllTo}"?`)) return;
    setBusy(true);
    setError(null);
    try {
      const json = await callApi("/api/company-notes/move-all", "POST", { fromKey, toCompany: moveAllTo });
      onChange({ upsert: json.notes as CompanyNote[] });
      setMoveAllFrom(null);
      setMoveAllTo("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const linkBtn: React.CSSProperties = {
    background: "none",
    border: "none",
    padding: 0,
    marginLeft: 10,
    fontSize: 11,
    color: "var(--gray-600)",
    textDecoration: "underline",
    cursor: "pointer"
  };

  function renderNote(n: CompanyNote) {
    const office = n.author_office_id ? officeById[n.author_office_id] : undefined;
    const mine = !!n.author_id && n.author_id === profile.id && !impersonating;
    const canMove = (mine || isSuperadmin) && !impersonating;
    const canDelete = (mine || isSuperadmin) && !impersonating;
    const showCompany = companies.length > 1;
    return (
      <div key={n.id} style={{ display: "flex", gap: 12, padding: "10px 0", borderTop: "1px solid var(--gray-100)" }}>
        <div
          aria-hidden
          style={{
            width: 30,
            height: 30,
            borderRadius: "50%",
            background: "var(--navy)",
            color: "white",
            fontSize: 11,
            fontWeight: 700,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flex: "none"
          }}
        >
          {initials(n.author_name)}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", fontSize: 12, color: "var(--gray-600)" }}>
            <strong style={{ color: "var(--gray-800)", fontSize: 13 }}>{n.author_name || "Former user"}</strong>
            {office && (
              <span
                className={`office-badge ${office.code.toLowerCase()}`}
                style={{ ...officeBadgeStyle(office), fontSize: 10, padding: "1px 6px" }}
              >
                {office.code}
              </span>
            )}
            <span title={formatNoteDateTime(n.created_at)}>{formatNoteDate(n.created_at)}</span>
            {wasEdited(n) && <span title={`Edited ${formatNoteDateTime(n.updated_at)}`}>· edited</span>}
            {n.regarding_name && (
              <span style={{ fontSize: 11, color: "var(--navy)", background: "#eef2fb", borderRadius: 10, padding: "1px 8px", fontWeight: 600 }}>
                re: {n.regarding_name}
              </span>
            )}
            {showCompany && <span style={{ fontSize: 11, color: "var(--gray-500)" }}>on {n.company_name}</span>}
            <span style={{ marginLeft: "auto" }}>
              {mine && editingId !== n.id && (
                <button
                  type="button"
                  style={linkBtn}
                  onClick={() => {
                    setEditingId(n.id);
                    setEditDraft(n.body);
                    setMovingId(null);
                  }}
                >
                  Edit
                </button>
              )}
              {canMove && movingId !== n.id && (
                <button
                  type="button"
                  style={linkBtn}
                  onClick={() => {
                    setMovingId(n.id);
                    setMoveDraft("");
                    setEditingId(null);
                  }}
                >
                  Move
                </button>
              )}
              {canDelete && (
                <button type="button" style={linkBtn} onClick={() => remove(n)} disabled={busy}>
                  Delete
                </button>
              )}
            </span>
          </div>

          {editingId === n.id ? (
            <div style={{ marginTop: 6 }}>
              <textarea
                className="form-input"
                value={editDraft}
                maxLength={NOTE_MAX}
                onChange={(e) => setEditDraft(e.target.value)}
                rows={3}
                style={{ width: "100%", resize: "vertical" }}
              />
              <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 6 }}>
                <button className="btn-outline" style={{ padding: "5px 12px", fontSize: 12 }} onClick={() => setEditingId(null)} disabled={busy}>
                  Cancel
                </button>
                <button
                  className="btn-primary"
                  style={{ padding: "5px 12px", fontSize: 12 }}
                  onClick={() => saveEdit(n)}
                  disabled={busy || !editDraft.trim()}
                >
                  Save
                </button>
              </div>
            </div>
          ) : (
            <div style={{ marginTop: 3, color: "var(--gray-800)", fontSize: 14, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
              {n.body}
            </div>
          )}

          {movingId === n.id && (
            <div style={{ marginTop: 8, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <span style={{ fontSize: 12, color: "var(--gray-600)" }}>Move to company:</span>
              <input
                className="form-input"
                list={datalistId}
                value={moveDraft}
                onChange={(e) => setMoveDraft(e.target.value)}
                placeholder="Start typing a company…"
                style={{ flex: 1, minWidth: 200, padding: "6px 10px", fontSize: 13 }}
              />
              <button className="btn-outline" style={{ padding: "5px 12px", fontSize: 12 }} onClick={() => setMovingId(null)} disabled={busy}>
                Cancel
              </button>
              <button
                className="btn-primary"
                style={{ padding: "5px 12px", fontSize: 12 }}
                onClick={() => move(n)}
                disabled={busy || !companyKey(moveDraft) || companyKey(moveDraft) === n.company_key}
              >
                Move
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div style={{ borderTop: "1px solid var(--gray-100)", padding: "16px 24px 18px" }}>
      <datalist id={datalistId}>
        {allCompanies.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>

      <div style={sectionHead}>
        <span>
          Notes{" "}
          <span style={{ fontWeight: 600, textTransform: "none", letterSpacing: 0, color: "var(--gray-500)" }}>
            on {companies.length > 1 ? `${companies[0].name} (+${companies.length - 1} name variant${companies.length > 2 ? "s" : ""})` : companies[0].name}
          </span>
        </span>
        <span style={{ fontWeight: 600, textTransform: "none", letterSpacing: 0, color: "var(--gray-500)" }}>
          {notes.length > 0 ? `${notes.length} · ` : ""}visible to all offices
        </span>
      </div>

      {impersonating ? (
        <div style={{ fontSize: 12, color: "var(--gray-500)", marginBottom: 12 }}>
          You&apos;re viewing as {profile.name}. Stop impersonating to add notes under your own name.
        </div>
      ) : (
        <div style={{ border: "1px solid var(--gray-300)", borderRadius: 10, padding: "10px 12px", background: "white", marginBottom: 12 }}>
          <textarea
            value={draft}
            maxLength={NOTE_MAX}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Add a note: who you spoke to, what you sent, what's next…"
            rows={2}
            style={{ width: "100%", border: 0, outline: 0, resize: "vertical", font: "inherit", fontSize: 14, color: "var(--gray-800)" }}
          />
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginTop: 6 }}>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: 12, color: "var(--gray-500)" }}>
              {companies.length > 1 && (
                <label style={{ display: "flex", gap: 4, alignItems: "center" }}>
                  Company
                  <select value={target} onChange={(e) => setTarget(e.target.value)} style={{ fontSize: 12, padding: "3px 6px" }}>
                    {companies.map((c) => (
                      <option key={c.key} value={c.key}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label style={{ display: "flex", gap: 4, alignItems: "center" }}>
                Regarding (optional)
                <select value={regarding} onChange={(e) => setRegarding(e.target.value)} style={{ fontSize: 12, padding: "3px 6px" }}>
                  <option value="">— no one in particular —</option>
                  {regardingOptions.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                  <option value="__other">Someone else…</option>
                </select>
              </label>
              {regarding === "__other" && (
                <input
                  className="form-input"
                  value={regardingOther}
                  maxLength={120}
                  onChange={(e) => setRegardingOther(e.target.value)}
                  placeholder="Their name"
                  style={{ padding: "3px 8px", fontSize: 12, width: 150 }}
                />
              )}
            </div>
            <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
              <span style={{ fontSize: 11, color: draft.length > NOTE_MAX * 0.9 ? "#9a5b00" : "var(--gray-500)" }}>
                {draft.length.toLocaleString()} / {NOTE_MAX.toLocaleString()}
              </span>
              <button className="btn-primary" style={{ padding: "6px 14px", fontSize: 13 }} onClick={add} disabled={busy || !draft.trim()}>
                {busy ? "Saving…" : "Add note"}
              </button>
            </div>
          </div>
        </div>
      )}

      {error && (
        <div style={{ padding: "8px 10px", borderRadius: 6, background: "#fee2e2", color: "#991b1b", fontSize: 12, marginBottom: 10 }}>
          {error}
        </div>
      )}

      {notes.length === 0 ? (
        <div style={{ fontSize: 12, color: "var(--gray-500)", fontStyle: "italic" }}>
          No notes yet. The first one starts the shared history for {companies[0].name}.
        </div>
      ) : (
        <>
          {visible.map(renderNote)}
          {recent.length > SHOW_FIRST && (
            <button
              type="button"
              onClick={() => setShowAll((v) => !v)}
              style={{ background: "none", border: "none", padding: "10px 0 0", fontSize: 12, fontWeight: 600, color: "var(--navy)", cursor: "pointer" }}
            >
              {showAll ? "Show fewer" : `Show all ${recent.length} notes`}
            </button>
          )}
          {old.length > 0 && (
            <div>
              <button
                type="button"
                onClick={() => setShowOld((v) => !v)}
                style={{ background: "none", border: "none", padding: "8px 0 0", fontSize: 12, color: "var(--gray-500)", cursor: "pointer" }}
              >
                {showOld ? "▾" : "▸"} {old.length} older note{old.length === 1 ? "" : "s"} (more than two years old)
              </button>
              {showOld && old.map(renderNote)}
            </div>
          )}
        </>
      )}

      {isSuperadmin && !impersonating && notes.length > 0 && (
        <div style={{ marginTop: 14, paddingTop: 10, borderTop: "1px dashed var(--gray-200)", fontSize: 12, color: "var(--gray-600)" }}>
          {moveAllFrom === null ? (
            <button
              type="button"
              style={{ ...linkBtn, marginLeft: 0 }}
              onClick={() => {
                const withNotes = companies.find((c) => notes.some((n) => n.company_key === c.key));
                setMoveAllFrom(withNotes?.key ?? companies[0].key);
                setMoveAllTo("");
              }}
              title="Superadmin: move every note on a company to another company name"
            >
              Move all notes to another company…
            </button>
          ) : (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <span>Move all notes on</span>
              <select value={moveAllFrom} onChange={(e) => setMoveAllFrom(e.target.value)} style={{ fontSize: 12, padding: "3px 6px" }}>
                {companies
                  .filter((c) => notes.some((n) => n.company_key === c.key))
                  .map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.name}
                    </option>
                  ))}
              </select>
              <span>to</span>
              <input
                className="form-input"
                list={datalistId}
                value={moveAllTo}
                onChange={(e) => setMoveAllTo(e.target.value)}
                placeholder="Company name"
                style={{ flex: 1, minWidth: 180, padding: "5px 10px", fontSize: 12 }}
              />
              <button className="btn-outline" style={{ padding: "4px 10px", fontSize: 12 }} onClick={() => setMoveAllFrom(null)} disabled={busy}>
                Cancel
              </button>
              <button
                className="btn-primary"
                style={{ padding: "4px 10px", fontSize: 12 }}
                onClick={() => moveAll(moveAllFrom)}
                disabled={busy || !companyKey(moveAllTo) || companyKey(moveAllTo) === moveAllFrom}
              >
                Move all
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// "+ Company note" — for a company nobody has loaded yet
// ---------------------------------------------------------------------------

export function NewCompanyNoteModal({
  allCompanies,
  onClose,
  onAdded
}: {
  allCompanies: string[];
  onClose: () => void;
  onAdded: (note: CompanyNote) => void;
}) {
  const [company, setCompany] = useState("");
  const [regarding, setRegarding] = useState("");
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const key = companyKey(company);
  const existing = key ? allCompanies.find((c) => companyKey(c) === key) : undefined;

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const json = await callApi("/api/company-notes", "POST", {
        companyName: existing ?? company,
        body: draft,
        regardingName: regarding.trim() || null
      });
      onAdded(json.note as CompanyNote);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="modal-overlay" onClick={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="modal-panel" style={{ maxWidth: 520 }}>
        <button className="modal-close" onClick={() => !busy && onClose()} aria-label="Close">
          ×
        </button>
        <h2 style={{ fontSize: 18, color: "var(--navy)", marginBottom: 4 }}>Add a company note</h2>
        <p style={{ fontSize: 13, color: "var(--gray-500)", marginBottom: 14 }}>
          For a company you&apos;ve been in touch with, including one no office has uploaded. Notes are visible to all offices.
        </p>

        <label className="form-label">Company</label>
        <input
          className="form-input"
          list="new-note-companies"
          value={company}
          onChange={(e) => setCompany(e.target.value)}
          placeholder="Start typing a company name…"
          autoFocus
          style={{ width: "100%", marginBottom: 4 }}
        />
        <datalist id="new-note-companies">
          {allCompanies.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
        <div style={{ fontSize: 11, color: "var(--gray-500)", minHeight: 16, marginBottom: 10 }}>
          {company.trim() && !key && "That isn't a company name the portal can file a note under."}
          {existing && `Will be added to the existing company "${existing}".`}
          {key && !existing && "New company: it will appear with no contacts loaded."}
        </div>

        <label className="form-label">Regarding (optional)</label>
        <input
          className="form-input"
          value={regarding}
          maxLength={120}
          onChange={(e) => setRegarding(e.target.value)}
          placeholder="The person at the company, if relevant"
          style={{ width: "100%", marginBottom: 12 }}
        />

        <label className="form-label">Note</label>
        <textarea
          className="form-input"
          value={draft}
          maxLength={NOTE_MAX}
          onChange={(e) => setDraft(e.target.value)}
          rows={3}
          placeholder="Who you spoke to, what you sent, what's next…"
          style={{ width: "100%", resize: "vertical" }}
        />
        <div style={{ fontSize: 11, color: "var(--gray-500)", textAlign: "right", marginBottom: 12 }}>
          {draft.length.toLocaleString()} / {NOTE_MAX.toLocaleString()}
        </div>

        {error && (
          <div style={{ padding: 10, borderRadius: 6, background: "#fee2e2", color: "#991b1b", fontSize: 13, marginBottom: 12 }}>
            {error}
          </div>
        )}

        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button className="btn-outline" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button className="btn-primary" onClick={save} disabled={busy || !key || !draft.trim()}>
            {busy ? "Saving…" : "Add note"}
          </button>
        </div>
      </div>
    </div>
  );
}

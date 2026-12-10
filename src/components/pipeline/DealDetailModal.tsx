"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { officeBadgeStyle } from "@/lib/officeColor";
import { companyKey } from "@/lib/companies/companyKey";
import { buildContactIndex, dealLacksParties, describeSignals, matchDealContacts } from "@/lib/deals/contactMatch";
import type { CompanyNote, ContactRecord, DealRecord, Office, Profile } from "@/lib/types";
import { useIsMobile } from "@/lib/useIsMobile";

interface Props {
  dealId: string;
  offices: Office[];
  profiles: Profile[];
  profile: Profile;
  /** Non-confidential contacts, for "Known contacts". */
  contacts?: ContactRecord[];
  /** Shared company notes, for the "View notes" link; null if not set up. */
  notes?: CompanyNote[] | null;
  onClose: () => void;
}

export default function DealDetailModal({ dealId, offices, profiles, profile, contacts = [], notes = null, onClose }: Props) {
  const isMobile = useIsMobile();
  const [deal, setDeal] = useState<DealRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [omEditing, setOmEditing] = useState(false);
  const [omDraft, setOmDraft] = useState("");
  const [omSaving, setOmSaving] = useState(false);
  const [omError, setOmError] = useState<string | null>(null);

  const canEditOm = profile.role === "office_admin" || profile.role === "superadmin";

  // ---- Known contacts: GREA contacts at this deal's seller or buyer ----
  const contactIndex = useMemo(() => buildContactIndex(contacts), [contacts]);
  const knownContacts = useMemo(() => {
    if (!deal) return [];
    return matchDealContacts(deal, contactIndex, {
      officeId: profile.office_id,
      isSuperadmin: profile.role === "superadmin"
    });
  }, [deal, contactIndex, profile.office_id, profile.role]);

  // Notes on the seller / buyer companies, for a "View notes" link.
  const partyNotes = useMemo(() => {
    if (!deal || !notes) return [] as Array<{ name: string; key: string; count: number }>;
    const out: Array<{ name: string; key: string; count: number }> = [];
    const seen = new Set<string>();
    for (const name of [deal.seller_name, deal.buyer_name]) {
      const key = companyKey(name);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      const count = notes.filter((n) => n.company_key === key).length;
      if (count > 0) out.push({ name: name as string, key, count });
    }
    return out;
  }, [deal, notes]);

  async function saveOm(next: string | null) {
    if (!deal) return;
    setOmSaving(true);
    setOmError(null);
    const supabase = createClient();
    const { data, error } = await supabase
      .from("deals")
      .update({ om_link: next })
      .eq("id", deal.id)
      .select()
      .single();
    setOmSaving(false);
    if (error) {
      setOmError(error.message);
      return;
    }
    if (data) setDeal(data as DealRecord);
    setOmEditing(false);
    setOmDraft("");
  }

  function startEditOm() {
    setOmDraft(deal?.om_link ?? "");
    setOmEditing(true);
    setOmError(null);
  }

  function submitOm() {
    const v = omDraft.trim();
    if (!v) {
      setOmError("URL is required. To remove, use the Remove button instead.");
      return;
    }
    if (!/^https?:\/\//i.test(v)) {
      setOmError("URL must start with http:// or https://");
      return;
    }
    saveOm(v);
  }

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      setLoadError(null);
      const supabase = createClient();
      const d = await supabase.from("deals").select("*").eq("id", dealId).single();
      if (d.data) setDeal(d.data as DealRecord);
      // Surface a real failure instead of leaving a permanent "Loading…".
      if (!d.data) setLoadError(d.error?.message ?? "Couldn't load this deal.");
      setLoading(false);
    };
    load();
  }, [dealId]);

  // Close on Escape, matching the PageHelp modal behavior.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const office = deal ? offices.find((o) => o.id === deal.office_id) : null;
  const officeById = useMemo(() => {
    const m: Record<string, Office> = {};
    offices.forEach((o) => (m[o.id] = o));
    return m;
  }, [offices]);

  // Brokers across the firm whose declared specialties intersect with the
  // deal's sectors. Capital Services is always included even when the deal
  // doesn't tag it, since financing is relevant on every transaction.
  const specialists = useMemo(() => {
    if (!deal) return [];
    const wanted = new Set<string>(deal.sectors || []);
    wanted.add("Capital Services");
    const dealOffice = deal.office_id;
    return profiles
      .filter((p) => (p.specialties ?? []).some((s) => wanted.has(s)))
      .filter((p) => p.id !== deal.assigned_broker_id)
      .sort((a, b) => {
        // Same-office specialists first, then alphabetical by name.
        const aSame = a.office_id === dealOffice ? 0 : 1;
        const bSame = b.office_id === dealOffice ? 0 : 1;
        if (aSame !== bSame) return aSame - bSame;
        return (a.name || "").localeCompare(b.name || "");
      });
  }, [deal, profiles]);

  return (
    <div className="modal-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal-panel" style={{ maxWidth: 680 }}>
        <button className="modal-close" onClick={onClose}>×</button>
        {loading ? (
          <p style={{ color: "var(--gray-500)" }}>Loading…</p>
        ) : !deal ? (
          <div style={{ padding: "8px 0" }}>
            <p style={{ color: "#991b1b", fontSize: 14, marginBottom: 12 }}>
              {loadError ?? "Couldn't load this deal — it may have been removed."}
            </p>
            <button className="btn-outline" onClick={onClose}>
              Close
            </button>
          </div>
        ) : (
          <>
            <h2 style={{ fontSize: 18, color: "var(--navy)" }}>{deal.deal_name}</h2>
            <p style={{ fontSize: 13, color: "var(--gray-500)", marginBottom: 12 }}>{deal.property_address}</p>

            <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: isMobile ? 10 : 16, margin: "16px 0", padding: isMobile ? 12 : 16, background: "var(--gray-50)", borderRadius: 8 }}>
              <div>
                <span style={{ fontSize: 11, color: "var(--gray-500)", textTransform: "uppercase" }}>Seller</span>
                <div><strong>{deal.seller_name || "—"}</strong></div>
              </div>
              <div>
                <span style={{ fontSize: 11, color: "var(--gray-500)", textTransform: "uppercase" }}>Buyer</span>
                <div><strong>{deal.buyer_name || "—"}</strong></div>
              </div>
              <div>
                <span style={{ fontSize: 11, color: "var(--gray-500)", textTransform: "uppercase" }}>Property Type</span>
                <div><strong>{deal.property_type || "—"}</strong></div>
              </div>
              <div>
                <span style={{ fontSize: 11, color: "var(--gray-500)", textTransform: "uppercase" }}>Broker</span>
                <div><strong>{deal.assigned_broker_name || "—"}</strong></div>
                {office && <span className={`office-badge ${office.code.toLowerCase()}`} style={officeBadgeStyle(office)}>{office.code}</span>}
              </div>
              <div>
                <span style={{ fontSize: 11, color: "var(--gray-500)", textTransform: "uppercase" }}>Stage</span>
                <div>
                  <span className={`stage-badge ${deal.stage === "Closed" && deal.sub_status === "Lost" ? "stage-closed-lost" : "stage-" + deal.stage.toLowerCase()}`}>
                    {deal.stage}
                  </span>{" "}
                  {deal.sub_status && <span className={`substatus-${deal.sub_status.toLowerCase()}`}>{deal.sub_status}</span>}
                </div>
              </div>
              <div>
                <span style={{ fontSize: 11, color: "var(--gray-500)", textTransform: "uppercase" }}>Value</span>
                <div><strong>{deal.deal_value ? "$" + deal.deal_value.toLocaleString() : "—"}</strong></div>
              </div>
              <div>
                <span style={{ fontSize: 11, color: "var(--gray-500)", textTransform: "uppercase" }}>List Date</span>
                <div><strong>{deal.date_added || "—"}</strong></div>
              </div>
            </div>

            <div style={{ marginBottom: 14 }}>
              {omEditing ? (
                <div
                  style={{
                    padding: 10,
                    border: "1px solid var(--gray-300)",
                    borderRadius: 6,
                    background: "var(--gray-50)"
                  }}
                >
                  <label className="form-label">Offering Memorandum URL</label>
                  <input
                    className="form-input"
                    type="url"
                    placeholder="https://drive.google.com/…"
                    value={omDraft}
                    onChange={(e) => setOmDraft(e.target.value)}
                    disabled={omSaving}
                    style={{ marginBottom: 8 }}
                  />
                  {omError && (
                    <div style={{ fontSize: 12, color: "#991b1b", marginBottom: 8 }}>
                      {omError}
                    </div>
                  )}
                  <div style={{ display: "flex", gap: 8 }}>
                    <button className="btn-primary" onClick={submitOm} disabled={omSaving} style={{ padding: "6px 12px", fontSize: 12 }}>
                      {omSaving ? "Saving…" : "Save"}
                    </button>
                    <button
                      className="btn-outline"
                      onClick={() => {
                        setOmEditing(false);
                        setOmError(null);
                      }}
                      disabled={omSaving}
                      style={{ padding: "6px 12px", fontSize: 12 }}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : deal.om_link ? (
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <a
                    href={deal.om_link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-primary"
                    style={{ display: "inline-flex", padding: "8px 14px", fontSize: 13 }}
                  >
                    View Offering Memorandum
                  </a>
                  {canEditOm && (
                    <>
                      <button
                        className="btn-outline"
                        onClick={startEditOm}
                        style={{ padding: "4px 10px", fontSize: 11 }}
                      >
                        Edit link
                      </button>
                      <button
                        className="btn-outline"
                        onClick={() => {
                          if (confirm("Remove the OM link from this deal?")) saveOm(null);
                        }}
                        disabled={omSaving}
                        style={{ padding: "4px 10px", fontSize: 11 }}
                      >
                        Remove
                      </button>
                    </>
                  )}
                </div>
              ) : (
                canEditOm && (
                  <button
                    className="btn-outline"
                    onClick={startEditOm}
                    style={{ padding: "6px 12px", fontSize: 12 }}
                  >
                    + Add Offering Memorandum link
                  </button>
                )
              )}
            </div>

            {deal.notes && (
              <div style={{ padding: 10, background: "#fdf8ec", borderRadius: 6, fontSize: 13, marginBottom: 14 }}>
                <strong>From the office&apos;s system:</strong> {deal.notes}
              </div>
            )}

            <div style={{ marginBottom: 16 }}>
              <h3 style={{ fontSize: 14, color: "var(--navy)", marginBottom: 8, display: "flex", justifyContent: "space-between" }}>
                <span>Known contacts</span>
                {knownContacts.length > 0 && (
                  <span style={{ fontSize: 12, fontWeight: 400, color: "var(--gray-500)" }}>
                    {knownContacts.length} across {new Set(knownContacts.map((k) => k.contact.office_id)).size} office
                    {new Set(knownContacts.map((k) => k.contact.office_id)).size === 1 ? "" : "s"}
                  </span>
                )}
              </h3>
              {knownContacts.length === 0 && dealLacksParties(deal) ? (
                <p style={{ fontSize: 12, color: "var(--gray-500)" }}>
                  No seller or buyer loaded for this deal, so GREA&apos;s contacts there can&apos;t be shown.
                </p>
              ) : knownContacts.length === 0 ? (
                <p style={{ fontSize: 12, color: "var(--gray-500)" }}>
                  None of GREA&apos;s loaded contacts match this deal&apos;s seller or buyer.
                </p>
              ) : (
                knownContacts.map(({ contact: c, signals }) => {
                  const office = officeById[c.office_id];
                  return (
                    <div
                      key={c.id}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 10,
                        padding: "8px 12px",
                        border: "1px solid var(--gray-200)",
                        borderRadius: 8,
                        marginBottom: 6,
                        background: "#fcfcfd"
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 13 }}>
                          <strong style={{ color: "var(--navy)" }}>{c.contact_name}</strong>
                          <span style={{ color: "var(--gray-600)" }}> · {c.account_name}</span>
                        </div>
                        <div style={{ fontSize: 11, color: "var(--gray-600)" }}>
                          {c.broker_name_snapshot ? (
                            <>
                              Relationship held by <strong>{c.broker_name_snapshot}</strong> ·{" "}
                            </>
                          ) : null}
                          {describeSignals(signals)}
                        </div>
                      </div>
                      {office && (
                        <span className={`office-badge ${office.code.toLowerCase()}`} style={officeBadgeStyle(office)}>
                          {office.code}
                        </span>
                      )}
                    </div>
                  );
                })
              )}
              {partyNotes.map((p) => (
                <a
                  key={p.name}
                  href={`/contacts?company=${encodeURIComponent(p.key)}&name=${encodeURIComponent(p.name)}`}
                  style={{ display: "inline-block", fontSize: 12, fontWeight: 600, color: "var(--navy)", marginTop: 6, marginRight: 14 }}
                >
                  View {p.name}&apos;s {p.count} note{p.count === 1 ? "" : "s"} →
                </a>
              ))}
            </div>

            {specialists.length > 0 && (
              <div style={{ marginBottom: 16 }}>
                <h3 style={{ fontSize: 14, color: "var(--navy)", marginBottom: 10 }}>
                  Specialists to loop in
                </h3>
                <p style={{ fontSize: 11, color: "var(--gray-500)", marginBottom: 10 }}>
                  Brokers across GREA whose declared specialties match this deal&apos;s sectors.
                </p>
                <div style={{ display: "grid", gap: 6 }}>
                  {specialists.slice(0, 8).map((p) => {
                    const o = p.office_id ? officeById[p.office_id] : null;
                    const matched = (p.specialties ?? []).filter(
                      (s) => (deal.sectors || []).includes(s) || s === "Capital Services"
                    );
                    return (
                      <div
                        key={p.id}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 10,
                          padding: "8px 10px",
                          border: "1px solid var(--gray-200)",
                          borderRadius: 6,
                          fontSize: 12
                        }}
                      >
                        {o && (
                          <span
                            className={`office-badge ${o.code.toLowerCase()}`}
                            style={officeBadgeStyle(o, { fontSize: 10, padding: "2px 7px" })}
                          >
                            {o.code}
                          </span>
                        )}
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontWeight: 600, color: "var(--navy)" }}>
                            {p.name || p.email}
                          </div>
                          <div style={{ color: "var(--gray-500)", fontSize: 11 }}>
                            {p.title || "—"} · {matched.join(", ")}
                          </div>
                        </div>
                        {p.email && (
                          <a
                            href={`mailto:${p.email}`}
                            style={{ fontSize: 11, color: "var(--navy)", textDecoration: "underline" }}
                          >
                            {p.email}
                          </a>
                        )}
                      </div>
                    );
                  })}
                </div>
                {specialists.length > 8 && (
                  <div style={{ fontSize: 11, color: "var(--gray-500)", marginTop: 6 }}>
                    + {specialists.length - 8} more
                  </div>
                )}
              </div>
            )}

          </>
        )}
      </div>
    </div>
  );
}

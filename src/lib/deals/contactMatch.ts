/**
 * Contact ↔ pipeline-deal association, derived at read time.
 *
 * See docs/SPECS_COMPANY_NOTES_AND_DEAL_LINK.md, Part 2.
 *
 * Nothing is stored: links are recomputed from whatever is currently loaded,
 * so they survive every upload with no matching step for offices.
 *
 * A contact and a deal are linked when one of these holds:
 *   - the deal's seller or buyer is the contact's company   (same company key)
 *   - the deal's seller or buyer is the contact's name      (exact, normalised)
 *   - the contact's Listing is the deal's name or address   (exact, normalised)
 *
 * Exact matching only, on purpose. A false "known contact" on a deal is
 * worse than a missed one.
 */

import { companyKey, matchable } from "@/lib/companies/companyKey";

export interface MatchableContact {
  id: string;
  office_id: string;
  contact_name: string;
  account_name: string;
  listing: string | null;
  is_confidential: boolean;
}

export interface MatchableDeal {
  id?: string;
  deal_name: string;
  property_address: string | null;
  seller_name: string | null;
  buyer_name: string | null;
}

export type MatchSignal =
  | "seller_company"
  | "buyer_company"
  | "seller_person"
  | "buyer_person"
  | "listing";

export interface Viewer {
  officeId: string | null;
  isSuperadmin: boolean;
}

function push<T>(map: Map<string, T[]>, key: string | null, value: T) {
  if (!key) return;
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

// ---------------------------------------------------------------------------
// Deal -> contacts ("Known contacts" on a deal)
// ---------------------------------------------------------------------------

export interface DealContactMatch<C extends MatchableContact = MatchableContact> {
  contact: C;
  signals: MatchSignal[];
}

export interface ContactIndex<C extends MatchableContact = MatchableContact> {
  byCompany: Map<string, C[]>;
  byPerson: Map<string, C[]>;
  byListing: Map<string, C[]>;
}

/** Build once per page load; every deal lookup is then constant time. */
export function buildContactIndex<C extends MatchableContact>(contacts: C[]): ContactIndex<C> {
  const index: ContactIndex<C> = { byCompany: new Map(), byPerson: new Map(), byListing: new Map() };
  for (const c of contacts) {
    push(index.byCompany, companyKey(c.account_name), c);
    push(index.byPerson, matchable(c.contact_name), c);
    push(index.byListing, matchable(c.listing), c);
  }
  return index;
}

/**
 * Contacts linked to one deal, de-duplicated, each with every signal that
 * matched.
 *
 * `viewer` is a second line of defence, not the primary control: the database
 * already hides other offices' confidential contacts. Filtering again here
 * means a caller that loaded contacts some other way cannot leak one.
 */
export function matchDealContacts<C extends MatchableContact>(
  deal: MatchableDeal,
  index: ContactIndex<C>,
  viewer?: Viewer
): DealContactMatch<C>[] {
  const found = new Map<string, DealContactMatch<C>>();

  const add = (list: C[] | undefined, signal: MatchSignal) => {
    for (const c of list ?? []) {
      if (viewer && c.is_confidential && !viewer.isSuperadmin && c.office_id !== viewer.officeId) continue;
      const existing = found.get(c.id);
      if (existing) {
        if (!existing.signals.includes(signal)) existing.signals.push(signal);
      } else {
        found.set(c.id, { contact: c, signals: [signal] });
      }
    }
  };

  const sellerCo = companyKey(deal.seller_name);
  const buyerCo = companyKey(deal.buyer_name);
  if (sellerCo) add(index.byCompany.get(sellerCo), "seller_company");
  if (buyerCo) add(index.byCompany.get(buyerCo), "buyer_company");

  const seller = matchable(deal.seller_name);
  const buyer = matchable(deal.buyer_name);
  if (seller) add(index.byPerson.get(seller), "seller_person");
  if (buyer) add(index.byPerson.get(buyer), "buyer_person");

  const name = matchable(deal.deal_name);
  const address = matchable(deal.property_address);
  if (name) add(index.byListing.get(name), "listing");
  if (address && address !== name) add(index.byListing.get(address), "listing");

  return [...found.values()];
}

/** True when a deal has neither a usable seller nor a usable buyer. */
export function dealLacksParties(deal: MatchableDeal): boolean {
  return !matchable(deal.seller_name) && !matchable(deal.buyer_name);
}

// ---------------------------------------------------------------------------
// Contacts -> deals ("In the pipeline" on a company or contact card)
// ---------------------------------------------------------------------------

export interface DealLink<D extends MatchableDeal = MatchableDeal> {
  deal: D;
  signals: MatchSignal[];
}

export interface DealIndex<D extends MatchableDeal = MatchableDeal> {
  bySellerCompany: Map<string, D[]>;
  byBuyerCompany: Map<string, D[]>;
  bySellerPerson: Map<string, D[]>;
  byBuyerPerson: Map<string, D[]>;
  byListing: Map<string, D[]>;
}

export function buildDealIndex<D extends MatchableDeal>(deals: D[]): DealIndex<D> {
  const index: DealIndex<D> = {
    bySellerCompany: new Map(),
    byBuyerCompany: new Map(),
    bySellerPerson: new Map(),
    byBuyerPerson: new Map(),
    byListing: new Map()
  };
  for (const d of deals) {
    push(index.bySellerCompany, companyKey(d.seller_name), d);
    push(index.byBuyerCompany, companyKey(d.buyer_name), d);
    push(index.bySellerPerson, matchable(d.seller_name), d);
    push(index.byBuyerPerson, matchable(d.buyer_name), d);
    const name = matchable(d.deal_name);
    const address = matchable(d.property_address);
    push(index.byListing, name, d);
    if (address && address !== name) push(index.byListing, address, d);
  }
  return index;
}

export interface CardIdentity {
  /** Company names on the card (a loosely grouped card can hold variants). */
  companyNames: Array<string | null | undefined>;
  /** Contact people on the card. */
  contactNames: Array<string | null | undefined>;
  /** Listing values on the card's contacts. */
  listings: Array<string | null | undefined>;
}

/** Deals linked to a company/contact card, de-duplicated. */
export function matchCardDeals<D extends MatchableDeal>(card: CardIdentity, index: DealIndex<D>): DealLink<D>[] {
  const found = new Map<D, DealLink<D>>();
  const add = (list: D[] | undefined, signal: MatchSignal) => {
    for (const d of list ?? []) {
      const existing = found.get(d);
      if (existing) {
        if (!existing.signals.includes(signal)) existing.signals.push(signal);
      } else {
        found.set(d, { deal: d, signals: [signal] });
      }
    }
  };

  for (const key of new Set(card.companyNames.map((n) => companyKey(n)).filter(Boolean) as string[])) {
    add(index.bySellerCompany.get(key), "seller_company");
    add(index.byBuyerCompany.get(key), "buyer_company");
  }
  for (const key of new Set(card.contactNames.map((n) => matchable(n)).filter(Boolean) as string[])) {
    add(index.bySellerPerson.get(key), "seller_person");
    add(index.byBuyerPerson.get(key), "buyer_person");
  }
  for (const key of new Set(card.listings.map((n) => matchable(n)).filter(Boolean) as string[])) {
    add(index.byListing.get(key), "listing");
  }
  return [...found.values()];
}

/** Short human description of why a link exists. */
export function describeSignals(signals: MatchSignal[]): string {
  const parts: string[] = [];
  if (signals.includes("seller_company") || signals.includes("seller_person")) parts.push("seller");
  if (signals.includes("buyer_company") || signals.includes("buyer_person")) parts.push("buyer");
  if (parts.length === 0 && signals.includes("listing")) return "linked by listing";
  const how = signals.some((s) => s.endsWith("_person")) && !signals.some((s) => s.endsWith("_company"))
    ? "matched on name"
    : "matched on company";
  return `${parts.join(" and ")} · ${how}`;
}

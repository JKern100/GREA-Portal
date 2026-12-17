#!/usr/bin/env node
/**
 * Unit tests for:
 *   src/lib/companies/companyKey.ts  company identity for notes and links
 *   src/lib/deals/contactMatch.ts    contact <-> pipeline deal links
 *
 * Usage:  node scripts/test_company_matching.js
 *
 * Same in-memory transpile approach as scripts/test_mapper.js.
 */
const fs = require("fs");
const path = require("path");
const ts = require("typescript");
const Module = require("module");

const ROOT = path.join(__dirname, "..");

function load(relPath, substitutions = []) {
  let src = fs.readFileSync(path.join(ROOT, relPath), "utf8");
  for (const [a, b] of substitutions) src = src.replace(a, b);
  const js = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2019, esModuleInterop: true }
  }).outputText;
  const mod = new Module(relPath);
  mod.paths = Module._nodeModulePaths(ROOT);
  mod._compile(js, path.join(ROOT, relPath));
  return mod.exports;
}

const ck = load("src/lib/companies/companyKey.ts");
global.__companyKey = ck;
const cm = load("src/lib/deals/contactMatch.ts", [
  [
    /import \{ companyKey, matchable \} from "@\/lib\/companies\/companyKey";/,
    "const { companyKey, matchable } = global.__companyKey;"
  ]
]);

let pass = 0;
const failures = [];
function check(name, fn) {
  try {
    fn();
    pass++;
    console.log(`  ok   ${name}`);
  } catch (e) {
    failures.push(name);
    console.log(`  FAIL ${name}\n         ${e.message}`);
  }
}
function eq(actual, expected, what) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a !== b) throw new Error(`${what || "value"}: expected ${b}, got ${a}`);
}

// ---------------------------------------------------------------------------
console.log("\ncompanyKey");

check("legal suffixes, 'the', case and punctuation are ignored", () => {
  const variants = [
    "The Michaels Organization, LLC",
    "Michaels Organization",
    "MICHAELS ORGANIZATION INC.",
    "michaels organization l.l.c.",
    "  The  Michaels   Organization  Co. "
  ];
  eq([...new Set(variants.map(ck.companyKey))], ["michaelsorganization"], "keys");
});

check("meaningful words are kept: 'Michaels' is a different company", () => {
  if (ck.companyKey("Michaels") === ck.companyKey("Michaels Organization")) throw new Error("should differ");
  if (ck.companyKey("Brookfield") === ck.companyKey("Brookfield Properties")) throw new Error("should differ");
  if (ck.companyKey("Exact Capital") === ck.companyKey("Exact Capital Group")) throw new Error("should differ");
});

check("stacked suffixes are all dropped", () => {
  eq(ck.companyKey("Dominium Holdings Co., Inc."), "dominiumholdings", "key");
});

check("& and 'and' are the same", () => {
  eq(ck.companyKey("Smith & Wesson Partners"), ck.companyKey("Smith and Wesson Partners"), "keys");
});

check("a company whose whole name is a suffix word keeps it", () => {
  eq(ck.companyKey("The Company"), "company", "The Company");
  eq(ck.companyKey("Limited"), "limited", "Limited");
});

check("placeholders and blanks are not companies", () => {
  for (const v of ["Individual", "(No value)", "N/A", "TBD", "Unknown", "Private", "", "  ", null, undefined, "AB"]) {
    eq(ck.companyKey(v), null, JSON.stringify(v));
  }
});

check("digits are kept", () => {
  eq(ck.companyKey("3650 REIT"), "3650reit", "key");
});

check("matchable: exact normalised form, placeholders rejected", () => {
  eq(ck.matchable("David  Friedman"), "davidfriedman", "name");
  eq(ck.matchable("N/A"), null, "placeholder");
  eq(ck.matchable("Al"), null, "too short");
});

console.log("\ncompanyGroupKey (Contacts page cards)");

check("the case Jeff hit: Michaels, MCZ and DEL Development are three cards", () => {
  const keys = ["Michaels Development", "MCZ Development", "DEL Development"].map(ck.companyGroupKey);
  eq(new Set(keys).size, 3, "distinct cards");
});

check("other companies sharing a common word stay apart", () => {
  for (const [a, b] of [
    ["Michaels Development", "Related Development"],
    ["Exact Capital", "Rialto Capital"],
    ["Brookfield Properties", "Hudson Properties"]
  ]) {
    if (ck.companyGroupKey(a) === ck.companyGroupKey(b)) throw new Error(`${a} merged with ${b}`);
  }
});

check("legal-suffix and punctuation variants still share one card", () => {
  const keys = ["Michaels Development", "Michaels Development, LLC", "THE MICHAELS DEVELOPMENT INC."].map(ck.companyGroupKey);
  eq(new Set(keys).size, 1, "one card");
});

check("a card's key is the same key notes are filed under", () => {
  eq(ck.companyGroupKey("Northgate Housing Partners LLC"), ck.companyKey("Northgate Housing Partners"), "keys");
});

check("placeholders group by their literal text, never with a real company", () => {
  eq(ck.companyGroupKey("Individual"), ck.companyGroupKey("individual"), "Individual together");
  if (ck.companyGroupKey("Individual") === ck.companyGroupKey("Individual Holdings")) throw new Error("merged with a real company");
  if (!ck.companyGroupKey("Individual").startsWith("raw:")) throw new Error("placeholder should not get a company key");
});

// ---------------------------------------------------------------------------
console.log("\ndeal -> contacts");

const C = (id, office, name, company, extra = {}) => ({
  id,
  office_id: office,
  contact_name: name,
  account_name: company,
  listing: null,
  is_confidential: false,
  ...extra
});
const D = (over) => ({ deal_name: "Deal", property_address: "", seller_name: null, buyer_name: null, ...over });

const contacts = [
  C("c1", "NYC", "David Friedman", "Brookfield Properties"),
  C("c2", "ATL", "Jane Doe", "Brookfield Properties, Inc."),
  C("c3", "PHL", "Sam Lee", "Individual"),
  C("c4", "PHL", "Pat Kim", "Individual"),
  C("c5", "NYC", "Secret Person", "Hidden Capital", { is_confidential: true }),
  C("c6", "DTW", "Ana Ruiz", "Exact Capital", { listing: "250 West 135th Street" }),
  C("c7", "HOU", "Al", "Al")
];
const index = cm.buildContactIndex(contacts);
const ids = (m) => m.map((x) => x.contact.id).sort();

check("seller company finds every contact at that company, across offices and suffix variants", () => {
  const m = cm.matchDealContacts(D({ seller_name: "Brookfield Properties" }), index);
  eq(ids(m), ["c1", "c2"], "contacts");
  eq(m[0].signals, ["seller_company"], "signals");
});

check("buyer with a legal suffix still matches", () => {
  eq(ids(cm.matchDealContacts(D({ buyer_name: "BROOKFIELD PROPERTIES LLC" }), index)), ["c1", "c2"], "contacts");
});

check("a partial company name does not match", () => {
  eq(cm.matchDealContacts(D({ seller_name: "Brookfield" }), index).length, 0, "matches");
});

check("seller matches a contact by person name", () => {
  const m = cm.matchDealContacts(D({ seller_name: "david friedman" }), index);
  eq(ids(m), ["c1"], "contacts");
  eq(m[0].signals, ["seller_person"], "signals");
});

check("placeholders never match", () => {
  eq(cm.matchDealContacts(D({ seller_name: "Individual" }), index).length, 0, "Individual");
  eq(cm.matchDealContacts(D({ seller_name: "(No value)" }), index).length, 0, "(No value)");
  eq(cm.matchDealContacts(D({ buyer_name: "N/A" }), index).length, 0, "N/A");
  eq(cm.matchDealContacts(D({ seller_name: "Al" }), index).length, 0, "too short");
});

check("contact Listing matches the deal's address or name", () => {
  eq(ids(cm.matchDealContacts(D({ deal_name: "Harlem Walk-up", property_address: "250 West 135th Street" }), index)), ["c6"], "by address");
  eq(ids(cm.matchDealContacts(D({ deal_name: "250 West 135th Street" }), index)), ["c6"], "by name");
});

check("one contact matched two ways appears once with both signals", () => {
  const idx = cm.buildContactIndex([C("x", "NYC", "Acme Holdings", "Acme Holdings")]);
  const m = cm.matchDealContacts(D({ seller_name: "Acme Holdings" }), idx);
  eq(m.length, 1, "one entry");
  eq(m[0].signals.slice().sort(), ["seller_company", "seller_person"], "signals");
});

check("confidential contact hidden from another office", () => {
  const deal = D({ seller_name: "Hidden Capital" });
  eq(cm.matchDealContacts(deal, index, { officeId: "ATL", isSuperadmin: false }).length, 0, "other office");
  eq(cm.matchDealContacts(deal, index, { officeId: "NYC", isSuperadmin: false }).length, 1, "own office");
  eq(cm.matchDealContacts(deal, index, { officeId: null, isSuperadmin: true }).length, 1, "superadmin");
});

check("dealLacksParties", () => {
  eq(cm.dealLacksParties(D({})), true, "blank");
  eq(cm.dealLacksParties(D({ seller_name: "N/A" })), true, "placeholder");
  eq(cm.dealLacksParties(D({ buyer_name: "Exact Capital" })), false, "has buyer");
});

// ---------------------------------------------------------------------------
console.log("\ncard -> deals");

const deals = [
  { id: "d1", deal_name: "Riverbend Commons", property_address: "1450 River Rd", seller_name: "Northgate Housing Partners LLC", buyer_name: null },
  { id: "d2", deal_name: "Section 8 Portfolio", property_address: "", seller_name: "Someone Else", buyer_name: "Northgate Housing Partners" },
  { id: "d3", deal_name: "250 West 135th Street", property_address: "250 W 135th", seller_name: "Mary Okafor", buyer_name: null },
  { id: "d4", deal_name: "Unrelated", property_address: "9 Elm", seller_name: "Individual", buyer_name: "N/A" }
];
const dealIndex = cm.buildDealIndex(deals);
const dids = (m) => m.map((x) => x.deal.id).sort();

check("a company card finds deals where it is seller or buyer", () => {
  const m = cm.matchCardDeals({ companyNames: ["Northgate Housing Partners"], contactNames: [], listings: [] }, dealIndex);
  eq(dids(m), ["d1", "d2"], "deals");
  const d1 = m.find((x) => x.deal.id === "d1");
  eq(d1.signals, ["seller_company"], "d1 signals");
});

check("a loosely grouped card with two name variants finds each deal once", () => {
  const m = cm.matchCardDeals(
    { companyNames: ["Northgate Housing Partners", "The Northgate Housing Partners, Inc."], contactNames: [], listings: [] },
    dealIndex
  );
  eq(dids(m), ["d1", "d2"], "deals");
});

check("a contact name on the card finds a deal where that person is the seller", () => {
  eq(dids(cm.matchCardDeals({ companyNames: [], contactNames: ["mary okafor"], listings: [] }, dealIndex)), ["d3"], "deals");
});

check("a contact's Listing finds the deal of that name", () => {
  eq(dids(cm.matchCardDeals({ companyNames: [], contactNames: [], listings: ["250 West 135th Street"] }, dealIndex)), ["d3"], "deals");
});

check("placeholder company on the card matches nothing", () => {
  eq(cm.matchCardDeals({ companyNames: ["Individual"], contactNames: [], listings: [] }, dealIndex).length, 0, "deals");
});

check("describeSignals reads naturally", () => {
  eq(cm.describeSignals(["seller_company"]), "seller · matched on company", "seller company");
  eq(cm.describeSignals(["buyer_person"]), "buyer · matched on name", "buyer person");
  eq(cm.describeSignals(["seller_company", "buyer_company"]), "seller and buyer · matched on company", "both");
  eq(cm.describeSignals(["listing"]), "linked by listing", "listing");
});

check("scale: 20,000 contacts x 5,000 deals stays fast", () => {
  const many = [];
  for (let i = 0; i < 20000; i++) many.push(C(`m${i}`, "ATL", `Person ${i}`, `Company ${i % 4000} LLC`));
  const idx = cm.buildContactIndex(many);
  const t0 = Date.now();
  let hits = 0;
  for (let i = 0; i < 5000; i++) hits += cm.matchDealContacts(D({ seller_name: `Company ${i % 4000}` }), idx).length;
  const ms = Date.now() - t0;
  if (hits !== 25000) throw new Error(`expected 25000 hits, got ${hits}`);
  if (ms > 2000) throw new Error(`too slow: ${ms}ms`);
});

console.log(`\n${pass} passed, ${failures.length} failed\n`);
process.exit(failures.length ? 1 : 0);

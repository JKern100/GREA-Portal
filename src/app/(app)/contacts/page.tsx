import ContactsView from "@/components/contacts/ContactsView";
import { listContacts, listDeals, listOffices, listProfiles, requireProfile } from "@/lib/data";
import { loadCompanyNotes } from "@/lib/companies/notesServer";

export default async function ContactsPage({
  searchParams
}: {
  searchParams?: { q?: string; group?: string; company?: string; name?: string };
}) {
  const [profile, offices, contacts, profiles, deals, notes] = await Promise.all([
    requireProfile(),
    listOffices(),
    listContacts(),
    listProfiles(),
    listDeals(),
    loadCompanyNotes()
  ]);

  // "Hide" toggle: hidden contacts never appear in the cross-office search.
  const visibleContacts = contacts.filter((c) => !c.is_confidential);
  // Same rule for the deals a card links to.
  const visibleDeals = deals.filter((d) => !d.is_confidential);

  return (
    <ContactsView
      profile={profile}
      offices={offices}
      initialContacts={visibleContacts}
      profiles={profiles}
      deals={visibleDeals}
      initialNotes={notes}
      initialQuery={typeof searchParams?.q === "string" ? searchParams.q : undefined}
      initialGroupBy={searchParams?.group === "company" ? "company" : searchParams?.group === "contact" ? "contact" : undefined}
      initialCompany={
        typeof searchParams?.company === "string" && searchParams.company
          ? { key: searchParams.company, name: typeof searchParams.name === "string" ? searchParams.name : searchParams.company }
          : undefined
      }
    />
  );
}

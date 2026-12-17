import PipelineView from "@/components/pipeline/PipelineView";
import { listContacts, listDeals, listOffices, listProfiles, requireProfile } from "@/lib/data";
import { loadCompanyNotes } from "@/lib/companies/notesServer";

export default async function PipelinePage({ searchParams }: { searchParams?: { deal?: string } }) {
  const [profile, offices, deals, profiles, contacts, notes] = await Promise.all([
    requireProfile(),
    listOffices(),
    listDeals(),
    listProfiles(),
    listContacts(),
    loadCompanyNotes()
  ]);

  // "Hide" toggle: hidden deals never appear in the cross-office pipeline.
  const visibleDeals = deals.filter((d) => !d.is_confidential);

  // Only active brokers/admins can be "specialists to loop in" on a deal.
  const activeProfiles = profiles.filter((p) => p.is_active);

  // Contacts shown as "Known contacts" on a deal follow the same rule as the
  // Contacts page: hidden ones never appear across offices.
  const visibleContacts = contacts.filter((c) => !c.is_confidential);

  const requested = typeof searchParams?.deal === "string" ? searchParams.deal : null;
  const initialDealId = requested && visibleDeals.some((d) => d.id === requested) ? requested : null;

  return (
    <PipelineView
      profile={profile}
      offices={offices}
      initialDeals={visibleDeals}
      profiles={activeProfiles}
      contacts={visibleContacts}
      notes={notes}
      initialDealId={initialDealId}
    />
  );
}

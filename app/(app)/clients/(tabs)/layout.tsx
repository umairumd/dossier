import { CLIENT_TABS, SectionHeader } from "@/components/layout/section-tabs";

export default function ClientsTabsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-6">
      <SectionHeader title="Clients" label="Client views" tabs={CLIENT_TABS} />
      {children}
    </div>
  );
}

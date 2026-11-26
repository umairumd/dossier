import { ORGANIZATION_TABS, SectionHeader } from "@/components/layout/section-tabs";

// The owner/admin gate is the parent organization/layout.tsx.
export default function OrganizationTabsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-6">
      <SectionHeader title="Organization" label="Organization views" tabs={ORGANIZATION_TABS} />
      {children}
    </div>
  );
}

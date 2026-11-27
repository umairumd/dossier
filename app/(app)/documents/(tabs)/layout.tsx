import { DOCUMENT_TABS, SectionHeader } from "@/components/layout/section-tabs";

export default function DocumentsTabsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-6">
      <SectionHeader title="Proposals" label="Proposal views" tabs={DOCUMENT_TABS} />
      {children}
    </div>
  );
}

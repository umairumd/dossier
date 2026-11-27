import { INVOICE_TABS, SectionHeader } from "@/components/layout/section-tabs";

export default function InvoicesTabsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-6">
      <SectionHeader title="Invoices" label="Invoice views" tabs={INVOICE_TABS} />
      {children}
    </div>
  );
}

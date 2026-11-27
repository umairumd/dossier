import { InvoicesTab } from "../invoices-tab";

export const metadata = { title: "Invoices · Drafts" };

export default function Page() {
  return <InvoicesTab status="draft" />;
}

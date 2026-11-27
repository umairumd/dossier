import { InvoicesTab } from "../invoices-tab";

export const metadata = { title: "Invoices · Paid" };

export default function Page() {
  return <InvoicesTab status="paid" />;
}

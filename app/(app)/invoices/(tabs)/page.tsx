import { InvoicesTab } from "./invoices-tab";

export const metadata = { title: "Invoices" };

export default function Page() {
  return <InvoicesTab status="sent" />;
}

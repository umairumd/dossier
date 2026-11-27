import { InvoicesTab } from "../invoices-tab";

export const metadata = { title: "Invoices · Void" };

export default function Page() {
  return <InvoicesTab status="void" />;
}

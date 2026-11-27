import { redirect } from "next/navigation";
import { clientNav } from "@/lib/clients/access";

export default async function InvoicesLayout({ children }: { children: React.ReactNode }) {
  // Finance on every invoice, or the invoices switch on at least one client.
  if (!(await clientNav()).invoices) redirect("/");
  return <>{children}</>;
}

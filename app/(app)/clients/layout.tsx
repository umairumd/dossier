import { redirect } from "next/navigation";
import { clientNav } from "@/lib/clients/access";

export default async function ClientsLayout({ children }: { children: React.ReactNode }) {
  // Owners and admins, "all clients" people, and anyone on a client's crew.
  if (!(await clientNav()).clients) redirect("/");
  return <>{children}</>;
}
